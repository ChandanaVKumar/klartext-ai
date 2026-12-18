export interface IssuerRecord {
  id: string;
  name: string;
  domains: string[];
  channels: string[];
  officialSource: string;
  reviewed: string;
  requestTypes: string[];
  contactRoute: string;
}

export const ISSUERS: IssuerRecord[] = [
  {
    id: "tk",
    name: "Techniker Krankenkasse",
    domains: ["tk.de"],
    channels: ["tk.de portal", "written post from a known membership address"],
    officialSource:
      "https://www.tk.de/techniker/unternehmensseiten/datenschutz/warnung-fingierte-anrufe-dubiose-e-mails-2028948",
    reviewed: "2026-12-18",
    requestTypes: ["membership", "insurance confirmation", "benefit status"],
    contactRoute: "https://www.tk.de/",
  },
  {
    id: "finanzamt",
    name: "Finanzamt",
    domains: ["finanzamt.de", "bund.de", "elster.de"],
    channels: ["ELSTER", "post"],
    officialSource: "https://www.elster.de/",
    reviewed: "2026-12-18",
    requestTypes: ["tax return", "receipts", "assessment"],
    contactRoute: "https://www.elster.de/",
  },
  {
    id: "bundesportal",
    name: "Bundesportal",
    domains: ["verwaltung.bund.de", "service.bund.de"],
    channels: ["verwaltung.bund.de"],
    officialSource: "https://verwaltung.bund.de/",
    reviewed: "2026-12-18",
    requestTypes: ["service information"],
    contactRoute: "https://verwaltung.bund.de/",
  },
];

export interface ExtractedDestination {
  kind: "url" | "email" | "qr";
  raw: string;
  host?: string;
}

const URL_RE = /\bhttps?:\/\/[^\s<>"')]+/gi;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const QR_RE = /QR:\s*(\S+)/gi;

export function extractDestinations(text: string): ExtractedDestination[] {
  const items: ExtractedDestination[] = [];
  for (const match of text.matchAll(URL_RE)) {
    const raw = match[0].replace(/[.,;]+$/, "");
    items.push({ kind: "url", raw, host: hostOf(raw) });
  }
  for (const match of text.matchAll(EMAIL_RE)) {
    const raw = match[0];
    items.push({ kind: "email", raw, host: raw.split("@")[1]?.toLowerCase() });
  }
  for (const match of text.matchAll(QR_RE)) {
    const raw = match[1];
    items.push({ kind: "qr", raw, host: hostOf(raw) });
  }
  return items;
}

export function hostOf(value: string): string | undefined {
  try {
    const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    return new URL(withProtocol).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return undefined;
  }
}

export function issuerForText(text: string, office?: string) {
  const haystack = text.toLowerCase();
  return ISSUERS.find((item) => {
    if (haystack.includes(item.name.toLowerCase())) return true;
    const clue = office?.toLowerCase().slice(0, 8);
    return Boolean(clue && clue.length > 3 && item.name.toLowerCase().includes(clue));
  });
}

export function registrable(host: string): string {
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return host;
  return parts.slice(-2).join(".");
}

export interface HostJudgement {
  host: string;
  status: "listed" | "lookalike" | "misleading-subdomain" | "third-party" | "missing" | "unknown";
  note: string;
}

function misleadingLabel(extra: string): boolean {
  if (!extra) return false;
  return extra
    .split(".")
    .filter(Boolean)
    .some(
      (label) =>
        /^(secure|login|update|account|verify|support)$/i.test(label) ||
        (label.includes("-") && /login|secure|account/i.test(label)),
    );
}

export function judgeHost(host: string | undefined, issuers = ISSUERS): HostJudgement {
  if (!host) return { host: "", status: "missing", note: "No destination host could be read." };
  for (const issuer of issuers) {
    for (const domain of issuer.domains) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        const extra = host.slice(0, host.length - domain.length).replace(/\.$/, "");
        if (misleadingLabel(extra)) {
          return {
            host,
            status: "misleading-subdomain",
            note: `${host} adds a sensitive label before the listed domain ${domain}.`,
          };
        }
        return { host, status: "listed", note: `${host} is on the reviewed list for ${issuer.name}.` };
      }
    }
  }
  for (const issuer of issuers) {
    for (const domain of issuer.domains) {
      const stem = domain.split(".")[0] ?? "";
      if (stem.length < 2) continue;
      const resembles = host.split(".").some((label) => label === stem || label.startsWith(`${stem}-`));
      if (resembles) {
        return {
          host,
          status: "lookalike",
          note: `${host} resembles ${domain} but is not that domain.`,
        };
      }
    }
  }
  if (/forms\.gle|docs\.google|bit\.ly|tinyurl|dropbox|wetransfer/i.test(host)) {
    return { host, status: "third-party", note: `${host} is a third-party host, not an issuer domain in the registry.` };
  }
  return { host, status: "unknown", note: `${host} is not in the reviewed issuer registry.` };
}
