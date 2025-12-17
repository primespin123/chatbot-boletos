/* =====================================================
   SERVIÇO DE PDF - SALVAR E GERENCIAR ARQUIVOS
   
   Recebe PDFs do Gmail e salva localmente
===================================================== */

const fs = require("fs");
const path = require("path");
const db = require("./db");
const { pdfjsLib } = require("./pdfSetup");

/* =====================================================
   CONFIGURAÇÃO
===================================================== */
const UPLOAD_DIR = process.env.UPLOAD_DIR || "/www/wwwroot/zap/uploads/pdfs";

/* =====================================================
   SALVAR PDF (COM DETECÇÃO DE SENHA)
===================================================== */
async function salvarPdf({ userId, gmailMessageId, nomeArquivo, base64 }) {
  if (!userId || !gmailMessageId || !base64) {
    throw new Error("PARAMETROS_OBRIGATORIOS: userId, gmailMessageId, base64");
  }

  // Cria diretório do usuário se não existir
  const userDir = path.join(UPLOAD_DIR, String(userId));
  if (!fs.existsSync(userDir)) {
    fs.mkdirSync(userDir, { recursive: true });
  }

  // Salva arquivo
  const filePath = path.join(userDir, `${gmailMessageId}.pdf`);
  const buffer = Buffer.from(base64, "base64");
  fs.writeFileSync(filePath, buffer);

  // Detecta se tem senha
  let isEncrypted = 0;
  try {
    await pdfjsLib.getDocument({ 
      data: new Uint8Array(buffer) 
    }).promise;
    isEncrypted = 0;
  } catch (err) {
    // Se falhou ao abrir, provavelmente tem senha
    isEncrypted = 1;
  }

  // Insere ou atualiza no banco
  const [result] = await db.query(
    `
    INSERT INTO pdf
      (userId, gmailMessageId, nomeArquivo, path, isEncrypted, processed, ignored)
    VALUES (?, ?, ?, ?, ?, 0, 0)
    ON DUPLICATE KEY UPDATE
      id = LAST_INSERT_ID(id),
      path = VALUES(path),
      nomeArquivo = VALUES(nomeArquivo),
      isEncrypted = VALUES(isEncrypted)
    `,
    [userId, gmailMessageId, nomeArquivo || "documento.pdf", filePath, isEncrypted]
  );

  const pdfId = result.insertId;

  console.log(
    `📄 PDF salvo | id=${pdfId} | user=${userId} | encrypted=${isEncrypted ? "SIM" : "NÃO"}`
  );

  // Se não tiver senha, processa automaticamente
  if (isEncrypted === 0) {
    try {
      const { processarPdfSemSenha } = require("./pdfProcessor");
      await processarPdfSemSenha(pdfId, userId);
      console.log(`✅ PDF ${pdfId} processado automaticamente`);
    } catch (err) {
      console.error(`❌ Erro ao processar PDF ${pdfId}:`, err.message);
      // Não marca como processed - cron tentará novamente
    }
  }

  return { 
    pdfId, 
    filePath, 
    isEncrypted: isEncrypted === 1 
  };
}

/* =====================================================
   OBTER PDF POR ID
===================================================== */
async function getPdfById(pdfId, userId = null) {
  let sql = "SELECT * FROM pdf WHERE id = ?";
  const params = [pdfId];

  if (userId) {
    sql += " AND userId = ?";
    params.push(userId);
  }

  sql += " LIMIT 1";

  try {
    const [rows] = await db.query(sql, params);
    return rows.length ? rows[0] : null;
  } catch (err) {
    console.error("❌ Erro ao buscar PDF:", err.message);
    return null;
  }
}

/* =====================================================
   DELETAR PDF
===================================================== */
async function deletarPdf(pdfId, userId) {
  try {
    const pdf = await getPdfById(pdfId, userId);
    
    if (!pdf) {
      return { success: false, message: "PDF não encontrado" };
    }

    // Remove arquivo físico
    if (pdf.path && fs.existsSync(pdf.path)) {
      fs.unlinkSync(pdf.path);
    }

    // Remove do banco
    await db.query("DELETE FROM pdf WHERE id = ?", [pdfId]);

    return { success: true, message: "PDF removido" };
  } catch (err) {
    console.error("❌ Erro ao deletar PDF:", err.message);
    return { success: false, message: err.message };
  }
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = { 
  salvarPdf,
  getPdfById,
  deletarPdf
};
