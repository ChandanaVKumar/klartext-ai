export interface ProcedureRecord {
  id: string;
  serviceId?: string;
  title: string;
  jurisdiction: "federal" | "state" | "municipal";
  appliesWhen: string[];
  requiredEvidence: string[];
  conditionalEvidence: { when: string; evidence: string }[];
  dependencies: string[];
  officialUrl: string;
  lastChecked: string;
  fee?: string | "unknown";
  timing?: string | "unknown";
  authority: string;
  group: "registration" | "tax" | "entity" | "sector" | "premises" | "employer" | "residence" | "identity";
}

export const PROCEDURES: ProcedureRecord[] = [
  {
id: "trade-registration",
  title: "Gewerbeanmeldung",
    jurisdiction: "municipal",
    appliesWhen: ["activity:cafe", "activity:other"],
    requiredEvidence: ["Identity document", "Description of the activity"],
    conditionalEvidence: [{ when: "premises:yes", evidence: "Address of the premises" }],
    dependencies: [],
    officialUrl: "https://www.existenzgruendungsportal.de/Redaktion/DE/BMWK-Infopool/Antworten/Gruendungsplanung/Gewerbe-Genehmigungen/Anmeldung/Unternehmen-gruenden-erste-Schritte",
    lastChecked: "2026-12-18",
    fee: "Published locally; confirm on the municipal page",
    timing: "Often immediate acknowledgement; operating permission is separate",
    authority: "Gewerbeamt of the municipality",
    group: "registration",
  },
  {
    id: "tax-registration",
    title: "Tax registration questionnaire",
    jurisdiction: "state",
    appliesWhen: ["activity:cafe", "activity:consulting", "activity:other"],
    requiredEvidence: ["Tax number questionnaire"],
    conditionalEvidence: [],
    dependencies: ["trade-registration"],
    officialUrl: "https://www.elster.de/",
    lastChecked: "2026-12-18",
    fee: "unknown",
    timing: "Set by the Finanzamt after the questionnaire",
    authority: "Finanzamt",
    group: "tax",
  },
  {
    id: "legal-form",
    title: "Choose and, if required, form the legal entity",
    jurisdiction: "federal",
    appliesWhen: ["always"],
    requiredEvidence: [],
    conditionalEvidence: [
      { when: "legalForm:GmbH", evidence: "Notarial formation and commercial register filing" },
      { when: "legalForm:UG", evidence: "Notarial formation and commercial register filing" },
    ],
    dependencies: [],
    officialUrl: "https://www.existenzgruendungsportal.de/",
    lastChecked: "2026-12-18",
    fee: "unknown",
    timing: "unknown",
    authority: "Notary and register court when an entity is required",
    group: "entity",
  },
  {
    id: "food-premises",
    title: "Food premises notification",
    jurisdiction: "municipal",
    appliesWhen: ["activity:cafe", "premises:yes"],
    requiredEvidence: ["Premises address", "Food handling description"],
    conditionalEvidence: [],
    dependencies: ["trade-registration"],
    officialUrl: "https://service.berlin.de/dienstleistung/327483/",
    lastChecked: "2026-12-18",
    fee: "See the municipal food-premises page",
    timing: "Inspection timing is set by the authority",
    authority: "Lebensmittelüberwachung / Ordnungsamt",
    group: "premises",
  },
  {
    id: "alcohol-licence",
    title: "Alcohol service permission",
    jurisdiction: "municipal",
    appliesWhen: ["alcohol:yes", "activity:cafe"],
    requiredEvidence: ["Alcohol service description", "Premises details"],
    conditionalEvidence: [],
    dependencies: ["food-premises"],
    officialUrl: "https://service.berlin.de/dienstleistung/327483/",
    lastChecked: "2026-12-18",
    fee: "Published on the local Gaststätten page when the city is supported",
    timing: "Cannot be promised for tomorrow",
    authority: "Gaststättenbehörde",
    group: "sector",
  },
  {
    id: "employer-registration",
    title: "Employer registration",
    jurisdiction: "federal",
    appliesWhen: ["hiring:yes"],
    requiredEvidence: ["Betriebsnummer request"],
    conditionalEvidence: [],
    dependencies: ["tax-registration"],
    officialUrl: "https://www.arbeitsagentur.de/",
    lastChecked: "2026-12-18",
    fee: "unknown",
    timing: "Follow the Bundesagentur für Arbeit process",
    authority: "Bundesagentur für Arbeit",
    group: "employer",
  },
  {
    id: "consulting-classification",
    title: "Classify the consulting activity",
    jurisdiction: "federal",
    appliesWhen: ["activity:consulting"],
    requiredEvidence: [],
    conditionalEvidence: [],
    dependencies: [],
    officialUrl: "https://www.existenzgruendungsportal.de/",
    lastChecked: "2026-12-18",
    fee: "unknown",
    timing: "unknown",
    authority: "Finanzamt, after the facts are clear",
    group: "registration",
  },
];

export const LOCAL_FORMATION_URLS: Record<string, { trade: string; alcohol: string; food: string }> = {
  Berlin: {
    trade: "https://service.berlin.de/dienstleistung/121921/",
    alcohol: "https://service.berlin.de/dienstleistung/327483/",
    food: "https://service.berlin.de/dienstleistung/327483/",
  },
  Hamburg: {
    trade: "https://www.hamburg.de/service/info/11253329/",
    alcohol: "https://www.hamburg.de/service/",
    food: "https://www.hamburg.de/service/",
  },
  Munich: {
    trade: "https://stadt.muenchen.de/service/info/gewerbe-anmelden/10425886/",
    alcohol: "https://stadt.muenchen.de/service/info/gaststaettenerlaubnis/",
    food: "https://stadt.muenchen.de/service/info/lebensmittelueberwachung/",
  },
  Cologne: {
    trade: "https://www.stadt-koeln.de/service/produkt/gewerbe-anmelden",
    alcohol: "https://www.stadt-koeln.de/service/produkt/gaststaettenerlaubnis",
    food: "https://www.stadt-koeln.de/service/produkt/lebensmittelueberwachung",
  },
  Frankfurt: {
    trade: "https://frankfurt.de/service-und-rathaus/verwaltung/aemter-und-institutionen",
    alcohol: "https://frankfurt.de/service-und-rathaus/verwaltung",
    food: "https://frankfurt.de/service-und-rathaus/verwaltung",
  },
};

export const SUPPORTED_CITIES = Object.keys(LOCAL_FORMATION_URLS);
