export const MAX_MESSAGE_LENGTH = 800;
export const MAX_QUERY_LENGTH = 200;

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\uFEFF]/g;
const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g;
const MULTI_BLANK_LINES_RE = /\n{3,}/g;
const MULTI_SPACE_RE = /[ \t]{3,}/g;
const CHAR_FLOOD_RE = /(.)\1{6,}/g;
const SAFE_SLUG_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function sanitizeText(input: unknown, maxLength = MAX_MESSAGE_LENGTH): string {
  if (typeof input !== "string") return "";
  let text = input
    .normalize("NFKC")
    .replace(ZERO_WIDTH_RE, "")
    .replace(CONTROL_CHARS_RE, "")
    .replace(CHAR_FLOOD_RE, "$1$1$1$1")
    .replace(MULTI_BLANK_LINES_RE, "\n\n")
    .replace(MULTI_SPACE_RE, " ")
    .trim();

  if (text.length > maxLength) {
    let cut = text.slice(0, maxLength);
    const lastSpace = cut.lastIndexOf(" ");
    if (lastSpace > maxLength * 0.8) cut = cut.slice(0, lastSpace);
    text = `${cut.trim()}…`;
  }
  return text;
}

export interface SimpleMsg {
  role: "user" | "assistant";
  content: string;
}

export function sanitizeHistory(history: unknown, maxLength = MAX_MESSAGE_LENGTH): SimpleMsg[] {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (h): h is { role?: string; content: string } =>
        !!h && typeof (h as { content?: unknown }).content === "string" && (h as { content: string }).content.trim() !== ""
    )
    .map((h) => ({
      role: h.role === "assistant" ? "assistant" : "user",
      content: sanitizeText(h.content, maxLength),
    }));
}

export function isSafeSlug(value: unknown): value is string {
  return typeof value === "string" && SAFE_SLUG_RE.test(value);
}
