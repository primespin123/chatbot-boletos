const db = require("./db");

async function findUserByWhatsapp(whatsappId) {
  const [rows] = await db.query(
    "SELECT id FROM users WHERE whatsappId = ? LIMIT 1",
    [whatsappId]
  );

  return rows.length ? rows[0] : null;
}

module.exports = {
  findUserByWhatsapp
};
