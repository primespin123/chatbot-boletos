const db = require("./db");
const { getCategoriaLabel, CATEGORIAS } = require("./ai");

/* =====================================================
   LISTAR CATEGORIAS COM CONTAGEM
===================================================== */
async function getCategoriasComContagem(userId, status = null) {
  if (!userId) {
    throw new Error("USER_ID_OBRIGATORIO");
  }

  let sql = `
    SELECT categoria, COUNT(*) as total
    FROM boletos
    WHERE userId = ?
  `;
  const params = [userId];

  if (status === "pagos") {
    sql += " AND status = 'pago'";
  } else if (status === "pendentes") {
    sql += " AND status != 'pago'";
  }

  sql += " GROUP BY categoria ORDER BY total DESC";

  try {
    const [rows] = await db.query(sql, params);
    
    // Mapeia para incluir emoji e nome
    return rows.map(r => {
      const cat = CATEGORIAS[r.categoria] || CATEGORIAS.outros;
      return {
        id: r.categoria,
        emoji: cat.emoji,
        nome: cat.nome,
        label: `${cat.emoji} ${cat.nome}`,
        total: r.total
      };
    });
  } catch (err) {
    console.error("❌ Erro ao buscar categorias:", err.message);
    return [];
  }
}

/* =====================================================
   BENEFICIÁRIOS POR CATEGORIA
===================================================== */
async function getBeneficiariosPorCategoria(userId, categoria, status = null) {
  if (!userId) {
    throw new Error("USER_ID_OBRIGATORIO");
  }

  let sql = `
    SELECT DISTINCT beneficiario
    FROM boletos
    WHERE userId = ?
      AND categoria = ?
  `;
  const params = [userId, categoria];

  if (status === "pagos") {
    sql += " AND status = 'pago'";
  } else if (status === "pendentes") {
    sql += " AND status != 'pago'";
  }

  sql += " ORDER BY beneficiario ASC";

  try {
    const [rows] = await db.query(sql, params);
    return rows.map(r => r.beneficiario).filter(Boolean);
  } catch (err) {
    console.error("❌ Erro ao buscar beneficiários:", err.message);
    return [];
  }
}

/* =====================================================
   BENEFICIÁRIOS (AGRUPADOS POR USUÁRIO) - LEGADO
===================================================== */
async function getBeneficiariosDoBanco(userId, statusOuCategoria) {
  if (!userId) {
    throw new Error("USER_ID_OBRIGATORIO");
  }

  let sql = `
    SELECT DISTINCT beneficiario
    FROM boletos
    WHERE userId = ?
  `;
  const params = [userId];

  // Verifica se é categoria ou status
  const categorias = Object.keys(CATEGORIAS);
  
  if (categorias.includes(statusOuCategoria)) {
    // É uma categoria
    sql += " AND categoria = ?";
    params.push(statusOuCategoria);
  } else if (statusOuCategoria === "pagos") {
    sql += " AND status = 'pago'";
  } else if (statusOuCategoria === "atrasados" || statusOuCategoria === "pendentes") {
    sql += " AND status != 'pago'";
  } else if (statusOuCategoria === "novos") {
    sql += " AND DATE(criadoEm) = CURDATE()";
  }

  sql += " ORDER BY beneficiario ASC";

  try {
    const [rows] = await db.query(sql, params);
    return rows.map(r => r.beneficiario).filter(Boolean);
  } catch (err) {
    console.error("❌ Erro ao buscar beneficiários:", err.message);
    return [];
  }
}

/* =====================================================
   BOLETOS POR BENEFICIÁRIO
===================================================== */
async function getBoletos(userId, beneficiario, categoria) {
  if (!userId) {
    throw new Error("USER_ID_OBRIGATORIO");
  }

  let sql = `
    SELECT *
    FROM boletos
    WHERE userId = ?
      AND beneficiario LIKE ?
  `;

  const params = [userId, `%${beneficiario}%`];

  if (categoria === "pagos") {
    sql += " AND status = 'pago'";
  } else if (categoria === "atrasados") {
    sql += " AND status != 'pago'";
  } else if (categoria === "novos") {
    sql += " AND DATE(criadoEm) = CURDATE()";
  }

  sql += " ORDER BY vencimento ASC";

  try {
    const [rows] = await db.query(sql, params);
    return rows;
  } catch (err) {
    console.error("❌ Erro ao buscar boletos:", err.message);
    return [];
  }
}

/* =====================================================
   BOLETO POR ID
===================================================== */
async function getBoletoById(boletoId, userId) {
  if (!boletoId) return null;

  let sql = "SELECT * FROM boletos WHERE id = ?";
  const params = [boletoId];

  if (userId) {
    sql += " AND userId = ?";
    params.push(userId);
  }

  sql += " LIMIT 1";

  try {
    const [rows] = await db.query(sql, params);
    return rows.length ? rows[0] : null;
  } catch (err) {
    console.error("❌ Erro ao buscar boleto:", err.message);
    return null;
  }
}

/* =====================================================
   SALVAR COMPROVANTE
===================================================== */
async function saveComprovante(boletoId, comprovanteBase64) {
  if (!boletoId) {
    throw new Error("BOLETO_ID_OBRIGATORIO");
  }

  try {
    await db.query(
      `
      UPDATE boletos
      SET status = 'pago',
          comprovante_url = ?,
          pagoEm = NOW()
      WHERE id = ?
      `,
      [comprovanteBase64, boletoId]
    );
    
    console.log(`✅ Comprovante salvo para boleto ${boletoId}`);
    return true;
  } catch (err) {
    console.error("❌ Erro ao salvar comprovante:", err.message);
    return false;
  }
}

/* =====================================================
   OBTER COMPROVANTE
===================================================== */
async function getComprovante(boletoId) {
  if (!boletoId) return null;

  try {
    const [rows] = await db.query(
      "SELECT comprovante_url FROM boletos WHERE id = ? LIMIT 1",
      [boletoId]
    );
    return rows.length ? rows[0].comprovante_url : null;
  } catch (err) {
    console.error("❌ Erro ao buscar comprovante:", err.message);
    return null;
  }
}

/* =====================================================
   MARCAR BOLETO COMO PAGO
===================================================== */
async function marcarComoPago(boletoId) {
  if (!boletoId) return false;

  try {
    await db.query(
      "UPDATE boletos SET status = 'pago', pagoEm = NOW() WHERE id = ?",
      [boletoId]
    );
    return true;
  } catch (err) {
    console.error("❌ Erro ao marcar como pago:", err.message);
    return false;
  }
}

/* =====================================================
   CONTAGEM DE BOLETOS POR CATEGORIA
===================================================== */
async function contarBoletos(userId) {
  if (!userId) return { pendentes: 0, pagos: 0, comSenha: 0 };

  try {
    const [pendentes] = await db.query(
      "SELECT COUNT(*) as total FROM boletos WHERE userId = ? AND status != 'pago'",
      [userId]
    );
    
    const [pagos] = await db.query(
      "SELECT COUNT(*) as total FROM boletos WHERE userId = ? AND status = 'pago'",
      [userId]
    );
    
    const [comSenha] = await db.query(
      "SELECT COUNT(*) as total FROM pdf WHERE userId = ? AND isEncrypted = 1 AND processed = 0",
      [userId]
    );

    return {
      pendentes: pendentes[0]?.total || 0,
      pagos: pagos[0]?.total || 0,
      comSenha: comSenha[0]?.total || 0
    };
  } catch (err) {
    console.error("❌ Erro ao contar boletos:", err.message);
    return { pendentes: 0, pagos: 0, comSenha: 0 };
  }
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = {
  getBeneficiariosDoBanco,
  getBoletos,
  getBoletoById,
  saveComprovante,
  getComprovante,
  marcarComoPago,
  contarBoletos
};
