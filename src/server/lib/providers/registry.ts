import type { ProviderId } from "../../../shared/types.js";

export interface ProviderConfig {
  name: ProviderId;
  label: string;
  baseURL: string;
  apiKey: string;
  model: string;
}

export function getClassaiConfig(): ProviderConfig {
  return {
    name: "classai",
    label: "Classai Router",
    baseURL: "https://router.classai.id/v1",
    apiKey: process.env.CLASSAI_API_KEY || "",
    model: process.env.CLASSAI_MODEL || "claude-haiku-4.5",
  };
}
