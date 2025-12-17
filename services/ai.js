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
   CATEGORIZAÇÃO AUTOMÁTICA DE BOLETOS
===================================================== */
function categorizarBoleto(beneficiario) {
  if (!beneficiario) return "outros";
  
  const b = beneficiario.toLowerCase();
  
  // Luz / Energia
  const luz = ['cpfl', 'copel', 'cemig', 'enel', 'light', 'energisa', 'celesc', 'coelba', 'elektro', 'equatorial', 'neoenergia', 'celpe', 'cosern', 'energi', 'eletro', 'energia', 'bandeirante'];
  if (luz.some(p => b.includes(p))) return "luz";
  
  // Água / Saneamento
  const agua = ['sabesp', 'copasa', 'sanepar', 'cedae', 'cagece', 'embasa', 'compesa', 'caern', 'aguas', 'saneamento', 'dae', 'dmae', 'sanasa', 'corsan', 'casan', 'caesa'];
  if (agua.some(p => b.includes(p))) return "agua";
  
  // Telefone / Internet
  const telefone = ['vivo', 'claro', 'tim', 'oi telecom', 'net servicos', 'sky', 'nextel', 'algar', 'sercomtel', 'telefonica', 'telecom', 'internet', 'fibra', 'banda larga'];
  if (telefone.some(p => b.includes(p))) return "telefone";
  
  // Aluguel / Imobiliário
  const aluguel = ['imobili', 'aluguel', 'condominio', 'condomi', 'administrador', 'locacao', 'locação', 'imóvel', 'imovel', 'residencial'];
  if (aluguel.some(p => b.includes(p))) return "aluguel";
  
  // Bancos / Financeiras
  const banco = ['banco', 'bradesco', 'itau', 'itaú', 'santander', 'caixa econ', 'sicoob', 'sicredi', 'nubank', 'inter', 'c6 bank', 'financ', 'credito', 'crédito', 'emprestimo', 'empréstimo', 'bv financ', 'pan', 'bmg', 'safra', 'original'];
  if (banco.some(p => b.includes(p))) return "banco";
  
  // Compras / Cartões
  const compras = ['magazine', 'magalu', 'americanas', 'casas bahia', 'ponto frio', 'carrefour', 'extra', 'mercado', 'amazon', 'shopee', 'cartao', 'cartão', 'visa', 'mastercard', 'elo', 'hipercard', 'lojas', 'varejo'];
  if (compras.some(p => b.includes(p))) return "compras";
  
  return "outros";
}

/* =====================================================
   LABELS DAS CATEGORIAS
===================================================== */
const CATEGORIAS = {
  luz: { emoji: "💡", nome: "Luz / Energia" },
  agua: { emoji: "💧", nome: "Água" },
  aluguel: { emoji: "🏠", nome: "Aluguel" },
  telefone: { emoji: "📱", nome: "Telefone / Internet" },
  banco: { emoji: "🏦", nome: "Bancos / Financeiras" },
  compras: { emoji: "🛒", nome: "Compras / Cartões" },
  outros: { emoji: "📋", nome: "Outros" }
};

function getCategoriaLabel(categoria) {
  const cat = CATEGORIAS[categoria] || CATEGORIAS.outros;
  return `${cat.emoji} ${cat.nome}`;
}

function getCategoriasDisponiveis() {
  return Object.entries(CATEGORIAS).map(([key, val]) => ({
    id: key,
    emoji: val.emoji,
    nome: val.nome,
    label: `${val.emoji} ${val.nome}`
  }));
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = { 
  askAI, 
  interpretIntent,
  categorizarBoleto,
  getCategoriaLabel,
  getCategoriasDisponiveis,
  CATEGORIAS
};
