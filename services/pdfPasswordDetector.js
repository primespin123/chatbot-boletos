/* =====================================================
   DETECTOR DE PDF COM SENHA
   
   Verifica se PDFs recém-salvos possuem proteção por senha
===================================================== */

const fs = require("fs");
const db = require("./db");
const { pdfjsLib } = require("./pdfSetup");

/* =====================================================
   DETECTAR SENHA EM PDFs PENDENTES
===================================================== */
async function detectarSenhaPdf(user) {
  if (!user?.id) {
    console.warn("⚠️ User inválido para detectar senha");
    return;
  }

  console.log(`🔐 Detectando senha em PDFs | User ${user.id}`);

  try {
    const [rows] = await db.query(
      `
      SELECT id, path, nomeArquivo
      FROM pdf
      WHERE userId = ?
        AND isEncrypted IS NULL
      `,
      [user.id]
    );

    console.log(`📂 PDFs pendentes: ${rows.length}`);

    for (const pdf of rows) {
      try {
        // Verifica se arquivo existe
        if (!fs.existsSync(pdf.path)) {
          console.warn(`⚠️ Arquivo não encontrado: ${pdf.path}`);
          await db.query("UPDATE pdf SET ignored = 1 WHERE id = ?", [pdf.id]);
          continue;
        }

        const buffer = new Uint8Array(fs.readFileSync(pdf.path));
        
        try {
          const doc = await pdfjsLib.getDocument({ data: buffer }).promise;
          
          // PDF abriu sem senha
          await db.query(
            "UPDATE pdf SET isEncrypted = ? WHERE id = ?",
            [doc.isEncrypted ? 1 : 0, pdf.id]
          );

          console.log(
            doc.isEncrypted
              ? `🔒 ${pdf.nomeArquivo} - COM SENHA`
              : `📄 ${pdf.nomeArquivo} - SEM SENHA`
          );
          
        } catch (pdfErr) {
          // Erro ao abrir = provavelmente tem senha
          await db.query("UPDATE pdf SET isEncrypted = 1 WHERE id = ?", [pdf.id]);
          console.log(`🔒 ${pdf.nomeArquivo} - COM SENHA (fallback)`);
        }

      } catch (err) {
        console.error(`❌ Erro ao verificar PDF ${pdf.id}:`, err.message);
      }
    }

  } catch (err) {
    console.error("❌ Erro geral na detecção de senha:", err.message);
  }
}

module.exports = { detectarSenhaPdf };
