import { Router } from "express";
import {
  listCaseIds,
  listCategories,
  loadCase,
  loadDdMaster,
  loadDdMasterGrouped,
  pickRandomCase,
  stripGroundTruth,
} from "../lib/caseStore.js";

export const casesRouter = Router();

casesRouter.get("/categories", (_req, res) => {
  res.json(listCategories());
});

casesRouter.get("/dd-master", (_req, res) => {
  res.json(loadDdMaster());
});

casesRouter.get("/dd-master-grouped", (_req, res) => {
  res.json(loadDdMasterGrouped());
});

casesRouter.post("/random", (req, res) => {
  const { kategori } = req.body as { kategori?: string[] };
  if (!Array.isArray(kategori) || !kategori.length) {
    res.status(400).json({ error: "kategori (array) wajib diisi." });
    return;
  }
  const picked = pickRandomCase(kategori);
  if (!picked) {
    res.status(404).json({ error: "Tidak ada kasus untuk kategori yang dipilih." });
    return;
  }
  const kasus = loadCase(picked.kategori, picked.id);
  if (!kasus) {
    res.status(404).json({ error: "Kasus tidak ditemukan." });
    return;
  }
  res.json(stripGroundTruth(kasus));
});

casesRouter.get("/:kategori", (req, res) => {
  const ids = listCaseIds(req.params.kategori);
  const cases = ids.map((id) => loadCase(req.params.kategori, id)).filter((c) => c !== null).map(stripGroundTruth);
  res.json(cases);
});

casesRouter.get("/:kategori/:id", (req, res) => {
  const kasus = loadCase(req.params.kategori, req.params.id);
  if (!kasus) {
    res.status(404).json({ error: "Kasus tidak ditemukan." });
    return;
  }
  res.json(stripGroundTruth(kasus));
});

casesRouter.post("/:kategori/:id/evaluate", (req, res) => {
  const kasus = loadCase(req.params.kategori, req.params.id);
  if (!kasus) {
    res.status(404).json({ error: "Kasus tidak ditemukan." });
    return;
  }
  const { diagnosisKerja = "", diagnosisBanding = [] } = req.body as {
    diagnosisKerja?: string;
    diagnosisBanding?: string[];
  };
  const accepted = new Set(kasus.dd.differensialBenar || []);
  const dbResult = diagnosisBanding.map((opsi) => ({ opsi, benar: accepted.has(opsi) }));
  const missed = (kasus.dd.differensialBenar || []).filter((d) => !diagnosisBanding.includes(d));

  res.json({
    dk: { pilihan: diagnosisKerja, benar: kasus.dd.benar, correct: diagnosisKerja === kasus.dd.benar },
    db: { result: dbResult, missed },
  });
});

casesRouter.get("/:kategori/:id/reveal", (req, res) => {
  const kasus = loadCase(req.params.kategori, req.params.id);
  if (!kasus) {
    res.status(404).json({ error: "Kasus tidak ditemukan." });
    return;
  }
  res.json(kasus);
});
