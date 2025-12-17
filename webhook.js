const axios = require("axios");

/* ================= WHAPI ================= */
const {
  sendText,
  sendBeneficiarioList,
  sendBoletoComBotoes
} = require("./services/whapi");

/* ================= BOLETOS ================= */
const {
  getBeneficiariosDoBanco,
  getBoletos,
  saveComprovante
} = require("./services/boletos");

/* ================= PDF COM SENHA ================= */
const {
  getPdfsComSenha,
  getPdfById,
  getBeneficiariosComPdfSenha
} = require("./services/pdfSenha");

/* ================= PROCESSADORES ================= */
const pdfUnlocker = require("./services/pdfUnlocker");

/* ================= SESSÃO / IA ================= */
const { getSession, setSession } = require("./services/sessions");
const { askAI } = require("./services/ai");
const db = require("./services/db");

/* ================= UTIL ================= */
function normalizeId(id) {
  if (!id) return null;
  return id.replace("ButtonsV3:", "").replace("ListV3:", "").trim();
}

function normalizarValor(valor) {
  if (!valor) return 0;

  if (typeof valor === "number") return valor;

  // Remove R$, espaços, pontos de milhar e troca vírgula por ponto
  const limpo = valor
    .toString()
    .replace(/[^\d,.-]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");

  const num = parseFloat(limpo);
  return isNaN(num) ? 0 : num;
}


function formatarBoletoCompleto(b) {
  return (
    `🧾 *Boleto*\n\n` +
    `🏦 *Beneficiário:* ${b.beneficiario}\n` +
    `👤 *Pagador:* ${b.pagador || "-"}\n` +
    `💰 *Valor:* R$ ${normalizarValor(b.valor).toLocaleString("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})}\n` +
    `📅 *Vencimento:* ${
      b.vencimento
        ? new Date(b.vencimento).toLocaleDateString("pt-BR")
        : "-"
    }\n` +
    `📌 *Status:* ${b.status}\n\n` +
    `📋 *Código de Barras:*\n${b.codigoBarras}`
  );
}

/* ================= WEBHOOK ================= */
module.exports = async (req, res) => {
  res.send("OK");

  const msg = req.body?.messages?.[0];
  if (!msg || msg.from_me) return;

  const from = msg.from;
  const text = (msg.text?.body || msg.body || "").trim();
  const sess = getSession(from) || {};
  const whatsappId = from.replace(/\D/g, "");

  console.log("🚨 MSG:", {
    type: msg.type,
    from,
    text,
    sess
  });

  /* =====================================================
     0️⃣ CONSULTA USUÁRIO NO BANCO
  ===================================================== */
  const [userRows] = await db.query(
    "SELECT id, nome FROM users WHERE whatsappId = ? LIMIT 1",
    [whatsappId]
  );

  /* =====================================================
     🔐 USUÁRIO NÃO EXISTE → CADASTRO
  ===================================================== */
  if (!userRows.length) {
    await sendText(
      from,
      "👋 Olá!\n\n" +
      "Identificamos que você ainda não possui cadastro em nosso sistema.\n\n" +
      "📝 Para continuar, faça seu cadastro pelo link abaixo:\n\n" +
      "👉 https://app.ayshaia.com/register\n\n" +
      "✅ Após concluir o cadastro, volte aqui e envie qualquer mensagem."
    );
    return;
  }

  /* =====================================================
     ✅ USUÁRIO EXISTE → GARANTE SESSÃO
  ===================================================== */
  const userDbId = userRows[0].id;

  setSession(from, {
    ...sess,
    userDbId,
    registrado: true
  });

  /* =====================================================
     1️⃣ RECEBER COMPROVANTE
  ===================================================== */
  if (sess.awaitingProofFor && msg.type === "image") {
    console.log("📸 Recebendo comprovante | Boleto:", sess.awaitingProofFor);

    await saveComprovante(
      sess.awaitingProofFor,
      msg.image.preview
    );

    await sendText(
      from,
      "✅ Comprovante recebido!\n💜 Boleto marcado como *PAGO*."
    );

    // mantém sessão limpa, mas preserva user
    setSession(from, {
      userDbId,
      registrado: true
    });

    return;
  }

  /* =====================================================
     2️⃣ MENU BOLETOS
  ===================================================== */
  if (text.toLowerCase() === "boletos") {
    await axios.post(
      "https://gate.whapi.cloud/messages/interactive",
      {
        to: whatsappId + "@s.whatsapp.net",
        type: "list",
        header: { text: "💜 Central de Boletos" },
        body: { text: "Escolha uma categoria:" },
        action: {
          list: {
            label: "Selecionar",
            sections: [
              {
                title: "Categorias",
                rows: [
                  { id: "CAT_com_senha", title: "🔐 Boletos com senha" },
                  { id: "CAT_atrasados", title: "⏰ Pendentes" },
                  { id: "CAT_pagos", title: "✅ Pagos" }
                ]
              }
            ]
          }
        }
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.WHAPI_TOKEN}`,
          "Content-Type": "application/json"
        }
      }
    );
    return;
  }

  /* =====================================================
     3️⃣ SELEÇÃO DE CATEGORIA
  ===================================================== */
  const categoryId = normalizeId(
    msg.interactive?.list_reply?.id ||
    msg.reply?.list_reply?.id
  );

  if (categoryId?.startsWith("CAT_")) {
    const categoria = categoryId.replace("CAT_", "");

    let beneficiarios = [];

    if (categoria === "com_senha") {
      beneficiarios = await getBeneficiariosComPdfSenha(userDbId);
    } else {
      beneficiarios = await getBeneficiariosDoBanco(
        userDbId,
        categoria
      );
    }

    if (!beneficiarios.length) {
      await sendText(from, "💜 Nenhum boleto encontrado.");
      return;
    }

    setSession(from, {
      userDbId,
      categoria,
      registrado: true
    });

    await sendBeneficiarioList(from, categoria, beneficiarios);
    return;
  }

  /* =====================================================
     4️⃣ SELEÇÃO DO BENEFICIÁRIO
  ===================================================== */
  const listId = normalizeId(
    msg.interactive?.list_reply?.id ||
    msg.reply?.list_reply?.id
  );

  console.log("🧪 LIST_ID RECEBIDO:", listId);
  if (listId?.startsWith("PDF_")) {
  const nomeArquivo = decodeURIComponent(
    listId.replace("PDF_", "")
  );

    const pdfs = await getPdfsComSenha(whatsappId);
  if (!pdfs.length) {
    await sendText(from, "🔐 Nenhum PDF com senha encontrado.");
    return;
  }

  const pdf = pdfs[0];

  setSession(from, {
    userDbId,
    awaitingPdfPasswordFor: pdf.id,
    registrado: true
  });

  await sendText(
    from,
    `🔐 *PDF com senha*\n\n📄 Arquivo: ${pdf.nomeArquivo}\n\n👉 Envie a *senha do PDF* para continuar ou digite *pular*.`
  );

  return;
}

/* =====================================================
     3️⃣ RECEBER SENHA OU PULAR
  ===================================================== */
  if (sess.awaitingPdfPasswordFor && text) {
    const pdfId = sess.awaitingPdfPasswordFor;
    const pdf = await getPdfById(pdfId, sess.userDbId);

    if (!pdf) {
      await sendText(from, "❌ PDF não encontrado.");
      setSession(from, {});
      return;
    }

    if (text.toLowerCase() === "pular") {
      await sendText(from, "⏭️ PDF pulado.");
      setSession(from, {});
      return;
    }

    try {
      await pdfUnlocker.processarPdfComSenha(
        pdf,
        text,
        sess.userDbId
      );

      await sendText(
        from,
        "✅ PDF desbloqueado e boleto processado com sucesso."
      );

      setSession(from, {});
      return;

    } catch (err) {
      if (err.message === "SENHA_INVALIDA") {
        await sendText(
          from,
          "❌ *Senha incorreta.*\n👉 Tente novamente ou digite *pular*."
        );
        return;
      }

      console.error("❌ ERRO PDF:", err.message);
      await sendText(
        from,
        "❌ Erro ao processar o PDF.\n👉 Tente outra senha ou digite *pular*."
      );
      return;
    }
  }

  if (listId?.startsWith("BEN_")) {
    const [, categoria, ...rest] = listId.split("_");
    const beneficiario = decodeURIComponent(rest.join("_"));

    console.log("🧪 BENEFICIARIO PARSEADO:", {
      userDbId,
      categoria,
      beneficiario
    });

    const boletos = await getBoletos(
      userDbId,
      beneficiario,
      categoria
    );

    if (!boletos.length) {
      await sendText(from, "💜 Nenhum boleto encontrado.");
      return;
    }

    setSession(from, {
      userDbId,
      boletos,
      boletoIndex: 0,
      registrado: true
    });

    const primeiro = boletos[0];

    await sendBoletoComBotoes(
      from,
      formatarBoletoCompleto(primeiro),
      primeiro.id,
      primeiro.status !== "pago"
    );

    return;
  }

  /* =====================================================
     5️⃣ BOTÕES
  ===================================================== */
  const buttonId = normalizeId(
    msg.interactive?.button_reply?.id ||
    msg.reply?.buttons_reply?.id
  );

  if (buttonId && sess.boletos) {

    if (buttonId === "BTN_NEXT") {
      const index = (sess.boletoIndex || 0) + 1;

      if (index >= sess.boletos.length) {
        await sendText(from, "✅ Último boleto.");
        return;
      }

      setSession(from, {
        ...sess,
        userDbId,
        boletoIndex: index
      });

      const b = sess.boletos[index];

      await sendBoletoComBotoes(
          from,
          formatarBoletoCompleto(b),
          b.id,
          b.status !== "pago"
        );

      return;
    }

    if (buttonId.startsWith("BTN_PROOF_")) {
      const boletoId = buttonId.replace("BTN_PROOF_", "");

      setSession(from, {
        ...sess,
        userDbId,
        awaitingProofFor: boletoId
      });

      await sendText(from, "📎 Envie a *foto do comprovante*.");
      return;
    }
  }

  /* =====================================================
     6️⃣ FALLBACK IA
  ===================================================== */
  const reply = await askAI(text);
  await sendText(from, reply);
};
