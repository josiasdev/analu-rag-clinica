## Solução do desafio RAG com os materiais da clínica (Software Engineer Intern)

Olá! Sou Francisco Josias (Quixadá/CE), estudante de Engenharia de Software na UFC (Campus Quixadá). Estou me candidatando à vaga de Software Engineer Intern e escolhi o desafio de RAG com os materiais da clínica por ter afinidade com LLMs e RAG (já construí um projeto de agente educacional com RAG usando Python, FastAPI, LangChain, ChromaDB e Ollama no meu TCC).

Repositório da solução: https://github.com/josiasdev/analu-rag-clinica
Portfólio: https://josias-batista-portfolio.vercel.app
GitHub: https://github.com/josiasdev
LinkedIn: https://www.linkedin.com/in/josiasdev

### Como rodar

```bash
npm install
npm run ingest   # indexa as 2 clínicas fictícias (PDFs, textos e FAQs)
npm run dev      # API em http://localhost:3000
npm run eval     # avaliação automatizada (36 casos)
```

Documentação da API (Swagger UI, em português): http://localhost:3000/docs
Especificação OpenAPI: http://localhost:3000/openapi.json

### O que foi feito

API em TypeScript com Hono (@hono/node-server) com endpoints para criar clínica, ingerir material (texto/PDF), listar clínicas e fazer pergunta (POST /clinics/:id/ask). Também inclui documentação interativa em Swagger UI (/docs) e especificação OpenAPI (/openapi.json), em português do Brasil.

Duas clínicas fictícias com conteúdos propositalmente conflitantes para testar isolamento:

Clínica Vida Plena (SP): hemograma com jejum de 8h; aceita Unimed, Bradesco Saúde e SulAmérica (não aceita Amil e NotreDame); cancelamento com menos de 24h gera multa de R$ 50,00; endereço, WhatsApp e horário próprios.

Clínica Norte Saúde (Recife): hemograma com jejum de 4h; aceita Unimed Regional, Amil e Hapvida (não aceita Bradesco Saúde e SulAmérica); cancelamento com menos de 12h cobra 30%; endereço, WhatsApp e horário próprios.

Cada clínica tem 8 FAQs, 2 PDFs (preparo de exames e convênios com tabela) e 2 materiais em texto (política de cancelamento/atraso e informações gerais). Dados 100% fictícios, sem dados reais de pacientes ou clínicas.

Avaliação automatizada (npm run eval) com 36 perguntas cobrindo: FAQ literal, resposta por material, precedência de FAQ, não encontrado, recusa clínica e isolamento entre clínicas. Resultado atual: 36/36 (100%).

### Como funciona (detalhes técnicos)

**1) Ingestão e chunking**
PDF: extração de texto com pdf-parse.
Chunking: quebra por parágrafos, com limite de aproximadamente 500 caracteres e sobreposição de aproximadamente 100 caracteres quando o parágrafo é grande (corte tentando respeitar fronteira de sentença). Cada chunk guarda clinicId, materialId, nome do material e texto.

**2) PDF escaneado (OCR)**
Se o PDF não tiver texto extraível (ou tiver texto muito curto), o sistema aplica fallback de OCR: renderiza páginas com pdftoppm (poppler) e extrai texto com tesseract.js (idiomas por+eng). Isso cobre PDFs escaneados/imagem, com tratamento de erro claro quando a dependência não está disponível.

**3) Embeddings e indexação**
Por padrão uso embeddings locais determinísticos (vetor hash TF com n-grams de caracteres, normalizado), para rodar offline, sem custo e com reprodutibilidade.
O código suporta troca para OpenAI Embeddings (EMBEDDING_PROVIDER=openai + OPENAI_API_KEY + EMBEDDING_MODEL), mantendo a mesma interface.
O índice por clínica é persistido em JSON local (data/clinics/<clinicId>.json), opção simples para o desafio.

**4) Recuperação (retrieval)**
A busca é feita apenas dentro da clínica consultada (clinicId), sem consulta cruzada.
Score híbrido por chunk: similaridade cosseno do embedding + cobertura léxica dos tokens da pergunta no trecho (com normalização, remoção de acentos, stopwords simples e stemming leve em português, por exemplo multa/taxa e resultado/retorno).
Guardas contra ruído: se a cobertura da pergunta no trecho for baixa e a similaridade semântica também for baixa, o score é limitado; se a maioria dos tokens relevantes da pergunta não aparece no trecho, o candidato é descartado. Isso reduz falso positivo, o que é importante para os casos de "não sei" e para o isolamento entre clínicas.

**5) Geração de resposta (AI SDK, opcional)**
Quando OPENAI_API_KEY está configurada, a resposta de material é gerada com AI SDK (`ai` + `@ai-sdk/openai`) de forma grounded: o prompt recebe apenas os trechos recuperados e instrui o modelo a não inventar, não usar conhecimento externo, citar a fonte e recusar orientação clínica.
Sem chave configurada, o sistema usa resposta extrativa determinística (offline), mantendo o comportamento seguro por padrão.
As regras de FAQ literal, não encontrado e recusa clínica continuam determinísticas.

**6) Regras de resposta**
FAQ tem precedência: comparo a pergunta com as FAQs da clínica (semântico + cobertura de tokens). Se passar do limiar, retorno a resposta literal da FAQ e a fonte (type: faq).
Material: se não casar com FAQ, recupero os principais chunks do material da clínica. Se houver evidência suficiente, retorno resposta baseada nos trechos recuperados (sem inventar) e as fontes (material, nome, chunkId, excerpt).
Não encontrado: sem evidência suficiente, retorno "Não encontrei essa informação nos materiais da clínica..." e ofereço contato com a equipe.
Pergunta clínica: perguntas sobre sintoma, medicamento ou conduta são recusadas com resposta segura (sem orientação clínica), mesmo que exista texto relacionado.
Isolamento: uma clínica nunca consulta índice de outra; os casos de avaliação validam que perguntas com entidades da clínica B não retornam dados na clínica A (e vice-versa).

**7) Avaliação**
src/eval/cases.ts: 36 casos (FAQ literal, material, precedência de FAQ, não encontrado, recusa clínica, isolamento entre clínicas).
src/eval/run-eval.ts: executor que valida o motivo (reason), o conteúdo da resposta e o tipo de fonte.

### O que ficou de fora e por quê

Postgres com pgvector, Drizzle, Redis e BullMQ: usei JSON local para manter setup simples; em produção eu usaria Postgres + pgvector com clinic_id, fila para ingestão e observabilidade.
Autenticação multi-clínica: o isolamento é por clinicId na API; em produção exigiria autenticação e autorização.
OCR em ambiente de produção: o fallback está implementado (pdftoppm + tesseract.js), mas em produção eu trataria OCR em worker/fila e com cache de artefatos, pois depende de binário do sistema e download de dados de idioma no primeiro uso.
Suíte maior e CI: cobri os casos críticos pedidos; daria para expandir variações e rodar no CI.

### Observações

Dados fictícios (nenhum dado real de paciente ou clínica).
Usei IA no fluxo de desenvolvimento, mas revisei e consigo explicar as decisões de implementação (chunking, retrieval, guardas, OCR e regras de negócio).
