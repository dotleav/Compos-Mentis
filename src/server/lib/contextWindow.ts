import type { SimpleMsg } from "./sanitize.js";

export function estimateTokens(text = ""): number {
  return text ? Math.ceil(text.length / 4) : 0;
}

export function estimateMessageTokens(msg: SimpleMsg): number {
  return estimateTokens(msg.content) + 4;
}

export function fitHistoryToBudget(
  history: SimpleMsg[],
  opts: {
    systemTokens: number;
    reserveTokens: number;
    maxContextTokens: number;
    minMessages?: number;
    maxMessages?: number;
  }
): { history: SimpleMsg[]; usedTokens: number; droppedCount: number } {
  if (!history.length) return { history: [], usedTokens: 0, droppedCount: 0 };

  const minMessages = opts.minMessages ?? 2;
  const maxMessages = opts.maxMessages ?? 40;
  const budget = Math.max(0, opts.maxContextTokens - opts.systemTokens - opts.reserveTokens);

  const kept: SimpleMsg[] = [];
  let used = 0;

  for (let i = history.length - 1; i >= 0 && kept.length < maxMessages; i--) {
    const cost = estimateMessageTokens(history[i]);
    if (used + cost > budget && kept.length >= minMessages) break;
    kept.unshift(history[i]);
    used += cost;
  }

  return { history: kept, usedTokens: used, droppedCount: history.length - kept.length };
}
