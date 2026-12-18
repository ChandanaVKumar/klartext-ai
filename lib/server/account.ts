import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export function accountConfigured() {
  return Boolean(process.env.AMTLY_DATA_DIR && process.env.AMTLY_ACCOUNT_SECRET);
}

function keyFor(user: string) {
  return scryptSync(process.env.AMTLY_ACCOUNT_SECRET ?? "", user, 32);
}

export async function writeAccount(user: string, payload: unknown) {
  if (!accountConfigured()) throw new Error("Durable storage is not configured.");
  const dir = path.join(process.env.AMTLY_DATA_DIR!, user);
  await mkdir(dir, { recursive: true });
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(user), iv);
  const plain = Buffer.from(JSON.stringify(payload));
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  const body = Buffer.concat([iv, tag, encrypted]);
  const finalPath = path.join(dir, "snapshot.bin");
  const tempPath = path.join(dir, "snapshot.bin.tmp");
  await writeFile(tempPath, body);
  await writeFile(finalPath, body);
  await rm(tempPath, { force: true });
}

export async function readAccount(user: string) {
  if (!accountConfigured()) throw new Error("Durable storage is not configured.");
  const finalPath = path.join(process.env.AMTLY_DATA_DIR!, user, "snapshot.bin");
  const body = await readFile(finalPath);
  const iv = body.subarray(0, 12);
  const tag = body.subarray(12, 28);
  const encrypted = body.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", keyFor(user), iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(plain.toString("utf8")) as unknown;
}

export async function deleteAccount(user: string) {
  if (!accountConfigured()) throw new Error("Durable storage is not configured.");
  await rm(path.join(process.env.AMTLY_DATA_DIR!, user), { recursive: true, force: true });
}
