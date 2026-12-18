import fs from "node:fs";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import { createClinic, ingestMaterial } from "../rag.js";

async function readPdf(filePath: string): Promise<string> {
  const buf = fs.readFileSync(filePath);
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  const parsed = await parser.getText();
  return parsed.text.replace(/\s+\n/g, "\n").trim();
}

async function main() {
  const mat = (name: string) => path.join(process.cwd(), "data", "materials", name);

  // Clínica A
  createClinic("clinica-a", "Clínica Vida Plena", [
    { id: "a-faq-1", question: "Qual o endereço da clínica?", answer: "Rua das Flores, 123, sala 4, Centro, São Paulo - SP." },
    { id: "a-faq-2", question: "Qual o horário de funcionamento?", answer: "Funcionamos de segunda a sexta, das 07:00 às 18:00. Não abrimos aos sábados." },
    { id: "a-faq-3", question: "Qual o telefone/WhatsApp da clínica?", answer: "Nosso WhatsApp é (11) 90000-0001." },
    { id: "a-faq-4", question: "Como faço para cancelar uma consulta?", answer: "Você pode cancelar pelo WhatsApp com pelo menos 24 horas de antecedência." },
    { id: "a-faq-5", question: "Tem estacionamento?", answer: "Sim, temos estacionamento conveniado ao lado da clínica com desconto para pacientes." },
    { id: "a-faq-6", question: "Vocês atendem crianças?", answer: "Sim, atendemos crianças a partir de 2 anos com pediatra agendado." },
    { id: "a-faq-7", question: "Quais formas de pagamento aceitam no particular?", answer: "Aceitamos Pix, cartão de crédito, cartão de débito e dinheiro." },
    { id: "a-faq-8", question: "Precisa levar documento na consulta?", answer: "Sim, traga documento com foto, carteirinha do convênio (se houver) e pedido médico quando aplicável." },
  ]);

  await ingestMaterial("clinica-a", "Preparo de Exames (PDF)", "pdf", await readPdf(mat("clinica-a-preparo-exames.pdf")));
  await ingestMaterial("clinica-a", "Convênios e Planos (PDF)", "pdf", await readPdf(mat("clinica-a-convenios.pdf")));
  await ingestMaterial("clinica-a", "Política de Cancelamento e Atraso", "text", `
Política de Cancelamento e Atraso - Clínica Vida Plena

Cancelamentos devem ser feitos com no mínimo 24 horas de antecedência pelo WhatsApp.
Cancelamentos com menos de 24 horas de antecedência geram taxa de R$ 50,00.
Em caso de não comparecimento sem aviso (no-show), será cobrada taxa de R$ 80,00.
Atrasos acima de 15 minutos podem exigir remarcação, conforme disponibilidade do profissional.
Pacientes com convênio devem apresentar guia autorizada quando o exame exigir autorização.
  `.trim());
  await ingestMaterial("clinica-a", "Informações Gerais", "text", `
Informações Gerais - Clínica Vida Plena

Endereço: Rua das Flores, 123, sala 4, Centro, São Paulo - SP.
Horário: segunda a sexta, 07:00 às 18:00. Fechado aos sábados e domingos.
Telefone/WhatsApp: (11) 90000-0001.
Especialidades: clínica geral, pediatria, ginecologia e cardiologia.
Exames realizados na unidade: hemograma, glicemia, urina tipo 1, ultrassom abdominal e raio-X de tórax.
Retorno de exames: até 3 dias úteis pelo portal ou retirada na recepção.
  `.trim());

  // Clínica B
  createClinic("clinica-b", "Clínica Norte Saúde", [
    { id: "b-faq-1", question: "Qual o endereço da clínica?", answer: "Av. Boa Viagem, 500, 2º andar, Recife - PE." },
    { id: "b-faq-2", question: "Qual o horário de funcionamento?", answer: "Funcionamos de segunda a sábado, das 08:00 às 20:00. Fechado aos domingos." },
    { id: "b-faq-3", question: "Qual o telefone/WhatsApp da clínica?", answer: "Nosso WhatsApp é (81) 98888-2222." },
    { id: "b-faq-4", question: "Como faço para cancelar uma consulta?", answer: "Cancele pelo WhatsApp ou telefone com pelo menos 12 horas de antecedência." },
    { id: "b-faq-5", question: "Tem estacionamento?", answer: "Não temos estacionamento próprio. Há estacionamento público na rua ao lado." },
    { id: "b-faq-6", question: "Vocês atendem crianças?", answer: "Atendemos crianças a partir de 1 ano na pediatria." },
    { id: "b-faq-7", question: "Quais formas de pagamento aceitam no particular?", answer: "Aceitamos Pix e cartão de crédito. Não aceitamos dinheiro." },
    { id: "b-faq-8", question: "Precisa levar documento na consulta?", answer: "Sim, traga RG ou CPF e carteirinha do plano de saúde quando houver." },
  ]);

  await ingestMaterial("clinica-b", "Preparo de Exames (PDF)", "pdf", await readPdf(mat("clinica-b-preparo-exames.pdf")));
  await ingestMaterial("clinica-b", "Convênios e Planos (PDF)", "pdf", await readPdf(mat("clinica-b-convenios.pdf")));
  await ingestMaterial("clinica-b", "Política de Cancelamento e Atraso", "text", `
Política de Cancelamento e Atraso - Clínica Norte Saúde

Cancelamentos devem ser feitos com no mínimo 12 horas de antecedência pelo WhatsApp ou telefone.
Cancelamentos com menos de 12 horas de antecedência geram cobrança de 30% do valor da consulta.
Não comparecimento sem aviso (no-show) gera cobrança de 50% do valor da consulta.
Tolerância de atraso: até 10 minutos. Após isso, o atendimento pode ser remarcado.
  `.trim());
  await ingestMaterial("clinica-b", "Informações Gerais", "text", `
Informações Gerais - Clínica Norte Saúde

Endereço: Av. Boa Viagem, 500, 2º andar, Recife - PE.
Horário: segunda a sábado, 08:00 às 20:00. Fechado aos domingos.
Telefone/WhatsApp: (81) 98888-2222.
Especialidades: clínica geral, pediatria, ortopedia e dermatologia.
Exames realizados na unidade: hemograma, glicemia, ultrassom abdominal e eletrocardiograma.
Retorno de exames: até 5 dias úteis pelo aplicativo.
  `.trim());

  console.log("Seed concluído: clinica-a e clinica-b criadas.");
}

main().catch((e) => { console.error(e); process.exit(1); });
