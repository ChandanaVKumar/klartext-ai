import catalogue from "../data/catalogue.json";

export interface ServiceHit {
  id: string;
  titleDe: string;
  titleEn: string;
  region?: string;
  url: string;
}

interface CatalogueFile {
  generatedAt: string;
  source: string;
  services: { id: string; titleDe: string; titleEn: string }[];
}

const data = catalogue as CatalogueFile;

const ID_RE = /^\d{11,14}$/;

export function portalUrl(id: string): string {
  if (!ID_RE.test(id)) throw new Error("Invalid service id");
  return `https://verwaltung.bund.de/leistungsverzeichnis/de/leistung/${id}`;
}

export function knownServices(): ServiceHit[] {
  return data.services.map((service) => ({
    ...service,
    url: portalUrl(service.id),
  }));
}

export function serviceById(id: string): ServiceHit | undefined {
  const row = data.services.find((service) => service.id === id);
  if (!row) return undefined;
  return { ...row, url: portalUrl(row.id) };
}

export interface GoalMatch {
  procedureId?: string;
  title: string;
  confidence: "exact" | "unclear";
  region?: string;
  city?: string;
  kind: "move" | "passport" | "vehicle" | "wohngeld" | "birth" | "formation" | "search";
}

const CITIES: Record<string, string> = {
  berlin: "Berlin",
  hamburg: "Hamburg",
  munich: "Munich",
  münchen: "Munich",
  cologne: "Cologne",
  köln: "Cologne",
  frankfurt: "Frankfurt",
  dresden: "Dresden",
};

export function matchGoal(text: string): GoalMatch {
  const lower = text.toLowerCase();
  const cityKey = Object.keys(CITIES).find((key) => lower.includes(key));
  const city = cityKey ? CITIES[cityKey] : undefined;
  if (/moving|move to|umzug|anmeld|wohnsitz|register my address|i am moving/.test(lower)) {
    return { procedureId: "99115005104001", title: "Anmeldung einer Wohnung", confidence: city ? "exact" : "unclear", city, kind: "move" };
  }
  if (/secondary residence|nebenwohnung/.test(lower)) {
    return { procedureId: "99115005104002", title: "Anmeldung einer Nebenwohnung", confidence: "exact", city, kind: "move" };
  }
  if (/passport|reisepass/.test(lower)) {
    return { procedureId: "99085001012004", title: "Reisepass", confidence: city ? "exact" : "unclear", city, kind: "passport" };
  }
  if (/buy.*car|buying.*car|bought.*car|car registration|auto kaufen|autokauf|vehicle record|fahrzeugakte|kfz|zulassungsbescheinigung/.test(lower)) {
    return { procedureId: "99900900906952", title: "Fahrzeugdaten", confidence: "exact", city, kind: "vehicle" };
  }
  if (/wohngeld|housing benefit/.test(lower)) {
    return { procedureId: "99107023011003", title: "Wohngeld Änderung", confidence: "exact", city, kind: "wohngeld" };
  }
  if (/birth certificate|geburtsurkunde/.test(lower)) {
    return { title: "Geburtsurkunde", confidence: "unclear", city, kind: "birth" };
  }
  if (/start.*business|start.*company|open.*business|open.*company|café|cafe|consulting|gründ|gewerbe/.test(lower)) {
    return { title: "Business formation", confidence: "unclear", city, kind: "formation" };
  }
  return { title: "Search the federal catalogue", confidence: "unclear", city, kind: "search" };
}

export function searchServices(query: string): ServiceHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return knownServices();
  return knownServices().filter((service) =>
    `${service.titleDe} ${service.titleEn} ${service.id}`.toLowerCase().includes(q),
  );
}

export const MOVE_LINKS: Record<string, { label: string; url: string }[]> = {
  Berlin: [
    { label: "Registration", url: "https://service.berlin.de/dienstleistung/120686/" },
    { label: "Appointments", url: "https://service.berlin.de/terminvereinbarung/" },
    { label: "Online registration", url: "https://serviceportal.gemeinsamonline.de/Onlinedienste/Service/Entry/EWA" },
  ],
  Hamburg: [
    { label: "Hamburg residence service", url: "https://www.hamburg.de/service/info/11253329/" },
    { label: "Hamburg service finder", url: "https://www.hamburg.de/service/" },
  ],
  Munich: [
    { label: "Munich registration", url: "https://stadt.muenchen.de/service/info/wohnsitz-anmelden/10425886/" },
  ],
  Cologne: [
    { label: "Cologne registration", url: "https://www.stadt-koeln.de/service/produkt/wohnsitz-anmelden" },
  ],
  Frankfurt: [
    { label: "Frankfurt citizen service", url: "https://frankfurt.de/service-und-rathaus/verwaltung/aemter-und-institutionen/buergeramt" },
  ],
};

export const MOVE_SECTIONS = [
  { id: "identity", label: "Identity document and any previous registration certificate" },
  { id: "housing", label: "Confirmation from the housing provider" },
  { id: "form", label: "Registration form: new address, previous address, and the people moving" },
];

export function federalFallback(id?: string): string {
  return id && ID_RE.test(id) ? portalUrl(id) : "https://verwaltung.bund.de/";
}
