import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import path from "node:path";

export const SPONSOR_LIMITS = { olostep: 500, apify: 0.5 } as const; // Olostep: 500 of ~1,000,000 promo credits
export type Sponsor = keyof typeof SPONSOR_LIMITS;
interface Ledger { version: 1; reservations: { provider: Sponsor; amount: number; at: string }[] }
export async function reserveSponsorBudget(provider: Sponsor, amount: number, directory = path.join(process.cwd(), ".local", "sponsor")) {
  if (!Number.isFinite(amount) || amount <= 0 || amount > SPONSOR_LIMITS[provider]) throw Error("Invalid reservation.");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const lockPath = path.join(directory, "budget.lock");
  // Cross-process lock. A crash leaves the lock in place: review, never auto-reset.
  const lock = await open(lockPath, "wx", 0o600);
  try {
    const file = path.join(directory, "budget.json");
    let ledger: Ledger;
    try { ledger = JSON.parse(await readFile(file, "utf8")); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw Error("Usage ledger unreadable. Requests blocked.");
      ledger = { version: 1, reservations: [] };
    }
    if (ledger.version !== 1 || !Array.isArray(ledger.reservations) || ledger.reservations.some(r => !["apify", "olostep"].includes(r.provider) || !Number.isFinite(r.amount) || r.amount <= 0)) throw Error("Usage ledger invalid. Requests blocked.");
    const used = ledger.reservations.filter(r => r.provider === provider).reduce((sum, r) => sum + r.amount, 0);
    if (used + amount > SPONSOR_LIMITS[provider] + 1e-8) throw Error("Local sponsor budget exhausted. No paid fallback.");
    ledger.reservations.push({ provider, amount, at: new Date().toISOString() });
    const tmp = await open(path.join(directory, "budget.tmp"), "w", 0o600);
    try { await tmp.writeFile(JSON.stringify(ledger)); await tmp.sync(); } finally { await tmp.close(); }
    await rename(path.join(directory, "budget.tmp"), file);
    return { reserved: used + amount, limit: SPONSOR_LIMITS[provider] };
  } finally {
    await lock.close(); await unlink(lockPath);
  }
}
