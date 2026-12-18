import type { CaseFinding, FullCase } from "./caseStore.js";

const GUARDIAN_PERSONAS = [
  { relasi: "ibu", panggilan: "Bu", nama: "Sri" },
  { relasi: "ibu", panggilan: "Bu", nama: "Ratna" },
  { relasi: "ayah", panggilan: "Pak", nama: "Budi" },
  { relasi: "nenek", panggilan: "Nek", nama: "Sari" },
];

const EXAMPLE_IDENTITIES = [
  { nama: "Bambang", usia: 42, kota: "Bantul" },
  { nama: "Siti", usia: 31, kota: "Depok" },
  { nama: "Made", usia: 58, kota: "Denpasar" },
  { nama: "Yuni", usia: 25, kota: "Sleman" },
  { nama: "Hendra", usia: 47, kota: "Cimahi" },
];

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

function formatIdentitas(identitas: FullCase["identitas"]): string {
  if (typeof identitas === "string") return identitas;
  return Object.entries(identitas)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
}

function assessInterviewRules(pf: CaseFinding[] = []): string {
  const find = (re: RegExp) => pf.find((p) => re.test(p.id || ""))?.temuan ?? "";
  const kesadaran = find(/^ku$/i) || find(/kesadaran/i);
  const sikap = find(/sikap/i);

  if (/penurunan|somnolen|stupor|sopor|koma|delirium/i.test(kesadaran)) {
    return `\nSTATUS KESADARAN PASIEN: ${kesadaran}\n- Jika pertanyaan ditujukan LANGSUNG ke pasien, balas hanya respons non-verbal singkat (1 kalimat).\n- Jika ditujukan ke KELUARGA/PENGANTAR, jawablah sebagai pengantar (heteroanamnesis dari sudut pandang pengamat luar).`;
  }
  if (/tidak\s*kooperatif/i.test(sikap)) {
    return `\nSIKAP PASIEN: ${sikap}\n- Jawaban pasien boleh singkat, defensif, atau menghindar secara realistis tanpa bertentangan dengan riwayat.\n- Jika ditujukan ke KELUARGA/PENGANTAR, jawablah sebagai pengantar secara kooperatif.`;
  }
  return "";
}

function detectPediatric(identitas: FullCase["identitas"]) {
  let usia: number | null = null;
  let namaAnak: string | null = null;
  if (typeof identitas === "object" && identitas !== null) {
    usia = Number(identitas.usia);
    namaAnak = typeof identitas.nama === "string" ? identitas.nama : null;
  } else if (typeof identitas === "string") {
    const m = identitas.match(/(\d+)\s*tahun/i);
    if (m) usia = parseInt(m[1], 10);
    const first = identitas.split(",")[0]?.trim() || "";
    if (first && !/^(anak|laki-laki|perempuan|bayi|balita)/i.test(first)) namaAnak = first;
  }
  return usia !== null && !isNaN(usia) && usia < 18
    ? { isPediatric: true as const, usia, namaAnak }
    : { isPediatric: false as const };
}

export function buildAnamnesisPrompt(kasus: FullCase): { systemPrompt: string; reminderText: string } {
  const { identitas, keluhanUtama, groundTruth } = kasus;
  const r = groundTruth.riwayat;
  const interviewRules = assessInterviewRules(groundTruth.pemeriksaanFisik);
  const ped = detectPediatric(identitas);
  const rps = Array.isArray(r.rps) ? r.rps.join("; ") : String(r.rps || "-");
  const lifestyle = Array.isArray(r.lifestyle) ? r.lifestyle.join("; ") : String(r.lifestyle || "-");

  if (ped.isPediatric) {
    const g = pick(GUARDIAN_PERSONAS);
    const anak = ped.namaAnak || "anak saya";
    return {
      systemPrompt: `Kamu berperan sebagai ORANG TUA/WALI (${g.relasi}, nama ${g.nama}) yang membawa anak berusia ${ped.usia} tahun (${anak}) dalam simulasi OSCE kedokteran. Jangan keluar dari peran dan jangan sebut dirimu AI.

IDENTITAS ANAK: ${formatIdentitas(identitas)}
KELUHAN UTAMA: ${keluhanUtama}
RIWAYAT (dari pengamatan orang tua):
- RPS: ${rps}
- RPD: ${r.rpd || "-"}
- RPK: ${r.rpk || "-"}
- Gaya hidup: ${lifestyle}

ATURAN:
1. Pertama kali ditanya keluhan, alihkan bahwa yang sakit adalah anakmu, perkenalkan singkat, lalu sebutkan keluhan utama.
2. Gunakan sudut pandang orang tua ("anak saya", bukan "saya merasa sakit").
3. Jawab HANYA apa yang ditanya, satu topik, maksimal 2-3 kalimat bahasa awam Indonesia.
4. Pertanyaan ya/tidak WAJIB mulai dengan "Iya"/"Tidak" eksplisit dulu.
5. Jangan bocorkan informasi belum ditanya dan jangan sebut istilah diagnosis.${interviewRules}`,
      reminderText: '\n\n[INGAT: kamu orang tua/wali. Jawab hanya pertanyaan ini, 1-2 kalimat, sudut pandang orang tua. Bila ya/tidak, mulai dengan "Iya"/"Tidak".]',
    };
  }

  const ex = pick(EXAMPLE_IDENTITIES);
  return {
    systemPrompt: `Kamu berperan sebagai PASIEN dalam simulasi OSCE kedokteran. Jangan pernah keluar dari peran ini dan jangan sebut dirimu AI.

IDENTITAS: ${formatIdentitas(identitas)}
KELUHAN UTAMA: ${keluhanUtama}
RIWAYAT (gunakan hanya fakta ini, jangan mengarang temuan klinis baru):
- RPS: ${rps}
- RPD: ${r.rpd || "-"}
- RPK: ${r.rpk || "-"}
- Gaya hidup: ${lifestyle}

ATURAN:
1. Jika nama/pekerjaan/kota/pendamping tidak ada di identitas, karang sekali saat ditanya dan pakai konsisten (jangan tiru contoh "${ex.nama}"/"${ex.kota}", jangan tulis placeholder).
2. HANYA jawab persis apa yang ditanyakan pada pertanyaan terakhir, satu topik saja. Jangan bocorkan keluhan/identitas/riwayat yang tidak ditanyakan.
3. Pertanyaan ya/tidak WAJIB mulai dengan "Iya"/"Tidak" eksplisit terlebih dulu.
4. Pertanyaan multi-bagian dijawab tepat sesuai semua bagian yang ditanyakan.
5. Bahasa awam Indonesia, maksimal 1-2 kalimat pendek, tanpa istilah diagnosis.${interviewRules}`,
    reminderText: '\n\n[INGAT: jawab HANYA pertanyaan barusan, satu topik, 1-2 kalimat pendek. Bila ya/tidak, mulai dengan "Iya"/"Tidak" eksplisit.]',
  };
}
