"use client";

export interface ExtractedPage {
  page: number;
  text: string;
  source: "selectable" | "pending";
  image?: string;
}

export async function extractPdf(data: ArrayBuffer, onProgress?: (page: number, total: number) => void): Promise<ExtractedPage[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  try {
    const doc = await pdfjs.getDocument({ data }).promise;
    if (doc.numPages > 80) throw new Error("This PDF has more than 80 pages.");
    const pages: ExtractedPage[] = [];
    for (let index = 1; index <= doc.numPages; index += 1) {
      const page = await doc.getPage(index);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      let image: string | undefined;
      const sparse = text.length < 40;
      if (sparse) {
        const viewport = page.getViewport({ scale: 1.2 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.min(viewport.width, 1400);
        canvas.height = Math.min(viewport.height, 1800);
        const context = canvas.getContext("2d");
        if (context) {
          await page.render({ canvasContext: context, viewport, canvas }).promise;
          image = canvas.toDataURL("image/jpeg", 0.7);
        }
      }
      pages.push({ page: index, text, source: sparse ? "pending" : "selectable", image });
      onProgress?.(index, doc.numPages);
    }
    return pages;
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    const message = error instanceof Error ? error.message : "";
    if (name === "PasswordException" || /password/i.test(message)) {
      throw new Error("This PDF is locked. Unlock it and upload the file again.");
    }
    throw error;
  }
}
