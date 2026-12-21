export type ProviderId = "classai";

export interface ProviderHealthItem {
  name: ProviderId;
  label: string;
  defaultModel: string;
  configured: boolean;
  coolingDown: boolean;
  coolingUntil?: string;
  remainingMs?: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  _provider?: string;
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
