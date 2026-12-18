/**
 * On-device masking for letters before any text reaches Grok.
 *
 * Deterministic code, no AI. Personal data is replaced by stable placeholders
 * such as [NAME_1] or [IBAN_1]. The placeholder -> original map never leaves
 * the browser, so a reply drafted by the agent can be re-filled locally.
 * Kept: office names, deadlines, amounts, document names, the actual request.
 */

export type MaskKind = "NAME" | "STREET" | "POSTCODE_CITY" | "IBAN" | "EMAIL" | "PHONE" | "ID" | "BIRTHDATE" | "TAX_ID";

export interface MaskResult {
  masked: string;
  /** placeholder -> original. Keep on the device. */
  map: Record<string, string>;
  counts: Partial<Record<MaskKind, number>>;
}

const ID_LABELS = [
  "Versichertennummer", "Versicherten-Nr\\.?", "Krankenversichertennummer", "Rentenversicherungsnummer", "Sozialversicherungsnummer",
  "Aktenzeichen", "Az\\.?", "Kundennummer", "Mitgliedsnummer", "Vorgangsnummer", "Kassenzeichen", "Personalausweisnummer",
  "Steuernummer", "Mandatsreferenz", "Vertragsnummer", "Buchungszeichen", "Geschäftszeichen", "Unser Zeichen", "Ihr Zeichen",
];

export function maskLetter(input: string, existing?: Record<string, string>): MaskResult {
  const map: Record<string, string> = { ...(existing ?? {}) };
  const reverse = new Map(Object.entries(map).map(([placeholder, original]) => [original, placeholder]));
  const counts: Partial<Record<MaskKind, number>> = {};
  const counters: Partial<Record<MaskKind, number>> = {};
  for (const placeholder of Object.keys(map)) {
    const match = /^\[([A-Z_]+)_(\d+)\]$/.exec(placeholder);
    if (match) counters[match[1] as MaskKind] = Math.max(counters[match[1] as MaskKind] ?? 0, Number(match[2]));
  }

  const placeholderFor = (kind: MaskKind, original: string) => {
    const clean = original.trim();
    const known = reverse.get(clean);
    if (known) return known;
    const next = (counters[kind] ?? 0) + 1;
    counters[kind] = next;
    const placeholder = `[${kind}_${next}]`;
    map[placeholder] = clean;
    reverse.set(clean, placeholder);
    counts[kind] = (counts[kind] ?? 0) + 1;
    return placeholder;
  };

  let text = input;
  const swap = (pattern: RegExp, kind: MaskKind, group = 0) => {
    text = text.replace(pattern, (...args: unknown[]) => {
      const whole = args[0] as string;
      const target = group ? (args[group] as string | undefined) : whole;
      if (!target || /^\[[A-Z_]+_\d+\]$/.test(target.trim())) return whole;
      return whole.replace(target, placeholderFor(kind, target));
    });
  };

  // Strong identifiers first.
  swap(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g, "IBAN");
  swap(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "EMAIL");
  swap(/(?:\+49|\b0)[\d ()/-]{7,}\d/g, "PHONE");
  swap(/\b(?:Steuer-?ID|Steueridentifikationsnummer|IdNr\.?)[:\s]*((?:\d[ ]?){11})/gi, "TAX_ID", 1);
  swap(new RegExp(`\\b(?:${ID_LABELS.join("|")})\\s*[:.]?\\s*\\n?\\s*([A-Z0-9][A-Z0-9 ./-]{3,30}[A-Z0-9])`, "gi"), "ID", 1);
  swap(/\b(?:geb(?:oren)?\.?(?: am)?|Geburtsdatum)[:\s]*(\d{1,2}\.\d{1,2}\.\d{4})/gi, "BIRTHDATE", 1);
  // Health-insurance number shape: one letter + 9 digits.
  swap(/\b[A-Z]\d{9}\b/g, "ID");

  // Names after salutations and in recipient lines.
  const NAME = "([A-ZÄÖÜ][\\p{L}'’-]+(?:[ -][A-ZÄÖÜ][\\p{L}'’-]+){0,3})";
  swap(new RegExp(`(?:Sehr geehrte[rs]?|Guten Tag|Hallo|Liebe[rs]?)\\s+(?:(?:Frau|Herr|Dr\\.|Prof\\.)\\s+)*${NAME}`, "gu"), "NAME", 1);
  swap(new RegExp(`(?:^|\\n)\\s*(?:Frau|Herrn?|An)\\s+(?:(?:Dr\\.|Prof\\.)\\s+)*${NAME}`, "gu"), "NAME", 1);
  swap(new RegExp(`(?:Name|Versicherte[rs]?|Antragsteller(?:in)?|Empfänger(?:in)?)\\s*:\\s*${NAME}`, "gu"), "NAME", 1);

  // Street + house number and postcode + city lines.
  swap(/\b([A-ZÄÖÜ][\p{L}.-]*(?:[ \t-][\p{L}.-]+){0,3}(?:straße|strasse|str\.|weg|allee|platz|gasse|ring|damm|ufer|chaussee|steig|pfad)[ \t]+\d+[a-z]?(?:\s*[-/]\s*\d+[a-z]?)?)/giu, "STREET", 1);
  swap(/\b(\d{5}[ \t]+[A-ZÄÖÜ][\p{L}-]+(?:[ \t]+(?:am|an der|im|in der|bei)[ \t]+[A-ZÄÖÜ][\p{L}-]+)?)/gu, "POSTCODE_CITY", 1);

  // Every later occurrence of an already-masked value (for example the name repeated in the body).
  for (const [placeholder, original] of Object.entries(map)) {
    if (original.length < 3) continue;
    text = text.split(original).join(placeholder);
  }

  return { masked: text, map, counts };
}

/** Put the user's real details back, on the device only. */
export function unmask(text: string, map: Record<string, string>): string {
  return text.replace(/\[[A-Z_]+_\d+\]/g, (placeholder) => map[placeholder] ?? placeholder);
}

/** Server-side defence: refuse text that still looks like it contains raw personal identifiers. */
export function looksUnmasked(text: string): string[] {
  const problems: string[] = [];
  if (/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}/.test(text)) problems.push("IBAN");
  if (/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(text)) problems.push("email");
  if (/\b[A-Z]\d{9}\b/.test(text)) problems.push("insurance number");
  if (/\b(?:Steuer-?ID|IdNr)[:\s]*\d{2}/i.test(text)) problems.push("tax ID");
  return problems;
}
