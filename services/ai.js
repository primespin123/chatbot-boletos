const axios = require("axios");

/* =====================================================
   IA APENAS PARA CONVERSA HUMANA
===================================================== */
async function askAI(message) {
  const system = `
Você é Aysha, uma assistente simpática, humana e educada.
Responda sempre em português.
Nunca responda em JSON.
Nunca explique código.
Nunca tente adivinhar intenções técnicas.
Seja direta, clara e amigável.
  `;

  try {
    const r = await axios.post(
      "https://api.openai.com/v1/chat/completions",
      {
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: system },
          { role: "user", content: message }
        ]
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_KEY}`,
          "Content-Type": "application/json"
        }
      }
    );

    return r.data.choices[0].message.content.trim();
  } catch (err) {
    console.error("Erro IA:", err.response?.data || err.message);
    return "Tive um probleminha aqui 💜";
  }
}

/* =====================================================
   INTERPRETAÇÃO DE INTENÇÃO (REGRA > IA)
===================================================== */
function interpretIntent(text) {
  if (!text) return { intent: "chat" };

  const t = text.toLowerCase().trim();

  /* -------------------------------
     🔥 PROTEÇÃO CONTRA ENQUETES
     (texto automático do WhatsApp)
  -------------------------------- */
  if (/\(\d+\)$/.test(t)) {
    // Ex: "Empresa XYZ (2)"
    return { intent: "poll_reply" };
  }

  /* -------------------------------
     BOLETOS (GENÉRICO)
  -------------------------------- */
  if (t.includes("boleto")) {
    return { intent: "boletos" };
  }

  /* -------------------------------
     CATEGORIAS
  -------------------------------- */
  if (t.includes("novo")) {
    return { intent: "boletos_novos" };
  }

  if (t.includes("pendente") || t.includes("atrasado")) {
    return { intent: "boletos_atrasados" };
  }

  if (t.includes("pago")) {
    return { intent: "boletos_pagos" };
  }

  /* -------------------------------
     COMPROVANTE
  -------------------------------- */
  if (t.includes("comprovante")) {
    const match = t.match(/\d+/);
    return {
      intent: "ver_comprovante",
      boletoId: match ? match[0] : null
    };
  }

  /* -------------------------------
     CONVERSA NORMAL
  -------------------------------- */
  return { intent: "chat" };
}

module.exports = { askAI, interpretIntent };
