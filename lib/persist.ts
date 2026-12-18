"use client";

import { get, set } from "idb-keyval";
import type { Snapshot } from "./domain";
import { createSnapshot, migrateSnapshot } from "./state";

const KEY = "amtly-snapshot-v1";

export async function loadSnapshot(): Promise<Snapshot> {
  const stored = await get<Snapshot>(KEY);
  if (!stored) {
    const fresh = createSnapshot();
    await set(KEY, fresh);
    return fresh;
  }
  const migrated = migrateSnapshot(stored);
  await set(KEY, migrated);
  return migrated;
}

export async function saveSnapshot(snapshot: Snapshot): Promise<void> {
  await set(KEY, snapshot);
}
