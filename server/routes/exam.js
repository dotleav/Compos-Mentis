"use strict";

const express = require("express");
const router = express.Router();
const { chat } = require("../lib/providers");
const userKeys = require("../lib/userKeys");
const { loadCase } = require("../lib/caseLoader");
const { sanitizeText, isSafeSlug, MAX_QUERY_LENGTH } = require("../lib/sanitize");

/**
 * POST /api/exam/perform
 * Semantic matching via forced tool-use call; clinical finding text is always
 * looked up deterministically from the case JSON.
 */
router.post("/perform", async (req, res) => {
  try {
    const { kategori, id, step, query, done = [], forceProvider } = req.body;
    if (!kategori || !id || !step || !query) {
      return res.status(400).json({ error: "kategori, id, step, and query are required" });
    }
    if (!["pf", "penunjang"].includes(step)) {
      return res.status(400).json({ error: "step must be 'pf' or 'penunjang'" });
    }
    if (!isSafeSlug(kategori) || !isSafeSlug(id)) {
      return res.status(400).json({ error: "Invalid kategori or id" });
    }

    const cleanQuery = sanitizeText(query, { maxLength: MAX_QUERY_LENGTH });
    if (!cleanQuery) {
      return res.status(400).json({ error: "query is empty after sanitization" });
    }

    const kasus = loadCase(kategori, id);
    if (!kasus) return res.status(404).json({ error: "Case not found" });

    const list =
      step === "pf" ? kasus.groundTruth.pemeriksaanFisik : kasus.groundTruth.penunjang;
    const defaultText =
      step === "pf"
        ? kasus.groundTruth.defaultNormal.pemeriksaanFisik
        : kasus.groundTruth.defaultNormal.penunjang;
    const NO_DATA_TEXT = "Tidak ada data.";

    const catalog = list.map((item) => ({ id: item.id, nama: item.nama }));
    const doneCatalog = catalog.filter((c) => done.includes(c.id));

    const tools = [
      {
        type: "function",
        function: {
          name: "select_findings",
          description:
            "Pilih satu atau lebih pemeriksaan dari daftar yang tersedia yang paling cocok dengan permintaan mahasiswa. Jika tidak ada yang benar-benar cocok/relevan secara klinis, kembalikan array kosong dan isi unmatched_reason.",
          parameters: {
            type: "object",
            properties: {
              matched_ids: {
                type: "array",
                items: { type: "string" },
                description: `id pemeriksaan yang cocok dengan permintaan mahasiswa. HARUS salah satu dari id berikut (jangan mengarang id lain): ${catalog.map((c) => c.id).join(", ")}. Pilih HANYA entri yang paling spesifik/sempit yang sesuai persis dengan permintaan — jangan pilih entri gabungan/lengkap kecuali mahasiswa secara eksplisit meminta hal yang luas/menyeluruh.`,
              },
              unmatched_reason: {
                type: "string",
                enum: ["not_applicable", "specific_test_not_available"],
                description:
                  "WAJIB diisi kalau matched_ids kosong (abaikan kalau matched_ids ada isinya). 'specific_test_not_available' = mahasiswa meminta pemeriksaan/tes tertentu yang bernama spesifik (mis. EKG, HbA1c, USG, foto rontgen tertentu) ATAU teknik pemeriksaan spesifik pada region yang SUDAH pernah diperiksa dengan teknik lain — dan kasus ini TIDAK punya data terpisah untuk itu. 'not_applicable' = permintaan itu manuver rutin/umum yang wajar diasumsikan normal walau tidak didaftar terpisah di kasus ini.",
              },
            },
            required: ["matched_ids"],
          },
        },
      },
    ];

    const systemPrompt = `Kamu adalah sistem pencocokan permintaan pemeriksaan ${
      step === "pf" ? "fisik" : "penunjang"
    } dalam simulasi OSCE. Mahasiswa akan menuliskan pemeriksaan yang ingin mereka lakukan/pesan dalam bahasa bebas (boleh singkatan, boleh istilah awam). Tugasmu HANYA mencocokkan ke daftar pemeriksaan yang tersedia di kasus ini — jangan pernah membuat hasil pemeriksaan sendiri. Kamu WAJIB memanggil fungsi select_findings untuk menjawab, jangan menjawab dengan teks biasa.

Daftar pemeriksaan yang tersedia di kasus ini:
${catalog.map((c) => `- ${c.id}: ${c.nama}`).join("\n")}
${
  doneCatalog.length
    ? `\nPemeriksaan yang SUDAH PERNAH diambil mahasiswa sebelumnya di sesi ini (jangan asal kembalikan id yang sama ini lagi untuk permintaan yang jelas-jelas menanyakan TEKNIK/KOMPONEN BERBEDA pada region yang sama):\n${doneCatalog.map((c) => `- ${c.id}: ${c.nama}`).join("\n")}`
    : ""
}

Cocokkan secara semantik/klinis (misalnya "denyut jantung" = nadi, "dada difoto" = foto thorax, "jantung didengerin" = auskultasi jantung). Jika permintaan mahasiswa relevan secara klinis tapi tidak ada di daftar, kembalikan array kosong.

PENTING SOAL GRANULARITAS — kalau di daftar ADA entri sempit yang cocok persis DAN entri luas yang mencakupnya, pilih HANYA entri paling sempit yang sesuai permintaan mahasiswa — JANGAN kembalikan entri luas kecuali mahasiswa secara eksplisit meminta hal yang luas/lengkap/menyeluruh.`;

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
    let unmatchedReason = null;
    if (call) {
      const rawArgs = call.function.arguments;
      try {
        const args = typeof rawArgs === "string" ? JSON.parse(rawArgs) : rawArgs;
        matchedIds = Array.isArray(args?.matched_ids) ? args.matched_ids : [];
        unmatchedReason = args?.unmatched_reason || null;
      } catch (parseErr) {
        console.warn(
          `[exam/perform] malformed tool_call JSON from "${response._provider}": ${parseErr.message}`
        );
      }
    }

    if (matchedIds.length === 0) {
      const text = unmatchedReason === "specific_test_not_available" ? NO_DATA_TEXT : defaultText;
      return res.json({
        matched: [],
        results: [{ nama: cleanQuery, temuan: text, signifikan: false, image: null }],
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
        temuan: item.temuan,
        signifikan: item.signifikan,
        image: item.image ? `/data/images/${kategori}/${id}/${item.image}` : null,
        wajibLapor: !!(item.wajibLapor && item.image),
        alreadyDone: done.includes(item.id),
      }));

    if (results.length === 0) {
      return res.json({
        matched: [],
        results: [{ nama: cleanQuery, temuan: defaultText, signifikan: false, image: null }],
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
    console.error("[exam/perform]", err.message);
    res.status(502).json({
      error: "Exam matching failed",
      detail: String(err.message || err),
      attempts: err.attempts || [],
    });
  }
});

module.exports = router;
