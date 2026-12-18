import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, "../..");
export const DATA_DIR = path.join(ROOT_DIR, "data");
export const CASES_DIR = path.join(DATA_DIR, "cases");
export const IMAGES_DIR = path.join(DATA_DIR, "images");
export const SESSIONS_DIR = path.join(DATA_DIR, "sessions");
export const WEB_DIST_DIR = path.join(ROOT_DIR, "dist", "web");

export const PORT = Number(process.env.PORT) || 3000;
export const IS_PROD = process.env.NODE_ENV === "production";

export const PROVIDER_TIMEOUT_MS = Number(process.env.PROVIDER_TIMEOUT_MS) || 20_000;
export const STREAM_IDLE_TIMEOUT_MS = Number(process.env.STREAM_IDLE_TIMEOUT_MS) || 15_000;
export const MAX_CONTEXT_TOKENS = 5000;
export const REPLY_RESERVE_TOKENS = 250;
