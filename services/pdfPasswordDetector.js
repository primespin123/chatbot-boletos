const fs = require("fs");
const db = require("./db");
const pdfjsLib = require("pdfjs-dist/legacy/build/pdf.js");
const { createCanvas } = require("canvas");
const { JSDOM } = require("jsdom");

/* ================= PDFJS NODE ================= */
const { window } = new JSDOM("");
global.DOMMatrix = window.DOMMatrix;
global.ImageData = window.ImageData;
global.Path2D = window.Path2D;
global.document = window.document;
global.CanvasRenderingContext2D =
  createCanvas(1, 1).getContext("2d").constructor;

/* ================= DETECTAR SENHA ================= */
async function detectarSenhaPdf(user) {
  if (!user?.id) return;

  console.log(`\n🔐 DETECTANDO SENHA PDFs | USER ${user.id}`);

  const [rows] = await db.query(
    `
    SELECT id, path
    FROM pdf
    WHERE userId = ?
      AND isEncrypted IS NULL
    `,
    [user.id]
  );

  console.log(`📂 PDFs pendentes: ${rows.length}`);

  for (const pdf of rows) {
    try {
      const buffer = new Uint8Array(fs.readFileSync(pdf.path));
      const doc = await pdfjsLib.getDocument({ data: buffer }).promise;

      await db.query(
        "UPDATE pdf SET isEncrypted = ? WHERE id = ?",
        [doc.isEncrypted ? 1 : 0, pdf.id]
      );

      console.log(
        doc.isEncrypted ? "🔒 PDF COM SENHA" : "📄 PDF SEM SENHA"
      );
    } catch (err) {
      await db.query(
        "UPDATE pdf SET isEncrypted = 1 WHERE id = ?",
        [pdf.id]
      );
      console.log("🔒 PDF COM SENHA (fallback)");
    }
  }
}

module.exports = { detectarSenhaPdf };
