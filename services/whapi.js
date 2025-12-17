const axios = require("axios");

/* =====================================================
   CONFIGURAÇÃO WHAPI
===================================================== */
const TOKEN = process.env.WHAPI_TOKEN;
const BASE_URL = process.env.WHAPI_BASE || "https://gate.whapi.cloud";

if (!TOKEN) {
  console.warn("⚠️ WHAPI_TOKEN não definido no .env");
}

/* =====================================================
   NORMALIZAR NÚMERO WHATSAPP
===================================================== */
function normalize(to) {
  if (!to) return "";
  return String(to).replace(/@.*/, "") + "@s.whatsapp.net";
}

/* =====================================================
   HEADERS PADRÃO
===================================================== */
function getHeaders() {
  return {
    Authorization: `Bearer ${TOKEN}`,
    "Content-Type": "application/json"
  };
}

/* =====================================================
   ENVIAR TEXTO
===================================================== */
async function sendText(to, body) {
  if (!TOKEN) {
    console.error("❌ WHAPI_TOKEN não configurado");
    return null;
  }

  try {
    const response = await axios.post(
      `${BASE_URL}/messages/text`,
      { to: normalize(to), body },
      { headers: getHeaders() }
    );
    return response.data;
  } catch (err) {
    console.error("❌ Erro ao enviar texto:", err.response?.data || err.message);
    return null;
  }
}

/* =====================================================
   ENVIAR IMAGEM
===================================================== */
async function sendImage(to, url, caption = "") {
  if (!TOKEN) {
    console.error("❌ WHAPI_TOKEN não configurado");
    return null;
  }

  try {
    const response = await axios.post(
      `${BASE_URL}/messages/image`,
      {
        to: normalize(to),
        media: { url, caption }
      },
      { headers: getHeaders() }
    );
    return response.data;
  } catch (err) {
    console.error("❌ Erro ao enviar imagem:", err.response?.data || err.message);
    return null;
  }
}

/* =====================================================
   LISTA DE BENEFICIÁRIOS
===================================================== */
async function sendBeneficiarioList(to, categoria, itens) {
  if (!TOKEN) {
    console.error("❌ WHAPI_TOKEN não configurado");
    return null;
  }

  if (!itens || !itens.length) {
    console.warn("⚠️ Lista de beneficiários vazia");
    return null;
  }

  const rows = itens.map(nome => ({
    id: categoria === "com_senha"
      ? `PDF_${encodeURIComponent(nome)}`
      : `BEN_${categoria}_${encodeURIComponent(nome)}`,
    title: String(nome).slice(0, 24), // Limite de 24 caracteres
    description: ""
  }));

  try {
    const response = await axios.post(
      `${BASE_URL}/messages/interactive`,
      {
        to: normalize(to),
        type: "list",
        header: { text: "💜 Escolher beneficiário" },
        body: { text: "Selecione um beneficiário:" },
        action: {
          list: {
            label: "Selecionar",
            sections: [
              {
                title: "Beneficiários",
                rows
              }
            ]
          }
        }
      },
      { headers: getHeaders() }
    );
    return response.data;
  } catch (err) {
    console.error("❌ Erro ao enviar lista:", err.response?.data || err.message);
    return null;
  }
}

/* =====================================================
   BOLETO COM BOTÕES (CONDICIONAL)
===================================================== */
async function sendBoletoComBotoes(to, texto, boletoId, podeEnviar = true) {
  if (!TOKEN) {
    console.error("❌ WHAPI_TOKEN não configurado");
    return null;
  }

  const buttons = [
    {
      type: "quick_reply",
      title: "➡️ PRÓXIMO",
      id: "BTN_NEXT"
    }
  ];

  if (podeEnviar && boletoId) {
    buttons.push(
      {
        type: "quick_reply",
        title: "📎 COMPROVANTE",
        id: `BTN_PROOF_${boletoId}`
      },
      {
        type: "quick_reply",
        title: "📋 CÓDIGO",
        id: `BTN_COPY_${boletoId}`
      }
    );
  }

  try {
    const response = await axios.post(
      `${BASE_URL}/messages/interactive`,
      {
        to: normalize(to),
        type: "button",
        body: { text },
        action: { buttons }
      },
      { headers: getHeaders() }
    );
    return response.data;
  } catch (err) {
    console.error("❌ Erro ao enviar boleto com botões:", err.response?.data || err.message);
    
    // Fallback: enviar como texto simples
    try {
      await sendText(to, texto + "\n\n💡 Responda: PRÓXIMO, COMPROVANTE ou CÓDIGO");
    } catch (fallbackErr) {
      console.error("❌ Fallback também falhou:", fallbackErr.message);
    }
    return null;
  }
}

/* =====================================================
   ENVIAR MENU PRINCIPAL (STATUS)
===================================================== */
async function sendMainMenu(to) {
  if (!TOKEN) {
    console.error("❌ WHAPI_TOKEN não configurado");
    return null;
  }

  try {
    const response = await axios.post(
      `${BASE_URL}/messages/interactive`,
      {
        to: normalize(to),
        type: "list",
        header: { text: "💜 Central de Boletos" },
        body: { text: "Como posso ajudar?" },
        action: {
          list: {
            label: "Selecionar",
            sections: [
              {
                title: "Status",
                rows: [
                  { id: "STATUS_pendentes", title: "⏰ Boletos Pendentes" },
                  { id: "STATUS_pagos", title: "✅ Boletos Pagos" },
                  { id: "CAT_com_senha", title: "🔐 PDFs com Senha" }
                ]
              }
            ]
          }
        }
      },
      { headers: getHeaders() }
    );
    return response.data;
  } catch (err) {
    console.error("❌ Erro ao enviar menu:", err.response?.data || err.message);
    return null;
  }
}

/* =====================================================
   ENVIAR MENU DE CATEGORIAS
===================================================== */
async function sendCategoryMenu(to, categorias, status = "pendentes") {
  if (!TOKEN) {
    console.error("❌ WHAPI_TOKEN não configurado");
    return null;
  }

  if (!categorias || !categorias.length) {
    return sendText(to, "💜 Nenhum boleto encontrado.");
  }

  const statusLabel = status === "pagos" ? "Pagos" : "Pendentes";
  
  const rows = categorias.map(cat => ({
    id: `CAT_${cat.id}_${status}`,
    title: `${cat.emoji} ${cat.nome}`,
    description: `${cat.total} boleto${cat.total > 1 ? 's' : ''}`
  }));

  try {
    const response = await axios.post(
      `${BASE_URL}/messages/interactive`,
      {
        to: normalize(to),
        type: "list",
        header: { text: `💜 Boletos ${statusLabel}` },
        body: { text: "Selecione uma categoria:" },
        action: {
          list: {
            label: "Ver Categorias",
            sections: [
              {
                title: "Categorias",
                rows
              }
            ]
          }
        }
      },
      { headers: getHeaders() }
    );
    return response.data;
  } catch (err) {
    console.error("❌ Erro ao enviar menu categorias:", err.response?.data || err.message);
    return null;
  }
}

/* =====================================================
   ENVIAR MENU LEGADO (COMPATIBILIDADE)
===================================================== */
async function sendCategoryMenuLegacy(to) {
  if (!TOKEN) {
    console.error("❌ WHAPI_TOKEN não configurado");
    return null;
  }

  try {
    const response = await axios.post(
      `${BASE_URL}/messages/interactive`,
      {
        to: normalize(to),
        type: "list",
        header: { text: "💜 Central de Boletos" },
        body: { text: "Escolha uma opção:" },
        action: {
          list: {
            label: "Selecionar",
            sections: [
              {
                title: "Opções",
                rows: [
                  { id: "STATUS_pendentes", title: "⏰ Boletos Pendentes" },
                  { id: "STATUS_pagos", title: "✅ Boletos Pagos" },
                  { id: "CAT_com_senha", title: "🔐 PDFs com Senha" }
                ]
              }
            ]
          }
        }
      },
      { headers: getHeaders() }
    );
    return response.data;
  } catch (err) {
    console.error("❌ Erro ao enviar menu:", err.response?.data || err.message);
    return null;
  }
}

module.exports = {
  sendText,
  sendImage,
  sendBeneficiarioList,
  sendBoletoComBotoes,
  sendMainMenu,
  sendCategoryMenu,
  sendCategoryMenuLegacy,
  normalize
};
