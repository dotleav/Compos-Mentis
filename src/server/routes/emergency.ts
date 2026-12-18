import { Router } from "express";
import type { ProviderId } from "../../shared/types.js";
import { loadCase } from "../lib/caseStore.js";
import { AllProvidersFailedError, callChat } from "../lib/providers/client.js";
import { isSafeSlug, MAX_QUERY_LENGTH, sanitizeText } from "../lib/sanitize.js";
import { getRequestKeyContext } from "../lib/userKeys.js";

export const emergencyRouter = Router();

const REFUSALS = [
  "Pasien tidak sadarkan diri, tidak bisa mengikuti instruksi itu sekarang.",
  "Kondisi pasien terlalu tidak stabil — fokus ke tanda vital dan primary survey (ABCDE).",
  "Pasien belum bisa diajak kerja sama. Stabilkan terlebih dahulu.",
];

emergencyRouter.post("/periksa", async (req, res) => {
  try {
    const { kategori, id, query, done = [], forceProvider } = req.body as {
      kategori?: string;
      id?: string;
      query?: string;
      done?: string[];
      forceProvider?: ProviderId;
    };
    if (!kategori || !id || !query || !isSafeSlug(kategori) || !isSafeSlug(id)) {
      res.status(400).json({ error: "Input tidak valid." });
      return;
    }
    const kasus = loadCase(kategori, id);
    if (!kasus?.kegawatdaruratan) {
      res.status(404).json({ error: "Kasus kegawatdaruratan tidak ditemukan." });
      return;
    }

    const kd = kasus.kegawatdaruratan;
    const list = kasus.groundTruth.pemeriksaanFisik.filter(
      (i) => i.kelompok === "vital" || i.kelompok === "survei_primer"
    );
    const cleanQuery = sanitizeText(query, MAX_QUERY_LENGTH);

    const data = await callChat({
      messages: [
        {
          role: "system",
          content: `Cocokkan pemeriksaan gawat darurat (ABCDE/vital) dengan select_findings:\n${list
            .map((c) => `- ${c.id}: ${c.nama}`)
            .join("\n")}`,
        },
        { role: "user", content: cleanQuery },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "select_findings",
            parameters: {
              type: "object",
              properties: { matched_ids: { type: "array", items: { type: "string" } } },
              required: ["matched_ids"],
            },
          },
        },
      ],
      toolChoice: { type: "function", function: { name: "select_findings" } },
      maxTokens: 250,
      forceProvider,
      ...getRequestKeyContext(req),
    });

    const call = data.choices?.[0]?.message?.tool_calls?.find((c) => c.function?.name === "select_findings");
    let ids: string[] = [];
    if (call?.function?.arguments) {
      try {
        const raw = call.function.arguments;
        const args = typeof raw === "string" ? (JSON.parse(raw) as { matched_ids?: string[] }) : raw;
        ids = Array.isArray(args.matched_ids) ? (args.matched_ids as string[]) : [];
      } catch {
        ids = [];
      }
    }

    const results = ids
      .map((mid) => list.find((i) => i.id === mid))
      .filter((i): i is NonNullable<typeof i> => !!i)
      .map((item) => ({
        id: item.id,
        nama: item.nama,
        temuan: kd.kondisiUnstabil?.[item.id] || item.temuan,
        signifikan: !!item.signifikan,
        image: item.image ? `/data/images/${kategori}/${id}/${item.image}` : null,
        alreadyDone: done.includes(item.id),
      }));

    if (!results.length) {
      res.json({
        matched: [],
        results: [
          {
            nama: cleanQuery,
            temuan: REFUSALS[Math.floor(Math.random() * REFUSALS.length)],
            signifikan: false,
            image: null,
            tidakBisa: true,
          },
        ],
        _provider: data._provider,
      });
      return;
    }

    res.json({ matched: ids, results, _provider: data._provider, _byok: data._byok });
  } catch (err) {
    res.status(502).json({
      error: "Emergency exam failed",
      detail: (err as Error).message,
      attempts: err instanceof AllProvidersFailedError ? err.attempts : [],
    });
  }
});

emergencyRouter.post("/tindakan", async (req, res) => {
  try {
    const { kategori, id, pesan, done = [], forceProvider } = req.body as {
      kategori?: string;
      id?: string;
      pesan?: string;
      done?: string[];
      forceProvider?: ProviderId;
    };
    if (!kategori || !id || !pesan || !isSafeSlug(kategori) || !isSafeSlug(id)) {
      res.status(400).json({ error: "Input tidak valid." });
      return;
    }
    const kasus = loadCase(kategori, id);
    if (!kasus?.kegawatdaruratan) {
      res.status(404).json({ error: "Kasus kegawatdaruratan tidak ditemukan." });
      return;
    }
    const kd = kasus.kegawatdaruratan;
    const benar = kd.tindakanBenar || [];
    const kontra = kd.tindakanKontraindikasi || [];

    const data = await callChat({
      messages: [
        {
          role: "system",
          content: `Penilai tindakan gawat darurat. Kondisi awal: ${kd.kondisiAwal}\nBenar:\n${benar
            .map((b) => `- ${b.id}: ${b.nama}`)
            .join("\n")}\nKontraindikasi:\n${kontra.map((k) => `- ${k.nama}: ${k.alasan}`).join("\n") || "-"}\nWAJIB panggil evaluasi_tindakan.`,
        },
        { role: "user", content: sanitizeText(pesan) },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "evaluasi_tindakan",
            parameters: {
              type: "object",
              properties: {
                hasil: { type: "string", enum: ["benar", "kontraindikasi", "tidak_efektif"] },
                matched_id: { type: "string" },
                alasan: { type: "string" },
              },
              required: ["hasil", "alasan"],
            },
          },
        },
      ],
      toolChoice: { type: "function", function: { name: "evaluasi_tindakan" } },
      maxTokens: 250,
      forceProvider,
      ...getRequestKeyContext(req),
    });

    const call = data.choices?.[0]?.message?.tool_calls?.find((c) => c.function?.name === "evaluasi_tindakan");
    let hasil: "benar" | "kontraindikasi" | "tidak_efektif" = "tidak_efektif";
    let matchedId = "";
    let alasan = "Tindakan tidak memberi efek berarti saat ini.";
    if (call?.function?.arguments) {
      try {
        const raw = call.function.arguments;
        const args = typeof raw === "string" ? (JSON.parse(raw) as Record<string, string>) : (raw as Record<string, string>);
        if (args.hasil === "benar" || args.hasil === "kontraindikasi" || args.hasil === "tidak_efektif") hasil = args.hasil;
        matchedId = args.matched_id || "";
        if (args.alasan) alasan = args.alasan;
      } catch {
        // default fallback
      }
    }

    let item = hasil === "benar" ? benar.find((b) => b.id === matchedId) ?? null : null;
    if (hasil === "benar" && !item) hasil = "tidak_efektif";
    if (item && done.includes(item.id)) {
      hasil = "tidak_efektif";
      alasan = "Tindakan ini sudah pernah dilakukan.";
      item = null;
    }

    res.json({
      hasil,
      id: item?.id ?? null,
      nama: item?.nama ?? null,
      wajib: !!item?.wajib,
      efek: item?.efek ?? null,
      efekVital: item?.efekVital ?? null,
      alasan,
      _provider: data._provider,
      _byok: data._byok,
    });
  } catch (err) {
    res.status(502).json({
      error: "Emergency treatment evaluation failed",
      detail: (err as Error).message,
    });
  }
});
