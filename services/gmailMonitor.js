/* =====================================================
   MONITOR DE GMAIL
   
   Busca e-mails com anexos PDF de boletos
===================================================== */

const { google } = require("googleapis");
const db = require("./db");
const { salvarPdf } = require("./pdfService");

/* =====================================================
   MONITORAR GMAIL DE UM USUÁRIO
===================================================== */
async function monitorarGmail(user) {
  // Validações
  if (!user?.id) {
    throw new Error("USER_INVALIDO");
  }

  if (!user.gmail_accessToken || !user.gmail_refreshToken) {
    throw new Error("TOKEN_GMAIL_INCOMPLETO");
  }

  console.log(`\n📧 MONITORANDO GMAIL | User ${user.id} | ${user.email}`);

  /* =====================================================
     VERIFICAR SE PRECISA RENOVAR TOKEN
  ===================================================== */
  let precisaRenovar = false;

  if (!user.gmail_lastSync) {
    precisaRenovar = true;
  } else {
    const lastSync = new Date(user.gmail_lastSync);
    const agora = new Date();
    const diffMinutos = (agora - lastSync) / 1000 / 60;

    // Renova a cada 50 minutos (token expira em 60)
    if (diffMinutos >= 50) {
      precisaRenovar = true;
    }
  }

  /* =====================================================
     CONFIGURAR OAUTH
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
     RENOVAR TOKEN SE NECESSÁRIO
  ===================================================== */
  if (precisaRenovar) {
    console.log("🔄 Renovando token Gmail...");

    try {
      const { credentials } = await auth.refreshAccessToken();

      await db.query(
        `
        UPDATE users
        SET gmail_accessToken = ?,
            gmail_lastSync = NOW()
        WHERE id = ?
        `,
        [credentials.access_token, user.id]
      );

      auth.setCredentials({
        access_token: credentials.access_token,
        refresh_token: user.gmail_refreshToken
      });

      console.log("✅ Token Gmail renovado");
    } catch (err) {
      console.error("❌ Erro ao renovar token:", err.message);
      throw new Error("FALHA_RENOVAR_TOKEN");
    }
  }

  /* =====================================================
     CONECTAR AO GMAIL
  ===================================================== */
  const gmail = google.gmail({ version: "v1", auth });

  // Teste de conexão
  try {
    const profile = await gmail.users.getProfile({ userId: "me" });
    console.log(`✅ Gmail conectado: ${profile.data.emailAddress}`);
  } catch (err) {
    console.error("❌ Falha ao conectar Gmail:", err.message);
    throw new Error("FALHA_CONEXAO_GMAIL");
  }

  /* =====================================================
     BUSCAR E-MAILS COM PDFs
  ===================================================== */
  const query = "has:attachment filename:pdf newer_than:30d (boleto OR fatura OR pagamento OR cobrança)";
  console.log(`🔍 Query: ${query}`);

  try {
    const res = await gmail.users.messages.list({
      userId: "me",
      q: query,
      maxResults: 20
    });

    const messages = res.data.messages || [];
    console.log(`📨 Mensagens encontradas: ${messages.length}`);

    let pdfsProcessados = 0;

    for (const msg of messages) {
      try {
        console.log(`📧 Processando: ${msg.id}`);

        const full = await gmail.users.messages.get({
          userId: "me",
          id: msg.id
        });

        const parts = full.data.payload?.parts || [];

        for (const part of parts) {
          // Verifica se é PDF
          if (!part.filename || !part.filename.toLowerCase().endsWith(".pdf")) {
            continue;
          }

          // Verifica se tem attachmentId
          if (!part.body?.attachmentId) {
            continue;
          }

          console.log(`📎 PDF encontrado: ${part.filename}`);

          // Baixa o anexo
          const attach = await gmail.users.messages.attachments.get({
            userId: "me",
            messageId: msg.id,
            id: part.body.attachmentId
          });

          // Salva e processa
          const result = await salvarPdf({
            userId: user.id,
            gmailMessageId: msg.id,
            nomeArquivo: part.filename,
            base64: attach.data.data
          });

          console.log(
            result.isEncrypted
              ? `🔐 PDF COM SENHA: ${part.filename}`
              : `📄 PDF PROCESSADO: ${part.filename}`
          );

          pdfsProcessados++;
        }
      } catch (msgErr) {
        console.error(`❌ Erro ao processar mensagem ${msg.id}:`, msgErr.message);
      }
    }

    console.log(`✅ Gmail monitorado | ${pdfsProcessados} PDFs processados`);

  } catch (err) {
    console.error("❌ Erro ao buscar mensagens:", err.message);
    throw err;
  }
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = { monitorarGmail };
