require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");

const casesRouter = require("./routes/cases");
const chatRouter = require("./routes/chat");
const chatStreamRouter = require("./routes/chatStream");
const examRouter = require("./routes/exam");
const emergencyRouter = require("./routes/emergency");
const customCasesRouter = require("./routes/customCases");
const driveRouter = require("./routes/drive");
const keysRouter = require("./routes/keys");
const { sessionMiddleware } = require("./lib/session");
const { PROVIDERS, getCooldownStatus } = require("./lib/providers");
const userKeys = require("./lib/userKeys");

(function validateEnv() {
  const warnings = [];
  if (!process.env.SESSION_SECRET) {
    warnings.push(
      "SESSION_SECRET not set — BYOK API keys and Google Drive will be disabled. Generate with: openssl rand -hex 32"
    );
  }
  if (process.env.SESSION_SECRET && !process.env.KEY_ENCRYPTION_SECRET) {
    warnings.push(
      "KEY_ENCRYPTION_SECRET not set — BYOK key saving will be disabled. Generate with: openssl rand -hex 32"
    );
  }
  const hasAnyProvider = PROVIDERS.some((p) => !p.alwaysAvailable && p.apiKey && p.baseURL);
  if (!hasAnyProvider) {
    warnings.push(
      "No cloud AI provider API keys configured in .env. Users can still add their own keys (BYOK) or run Ollama locally."
    );
  }
  for (const w of warnings) console.warn(`[startup] WARNING: ${w}`);
})();

const app = express();
app.disable("x-powered-by");
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(sessionMiddleware);

app.use(express.static(path.join(__dirname, "..", "public")));
app.use("/data/images", express.static(path.join(__dirname, "..", "data", "images")));

app.use("/api/cases", casesRouter);
app.use("/api/chat", chatRouter);
app.use("/api/chat", chatStreamRouter);
app.use("/api/exam", examRouter);
app.use("/api/emergency", emergencyRouter);
app.use("/api/custom-cases", customCasesRouter);
app.use("/api/drive", driveRouter);
app.use("/api/keys", keysRouter);

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    sessionConfigured: !!req.sessionConfigured,
    byokConfigured: userKeys.isConfigured(),
  });
});

app.get("/api/health/providers", (req, res) => {
  const cooldowns = getCooldownStatus();
  const savedKeys = req.sessionConfigured ? userKeys.getStatus(req.sessionId).providers : {};
  const providers = PROVIDERS.map((p) => ({
    name: p.name,
    label: p.label || p.name,
    defaultModel: p.model,
    configured: !!(p.alwaysAvailable || (p.apiKey && p.baseURL)),
    byokSaved: !!(savedKeys[p.name] && savedKeys[p.name].saved),
    alwaysAvailable: !!p.alwaysAvailable,
    coolingDown: !!cooldowns[p.name],
    ...(cooldowns[p.name] || {}),
  }));
  res.json({ providers, timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`Compos Mentis OSCE simulator running on http://localhost:${PORT}`);
});
