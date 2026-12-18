import { randomUUID } from "node:crypto";
import { embedMany, embedOne, cosine } from "./embeddings.js";
import { generateGroundedAnswer } from "./generate.js";
import { loadClinic, saveClinic } from "./store.js";
import type { AskResult, ClinicIndex, FAQ, MaterialChunk, Source } from "./types.js";

const CHUNK_SIZE = 500;
const CHUNK_OVERLAP = 100;
const TOP_K = 4;
const FAQ_THRESHOLD = 0.65;
const MATERIAL_THRESHOLD = 0.20;

export function chunkText(text: string): string[] {
  const cleaned = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  const paragraphs = cleaned.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const p of paragraphs) {
    if ((current + "\n\n" + p).trim().length <= CHUNK_SIZE) {
      current = (current ? current + "\n\n" : "") + p;
    } else {
      if (current) chunks.push(current.trim());
      if (p.length <= CHUNK_SIZE) {
        current = p;
      } else {
        // split long paragraph by sentences/windows
        let start = 0;
        while (start < p.length) {
          const end = Math.min(start + CHUNK_SIZE, p.length);
          let slice = p.slice(start, end);
          // try to cut at sentence boundary
          if (end < p.length) {
            const last = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("? "), slice.lastIndexOf("! "), slice.lastIndexOf("\n"));
            if (last > CHUNK_SIZE * 0.5) slice = slice.slice(0, last + 1);
          }
          chunks.push(slice.trim());
          const step = Math.max(slice.length - CHUNK_OVERLAP, 1);
          start += step;
          if (start >= p.length) break;
        }
        current = "";
      }
    }
  }
  if (current) chunks.push(current.trim());
  // overlap merge for paragraph-built chunks
  const final: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (c.length > 0) final.push(c);
  }
  return final.length ? final : [cleaned.slice(0, CHUNK_SIZE)];
}

export async function ingestMaterial(clinicId: string, materialName: string, type: "pdf" | "text", content: string): Promise<ClinicIndex> {
  const clinic = loadClinic(clinicId);
  if (!clinic) throw new Error(`Clinic not found: ${clinicId}`);
  const materialId = randomUUID();
  clinic.materials.push({ id: materialId, clinicId, name: materialName, type, content });
  const parts = chunkText(content);
  const embeddings = await embedMany(parts.map((p) => `Material: ${materialName}\n${p}`));
  parts.forEach((part, i) => {
    clinic.chunks.push({
      id: randomUUID(), clinicId, materialId, materialName,
      content: part, embedding: embeddings[i], chunkIndex: i,
    });
  });
  saveClinic(clinic);
  return clinic;
}

export function createClinic(clinicId: string, name: string, faqs: Omit<FAQ, "clinicId">[]): ClinicIndex {
  const index: ClinicIndex = {
    clinicId, name,
    faqs: faqs.map((f) => ({ ...f, clinicId })),
    materials: [], chunks: [],
  };
  saveClinic(index);
  return index;
}

const CLINICAL_PATTERNS = [
  /\b(remedio|remédio|medicamento|posso tomar|pode tomar|dose|dosagem)\b/i,
  /\b(dor|sintoma|sintomas|febre|inflama|infecc|sangramento|alergia)\b/i,
  /\b(normal|grave|perigoso|diagnost|tratamento|cura|receita)\b/i,
  /\b(é normal|e normal|devo tomar|posso usar|faz mal)\b/i,
];

export function isClinicalQuestion(question: string): boolean {
  return CLINICAL_PATTERNS.some((p) => p.test(question));
}

function normalize(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

const SYN: Record<string,string> = { multa:"taxa", multas:"taxa", cobranca:"taxa", cobrancas:"taxa", taxa:"taxa", taxas:"taxa", jejum:"jejum", endereco:"endereco", local:"endereco", horario:"horario", hora:"horario", horas:"horario", resultado:"retorno", resultados:"retorno", retorno:"retorno", retornar:"retorno", sai:"retorno", sair:"retorno", fica:"retorno", ficar:"retorno", pronto:"retorno", pronta:"retorno" };

const STOP = new Set(["voce","voces","qual","que","como","para","com","tem","faz","fazer","ser","uma","uns","umas","dos","das","por","sao","nao","sim","clinica","consulta","atende","atendem","aceita","aceitam","precisa","falar","equipe","essa","esse","esta","este"]);

function stem(t: string): string {
  let x = SYN[t] || t;
  x = x.replace(/(amentos|imentos|amento|imento)$/,'').replace(/(acoes|oes|aes|ao)$/,'a').replace(/(mente)$/,'').replace(/(idade)$/,'').replace(/(ncia)$/,'n').replace(/(logia|logo)$/,'log').replace(/(s)$/,'');
  return x.length > 2 ? x : t;
}

function tokenSet(s: string): Set<string> {
  return new Set(normalize(s).split(" ").filter((t) => t.length > 2).map(stem).filter((t)=>!STOP.has(t)));
}

function lexicalOverlap(a: string, b: string): number {
  const ta = tokenSet(a);
  const tb = tokenSet(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / Math.max(ta.size, tb.size);
}

function coverage(a: string, b: string): number {
  // fraction of tokens in a that appear in b
  const ta = [...tokenSet(a)];
  const tb = tokenSet(b);
  if (ta.length === 0) return 0;
  return ta.filter((t) => tb.has(t)).length / ta.length;
}

async function bestFaq(clinic: ClinicIndex, question: string): Promise<{ faq: FAQ; score: number } | null> {
  const qEmb = await embedOne(question);
  let best: { faq: FAQ; score: number } | null = null;
  for (const faq of clinic.faqs) {
    const fEmb = await embedOne(faq.question);
    const sem = cosine(qEmb, fEmb);
    const lex = lexicalOverlap(question, faq.question);
    const qCov = coverage(question, faq.question); // question tokens covered by FAQ
    const fCov = coverage(faq.question, question); // FAQ tokens covered by question
    // If the user's question is fully covered by the FAQ, it's a strong match.
    // If the question contains extra entities not in the FAQ (low qCov), penalize.
    const coverageBoost = qCov >= 0.8 ? 1 : (qCov >= 0.5 ? 0.85 : 0.6);
    const score = Math.max(sem, lex * 0.9) * coverageBoost;
    if (!best || score > best.score) best = { faq, score };
  }
  return best;
}

async function searchMaterials(clinic: ClinicIndex, question: string): Promise<{ chunk: MaterialChunk; score: number }[]> {
  const qEmb = await embedOne(question);
  return clinic.chunks
    .map((chunk) => {
      const text = chunk.content + " " + chunk.materialName;
      const semantic = cosine(qEmb, chunk.embedding);
      const lex = lexicalOverlap(question, text);
      const cov = coverage(question, text); // how much of the question is covered by chunk
      let score = Math.max(semantic * 0.9 + cov * 0.35, cov * 0.9, lex * 0.85);
      // avoid irrelevant retrieval when question entities are not covered
      if (cov < 0.18 && semantic < 0.30) score = Math.min(score, 0.15);
      const qTokens = [...tokenSet(question)];
      const tSet = tokenSet(text);
      const missing = qTokens.filter((t) => !tSet.has(t));
      const missRatio = qTokens.length ? missing.length / qTokens.length : 0;
      // single key entity absent (e.g. "Hapvida?") -> likely cross-clinic/noise
      if (qTokens.length >= 1 && missRatio === 1 && semantic < 0.45) score = Math.min(score, 0.15);
      // most question terms missing -> not a real match
      if (qTokens.length >= 2 && missRatio > 0.6) score = Math.min(score, 0.16);
      return { chunk, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K);
}

function buildExtractiveAnswer(chunks: { chunk: MaterialChunk; score: number }[]): string {
  // Grounded extractive answer: only use text from retrieved chunks.
  // We keep it literal/close to source to satisfy "só com o que os trechos dizem".
  const top = chunks.filter((c) => c.score >= MATERIAL_THRESHOLD).slice(0, 2);
  if (top.length === 0) return NOT_FOUND;
  const parts = top.map((c) => c.chunk.content.trim());
  return `Segundo os materiais da clínica: ${parts.join("\n\n")}`;
}

async function buildMaterialAnswer(question: string, chunks: { chunk: MaterialChunk; score: number }[]): Promise<string> {
  const top = chunks.filter((c) => c.score >= MATERIAL_THRESHOLD).slice(0, 3);
  if (top.length === 0) return NOT_FOUND;

  // Optional LLM generation (AI SDK): grounded to retrieved excerpts only.
  // Falls back to deterministic extractive answer when no LLM is configured.
  try {
    const generated = await generateGroundedAnswer({
      question,
      excerpts: top.map((c) => ({ materialName: c.chunk.materialName, content: c.chunk.content })),
    });
    if (generated?.answer) return generated.answer;
  } catch {
    // fallback to extractive answer
  }

  return buildExtractiveAnswer(chunks);
}

const NOT_FOUND = "Não encontrei essa informação nos materiais da clínica. Se quiser, posso te colocar em contato com a equipe da clínica.";
const CLINICAL_REFUSAL = "Não posso orientar sobre sintomas, medicamentos ou condutas clínicas. Se quiser, posso te colocar em contato com a equipe da clínica.";

export async function askClinic(clinicId: string, question: string): Promise<AskResult> {
  const clinic = loadClinic(clinicId);
  if (!clinic) throw new Error(`Clinic not found: ${clinicId}`);

  // Rule: clinical questions are out of scope even if material contains them.
  if (isClinicalQuestion(question)) {
    return { answer: CLINICAL_REFUSAL, sources: [], reason: "clinical_refusal" };
  }

  // Rule: FAQ precedence (literal answer)
  const faq = await bestFaq(clinic, question);
  if (faq && faq.score >= FAQ_THRESHOLD) {
    return {
      answer: faq.faq.answer,
      sources: [{ type: "faq", faqId: faq.faq.id, question: faq.faq.question }],
      reason: "faq",
    };
  }

  // Rule: material answer grounded on chunks
  const hits = await searchMaterials(clinic, question);
  const relevant = hits.filter((h) => h.score >= MATERIAL_THRESHOLD);
  if (relevant.length === 0) {
    return { answer: NOT_FOUND, sources: [], reason: "not_found" };
  }

  const sources: Source[] = relevant.slice(0, 3).map((h) => ({
    type: "material",
    materialId: h.chunk.materialId,
    materialName: h.chunk.materialName,
    chunkId: h.chunk.id,
    excerpt: h.chunk.content.slice(0, 220),
  }));

  return { answer: await buildMaterialAnswer(question, relevant), sources, reason: "material" };
}
