import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import cors from "cors";
import express from "express";
import { IMAGES_DIR, PORT, WEB_DIST_DIR } from "./config.js";
import { sessionMiddleware } from "./lib/session.js";
import { casesRouter } from "./routes/cases.js";
import { chatRouter } from "./routes/chat.js";
import { emergencyRouter } from "./routes/emergency.js";
import { examRouter } from "./routes/exam.js";
import { healthRouter } from "./routes/health.js";
import { keysRouter } from "./routes/keys.js";

const app = express();
app.disable("x-powered-by");

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(sessionMiddleware);

app.use("/api/cases", casesRouter);
app.use("/api/chat", chatRouter);
app.use("/api/exam", examRouter);
app.use("/api/emergency", emergencyRouter);
app.use("/api/keys", keysRouter);
app.use("/api/health", healthRouter);

app.use("/data/images", express.static(IMAGES_DIR));

if (fs.existsSync(WEB_DIST_DIR)) {
  app.use(express.static(WEB_DIST_DIR));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(WEB_DIST_DIR, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(`Compos Mentis v2 running on http://localhost:${PORT}`);
});
