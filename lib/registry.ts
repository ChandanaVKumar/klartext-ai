import procedures from "../data/registry.json";

export interface RegistryEntry {
  id: string;
  version: number;
  retired?: boolean;
  replaces?: string;
  jurisdiction: string;
  domain: string;
  source: string;
  lastChecked: string;
  freshUntil: string;
}

export function activeRegistry(now = "2026-12-18"): RegistryEntry[] {
  return (procedures as RegistryEntry[]).filter((entry) => !entry.retired && entry.freshUntil >= now);
}

export function staleRegistry(now = "2026-12-18"): RegistryEntry[] {
  return (procedures as RegistryEntry[]).filter((entry) => !entry.retired && entry.freshUntil < now);
}
