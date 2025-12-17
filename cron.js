/* =====================================================
   CRON - TAREFAS AGENDADAS
   
   - Monitora Gmail para novos PDFs de boletos
   - Detecta PDFs com senha
   - Processa PDFs sem senha automaticamente
===================================================== */

require("dotenv").config();
const cron = require("node-cron");
const db = require("./services/db");
const { monitorarGmail } = require("./services/gmailMonitor");
const { detectarSenhaPdf } = require("./services/pdfPasswordDetector");
const { processarPdfsSemSenha } = require("./services/pdfProcessor");

/* =====================================================
   CONFIGURAÇÃO
===================================================== */
const CRON_INTERVAL = process.env.CRON_INTERVAL || "*/1 * * * *"; // A cada 1 minuto

console.log("======================================");
console.log("⏰ CRON - AYSHA BOT");
console.log("======================================");
console.log(`📅 Iniciado: ${new Date().toLocaleString("pt-BR")}`);
console.log(`⏱️ Intervalo: ${CRON_INTERVAL}`);
console.log("======================================");

/* =====================================================
   TESTE DE CONEXÃO AO INICIAR
===================================================== */
(async () => {
  try {
    const [users] = await db.query("SELECT COUNT(*) as total FROM users");
    console.log(`✅ Banco conectado | ${users[0].total} usuários cadastrados`);
  } catch (err) {
    console.error("❌ ERRO AO CONECTAR BANCO:", err.message);
    process.exit(1);
  }
})();

/* =====================================================
   FUNÇÃO PRINCIPAL DO CRON
===================================================== */
async function executarCron() {
  console.log("\n======================================");
  console.log("⏰ CRON EXECUTANDO");
  console.log(`📅 ${new Date().toLocaleString("pt-BR")}`);
  console.log("======================================");

  try {
    // Busca usuários com Gmail configurado
    const [users] = await db.query(`
      SELECT id, email, gmail_accessToken, gmail_refreshToken, gmail_lastSync
      FROM users
      WHERE gmail_accessToken IS NOT NULL
        AND gmail_refreshToken IS NOT NULL
    `);

    console.log(`👥 Usuários com Gmail: ${users.length}`);

    for (const user of users) {
      console.log(`\n------------------------------`);
      console.log(`👤 USER: ${user.id} | ${user.email}`);

      try {
        // 1. Monitorar Gmail
        console.log("📧 Monitorando Gmail...");
        await monitorarGmail(user);

        // 2. Detectar PDFs com senha
        console.log("🔐 Detectando PDFs com senha...");
        await detectarSenhaPdf(user);

        // 3. Processar PDFs sem senha
        console.log("📄 Processando PDFs sem senha...");
        await processarPdfsSemSenha(user.id);

        console.log(`✅ Usuário ${user.id} processado com sucesso`);
        
      } catch (err) {
        console.error(`❌ ERRO USER ${user.id}:`, err.message);
      }
    }

    console.log("\n======================================");
    console.log("✅ CRON FINALIZADO");
    console.log("======================================");

  } catch (err) {
    console.error("❌ ERRO GERAL DO CRON:", err.message);
  }
}

/* =====================================================
   AGENDAMENTO
===================================================== */
cron.schedule(CRON_INTERVAL, executarCron);

// Executa imediatamente ao iniciar (opcional)
// executarCron();
