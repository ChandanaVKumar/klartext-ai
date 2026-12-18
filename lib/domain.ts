export const CASE_STATUSES = [
  "action",
  "progress",
  "waiting",
  "done",
  "submitted",
] as const;

export type CaseStatus = (typeof CASE_STATUSES)[number];

export type CaseKind =
  | "tax"
  | "permit"
  | "health"
  | "move"
  | "vehicle"
  | "wohngeld"
  | "passport"
  | "birth"
  | "formation"
  | "letter"
  | "other";

export type ContactPreference = "Post" | "Telefon";

export type EvidenceOrigin = "selectable" | "ocr" | "manual" | "pending" | "official";

export type StepBucket = "ready" | "needs-answer" | "waiting" | "done" | "not-applicable";

export interface ChecklistItem {
  id: string;
  label: string;
}

export interface CaseFile {
  id: string;
  name: string;
  mime: string;
  size: number;
  text: string;
  role: "source" | "attachment" | "export";
  sample?: boolean;
  page?: number;
  plate?: string;
  holder?: string;
  period?: string;
  reference?: string;
  expires?: string;
  requiredPages?: number[];
  copiedFrom?: string;
  reviewed?: boolean;
  unrelated?: boolean;
  boundToCity?: string;
  createdAt: string;
}

export interface PageEvidence {
  page: number;
  text: string;
  source: EvidenceOrigin;
  marker: string;
}

export interface Fact {
  key: string;
  value: string;
  sourceId: string;
  confirmation: "confirmed" | "proposed" | "corrected";
  revision: number;
}

export interface EvidenceItem {
  id: string;
  quote: string;
  fileId?: string;
  page?: number;
  officialUrl?: string;
  jurisdiction: string;
  retrievedAt: string;
  sourceId: string;
}

export interface PlanStep {
  id: string;
  title: string;
  reason: string;
  bucket: StepBucket;
  conditions: string[];
  prerequisites: string[];
  sourceIds: string[];
  officialUrl?: string;
  authority?: string;
  documents: string[];
  fee?: string;
  timing?: string;
  completionEvidence?: string;
}

export interface Finding {
  id: string;
  field: "sender" | "origin" | "channel" | "information";
  observation: string;
  evidence: string;
  uncertainty: string;
  expected: string;
  necessity: "expected" | "conditional" | "unconfirmed" | "unsafe";
  affectedAction?: string;
  safeNextStep: string;
  paused?: boolean;
}

export interface Receipt {
  id: string;
  issuer: string;
  caseReference: string;
  timestamp: string;
  listedFiles: string[];
  confirmation: "proposed" | "confirmed";
  source: string;
  period?: string;
}

export interface CaseEvent {
  id: string;
  caseId: string;
  baseRevision: number;
  type: string;
  actor: "user" | "system" | "provider";
  result: string;
  at: string;
}

export interface ActivityTrace {
  id: string;
  kind: "deterministic" | "fixture" | "live";
  label: string;
  at: string;
  ok: boolean;
}

export interface FormationAnswers {
  municipality?: string;
  activity?: "cafe" | "consulting" | "other";
  premises?: "yes" | "no" | "unknown";
  alcohol?: "yes" | "no" | "unknown";
  legalForm?: string;
  hiring?: "yes" | "no" | "unknown";
  customersOnPremises?: "yes" | "no" | "unknown";
}

export interface SignatureReport {
  status: "unsigned" | "present" | "modified" | "expired" | "untrusted" | "photo-unverified";
  signer?: string;
  checkedRevision?: string;
  evidence: string;
  limits: string;
  at: string;
}

export interface CaseRecord {
  id: string;
  revision: number;
  title: string;
  office: string;
  kind: CaseKind;
  status: CaseStatus;
  nextAction: string;
  sourceText: string;
  checklist: ChecklistItem[];
  completedStepIds: string[];
  files: CaseFile[];
  date?: string;
  entryType?: string;
  procedureId?: string;
  city?: string;
  region?: string;
  parentCaseId?: string;
  stale?: boolean;
  staleReason?: string;
  pageEvidence?: PageEvidence[];
  translation?: string;
  explanation?: string;
  reference?: string;
  plate?: string;
  contact?: ContactPreference;
  reply?: string;
  approval?: { revision: number; at: string; name: string; sample?: boolean } | null;
  facts: Fact[];
  evidence: EvidenceItem[];
  steps: PlanStep[];
  findings: Finding[];
  receipts: Receipt[];
  events: CaseEvent[];
  activity: ActivityTrace[];
  formation?: FormationAnswers;
  interview?: { answers: Record<string, string> };
  shieldPaused?: boolean;
  verificationDraft?: string;
  signature?: SignatureReport;
  coverageNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  displayName: string;
  profileReuse: boolean;
  privacyAccepted: boolean;
  reminderOptIn: boolean;
  outcomeFeedback?: string;
}

export interface Snapshot {
  version: 1;
  cases: CaseRecord[];
  settings: Settings;
  appliedEventIds: string[];
  profile?: { facts: { key: string; value: string; confirmedAt: string; sourceCaseId: string }[] };
  deletedAccountAt?: string;
}

export interface ApplyResult {
  snapshot: Snapshot;
  ok: boolean;
  reason?: "duplicate" | "stale" | "missing" | "malformed";
  caseId?: string;
}

export const STATUS_LABEL: Record<CaseStatus, string> = {
  action: "Action needed",
  progress: "In progress",
  waiting: "Waiting",
  done: "Completed",
  submitted: "Submitted, awaiting confirmation",
};
