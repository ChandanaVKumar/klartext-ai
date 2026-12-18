"use client";

import { get, set } from "idb-keyval";
import type { Snapshot } from "../domain";
import { createSnapshot } from "./state";

const KEY = "amtly-application-snapshot-v1";

export async function loadSnapshot(): Promise<Snapshot> {
  const stored = await get<Snapshot>(KEY);
  if (!stored?.cases) {
    const fresh = createSnapshot();
    await set(KEY, fresh);
    return fresh;
  }
  return stored;
}

export async function saveSnapshot(snapshot: Snapshot): Promise<void> {
  await set(KEY, snapshot);
}
