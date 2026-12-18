"use client";

export interface ExtractedPage {
  page: number;
  text: string;
  source: "selectable" | "pending" | "manual";
}

const MAX_BYTES = 32 * 1024 * 1024;

export async function extractPdf(data: ArrayBuffer): Promise<ExtractedPage[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const loading = pdfjs.getDocument({
    data, useSystemFonts: true, enableXfa: false,
  });
  try {
    const doc = await loading.promise;
    if (doc.numPages > 80) throw new Error("Split PDFs longer than 80 pages.");
    const pages: ExtractedPage[] = [];
    for (let index = 1; index <= doc.numPages; index++) {
      const page = await doc.getPage(index);
      try {
        const content = await page.getTextContent();
        const text = content.items.map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
        ).join("").trim();
        pages.push({ page: index, text, source: text ? "selectable" : "pending" });
      } finally {
        page.cleanup();
      }
    }
    return pages;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new Error("This PDF is locked. Use an unlocked copy.");
    }
    throw error;
  } finally {
    await loading.destroy();
  }
}

export async function readLocalDocument(file: File): Promise<ExtractedPage[]> {
  if (file.size > MAX_BYTES) throw new Error("Choose a file up to 32 MB.");
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    return extractPdf(await file.arrayBuffer());
  }
  if (file.type.startsWith("image/")) return [{ page: 1, text: "", source: "pending" }];
  if (file.type === "text/plain" || /\.txt$/i.test(file.name)) {
    return [{ page: 1, text: (await file.text()).trim(), source: "manual" }];
  }
  throw new Error("Choose a PDF, image, or text file.");
}
