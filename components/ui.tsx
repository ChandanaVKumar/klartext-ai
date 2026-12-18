import { Check } from "lucide-react";
import type { CaseStatus, StepBucket } from "@/lib/domain";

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
