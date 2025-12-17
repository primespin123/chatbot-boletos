const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const db = require("./db");

const pdfjsLib = require("pdfjs-dist/legacy/build/pdf");
const { createCanvas } = require("canvas");
const { JSDOM } = require("jsdom");

const { window } = new JSDOM();
global.DOMMatrix = window.DOMMatrix;
global.ImageData = window.ImageData;
global.Path2D = window.Path2D;
global.document = window.document;
global.CanvasRenderingContext2D =
  createCanvas(1, 1).getContext("2d").constructor;

/* =====================================================
   SALVAR PDF (ANTI DUPLICAÇÃO)
===================================================== */
async function salvarPdf({ userId, gmailMessageId, nomeArquivo, base64 }) {
  const dir = `/www/wwwroot/zap/uploads/pdfs/${userId}`;
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const filePath = path.join(dir, `${gmailMessageId}.pdf`);
  const buffer = Buffer.from(base64, "base64");

  fs.writeFileSync(filePath, buffer);

  // 1️⃣ Detecta se tem senha
  let isEncrypted = 0;
  try {
    await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    isEncrypted = 0;
  } catch {
    isEncrypted = 1;
  }

  // 2️⃣ Insere ou recupera o PDF
  const [result] = await db.query(
    `
    INSERT INTO pdf
      (userId, gmailMessageId, nomeArquivo, path, isEncrypted, processed)
    VALUES (?, ?, ?, ?, ?, 0)
    ON DUPLICATE KEY UPDATE
      id = LAST_INSERT_ID(id),
      path = VALUES(path),
      nomeArquivo = VALUES(nomeArquivo)
    `,
    [userId, gmailMessageId, nomeArquivo, filePath, isEncrypted]
  );

  const pdfId = result.insertId;

  console.log(
    `📄 PDF salvo | id=${pdfId} | user=${userId} | encrypted=${isEncrypted}`
  );

  // 3️⃣ SE NÃO TIVER SENHA → PROCESSA NA HORA
  if (isEncrypted === 0) {
    try {
      const { processarPdfSemSenha } = require("./pdfProcessor");

      await processarPdfSemSenha(pdfId, userId);

      // ⚠️ SÓ MARCA processed AQUI
      await db.query(
        "UPDATE pdf SET processed = 1 WHERE id = ?",
        [pdfId]
      );

      console.log(`✅ PDF ${pdfId} processado → boleto criado`);
    } catch (err) {
      console.error(
        `❌ Falha ao processar PDF ${pdfId}:`,
        err.message
      );
      // NÃO marca processed → cron pode tentar depois
    }
  }

  return { pdfId, filePath, isEncrypted };
}

module.exports = { salvarPdf };
