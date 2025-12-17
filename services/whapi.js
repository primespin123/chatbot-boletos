const axios = require("axios");
const TOKEN = process.env.WHAPI_TOKEN;

function normalize(to) {
  return String(to).replace(/@.*/, "") + "@s.whatsapp.net";
}

async function sendText(to, body) {
  await axios.post(
    "https://gate.whapi.cloud/messages/text",
    { to: normalize(to), body },
    { headers: { Authorization: `Bearer ${TOKEN}` } }
  );
}

async function sendImage(to, url, caption = "") {
  await axios.post(
    "https://gate.whapi.cloud/messages/image",
    {
      to: normalize(to),
      media: { url, caption }
    },
    { headers: { Authorization: `Bearer ${TOKEN}` } }
  );
}

/* ===============================
   LISTA DE BENEFICIÁRIOS
================================ */
async function sendBeneficiarioList(to, categoria, itens) {
  const rows = itens.map(nome => ({
    id:
      categoria === "com_senha"
        ? `PDF_${encodeURIComponent(nome)}`
        : `BEN_${categoria}_${encodeURIComponent(nome)}`,
    title: nome
  }));

  await axios.post(
  "https://gate.whapi.cloud/messages/interactive",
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
            rows // aqui deve ser um array de objetos [{id, title, description}]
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
}

/* ===============================
   BOLETO COM BOTÕES (CONDICIONAL)
================================ */
async function sendBoletoComBotoes(to, texto, boletoId, podeEnviar = true) {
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
        title: "📎 ENVIAR COMPROVANTE",
        id: `BTN_PROOF_${boletoId}`
      },
      {
        type: "quick_reply",
        title: "📋 COPIAR CÓDIGO",
        id: `BTN_COPY_${boletoId}`
      }
    );
  }

  await axios.post(
    "https://gate.whapi.cloud/messages/interactive",
    {
      to: normalize(to),
      type: "button",
      body: { text: texto },
      action: { buttons }
    },
    {
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json"
      }
    }
  );
}

module.exports = {
  sendText,
  sendImage,
  sendBeneficiarioList,
  sendBoletoComBotoes
};
