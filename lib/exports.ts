import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { createEvent } from "ics";

export async function buildReplyPdf(input: { body: string; sample?: boolean; name: string }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(input.sample ? "SAMPLE EXPORT" : "Klartext reply", {
    x: 48,
    y: 790,
    size: 11,
    font,
    color: rgb(0.14, 0.33, 0.86),
  });
  const lines = wrap(input.body, 90);
  lines.forEach((line, index) => {
    page.drawText(line, { x: 48, y: 750 - index * 16, size: 11, font, color: rgb(0.09, 0.14, 0.24) });
  });
  page.drawText(`Confirmed by ${input.name}`, { x: 48, y: 80, size: 10, font });
  return doc.save();
}

export async function buildAnswerSheet(input: {
  reference: string;
  plate: string;
  contact: string;
  sample?: boolean;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const form = doc.getForm();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(input.sample ? "Sample answer sheet" : "Answer sheet", {
    x: 48,
    y: 780,
    size: 18,
    font,
    color: rgb(0.09, 0.14, 0.24),
  });
  const fields: { name: "Aktenzeichen" | "Kennzeichen" | "Kontakt"; value: string; y: number }[] = [
    { name: "Aktenzeichen", value: input.reference, y: 700 },
    { name: "Kennzeichen", value: input.plate, y: 630 },
    { name: "Kontakt", value: input.contact, y: 560 },
  ];
  for (const field of fields) {
    page.drawText(field.name, { x: 48, y: field.y + 28, size: 11, font });
    const box = form.createTextField(field.name);
    box.setText(field.value);
    box.addToPage(page, { x: 48, y: field.y, width: 360, height: 24 });
  }
  form.updateFieldAppearances(font);
  return doc.save();
}

export function buildCalendar(input: { date: string; caseId: string }): { error?: string; value?: string } {
  const [year, month, day] = input.date.split("-").map(Number);
  if (!year || !month || !day) return { error: "Date is incomplete." };
  const uid = `amtly-${input.caseId}-${input.date}@amtly.local`;
  const event = createEvent({
    title: "Document deadline",
    start: [year, month, day],
    end: [year, month, day + 1],
    uid,
    productId: "amtly/calendar",
    calName: "Klartext",
  });
  if (event.error || !event.value) return { error: event.error?.message ?? "Calendar export failed" };
  return { value: event.value };
}

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    let rest = paragraph;
    while (rest.length > width) {
      lines.push(rest.slice(0, width));
      rest = rest.slice(width);
    }
    lines.push(rest);
  }
  return lines;
}

export function downloadBlob(filename: string, bytes: Uint8Array, mime: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
