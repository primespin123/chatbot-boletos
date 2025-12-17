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
   ENVIAR MENU DE CATEGORIAS
===================================================== */
async function sendCategoryMenu(to) {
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
  sendCategoryMenu,
  normalize
};
