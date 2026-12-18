"use strict";

const express = require("express");
const router = express.Router();
const { chat } = require("../lib/providers");
const userKeys = require("../lib/userKeys");
const { loadCase } = require("../lib/caseLoader");
const { sanitizeText, sanitizeHistory, isSafeSlug, MAX_MESSAGE_LENGTH } = require("../lib/sanitize");
const { estimateTokens, fitHistoryToBudget } = require("../lib/contextWindow");
const { buildAnamnesisPrompt } = require("../lib/prompts");

const MAX_CONTEXT_TOKENS = 5000;
const REPLY_RESERVE_TOKENS = 250;

/**
 * POST /api/chat/anamnesis
 * Non-streaming patient roleplay endpoint using shared prompts.js and
 * unified providers.js (with full BYOK + preferredProvider routing).
 */
router.post("/anamnesis", async (req, res) => {
  try {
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

    const keyCtx = userKeys.getRequestContext(req);
    const response = await chat({
      messages,
      temperature: 0.3,
      max_tokens: 140,
      forceProvider,
      ...keyCtx,
    });
    const text = response.choices?.[0]?.message?.content || "";

    res.json({
      reply: text,
      _provider: response._provider,
      _model: response._model,
      _byok: !!response._byok,
    });
  } catch (err) {
    console.error("[chat/anamnesis]", err.message);
    res.status(502).json({
      error: "Gagal mendapatkan respons AI",
      detail: String(err.message || err),
      attempts: err.attempts || [],
    });
  }
});

/**
 * POST /api/chat/empati
 * Classifies whether the student asked rapport-building questions.
 */
router.post("/empati", async (req, res) => {
  try {
    const { history = [], forceProvider } = req.body;
    const cleanHistory = sanitizeHistory(history);

    const studentQuestions = cleanHistory
      .filter((h) => h.role === "user")
      .map((h, i) => `${i + 1}. ${h.content}`)
      .join("\n");

    if (!studentQuestions) {
      return res.json({ nama: false, pekerjaan: false, tempatTinggal: false, pendamping: false });
    }

    const systemPrompt = `Kamu adalah penilai (rater) simulasi OSCE. Tugasmu HANYA membaca daftar pertanyaan yang diajukan mahasiswa kepada pasien selama sesi anamnesis, lalu menentukan apakah mahasiswa itu MENANYAKAN (bukan menjawab, bukan mengasumsikan) 4 hal berikut, kapan saja selama sesi — boleh dengan kalimat apapun, tidak harus persis sama:
1. "nama": menanyakan nama pasien (mis. "Namanya siapa, Bu?", "Boleh tahu nama Bapak?", "Dengan siapa saya bicara ini?")
2. "pekerjaan": menanyakan pekerjaan/aktivitas sehari-hari pasien (mis. "Sehari-hari kerja apa?", "Kesehariannya ngapain aja, Pak?")
3. "tempatTinggal": menanyakan di mana pasien tinggal (mis. "Sekarang tinggal di mana?", "Rumahnya di daerah mana?")
4. "pendamping": menanyakan siapa yang mengantar/menemani pasien ke tempat periksa (mis. "Ke sini diantar siapa?", "Datang sendiri atau ditemani?")

Jawab HANYA dengan JSON valid, tanpa teks lain, tanpa markdown, format persis:
{"nama": true/false, "pekerjaan": true/false, "tempatTinggal": true/false, "pendamping": true/false}`;

    const keyCtx = userKeys.getRequestContext(req);
    const response = await chat({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `Daftar pertanyaan mahasiswa selama sesi ini:\n${studentQuestions}` },
      ],
      temperature: 0,
      max_tokens: 150,
      forceProvider,
      ...keyCtx,
    });
    const raw = response.choices?.[0]?.message?.content || "{}";
    const match = raw.match(/\{[\s\S]*\}/);
    let parsed = { nama: false, pekerjaan: false, tempatTinggal: false, pendamping: false };
    if (match) {
      try {
        const j = JSON.parse(match[0]);
        parsed = {
          nama: !!j.nama,
          pekerjaan: !!j.pekerjaan,
          tempatTinggal: !!j.tempatTinggal,
          pendamping: !!j.pendamping,
        };
      } catch {
        // default false
      }
    }

    res.json({
      ...parsed,
      _provider: response._provider,
      _byok: !!response._byok,
    });
  } catch (err) {
    console.error("[chat/empati]", err.message);
    res.json({
      nama: false,
      pekerjaan: false,
      tempatTinggal: false,
      pendamping: false,
      _error: String(err.message || err),
    });
  }
});

module.exports = router;