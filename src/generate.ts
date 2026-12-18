import "dotenv/config";
import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";

type GenerateInput = {
  question: string;
  excerpts: { materialName: string; content: string }[];
};

function getModel() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const baseURL = process.env.OPENAI_BASE_URL;
  const modelName = process.env.LLM_MODEL || "gpt-4o-mini";
  const provider = createOpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) });
  return { model: provider(modelName), modelName };
}

export async function generateGroundedAnswer(input: GenerateInput): Promise<{ answer: string; model: string } | null> {
  const cfg = getModel();
  if (!cfg) return null;

  const context = input.excerpts
    .map((e, i) => `[Fonte ${i + 1} - ${e.materialName}]\n${e.content}`)
    .join("\n\n");

  const { text } = await generateText({
    model: cfg.model,
    temperature: 0,
    maxOutputTokens: 350,
    system: [
      "Você é um assistente de atendimento de clínica.",
      "Responda APENAS com base nos trechos fornecidos.",
      "Não invente informações, não use conhecimento externo e não complete lacunas.",
      "Se os trechos não tiverem a resposta, diga que não encontrou essa informação nos materiais da clínica e ofereça contato com a equipe.",
      "Não dê orientação clínica, diagnóstico, prescrição ou recomendação de medicamento.",
      "Seja claro, objetivo e educado em português do Brasil.",
      "Quando usar informação de um trecho, cite a fonte pelo nome do material entre parênteses.",
    ].join(" "),
    prompt: `Pergunta do paciente: ${input.question}\n\nTrechos recuperados:\n${context}\n\nResposta:`,
  });

  return { answer: text.trim(), model: cfg.modelName };
}
