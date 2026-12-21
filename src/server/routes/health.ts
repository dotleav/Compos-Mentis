import { Router } from "express";
import type { ProviderHealthItem } from "../../shared/types.js";
import { getServerCooldownStatus } from "../lib/providers/client.js";
import { getClassaiConfig } from "../lib/providers/registry.js";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  const p = getClassaiConfig();
  res.json({
    ok: true,
    aiConfigured: !!p.apiKey,
    provider: p.name,
    model: p.model,
  });
});

healthRouter.get("/providers", (_req, res) => {
  const p = getClassaiConfig();
  const cooldown = getServerCooldownStatus();
  const item: ProviderHealthItem = {
    name: p.name,
    label: p.label,
    defaultModel: p.model,
    configured: !!p.apiKey,
    coolingDown: !!cooldown.coolingUntil,
    ...cooldown,
  };

  res.json({ providers: [item], timestamp: new Date().toISOString() });
});
