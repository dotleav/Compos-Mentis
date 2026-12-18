"use strict";

/**
 * POST /api/chat/anamnesis-stream
 *
 * Streaming SSE variant of /api/chat/anamnesis.
 * Shares the exact same prompt builders (lib/prompts.js) and unified
 * provider/BYOK/circuit-breaker client (lib/providers.js).
 */

const express = require("express");
const router = express.Router();
const { chatStream } = require("../lib/providers");
const userKeys = require("../lib/userKeys");
const { loadCase } = require("../lib/caseLoader");
const { sanitizeText, sanitizeHistory, isSafeSlug, MAX_MESSAGE_LENGTH } = require("../lib/sanitize");
const { estimateTokens, fitHistoryToBudget } = require("../lib/contextWindow");
const { buildAnamnesisPrompt } = require("../lib/prompts");

const MAX_CONTEXT_TOKENS = 5000;
const REPLY_RESERVE_TOKENS = 250;

function sendEvent(res, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

router.post("/anamnesis-stream", async (req, res) => {
  const { kategori, id, history = [], message, forceProvider } = req.body;

  if (!kategori || !id || !message) {
    return res.status(400).json({ error: "kategori, id, and message are required" });
  }
  if (!isSafeSlug(kategori) || !isSafeSlug(id)) {
    return res.status(400).json({ error: "Invalid kategori or id" });
  }

  const cleanMessage = sanitizeText(message, { maxLength: MAX_MESSAGE_LENGTH });
  if (!cleanMessage) {
    return res.status(400).json({ error: "message is empty after sanitization" });
  }
  const cleanHistory = sanitizeHistory(history, { maxLength: MAX_MESSAGE_LENGTH });

  const kasus = loadCase(kategori, id);
  if (!kasus) return res.status(404).json({ error: "Case not found" });

  const { systemPrompt, reminderText } = buildAnamnesisPrompt(kasus);
  const fixedTokens =
    estimateTokens(systemPrompt) +
    estimateTokens(reminderText) +
    estimateTokens(cleanMessage);

  const { history: trimmedHistory } = fitHistoryToBudget(cleanHistory, {
    systemTokens: fixedTokens,
    reserveTokens: REPLY_RESERVE_TOKENS,
    maxContextTokens: MAX_CONTEXT_TOKENS,
  });

  const messages = [
    { role: "system", content: systemPrompt },
    ...trimmedHistory,
    { role: "user", content: cleanMessage + reminderText },
  ];

  // Abort upstream provider request if the student closes the tab or cancels.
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
    const keyCtx = userKeys.getRequestContext(req);
    const result = await chatStream({
      messages,
      temperature: 0.3,
      max_tokens: 140,
      forceProvider,
      signal: abortController.signal,
      ...keyCtx,
      onDelta(delta) {
        sendEvent(res, { delta });
      },
    });
    sendEvent(res, {
      done: true,
      provider: result._provider,
      model: result._model,
      byok: !!result._byok,
    });
  } catch (err) {
    if (!abortController.signal.aborted) {
      console.error("[chat/anamnesis-stream]", err.message);
      sendEvent(res, { error: String(err.message || "Semua provider gagal") });
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
});

module.exports = router;
