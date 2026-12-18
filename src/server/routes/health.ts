import { Router } from "express";
import type { ProviderHealthItem } from "../../shared/types.js";
import { getServerCooldownStatus } from "../lib/providers/client.js";
import { getProviderConfigs } from "../lib/providers/registry.js";
import { isEncryptionConfigured } from "../lib/secretBox.js";
import { getByokStatus, isByokProvider } from "../lib/userKeys.js";

export const healthRouter = Router();

healthRouter.get("/", (req, res) => {
  res.json({
    ok: true,
    sessionConfigured: !!req.sessionConfigured,
    byokConfigured: isEncryptionConfigured(),
  });
});

healthRouter.get("/providers", (req, res) => {
  const cooldowns = getServerCooldownStatus();
  const byok = req.sessionConfigured && req.sessionId ? getByokStatus(req.sessionId).providers : null;

  const providers: ProviderHealthItem[] = getProviderConfigs().map((p) => ({
    name: p.name,
    label: p.label,
    defaultModel: p.model,
    configured: !!(p.alwaysAvailable || (p.apiKey && p.baseURL)),
    byokSaved: !!(byok && isByokProvider(p.name) && byok[p.name]?.saved),
    alwaysAvailable: !!p.alwaysAvailable,
    coolingDown: !!cooldowns[p.name],
    ...(cooldowns[p.name] || {}),
  }));

  res.json({ providers, timestamp: new Date().toISOString() });
});
