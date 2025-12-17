const { getDB } = require("./db");

async function getBoletos(userId, categoria){
  const db = getDB();
  if (categoria === "novos")
    return db.query("SELECT * FROM boletos WHERE usuarioId=? AND DATE(criadoEm)=CURDATE()", [userId]).then(r=>r[0]);

  if (categoria === "atrasados")
    return db.query("SELECT * FROM boletos WHERE usuarioId=? AND status!='pago' AND vencimento < NOW()", [userId]).then(r=>r[0]);

  if (categoria === "pagos")
    return db.query("SELECT * FROM boletos WHERE usuarioId=? AND status='pago'", [userId]).then(r=>r[0]);

  return [];
}

async function saveComprovante(boletoId, url){
  const db = getDB();
  await db.query("UPDATE boletos SET comprovante_url=? WHERE id=? LIMIT 1",[url, boletoId]);
}

async function getComprovante(boletoId){
  const db = getDB();
  const [rows] = await db.query("SELECT comprovante_url FROM boletos WHERE id=? LIMIT 1",[boletoId]);
  return rows.length ? rows[0].comprovante_url : null;
}

module.exports = { getBoletos, saveComprovante, getComprovante };
