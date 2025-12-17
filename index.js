/* =====================================================
   AYSHA BOT - CHATBOT DE BOLETOS VIA WHATSAPP
   
   Servidor principal Express
===================================================== */

require("dotenv").config();
const express = require("express");
const webhook = require("./webhook");
const { clearAllSessions, listSessions } = require("./services/sessions");

/* =====================================================
   CONFIGURAÇÃO
===================================================== */
const PORT = process.env.PORT || 3000;
const app = express();

/* =====================================================
   MIDDLEWARE
===================================================== */
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf ? buf.toString() : "";
  }
}));

/* =====================================================
   ROTAS
===================================================== */

// Health check
app.get("/", (req, res) => {
  res.json({
    status: "online",
    name: "Aysha Bot",
    version: "2.0.0",
    timestamp: new Date().toISOString()
  });
});

// Webhook WhatsApp
app.post("/webhook", webhook);
app.post("/webhook/messages", webhook);

// Limpar sessões (admin)
app.get("/limpar-sessoes", clearAllSessions);
app.get("/limpaarsessao", clearAllSessions); // Compatibilidade

// Listar sessões (debug)
app.get("/sessoes", (req, res) => {
  const sessions = listSessions();
  res.json({
    count: sessions.length,
    sessions
  });
});

/* =====================================================
   INICIALIZAÇÃO
===================================================== */
app.listen(PORT, () => {
  console.log("======================================");
  console.log("🤖 AYSHA BOT - v2.0.0");
  console.log("======================================");
  console.log(`🚀 Servidor rodando na porta ${PORT}`);
  console.log(`📅 ${new Date().toLocaleString("pt-BR")}`);
  console.log("======================================");
});
