/* =====================================================
   SERVIÇO DE PDFs COM SENHA
   
   Gerencia PDFs que precisam de senha do usuário
===================================================== */

const db = require("./db");

/* =====================================================
   LISTAR PDFs COM SENHA (POR WHATSAPP)
===================================================== */
async function getPdfsComSenha(whatsappId) {
  if (!whatsappId) return [];

  // Normaliza WhatsApp ID
  const normalizedId = String(whatsappId).replace(/\D/g, "");

  try {
    // Busca usuário
    const [userRows] = await db.query(
      "SELECT id FROM users WHERE whatsappId = ? LIMIT 1",
      [normalizedId]
    );

    if (!userRows.length) {
      console.log("⚠️ Usuário não encontrado:", normalizedId);
      return [];
    }

    const userId = userRows[0].id;

    // Busca PDFs com senha não processados
    const [pdfRows] = await db.query(
      `
      SELECT id, nomeArquivo, path, criadoEm
      FROM pdf
      WHERE userId = ?
        AND isEncrypted = 1
        AND processed = 0
        AND ignored = 0
      ORDER BY criadoEm DESC
      `,
      [userId]
    );

    console.log(`🔐 PDFs com senha encontrados: ${pdfRows.length}`);
    return pdfRows;

  } catch (err) {
    console.error("❌ Erro ao buscar PDFs com senha:", err.message);
    return [];
  }
}

/* =====================================================
   LISTAR PDFs COM SENHA (POR USER ID)
===================================================== */
async function getPdfsComSenhaByUserId(userId) {
  if (!userId) return [];

  try {
    const [rows] = await db.query(
      `
      SELECT id, nomeArquivo, path, criadoEm
      FROM pdf
      WHERE userId = ?
        AND isEncrypted = 1
        AND processed = 0
        AND ignored = 0
      ORDER BY criadoEm DESC
      `,
      [userId]
    );

    return rows;
  } catch (err) {
    console.error("❌ Erro ao buscar PDFs:", err.message);
    return [];
  }
}

/* =====================================================
   BUSCAR PDF POR ID (COM SEGURANÇA)
===================================================== */
async function getPdfById(pdfId, userId) {
  if (!pdfId) return null;

  try {
    let sql = "SELECT * FROM pdf WHERE id = ?";
    const params = [pdfId];

    if (userId) {
      sql += " AND userId = ?";
      params.push(userId);
    }

    sql += " LIMIT 1";

    const [rows] = await db.query(sql, params);
    return rows.length ? rows[0] : null;

  } catch (err) {
    console.error("❌ Erro ao buscar PDF:", err.message);
    return null;
  }
}

/* =====================================================
   LISTAR BENEFICIÁRIOS COM PDF COM SENHA
===================================================== */
async function getBeneficiariosComPdfSenha(userId) {
  if (!userId) return [];

  try {
    const [rows] = await db.query(
      `
      SELECT DISTINCT nomeArquivo
      FROM pdf
      WHERE userId = ?
        AND isEncrypted = 1
        AND processed = 0
        AND ignored = 0
      ORDER BY nomeArquivo ASC
      `,
      [userId]
    );

    return rows.map(r => r.nomeArquivo).filter(Boolean);

  } catch (err) {
    console.error("❌ Erro ao buscar beneficiários:", err.message);
    return [];
  }
}

/* =====================================================
   MARCAR PDF COMO IGNORADO
===================================================== */
async function ignorarPdf(pdfId, userId) {
  if (!pdfId) return false;

  try {
    let sql = "UPDATE pdf SET ignored = 1 WHERE id = ?";
    const params = [pdfId];

    if (userId) {
      sql = "UPDATE pdf SET ignored = 1 WHERE id = ? AND userId = ?";
      params.push(userId);
    }

    await db.query(sql, params);
    console.log(`⏭️ PDF ${pdfId} ignorado`);
    return true;

  } catch (err) {
    console.error("❌ Erro ao ignorar PDF:", err.message);
    return false;
  }
}

/* =====================================================
   CONTAR PDFs PENDENTES COM SENHA
===================================================== */
async function contarPdfsComSenha(userId) {
  if (!userId) return 0;

  try {
    const [rows] = await db.query(
      `
      SELECT COUNT(*) as total
      FROM pdf
      WHERE userId = ?
        AND isEncrypted = 1
        AND processed = 0
        AND ignored = 0
      `,
      [userId]
    );

    return rows[0]?.total || 0;

  } catch (err) {
    console.error("❌ Erro ao contar PDFs:", err.message);
    return 0;
  }
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = {
  getPdfsComSenha,
  getPdfsComSenhaByUserId,
  getPdfById,
  getBeneficiariosComPdfSenha,
  ignorarPdf,
  contarPdfsComSenha
};
