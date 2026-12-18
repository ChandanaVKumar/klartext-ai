"use client";

import { useEffect, useRef, useState } from "react";
import { Check, UploadCloud, X } from "lucide-react";
import type { CaseStatus, StepBucket } from "@/lib/domain";

/* ---------- Status shapes ---------- */

/** Status is carried by shape, not colour: filled, ring, "!" or dashed. */
export type Mark = "done" | "active" | "needs" | "waiting" | "blocked";

export function StatusMark({ mark, label }: { mark: Mark; label?: string }) {
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true as const };
  if (mark === "done") return <span className="smark smark-done" {...a11y}><Check size={12} strokeWidth={3} /></span>;
  if (mark === "needs") return <span className="smark smark-needs" {...a11y}>!</span>;
  if (mark === "active") return <span className="smark smark-active" {...a11y}><span /></span>;
  return <span className={mark === "blocked" ? "smark smark-blocked" : "smark smark-waiting"} {...a11y} />;
}

export function caseMark(status: CaseStatus): Mark {
  if (status === "done") return "done";
  if (status === "action") return "needs";
  if (status === "progress") return "active";
  return "waiting";
}

export function bucketMark(bucket: StepBucket): Mark {
  if (bucket === "done") return "done";
  if (bucket === "needs-answer") return "needs";
  // "ready" stays a grey ring: orange is reserved for the one active step and for what needs the user.
  return "waiting";
}

/* ---------- Dates ---------- */

/** "2026-01-07" → "07 JAN"; undefined when the value is not an ISO date. */
export function monoDate(iso?: string): string | undefined {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const date = new Date(`${iso}T12:00:00`);
  const month = date.toLocaleString("en-GB", { month: "short" }).toUpperCase();
  return `${String(date.getDate()).padStart(2, "0")} ${month}`;
}

/** ISO timestamp → local "HH:MM". */
export function clock(stamp: string): string {
  const date = new Date(stamp);
  if (Number.isNaN(date.getTime())) return "--:--";
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** Whole days from today to an ISO date; negative when it has passed. */
export function daysUntil(iso?: string, today = new Date()): number | undefined {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round((new Date(y, m - 1, d).getTime() - start.getTime()) / 86_400_000);
}

export function relativeDays(days?: number): string | undefined {
  if (days === undefined) return undefined;
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return days < 0 ? `${-days} days overdue` : `In ${days} days`;
}

/* ---------- Layout pieces ---------- */

export function PanelHead({ id, icon, title, aside }: { id?: string; icon?: React.ReactNode; title: string; aside?: React.ReactNode }) {
  return (
    <div className="panel-head">
      <h2 id={id}>{icon && <span className="panel-icon" aria-hidden="true">{icon}</span>}{title}</h2>
      {aside}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="empty-state">
      {icon && <span className="empty-icon" aria-hidden="true">{icon}</span>}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

/* ---------- File drop zone ---------- */

/** A real drop target: click to browse, or drag a file onto it. */
export function DropZone({
  label,
  hint,
  accept,
  disabled,
  testId,
  onFile,
}: {
  label: string;
  hint?: string;
  accept?: string;
  disabled?: boolean;
  testId?: string;
  onFile: (file: File) => void;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <label
      className={`drop${over ? " is-over" : ""}${disabled ? " is-disabled" : ""}`}
      onDragOver={(event) => { if (disabled) return; event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files?.[0];
        if (file && !disabled) onFile(file);
      }}
    >
      <UploadCloud size={22} strokeWidth={1.6} aria-hidden="true" />
      <span className="drop-label">{label}</span>
      {hint && <span className="drop-hint">{hint}</span>}
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept={accept}
        disabled={disabled}
        data-testid={testId}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          // Allow choosing the same file again after an error.
          event.target.value = "";
        }}
      />
    </label>
  );
}

/* ---------- Toasts ---------- */

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

export function Toasts({ items, dismiss }: { items: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((item) => <ToastItem key={item.id} item={item} dismiss={dismiss} />)}
    </div>
  );
}

function ToastItem({ item, dismiss }: { item: Toast; dismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => dismiss(item.id), item.action ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [item, dismiss]);
  return (
    <div className="toast">
      <span>{item.message}</span>
      {item.action && (
        <button className="toast-action" type="button" onClick={() => { item.action?.run(); dismiss(item.id); }}>{item.action.label}</button>
      )}
      <button className="toast-close" type="button" aria-label="Dismiss" onClick={() => dismiss(item.id)}><X size={14} aria-hidden="true" /></button>
    </div>
  );
}
