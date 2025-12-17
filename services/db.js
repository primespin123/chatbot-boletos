const mysql = require("mysql2/promise");

/* =====================================================
   CONFIGURAÇÃO DO POOL DE CONEXÕES MYSQL
===================================================== */
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0
});

/* =====================================================
   TESTE DE CONEXÃO AO INICIAR
===================================================== */
pool.getConnection()
  .then(conn => {
    console.log("✅ MySQL conectado com sucesso");
    conn.release();
  })
  .catch(err => {
    console.error("❌ Erro ao conectar MySQL:", err.message);
  });

/* =====================================================
   WRAPPER PARA QUERIES COM LOG DE ERRO
===================================================== */
const query = async (sql, params) => {
  try {
    return await pool.query(sql, params);
  } catch (err) {
    console.error("❌ Erro na query SQL:", err.message);
    console.error("📝 SQL:", sql);
    throw err;
  }
};

module.exports = {
  query,
  pool
};
