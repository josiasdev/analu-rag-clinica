import { PDFParse } from "pdf-parse";
import { extractTextFromScannedPdf } from "./ocr.js";

export async function extractPdfText(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  const parsed = await parser.getText();
  let content = (parsed.text || "").trim();

  // Fallback para PDF escaneado/imagem: OCR (pdftoppm + tesseract.js)
  if (content.length < 30) {
    content = (await extractTextFromScannedPdf(buffer)).trim();
  }

  if (!content) {
    throw new Error("Não foi possível extrair texto do PDF.");
  }
  return content;
}
