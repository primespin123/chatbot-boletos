/* =====================================================
   EXTRAÇÃO DE BOLETO VIA OPENAI (VISÃO)
   
   Usa GPT-4 Vision para extrair dados de imagens de boletos
===================================================== */

const OpenAI = require("openai");

/* =====================================================
   CONFIGURAÇÃO
===================================================== */
const client = new OpenAI({ 
  apiKey: process.env.OPENAI_KEY 
});

const OPENAI_MODEL = "gpt-4o-mini";

/* =====================================================
   EXTRAIR DADOS DE BOLETO (IMAGEM/PDF)
===================================================== */
async function extrairBoleto(base64Content, mimeType = "application/pdf") {
  if (!base64Content) {
    throw new Error("CONTEUDO_BASE64_OBRIGATORIO");
  }

  try {
    const response = await client.chat.completions.create({
      model: OPENAI_MODEL,
      messages: [
        {
          role: "system",
          content: `
Você é um extrator especializado em boletos bancários brasileiros.
Extraia os dados e responda APENAS em JSON válido.

Campos a extrair:
- beneficiario: Nome da empresa/pessoa que receberá o pagamento
- pagador: Nome de quem deve pagar
- valor: Valor numérico (ex: 150.00)
- vencimento: Data no formato DD/MM/YYYY
- codigoBarras: Código de barras ou linha digitável (apenas números)

Se não conseguir identificar como boleto, responda:
{"isBoleto": false}

Se for boleto válido:
{"isBoleto": true, "beneficiario": "...", "pagador": "...", "valor": "...", "vencimento": "...", "codigoBarras": "..."}
`.trim()
        },
        {
          role: "user",
          content: [
            { type: "text", text: "Extraia os dados do boleto desta imagem/documento:" },
            {
              type: "image_url",
              image_url: {
                url: `data:${mimeType};base64,${base64Content}`
              }
            }
          ]
        }
      ],
      max_tokens: 1000,
      temperature: 0
    });

    const content = response.choices[0].message.content
      .replace(/```json|```/g, "")
      .trim();

    return JSON.parse(content);

  } catch (err) {
    console.error("❌ Erro ao extrair boleto via visão:", err.message);
    throw err;
  }
}

/* =====================================================
   EXTRAIR DADOS DE BOLETO (TEXTO)
===================================================== */
async function extrairBoletoTexto(texto) {
  if (!texto) {
    throw new Error("TEXTO_OBRIGATORIO");
  }

  try {
    const response = await client.chat.completions.create({
      model: OPENAI_MODEL,
      messages: [
        {
          role: "system",
          content: `
Você é um extrator especializado em boletos bancários brasileiros.
Analise o texto e extraia os dados do boleto.
Responda APENAS em JSON válido.

Se não for um boleto válido:
{"isBoleto": false}

Se for boleto válido:
{
  "isBoleto": true,
  "beneficiario": "Nome de quem recebe",
  "pagador": "Nome de quem paga",
  "valor": "valor numérico",
  "vencimento": "DD/MM/YYYY",
  "codigoBarras": "apenas números"
}
`.trim()
        },
        {
          role: "user",
          content: texto.slice(0, 12000)
        }
      ],
      max_tokens: 500,
      temperature: 0
    });

    const content = response.choices[0].message.content
      .replace(/```json|```/g, "")
      .trim();

    return JSON.parse(content);

  } catch (err) {
    console.error("❌ Erro ao extrair boleto de texto:", err.message);
    throw err;
  }
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = { 
  extrairBoleto,
  extrairBoletoTexto
};
