const OpenAI = require("openai");
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function extrairBoleto(base64Pdf) {
  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content:
          "Extraia os dados do boleto em JSON: beneficiario, valor, vencimento, codigoBarras, pagador"
      },
      {
        role: "user",
        content: [
          { type: "text", text: "Extraia os dados do boleto" },
          {
            type: "image_url",
            image_url: {
              url: `data:application/pdf;base64,${base64Pdf}`
            }
          }
        ]
      }
    ]
  });

  return JSON.parse(response.choices[0].message.content);
}

module.exports = { extrairBoleto };
