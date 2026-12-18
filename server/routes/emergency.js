"use strict";

const express = require("express");
const router = express.Router();
const { chat } = require("../lib/providers");
const userKeys = require("../lib/userKeys");
const { loadCase } = require("../lib/caseLoader");
const { sanitizeText, isSafeSlug, MAX_QUERY_LENGTH } = require("../lib/sanitize");

const TIDAK_BISA_LINES = [
  "Pasien tidak sadarkan diri, tidak bisa mengikuti instruksi itu sekarang.",
  "Kalau pasien bisa bangun dan melakukan itu sendiri, dia pasti sudah menampar Anda duluan.",
  "Kondisi pasien terlalu tidak stabil untuk pemeriksaan itu — fokus dulu ke tanda vital dan primary survey (ABCDE).",
  "Pasien belum bisa diajak kerja sama untuk pemeriksaan itu. Stabilkan dulu.",
  "Bukan prioritas sekarang — selesaikan primary survey dan stabilisasi dulu sebelum pemeriksaan itu.",
];

function pickLine() {
  return TIDAK_BISA_LINES[Math.floor(Math.random() * TIDAK_BISA_LINES.length)];
}

function loadKgd(kategori, id) {
  if (!isSafeSlug(kategori) || !isSafeSlug(id)) return { error: "Invalid kategori or id" };
  const kasus = loadCase(kategori, id);
  if (!kasus) return { error: "Case not found" };
  if (!kasus.kegawatdaruratan) return { error: "Case has no kegawatdaruratan data" };
  return { kasus };
}

router.post("/periksa", async (req, res) => {
  try {
    const { kategori, id, query, done = [], forceProvider } = req.body;
    if (!kategori || !id || !query) {
      return res.status(400).json({ error: "kategori, id, and query are required" });
    }
    const { error, kasus } = loadKgd(kategori, id);
    if (error) return res.status(error === "Case not found" ? 404 : 400).json({ error });

    const cleanQuery = sanitizeText(query, { maxLength: MAX_QUERY_LENGTH });
    if (!cleanQuery) return res.status(400).json({ error: "query is empty after sanitization" });

    const kd = kasus.kegawatdaruratan;
    const list = (kasus.groundTruth.pemeriksaanFisik || []).filter(
      (item) => item.kelompok === "vital" || item.kelompok === "survei_primer"
    );
    const catalog = list.map((item) => ({ id: item.id, nama: item.nama }));

    const tools = [
      {
        type: "function",
        function: {
          name: "select_findings",
          description:
            "Pilih satu atau lebih pemeriksaan dari daftar yang tersedia yang paling cocok dengan permintaan mahasiswa. Jika tidak ada yang cocok, kembalikan array kosong.",
          parameters: {
            type: "object",
            properties: {
              matched_ids: {
                type: "array",
                items: { type: "string" },
                description: `id yang cocok, HARUS salah satu dari: ${catalog.map((c) => c.id).join(", ")}. Jangan mengarang id lain.`,
              },
            },
            required: ["matched_ids"],
          },
        },
      },
    ];

    const systemPrompt = `Kamu adalah sistem pencocokan pemeriksaan pada pasien gawat darurat yang TIDAK STABIL/tidak sadar penuh di simulasi OSCE. Mahasiswa hanya boleh memeriksa tanda vital dan primary survey (Airway, Breathing, Circulation, Disability, Exposure) — pemeriksaan lain yang butuh mobilisasi/kerja sama pasien TIDAK tersedia di sini.

Daftar pemeriksaan yang tersedia:
${catalog.map((c) => `- ${c.id}: ${c.nama}`).join("\n")}

Cocokkan secara semantik/klinis (mis. "cek nadi" = Nadi, "sat O2" = SpO2, "gimana napasnya" = Breathing, "level kesadaran" = Kesadaran/Disability). Jika permintaan mahasiswa TIDAK cocok dengan daftar ini sama sekali, kembalikan array kosong.`;

    const keyCtx = userKeys.getRequestContext(req);
    const response = await chat({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: cleanQuery },
      ],
      tools,
      toolChoice: { type: "function", function: { name: "select_findings" } },
      max_tokens: 300,
      forceProvider,
      ...keyCtx,
    });

    const toolCalls = response.choices?.[0]?.message?.tool_calls || [];
    const call = toolCalls.find((c) => c.function?.name === "select_findings");
    let matchedIds = [];
    if (call) {
      try {
        const args = typeof call.function.arguments === "string" ? JSON.parse(call.function.arguments) : call.function.arguments;
        matchedIds = Array.isArray(args?.matched_ids) ? args.matched_ids : [];
      } catch (e) {
        console.warn(`[emergency/periksa] malformed tool_call JSON: ${e.message}`);
      }
    }

    if (matchedIds.length === 0) {
      return res.json({
        matched: [],
        results: [{ nama: cleanQuery, temuan: pickLine(), signifikan: false, image: null, tidakBisa: true }],
        _provider: response._provider,
        _byok: !!response._byok,
      });
    }

    const results = matchedIds
      .map((mid) => list.find((item) => item.id === mid))
      .filter(Boolean)
      .map((item) => ({
        id: item.id,
        nama: item.nama,
        temuan: (kd.kondisiUnstabil && kd.kondisiUnstabil[item.id]) || item.temuan,
        signifikan: item.signifikan,
        image: item.image ? `/data/images/${kategori}/${id}/${item.image}` : null,
        alreadyDone: done.includes(item.id),
      }));

    if (results.length === 0) {
      return res.json({
        matched: [],
        results: [{ nama: cleanQuery, temuan: pickLine(), signifikan: false, image: null, tidakBisa: true }],
        _provider: response._provider,
        _byok: !!response._byok,
      });
    }

    res.json({
      matched: matchedIds,
      results,
      _provider: response._provider,
      _model: response._model,
      _byok: !!response._byok,
    });
  } catch (err) {
    console.error("[emergency/periksa]", err.message);
    res.status(502).json({
      error: "Emergency exam matching failed",
      detail: String(err.message || err),
      attempts: err.attempts || [],
    });
  }
});

router.post("/tindakan", async (req, res) => {
  try {
    const { kategori, id, pesan, done = [], forceProvider } = req.body;
    if (!kategori || !id || !pesan) {
      return res.status(400).json({ error: "kategori, id, and pesan are required" });
    }
    const { error, kasus } = loadKgd(kategori, id);
    if (error) return res.status(error === "Case not found" ? 404 : 400).json({ error });

    const cleanPesan = sanitizeText(pesan);
    if (!cleanPesan) return res.status(400).json({ error: "pesan is empty after sanitization" });

    const kd = kasus.kegawatdaruratan;
    const benar = kd.tindakanBenar || [];
    const kontra = kd.tindakanKontraindikasi || [];

    const tools = [
      {
        type: "function",
        function: {
          name: "evaluasi_tindakan",
          description: "Evaluasi permintaan tindakan/obat mahasiswa untuk pasien gawat darurat ini.",
          parameters: {
            type: "object",
            properties: {
              hasil: {
                type: "string",
                enum: ["benar", "kontraindikasi", "tidak_efektif"],
                description:
                  "'benar' = cocok dengan salah satu tindakan stabilisasi yang tepat di daftar. 'kontraindikasi' = cocok dengan daftar kontraindikasi ATAU jelas berbahaya/salah secara klinis untuk kondisi spesifik ini. 'tidak_efektif' = tidak berbahaya tapi tidak relevan/tidak membantu stabilisasi kondisi ini.",
              },
              matched_id: {
                type: "string",
                description: `Kalau hasil='benar', WAJIB isi salah satu id berikut (jangan mengarang): ${benar.map((b) => b.id).join(", ")}. Kalau hasil bukan 'benar', isi string kosong.`,
              },
              alasan: {
                type: "string",
                description: "Alasan klinis singkat (1 kalimat, Bahasa Indonesia) — wajib diisi jelas kalau hasil='kontraindikasi'.",
              },
            },
            required: ["hasil", "alasan"],
          },
        },
      },
    ];

    const systemPrompt = `Kamu adalah penilai tindakan klinis dalam simulasi kegawatdaruratan OSCE. Kondisi pasien saat ini: ${kd.kondisiAwal}

Daftar tindakan stabilisasi yang BENAR untuk kasus ini:
${benar.map((b) => `- ${b.id}: ${b.nama}`).join("\n")}

Daftar tindakan yang KONTRAINDIKASI/berbahaya untuk kasus ini:
${kontra.length ? kontra.map((k) => `- ${k.nama}: ${k.alasan}`).join("\n") : "(tidak ada daftar eksplisit — gunakan penilaian klinismu sendiri untuk tindakan yang jelas berbahaya/kontraindikasi mutlak pada kondisi ini)"}

Mahasiswa akan menuliskan tindakan/obat yang ingin diberikan dalam bahasa bebas. Cocokkan secara semantik/klinis ke daftar BENAR. Kalau permintaan jelas cocok dengan daftar kontraindikasi ATAU berbahaya secara klinis, jawab 'kontraindikasi'. Kalau tidak membantu/tidak relevan, jawab 'tidak_efektif'. Kamu WAJIB memanggil fungsi evaluasi_tindakan.`;

    const keyCtx = userKeys.getRequestContext(req);
    const response = await chat({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: cleanPesan },
      ],
      tools,
      toolChoice: { type: "function", function: { name: "evaluasi_tindakan" } },
      max_tokens: 300,
      forceProvider,
      ...keyCtx,
    });

    const toolCalls = response.choices?.[0]?.message?.tool_calls || [];
    const call = toolCalls.find((c) => c.function?.name === "evaluasi_tindakan");

    let hasil = "tidak_efektif";
    let matchedId = "";
    let alasan = "Tindakan ini tidak memberi efek berarti pada kondisi pasien saat ini.";
    if (call) {
      try {
        const args = typeof call.function.arguments === "string" ? JSON.parse(call.function.arguments) : call.function.arguments;
        hasil = ["benar", "kontraindikasi", "tidak_efektif"].includes(args?.hasil) ? args.hasil : "tidak_efektif";
        matchedId = args?.matched_id || "";
        if (args?.alasan) alasan = args.alasan;
      } catch (e) {
        console.warn(`[emergency/tindakan] malformed tool_call JSON: ${e.message}`);
      }
    }

    let item = null;
    if (hasil === "benar") {
      item = benar.find((b) => b.id === matchedId);
      if (!item) hasil = "tidak_efektif";
      else if (done.includes(item.id)) {
        hasil = "tidak_efektif";
        alasan = "Tindakan ini sudah pernah dilakukan sebelumnya, tidak ada efek tambahan.";
      }
    }

    res.json({
      hasil,
      id: item ? item.id : null,
      nama: item ? item.nama : null,
      wajib: item ? !!item.wajib : false,
      efek: item ? item.efek : null,
      efekVital: item ? item.efekVital || null : null,
      alasan,
      _provider: response._provider,
      _model: response._model,
      _byok: !!response._byok,
    });
  } catch (err) {
    console.error("[emergency/tindakan]", err.message);
    res.status(502).json({
      error: "Emergency treatment evaluation failed",
      detail: String(err.message || err),
      attempts: err.attempts || [],
    });
  }
});

module.exports = router;
