import "dotenv/config";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { z } from "zod";
import { askClinic, createClinic, ingestMaterial } from "./rag.js";
import { extractPdfText } from "./pdf.js";
import { listClinics, loadClinic } from "./store.js";
import { openApiSpec } from "./openapi.js";

const app = new Hono();

app.get("/", (c) => c.html(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>RAG Clínica API</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 760px; margin: 48px auto; padding: 0 20px; line-height: 1.6; color: #1f2937; }
    h1 { margin-bottom: 8px; }
    .card { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px 20px; margin: 16px 0; }
    a { color: #2563eb; }
    code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; }
    ul { padding-left: 20px; }
  </style>
</head>
<body>
  <h1>RAG com os materiais da clínica</h1>
  <p>API do desafio Analu para responder perguntas de pacientes com base em materiais e FAQs da clínica consultada.</p>
  <div class="card">
    <strong>Documentação</strong>
    <ul>
      <li><a href="/docs">Swagger UI (documentação interativa)</a></li>
      <li><a href="/openapi.json">OpenAPI JSON</a></li>
      <li><a href="/health">Health check</a></li>
    </ul>
  </div>
  <div class="card">
    <strong>Endpoints principais</strong>
    <ul>
      <li><code>GET /clinics</code> - lista clínicas</li>
      <li><code>POST /clinics/:id/ask</code> - faz uma pergunta</li>
      <li><code>POST /clinics/:id/materials/text</code> - ingere material em texto</li>
      <li><code>POST /clinics/:id/materials/pdf</code> - ingere material em PDF</li>
    </ul>
  </div>
</body>
</html>`));

app.get("/openapi.json", (c) => c.json(openApiSpec));

app.get("/docs", (c) => c.html(`<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Documentação da API - RAG Clínica</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>body { margin: 0; background: #fafafa; }</style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = () => {
        window.ui = SwaggerUIBundle({
          url: '/openapi.json',
          dom_id: '#swagger-ui',
          deepLinking: true,
          presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset],
          layout: 'BaseLayout',
          defaultModelsExpandDepth: 1,
          displayRequestDuration: true,
          tryItOutEnabled: true,
        });
      };
    </script>
  </body>
</html>`));

app.get("/health", (c) => c.json({ ok: true }));

app.get("/clinics", (c) => c.json(listClinics().map(({ clinicId, name, faqs, materials, chunks }) => ({
  clinicId, name, faqs: faqs.length, materials: materials.length, chunks: chunks.length,
}))));

app.get("/clinics/:id", (c) => {
  const clinic = loadClinic(c.req.param("id"));
  if (!clinic) return c.json({ error: "Clinic not found" }, 404);
  return c.json({ clinicId: clinic.clinicId, name: clinic.name, faqs: clinic.faqs, materials: clinic.materials.map(({id,name,type})=>({id,name,type})), chunks: clinic.chunks.length });
});

const createClinicSchema = z.object({
  clinicId: z.string().min(1),
  name: z.string().min(1),
  faqs: z.array(z.object({ id: z.string().min(1), question: z.string().min(1), answer: z.string().min(1) })).default([]),
});

app.post("/clinics", async (c) => {
  const body = createClinicSchema.parse(await c.req.json());
  const clinic = createClinic(body.clinicId, body.name, body.faqs);
  return c.json({ ok: true, clinicId: clinic.clinicId, faqs: clinic.faqs.length }, 201);
});

app.post("/clinics/:id/materials/text", async (c) => {
  const body = z.object({ name: z.string().min(1), content: z.string().min(1) }).parse(await c.req.json());
  const clinic = await ingestMaterial(c.req.param("id"), body.name, "text", body.content);
  return c.json({ ok: true, clinicId: clinic.clinicId, materials: clinic.materials.length, chunks: clinic.chunks.length }, 201);
});

app.post("/clinics/:id/materials/pdf", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  const name = String(form.get("name") || (file instanceof File ? file.name : "upload.pdf"));
  if (!(file instanceof File)) return c.json({ error: "file is required" }, 400);
  const buffer = Buffer.from(await file.arrayBuffer());
  let content: string;
  try {
    content = await extractPdfText(buffer);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha ao extrair texto do PDF";
    return c.json({ error: msg }, 400);
  }
  const clinic = await ingestMaterial(c.req.param("id"), name, "pdf", content);
  return c.json({ ok: true, clinicId: clinic.clinicId, materials: clinic.materials.length, chunks: clinic.chunks.length, extractedChars: content.length }, 201);
});

app.post("/clinics/:id/ask", async (c) => {
  const body = z.object({ question: z.string().min(1) }).parse(await c.req.json());
  const result = await askClinic(c.req.param("id"), body.question);
  return c.json(result);
});

const port = Number(process.env.PORT || 3000);
serve({ fetch: app.fetch, port }, () => {
  console.log(`RAG server running on http://localhost:${port}`);
});

export default app;
