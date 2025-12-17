/* =====================================================
   SERVIÇO DE NOTIFICAÇÕES
   
   Envia notificações proativas para os usuários
===================================================== */

const { sendText } = require("./whapi");
const db = require("./db");

/* =====================================================
   NOTIFICAR NOVO BOLETO
===================================================== */
async function notificarNovoBoleto(userId, boleto) {
  try {
    // Busca whatsappId do usuário
    const [users] = await db.query(
      "SELECT whatsappId, nome FROM users WHERE id = ? LIMIT 1",
      [userId]
    );

    if (!users.length || !users[0].whatsappId) {
      console.log("⚠️ Usuário sem WhatsApp configurado");
      return false;
    }

    const user = users[0];
    const whatsappId = user.whatsappId + "@s.whatsapp.net";

    // Formata valor
    const valor = parseFloat(boleto.valor || 0).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

    // Formata vencimento
    const vencimento = boleto.vencimento
      ? new Date(boleto.vencimento).toLocaleDateString("pt-BR")
      : "Não informado";

    // Monta mensagem humanizada
    const mensagem = 
      `🔔 *Novo boleto detectado!*\n\n` +
      `Oi${user.nome ? `, ${user.nome}` : ""}! Acabei de encontrar um novo boleto pra você:\n\n` +
      `🏦 *${boleto.beneficiario || "Não identificado"}*\n` +
      `💰 Valor: R$ ${valor}\n` +
      `📅 Vencimento: ${vencimento}\n\n` +
      `Digite *boletos* para ver todos os seus boletos ou me peça para te lembrar! 💜`;

    await sendText(whatsappId, mensagem);
    console.log(`📨 Notificação enviada para ${user.whatsappId}`);
    return true;

  } catch (err) {
    console.error("❌ Erro ao notificar novo boleto:", err.message);
    return false;
  }
}

/* =====================================================
   NOTIFICAR BOLETOS VENCENDO (PARA CRON)
===================================================== */
async function notificarBoletosVencendo(diasAntecedencia = 3) {
  try {
    // Busca boletos vencendo nos próximos X dias
    const [boletos] = await db.query(
      `
      SELECT 
        b.*,
        u.whatsappId,
        u.nome as userName
      FROM boletos b
      JOIN users u ON b.userId = u.id
      WHERE b.status != 'pago'
        AND b.vencimento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL ? DAY)
        AND b.notificadoVencimento IS NULL
      ORDER BY b.vencimento ASC
      `,
      [diasAntecedencia]
    );

    console.log(`📋 ${boletos.length} boletos vencendo em ${diasAntecedencia} dias`);

    for (const boleto of boletos) {
      if (!boleto.whatsappId) continue;

      const whatsappId = boleto.whatsappId + "@s.whatsapp.net";
      const diasRestantes = Math.ceil(
        (new Date(boleto.vencimento) - new Date()) / (1000 * 60 * 60 * 24)
      );

      const valor = parseFloat(boleto.valor || 0).toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });

      let urgencia = "";
      if (diasRestantes <= 1) {
        urgencia = "⚠️ *VENCE AMANHÃ!*";
      } else if (diasRestantes <= 3) {
        urgencia = `⏰ Vence em ${diasRestantes} dias`;
      }

      const mensagem = 
        `🔔 *Lembrete de Boleto*\n\n` +
        `${urgencia}\n\n` +
        `🏦 *${boleto.beneficiario}*\n` +
        `💰 Valor: R$ ${valor}\n` +
        `📅 Vencimento: ${new Date(boleto.vencimento).toLocaleDateString("pt-BR")}\n\n` +
        `Digite *boletos* para ver o código de barras! 💜`;

      await sendText(whatsappId, mensagem);

      // Marca como notificado
      await db.query(
        "UPDATE boletos SET notificadoVencimento = NOW() WHERE id = ?",
        [boleto.id]
      );

      console.log(`📨 Lembrete enviado: ${boleto.beneficiario} -> ${boleto.whatsappId}`);
    }

    return boletos.length;

  } catch (err) {
    console.error("❌ Erro ao notificar boletos vencendo:", err.message);
    return 0;
  }
}

/* =====================================================
   PROCESSAR LEMBRETES PENDENTES (PARA CRON)
===================================================== */
async function processarLembretes() {
  const { getLembretesPendentes, marcarLembreteEnviado } = require("./lembretes");

  try {
    const lembretes = await getLembretesPendentes();
    console.log(`⏰ ${lembretes.length} lembretes pendentes`);

    for (const lembrete of lembretes) {
      if (!lembrete.whatsappId) continue;

      const whatsappId = lembrete.whatsappId + "@s.whatsapp.net";

      let mensagem = `⏰ *Lembrete!*\n\n`;
      mensagem += `Oi${lembrete.userName ? `, ${lembrete.userName}` : ""}! `;

      if (lembrete.boletoId && lembrete.beneficiario) {
        const valor = parseFloat(lembrete.valor || 0).toLocaleString("pt-BR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        });

        mensagem += `Você pediu pra eu te lembrar sobre este boleto:\n\n`;
        mensagem += `🏦 *${lembrete.beneficiario}*\n`;
        mensagem += `💰 Valor: R$ ${valor}\n`;
        
        if (lembrete.vencimento) {
          mensagem += `📅 Vencimento: ${new Date(lembrete.vencimento).toLocaleDateString("pt-BR")}\n`;
        }
      } else if (lembrete.mensagem) {
        mensagem += `Você pediu pra eu te lembrar:\n\n`;
        mensagem += `📝 "${lembrete.mensagem}"`;
      } else {
        mensagem += `Você pediu pra eu te lembrar sobre seus boletos!`;
      }

      mensagem += `\n\nDigite *boletos* para ver detalhes! 💜`;

      await sendText(whatsappId, mensagem);
      await marcarLembreteEnviado(lembrete.id);

      console.log(`📨 Lembrete ${lembrete.id} enviado para ${lembrete.whatsappId}`);
    }

    return lembretes.length;

  } catch (err) {
    console.error("❌ Erro ao processar lembretes:", err.message);
    return 0;
  }
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = {
  notificarNovoBoleto,
  notificarBoletosVencendo,
  processarLembretes
};
