import { Router, type Request, type Response } from "express";
import { testProviderKey, type UserCredential } from "../lib/providers/client.js";
import {
  clearAllByokKeys,
  getByokStatus,
  getDecryptedKeys,
  isByokProvider,
  removeByokKey,
  saveByokKey,
  updateByokPreferences,
} from "../lib/userKeys.js";

export const keysRouter = Router();

function ensureSession(req: Request, res: Response): string | null {
  if (!req.sessionConfigured || !req.sessionId) {
    res.status(503).json({ error: "SESSION_SECRET belum diset di .env server." });
    return null;
  }
  return req.sessionId;
}

keysRouter.get("/status", (req, res) => {
  const sid = ensureSession(req, res);
  if (!sid) return;
  res.json(getByokStatus(sid));
});

keysRouter.put("/preferences", (req, res) => {
  const sid = ensureSession(req, res);
  if (!sid) return;
  try {
    const preferences = updateByokPreferences(sid, req.body || {});
    res.json({ ok: true, preferences });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

keysRouter.post("/:provider/test", async (req, res) => {
  const sid = ensureSession(req, res);
  if (!sid) return;
  const { provider } = req.params;
  if (!isByokProvider(provider)) {
    res.status(400).json({ error: `Provider "${provider}" tidak dikenal.` });
    return;
  }

  let creds = (req.body || {}) as UserCredential;
  const hasInline = !!(creds.apiKey?.trim() || creds.apiToken?.trim() || creds.accountId?.trim());
  if (!hasInline) {
    const saved = getDecryptedKeys(sid)[provider];
    if (!saved) {
      res.status(400).json({ ok: false, error: "Masukkan API key terlebih dahulu atau simpan key untuk dites." });
      return;
    }
    creds = { ...saved, ...(creds.model?.trim() ? { model: creds.model.trim() } : {}) };
  }

  const result = await testProviderKey(provider, creds);
  res.status(result.ok ? 200 : 400).json(result);
});

keysRouter.post("/:provider", (req, res) => {
  const sid = ensureSession(req, res);
  if (!sid) return;
  const { provider } = req.params;
  if (!isByokProvider(provider)) {
    res.status(400).json({ error: `Provider "${provider}" tidak dikenal.` });
    return;
  }
  try {
    saveByokKey(sid, provider, (req.body || {}) as UserCredential);
    res.json({ ok: true, status: getByokStatus(sid) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

keysRouter.delete("/:provider", (req, res) => {
  const sid = ensureSession(req, res);
  if (!sid) return;
  const { provider } = req.params;
  if (!isByokProvider(provider)) {
    res.status(400).json({ error: `Provider "${provider}" tidak dikenal.` });
    return;
  }
  const ok = removeByokKey(sid, provider);
  res.json({ ok, status: getByokStatus(sid) });
});

keysRouter.delete("/", (req, res) => {
  const sid = ensureSession(req, res);
  if (!sid) return;
  const removed = clearAllByokKeys(sid);
  res.json({ ok: true, removed, status: getByokStatus(sid) });
});
