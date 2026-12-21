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
    | "anamnesis"
    | "pf"
    | "penunjang"
    | "plan"
    | "reveal";
  label: string;
}

export const BASE_STEPS: StepDef[] = [
  { key: "read", label: "Kasus" },
  { key: "anamnesis", label: "Anamnesis" },
  { key: "pf", label: "Pem. Fisik" },
  { key: "penunjang", label: "Penunjang" },
  { key: "plan", label: "Tatalaksana & Edukasi" },
  { key: "reveal", label: "Kunci Jawaban" },
];
