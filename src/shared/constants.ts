export const STASE_LABELS: Record<string, string> = {
  endokrin: "Endokrin & Metabolik",
  gastro: "Gastroenterologi",
  genitourinaria: "Genitourinaria",
  hematoimun: "Hemato-Imunologi",
  integumen: "Integumen",
  kardio: "Kardiologi",
  respi: "Respirologi",
  mata: "Mata (Oftalmologi)",
  muskuloskeletal: "Muskuloskeletal",
  neurologi: "Neurologi",
  psikiatri: "Psikiatri",
  tht: "THT",
  kegawatdaruratan: "Kegawatdaruratan",
  lainnya: "Lainnya",
};

export interface StepDef {
  key:
    | "read"
    | "emergency"
    | "dd1"
    | "anamnesis"
    | "dd2"
    | "pf"
    | "dd3"
    | "penunjang"
    | "final"
    | "plan"
    | "reveal";
  label: string;
}

export const BASE_STEPS: StepDef[] = [
  { key: "read", label: "Kasus" },
  { key: "dd1", label: "DD Awal" },
  { key: "anamnesis", label: "Anamnesis" },
  { key: "dd2", label: "DD Revisi 1" },
  { key: "pf", label: "Pem. Fisik" },
  { key: "dd3", label: "DD Revisi 2" },
  { key: "penunjang", label: "Penunjang" },
  { key: "final", label: "Diagnosis Akhir" },
  { key: "plan", label: "Tatalaksana" },
  { key: "reveal", label: "Kunci Jawaban" },
];
