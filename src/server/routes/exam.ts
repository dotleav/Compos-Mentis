import { Router } from "express";
import type { ProviderId } from "../../shared/types.js";
import { loadCase } from "../lib/caseStore.js";
import { AllProvidersFailedError, callChat } from "../lib/providers/client.js";
import { isSafeSlug, MAX_QUERY_LENGTH, sanitizeText } from "../lib/sanitize.js";
import { getRequestKeyContext } from "../lib/userKeys.js";

export const examRouter = Router();

examRouter.post("/perform", async (req, res) => {
  try {
    const { kategori, id, step, query, done = [], forceProvider } = req.body as {
      kategori?: string;
      id?: string;
      step?: "pf" | "penunjang";
      query?: string;
      done?: string[];
      forceProvider?: ProviderId;
    };

    if (!kategori || !id || !step || !query) {
      res.status(400).json({ error: "kategori, id, step, dan query wajib diisi." });
      return;
    }
    if (step !== "pf" && step !== "penunjang") {
      res.status(400).json({ error: "step harus 'pf' atau 'penunjang'." });
      return;
    }
    if (!isSafeSlug(kategori) || !isSafeSlug(id)) {
      res.status(400).json({ error: "kategori atau id tidak valid." });
      return;
    }

    const cleanQuery = sanitizeText(query, MAX_QUERY_LENGTH);
    if (!cleanQuery) {
      res.status(400).json({ error: "Query kosong." });
      return;
    }

    const kasus = loadCase(kategori, id);
    if (!kasus) {
      res.status(404).json({ error: "Kasus tidak ditemukan." });
      return;
    }

    const list = step === "pf" ? kasus.groundTruth.pemeriksaanFisik : kasus.groundTruth.penunjang;
    const defaultText =
      step === "pf" ? kasus.groundTruth.defaultNormal.pemeriksaanFisik : kasus.groundTruth.defaultNormal.penunjang;
    const catalog = list.map((item) => ({ id: item.id, nama: item.nama }));
    const doneCatalog = catalog.filter((c) => done.includes(c.id));

    const tools = [
      {
        type: "function",
        function: {
          name: "select_findings",
          description: "Pilih id pemeriksaan yang paling cocok dengan permintaan mahasiswa.",
          parameters: {
            type: "object",
            properties: {
              matched_ids: {
                type: "array",
                items: { type: "string" },
                description: `HARUS berasal dari: ${catalog.map((c) => c.id).join(", ")}`,
              },
              unmatched_reason: {
                type: "string",
                enum: ["not_applicable", "specific_test_not_available"],
              },
            },
            required: ["matched_ids"],
          },
        },
      },
    ];

    const systemPrompt = `Kamu adalah pencocok pemeriksaan ${step === "pf" ? "fisik" : "penunjang"} OSCE. WAJIB panggil select_findings.
Daftar tersedia:
${catalog.map((c) => `- ${c.id}: ${c.nama}`).join("\n")}
${doneCatalog.length ? `\nSudah diambil sebelumnya:\n${doneCatalog.map((c) => `- ${c.id}: ${c.nama}`).join("\n")}` : ""}
Pilih entri paling spesifik. Bila tes spesifik diminta tetapi tidak ada di daftar, kembalikan array kosong dengan unmatched_reason="specific_test_not_available".`;

    const keyCtx = getRequestKeyContext(req);
    const data = await callChat({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: cleanQuery },
      ],
      tools,
      toolChoice: { type: "function", function: { name: "select_findings" } },
      maxTokens: 300,
      forceProvider,
      ...keyCtx,
    });

    const call = data.choices?.[0]?.message?.tool_calls?.find((c) => c.function?.name === "select_findings");
    let matchedIds: string[] = [];
    let unmatchedReason: string | null = null;
    if (call?.function?.arguments) {
      try {
        const raw = call.function.arguments;
        const args = typeof raw === "string" ? (JSON.parse(raw) as { matched_ids?: string[]; unmatched_reason?: string }) : raw;
        matchedIds = Array.isArray(args.matched_ids) ? (args.matched_ids as string[]) : [];
        unmatchedReason = typeof args.unmatched_reason === "string" ? args.unmatched_reason : null;
      } catch {
        matchedIds = [];
      }
    }

    const results = matchedIds
      .map((mid) => list.find((item) => item.id === mid))
      .filter((item): item is NonNullable<typeof item> => !!item)
      .map((item) => ({
        id: item.id,
        nama: item.nama,
        temuan: item.temuan,
        signifikan: !!item.signifikan,
        image: item.image ? `/data/images/${kategori}/${id}/${item.image}` : null,
        wajibLapor: !!(item.wajibLapor && item.image),
        alreadyDone: done.includes(item.id),
      }));

    if (!results.length) {
      const text = unmatchedReason === "specific_test_not_available" ? "Tidak ada data." : defaultText;
      res.json({
        matched: [],
        results: [{ nama: cleanQuery, temuan: text, signifikan: false, image: null }],
        _provider: data._provider,
        _byok: data._byok,
      });
      return;
    }

    res.json({ matched: matchedIds, results, _provider: data._provider, _model: data._model, _byok: data._byok });
  } catch (err) {
    res.status(502).json({
      error: "Exam matching failed",
      detail: (err as Error).message,
      attempts: err instanceof AllProvidersFailedError ? err.attempts : [],
    });
  }
});
