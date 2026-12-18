import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export interface Pairing {
  code: string;
  token: string;
  caseId?: string;
  revision: number | null;
  goal?: string;
  municipality?: string;
  fieldKey?: string;
  choices?: string[];
  answer?: string;
  deliveryId?: string;
  status: "waiting" | "answered" | "ended" | "expired";
  expiresAt: number;
  createdAt: number;
  consumed: boolean;
  acked: boolean;
  stale: boolean;
  providerEnded: boolean;
}

const pairings = new Map<string, Pairing>();
const PAIRING_TTL_MS = 10 * 60_000;
const ROOM_ENV = ["MAZED_API_KEY", "LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"] as const;

let nowFn = () => Date.now();

export function setVoiceClock(fn: () => number) {
  nowFn = fn;
}

function now() {
  return nowFn();
}

function cleanup() {
  const current = now();
  for (const [code, pairing] of pairings) {
    if (pairing.expiresAt < current && pairing.status === "waiting") pairing.status = "expired";
    if (pairing.expiresAt + 60_000 < current) pairings.delete(code);
  }
}

function envSet(name: string) {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
}

export function voiceStatus() {
  const missing = ROOM_ENV.filter((name) => !envSet(name));
  const configured = missing.length === 0;
  const callback = envSet("MAZED_CALLBACK_TOKEN");
  return {
    live: false,
    mode: "simulated" as const,
    configured,
    verified: false,
    provider: "percept-1" as const,
    transport: "livekit" as const,
    callback,
    missing,
    reason: configured
      ? "Percept-1 uses a local LiveKit worker. This server has not verified a room, so browser pairing stays simulated and no call URL is offered."
      : `Simulated pairing only. Missing ${missing.join(", ")}.`,
  };
}

function cleanLine(value: unknown, max: number) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return undefined;
  return trimmed;
}

export function startPairing(input: {
  caseId?: string;
  goal?: string;
  municipality?: string;
  fieldKey?: string;
  choices?: string[];
  revision?: number;
}) {
  cleanup();
  const caseId = cleanLine(input.caseId, 80);
  const goal = cleanLine(input.goal, 240);
  const municipality = cleanLine(input.municipality, 80);
  const fieldKey = cleanLine(input.fieldKey, 64);
  if (input.caseId !== undefined && !caseId) return { error: "malformed" as const };
  if (input.goal !== undefined && input.goal !== "" && !goal) return { error: "malformed" as const };
  if (input.municipality !== undefined && input.municipality !== "" && !municipality) return { error: "malformed" as const };
  if (fieldKey && !/^[A-Za-z0-9_-]+$/.test(fieldKey)) return { error: "malformed" as const };
  if (input.revision !== undefined && (!Number.isInteger(input.revision) || input.revision < 0)) {
    return { error: "malformed" as const };
  }
  let choices: string[] | undefined;
  if (input.choices !== undefined) {
    if (!Array.isArray(input.choices) || input.choices.length < 1 || input.choices.length > 12) {
      return { error: "malformed" as const };
    }
    choices = [];
    for (const choice of input.choices) {
      const cleaned = cleanLine(choice, 80);
      if (!cleaned || choices.includes(cleaned)) return { error: "malformed" as const };
      choices.push(cleaned);
    }
  }
  const code = String(randomInt(10_000_000, 100_000_000));
  const token = randomBytes(24).toString("hex");
  const current = now();
  const pairing: Pairing = {
    code,
    token,
    caseId,
    revision: input.revision === undefined ? null : input.revision,
    goal,
    municipality,
    fieldKey,
    choices,
    status: "waiting",
    expiresAt: current + PAIRING_TTL_MS,
    createdAt: current,
    consumed: false,
    acked: false,
    stale: false,
    providerEnded: false,
  };
  pairings.set(code, pairing);
  return {
    code,
    token,
    expiresAt: pairing.expiresAt,
    mode: voiceStatus().mode,
    caseId: pairing.caseId,
    revision: pairing.revision,
    fieldKey: pairing.fieldKey,
    choices: pairing.choices,
    handoff: {
      transport: "livekit" as const,
      open: "explicit" as const,
      callUrl: null,
      speakCode: true,
    },
  };
}

export function secretMatch(left: string, right: string) {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}

function expireIfNeeded(pairing: Pairing) {
  if (pairing.expiresAt < now() && pairing.status === "waiting") pairing.status = "expired";
  return pairing.expiresAt < now() || pairing.status === "expired";
}

function publicPairing(pairing: Pairing) {
  const delivered = pairing.status === "answered" && !pairing.acked;
  return {
    code: pairing.code,
    status: pairing.status,
    goal: pairing.goal,
    answer: delivered ? pairing.answer : undefined,
    fieldKey: pairing.fieldKey,
    choices: pairing.choices,
    municipality: pairing.municipality,
    caseId: pairing.caseId,
    revision: pairing.revision,
    deliveryId: delivered ? pairing.deliveryId : undefined,
    acked: pairing.acked,
    stale: pairing.stale,
    providerEnded: pairing.providerEnded,
    mode: voiceStatus().mode,
  };
}

export function readPairing(code: string, token: string, currentRevision?: number) {
  cleanup();
  const pairing = pairings.get(code);
  if (!pairing) return { error: "expired" as const };
  if (!secretMatch(pairing.token, token)) return { error: "wrong-token" as const };
  if (expireIfNeeded(pairing)) return { error: "expired" as const };
  if (
    pairing.revision !== null &&
    currentRevision !== undefined &&
    currentRevision !== pairing.revision
  ) {
    pairing.stale = true;
    return {
      error: "stale" as const,
      caseId: pairing.caseId,
      revision: pairing.revision,
      currentRevision,
    };
  }
  if (pairing.stale) return { error: "stale" as const, caseId: pairing.caseId, revision: pairing.revision };
  return { pairing: publicPairing(pairing) };
}

export function endPairing(code: string, token: string) {
  const found = readPairing(code, token);
  if ("error" in found && found.error) return found;
  const pairing = pairings.get(code);
  if (!pairing) return { error: "expired" as const };
  pairing.status = "ended";
  return { ok: true as const, providerEnded: pairing.providerEnded };
}

export function endProviderCall(code: string, token: string) {
  cleanup();
  const pairing = pairings.get(code);
  if (!pairing) return { error: "expired" as const };
  if (!secretMatch(pairing.token, token)) return { error: "wrong-token" as const };
  if (expireIfNeeded(pairing)) return { error: "expired" as const };
  pairing.providerEnded = true;
  return { ok: true as const, providerEnded: true as const, status: pairing.status };
}

export function ackPairing(code: string, token: string) {
  const found = readPairing(code, token);
  if ("error" in found && found.error) return found;
  const pairing = pairings.get(code);
  if (!pairing || pairing.status !== "answered" || !pairing.answer) return { error: "malformed" as const };
  if (pairing.acked) return { error: "duplicate" as const };
  pairing.acked = true;
  return { ok: true as const, deliveryId: pairing.deliveryId, caseId: pairing.caseId, revision: pairing.revision };
}

function acceptAnswer(pairing: Pairing, answer: string, echoed?: { caseId?: string; revision?: number }) {
  if (expireIfNeeded(pairing)) return { error: "expired" as const };
  if (pairing.status === "ended") return { error: "cancelled" as const };
  if (pairing.consumed || pairing.status === "answered") return { error: "duplicate" as const };
  if (pairing.stale) return { error: "stale" as const, caseId: pairing.caseId, revision: pairing.revision };
  if (echoed?.caseId && pairing.caseId && echoed.caseId !== pairing.caseId) {
    return { error: "case" as const, caseId: pairing.caseId };
  }
  if (echoed?.revision !== undefined && pairing.revision !== null && echoed.revision !== pairing.revision) {
    pairing.stale = true;
    return { error: "stale" as const, caseId: pairing.caseId, revision: pairing.revision };
  }
  const canonical = pairing.choices?.length ? pairing.choices.find((choice) => choice === answer.trim()) : answer.trim();
  if (!canonical || (pairing.choices?.length && !pairing.choices.includes(canonical))) {
    return { error: "malformed" as const };
  }
  if (canonical.length > 200) return { error: "malformed" as const };
  pairing.answer = canonical;
  pairing.status = "answered";
  pairing.consumed = true;
  pairing.deliveryId = `dlv_${createHash("sha256").update(`${pairing.code}\0${canonical}`).digest("hex").slice(0, 16)}`;
  return {
    ok: true as const,
    answer: canonical,
    fieldKey: pairing.fieldKey,
    caseId: pairing.caseId,
    revision: pairing.revision,
    deliveryId: pairing.deliveryId,
  };
}

export function answerPairing(input: { code: string; token: string; answer: string; revision?: number; caseId?: string }) {
  cleanup();
  const pairing = pairings.get(input.code);
  if (!pairing) return { error: "expired" as const };
  if (!secretMatch(pairing.token, input.token)) return { error: "wrong-token" as const };
  return acceptAnswer(pairing, input.answer, { caseId: input.caseId, revision: input.revision });
}

export function readWorkerContext(code: string) {
  cleanup();
  if (!/^\d{8}$/.test(code)) return { error: "malformed" as const };
  const pairing = pairings.get(code);
  if (!pairing) return { error: "expired" as const };
  if (expireIfNeeded(pairing)) return { error: "expired" as const };
  if (pairing.status === "ended") return { error: "cancelled" as const };
  if (pairing.stale) return { error: "stale" as const, caseId: pairing.caseId, revision: pairing.revision };
  return {
    ok: true as const,
    status: pairing.status,
    fieldKey: pairing.fieldKey,
    choices: pairing.choices,
    goal: pairing.goal,
    municipality: pairing.municipality,
    caseId: pairing.caseId,
    revision: pairing.revision,
  };
}

export function acceptWorkerAnswer(input: { code: string; answer: string; caseId?: string; revision?: number }) {
  cleanup();
  if (!/^\d{8}$/.test(input.code)) return { error: "malformed" as const };
  const pairing = pairings.get(input.code);
  if (!pairing) return { error: "expired" as const };
  return acceptAnswer(pairing, input.answer, input);
}

export function resetPairings() {
  pairings.clear();
  nowFn = () => Date.now();
}
