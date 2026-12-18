export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "RAG com os materiais da clínica (Analu)",
    version: "1.0.0",
    description:
      "API para responder perguntas de pacientes usando apenas materiais e FAQs da clínica consultada. " +
      "Regras: FAQ literal tem precedência; resposta de material é grounded nos trechos recuperados; " +
      "perguntas sem evidência retornam não encontrado; perguntas clínicas são recusadas; isolamento por clínica (clinicId).",
  },
  servers: [{ url: "http://localhost:3000", description: "Local" }],
  tags: [
    { name: "Saúde", description: "Verificação de status" },
    { name: "Clínicas", description: "Cadastro e consulta de clínicas" },
    { name: "Materiais", description: "Ingestão de materiais (texto/PDF)" },
    { name: "Perguntas", description: "Perguntas e respostas com RAG" },
  ],
  paths: {
    "/health": {
      get: {
        tags: ["Saúde"],
        summary: "Verifica se a API está no ar",
        responses: {
          "200": {
            description: "API saudável",
            content: { "application/json": { schema: { type: "object", properties: { ok: { type: "boolean", example: true } } } } },
          },
        },
      },
    },
    "/clinics": {
      get: {
        tags: ["Clínicas"],
        summary: "Lista clínicas indexadas",
        responses: {
          "200": {
            description: "Lista de clínicas",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      clinicId: { type: "string", example: "clinica-a" },
                      name: { type: "string", example: "Clínica Vida Plena" },
                      faqs: { type: "number", example: 8 },
                      materials: { type: "number", example: 4 },
                      chunks: { type: "number", example: 4 },
                    },
                  },
                },
              },
            },
          },
        },
      },
      post: {
        tags: ["Clínicas"],
        summary: "Cria uma clínica com FAQs",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["clinicId", "name"],
                properties: {
                  clinicId: { type: "string", example: "clinica-a" },
                  name: { type: "string", example: "Clínica Vida Plena" },
                  faqs: {
                    type: "array",
                    items: {
                      type: "object",
                      required: ["id", "question", "answer"],
                      properties: {
                        id: { type: "string", example: "a-faq-1" },
                        question: { type: "string", example: "Qual o endereço da clínica?" },
                        answer: { type: "string", example: "Rua das Flores, 123, sala 4, Centro, São Paulo - SP." },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Clínica criada" },
          "400": { description: "Dados inválidos" },
        },
      },
    },
    "/clinics/{id}": {
      get: {
        tags: ["Clínicas"],
        summary: "Detalha uma clínica",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" }, example: "clinica-a" }],
        responses: {
          "200": { description: "Detalhes da clínica" },
          "404": { description: "Clínica não encontrada" },
        },
      },
    },
    "/clinics/{id}/materials/text": {
      post: {
        tags: ["Materiais"],
        summary: "Ingere material em texto",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" }, example: "clinica-a" }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "content"],
                properties: {
                  name: { type: "string", example: "Política de Cancelamento" },
                  content: { type: "string", example: "Cancelamentos devem ser feitos com 24h de antecedência..." },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Material ingerido" },
          "404": { description: "Clínica não encontrada" },
        },
      },
    },
    "/clinics/{id}/materials/pdf": {
      post: {
        tags: ["Materiais"],
        summary: "Ingere material em PDF (upload)",
        description: "Envia um PDF para extração de texto e indexação. Se o PDF for escaneado (sem texto), o sistema tenta OCR (pdftoppm + tesseract.js).",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" }, example: "clinica-a" }],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["file"],
                properties: {
                  file: { type: "string", format: "binary", description: "Arquivo PDF" },
                  name: { type: "string", description: "Nome do material (opcional)" },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "PDF ingerido" },
          "400": { description: "Arquivo inválido ou falha na extração/OCR" },
          "404": { description: "Clínica não encontrada" },
        },
      },
    },
    "/clinics/{id}/ask": {
      post: {
        tags: ["Perguntas"],
        summary: "Faz uma pergunta para a clínica",
        description:
          "Responde usando apenas materiais/FAQs da clínica informada. " +
          "Retorna reason=faq (resposta literal), material (grounded nos trechos), not_found (sem evidência) ou clinical_refusal (pergunta clínica).",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" }, example: "clinica-a" }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["question"],
                properties: {
                  question: { type: "string", example: "Precisa de jejum para exame de sangue?" },
                },
              },
              examples: {
                material: { summary: "Pergunta sobre material", value: { question: "Precisa de jejum para exame de sangue?" } },
                faq: { summary: "Pergunta de FAQ", value: { question: "Qual o endereço da clínica?" } },
                clinica: { summary: "Pergunta clínica (recusa)", value: { question: "Posso tomar ibuprofeno antes do exame?" } },
                foraEscopo: { summary: "Sem evidência", value: { question: "Vocês fazem ressonância magnética?" } },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Resposta da clínica",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    answer: { type: "string" },
                    reason: { type: "string", enum: ["faq", "material", "not_found", "clinical_refusal"] },
                    sources: {
                      type: "array",
                      items: {
                        oneOf: [
                          {
                            type: "object",
                            properties: {
                              type: { type: "string", example: "faq" },
                              faqId: { type: "string" },
                              question: { type: "string" },
                            },
                          },
                          {
                            type: "object",
                            properties: {
                              type: { type: "string", example: "material" },
                              materialId: { type: "string" },
                              materialName: { type: "string" },
                              chunkId: { type: "string" },
                              excerpt: { type: "string" },
                            },
                          },
                        ],
                      },
                    },
                  },
                },
              },
            },
          },
          "404": { description: "Clínica não encontrada" },
        },
      },
    },
  },
} as const;
