"use strict";

/**
 * BYOK ("Bring Your Own API Key") management API.
 * Scoped strictly to req.sessionId (signed httpOnly cookie) — each browser
 * manages only its own encrypted keys and routing preferences.
 */

const express = require("express");
const userKeys = require("../lib/userKeys");
const { testProviderKey } = require("../lib/providers");

const router = express.Router();

function requireSession(req, res) {
  if (!req.sessionConfigured) {
    res.status(503).json({
      error: "SESSION_SECRET belum diset di server. Lihat .env.example.",
    });
    return false;
  }
  return true;
}

// GET /api/keys/status — metadata, masked hints, and routing preferences
router.get("/status", (req, res) => {
  if (!requireSession(req, res)) return;
  res.json(userKeys.getStatus(req.sessionId));
});

// PUT /api/keys/preferences — { preferredProvider, fallbackToServer }
router.put("/preferences", (req, res) => {
  if (!requireSession(req, res)) return;
  try {
    const prefs = userKeys.setPreferences(req.sessionId, req.body || {});
    res.json({ ok: true, preferences: prefs });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// POST /api/keys/:provider/test — live ping using unsaved form credentials OR saved session key
router.post("/:provider/test", async (req, res) => {
  if (!requireSession(req, res)) return;
  const { provider } = req.params;
  if (!userKeys.PROVIDER_FIELDS[provider]) {
    return res.status(400).json({ error: `Provider "${provider}" tidak dikenal.` });
  }

  let credentials = req.body || {};
  const hasInlineCred = userKeys.PROVIDER_FIELDS[provider].some(
    (f) => credentials[f] && String(credentials[f]).trim()
  );

  if (!hasInlineCred) {
    const saved = userKeys.getDecrypted(req.sessionId)[provider];
    if (!saved) {
      return res.status(400).json({
        ok: false,
        error: "Masukkan API key terlebih dahulu atau simpan key untuk dites.",
      });
    }
    credentials = { ...saved, ...(credentials.model ? { model: String(credentials.model).trim() } : {}) };
  }

  const result = await testProviderKey(provider, credentials);
  res.status(result.ok ? 200 : 400).json(result);
});

// POST /api/keys/:provider — save key(s) + optional custom model override
router.post("/:provider", (req, res) => {
  if (!requireSession(req, res)) return;
  const { provider } = req.params;
  if (!userKeys.PROVIDER_FIELDS[provider]) {
    return res.status(400).json({ error: `Provider "${provider}" tidak dikenal.` });
  }
  try {
    userKeys.setKey(req.sessionId, provider, req.body || {});
    res.json({ ok: true, status: userKeys.getStatus(req.sessionId) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// DELETE /api/keys/:provider — remove one provider's saved key
router.delete("/:provider", (req, res) => {
  if (!requireSession(req, res)) return;
  const { provider } = req.params;
  const ok = userKeys.removeKey(req.sessionId, provider);
  res.json({ ok, status: userKeys.getStatus(req.sessionId) });
});

// DELETE /api/keys — clear all saved keys for this browser session
router.delete("/", (req, res) => {
  if (!requireSession(req, res)) return;
  const removed = userKeys.clearAll(req.sessionId);
  res.json({ ok: true, removed, status: userKeys.getStatus(req.sessionId) });
});

module.exports = router;
