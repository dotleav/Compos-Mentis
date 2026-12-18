export type ProviderId =
  | "groq"
  | "cerebras"
  | "gemini"
  | "openrouter"
  | "classai"
  | "mistral"
  | "nvidia"
  | "deepseek"
  | "huggingface"
  | "cloudflare"
  | "ollama-cloud"
  | "ollama";

export type ByokProviderId = Exclude<ProviderId, "ollama">;

export interface ProviderFieldSpec {
  key: "apiKey" | "accountId" | "apiToken";
  label: string;
  type: "password" | "text";
  placeholder: string;
}

export interface ProviderMeta {
  id: ByokProviderId;
  label: string;
  docsUrl: string;
  defaultModel: string;
  freeTier: string;
  fields: ProviderFieldSpec[];
}

export interface ByokProviderStatus extends ProviderMeta {
  saved: boolean;
  hint: string | null;
  decryptError: boolean;
  model: string;
  updatedAt: string | null;
}

export interface ByokPreferences {
  preferredProvider: ProviderId | "";
  fallbackToServer: boolean;
}

export interface ByokStatusResponse {
  configured: boolean;
  savedCount: number;
  preferences: ByokPreferences;
  providers: Record<ByokProviderId, ByokProviderStatus>;
}

export interface ProviderHealthItem {
  name: ProviderId;
  label: string;
  defaultModel: string;
  configured: boolean;
  byokSaved: boolean;
  alwaysAvailable: boolean;
  coolingDown: boolean;
  coolingUntil?: string;
  remainingMs?: number;
}

export interface TestKeyResponse {
  ok: boolean;
  latencyMs?: number;
  model?: string;
  errorType?: string;
  error?: string;
  detail?: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  _provider?: string;
  _byok?: boolean;
}

export interface FindingResult {
  id?: string;
  nama: string;
  temuan: string;
  signifikan: boolean;
  image: string | null;
  wajibLapor?: boolean;
  alreadyDone?: boolean;
  tidakBisa?: boolean;
}

export interface ClientCase {
  kategori: string;
  id: string;
  judul?: string;
  skenarioAwal?: string;
  tatalaksanaPilihan: string[];
  edukasiPilihan: string[];
  kegawatdaruratan: {
    kondisiAwal: string;
    ambangStabil?: number;
  } | null;
}

export interface EvaluationResult {
  dk: { pilihan: string; benar: string; correct: boolean };
  db: { result: { opsi: string; benar: boolean }[]; missed: string[] };
}

export interface EmpathyResult {
  nama: boolean;
  pekerjaan: boolean;
  tempatTinggal: boolean;
  pendamping: boolean;
  _provider?: string;
  _error?: string;
}

export interface EmergencyActionResult {
  hasil: "benar" | "kontraindikasi" | "tidak_efektif";
  id: string | null;
  nama: string | null;
  wajib: boolean;
  efek: string | null;
  efekVital: Record<string, string> | null;
  alasan: string;
  _provider?: string;
  _byok?: boolean;
}

export interface RxCard {
  id: number;
  invocatio: string;
  signatura: string;
}

export interface RiwayatEntry {
  tanggal: string;
  judulKasus: string;
  kategori: string;
  dkBenar: boolean;
  empatiScore: number;
  durasiDetik: number;
}
