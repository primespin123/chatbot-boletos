const { google } = require("googleapis");
const db = require("./db");
const { salvarPdf } = require("./pdfService");

/* =====================================================
   MONITORAR GMAIL (TOKEN RENOVA SÓ QUANDO NECESSÁRIO)
===================================================== */
async function monitorarGmail(user) {
  if (!user || !user.id) {
    throw new Error("USER_INVALIDO_NO_MONITOR_GMAIL");
  }

  console.log("\n==============================");
  console.log("📩 INICIANDO MONITORAMENTO GMAIL");
  console.log("👤 USER ID:", user.id);
  console.log("📧 EMAIL:", user.email);
  console.log("==============================");

  if (!user.gmail_accessToken || !user.gmail_refreshToken) {
    throw new Error("TOKEN_GMAIL_INCOMPLETO");
  }

  /* =====================================================
     ⏱️ VERIFICA SE TOKEN PRECISA SER RENOVADO
  ===================================================== */
  let precisaRenovar = false;

  if (!user.gmail_lastSync) {
    precisaRenovar = true;
  } else {
    const last = new Date(user.gmail_lastSync);
    const agora = new Date();
    const diffMin = (agora - last) / 1000 / 60;

    if (diffMin >= 50) {
      precisaRenovar = true;
    }
  }

  /* =====================================================
     🔐 CONFIGURA OAUTH
  ===================================================== */
  const auth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  auth.setCredentials({
    access_token: user.gmail_accessToken,
    refresh_token: user.gmail_refreshToken
  });

  /* =====================================================
     🔄 RENOVA TOKEN SOMENTE SE NECESSÁRIO
  ===================================================== */
  if (precisaRenovar) {
    console.log("🔄 Renovando token Gmail...");

    const { credentials } = await auth.refreshAccessToken();

    await db.query(
      `
      UPDATE users
      SET gmail_accessToken = ?, gmail_lastSync = NOW()
      WHERE id = ?
      `,
      [credentials.access_token, user.id]
    );

    auth.setCredentials({
      access_token: credentials.access_token,
      refresh_token: user.gmail_refreshToken
    });

    console.log("✅ Token Gmail renovado e salvo");
  } else {
    console.log("⏳ Token Gmail ainda válido — não renovado");
  }

  /* =====================================================
     📧 CLIENT GMAIL
  ===================================================== */
  const gmail = google.gmail({ version: "v1", auth });

  // Teste de conexão
  const profile = await gmail.users.getProfile({ userId: "me" });
  console.log("✅ Gmail conectado:", profile.data.emailAddress);

  /* =====================================================
     🔍 BUSCA PDFs
  ===================================================== */
  const query =
    "has:attachment filename:pdf newer_than:30d (boleto OR fatura OR pagamento)";
  console.log("🔍 Query Gmail:", query);

  const res = await gmail.users.messages.list({
    userId: "me",
    q: query,
    maxResults: 20
  });

  const messages = res.data.messages || [];
  console.log("📨 Mensagens encontradas:", messages.length);

  for (const msg of messages) {
    console.log("📧 Processando mensagem:", msg.id);

    const full = await gmail.users.messages.get({
      userId: "me",
      id: msg.id
    });

    const parts = full.data.payload.parts || [];

    for (const part of parts) {
      if (!part.filename || !part.filename.toLowerCase().endsWith(".pdf")) {
        continue;
      }

      console.log("📎 PDF encontrado:", part.filename);

      const attach = await gmail.users.messages.attachments.get({
        userId: "me",
        messageId: msg.id,
        id: part.body.attachmentId
      });

      const result = await salvarPdf({
        userId: user.id,
        gmailMessageId: msg.id,
        nomeArquivo: part.filename,
        base64: attach.data.data
      });

      console.log(
        result?.isEncrypted
          ? "🔐 PDF COM SENHA"
          : "📄 PDF SEM SENHA"
      );
    }
  }

  console.log("✅ MONITORAMENTO GMAIL FINALIZADO");
}

module.exports = { monitorarGmail };
