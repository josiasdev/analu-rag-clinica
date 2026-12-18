# RAG com os materiais da clínica (Desafio Analu)

Solução do desafio [RAG com os materiais da clínica](https://github.com/JulioPeixoto/analu-jobs/blob/main/desafios/rag-materiais-clinica.md) para a vaga de **Software Engineer Intern**.

A API responde perguntas de pacientes usando **somente** os materiais (PDF/texto) e as dúvidas frequentes da clínica consultada, com isolamento entre clínicas e recusa para perguntas clínicas.

## Como rodar

Requisitos: Node.js 18+ (testado com Node 26).

```bash
npm install
npm run ingest   # indexa as 2 clínicas fictícias (PDFs + textos + FAQs)
npm run dev      # sobe a API em http://localhost:3000
```

Documentação interativa: `http://localhost:3000/docs` (Swagger UI, em português).

Rodar a avaliação (36 casos):

```bash
npm run eval
```

## API

- `GET /docs` - documentação interativa (Swagger UI, em português)
- `GET /openapi.json` - especificação OpenAPI
- `GET /health` - status
- `GET /clinics` - lista clínicas indexadas
- `GET /clinics/:id` - detalhes da clínica (FAQs, materiais, chunks)
- `POST /clinics` - cria clínica com FAQs
- `POST /clinics/:id/materials/text` - ingere material em texto
- `POST /clinics/:id/materials/pdf` - ingere material em PDF (multipart, campo `file`)
- `POST /clinics/:id/ask` - responde pergunta

Exemplo:

```bash
curl -s http://localhost:3000/clinics/clinica-a/ask \
  -H 'Content-Type: application/json' \
  -d '{"question":"Precisa de jejum para exame de sangue?"}'
```

Resposta:

```json
{
  "answer": "Segundo os materiais da clínica: ...",
  "sources": [
    { "type": "material", "materialId": "...", "materialName": "Preparo de Exames (PDF)", "chunkId": "...", "excerpt": "..." }
  ],
  "reason": "material"
}
```

`reason` pode ser: `faq`, `material`, `not_found`, `clinical_refusal`.

## O que foi feito

- **2 clínicas fictícias** com materiais que conflitam de propósito:
  - `clinica-a` (Clínica Vida Plena, SP): jejum hemograma 8h, aceita Unimed/Bradesco/SulAmérica (não aceita Amil/NotreDame), multa cancelamento <24h R$ 50.
  - `clinica-b` (Clínica Norte Saúde, Recife): jejum hemograma 4h, aceita Unimed Regional/Amil/Hapvida (não aceita Bradesco/SulAmérica), multa cancelamento <12h 30%.
  - 8 FAQs por clínica + 2 PDFs (preparo de exames, convênios com tabela) + 2 textos (política de cancelamento/atraso, informações gerais).
- **Ingestão**: extração de texto de PDF (`pdf-parse`), chunking por parágrafos com limite de tamanho e overlap, geração de embeddings por chunk.
- **PDF escaneado (OCR)**: se o PDF não tiver texto extraível, o sistema tenta OCR com `tesseract.js` (por+eng) após renderizar páginas com `pdftoppm` (poppler). Isso cobre PDF imagem/escaneado.
- **Recuperação**: busca vetorial (cosseno) + sinais léxicos (overlap/cobertura de tokens com stemming simples em PT-BR) para robustez sem depender de API externa.
- **Geração de resposta (opcional, AI SDK)**: quando `OPENAI_API_KEY` está configurada, respostas de material são geradas com AI SDK (`ai` + `@ai-sdk/openai`) de forma *grounded* (restrita aos trechos recuperados, com citação de fonte). Sem chave, o sistema usa resposta extrativa determinística (offline).
- **Regras de negócio**:
  - FAQ tem precedência: quando a pergunta casa com uma FAQ, retorna o **texto literal** da FAQ (sem reescrever).
  - Material: responde com base nos trechos recuperados, citando a fonte (material + trecho).
  - Não sabe: quando não há evidência suficiente no material da clínica, responde que não encontrou e oferece contato com a equipe.
  - Pergunta clínica (sintoma/medicamento/conduta): recusa segura, sem orientar.
  - Isolamento: cada pergunta consulta apenas o índice da clínica informada (`clinicId`); não existe busca cruzada.
- **Avaliação**: `npm run eval` roda 36 perguntas cobrindo FAQ literal, material, precedência FAQ, não encontrado, recusa clínica e isolamento entre clínicas. Resultado atual: **36/36 (100%)**.

## Decisões

- **Grounding antes de fluência**: a prioridade foi não inventar informação. A resposta de material é restrita aos trechos recuperados; a geração por LLM (quando habilitada) usa prompt rígido com contexto recuperado e citação.
- **Embeddings locais por padrão (hashing TF + n-grams de caracteres)**: funcionam offline, sem custo e determinísticos. O código suporta OpenAI Embeddings (`EMBEDDING_PROVIDER=openai` + `OPENAI_API_KEY`) para trocar por embeddings semânticos reais em produção.
- **Guardas de recuperação**: além da similaridade, aplico cobertura de tokens da pergunta no trecho e filtro de termos ausentes para evitar "match" sem evidência (importante para isolamento e "não sei").
- **Armazenamento em JSON por clínica**: simples e suficiente para o desafio. Em produção, usaria Postgres + pgvector (ou similar) com `clinic_id` como chave de isolamento.
- **TypeScript + Hono**: alinhado com a stack da Analu, API pequena e clara.

## O que ficou de fora (e por quê)

- **Postgres + pgvector / Drizzle / Redis / BullMQ**: usei JSON local para manter setup simples; em produção usaria Postgres+pgvector com `clinic_id`, fila para ingestão e observabilidade.
- **Autenticação/autorização por clínica**: isolamento é por `clinicId` na consulta; em produção exigiria auth e enforcement no backend.
- **OCR em produção**: o fallback funciona (pdftoppm + tesseract.js), mas depende de poppler instalado e download dos dados de idioma do Tesseract no primeiro uso; em produção eu trataria isso com fila/worker e storage.
- **Avaliação maior/CI**: suíte cobre os casos críticos pedidos; dá para expandir com mais variações e rodar no CI.

## Estrutura

```text
src/
  server.ts          # API Hono
  rag.ts             # chunking, ingestão, busca e regras de resposta
  embeddings.ts      # embeddings locais (default) / OpenAI (opcional)
  generate.ts        # geração grounded com AI SDK (opcional)
  pdf.ts             # extração de texto de PDF + fallback OCR
  ocr.ts             # OCR para PDF escaneado (pdftoppm + tesseract.js)
  store.ts           # persistência por clínica (JSON)
  types.ts           # tipos
  ingest/seed.ts     # cria as 2 clínicas e indexa PDFs/textos
  eval/cases.ts      # 36 casos de avaliação
  eval/run-eval.ts   # runner da avaliação
data/materials/      # PDFs fictícios gerados
```

## Dados fictícios

Todos os nomes, endereços, telefones e conteúdos são fictícios (nenhum dado real de paciente/clínica).
