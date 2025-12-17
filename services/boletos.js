const db = require("./db");

/* =====================================================
   BENEFICIÁRIOS (SOMENTE DO USUÁRIO)
===================================================== */
async function getBeneficiariosDoBanco(userId, categoria) {
  if (!userId) {
    throw new Error("USER_ID_OBRIGATORIO");
  }

  let sql = `
    SELECT DISTINCT beneficiario
    FROM boletos
    WHERE userId = ?
  `;
  const params = [userId];

  if (categoria === "pagos") {
    sql += " AND status = 'pago'";
  }

  if (categoria === "atrasados") {
    sql += " AND status != 'pago'";
  }

  const [rows] = await db.query(sql, params);
  return rows.map(r => r.beneficiario);
}

/* =====================================================
   BOLETOS (SOMENTE DO USUÁRIO)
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

  const params = [
    userId,
    `%${beneficiario}%`
  ];

  if (categoria === "pagos") {
    sql += " AND status = 'pago'";
  }

  if (categoria === "atrasados") {
    sql += " AND status != 'pago'";
  }

  sql += " ORDER BY vencimento ASC";

  const [rows] = await db.query(sql, params);
  return rows;
}

/* =====================================================
   COMPROVANTE
===================================================== */
async function saveComprovante(boletoId, comprovanteBase64) {
  await db.query(
    `
    UPDATE boletos
    SET status = 'pago',
        comprovante_url = ?
    WHERE id = ?
    `,
    [comprovanteBase64, boletoId]
  );
}


async function getComprovante(boletoId) {
  const [rows] = await db.query(
    "SELECT comprovante_url FROM boletos WHERE id = ? LIMIT 1",
    [boletoId]
  );
  return rows.length ? rows[0].comprovante_url : null;
}

module.exports = {
  getBeneficiariosDoBanco,
  getBoletos,
  saveComprovante,
  getComprovante
};
