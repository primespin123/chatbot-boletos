const mysql = require("mysql2/promise");

let pool;

function initDB() {
  pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME
  });
  console.log("📦 MySQL conectado.");
}

function getDB() {
  return pool;
}

module.exports = { initDB, getDB };
