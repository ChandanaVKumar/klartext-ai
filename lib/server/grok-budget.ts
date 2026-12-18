import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Durable Grok Build spending ledger. Fails closed.
 * The account has about $15 left; this installation may spend at most CAP_CENTS,
 * leaving headroom for cost reports that land late.
 */
export const CAP_CENTS = Number(process.env.KLARA_GROK_CAP_CENTS ?? 1000); // $10 of the $15
export const RESERVE_CENTS = 60; // held before each run until its real cost is known

interface Entry { id: string; at: number; reservedCents: number; costCents?: number; estimated?: boolean; tokens?: number }
interface Ledger { version: 1; runs: Entry[] }

const DIR = path.join(process.cwd(), ".local", "grok");
const FILE = path.join(DIR, "budget.json");

function read(): Ledger {
  if (!existsSync(FILE)) return { version: 1, runs: [] };
  const data = JSON.parse(readFileSync(FILE, "utf8")) as Ledger;
  if (data.version !== 1 || !Array.isArray(data.runs)) throw new Error("Grok budget ledger is unreadable; live runs are disabled.");
  return data;
}

function write(ledger: Ledger) {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const temp = `${FILE}.tmp`;
  writeFileSync(temp, JSON.stringify(ledger, null, 2), { mode: 0o600 });
  renameSync(temp, FILE);
}

function committed(entry: Entry) {
  return entry.costCents ?? entry.reservedCents;
}

export function grokBudget() {
  const ledger = read();
  const usedCents = ledger.runs.reduce((sum, entry) => sum + committed(entry), 0);
  return { capCents: CAP_CENTS, usedCents: Math.round(usedCents * 100) / 100, runs: ledger.runs.length, remainingCents: Math.max(0, CAP_CENTS - usedCents) };
}

export function reserveGrokRun(id: string) {
  const ledger = read();
  const used = ledger.runs.reduce((sum, entry) => sum + committed(entry), 0);
  if (used + RESERVE_CENTS > CAP_CENTS) throw new Error(`Grok budget reached ($${(used / 100).toFixed(2)} of $${(CAP_CENTS / 100).toFixed(2)}). No request was sent.`);
  ledger.runs.push({ id, at: Date.now(), reservedCents: RESERVE_CENTS });
  write(ledger); // durable BEFORE any provider call
}

/** Record the real (or conservatively estimated) cost. Never lowers below what was actually reported. */
export function settleGrokRun(id: string, costCents: number, estimated: boolean, tokens?: number) {
  const ledger = read();
  const entry = ledger.runs.find((item) => item.id === id);
  if (!entry) return;
  entry.costCents = Math.max(costCents, 0.01);
  entry.estimated = estimated;
  entry.tokens = tokens;
  write(ledger);
}

/**
 * Conservative estimate when Cursor has not reported cost: padded Grok rates
 * ($4/M fresh input, $1/M cached input, $20/M output incl. reasoning).
 */
export function estimateCents(usage: { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number; reasoningTokens?: number }) {
  const cached = usage.cacheReadTokens ?? 0;
  const fresh = Math.max(0, (usage.inputTokens ?? 0) - cached) + (usage.cacheWriteTokens ?? 0);
  const output = (usage.outputTokens ?? 0) + (usage.reasoningTokens ?? 0);
  return (fresh * 4 + cached * 1 + output * 20) / 10_000; // cents
}
