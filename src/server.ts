import "dotenv/config";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { z } from "zod";
import { askClinic, createClinic, ingestMaterial } from "./rag.js";
import { listClinics, loadClinic } from "./store.js";
import { PDFParse } from "pdf-parse";

const app = new Hono();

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
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  const parsed = await parser.getText();
  const content = (parsed.text || "").trim();
  if (!content) return c.json({ error: "Could not extract text from PDF" }, 400);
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
