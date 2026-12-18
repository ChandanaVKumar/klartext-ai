import { chromium, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

const base = new URL(process.env.AMTLY_PREVIEW_URL || "http://127.0.0.1:4188");
const profile = {
  source: "Techniker Krankenkasse\nFrau Beate Testperson, Birkenweg 14\nAktenzeichen PR-92841\nFrist: 20.01.2027\nBitte laden Sie die Unterlagen hier hoch: https://tk-secure-login.example/upload",
  privateValues: ["Beate", "Birkenweg", "PR-92841", "20.01.2027", "tk-secure-login.example"],
};
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(7500);
  const external = [];
  const analysisPosts = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== base.origin) external.push(url.origin);
    if (url.pathname === "/api/cursor" && request.method() === "POST") analysisPosts.push(request.postDataJSON());
  });
  const button = (text) => page.getByRole("button", { name: text, exact: true });
  const nav = () => page.getByRole("navigation", { name: "Primary", exact: true });
  const dialog = () => page.locator("dialog[open]");
  const overview = () => nav().getByRole("button", { name: "Home" }).click();
  const askKlara = () => page.locator("aside.sidebar").getByRole("button", { name: "Ask Klara", exact: true }).click();
  const tab = (name) => page.getByRole("tab", { name: new RegExp(`^${name}`) }).click();

  await page.goto(base.href, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Active cases" })).toBeVisible();
  await expect(page.locator(".stat").filter({ hasText: "Active cases" }).locator(".stat-value")).toHaveText("3");

  await askKlara();
  await button("Start a Berlin move with a vehicle case").click();
  await page.getByRole("combobox", { name: "City", exact: true }).selectOption("Hamburg");
  await expect(page.getByText("Hamburg", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /vehicle.*stale/i })).toBeVisible();

  await overview();
  await askKlara();
  await dialog().getByLabel("Task", { exact: true }).fill("I want to open a café in Berlin");
  await button("Create case").click();
  await expect(page.getByText("Will you serve alcohol?")).toBeVisible();
  await button("No").click();
  await expect(page.getByRole("heading", {name: "Will you use premises open to customers?"})).toBeVisible();

  await nav().getByRole("button", { name: "Cases" }).click();
  await page.getByRole("button", { name: /Resident parking permit.*Bürgeramt/ }).first().click();
  await page.getByTestId("attach-file").setInputFiles({
    name: "wrong-certificate.txt", mimeType: "text/plain",
    buffer: Buffer.from("Zulassungsbescheinigung Teil I\nKennzeichen MS-AB 132"),
  });
  await expect(page.locator('p[role=alert]').first()).toContainText("was not attached");
  await tab("Reply");
  await page.getByLabel("I reviewed this reply").check();
  await button("Approve export").click();
  for (const [label, suffix] of [["Reply PDF", ".pdf"], ["Answer sheet", ".pdf"], ["Calendar", ".ics"]]) {
    const download = page.waitForEvent("download");
    await button(label).click();
    expect((await download).suggestedFilename().endsWith(suffix)).toBe(true);
  }

  const receipt = page.getByPlaceholder("Paste a submission receipt");
  await receipt.fill("Bürgeramt Musterstadt\nAktenzeichen: P-0000\nEingang: 2026-12-18\nDatei: registration.pdf");
  await expect(button("Confirm receipt match")).toBeDisabled();
  await receipt.fill("Bürgeramt Musterstadt\nAktenzeichen: P-1042\nEingang: 2026-12-18\nDatei: registration.pdf");
  await page.getByLabel("I reviewed the sender and receipt").check();
  await button("Confirm receipt match").click();
  await page.getByLabel("Follow-up text").fill("Bürgeramt Musterstadt\nAktenzeichen: P-1042\nBitte reichen Sie die Unterlagen ein.");
  await button("Compare with confirmed receipts").click();
  await expect(page.getByText("Matching receipt found", { exact: true })).toBeVisible();

  await overview();
  await button("Scan a letter").click();
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Techniker Krankenkasse", { x: 45, y: 720 });
  pdf.addPage().drawText("Frist: 20.01.2027", { x: 45, y: 720 });
  await dialog().locator('input[type="file"]').setInputFiles({
    name: "sample.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()),
  });
  await expect(dialog().getByText("Page 2: selectable")).toBeVisible();
  await expect(dialog().getByLabel("Extracted text")).toHaveValue(/20\.01\.2027/);
  await dialog().getByLabel("Extracted text").fill(profile.source);
  await button("Save case").click();
  await expect(page.getByText(/The affected reply is paused/)).toBeVisible();
  await tab("Reply");
  await expect(button("Approve export")).toBeDisabled();
  await tab("Letter");
  await page.getByText("Review what AI can see", { exact: true }).click();
  await button("Analyze these categories").click();
  await expect(page.getByText(/Local preview.*No AI request was sent/)).toBeVisible();
  expect(analysisPosts).toHaveLength(1);
  expect(analysisPosts[0]).toMatchObject({ sender: "health insurer", verifySender: true });
  expect(Object.keys(analysisPosts[0]).sort()).toEqual(
    ["deadline", "documents", "intent", "sender", "verifySender"],
  );
  for (const value of profile.privateValues) expect(JSON.stringify(analysisPosts)).not.toContain(value);

  await page.reload({ waitUntil: "networkidle" });
  await nav().getByRole("button", { name: "Cases" }).click();
  await expect(page.getByRole("button", { name: /Health insurance letter/ }).first()).toBeVisible();
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
  console.log("Browser smoke passed: linked move, company question, attachment rejection, exports, receipt matching, local PDF, Shield, private payload, and persistence. No third-party browser requests.");
} finally {
  await browser.close();
}
