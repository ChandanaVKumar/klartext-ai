export function localToday(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function stamp(date = new Date()): string {
  return date.toISOString();
}

export function makeId(prefix: string): string {
  const cryptoObj = globalThis.crypto;
  const rand =
    cryptoObj?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export function parseGermanDate(value: string): string | undefined {
  const match = value.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
  if (!match) return undefined;
  const day = match[1].padStart(2, "0");
  const month = match[2].padStart(2, "0");
  return `${match[3]}-${month}-${day}`;
}

export function formatDayMonth(iso?: string): { day: string; month: string } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(`${iso}T12:00:00`);
  return {
    day: String(date.getDate()),
    month: date.toLocaleString("en-GB", { month: "short" }),
  };
}
