import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { reserveSponsorBudget } from "./sponsor-budget";
import { refreshSource, sourceRequest } from "./sponsor-sources";
const dirs: string[] = [];
afterEach(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await Promise.all(dirs.splice(0).map(dir => rm(dir, {recursive:true,force:true}))); });
async function directory(){const dir=await mkdtemp(path.join(tmpdir(),"amtly-budget-"));dirs.push(dir);return dir;}
it("keeps reservations across callers and stops before exceeding the budget", async () => {
  const dir=await directory();
  await reserveSponsorBudget("olostep",300,dir);
  await expect(reserveSponsorBudget("olostep",201,dir)).rejects.toThrow("exhausted");
  await reserveSponsorBudget("olostep",200,dir);
  await expect(reserveSponsorBudget("olostep",1,dir)).rejects.toThrow("exhausted");
  expect(JSON.parse(await readFile(path.join(dir,"budget.json"),"utf8")).reservations).toHaveLength(2);
});
it("fails closed on a corrupt ledger and simultaneous reservation", async () => {
  const dir=await directory();
  await writeFile(path.join(dir,"budget.json"),"invalid");
  await expect(reserveSponsorBudget("apify",.1,dir)).rejects.toThrow("unreadable");
  await rm(path.join(dir,"budget.json"));
  const results=await Promise.allSettled([reserveSponsorBudget("apify",.4,dir),reserveSponsorBudget("apify",.4,dir)]);
  expect(results.filter(result=>result.status==="fulfilled")).toHaveLength(1);
});
it("blocks provider requests by default even if keys exist", async () => {
  vi.stubEnv("AMTLY_ENABLE_SPONSOR_LOOKUP","0");vi.stubEnv("OLOSTEP_API_KEY","fake");
  const spy=vi.spyOn(globalThis,"fetch");
  expect((await refreshSource({source:"registration-berlin",provider:"olostep"})).mode).toBe("reviewed");
  expect(spy).not.toHaveBeenCalled();
  expect(sourceRequest.safeParse({source:"https://private.example",provider:"olostep"}).success).toBe(false);
  expect(sourceRequest.safeParse({source:"registration-berlin",provider:"olostep",profile:"private"}).success).toBe(false);
});
