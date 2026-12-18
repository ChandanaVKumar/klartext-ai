import { createEvent } from "ics";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export async function buildReplyPdf(body: string, name: string, sample?: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let page = doc.addPage([595, 842]);
  const size = 11;
  const maxWidth = 499;
  page.drawText(sample ? "SAMPLE EXPORT" : "Klartext reply", { x: 48, y: 790, size, font, color: rgb(0.14, 0.33, 0.86) });
  let y = 750;
  for (const paragraph of `${body}\n\n${name}`.split("\n")) {
    if (!paragraph) {
      y -= 16;
      continue;
    }
    let line = "";
    for (const char of paragraph) {
      try { font.encodeText(char); } catch { throw Error("The PDF font cannot render a character. Copy the reviewed text instead."); }
      if (font.widthOfTextAtSize(line + char, size) > maxWidth) {
        if (y < 64) { page = doc.addPage([595, 842]); y = 780; }
        page.drawText(line, { x: 48, y, size, font });
        y -= 16;
        line = "";
      }
      line += char;
    }
    if (y < 64) { page = doc.addPage([595, 842]); y = 780; }
    page.drawText(line, { x: 48, y, size, font });
    y -= 16;
  }
  return doc.save();
}

export async function buildAnswerSheet(input: { reference: string; plate: string; contact: string; sample?: boolean }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const form = doc.getForm();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("Klartext answer sheet (sample, not an official form)", { x: 48, y: 780, size: 18, font });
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
  const start = new Date(Date.UTC(year, month - 1, day));
  if (start.toISOString().slice(0, 10) !== date) return { error: "Date is invalid." };
  const end = new Date(Date.UTC(year, month - 1, day + 1));
  const event = createEvent({
    title: "Document deadline",
    start: [year, month, day],
    end: [end.getUTCFullYear(), end.getUTCMonth() + 1, end.getUTCDate()],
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
    record.reference ? `ich beziehe mich auf Ihr Schreiben mit dem Aktenzeichen ${record.reference}.` : "ich beziehe mich auf Ihr Schreiben.",
    ...(record.plate ? [`Das betroffene Kennzeichen lautet ${record.plate}.`] : []),
    "Bitte bestätigen Sie mir den nächsten Schritt und den vorgesehenen Einreichungsweg.",
    `Bitte kontaktieren Sie mich per ${record.contact ?? "Post"}.`,
    "",
    "Mit freundlichen Grüßen",
  ].join("\n");
}
