/* =====================================================
   PROCESSADOR DE PDFs DE BOLETOS
   
   Extrai dados de boletos de PDFs usando IA
===================================================== */

const fs = require("fs");
const db = require("./db");
const { pdfjsLib } = require("./pdfSetup");
const OpenAI = require("openai");
const { categorizarBoleto } = require("./ai");
const { notificarNovoBoleto } = require("./notificacoes");

/* =====================================================
   CONFIGURAÇÃO OPENAI
===================================================== */
const openai = new OpenAI({ 
  apiKey: process.env.OPENAI_KEY 
});

const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

/* =====================================================
   UTILITÁRIOS
===================================================== */
function normalizarDataMysql(data) {
  if (!data || !data.includes("/")) return null;
  
  const parts = data.split("/");
  if (parts.length !== 3) return null;
  
  const [d, m, y] = parts;
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/* =====================================================
   EXTRAIR TEXTO DO PDF
===================================================== */
async function extrairTextoPdf(buffer, senha = null) {
  const options = { data: buffer };
  if (senha) options.password = senha;

  const doc = await pdfjsLib.getDocument(options).promise;
  let texto = "";

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    texto += content.items.map(item => item.str).join(" ") + "\n";
  }

  return texto;
}

/* =====================================================
   VERIFICAR SE PARECE BOLETO
===================================================== */
function pareceBoleto(texto) {
  if (!texto) return false;

  const limpo = texto.replace(/\s+/g, "");

  // Código de barras (44 dígitos) ou linha digitável (47-48 dígitos)
  if (/\d{44}/.test(limpo)) return true;
  if (/\d{47,48}/.test(limpo)) return true;

  // Palavras-chave
  const palavras = [
    "linha digitável",
    "código de barras",
    "boleto bancário",
    "pagável",
    "vencimento",
    "nosso número",
    "cedente",
    "sacado",
    "beneficiário",
    "pagador"
  ];

  const lower = texto.toLowerCase();
  return palavras.some(p => lower.includes(p));
}

/* =====================================================
   INTERPRETAR BOLETO COM IA
===================================================== */
async function interpretarBoletoIA(texto) {
  const systemPrompt = `
Você é um extrator de dados de boletos bancários brasileiros.

Se o texto NÃO for um boleto bancário válido, responda:
{"isBoleto": false}

Se FOR um boleto válido, extraia e responda APENAS JSON:
{
  "isBoleto": true,
  "beneficiario": "Nome da empresa/pessoa que receberá",
  "pagador": "Nome de quem deve pagar",
  "codigoBarras": "Código de barras ou linha digitável (apenas números)",
  "valor": "Valor numérico (ex: 150.00)",
  "vencimento": "DD/MM/YYYY",
  "categoria": "luz|agua|aluguel|telefone|banco|compras|outros"
}

Regras para categoria:
- luz: contas de energia elétrica (CPFL, CEMIG, ENEL, COPEL, etc)
- agua: contas de água/saneamento (SABESP, COPASA, etc)
- aluguel: aluguel, condomínio, imobiliárias
- telefone: telefone, internet, TV (VIVO, CLARO, TIM, NET, SKY)
- banco: bancos, financeiras, empréstimos
- compras: lojas, cartões, e-commerce
- outros: quando não se encaixar nas anteriores

Regras gerais:
- Código de barras deve ter 44-48 dígitos
- Se não encontrar algum campo, use null
- Não invente dados
`.trim();

  try {
    const response = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      temperature: 0,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: texto.slice(0, 12000) }
      ]
    });

    const content = response.choices[0].message.content
      .replace(/```json|```/g, "")
      .trim();

    return JSON.parse(content);

  } catch (err) {
    console.error("❌ Erro na IA:", err.message);
    return { isBoleto: false };
  }
}

/* =====================================================
   PROCESSAR PDF COM SENHA
===================================================== */
async function processarPdfComSenha(pdfId, senha, userId) {
  const [[pdf]] = await db.query(
    "SELECT * FROM pdf WHERE id = ? AND userId = ? AND ignored = 0",
    [pdfId, userId]
  );

  if (!pdf) {
    console.warn(`⚠️ PDF ${pdfId} não encontrado ou ignorado`);
    return;
  }

  if (!fs.existsSync(pdf.path)) {
    console.error(`❌ Arquivo não existe: ${pdf.path}`);
    await db.query("UPDATE pdf SET ignored = 1 WHERE id = ?", [pdfId]);
    return;
  }

  const buffer = new Uint8Array(fs.readFileSync(pdf.path));
  const texto = await extrairTextoPdf(buffer, senha);

  // Não é boleto
  if (!pareceBoleto(texto)) {
    console.log(`📄 PDF ${pdfId} não parece ser boleto - ignorando`);
    await db.query(
      "UPDATE pdf SET ignored = 1, processed = 1 WHERE id = ?",
      [pdfId]
    );
    return;
  }

  const json = await interpretarBoletoIA(texto);

  if (json.isBoleto === false || !json.codigoBarras) {
    console.log(`📄 PDF ${pdfId} - IA não identificou como boleto`);
    await db.query(
      "UPDATE pdf SET ignored = 1, processed = 1 WHERE id = ?",
      [pdfId]
    );
    return;
  }

  // Verifica duplicação
  const [dup] = await db.query(
    "SELECT id FROM boletos WHERE userId = ? AND codigoBarras = ? LIMIT 1",
    [userId, json.codigoBarras]
  );

  if (dup.length) {
    console.log(`🔄 Boleto já existe - código: ${json.codigoBarras}`);
    await db.query("UPDATE pdf SET processed = 1 WHERE id = ?", [pdfId]);
    return;
  }

  // Determina categoria (IA ou fallback por palavras-chave)
  const categoria = json.categoria || categorizarBoleto(json.beneficiario);

  // Insere boleto
  await db.query(
    `
    INSERT INTO boletos
    (userId, beneficiario, pagador, codigoBarras, valor, vencimento, status, categoria, pdfId)
    VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?, ?)
    `,
    [
      userId,
      json.beneficiario || "-",
      json.pagador || "-",
      json.codigoBarras,
      json.valor || "0",
      normalizarDataMysql(json.vencimento),
      categoria,
      pdfId
    ]
  );

  await db.query(
    "UPDATE pdf SET processed = 1, senha = ? WHERE id = ?",
    [senha, pdfId]
  );

  console.log(`✅ Boleto criado do PDF ${pdfId} - ${json.beneficiario} [${categoria}]`);

  // Notifica usuário sobre novo boleto
  try {
    await notificarNovoBoleto(userId, {
      beneficiario: json.beneficiario,
      valor: json.valor,
      vencimento: json.vencimento,
      categoria
    });
  } catch (notifErr) {
    console.error("⚠️ Erro ao notificar:", notifErr.message);
  }
}

/* =====================================================
   PROCESSAR PDF SEM SENHA
===================================================== */
async function processarPdfSemSenha(pdfId, userId) {
  const [[pdf]] = await db.query(
    "SELECT * FROM pdf WHERE id = ? AND userId = ? AND ignored = 0",
    [pdfId, userId]
  );

  if (!pdf) {
    console.warn(`⚠️ PDF ${pdfId} não encontrado ou ignorado`);
    return;
  }

  if (!fs.existsSync(pdf.path)) {
    console.error(`❌ Arquivo não existe: ${pdf.path}`);
    await db.query("UPDATE pdf SET ignored = 1 WHERE id = ?", [pdfId]);
    return;
  }

  const buffer = new Uint8Array(fs.readFileSync(pdf.path));
  const texto = await extrairTextoPdf(buffer);

  // Não é boleto
  if (!pareceBoleto(texto)) {
    console.log(`📄 PDF ${pdfId} não parece ser boleto - ignorando`);
    await db.query(
      "UPDATE pdf SET ignored = 1, processed = 1 WHERE id = ?",
      [pdfId]
    );
    return;
  }

  const json = await interpretarBoletoIA(texto);

  if (json.isBoleto === false || !json.codigoBarras) {
    console.log(`📄 PDF ${pdfId} - IA não identificou como boleto`);
    await db.query(
      "UPDATE pdf SET ignored = 1, processed = 1 WHERE id = ?",
      [pdfId]
    );
    return;
  }

  // Verifica duplicação
  const [dup] = await db.query(
    "SELECT id FROM boletos WHERE userId = ? AND codigoBarras = ? LIMIT 1",
    [userId, json.codigoBarras]
  );

  if (dup.length) {
    console.log(`🔄 Boleto já existe - código: ${json.codigoBarras}`);
    await db.query("UPDATE pdf SET processed = 1 WHERE id = ?", [pdfId]);
    return;
  }

  // Determina categoria (IA ou fallback por palavras-chave)
  const categoria = json.categoria || categorizarBoleto(json.beneficiario);

  // Insere boleto
  await db.query(
    `
    INSERT INTO boletos
    (userId, beneficiario, pagador, codigoBarras, valor, vencimento, status, categoria, pdfId)
    VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?, ?)
    `,
    [
      userId,
      json.beneficiario || "-",
      json.pagador || "-",
      json.codigoBarras,
      json.valor || "0",
      normalizarDataMysql(json.vencimento),
      categoria,
      pdfId
    ]
  );

  await db.query("UPDATE pdf SET processed = 1 WHERE id = ?", [pdfId]);
  console.log(`✅ Boleto criado do PDF ${pdfId} - ${json.beneficiario} [${categoria}]`);

  // Notifica usuário sobre novo boleto
  try {
    await notificarNovoBoleto(userId, {
      beneficiario: json.beneficiario,
      valor: json.valor,
      vencimento: json.vencimento,
      categoria
    });
  } catch (notifErr) {
    console.error("⚠️ Erro ao notificar:", notifErr.message);
  }
}

/* =====================================================
   PROCESSAR TODOS PDFs SEM SENHA (CRON)
===================================================== */
async function processarPdfsSemSenha(userId) {
  const [pdfs] = await db.query(
    `
    SELECT id
    FROM pdf
    WHERE userId = ?
      AND processed = 0
      AND ignored = 0
      AND isEncrypted = 0
    `,
    [userId]
  );

  console.log(`📄 PDFs sem senha para processar: ${pdfs.length}`);

  for (const pdf of pdfs) {
    try {
      await processarPdfSemSenha(pdf.id, userId);
    } catch (err) {
      console.error(`❌ Erro ao processar PDF ${pdf.id}:`, err.message);
    }
  }
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = {
  processarPdfComSenha,
  processarPdfSemSenha,
  processarPdfsSemSenha,
  extrairTextoPdf,
  pareceBoleto
};
