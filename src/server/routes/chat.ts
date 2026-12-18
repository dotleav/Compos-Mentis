import { Router, type Response } from "express";
import type { ProviderId } from "../../shared/types.js";
import { MAX_CONTEXT_TOKENS, REPLY_RESERVE_TOKENS } from "../config.js";
import { loadCase } from "../lib/caseStore.js";
import { estimateTokens, fitHistoryToBudget } from "../lib/contextWindow.js";
import { buildAnamnesisPrompt } from "../lib/prompts.js";
import { AllProvidersFailedError, callChat, callChatStream } from "../lib/providers/client.js";
import { isSafeSlug, MAX_MESSAGE_LENGTH, sanitizeHistory, sanitizeText } from "../lib/sanitize.js";
import { getRequestKeyContext } from "../lib/userKeys.js";

export const chatRouter = Router();

function sendSse(res: Response, payload: unknown): void {
  if (!res.writableEnded && !res.destroyed) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
}

function prepareAnamnesis(body: { kategori?: string; id?: string; history?: unknown; message?: unknown }) {
  const { kategori, id, history = [], message } = body;
  if (!kategori || !id || !message) return { error: "kategori, id, dan message wajib diisi.", status: 400 };
  if (!isSafeSlug(kategori) || !isSafeSlug(id)) return { error: "kategori atau id tidak valid.", status: 400 };

  const cleanMessage = sanitizeText(message, MAX_MESSAGE_LENGTH);
  if (!cleanMessage) return { error: "Pesan kosong.", status: 400 };
  const cleanHistory = sanitizeHistory(history, MAX_MESSAGE_LENGTH);

  const kasus = loadCase(kategori, id);
  if (!kasus) return { error: "Kasus tidak ditemukan.", status: 404 };

  const { systemPrompt, reminderText } = buildAnamnesisPrompt(kasus);
  const systemTokens = estimateTokens(systemPrompt) + estimateTokens(reminderText) + estimateTokens(cleanMessage);
  const { history: trimmed } = fitHistoryToBudget(cleanHistory, {
    systemTokens,
    reserveTokens: REPLY_RESERVE_TOKENS,
    maxContextTokens: MAX_CONTEXT_TOKENS,
  });

  return {
    messages: [
      { role: "system" as const, content: systemPrompt },
      ...trimmed,
      { role: "user" as const, content: `${cleanMessage}${reminderText}` },
    ],
  };
}

chatRouter.post("/anamnesis", async (req, res) => {
  const prep = prepareAnamnesis(req.body || {});
  if ("error" in prep) {
    res.status(prep.status ?? 400).json({ error: prep.error });
    return;
  }
  try {
    const keyCtx = getRequestKeyContext(req);
    const data = await callChat({
      messages: prep.messages,
      temperature: 0.3,
      maxTokens: 140,
      forceProvider: req.body?.forceProvider as ProviderId | undefined,
      ...keyCtx,
    });
    res.json({
      reply: data.choices?.[0]?.message?.content || "",
      _provider: data._provider,
      _model: data._model,
      _byok: data._byok,
    });
  } catch (err) {
    const e = err as Error;
    res.status(502).json({
      error: "Gagal mendapatkan respons AI.",
      detail: e.message,
      attempts: err instanceof AllProvidersFailedError ? err.attempts : [],
    });
  }
});

chatRouter.post("/anamnesis-stream", async (req, res) => {
  const prep = prepareAnamnesis(req.body || {});
  if ("error" in prep) {
    res.status(prep.status ?? 400).json({ error: prep.error });
    return;
  }

  const abortController = new AbortController();
  req.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  try {
    const keyCtx = getRequestKeyContext(req);
    const result = await callChatStream({
      messages: prep.messages,
      temperature: 0.3,
      maxTokens: 140,
      forceProvider: req.body?.forceProvider as ProviderId | undefined,
      signal: abortController.signal,
      ...keyCtx,
      onDelta: (delta) => sendSse(res, { delta }),
    });
    sendSse(res, { done: true, provider: result.provider, model: result.model, byok: result.byok });
  } catch (err) {
    if (!abortController.signal.aborted) {
      sendSse(res, { error: (err as Error).message || "Semua provider gagal." });
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
});

chatRouter.post("/empati", async (req, res) => {
  try {
    const cleanHistory = sanitizeHistory(req.body?.history ?? []);
    const questions = cleanHistory
      .filter((h) => h.role === "user")
      .map((h, i) => `${i + 1}. ${h.content}`)
      .join("\n");

    if (!questions) {
      res.json({ nama: false, pekerjaan: false, tempatTinggal: false, pendamping: false });
      return;
    }

    const keyCtx = getRequestKeyContext(req);
    const data = await callChat({
      messages: [
        {
          role: "system",
          content:
            'Nilai apakah mahasiswa MENANYAKAN 4 hal ini selama anamnesis: "nama", "pekerjaan", "tempatTinggal", "pendamping". Jawab HANYA JSON valid: {"nama":bool,"pekerjaan":bool,"tempatTinggal":bool,"pendamping":bool}',
        },
        { role: "user", content: questions },
      ],
      temperature: 0,
      maxTokens: 120,
      forceProvider: req.body?.forceProvider as ProviderId | undefined,
      ...keyCtx,
    });

    const raw = data.choices?.[0]?.message?.content || "{}";
    const match = raw.match(/\{[\s\S]*\}/);
    const parsed = match ? (JSON.parse(match[0]) as Record<string, unknown>) : {};
    res.json({
      nama: !!parsed.nama,
      pekerjaan: !!parsed.pekerjaan,
      tempatTinggal: !!parsed.tempatTinggal,
      pendamping: !!parsed.pendamping,
      _provider: data._provider,
    });
  } catch (err) {
    res.json({
      nama: false,
      pekerjaan: false,
      tempatTinggal: false,
      pendamping: false,
      _error: (err as Error).message,
    });
  }
});
