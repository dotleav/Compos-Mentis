import fs from "node:fs";
import path from "node:path";
import type { ClientCase } from "../../shared/types.js";
import { CASES_DIR } from "../config.js";

export interface CaseFinding {
  id: string;
  nama: string;
  temuan: string;
  signifikan?: boolean;
  image?: string | null;
  wajibLapor?: boolean;
  kelompok?: string;
}

export interface FullCase {
  kategori: string;
  id: string;
  judul?: string;
  skenarioAwal?: string;
  identitas: string | { nama?: string; usia?: number; [k: string]: unknown };
  keluhanUtama: string;
  dd: { benar: string; differensialBenar?: string[] };
  tatalaksana?: { opsi: string; benar?: boolean }[];
  edukasi?: { opsi: string; benar?: boolean }[];
  groundTruth: {
    riwayat: { rps: string[]; rpd: string; rpk: string; lifestyle: string[] };
    pemeriksaanFisik: CaseFinding[];
    penunjang: CaseFinding[];
    defaultNormal: { pemeriksaanFisik: string; penunjang: string };
  };
  kegawatdaruratan?: {
    kondisiAwal: string;
    ambangStabil?: number;
    kondisiUnstabil?: Record<string, string>;
    tindakanBenar?: { id: string; nama: string; wajib?: boolean; efek?: string; efekVital?: Record<string, string> }[];
    tindakanKontraindikasi?: { nama: string; alasan: string }[];
  } | null;
}

const caseCache = new Map<string, FullCase>();
let ddMasterCache: string[] | null = null;
let ddGroupedCache: Record<string, string[]> | null = null;

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function listCategories(): string[] {
  if (!fs.existsSync(CASES_DIR)) return [];
  return fs
    .readdirSync(CASES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
    .map((d) => d.name);
}

export function listCaseIds(kategori: string): string[] {
  const dir = path.join(CASES_DIR, kategori);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""));
}

export function loadCase(kategori: string, id: string): FullCase | null {
  const key = `${kategori}/${id}`;
  const cached = caseCache.get(key);
  if (cached) return cached;
  const file = path.join(CASES_DIR, kategori, `${id}.json`);
  if (!fs.existsSync(file)) return null;
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as FullCase;
  caseCache.set(key, parsed);
  return parsed;
}

export function pickRandomCase(kategoriList: string[]): { kategori: string; id: string } | null {
  const pool: { kategori: string; id: string }[] = [];
  for (const kategori of kategoriList) {
    for (const id of listCaseIds(kategori)) pool.push({ kategori, id });
  }
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function stripGroundTruth(full: FullCase): ClientCase {
  return {
    kategori: full.kategori,
    id: full.id,
    judul: full.judul,
    skenarioAwal: full.skenarioAwal,
    tatalaksanaPilihan: shuffle((full.tatalaksana || []).map((t) => t.opsi)),
    edukasiPilihan: shuffle((full.edukasi || []).map((e) => e.opsi)),
    kegawatdaruratan: full.kegawatdaruratan
      ? { kondisiAwal: full.kegawatdaruratan.kondisiAwal, ambangStabil: full.kegawatdaruratan.ambangStabil }
      : null,
  };
}

export function loadDdMaster(): string[] {
  if (ddMasterCache) return ddMasterCache;
  const file = path.join(CASES_DIR, "_dd_master.json");
  if (!fs.existsSync(file)) return [];
  ddMasterCache = JSON.parse(fs.readFileSync(file, "utf8")) as string[];
  return ddMasterCache;
}

export function loadDdMasterGrouped(): Record<string, string[]> {
  if (ddGroupedCache) return ddGroupedCache;
  const master = loadDdMaster();
  const tagged = new Set<string>();
  const grouped: Record<string, string[]> = {};

  for (const kat of listCategories()) {
    const names = new Set<string>();
    for (const id of listCaseIds(kat)) {
      const k = loadCase(kat, id);
      if (!k?.dd) continue;
      if (k.dd.benar) names.add(k.dd.benar);
      k.dd.differensialBenar?.forEach((d) => names.add(d));
    }
    if (!names.size) continue;
    grouped[kat] = [...names].sort((a, b) => a.localeCompare(b));
    names.forEach((n) => tagged.add(n));
  }
  const lainnya = master.filter((m) => !tagged.has(m)).sort((a, b) => a.localeCompare(b));
  if (lainnya.length) grouped.lainnya = lainnya;
  ddGroupedCache = grouped;
  return grouped;
}
