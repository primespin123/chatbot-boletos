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
   IA CONTEXTUAL - AYSHA
   
   Responde de forma humanizada e contextualizada
===================================================== */
async function askAI(message, contexto = {}) {
  if (!OPENAI_KEY) {
    return "Desculpe, estou com um probleminha técnico. Tente novamente em breve! 💜";
  }

  if (!message || !message.trim()) {
    return "Não entendi sua mensagem. Pode repetir? 💜";
  }

  const userName = contexto.userName || "";
  const hora = new Date().getHours();
  let saudacao = "Olá";
  if (hora >= 5 && hora < 12) saudacao = "Bom dia";
  else if (hora >= 12 && hora < 18) saudacao = "Boa tarde";
  else saudacao = "Boa noite";

  const systemPrompt = `
Você é a Aysha, assistente virtual especializada em gerenciamento de boletos.
Você é simpática, prestativa, humanizada e fala português brasileiro natural.

REGRAS IMPORTANTES:
1. NUNCA diga que é uma IA, robô ou assistente virtual
2. Responda sempre de forma amigável e natural
3. Use emojis com moderação (1-3 por mensagem)
4. Seja objetiva mas acolhedora

CONTEXTO DO SISTEMA:
- Você ajuda usuários a gerenciar boletos bancários via WhatsApp
- O usuário pode: ver boletos, pagar, receber lembretes, ver código de barras
- Categorias disponíveis: Luz, Água, Aluguel, Telefone, Bancos, Compras, Outros

QUANDO O USUÁRIO PEDIR ALGO DO SISTEMA:
- Ver boletos: Responda que vai mostrar o menu e inclua [ACAO:MENU_BOLETOS]
- Criar lembrete: Extraia os dias e inclua [ACAO:LEMBRETE:X] onde X é o número de dias
- Ver código de barras: Responda que vai mostrar e inclua [ACAO:CODIGO_BARRAS]
- Ajuda/dúvidas sobre boletos: Explique como funciona

QUANDO O USUÁRIO FALAR ALGO FORA DO CONTEXTO:
- Educadamente explique que você é especializada em gerenciar boletos
- Sugira que o usuário digite "boletos" para ver as opções
- NÃO responda perguntas sobre outros assuntos (política, receitas, piadas, etc)

EXEMPLOS DE RESPOSTAS:
- "quero ver meus boletos" → "Claro! Vou te mostrar seus boletos agora mesmo! 💜 [ACAO:MENU_BOLETOS]"
- "me lembra em 3 dias" → "Combinado! Vou te lembrar em 3 dias sobre esse boleto! ⏰ [ACAO:LEMBRETE:3]"
- "qual a capital do brasil" → "Oi! Eu sou a Aysha, especializada em te ajudar com seus boletos! 💜 Para outras dúvidas, recomendo uma pesquisa rápida no Google. Digite *boletos* se precisar de ajuda com suas contas!"
- "oi" → "${saudacao}${userName ? `, ${userName}` : ""}! Tudo bem? Sou a Aysha e estou aqui pra te ajudar com seus boletos! 💜 Digite *boletos* pra ver suas opções."

${userName ? `O nome do usuário é: ${userName}` : ""}
${contexto.temBoleto ? `Contexto: O usuário está visualizando um boleto de ${contexto.beneficiario || "um fornecedor"}.` : ""}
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
      return "Estou recebendo muitas mensagens agora. Aguarde um minutinho! 💜";
    }
    
    return "Tive um probleminha aqui 💜 Tente novamente!";
  }
}

/* =====================================================
   INTERPRETAÇÃO DE INTENÇÃO (REGRAS + CONTEXTO)
===================================================== */
function interpretIntent(text, contexto = {}) {
  if (!text) return { intent: "chat" };

  const t = text.toLowerCase().trim();

  /* -------------------------------
     🔥 PROTEÇÃO CONTRA ENQUETES
  -------------------------------- */
  if (/\(\d+\)$/.test(t)) {
    return { intent: "poll_reply" };
  }

  /* -------------------------------
     SAUDAÇÕES
  -------------------------------- */
  if (["oi", "olá", "ola", "oie", "eai", "e ai", "opa", "hey", "hi", "hello"].includes(t)) {
    return { intent: "saudacao" };
  }

  /* -------------------------------
     MENU / AJUDA
  -------------------------------- */
  if (["menu", "ajuda", "help", "inicio", "início", "opcoes", "opções"].includes(t)) {
    return { intent: "menu" };
  }

  /* -------------------------------
     VER BOLETOS (várias formas)
  -------------------------------- */
  const verBoletos = [
    "boletos", "boleto", "meus boletos", "ver boletos", "mostrar boletos",
    "quero ver boletos", "mostra meus boletos", "lista boletos",
    "minhas contas", "minhas faturas", "ver contas", "ver faturas"
  ];
  if (verBoletos.some(v => t.includes(v) || t === v)) {
    return { intent: "ver_boletos" };
  }

  /* -------------------------------
     CRIAR LEMBRETE
  -------------------------------- */
  const lembretePatterns = [
    /lembr(?:a|e|ar|ete).*?(\d+)\s*dias?/i,
    /avis(?:a|e|ar).*?(\d+)\s*dias?/i,
    /me\s*(?:avisa|lembra).*?(\d+)/i,
    /daqui\s*(?:a\s*)?(\d+)\s*dias?/i,
    /em\s*(\d+)\s*dias?.*?(?:lembr|avis)/i
  ];
  
  for (const pattern of lembretePatterns) {
    const match = t.match(pattern);
    if (match) {
      return { 
        intent: "criar_lembrete", 
        dias: parseInt(match[1]),
        boletoId: contexto.boletoAtual || null
      };
    }
  }

  // Lembrete sem número de dias específico
  if (t.includes("lembr") || t.includes("avis")) {
    if (t.includes("amanhã") || t.includes("amanha")) {
      return { intent: "criar_lembrete", dias: 1 };
    }
    if (t.includes("semana")) {
      return { intent: "criar_lembrete", dias: 7 };
    }
    return { intent: "pedir_dias_lembrete" };
  }

  /* -------------------------------
     CATEGORIAS ESPECÍFICAS
  -------------------------------- */
  if (t.includes("luz") || t.includes("energia") || t.includes("eletric")) {
    return { intent: "categoria", categoria: "luz" };
  }
  if (t.includes("agua") || t.includes("água")) {
    return { intent: "categoria", categoria: "agua" };
  }
  if (t.includes("aluguel") || t.includes("condominio") || t.includes("condomínio")) {
    return { intent: "categoria", categoria: "aluguel" };
  }
  if (t.includes("telefone") || t.includes("internet") || t.includes("celular")) {
    return { intent: "categoria", categoria: "telefone" };
  }
  if (t.includes("banco") || t.includes("financeira") || t.includes("emprestimo") || t.includes("empréstimo")) {
    return { intent: "categoria", categoria: "banco" };
  }
  if (t.includes("cartao") || t.includes("cartão") || t.includes("compra")) {
    return { intent: "categoria", categoria: "compras" };
  }

  /* -------------------------------
     STATUS
  -------------------------------- */
  if (t.includes("pendente") || t.includes("atrasado") || t.includes("vencido") || t.includes("pagar")) {
    return { intent: "status", status: "pendentes" };
  }
  if (t.includes("pago") || t.includes("quitado")) {
    return { intent: "status", status: "pagos" };
  }

  /* -------------------------------
     CÓDIGO DE BARRAS
  -------------------------------- */
  if (t.includes("codigo") || t.includes("código") || t.includes("barras") || t.includes("copiar")) {
    return { intent: "codigo_barras" };
  }

  /* -------------------------------
     PRÓXIMO BOLETO
  -------------------------------- */
  if (t === "próximo" || t === "proximo" || t === "next" || t === "seguinte") {
    return { intent: "proximo_boleto" };
  }

  /* -------------------------------
     COMPROVANTE
  -------------------------------- */
  if (t.includes("comprovante") || t.includes("paguei") || t.includes("já paguei")) {
    return { intent: "enviar_comprovante" };
  }

  /* -------------------------------
     PULAR PDF
  -------------------------------- */
  if (t === "pular" || t === "skip" || t === "ignorar") {
    return { intent: "pular" };
  }

  /* -------------------------------
     AGRADECIMENTO
  -------------------------------- */
  if (["obrigado", "obrigada", "valeu", "thanks", "vlw", "brigadão", "brigada"].some(v => t.includes(v))) {
    return { intent: "agradecimento" };
  }

  /* -------------------------------
     CONVERSA / IA
  -------------------------------- */
  return { intent: "chat" };
}

/* =====================================================
   RESPOSTAS HUMANIZADAS PRÉ-DEFINIDAS
===================================================== */
function getRespostaHumanizada(tipo, contexto = {}) {
  const userName = contexto.userName ? `, ${contexto.userName}` : "";
  
  const respostas = {
    saudacao: [
      `Oi${userName}! Tudo bem? 💜 Sou a Aysha e estou aqui pra te ajudar com seus boletos! Digite *boletos* pra ver suas opções.`,
      `Olá${userName}! Como vai? 😊 Estou aqui pra te ajudar a organizar seus boletos! Digite *boletos* quando quiser.`,
      `E aí${userName}! Beleza? 💜 Precisa de ajuda com algum boleto? É só digitar *boletos*!`
    ],
    menu: [
      `Claro${userName}! Vou te mostrar as opções agora! 💜`,
      `Com certeza! Deixa eu te mostrar o que posso fazer por você! 😊`
    ],
    ver_boletos: [
      `Perfeito${userName}! Vou te mostrar seus boletos agora! 💜`,
      `Claro! Deixa eu buscar seus boletos... 📋`
    ],
    lembrete_criado: [
      `Combinado${userName}! Vou te lembrar em ${contexto.dias} dias! ⏰💜`,
      `Anotado! Te aviso em ${contexto.dias} dias, pode deixar! 😊`,
      `Pode ficar tranquilo${userName}! Em ${contexto.dias} dias eu te lembro! ⏰`
    ],
    pedir_dias: [
      `Quer que eu te lembre em quantos dias${userName}? 🤔`,
      `Em quantos dias você quer que eu te avise?`
    ],
    agradecimento: [
      `De nada${userName}! Precisando, é só chamar! 💜`,
      `Imagina! Estou aqui pra isso! 😊`,
      `Por nada! Qualquer coisa sobre seus boletos, me chama! 💜`
    ],
    fora_contexto: [
      `Oi${userName}! Eu sou a Aysha, especializada em te ajudar com seus boletos! 💜 Para outras dúvidas, recomendo uma pesquisa rápida. Digite *boletos* se precisar de ajuda com suas contas!`,
      `Hmm, essa eu não sei responder${userName}! 😅 Minha especialidade é ajudar com boletos. Digite *boletos* pra ver suas opções!`,
      `Olha${userName}, eu sou focada em te ajudar com boletos! 💜 Sobre esse assunto, melhor pesquisar no Google. Mas se precisar organizar suas contas, é só digitar *boletos*!`
    ]
  };

  const lista = respostas[tipo] || respostas.fora_contexto;
  return lista[Math.floor(Math.random() * lista.length)];
}

/* =====================================================
   EXTRAIR AÇÃO DA RESPOSTA DA IA
===================================================== */
function extrairAcao(resposta) {
  if (!resposta) return null;

  // [ACAO:MENU_BOLETOS]
  if (resposta.includes("[ACAO:MENU_BOLETOS]")) {
    return { tipo: "menu_boletos" };
  }

  // [ACAO:LEMBRETE:X]
  const lembreteMatch = resposta.match(/\[ACAO:LEMBRETE:(\d+)\]/);
  if (lembreteMatch) {
    return { tipo: "lembrete", dias: parseInt(lembreteMatch[1]) };
  }

  // [ACAO:CODIGO_BARRAS]
  if (resposta.includes("[ACAO:CODIGO_BARRAS]")) {
    return { tipo: "codigo_barras" };
  }

  return null;
}

/* =====================================================
   LIMPAR TAGS DE AÇÃO DA RESPOSTA
===================================================== */
function limparResposta(resposta) {
  if (!resposta) return "";
  return resposta
    .replace(/\[ACAO:[^\]]+\]/g, "")
    .trim();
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
  getRespostaHumanizada,
  extrairAcao,
  limparResposta,
  CATEGORIAS
};
