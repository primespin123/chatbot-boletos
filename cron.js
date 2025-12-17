/* =====================================================
   CRON - TAREFAS AGENDADAS
   
   - Monitora Gmail para novos PDFs de boletos
   - Detecta PDFs com senha
   - Processa PDFs sem senha automaticamente
   - Envia lembretes de boletos
   - Notifica boletos vencendo
===================================================== */

require("dotenv").config();
const cron = require("node-cron");
const db = require("./services/db");
const { monitorarGmail } = require("./services/gmailMonitor");
const { detectarSenhaPdf } = require("./services/pdfPasswordDetector");
const { processarPdfsSemSenha } = require("./services/pdfProcessor");
const { 
  processarLembretes, 
  notificarBoletosVencendo 
} = require("./services/notificacoes");

/* =====================================================
   CONFIGURAÇÃO
===================================================== */
const CRON_GMAIL = process.env.CRON_GMAIL || "*/5 * * * *"; // A cada 5 minutos
const CRON_LEMBRETES = process.env.CRON_LEMBRETES || "*/1 * * * *"; // A cada 1 minuto
const CRON_VENCIMENTOS = process.env.CRON_VENCIMENTOS || "0 9 * * *"; // Às 9h todos os dias

console.log("======================================");
console.log("⏰ CRON - AYSHA BOT v2.0");
console.log("======================================");
console.log(`📅 Iniciado: ${new Date().toLocaleString("pt-BR")}`);
console.log(`📧 Gmail: ${CRON_GMAIL}`);
console.log(`⏰ Lembretes: ${CRON_LEMBRETES}`);
console.log(`📋 Vencimentos: ${CRON_VENCIMENTOS}`);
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
   CRON 1: MONITORAR GMAIL E PROCESSAR PDFs
===================================================== */
cron.schedule(CRON_GMAIL, async () => {
  console.log("\n======================================");
  console.log("📧 CRON GMAIL EXECUTANDO");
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
      console.log(`\n👤 USER: ${user.id} | ${user.email}`);

      try {
        // 1. Monitorar Gmail
        await monitorarGmail(user);

        // 2. Detectar PDFs com senha
        await detectarSenhaPdf(user);

        // 3. Processar PDFs sem senha
        await processarPdfsSemSenha(user.id);

        console.log(`✅ Usuário ${user.id} processado`);
        
      } catch (err) {
        console.error(`❌ ERRO USER ${user.id}:`, err.message);
      }
    }

    console.log("✅ CRON GMAIL FINALIZADO");

  } catch (err) {
    console.error("❌ ERRO GERAL:", err.message);
  }
});

/* =====================================================
   CRON 2: PROCESSAR LEMBRETES
===================================================== */
cron.schedule(CRON_LEMBRETES, async () => {
  try {
    const enviados = await processarLembretes();
    if (enviados > 0) {
      console.log(`⏰ ${enviados} lembretes enviados`);
    }
  } catch (err) {
    console.error("❌ ERRO LEMBRETES:", err.message);
  }
});

/* =====================================================
   CRON 3: NOTIFICAR BOLETOS VENCENDO (DIÁRIO)
===================================================== */
cron.schedule(CRON_VENCIMENTOS, async () => {
  console.log("\n======================================");
  console.log("📋 CRON VENCIMENTOS EXECUTANDO");
  console.log(`📅 ${new Date().toLocaleString("pt-BR")}`);
  console.log("======================================");

  try {
    // Notifica boletos vencendo em 3 dias
    const notificados = await notificarBoletosVencendo(3);
    console.log(`📨 ${notificados} notificações de vencimento enviadas`);
  } catch (err) {
    console.error("❌ ERRO VENCIMENTOS:", err.message);
  }
});

/* =====================================================
   LOG DE HEARTBEAT (A CADA 30 MIN)
===================================================== */
cron.schedule("*/30 * * * *", () => {
  console.log(`💓 Cron ativo | ${new Date().toLocaleString("pt-BR")}`);
});
