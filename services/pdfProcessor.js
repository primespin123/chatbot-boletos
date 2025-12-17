const fs = require("fs");
const db = require("./db");
const pdfjsLib = require("pdfjs-dist/legacy/build/pdf.js");
const { createCanvas } = require("canvas");
const { JSDOM } = require("jsdom");
const OpenAI = require("openai");

const openai = new OpenAI({ apiKey: process.env.OPENAI_KEY });

/* ================= PDFJS SETUP ================= */
const { window } = new JSDOM("");
global.DOMMatrix = window.DOMMatrix;
global.ImageData = window.ImageData;
global.Path2D = window.Path2D;
global.document = window.document;
global.CanvasRenderingContext2D =
  createCanvas(1, 1).getContext("2d").constructor;

/* ================= UTIL ================= */
function normalizarDataMysql(data) {
  if (!data || !data.includes("/")) return null;
  const [d, m, y] = data.split("/");
  return `${y}-${m}-${d}`;
}

/* ================= EXTRAIR TEXTO ================= */
async function extrairTextoPdf(buffer, senha = null) {
  const doc = await pdfjsLib.getDocument({
    data: buffer,
    password: senha || undefined
  }).promise;

  let texto = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    texto += content.items.map(i => i.str).join(" ") + "\n";
  }

  return texto;
}

/* ================= IA ================= */
async function interpretarBoletoIA(texto) {
  const ai = await openai.chat.completions.create({
    model: "gpt-4.1-mini",
    temperature: 0,
    messages: [
      {
        role: "system",
        content: `
Se o texto NÃO for um boleto bancário, responda:
{"isBoleto": false}

Se FOR boleto, responda APENAS JSON com:
beneficiario, pagador, codigoBarras, valor, vencimento (DD/MM/YYYY)
`
      },
      {
        role: "user",
        content: texto.slice(0, 12000)
      }
    ]
  });

  return JSON.parse(
    ai.choices[0].message.content.replace(/```json|```/g, "")
  );
}

/* ================= FILTRO BOLETO (USADO AGORA) ================= */
function pareceBoleto(texto) {
  if (!texto) return false;

  const limpo = texto.replace(/\s+/g, "");

  if (/\d{44}/.test(limpo)) return true;     // código de barras
  if (/\d{47,48}/.test(limpo)) return true;  // linha digitável

  const palavras = [
    "linha digitável",
    "código de barras",
    "boleto bancário",
    "pagável",
    "vencimento",
    "nosso número",
    "cedente",
    "sacado"
  ];

  const lower = texto.toLowerCase();
  return palavras.some(p => lower.includes(p));
}

/* =====================================================
   PDF COM SENHA
===================================================== */
async function processarPdfComSenha(pdfId, senha, userId) {
  const [[pdf]] = await db.query(
    "SELECT * FROM pdf WHERE id = ? AND userId = ? AND ignored = 0",
    [pdfId, userId]
  );
  if (!pdf) return;

  const buffer = new Uint8Array(fs.readFileSync(pdf.path));
  const texto = await extrairTextoPdf(buffer, senha);

  /* 🚫 NÃO É BOLETO */
  if (!pareceBoleto(texto)) {
    await db.query(
      "UPDATE pdf SET ignored = 1, processed = 1 WHERE id = ?",
      [pdfId]
    );
    return;
  }

  const json = await interpretarBoletoIA(texto);

  if (json.isBoleto === false || !json.codigoBarras) {
    await db.query(
      "UPDATE pdf SET ignored = 1, processed = 1 WHERE id = ?",
      [pdfId]
    );
    return;
  }

  const [dup] = await db.query(
    "SELECT id FROM boletos WHERE userId = ? AND codigoBarras = ? LIMIT 1",
    [userId, json.codigoBarras]
  );

  if (dup.length) {
    await db.query("UPDATE pdf SET processed = 1 WHERE id = ?", [pdfId]);
    return;
  }

  await db.query(
    `
    INSERT INTO boletos
    (userId, beneficiario, pagador, codigoBarras, valor, vencimento, status, pdfId)
    VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?)
    `,
    [
      userId,
      json.beneficiario || "-",
      json.pagador || "-",
      json.codigoBarras,
      json.valor || "0",
      normalizarDataMysql(json.vencimento),
      pdfId
    ]
  );

  await db.query(
    "UPDATE pdf SET processed = 1, senha = ? WHERE id = ?",
    [senha, pdfId]
  );
}

/* =====================================================
   PDF SEM SENHA
===================================================== */
async function processarPdfSemSenha(pdfId, userId) {
  const [[pdf]] = await db.query(
    "SELECT * FROM pdf WHERE id = ? AND userId = ? AND ignored = 0",
    [pdfId, userId]
  );
  if (!pdf) return;

  const buffer = new Uint8Array(fs.readFileSync(pdf.path));
  const texto = await extrairTextoPdf(buffer);

  /* 🚫 NÃO É BOLETO */
  if (!pareceBoleto(texto)) {
    await db.query(
      "UPDATE pdf SET ignored = 1, processed = 1 WHERE id = ?",
      [pdfId]
    );
    return;
  }

  const json = await interpretarBoletoIA(texto);

  if (json.isBoleto === false || !json.codigoBarras) {
    await db.query(
      "UPDATE pdf SET ignored = 1, processed = 1 WHERE id = ?",
      [pdfId]
    );
    return;
  }

  const [dup] = await db.query(
    "SELECT id FROM boletos WHERE userId = ? AND codigoBarras = ? LIMIT 1",
    [userId, json.codigoBarras]
  );

  if (dup.length) {
    await db.query("UPDATE pdf SET processed = 1 WHERE id = ?", [pdfId]);
    return;
  }

  await db.query(
    `
    INSERT INTO boletos
    (userId, beneficiario, pagador, codigoBarras, valor, vencimento, status, pdfId)
    VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?)
    `,
    [
      userId,
      json.beneficiario || "-",
      json.pagador || "-",
      json.codigoBarras,
      json.valor || "0",
      normalizarDataMysql(json.vencimento),
      pdfId
    ]
  );

  await db.query("UPDATE pdf SET processed = 1 WHERE id = ?", [pdfId]);
}

/* =====================================================
   CRON – PDFs SEM SENHA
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

  for (const pdf of pdfs) {
    await processarPdfSemSenha(pdf.id, userId);
  }
}

/* ================= EXPORTS ================= */
module.exports = {
  processarPdfComSenha,
  processarPdfSemSenha,
  processarPdfsSemSenha
};
