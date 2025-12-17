/* =====================================================
   WEBHOOK - HANDLER PRINCIPAL DO WHATSAPP
   
   Processa mensagens recebidas via WHAPI
===================================================== */

const {
  sendText,
  sendBeneficiarioList,
  sendBoletoComBotoes,
  sendMainMenu,
  sendCategoryMenu
} = require("./services/whapi");

const {
  getBeneficiariosDoBanco,
  getBoletos,
  saveComprovante,
  getBoletoById,
  getCategoriasComContagem,
  getBeneficiariosPorCategoria,
  getBoletosPorCategoria
} = require("./services/boletos");

const {
  getPdfsComSenha,
  getPdfById,
  getBeneficiariosComPdfSenha
} = require("./services/pdfSenha");

const pdfUnlocker = require("./services/pdfUnlocker");
const { getSession, setSession, clearSession } = require("./services/sessions");
const { 
  askAI, 
  interpretIntent, 
  getCategoriaLabel, 
  getRespostaHumanizada,
  extrairAcao,
  limparResposta,
  CATEGORIAS 
} = require("./services/ai");
const { criarLembrete } = require("./services/lembretes");
const db = require("./services/db");

/* =====================================================
   UTILITÁRIOS
===================================================== */
function normalizeId(id) {
  if (!id) return null;
  return id.replace("ButtonsV3:", "").replace("ListV3:", "").trim();
}

function normalizarValor(valor) {
  if (!valor) return 0;
  if (typeof valor === "number") return valor;

  const limpo = valor
    .toString()
    .replace(/[^\d,.-]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");

  const num = parseFloat(limpo);
  return isNaN(num) ? 0 : num;
}

function formatarBoletoCompleto(b) {
  const valor = normalizarValor(b.valor).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const vencimento = b.vencimento
    ? new Date(b.vencimento).toLocaleDateString("pt-BR")
    : "-";

  // Adiciona label da categoria
  const categoriaLabel = getCategoriaLabel(b.categoria);

  return (
    `🧾 *Boleto*\n\n` +
    `📁 *Categoria:* ${categoriaLabel}\n` +
    `🏦 *Beneficiário:* ${b.beneficiario || "-"}\n` +
    `👤 *Pagador:* ${b.pagador || "-"}\n` +
    `💰 *Valor:* R$ ${valor}\n` +
    `📅 *Vencimento:* ${vencimento}\n` +
    `📌 *Status:* ${b.status || "pendente"}\n\n` +
    `📋 *Código de Barras:*\n${b.codigoBarras || "-"}`
  );
}

/* =====================================================
   WEBHOOK HANDLER PRINCIPAL
===================================================== */
module.exports = async (req, res) => {
  // Responde imediatamente ao WHAPI
  res.send("OK");

  try {
    const msg = req.body?.messages?.[0];
    
    // Validações básicas
    if (!msg) return;
    if (msg.from_me) return;

    const from = msg.from;
    const text = (msg.text?.body || msg.body || "").trim();
    const sess = getSession(from) || {};
    const whatsappId = from.replace(/\D/g, "");

    console.log("📨 MSG:", { type: msg.type, from, text: text.slice(0, 50) });

    /* =====================================================
       0️⃣ CONSULTA USUÁRIO NO BANCO
    ===================================================== */
    const [userRows] = await db.query(
      "SELECT id, nome FROM users WHERE whatsappId = ? LIMIT 1",
      [whatsappId]
    );

    /* =====================================================
       🔐 USUÁRIO NÃO CADASTRADO
    ===================================================== */
    if (!userRows.length) {
      await sendText(
        from,
        "👋 Olá!\n\n" +
        "Identificamos que você ainda não possui cadastro em nosso sistema.\n\n" +
        "📝 Para continuar, faça seu cadastro pelo link abaixo:\n\n" +
        "👉 https://app.ayshaia.com/register\n\n" +
        "✅ Após concluir o cadastro, volte aqui e envie qualquer mensagem."
      );
      return;
    }

    const userDbId = userRows[0].id;
    const userName = userRows[0].nome || "Usuário";

    // Atualiza sessão com dados do usuário
    setSession(from, {
      ...sess,
      userDbId,
      userName,
      registrado: true
    });

    /* =====================================================
       1️⃣ RECEBER COMPROVANTE (IMAGEM)
    ===================================================== */
    if (sess.awaitingProofFor && msg.type === "image") {
      console.log("📸 Recebendo comprovante | Boleto:", sess.awaitingProofFor);

      const success = await saveComprovante(
        sess.awaitingProofFor,
        msg.image?.preview || msg.image?.url || ""
      );

      if (success) {
        await sendText(from, "✅ Comprovante recebido!\n💜 Boleto marcado como *PAGO*.");
      } else {
        await sendText(from, "❌ Erro ao salvar comprovante. Tente novamente.");
      }

      // Limpa sessão mantendo dados do usuário
      setSession(from, { userDbId, userName, registrado: true });
      return;
    }

    /* =====================================================
       2️⃣ MENU DE BOLETOS
    ===================================================== */
    if (text.toLowerCase() === "boletos" || text.toLowerCase() === "menu") {
      await sendMainMenu(from);
      return;
    }

    /* =====================================================
       3️⃣ SELEÇÃO DE STATUS (PENDENTES/PAGOS)
    ===================================================== */
    const listReplyId = normalizeId(
      msg.interactive?.list_reply?.id ||
      msg.reply?.list_reply?.id
    );

    // Seleção de status (pendentes ou pagos)
    if (listReplyId?.startsWith("STATUS_")) {
      const status = listReplyId.replace("STATUS_", ""); // pendentes ou pagos
      
      const categorias = await getCategoriasComContagem(userDbId, status);
      
      if (!categorias.length) {
        await sendText(from, `💜 Nenhum boleto ${status === "pagos" ? "pago" : "pendente"} encontrado.`);
        return;
      }

      setSession(from, {
        userDbId,
        userName,
        status,
        registrado: true
      });

      await sendCategoryMenu(from, categorias, status);
      return;
    }

    /* =====================================================
       3.1️⃣ SELEÇÃO DE CATEGORIA (NOVA)
    ===================================================== */
    // Formato: CAT_luz_pendentes ou CAT_agua_pagos
    if (listReplyId?.startsWith("CAT_") && !listReplyId.startsWith("CAT_com_senha")) {
      const parts = listReplyId.split("_");
      // CAT_categoria_status
      if (parts.length >= 3) {
        const categoria = parts[1]; // luz, agua, etc
        const status = parts[2]; // pendentes ou pagos
        
        const beneficiarios = await getBeneficiariosPorCategoria(userDbId, categoria, status);
        
        if (!beneficiarios.length) {
          await sendText(from, `💜 Nenhum boleto encontrado nesta categoria.`);
          return;
        }

        setSession(from, {
          userDbId,
          userName,
          categoria,
          status,
          registrado: true
        });

        // Envia lista de beneficiários com prefixo que inclui categoria e status
        await sendBeneficiarioList(from, `${categoria}_${status}`, beneficiarios);
        return;
      }
    }

    /* =====================================================
       3.2️⃣ SELEÇÃO DE CATEGORIA LEGADA
    ===================================================== */
    const categoryId = listReplyId;

    if (categoryId?.startsWith("CAT_")) {
      const categoria = categoryId.replace("CAT_", "");

      let beneficiarios = [];

      if (categoria === "com_senha") {
        beneficiarios = await getBeneficiariosComPdfSenha(userDbId);
      } else {
        beneficiarios = await getBeneficiariosDoBanco(userDbId, categoria);
      }

      if (!beneficiarios.length) {
        await sendText(from, "💜 Nenhum boleto encontrado nesta categoria.");
        return;
      }

      setSession(from, {
        userDbId,
        userName,
        categoria,
        registrado: true
      });

      await sendBeneficiarioList(from, categoria, beneficiarios);
      return;
    }

    /* =====================================================
       4️⃣ SELEÇÃO DE PDF COM SENHA
    ===================================================== */
    if (listReplyId?.startsWith("PDF_")) {
      const nomeArquivo = decodeURIComponent(listReplyId.replace("PDF_", ""));
      const pdfs = await getPdfsComSenha(whatsappId);

      if (!pdfs.length) {
        await sendText(from, "🔐 Nenhum PDF com senha encontrado.");
        return;
      }

      const pdf = pdfs.find(p => p.nomeArquivo === nomeArquivo) || pdfs[0];

      setSession(from, {
        userDbId,
        userName,
        awaitingPdfPasswordFor: pdf.id,
        registrado: true
      });

      await sendText(
        from,
        `🔐 *PDF com senha*\n\n` +
        `📄 Arquivo: ${pdf.nomeArquivo}\n\n` +
        `👉 Envie a *senha do PDF* para continuar ou digite *pular*.`
      );
      return;
    }

    /* =====================================================
       5️⃣ RECEBER SENHA DO PDF
    ===================================================== */
    if (sess.awaitingPdfPasswordFor && text) {
      const pdfId = sess.awaitingPdfPasswordFor;
      const pdf = await getPdfById(pdfId, sess.userDbId);

      if (!pdf) {
        await sendText(from, "❌ PDF não encontrado.");
        clearSession(from);
        return;
      }

      // Pular PDF
      if (text.toLowerCase() === "pular") {
        await sendText(from, "⏭️ PDF pulado.");
        setSession(from, { userDbId, userName, registrado: true });
        return;
      }

      try {
        await pdfUnlocker.processarPdfComSenha(pdf, text, sess.userDbId);
        await sendText(from, "✅ PDF desbloqueado e boleto processado com sucesso!");
        setSession(from, { userDbId, userName, registrado: true });
      } catch (err) {
        if (err.message === "SENHA_INVALIDA") {
          await sendText(from, "❌ *Senha incorreta.*\n👉 Tente novamente ou digite *pular*.");
        } else {
          console.error("❌ Erro PDF:", err.message);
          await sendText(from, "❌ Erro ao processar o PDF.\n👉 Tente outra senha ou digite *pular*.");
        }
      }
      return;
    }

    /* =====================================================
       6️⃣ SELEÇÃO DE BENEFICIÁRIO
    ===================================================== */
    if (listReplyId?.startsWith("BEN_")) {
      // Formato: BEN_categoria_status_beneficiario ou BEN_categoria_beneficiario (legado)
      const parts = listReplyId.split("_");
      parts.shift(); // Remove "BEN"
      
      let categoria, status, beneficiario;
      
      // Verifica se tem status (novo formato: BEN_luz_pendentes_NomeBenef)
      if (parts.length >= 3 && (parts[1] === "pendentes" || parts[1] === "pagos")) {
        categoria = parts[0];
        status = parts[1];
        beneficiario = decodeURIComponent(parts.slice(2).join("_"));
      } else {
        // Formato legado: BEN_categoria_beneficiario
        categoria = parts[0];
        status = sess.status || "pendentes";
        beneficiario = decodeURIComponent(parts.slice(1).join("_"));
      }

      console.log("👤 Beneficiário selecionado:", beneficiario, "| Categoria:", categoria, "| Status:", status);

      // Busca boletos filtrando por categoria
      let boletos;
      if (Object.keys(CATEGORIAS).includes(categoria)) {
        boletos = await getBoletosPorCategoria(userDbId, categoria, status);
        // Filtra pelo beneficiário
        boletos = boletos.filter(b => b.beneficiario && b.beneficiario.includes(beneficiario));
      } else {
        boletos = await getBoletos(userDbId, beneficiario, categoria);
      }

      if (!boletos.length) {
        await sendText(from, "💜 Nenhum boleto encontrado para este beneficiário.");
        return;
      }

      setSession(from, {
        userDbId,
        userName,
        boletos,
        boletoIndex: 0,
        categoria,
        beneficiario,
        registrado: true
      });

      const primeiro = boletos[0];
      await sendBoletoComBotoes(
        from,
        formatarBoletoCompleto(primeiro),
        primeiro.id,
        primeiro.status !== "pago"
      );
      return;
    }

    /* =====================================================
       7️⃣ BOTÕES DE AÇÃO
    ===================================================== */
    const buttonId = normalizeId(
      msg.interactive?.button_reply?.id ||
      msg.reply?.buttons_reply?.id
    );

    if (buttonId && sess.boletos) {
      // PRÓXIMO BOLETO
      if (buttonId === "BTN_NEXT") {
        const index = (sess.boletoIndex || 0) + 1;

        if (index >= sess.boletos.length) {
          await sendText(from, "✅ Este foi o último boleto da lista.");
          return;
        }

        setSession(from, { ...sess, boletoIndex: index });

        const b = sess.boletos[index];
        await sendBoletoComBotoes(
          from,
          formatarBoletoCompleto(b),
          b.id,
          b.status !== "pago"
        );
        return;
      }

      // ENVIAR COMPROVANTE
      if (buttonId.startsWith("BTN_PROOF_")) {
        const boletoId = buttonId.replace("BTN_PROOF_", "");
        setSession(from, { ...sess, awaitingProofFor: boletoId });
        await sendText(from, "📎 Envie a *foto do comprovante* de pagamento.");
        return;
      }

      // COPIAR CÓDIGO DE BARRAS
      if (buttonId.startsWith("BTN_COPY_")) {
        const boletoId = buttonId.replace("BTN_COPY_", "");
        const boleto = sess.boletos.find(b => String(b.id) === boletoId) || sess.boletos[sess.boletoIndex || 0];

        if (boleto?.codigoBarras) {
          await sendText(from, `📋 *Código de Barras:*\n\n\`${boleto.codigoBarras}\``);
        } else {
          await sendText(from, "❌ Código de barras não encontrado.");
        }
        return;
      }
    }

    /* =====================================================
       8️⃣ INTERPRETAR INTENÇÃO POR TEXTO
    ===================================================== */
    if (text) {
      // Contexto para a IA
      const contexto = {
        userName,
        userDbId,
        temBoleto: !!sess.boletos?.length,
        boletoAtual: sess.boletos?.[sess.boletoIndex || 0]?.id,
        beneficiario: sess.boletos?.[sess.boletoIndex || 0]?.beneficiario
      };

      const intent = interpretIntent(text, contexto);
      console.log("🧠 Intent:", intent);

      // Saudação
      if (intent.intent === "saudacao") {
        const resposta = getRespostaHumanizada("saudacao", { userName });
        await sendText(from, resposta);
        return;
      }

      // Menu / Ajuda
      if (intent.intent === "menu") {
        const resposta = getRespostaHumanizada("menu", { userName });
        await sendText(from, resposta);
        await sendMainMenu(from);
        return;
      }

      // Ver Boletos
      if (intent.intent === "ver_boletos") {
        const resposta = getRespostaHumanizada("ver_boletos", { userName });
        await sendText(from, resposta);
        await sendMainMenu(from);
        return;
      }

      // Criar Lembrete
      if (intent.intent === "criar_lembrete") {
        const dias = intent.dias || 3;
        const boletoId = intent.boletoId || sess.boletos?.[sess.boletoIndex || 0]?.id;
        
        const resultado = await criarLembrete(userDbId, boletoId, dias);
        
        if (resultado) {
          const resposta = getRespostaHumanizada("lembrete_criado", { userName, dias });
          await sendText(from, resposta);
        } else {
          await sendText(from, `Ops, não consegui criar o lembrete. Tente novamente! 💜`);
        }
        return;
      }

      // Pedir dias para lembrete
      if (intent.intent === "pedir_dias_lembrete") {
        const resposta = getRespostaHumanizada("pedir_dias", { userName });
        await sendText(from, resposta);
        setSession(from, { ...sess, awaitingLembreteDias: true });
        return;
      }

      // Se estava aguardando dias do lembrete
      if (sess.awaitingLembreteDias) {
        const dias = parseInt(text);
        if (!isNaN(dias) && dias > 0 && dias <= 365) {
          const boletoId = sess.boletos?.[sess.boletoIndex || 0]?.id;
          const resultado = await criarLembrete(userDbId, boletoId, dias);
          
          if (resultado) {
            const resposta = getRespostaHumanizada("lembrete_criado", { userName, dias });
            await sendText(from, resposta);
          }
          setSession(from, { ...sess, awaitingLembreteDias: false });
          return;
        }
      }

      // Categoria específica
      if (intent.intent === "categoria" && intent.categoria) {
        const categorias = await getCategoriasComContagem(userDbId, "pendentes");
        const catEncontrada = categorias.find(c => c.id === intent.categoria);
        
        if (catEncontrada && catEncontrada.total > 0) {
          await sendText(from, `Vou te mostrar os boletos de ${getCategoriaLabel(intent.categoria)}! 💜`);
          const beneficiarios = await getBeneficiariosPorCategoria(userDbId, intent.categoria, "pendentes");
          await sendBeneficiarioList(from, `${intent.categoria}_pendentes`, beneficiarios);
        } else {
          await sendText(from, `Você não tem boletos pendentes de ${getCategoriaLabel(intent.categoria)}! 💜`);
        }
        return;
      }

      // Status específico
      if (intent.intent === "status") {
        const categorias = await getCategoriasComContagem(userDbId, intent.status);
        if (categorias.length) {
          await sendCategoryMenu(from, categorias, intent.status);
        } else {
          await sendText(from, `Nenhum boleto ${intent.status === "pagos" ? "pago" : "pendente"} encontrado! 💜`);
        }
        return;
      }

      // Código de barras
      if (intent.intent === "codigo_barras" && sess.boletos) {
        const boleto = sess.boletos[sess.boletoIndex || 0];
        if (boleto?.codigoBarras) {
          await sendText(from, `📋 *Código de Barras:*\n\nAqui está o código pra você copiar:\n\n\`${boleto.codigoBarras}\``);
        } else {
          await sendText(from, "Não encontrei o código de barras desse boleto. 😕");
        }
        return;
      }

      // Próximo boleto por texto
      if (intent.intent === "proximo_boleto" && sess.boletos) {
        const index = (sess.boletoIndex || 0) + 1;
        
        if (index >= sess.boletos.length) {
          await sendText(from, "✅ Esse foi o último boleto da lista!");
          return;
        }

        setSession(from, { ...sess, boletoIndex: index });
        const b = sess.boletos[index];
        await sendBoletoComBotoes(from, formatarBoletoCompleto(b), b.id, b.status !== "pago");
        return;
      }

      // Enviar comprovante
      if (intent.intent === "enviar_comprovante" && sess.boletos) {
        const boleto = sess.boletos[sess.boletoIndex || 0];
        if (boleto) {
          setSession(from, { ...sess, awaitingProofFor: boleto.id });
          await sendText(from, `Beleza! Envia a *foto do comprovante* que eu vinculo ao boleto de ${boleto.beneficiario}! 📎`);
        }
        return;
      }

      // Pular PDF
      if (intent.intent === "pular" && sess.awaitingPdfPasswordFor) {
        await sendText(from, "Tudo bem, pulei esse PDF! 👍");
        setSession(from, { userDbId, userName, registrado: true });
        return;
      }

      // Agradecimento
      if (intent.intent === "agradecimento") {
        const resposta = getRespostaHumanizada("agradecimento", { userName });
        await sendText(from, resposta);
        return;
      }
    }

    /* =====================================================
       9️⃣ FALLBACK - IA CONVERSACIONAL CONTEXTUAL
    ===================================================== */
    if (text) {
      const contexto = {
        userName,
        temBoleto: !!sess.boletos?.length,
        beneficiario: sess.boletos?.[sess.boletoIndex || 0]?.beneficiario
      };

      // Chama IA com contexto
      const reply = await askAI(text, contexto);
      
      // Verifica se a IA identificou uma ação
      const acao = extrairAcao(reply);
      const respostaLimpa = limparResposta(reply);
      
      // Envia resposta (sem as tags de ação)
      if (respostaLimpa) {
        await sendText(from, respostaLimpa);
      }

      // Executa ação se houver
      if (acao) {
        if (acao.tipo === "menu_boletos") {
          await sendMainMenu(from);
        } else if (acao.tipo === "lembrete" && acao.dias) {
          const boletoId = sess.boletos?.[sess.boletoIndex || 0]?.id;
          await criarLembrete(userDbId, boletoId, acao.dias);
        } else if (acao.tipo === "codigo_barras" && sess.boletos) {
          const boleto = sess.boletos[sess.boletoIndex || 0];
          if (boleto?.codigoBarras) {
            await sendText(from, `📋 *Código de Barras:*\n\n\`${boleto.codigoBarras}\``);
          }
        }
      }
    }

  } catch (err) {
    console.error("❌ ERRO NO WEBHOOK:", err.message);
  }
};
