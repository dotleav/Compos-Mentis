import { useMemo, useState } from "react";
import { BASE_STEPS, type StepDef } from "@shared/constants";
import type {
  ChatMessage,
  ClientCase,
  EmergencyActionResult,
  EmpathyResult,
  EvaluationResult,
  FindingResult,
  ProviderId,
  RiwayatEntry,
  RxCard,
} from "@shared/types";
import { api } from "../api/client";
import { AnamnesisStep } from "./steps/AnamnesisStep";
import { DdPickerStep } from "./steps/DdPickerStep";
import { EmergencyStep } from "./steps/EmergencyStep";
import { ExamStep } from "./steps/ExamStep";
import { PlanStep } from "./steps/PlanStep";
import { ReadCaseStep } from "./steps/ReadCaseStep";
import { RevealStep } from "./steps/RevealStep";

interface SessionViewProps {
  kasus: ClientCase;
  ddMaster: string[];
  forceProvider?: ProviderId;
  onFinishSession: (entry: RiwayatEntry) => void;
  onExit: () => void;
}

export function SessionView({
  kasus,
  ddMaster,
  forceProvider,
  onFinishSession,
  onExit,
}: SessionViewProps) {
  const steps = useMemo<StepDef[]>(() => {
    if (!kasus.kegawatdaruratan) return BASE_STEPS;
    return [BASE_STEPS[0], { key: "emergency", label: "Stabilisasi" }, ...BASE_STEPS.slice(1)];
  }, [kasus.kegawatdaruratan]);

  const [stepIndex, setStepIndex] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [startedAt] = useState(() => Date.now());

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [ddByStep, setDdByStep] = useState<Record<string, { dk: string; db: string[] }>>({
    dd1: { dk: "", db: [] },
    dd2: { dk: "", db: [] },
    dd3: { dk: "", db: [] },
    final: { dk: "", db: [] },
  });

  const [pfDone, setPfDone] = useState<string[]>([]);
  const [pfFindings, setPfFindings] = useState<FindingResult[]>([]);
  const [penunjangDone, setPenunjangDone] = useState<string[]>([]);
  const [penunjangFindings, setPenunjangFindings] = useState<FindingResult[]>([]);

  const [emPeriksaDone, setEmPeriksaDone] = useState<string[]>([]);
  const [emFindings, setEmFindings] = useState<FindingResult[]>([]);
  const [emTindakanDone, setEmTindakanDone] = useState<string[]>([]);
  const [emLogs, setEmLogs] = useState<EmergencyActionResult[]>([]);
  const [emVitals, setEmVitals] = useState<Record<string, string>>({});

  const [rxList, setRxList] = useState<RxCard[]>([{ id: 1, invocatio: "", signatura: "" }]);
  const [edukasi, setEdukasi] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [empathy, setEmpathy] = useState<EmpathyResult | null>(null);
  const [revealData, setRevealData] = useState<Record<string, unknown> | null>(null);

  const currentStep = steps[stepIndex];

  const goTo = (idx: number) => {
    const clamped = Math.max(0, Math.min(steps.length - 1, idx));
    setStepIndex(clamped);
    setMaxReached((prev) => Math.max(prev, clamped));
  };

  const next = () => {
    const targetIdx = stepIndex + 1;
    const prevKey = currentStep.key;
    const targetKey = steps[targetIdx]?.key;
    // Carry forward previous DD selection if target is empty
    if (targetKey && targetKey in ddByStep && prevKey in ddByStep && !ddByStep[targetKey].dk && ddByStep[prevKey].dk) {
      setDdByStep((prev) => ({
        ...prev,
        [targetKey]: { dk: prev[prevKey].dk, db: [...prev[prevKey].db] },
      }));
    }
    // Or carry forward from most recent DD step
    if (targetKey && targetKey in ddByStep && !ddByStep[targetKey].dk) {
      const order = ["dd3", "dd2", "dd1"];
      for (const k of order) {
        if (ddByStep[k]?.dk) {
          setDdByStep((prev) => ({ ...prev, [targetKey]: { dk: prev[k].dk, db: [...prev[k].db] } }));
          break;
        }
      }
    }
    goTo(targetIdx);
  };

  const back = () => goTo(stepIndex - 1);

  const setDk = (stepKey: string, dk: string) => {
    setDdByStep((prev) => ({
      ...prev,
      [stepKey]: { ...prev[stepKey], dk, db: prev[stepKey].db.filter((d) => d !== dk) },
    }));
  };

  const toggleDb = (stepKey: string, val: string) => {
    setDdByStep((prev) => {
      const cur = prev[stepKey];
      const db = cur.db.includes(val) ? cur.db.filter((d) => d !== val) : [...cur.db, val];
      return { ...prev, [stepKey]: { ...cur, db } };
    });
  };

  const handleReveal = async () => {
    setSubmitting(true);
    try {
      const finalChoice = ddByStep.final;
      const [evalRes, revRes, empRes] = await Promise.all([
        api.evaluateCase(kasus.kategori, kasus.id, finalChoice.dk, finalChoice.db),
        api.revealCase(kasus.kategori, kasus.id),
        messages.length > 0
          ? api.scoreEmpathy(
              messages.map((m) => ({ role: m.role, content: m.content })),
              forceProvider
            ).catch(() => null)
          : Promise.resolve(null),
      ]);
      setEvaluation(evalRes);
      setRevealData(revRes);
      setEmpathy(empRes);

      const empatiScore = empRes
        ? [empRes.nama, empRes.pekerjaan, empRes.tempatTinggal, empRes.pendamping].filter(Boolean).length
        : 0;
      onFinishSession({
        tanggal: new Date().toISOString(),
        judulKasus: kasus.judul || kasus.id,
        kategori: kasus.kategori,
        dkBenar: evalRes.dk.correct,
        empatiScore,
        durasiDetik: Math.round((Date.now() - startedAt) / 1000),
      });
      goTo(steps.length - 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="container">
      <nav className="step-nav" aria-label="Tahapan OSCE">
        {steps.map((s, idx) => {
          const isActive = idx === stepIndex;
          const isDone = idx < maxReached || (idx === maxReached && idx < stepIndex);
          return (
            <button
              key={s.key}
              type="button"
              className={`step-pill${isActive ? " active" : isDone ? " done" : ""}`}
              disabled={idx > maxReached && s.key === "reveal"}
              onClick={() => goTo(idx)}
            >
              {idx + 1}. {s.label}
            </button>
          );
        })}
      </nav>

      {currentStep.key === "read" && <ReadCaseStep kasus={kasus} onNext={next} />}

      {currentStep.key === "emergency" && (
        <EmergencyStep
          kasus={kasus}
          forceProvider={forceProvider}
          doneTindakan={emTindakanDone}
          donePeriksa={emPeriksaDone}
          findings={emFindings}
          vitals={emVitals}
          logs={emLogs}
          onAddFinding={(id, finding) => {
            setEmPeriksaDone((p) => (p.includes(id) ? p : [...p, id]));
            setEmFindings((p) => [...p, finding]);
          }}
          onAddAction={(res) => {
            if (res.id) setEmTindakanDone((p) => (p.includes(res.id!) ? p : [...p, res.id!]));
            if (res.efekVital) setEmVitals((p) => ({ ...p, ...res.efekVital }));
            setEmLogs((p) => [res, ...p]);
          }}
          onBack={back}
          onNext={next}
        />
      )}

      {(currentStep.key === "dd1" ||
        currentStep.key === "dd2" ||
        currentStep.key === "dd3" ||
        currentStep.key === "final") && (
        <DdPickerStep
          title={currentStep.label}
          subtitle={
            currentStep.key === "dd1"
              ? "Tentukan diagnosis kerja sementara & diagnosis banding dari keluhan awal."
              : currentStep.key === "final"
              ? "Tetapkan diagnosis kerja akhir dan diagnosis banding sebelum menyusun tatalaksana."
              : "Perbarui daftar diagnosis berdasarkan temuan terbaru yang sudah Anda peroleh."
          }
          ddMaster={ddMaster}
          dk={ddByStep[currentStep.key].dk}
          db={ddByStep[currentStep.key].db}
          onChangeDk={(val) => setDk(currentStep.key, val)}
          onToggleDb={(val) => toggleDb(currentStep.key, val)}
          onBack={back}
          onNext={next}
          nextLabel={currentStep.key === "final" ? "Lanjut ke Tatalaksana →" : "Lanjut →"}
        />
      )}

      {currentStep.key === "anamnesis" && (
        <AnamnesisStep
          kasus={kasus}
          messages={messages}
          forceProvider={forceProvider}
          onUpdateMessages={setMessages}
          onBack={back}
          onNext={next}
        />
      )}

      {currentStep.key === "pf" && (
        <ExamStep
          step="pf"
          kasus={kasus}
          doneIds={pfDone}
          findings={pfFindings}
          forceProvider={forceProvider}
          onAddFindings={(ids, items) => {
            if (ids.length) setPfDone((p) => [...new Set([...p, ...ids])]);
            setPfFindings((p) => [...p, ...items]);
          }}
          onBack={back}
          onNext={next}
        />
      )}

      {currentStep.key === "penunjang" && (
        <ExamStep
          step="penunjang"
          kasus={kasus}
          doneIds={penunjangDone}
          findings={penunjangFindings}
          forceProvider={forceProvider}
          onAddFindings={(ids, items) => {
            if (ids.length) setPenunjangDone((p) => [...new Set([...p, ...ids])]);
            setPenunjangFindings((p) => [...p, ...items]);
          }}
          onBack={back}
          onNext={next}
        />
      )}

      {currentStep.key === "plan" && (
        <PlanStep
          rxList={rxList}
          edukasi={edukasi}
          onChangeRx={setRxList}
          onChangeEdukasi={setEdukasi}
          onBack={back}
          onSubmit={handleReveal}
          submitting={submitting}
        />
      )}

      {currentStep.key === "reveal" && (
        <RevealStep
          evaluation={evaluation}
          empathy={empathy}
          revealData={revealData}
          rxList={rxList}
          edukasi={edukasi}
          onNewSession={onExit}
        />
      )}
    </main>
  );
}
