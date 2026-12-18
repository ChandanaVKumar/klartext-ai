export const MOVE_CITIES = ["Berlin", "Hamburg", "Munich", "Cologne", "Frankfurt"] as const;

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
  Munich: [{ label: "Munich registration", url: "https://stadt.muenchen.de/service/info/wohnsitz-anmelden/10425886/" }],
  Cologne: [{ label: "Cologne registration", url: "https://www.stadt-koeln.de/service/produkt/wohnsitz-anmelden" }],
  Frankfurt: [
    {
      label: "Frankfurt citizen service",
      url: "https://frankfurt.de/service-und-rathaus/verwaltung/aemter-und-institutionen/buergeramt",
    },
  ],
};

export const MOVE_SECTIONS = [
  { id: "identity", label: "Identity document and any previous registration certificate" },
  { id: "housing", label: "Confirmation from the housing provider" },
  { id: "form", label: "Registration form: new address, previous address, and the people moving" },
];

export function portalUrl(id: string): string {
  return `https://verwaltung.bund.de/leistungsverzeichnis/de/leistung/${id}`;
}
