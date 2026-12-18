import { createEvent } from "ics";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export async function buildReplyPdf(body: string, name: string, sample?: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(sample ? "SAMPLE EXPORT" : "Klartext reply", { x: 48, y: 790, size: 11, font, color: rgb(0.14, 0.33, 0.86) });
  body.split("\n").forEach((line, index) => {
    page.drawText(line.slice(0, 90), { x: 48, y: 750 - index * 16, size: 11, font, color: rgb(0.09, 0.14, 0.24) });
  });
  page.drawText(`Confirmed by ${name}`, { x: 48, y: 72, size: 10, font });
  return doc.save();
}

export async function buildAnswerSheet(input: { reference: string; plate: string; contact: string; sample?: boolean }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const form = doc.getForm();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(input.sample ? "Sample answer sheet" : "Answer sheet", { x: 48, y: 780, size: 18, font });
  const fields = [
    ["Aktenzeichen", input.reference, 700],
    ["Kennzeichen", input.plate, 630],
    ["Kontakt", input.contact, 560],
  ] as const;
  for (const [name, value, y] of fields) {
    page.drawText(name, { x: 48, y: y + 28, size: 11, font });
    const field = form.createTextField(name);
    field.setText(value);
    field.addToPage(page, { x: 48, y, width: 360, height: 24 });
  }
  form.updateFieldAppearances(font);
  return doc.save();
}

export function buildCalendar(date: string, caseId: string): { error?: string; value?: string } {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return { error: "Date is incomplete." };
  const event = createEvent({
    title: "Document deadline",
    start: [year, month, day],
    end: [year, month, day + 1],
    uid: `amtly-${caseId}-${date}@amtly.local`,
    productId: "amtly/calendar",
  });
  if (event.error || !event.value) return { error: event.error?.message ?? "Calendar export failed" };
  return { value: event.value };
}

export function downloadBytes(filename: string, bytes: Uint8Array, mime: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const url = URL.createObjectURL(new Blob([copy], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function draftReply(record: { reference?: string; plate?: string; contact?: string }): string {
  return [
    "Sehr geehrte Damen und Herren,",
    "",
    `zu Ihrem Schreiben mit dem Aktenzeichen ${record.reference ?? "ohne Aktenzeichen"} übersende ich die Zulassungsbescheinigung Teil I.`,
    `Das Kennzeichen lautet ${record.plate ?? "ohne Kennzeichen"}.`,
    `Bitte kontaktieren Sie mich per ${record.contact ?? "Post"}.`,
    "",
    "Mit freundlichen Grüßen",
  ].join("\n");
}
