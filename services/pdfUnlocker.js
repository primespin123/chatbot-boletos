const fs = require("fs");
const db = require("./db");
const pdfjsLib = require("pdfjs-dist/legacy/build/pdf.js");
const { createCanvas } = require("canvas");
const { JSDOM } = require("jsdom");
const OpenAI = require("openai");

/* ================= PDFJS NODE ================= */
const { window } = new JSDOM("");
global.DOMMatrix = window.DOMMatrix;
global.ImageData = window.ImageData;
global.Path2D = window.Path2D;
global.document = window.document;
global.CanvasRenderingContext2D =
  createCanvas(1, 1).getContext("2d").constructor;

/* ================= OPENAI ================= */
const openai = new OpenAI({
  apiKey: process.env.OPENAI_KEY
});

/* ================= UTIL ================= */
function normalizarDataMysql(data) {
  if (!data || !data.includes("/")) return null;
  const [d, m, y] = data.split("/");
  return `${y}-${m}-${d}`;
}

/* ================= EXTRAI TEXTO COM SENHA ================= */
async function extrairTextoPdfComSenha(filePath, senha) {
  const buffer = new Uint8Array(fs.readFileSync(filePath));

  const pdf = await pdfjsLib.getDocument({
    data: buffer,
    password: senha
  }).promise;

  let texto = "";

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    texto += content.items.map(i => i.str).join(" ") + "\n";
  }

  return texto;
}

/* ================= PROCESSAR PDF COM SENHA ================= */
async function processarPdfComSenha(pdf, senha, userId) {
  console.log(`🔓 PROCESSANDO PDF COM SENHA | PDF ${pdf.id}`);

  if (!fs.existsSync(pdf.path)) {
    throw new Error("ARQUIVO_PDF_NAO_EXISTE");
  }

  let texto;

  try {
    texto = await extrairTextoPdfComSenha(pdf.path, senha);
  } catch (err) {
    console.error("❌ SENHA INCORRETA OU PDF INVÁLIDO");
    throw new Error("SENHA_INVALIDA");
  }

  /* ================= OPENAI ================= */
  const prompt = `
Extraia dados de um boleto brasileiro.
Retorne APENAS JSON.

Campos:
beneficiario
pagador
codigoBarras
valor
vencimento (dd/mm/yyyy)

Texto:
${texto.slice(0, 12000)}
`;

  const ai = await openai.chat.completions.create({
    model: "gpt-4.1-mini",
    messages: [{ role: "user", content: prompt }],
    temperature: 0
  });

  const json = JSON.parse(
    ai.choices[0].message.content.replace(/```json|```/g, "")
  );

  if (!json.codigoBarras) {
    throw new Error("CODIGO_BARRAS_NAO_ENCONTRADO");
  }

  /* ================= ANTI DUPLICAÇÃO ================= */
  const [dup] = await db.query(
    `
    SELECT id
    FROM boletos
    WHERE userId = ?
      AND codigoBarras = ?
    LIMIT 1
    `,
    [userId, json.codigoBarras]
  );

  if (dup.length) {
    console.log("🟡 Boleto já existe, ignorado");
  } else {
    await db.query(
      `
      INSERT INTO boletos
      (userId, beneficiario, pagador, codigoBarras, valor, vencimento, status, pdfId)
      VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?)
      `,
      [
        userId,
        json.beneficiario || null,
        json.pagador || null,
        json.codigoBarras,
        json.valor || null,
        normalizarDataMysql(json.vencimento),
        pdf.id
      ]
    );

    console.log("✅ Boleto criado com sucesso:", json.codigoBarras);
  }

  /* ================= FINALIZA PDF ================= */
  await db.query(
    `
    UPDATE pdf
    SET
      isEncrypted = 0,
      processed = 1,
      senha = ?
    WHERE id = ?
    `,
    [senha, pdf.id]
  );

  console.log("🔓 PDF desbloqueado e marcado como processado");
}

module.exports = {
  processarPdfComSenha
};
