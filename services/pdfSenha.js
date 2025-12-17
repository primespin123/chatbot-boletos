const db = require("./db");

/* =====================================================
   LISTAR PDFs COM SENHA
===================================================== */
async function getPdfsComSenha(whatsappId) {
  // 1. Buscar o ID do usuário com base no whatsappId
  const [userRows] = await db.query(
    `SELECT id FROM users WHERE whatsappId = ?`,
    [whatsappId]
  );

  if (userRows.length === 0) {
    console.log("Usuário não encontrado com whatsappId:", whatsappId);
    return [];
  }

  const userId = userRows[0].id;

  // 2. Buscar os PDFs com base no userId encontrado
  const [pdfRows] = await db.query(
    `
    SELECT
      id,
      nomeArquivo,
      path
    FROM pdf
    WHERE userId = ?
      AND isEncrypted = 1
      AND processed = 0
    ORDER BY id ASC
    `,
    [userId]
  );

  console.log("Resultados da query:", pdfRows);
  return pdfRows;
}/* =====================================================
   BUSCAR PDF POR ID (SEGURANÇA)
===================================================== */
async function getPdfById(pdfId, userId) {
  const [rows] = await db.query(
    `
    SELECT *
    FROM pdf
    WHERE id = ?
      AND userId = ?
    LIMIT 1
    `,
    [pdfId, userId]
  );

  return rows.length ? rows[0] : null;
}

async function getBeneficiariosComPdfSenha(userId) {
  const [rows] = await db.query(
    `
    SELECT DISTINCT nomeArquivo
    FROM pdf
    WHERE userId = ?
      AND isEncrypted = 1
      AND processed = 0
    ORDER BY nomeArquivo ASC
    `,
    [userId]
  );

  return rows.map(r => r.nomeArquivo);
}

module.exports = {
  getBeneficiariosComPdfSenha,
  getPdfsComSenha,
  getPdfById
};

