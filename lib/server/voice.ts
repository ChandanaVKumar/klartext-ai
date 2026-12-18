import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export interface Pairing {
  code: string;
  token: string;
  caseId?: string;
  goal?: string;
  municipality?: string;
  fieldKey?: string;
  choices?: string[];
  answer?: string;
  status: "waiting" | "answered" | "ended" | "expired";
  expiresAt: number;
  createdAt: number;
  consumed: boolean;
}

const pairings = new Map<string, Pairing>();

function cleanup(now = Date.now()) {
  for (const [code, pairing] of pairings) {
    if (pairing.expiresAt < now && pairing.status === "waiting") pairing.status = "expired";
    if (pairing.expiresAt + 60_000 < now) pairings.delete(code);
  }
}

export function voiceStatus() {
  const live = Boolean(process.env.MAZED_API_KEY && process.env.MAZED_CALL_URL);
  return {
    live,
    mode: live ? "live" : "simulated",
    reason: live ? undefined : "MAZED_API_KEY or MAZED_CALL_URL is unset. Local guided fallback and simulated pairing stay available.",
    callUrl: live ? process.env.MAZED_CALL_URL : undefined,
  };
}

export function startPairing(input: {
  caseId?: string;
  goal?: string;
  municipality?: string;
  fieldKey?: string;
  choices?: string[];
}) {
  cleanup();
  const code = String(randomInt(10_000_000, 100_000_000));
  const token = randomBytes(24).toString("hex");
  const pairing: Pairing = {
    code,
    token,
    caseId: input.caseId,
    goal: input.goal,
    municipality: input.municipality,
    fieldKey: input.fieldKey,
    choices: input.choices,
    status: "waiting",
    expiresAt: Date.now() + 10 * 60_000,
    createdAt: Date.now(),
    consumed: false,
  };
  pairings.set(code, pairing);
  return { code, token, expiresAt: pairing.expiresAt, mode: voiceStatus().mode };
}

function tokensMatch(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function readPairing(code: string, token: string) {
  cleanup();
  const pairing = pairings.get(code);
  if (!pairing) return { error: "expired" as const };
  if (!tokensMatch(pairing.token, token)) return { error: "wrong-token" as const };
  if (pairing.status === "expired" || pairing.expiresAt < Date.now()) return { error: "expired" as const };
  return {
    pairing: {
      code: pairing.code,
      status: pairing.status,
      goal: pairing.goal,
      answer: pairing.answer,
      fieldKey: pairing.fieldKey,
      choices: pairing.choices,
      municipality: pairing.municipality,
      caseId: pairing.caseId,
      mode: voiceStatus().mode,
    },
  };
}

export function endPairing(code: string, token: string) {
  const found = readPairing(code, token);
  if ("error" in found && found.error) return found;
  const pairing = pairings.get(code);
  if (!pairing) return { error: "expired" as const };
  pairing.status = "ended";
  return { ok: true as const };
}

export function answerPairing(input: { code: string; token: string; answer: string }) {
  cleanup();
  const pairing = pairings.get(input.code);
  if (!pairing || pairing.expiresAt < Date.now()) return { error: "expired" as const };
  if (!tokensMatch(pairing.token, input.token)) return { error: "wrong-token" as const };
  if (pairing.consumed || pairing.status === "answered") return { error: "duplicate" as const };
  if (pairing.choices?.length && !pairing.choices.includes(input.answer)) return { error: "malformed" as const };
  pairing.answer = input.answer;
  pairing.status = "answered";
  pairing.consumed = true;
  return { ok: true as const, answer: input.answer, fieldKey: pairing.fieldKey, caseId: pairing.caseId };
}

export function resetPairings() {
  pairings.clear();
}
