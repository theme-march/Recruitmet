"use client";

import { AlertTriangle, CheckCircle2, HelpCircle, Trash2 } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

export type ConfirmOptions = {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** success = green (approve), danger = red (decline / delete), primary = brand blue. */
  tone?: "primary" | "success" | "danger";
  /** Optional highlighted detail rows, e.g. [["Package", "Gold"], ["Rate", "50,000 BDT"]]. */
  details?: [string, string][];
};

const icons = { primary: HelpCircle, success: CheckCircle2, danger: AlertTriangle };

function ConfirmDialog({ options, onResult }: { options: ConfirmOptions; onResult: (ok: boolean) => void }) {
  const tone = options.tone ?? "primary";
  const Icon = tone === "danger" && /delete|remove/i.test(options.confirmLabel ?? "") ? Trash2 : icons[tone];
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onResult(false);
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onResult]);

  return (
    <div className="confirm-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onResult(false); }}>
      <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
        <span className={`confirm-icon tone-${tone}`}><Icon size={22} /></span>
        <h2 id="confirm-title">{options.title}</h2>
        <p id="confirm-message">{options.message}</p>
        {options.details && options.details.length > 0 && (
          <dl className="confirm-details">
            {options.details.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        )}
        <div className="confirm-actions">
          <button type="button" className="confirm-cancel" onClick={() => onResult(false)}>
            {options.cancelLabel ?? "Cancel"}
          </button>
          <button ref={confirmRef} type="button" className={`confirm-ok tone-${tone}`} onClick={() => onResult(true)}>
            {options.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Themed, promise-based replacement for window.confirm(). */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      root.unmount();
      host.remove();
      resolve(ok);
    };
    root.render(<ConfirmDialog options={options} onResult={finish} />);
  });
}
