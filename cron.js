require("dotenv").config();
const cron = require("node-cron");

const db = require("./services/db");
const { monitorarGmail } = require("./services/gmailMonitor");
const { detectarSenhaPdf } = require("./services/pdfPasswordDetector");
const {
  processarPdfsSemSenha
} = require("./services/pdfProcessor");

console.log("🚀 CRON INICIADO");
console.log("🕒 Data/Hora:", new Date().toLocaleString("pt-BR"));

/* =====================================================
   TESTE DE CONEXÃO AO SUBIR
===================================================== */
(async () => {
  try {
    const [users] = await db.query("SELECT id FROM users LIMIT 1");
    console.log("✅ Banco conectado | Users encontrados:", users.length);
  } catch (err) {
    console.error("❌ ERRO BANCO AO SUBIR CRON:", err.message);
  }
})();

/* =====================================================
   CRON – EXECUTA A CADA 1 MINUTO (AJUSTE SE QUISER)
===================================================== */
cron.schedule("*/1 * * * *", async () => {
  console.log("\n==============================");
  console.log("⏰ CRON EXECUTANDO");
  console.log("🕒", new Date().toLocaleString("pt-BR"));

  try {
    /* ================= BUSCA USUÁRIOS ================= */
    const [users] = await db.query(`
      SELECT id, email, gmail_accessToken, gmail_refreshToken
      FROM users
      WHERE gmail_accessToken IS NOT NULL
    `);

    console.log(`👥 Usuários com Gmail: ${users.length}`);

    for (const user of users) {
      console.log("\n------------------------------");
      console.log("👤 PROCESSANDO USER:", user.id);
      console.log("📧 EMAIL:", user.email);

      try {
        /* ================= GMAIL ================= */
        await monitorarGmail(user);

        /* ================= PDF COM SENHA ================= */
        await detectarSenhaPdf(user);

        /* ================= PDF SEM SENHA ================= */
        // 🔥 AQUI ESTAVA O BUG — AGORA ESTÁ CORRETO
        await processarPdfsSemSenha(user.id);

        console.log(`✅ Monitor finalizado para user ${user.id}`);
      } catch (err) {
        console.error(
          `❌ ERRO NO USER ${user.id}:`,
          err.message
        );
      }
    }

    console.log("✅ CRON FINALIZADO COM SUCESSO");
  } catch (err) {
    console.error("❌ ERRO GERAL DO CRON:", err.message);
  }
});
