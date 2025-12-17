const { askAI } = require("./ai");

/**
 * Gera uma resposta humanizada com IA,
 * mantendo o contexto e sem inventar dados.
 */
async function humanizeMessage(context, fallback) {
  try {
    const prompt = `
Você é uma atendente virtual simpática, educada e objetiva.
Reescreva a mensagem abaixo de forma mais humana e natural,
sem inventar informações e sem alterar o significado.

Mensagem base:
"${fallback}"

Contexto:
${context}

Regras:
- Seja educada
- Seja clara
- Use emojis com moderação
- Não invente dados
- Não faça perguntas desnecessárias
`;

    const response = await askAI(prompt);
    return response || fallback;
  } catch (err) {
    return fallback; // segurança total
  }
}

module.exports = { humanizeMessage };
