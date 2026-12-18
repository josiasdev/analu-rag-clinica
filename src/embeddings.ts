import "dotenv/config";

const DIM = 256;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

function hashToken(token: string): number {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % DIM;
}

export function localEmbed(text: string): number[] {
  const v = new Array<number>(DIM).fill(0);
  const tokens = tokenize(text);
  for (const t of tokens) {
    v[hashToken(t)] += 1;
    // small char-ngram signal for typo/variant robustness
    for (let i = 0; i < t.length - 2; i++) {
      v[hashToken(t.slice(i, i + 3))] += 0.2;
    }
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

async function openAIEmbed(texts: string[]): Promise<number[][]> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY missing");
  const model = process.env.EMBEDDING_MODEL || "text-embedding-3-small";
  const res = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, input: texts }),
  });
  if (!res.ok) throw new Error(`embedding error: ${res.status} ${await res.text()}`);
  const json = await res.json() as { data: { embedding: number[] }[] };
  return json.data.map((d) => d.embedding);
}

export async function embedMany(texts: string[]): Promise<number[][]> {
  if (process.env.EMBEDDING_PROVIDER === "openai" || process.env.OPENAI_API_KEY) {
    // use OpenAI only when explicitly requested or key present? prefer explicit.
    if (process.env.EMBEDDING_PROVIDER === "local") return texts.map(localEmbed);
    if (process.env.OPENAI_API_KEY) return openAIEmbed(texts);
  }
  return texts.map(localEmbed);
}

export async function embedOne(text: string): Promise<number[]> {
  return (await embedMany([text]))[0];
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / ((Math.sqrt(na) * Math.sqrt(nb)) || 1);
}
