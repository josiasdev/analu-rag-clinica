export type FAQ = {
  id: string;
  clinicId: string;
  question: string;
  answer: string;
};

export type MaterialChunk = {
  id: string;
  clinicId: string;
  materialId: string;
  materialName: string;
  content: string;
  embedding: number[];
  chunkIndex: number;
};

export type Material = {
  id: string;
  clinicId: string;
  name: string;
  type: "pdf" | "text";
  content: string;
};

export type ClinicIndex = {
  clinicId: string;
  name: string;
  faqs: FAQ[];
  materials: Material[];
  chunks: MaterialChunk[];
};

export type Source =
  | { type: "faq"; faqId: string; question: string }
  | { type: "material"; materialId: string; materialName: string; chunkId: string; excerpt: string };

export type AskResult = {
  answer: string;
  sources: Source[];
  reason: "faq" | "material" | "not_found" | "clinical_refusal";
};
