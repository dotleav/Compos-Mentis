import { useMemo, useState } from "react";
import { BASE_STEPS, type StepDef } from "@shared/constants";
import type {
  ChatMessage,
  ClientCase,
  EmergencyActionResult,
  EmpathyResult,
  EvaluationResult,
  FindingResult,
  RiwayatEntry,
  RxCard,
} from "@shared/types";
import { api } from "../api/client";
import { DxDdCard } from "./DxDdCard";
import { AnamnesisStep } from "./steps/AnamnesisStep";
import { EmergencyStep } from "./steps/EmergencyStep";
import { ExamStep } from "./steps/ExamStep";
import { PlanStep } from "./steps/PlanStep";
import { ReadCaseStep } from "./steps/ReadCaseStep";
import { RevealStep } from "./steps/RevealStep";

interface SessionViewProps {
  kasus: ClientCase;
  onFinishSession: (entry: RiwayatEntry) => void;
  onExit: () => void;
}

export function SessionView({
  kasus,
  onFinishSession,
  onExit,
}: SessionViewProps) {
  const isEmergency = !!kasus.kegawatdaruratan;

  const steps = useMemo<StepDef[]>(() => {
    if (!isEmergency) return BASE_STEPS;
    return [BASE_STEPS[0], { key: "emergency", label: "Stabilisasi" }, ...BASE_STEPS.slice(1)];
  }, [isEmergency]);

  const [stepIndex, setStepIndex] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [startedAt] = useState(() => Date.now());

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [dx, setDx] = useState<string[]>([]);
  const [dd, setDd] = useState<string[]>([]);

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

  const next = () => goTo(stepIndex + 1);
  const back = () => goTo(stepIndex - 1);

  const handleReveal = async () => {
    setSubmitting(true);
    try {
      const [evalRes, revRes, empRes] = await Promise.all([
        api.evaluateCase(kasus.kategori, kasus.id, dx[0] || "", dd),
        api.revealCase(kasus.kategori, kasus.id),
        messages.length > 0
          ? api.scoreEmpathy(messages.map((m) => ({ role: m.role, content: m.content }))).catch(() => null)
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

      {currentStep.key === "anamnesis" && (
        <AnamnesisStep
          kasus={kasus}
          messages={messages}
          backLabel={isEmergency ? "← Stabilisasi" : "← Kasus"}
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

      {currentStep.key !== "reveal" && (
        <DxDdCard
          isInitialStep={currentStep.key === "read"}
          dx={dx}
          dd={dd}
          onChangeDx={setDx}
          onChangeDd={setDd}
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
