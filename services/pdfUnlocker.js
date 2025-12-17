/* =====================================================
   DESBLOQUEADOR DE PDF COM SENHA
   
   Processa PDFs protegidos após usuário fornecer senha
===================================================== */

const fs = require("fs");
const db = require("./db");
const { pdfjsLib } = require("./pdfSetup");
const OpenAI = require("openai");
const { categorizarBoleto } = require("./ai");

/* =====================================================
   CONFIGURAÇÃO OPENAI
===================================================== */
const openai = new OpenAI({
  apiKey: process.env.OPENAI_KEY
});

const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

/* =====================================================
   UTILITÁRIOS
===================================================== */
function normalizarDataMysql(data) {
  if (!data || !data.includes("/")) return null;
  
  const parts = data.split("/");
  if (parts.length !== 3) return null;
  
  const [d, m, y] = parts;
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/* =====================================================
   EXTRAIR TEXTO COM SENHA
===================================================== */
async function extrairTextoPdfComSenha(filePath, senha) {
  if (!fs.existsSync(filePath)) {
    throw new Error("ARQUIVO_PDF_NAO_EXISTE");
  }

  const buffer = new Uint8Array(fs.readFileSync(filePath));

  const pdf = await pdfjsLib.getDocument({
    data: buffer,
    password: senha
  }).promise;

  let texto = "";

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    texto += content.items.map(item => item.str).join(" ") + "\n";
  }

  return texto;
}

/* =====================================================
   PROCESSAR PDF COM SENHA (VIA WHATSAPP)
===================================================== */
async function processarPdfComSenha(pdf, senha, userId) {
  console.log(`🔓 Processando PDF com senha | PDF ${pdf.id}`);

  // Validações
  if (!pdf || !pdf.path) {
    throw new Error("PDF_INVALIDO");
  }

  if (!fs.existsSync(pdf.path)) {
    throw new Error("ARQUIVO_PDF_NAO_EXISTE");
  }

  // Tenta extrair texto com a senha
  let texto;
  try {
    texto = await extrairTextoPdfComSenha(pdf.path, senha);
  } catch (err) {
    console.error("❌ Senha incorreta ou PDF inválido:", err.message);
    throw new Error("SENHA_INVALIDA");
  }

  // Extrai dados com IA
  const prompt = `
Extraia dados de um boleto bancário brasileiro.
Responda APENAS JSON válido.

Campos obrigatórios:
- beneficiario: Nome da empresa/pessoa que receberá
- pagador: Nome de quem deve pagar
- codigoBarras: Código de barras ou linha digitável (apenas números, 44-48 dígitos)
- valor: Valor numérico (ex: 150.00)
- vencimento: Data no formato DD/MM/YYYY
- categoria: luz|agua|aluguel|telefone|banco|compras|outros

Regras para categoria:
- luz: contas de energia elétrica
- agua: contas de água/saneamento
- aluguel: aluguel, condomínio
- telefone: telefone, internet, TV
- banco: bancos, financeiras
- compras: lojas, cartões
- outros: quando não se encaixar

Se não for um boleto válido, responda: {"isBoleto": false}

Texto do PDF:
${texto.slice(0, 12000)}
`.trim();

  const response = await openai.chat.completions.create({
    model: OPENAI_MODEL,
    messages: [{ role: "user", content: prompt }],
    temperature: 0
  });

  const content = response.choices[0].message.content
    .replace(/```json|```/g, "")
    .trim();

  const json = JSON.parse(content);

  // Validação do resultado
  if (json.isBoleto === false || !json.codigoBarras) {
    console.log("📄 Não é um boleto válido ou código não encontrado");
    await db.query(
      "UPDATE pdf SET processed = 1, ignored = 1 WHERE id = ?",
      [pdf.id]
    );
    throw new Error("CODIGO_BARRAS_NAO_ENCONTRADO");
  }

  // Verifica duplicação
  const [dup] = await db.query(
    `
    SELECT id
    FROM boletos
    WHERE userId = ?
      AND codigoBarras = ?
    LIMIT 1
    `,
    [userId, json.codigoBarras]
  );

  if (dup.length) {
    console.log("🔄 Boleto já existe, ignorando duplicação");
    await db.query(
      "UPDATE pdf SET processed = 1, senha = ? WHERE id = ?",
      [senha, pdf.id]
    );
    return { duplicado: true, codigoBarras: json.codigoBarras };
  }

  // Determina categoria (IA ou fallback por palavras-chave)
  const categoria = json.categoria || categorizarBoleto(json.beneficiario);

  // Insere novo boleto
  await db.query(
    `
    INSERT INTO boletos
    (userId, beneficiario, pagador, codigoBarras, valor, vencimento, status, categoria, pdfId)
    VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?, ?)
    `,
    [
      userId,
      json.beneficiario || "-",
      json.pagador || "-",
      json.codigoBarras,
      json.valor || "0",
      normalizarDataMysql(json.vencimento),
      categoria,
      pdf.id
    ]
  );

  console.log(`✅ Boleto criado: ${json.beneficiario} - ${json.codigoBarras} [${categoria}]`);

  // Marca PDF como processado
  await db.query(
    `
    UPDATE pdf
    SET isEncrypted = 0,
        processed = 1,
        senha = ?
    WHERE id = ?
    `,
    [senha, pdf.id]
  );

  console.log(`🔓 PDF ${pdf.id} desbloqueado e processado`);

  return {
    sucesso: true,
    beneficiario: json.beneficiario,
    codigoBarras: json.codigoBarras
  };
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = {
  processarPdfComSenha,
  extrairTextoPdfComSenha
};
