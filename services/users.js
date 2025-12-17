const db = require("./db");

/* =====================================================
   BUSCAR USUÁRIO POR WHATSAPP
===================================================== */
async function findUserByWhatsapp(whatsappId) {
  if (!whatsappId) return null;

  // Normaliza: remove caracteres não numéricos
  const normalizedId = String(whatsappId).replace(/\D/g, "");

  try {
    const [rows] = await db.query(
      `SELECT id, nome, email, whatsappId 
       FROM users 
       WHERE whatsappId = ? OR whatsappJid = ? 
       LIMIT 1`,
      [normalizedId, normalizedId]
    );

    return rows.length ? rows[0] : null;
  } catch (err) {
    console.error("❌ Erro ao buscar usuário:", err.message);
    return null;
  }
}

/* =====================================================
   BUSCAR USUÁRIO POR ID
===================================================== */
async function findUserById(userId) {
  if (!userId) return null;

  try {
    const [rows] = await db.query(
      "SELECT id, nome, email, whatsappId FROM users WHERE id = ? LIMIT 1",
      [userId]
    );

    return rows.length ? rows[0] : null;
  } catch (err) {
    console.error("❌ Erro ao buscar usuário por ID:", err.message);
    return null;
  }
}

/* =====================================================
   VERIFICAR SE USUÁRIO EXISTE
===================================================== */
async function userExists(whatsappId) {
  const user = await findUserByWhatsapp(whatsappId);
  return !!user;
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = {
  findUserByWhatsapp,
  findUserById,
  userExists
};
