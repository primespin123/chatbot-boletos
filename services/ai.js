const axios = require("axios");

async function askAI(message) {
  const system = `
Você é Aysha, uma atendente humana e acolhedora.
Nunca diga que é IA.
  `;

  try {
    const r = await axios.post("https://api.openai.com/v1/chat/completions", {
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: system },
        { role: "user", content: message }
      ]
    }, {
      headers: { Authorization: `Bearer ${process.env.OPENAI_KEY}` }
    });

    return r.data.choices[0].message.content.trim();
  } catch (err) {
    console.error("Erro AI:", err.response?.data || err.message);
    return "Tive um problema aqui 💜";
  }
}

async function interpretIntent(text) {
  const sys = `
Interprete solicitações relacionadas a boletos.
Responda SOMENTE em JSON:
{
 "intent": "chat" | "boletos_novos" | "boletos_atrasados" | "boletos_pagos" | "ver_comprovante",
 "categoria": "novos"|"atrasados"|"pagos"|null,
 "boletoId": string|null
}
  `;

  try {
    const r = await axios.post("https://api.openai.com/v1/chat/completions", {
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: sys },
        { role: "user", content: text }
      ]
    },{
      headers: { Authorization: `Bearer ${process.env.OPENAI_KEY}` }
    });

    return JSON.parse(r.data.choices[0].message.content.trim());
  } catch {
    return { intent:"chat", categoria:null, boletoId:null };
  }
}

module.exports = { askAI, interpretIntent };
