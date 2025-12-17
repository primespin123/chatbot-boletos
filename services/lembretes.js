/* =====================================================
   SERVIÇO DE LEMBRETES
   
   Gerencia lembretes de boletos para os usuários
===================================================== */

const db = require("./db");

/* =====================================================
   CRIAR LEMBRETE
===================================================== */
async function criarLembrete(userId, boletoId, dias, mensagem = null) {
  if (!userId) {
    throw new Error("USER_ID_OBRIGATORIO");
  }

  // Calcula data do lembrete
  const dataLembrete = new Date();
  dataLembrete.setDate(dataLembrete.getDate() + parseInt(dias));

  try {
    const [result] = await db.query(
      `
      INSERT INTO lembretes (userId, boletoId, tipo, mensagem, dataLembrete)
      VALUES (?, ?, ?, ?, ?)
      `,
      [
        userId,
        boletoId || null,
        boletoId ? 'boleto_especifico' : 'personalizado',
        mensagem,
        dataLembrete
      ]
    );

    console.log(`⏰ Lembrete criado | User ${userId} | Em ${dias} dias`);
    return {
      id: result.insertId,
      dataLembrete,
      dias
    };
  } catch (err) {
    console.error("❌ Erro ao criar lembrete:", err.message);
    return null;
  }
}

/* =====================================================
   BUSCAR LEMBRETES PENDENTES (PARA ENVIO)
===================================================== */
async function getLembretesPendentes() {
  try {
    const [rows] = await db.query(
      `
      SELECT 
        l.*,
        u.whatsappId,
        u.nome as userName,
        b.beneficiario,
        b.valor,
        b.vencimento,
        b.codigoBarras
      FROM lembretes l
      JOIN users u ON l.userId = u.id
      LEFT JOIN boletos b ON l.boletoId = b.id
      WHERE l.enviado = 0
        AND l.dataLembrete <= NOW()
      ORDER BY l.dataLembrete ASC
      `
    );

    return rows;
  } catch (err) {
    console.error("❌ Erro ao buscar lembretes:", err.message);
    return [];
  }
}

/* =====================================================
   MARCAR LEMBRETE COMO ENVIADO
===================================================== */
async function marcarLembreteEnviado(lembreteId) {
  try {
    await db.query(
      "UPDATE lembretes SET enviado = 1 WHERE id = ?",
      [lembreteId]
    );
    return true;
  } catch (err) {
    console.error("❌ Erro ao marcar lembrete:", err.message);
    return false;
  }
}

/* =====================================================
   LISTAR LEMBRETES DO USUÁRIO
===================================================== */
async function getLembretesUsuario(userId) {
  try {
    const [rows] = await db.query(
      `
      SELECT l.*, b.beneficiario, b.valor
      FROM lembretes l
      LEFT JOIN boletos b ON l.boletoId = b.id
      WHERE l.userId = ?
        AND l.enviado = 0
      ORDER BY l.dataLembrete ASC
      `,
      [userId]
    );

    return rows;
  } catch (err) {
    console.error("❌ Erro ao listar lembretes:", err.message);
    return [];
  }
}

/* =====================================================
   CANCELAR LEMBRETE
===================================================== */
async function cancelarLembrete(lembreteId, userId) {
  try {
    await db.query(
      "DELETE FROM lembretes WHERE id = ? AND userId = ?",
      [lembreteId, userId]
    );
    return true;
  } catch (err) {
    console.error("❌ Erro ao cancelar lembrete:", err.message);
    return false;
  }
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = {
  criarLembrete,
  getLembretesPendentes,
  marcarLembreteEnviado,
  getLembretesUsuario,
  cancelarLembrete
};
