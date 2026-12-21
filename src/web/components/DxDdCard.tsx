import { useRef, useState } from "react";

interface BubbleInputProps {
  items: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  variant?: "dx" | "dd";
}

function BubbleInput({ items, onChange, placeholder, variant = "dd" }: BubbleInputProps) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const addItem = (raw: string) => {
    const val = raw.trim();
    if (!val) return;
    const exists = items.some((i) => i.toLowerCase() === val.toLowerCase());
    if (!exists) onChange([...items, val]);
    setDraft("");
  };

  const removeAt = (idx: number) => {
    onChange(items.filter((_, i) => i !== idx));
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addItem(draft);
    } else if (e.key === "Backspace" && draft === "" && items.length > 0) {
      e.preventDefault();
      onChange(items.slice(0, -1));
    }
  };

  return (
    <div
      className="bubble-input"
      onClick={() => inputRef.current?.focus()}
    >
      {items.map((item, idx) => (
        <span
          key={`${item}-${idx}`}
          className={`tag-bubble${variant === "dx" ? " is-dx" : ""}`}
        >
          <span className="tag-bubble-text">{item}</span>
          <button
            type="button"
            className="tag-bubble-x"
            onClick={(e) => {
              e.stopPropagation();
              removeAt(idx);
            }}
            aria-label={`Hapus ${item}`}
            title={`Hapus ${item}`}
          >
            ×
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        className="bubble-input-field"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={items.length === 0 ? placeholder : "Ketik lalu Enter..."}
      />
    </div>
  );
}

interface DxDdCardProps {
  isInitialStep: boolean;
  dx: string[];
  dd: string[];
  onChangeDx: (next: string[]) => void;
  onChangeDd: (next: string[]) => void;
}

export function DxDdCard({
  isInitialStep,
  dx,
  dd,
  onChangeDx,
  onChangeDd,
}: DxDdCardProps) {
  return (
    <section className="card card-accent dxdd-card" aria-label="Diagnosis Kerja dan Diagnosis Banding">
      <div className="section-head" style={{ marginBottom: 12 }}>
        <div>
          <h2 className="section-title">Diagnosis Kerja (Dx) &amp; Banding (DD)</h2>
          <p className="muted" style={{ fontSize: "0.8rem" }}>
            {isInitialStep
              ? "Dx & DD 1 — tulis penyakit yang pertama kali ada di benak Anda. Tekan Enter untuk membuat bubble, Backspace atau × untuk menghapus."
              : "Perbarui Dx & DD kapan saja sesuai temuan terbaru. Tekan Enter untuk menambah bubble, Backspace atau × untuk menghapus."}
          </p>
        </div>
        <span className={`badge${isInitialStep ? " ok" : ""}`}>
          {isInitialStep ? "Dx & DD 1" : `Dx: ${dx.length} · DD: ${dd.length}`}
        </span>
      </div>

      <div className="split-2">
        <div>
          <div className="label-caps">Diagnosis Kerja (Dx)</div>
          <BubbleInput
            items={dx}
            onChange={onChangeDx}
            placeholder="Contoh: Congestive Heart Failure"
            variant="dx"
          />
        </div>
        <div>
          <div className="label-caps">Diagnosis Banding (DD)</div>
          <BubbleInput
            items={dd}
            onChange={onChangeDd}
            placeholder="Contoh: Asthma Bronchiale"
            variant="dd"
          />
        </div>
      </div>
    </section>
  );
}
