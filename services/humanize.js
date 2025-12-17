/* =====================================================
   HUMANIZADOR DE MENSAGENS
   
   Usa IA para reescrever mensagens de forma mais natural
===================================================== */

const { askAI } = require("./ai");

/* =====================================================
   HUMANIZAR MENSAGEM
===================================================== */
async function humanizeMessage(context, fallback) {
  if (!fallback) return "";

  try {
    const prompt = `
Você é uma atendente virtual simpática, educada e objetiva.
Reescreva a mensagem abaixo de forma mais humana e natural,
sem inventar informações e sem alterar o significado.

Mensagem original:
"${fallback}"

${context ? `Contexto adicional: ${context}` : ""}

Regras:
- Seja educada e amigável
- Seja clara e objetiva
- Use emojis com moderação (1-2 no máximo)
- Não invente dados que não estão na mensagem original
- Não faça perguntas desnecessárias
- Mantenha o mesmo comprimento aproximado
`.trim();

    const response = await askAI(prompt);
    return response || fallback;

  } catch (err) {
    console.error("❌ Erro ao humanizar:", err.message);
    return fallback;
  }
}

/* =====================================================
   GERAR SAUDAÇÃO PERSONALIZADA
===================================================== */
async function gerarSaudacao(userName) {
  const hora = new Date().getHours();
  let periodo = "dia";

  if (hora >= 5 && hora < 12) {
    periodo = "manhã";
  } else if (hora >= 12 && hora < 18) {
    periodo = "tarde";
  } else {
    periodo = "noite";
  }

  const saudacoes = [
    `Olá${userName ? `, ${userName}` : ""}! Boa ${periodo}! 💜`,
    `Oi${userName ? `, ${userName}` : ""}! Como posso ajudar? 💜`,
    `Olá${userName ? `, ${userName}` : ""}! Tudo bem? 💜`
  ];

  return saudacoes[Math.floor(Math.random() * saudacoes.length)];
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = { 
  humanizeMessage,
  gerarSaudacao
};
