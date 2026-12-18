import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

async function ocrImage(filePath: string): Promise<string> {
  // Dynamic import so the project still runs even if tesseract assets are unavailable.
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("por+eng");
  try {
    const { data } = await worker.recognize(filePath);
    return (data.text || "").trim();
  } finally {
    await worker.terminate();
  }
}

function hasPdftoppm(): boolean {
  try {
    execFileSync("pdftoppm", ["-v"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export async function extractTextFromScannedPdf(buffer: Buffer): Promise<string> {
  if (!hasPdftoppm()) {
    throw new Error(
      "PDF sem texto extraível (possível PDF escaneado). Instale 'pdftoppm' (poppler) e 'tesseract.js' com dados de idioma para OCR."
    );
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "analu-ocr-"));
  const pdfPath = path.join(tmpDir, "input.pdf");
  const prefix = path.join(tmpDir, "page");
  fs.writeFileSync(pdfPath, buffer);

  try {
    execFileSync("pdftoppm", ["-png", "-r", "200", pdfPath, prefix], { stdio: "ignore" });
    const images = fs.readdirSync(tmpDir)
      .filter((f) => f.startsWith("page") && f.endsWith(".png"))
      .sort();

    if (images.length === 0) {
      throw new Error("Não foi possível converter o PDF escaneado em imagens para OCR.");
    }

    const pages: string[] = [];
    for (const img of images.slice(0, 15)) { // safety limit
      const text = await ocrImage(path.join(tmpDir, img));
      if (text) pages.push(text);
    }

    const joined = pages.join("\n\n").trim();
    if (!joined) {
      throw new Error("OCR não conseguiu extrair texto do PDF escaneado.");
    }
    return joined;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
