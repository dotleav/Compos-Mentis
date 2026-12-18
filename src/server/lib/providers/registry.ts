import type { ByokProviderId, ProviderId, ProviderMeta } from "../../../shared/types.js";

export interface ProviderConfig {
  name: ProviderId;
  label: string;
  baseURL: string;
  apiKey: string;
  model: string;
  alwaysAvailable?: boolean;
  extraHeaders?: Record<string, string>;
  extraBody?: Record<string, unknown>;
}

export function getProviderConfigs(): ProviderConfig[] {
  return [
    {
      name: "groq",
      label: "Groq",
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: process.env.GROQ_API_KEY || "",
      model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    },
    {
      name: "cerebras",
      label: "Cerebras",
      baseURL: "https://api.cerebras.ai/v1",
      apiKey: process.env.CEREBRAS_API_KEY || "",
      model: process.env.CEREBRAS_MODEL || "gpt-oss-120b",
    },
    {
      name: "gemini",
      label: "Google Gemini",
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: process.env.GEMINI_API_KEY || "",
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    },
    {
      name: "openrouter",
      label: "OpenRouter",
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: process.env.OPENROUTER_API_KEY || "",
      model: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.1-8b-instruct:free",
      extraHeaders: {
        "HTTP-Referer": process.env.APP_URL || "http://localhost:3000",
        "X-Title": "Compos Mentis OSCE Simulator",
      },
    },
    {
      name: "classai",
      label: "Classai Router",
      baseURL: "https://router.classai.id/v1",
      apiKey: process.env.CLASSAI_API_KEY || "",
      model: process.env.CLASSAI_MODEL || "claude-haiku-4.5",
    },
    {
      name: "mistral",
      label: "Mistral",
      baseURL: "https://api.mistral.ai/v1",
      apiKey: process.env.MISTRAL_API_KEY || "",
      model: process.env.MISTRAL_MODEL || "mistral-small-latest",
    },
    {
      name: "nvidia",
      label: "NVIDIA NIM",
      baseURL: "https://integrate.api.nvidia.com/v1",
      apiKey: process.env.NVIDIA_API_KEY || "",
      model: process.env.NVIDIA_MODEL || "nvidia/nvidia-nemotron-nano-9b-v2",
    },
    {
      name: "deepseek",
      label: "DeepSeek",
      baseURL: "https://api.deepseek.com/v1",
      apiKey: process.env.DEEPSEEK_API_KEY || "",
      model: process.env.DEEPSEEK_MODEL || "deepseek-v4-flash",
    },
    {
      name: "huggingface",
      label: "Hugging Face",
      baseURL: "https://router.huggingface.co/v1",
      apiKey: process.env.HF_API_KEY || "",
      model: process.env.HF_MODEL || "openai/gpt-oss-120b",
    },
    {
      name: "cloudflare",
      label: "Cloudflare Workers AI",
      baseURL: process.env.CLOUDFLARE_ACCOUNT_ID
        ? `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`
        : "",
      apiKey: process.env.CLOUDFLARE_API_TOKEN || "",
      model: process.env.CLOUDFLARE_MODEL || "@cf/meta/llama-3.1-8b-instruct",
    },
    {
      name: "ollama-cloud",
      label: "Ollama Cloud",
      baseURL: "https://ollama.com/v1",
      apiKey: process.env.OLLAMA_CLOUD_API_KEY || "",
      model: process.env.OLLAMA_CLOUD_MODEL || "llama3.3",
    },
    {
      name: "ollama",
      label: "Ollama (Lokal)",
      baseURL: `${(process.env.OLLAMA_HOST || "http://localhost:11434").replace(/\/$/, "")}/v1`,
      apiKey: "ollama",
      model: process.env.OLLAMA_MODEL || "qwen2.5:3b",
      alwaysAvailable: true,
      extraBody: {
        num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 8192,
        repeat_penalty: 1.3,
        options: {
          num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 8192,
          repeat_penalty: 1.3,
        },
      },
    },
  ];
}

export const BYOK_PROVIDER_META: Record<ByokProviderId, ProviderMeta> = {
  groq: {
    id: "groq",
    label: "Groq",
    docsUrl: "https://console.groq.com/keys",
    defaultModel: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    freeTier: "Gratis, sangat cepat",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "gsk_..." }],
  },
  cerebras: {
    id: "cerebras",
    label: "Cerebras",
    docsUrl: "https://cloud.cerebras.ai",
    defaultModel: process.env.CEREBRAS_MODEL || "gpt-oss-120b",
    freeTier: "Gratis, inferensi kilat",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "csk-..." }],
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    docsUrl: "https://aistudio.google.com/apikey",
    defaultModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    freeTier: "Gratis, Bahasa Indonesia bagus",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "AIza..." }],
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    docsUrl: "https://openrouter.ai/keys",
    defaultModel: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.1-8b-instruct:free",
    freeTier: "Banyak model :free",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "sk-or-..." }],
  },
  classai: {
    id: "classai",
    label: "Classai Router",
    docsUrl: "https://router.classai.id/docs",
    defaultModel: process.env.CLASSAI_MODEL || "claude-haiku-4.5",
    freeTier: "Kredit Rupiah (QRIS/VA), 1 key semua model",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "sk_live_..." }],
  },
  mistral: {
    id: "mistral",
    label: "Mistral",
    docsUrl: "https://console.mistral.ai/api-keys",
    defaultModel: process.env.MISTRAL_MODEL || "mistral-small-latest",
    freeTier: "Tier eksperimen gratis",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "..." }],
  },
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    docsUrl: "https://build.nvidia.com",
    defaultModel: process.env.NVIDIA_MODEL || "nvidia/nvidia-nemotron-nano-9b-v2",
    freeTier: "Free trial API catalog",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "nvapi-..." }],
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    docsUrl: "https://platform.deepseek.com/api_keys",
    defaultModel: process.env.DEEPSEEK_MODEL || "deepseek-v4-flash",
    freeTier: "Pay-as-you-go murah",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "sk-..." }],
  },
  huggingface: {
    id: "huggingface",
    label: "Hugging Face",
    docsUrl: "https://huggingface.co/settings/tokens",
    defaultModel: process.env.HF_MODEL || "openai/gpt-oss-120b",
    freeTier: "Kredit bulanan gratis",
    fields: [{ key: "apiKey", label: "Access Token", type: "password", placeholder: "hf_..." }],
  },
  cloudflare: {
    id: "cloudflare",
    label: "Cloudflare Workers AI",
    docsUrl: "https://dash.cloudflare.com/profile/api-tokens",
    defaultModel: process.env.CLOUDFLARE_MODEL || "@cf/meta/llama-3.1-8b-instruct",
    freeTier: "10K neuron/hari (reset harian)",
    fields: [
      { key: "accountId", label: "Account ID", type: "text", placeholder: "32-char hex" },
      { key: "apiToken", label: "API Token", type: "password", placeholder: "..." },
    ],
  },
  "ollama-cloud": {
    id: "ollama-cloud",
    label: "Ollama Cloud",
    docsUrl: "https://ollama.com/settings/api-keys",
    defaultModel: process.env.OLLAMA_CLOUD_MODEL || "llama3.3",
    freeTier: "Reset tiap 5 jam / 7 hari",
    fields: [{ key: "apiKey", label: "API Key", type: "password", placeholder: "..." }],
  },
};
