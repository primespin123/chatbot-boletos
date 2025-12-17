const axios = require("axios");

/* =====================================================
   CONFIGURAÇÃO
===================================================== */
const OPENAI_KEY = process.env.OPENAI_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const OPENAI_MAX_TOKENS = parseInt(process.env.OPENAI_MAX_TOKENS) || 800;
const OPENAI_TIMEOUT = parseInt(process.env.OPENAI_TIMEOUT_MS) || 30000;

if (!OPENAI_KEY) {
  console.warn("⚠️ OPENAI_KEY não definida no .env");
}

/* =====================================================
   IA PARA CONVERSA HUMANA
===================================================== */
async function askAI(message) {
  if (!OPENAI_KEY) {
    return "Desculpe, estou com um probleminha técnico. Tente novamente em breve! 💜";
  }

  if (!message || !message.trim()) {
    return "Não entendi sua mensagem. Pode repetir? 💜";
  }

  const systemPrompt = `
Você é Aysha, uma assistente virtual simpática, humana e educada.

Regras:
- Responda sempre em português brasileiro
- Seja direta, clara e amigável
- Use emojis com moderação
- Nunca responda em JSON ou código
- Nunca diga que é uma IA ou robô
- Nunca tente adivinhar intenções técnicas
- Se não souber algo, seja honesta

Contexto: Você ajuda usuários a gerenciar boletos bancários via WhatsApp.
Comandos disponíveis: "boletos" (ver boletos), "menu" (ver opções)
`.trim();

  try {
    const response = await axios.post(
      "https://api.openai.com/v1/chat/completions",
      {
        model: OPENAI_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: message }
        ],
        max_tokens: OPENAI_MAX_TOKENS,
        temperature: 0.7
      },
      {
        headers: {
          Authorization: `Bearer ${OPENAI_KEY}`,
          "Content-Type": "application/json"
        },
        timeout: OPENAI_TIMEOUT
      }
    );

    const reply = response.data?.choices?.[0]?.message?.content?.trim();
    return reply || "Tive um probleminha aqui 💜 Tente novamente!";
    
  } catch (err) {
    console.error("❌ Erro IA:", err.response?.data || err.message);
    
    if (err.response?.status === 429) {
      return "Estou recebendo muitas mensagens agora. Aguarde um momento! 💜";
    }
    
    return "Tive um probleminha aqui 💜 Tente novamente!";
  }
}

/* =====================================================
   INTERPRETAÇÃO DE INTENÇÃO (REGRA > IA)
   
   Detecta intenção do usuário por palavras-chave
   Mais rápido e confiável que usar IA para isso
===================================================== */
function interpretIntent(text) {
  if (!text) return { intent: "chat" };

  const t = text.toLowerCase().trim();

  /* -------------------------------
     🔥 PROTEÇÃO CONTRA ENQUETES
     (texto automático do WhatsApp)
  -------------------------------- */
  if (/\(\d+\)$/.test(t)) {
    return { intent: "poll_reply" };
  }

  /* -------------------------------
     MENU / AJUDA
  -------------------------------- */
  if (["menu", "ajuda", "inicio", "início", "oi", "olá", "ola"].includes(t)) {
    return { intent: "menu" };
  }

  /* -------------------------------
     BOLETOS (GENÉRICO)
  -------------------------------- */
  if (t === "boletos" || t === "boleto" || t.includes("meus boletos")) {
    return { intent: "boletos" };
  }

  /* -------------------------------
     CATEGORIAS ESPECÍFICAS
  -------------------------------- */
  if (t.includes("novo")) {
    return { intent: "boletos_novos", categoria: "novos" };
  }

  if (t.includes("pendente") || t.includes("atrasado") || t.includes("vencido")) {
    return { intent: "boletos_atrasados", categoria: "atrasados" };
  }

  if (t.includes("pago")) {
    return { intent: "boletos_pagos", categoria: "pagos" };
  }

  if (t.includes("senha") || t.includes("protegido")) {
    return { intent: "boletos_com_senha", categoria: "com_senha" };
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
     PRÓXIMO BOLETO
  -------------------------------- */
  if (t === "próximo" || t === "proximo" || t === "next") {
    return { intent: "proximo_boleto" };
  }

  /* -------------------------------
     CÓDIGO DE BARRAS
  -------------------------------- */
  if (t.includes("código") || t.includes("codigo") || t.includes("barras")) {
    return { intent: "copiar_codigo" };
  }

  /* -------------------------------
     PULAR PDF
  -------------------------------- */
  if (t === "pular" || t === "skip") {
    return { intent: "pular_pdf" };
  }

  /* -------------------------------
     CONVERSA NORMAL
  -------------------------------- */
  return { intent: "chat" };
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = { 
  askAI, 
  interpretIntent 
};
