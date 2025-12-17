require("dotenv").config();
const express = require("express");
const axios = require("axios");
const mysql = require("mysql2/promise");

const PORT = process.env.PORT || 3000;
const WHAPI_TOKEN = process.env.WHAPI_TOKEN;
const OPENAI_KEY = process.env.OPENAI_KEY;

if (!WHAPI_TOKEN) {
  console.error("❌ WHAPI_TOKEN não definido");
  process.exit(1);
}

const app = express();

/* =======================================================
   EXPRESS CONFIG
======================================================= */
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf && buf.toString();
    },
  })
);

app.get("/", (req, res) => res.send("🤖 Aysha Bot Online!"));

/* =======================================================
   MYSQL CONNECTION
======================================================= */
const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
});

/* =======================================================
   SESSIONS (ARMAZENA MENU ATUAL PARA EDIT)
   Normaliza chaves internamente (sem sufixo @...)
   -> Map em memória (persistência opcional)
======================================================= */
const sessions = new Map();

function normalizePhoneKey(phone) {
  return String(phone || "").replace(/@.*/, "");
}

function setSession(phone, obj) {
  const key = normalizePhoneKey(phone);
  sessions.set(String(key), {
    ...(sessions.get(String(key)) || {}),
    ...obj,
  });
}

function getSession(phone) {
  const key = normalizePhoneKey(phone);
  return sessions.get(String(key)) || {};
}

/* =======================================================
   UTIL / BUSCAS NO DB
======================================================= */
async function findUserByWhatsapp(whatsappId) {
  try {
    const [rows] = await db.query(
      "SELECT * FROM users WHERE whatsappId = ? OR whatsappJid = ? LIMIT 1",
      [whatsappId, whatsappId]
    );
    return rows.length ? rows[0] : null;
  } catch (err) {
    console.error("❌ Erro MySQL:", err);
    return null;
  }
}

/* =======================================================
   IA AYSHA (mantive sua função)
======================================================= */
async function askAI(userMessage) {
  if (!OPENAI_KEY) return "OPENAI_KEY não definida.";

  const system = `
Você é Aysha, uma assistente virtual humana, simpática e acolhedora.
Nunca diga que é IA.
Ajude sempre com carinho e clareza.
  `;

  try {
    const r = await axios.post(
      "https://api.openai.com/v1/chat/completions",
      {
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: system },
          { role: "user", content: userMessage },
        ],
        max_tokens: 500,
      },
      {
        headers: {
          Authorization: `Bearer ${OPENAI_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );

    return r.data.choices[0].message.content.trim();
  } catch (err) {
    console.error("❌ Erro IA:", err.response?.data || err.message);
    return "Tive um probleminha aqui 💜 tente novamente!";
  }
}

/* =======================================================
   ENVIAR MENSAGEM DE TEXTO (WHAPI)
======================================================= */
async function sendTextMessage(to, body) {
  // aceita to em várias formas (com ou sem sufixo)
  const normalized = String(to).replace(/@.*/, "") + "@s.whatsapp.net";

  const payload = {
    to: normalized,
    body: String(body),
  };

  const headers = {
    Authorization: `Bearer ${WHAPI_TOKEN}`,
    "Content-Type": "application/json",
  };

  try {
    const r = await axios.post(
      "https://gate.whapi.cloud/messages/text",
      payload,
      { headers }
    );

    return r.data;
  } catch (err) {
    console.error("❌ Erro ao enviar mensagem:", err.response?.data || err.message);
  }
}

/* =======================================================
   SQL - CONSULTAS DE BOLETOS
======================================================= */

// Boletos novos = criados HOJE
async function getBoletosNovos(userId) {
  const [rows] = await db.query(
    "SELECT * FROM boletos WHERE usuarioId = ? AND DATE(criadoEm) = CURDATE() ORDER BY criadoEm DESC",
    [userId]
  );
  return rows;
}

// Boletos atrasados = vencidos e não pagos
async function getBoletosAtrasados(userId) {
  const [rows] = await db.query(
    "SELECT * FROM boletos WHERE usuarioId = ? AND status != 'pago' AND vencimento < NOW() ORDER BY vencimento ASC",
    [userId]
  );
  return rows;
}

// Boletos pagos
async function getBoletosPagos(userId) {
  const [rows] = await db.query(
    "SELECT * FROM boletos WHERE usuarioId = ? AND status = 'pago' ORDER BY vencimento DESC",
    [userId]
  );
  return rows;
}

/* =======================================================
   SQL - BENEFICIÁRIOS E SUBLISTAS
======================================================= */

async function getBeneficiarios(userId, categoria) {
  let sql = "";
  let params = [userId];

  if (categoria === "novos") {
    sql = "SELECT DISTINCT beneficiario FROM boletos WHERE usuarioId = ? AND DATE(criadoEm) = CURDATE()";
  } else if (categoria === "atrasados") {
    sql =
      "SELECT DISTINCT beneficiario FROM boletos WHERE usuarioId = ? AND status != 'pago' AND vencimento < NOW()";
  } else if (categoria === "pagos") {
    sql = "SELECT DISTINCT beneficiario FROM boletos WHERE usuarioId = ? AND status = 'pago'";
  }

  const [rows] = await db.query(sql, params);
  return rows.map((r) => r.beneficiario).filter(Boolean);
}

async function getBoletosByBeneficiario(userId, beneficiario, categoria) {
  let sql = "";
  let params = [userId, beneficiario];

  if (categoria === "novos") {
    sql =
      "SELECT * FROM boletos WHERE usuarioId = ? AND beneficiario = ? AND DATE(criadoEm) = CURDATE() ORDER BY criadoEm DESC";
  } else if (categoria === "atrasados") {
    sql =
      "SELECT * FROM boletos WHERE usuarioId = ? AND beneficiario = ? AND status != 'pago' AND vencimento < NOW() ORDER BY vencimento ASC";
  } else if (categoria === "pagos") {
    sql =
      "SELECT * FROM boletos WHERE usuarioId = ? AND beneficiario = ? AND status = 'pago' ORDER BY vencimento DESC";
  }

  const [rows] = await db.query(sql, params);
  return rows;
}

/* =======================================================
   FORMATAR DETALHES DE BOLETO
======================================================= */
function formatBoletoDetails(b) {
  return (
    `🧾 *Boleto*\n` +
    `\n💰 *Valor:* R$ ${b.valor}` +
    `\n📅 *Vencimento:* ${new Date(b.vencimento).toLocaleDateString("pt-BR")}` +
    `\n🏦 *Beneficiário:* ${b.beneficiario}` +
    `\n👤 *Pagador:* ${b.pagador || "-"}` +
    `\n💳 *Código de Barras:* ${b.codigoBarras}` +
    `\n📌 *Status:* ${b.status}`
  );
}

/* =======================================================
   ENQUETE INICIAL (POLL)
   -> agora captura resposta da API (quando disponível) para salvar ids na sessão
======================================================= */
async function sendPollMenu(to) {
  const normalizedTo = String(to).replace(/@.*/, "") + "@s.whatsapp.net";

  const payload = {
    to: normalizedTo,
    title: "💜 Como posso te ajudar?",
    options: [
      "Boletos novos",
      "Boletos atrasados",
      "Boletos pagos",
      "Falar com a Aysha 💜",
    ],
    count: 1,
  };

  const headers = {
    Authorization: `Bearer ${WHAPI_TOKEN}`,
    "Content-Type": "application/json",
  };

  try {
    const r = await axios.post("https://gate.whapi.cloud/messages/poll", payload, {
      headers,
    });

    // se a API retornar info da mensagem, armazena na sessão para possíveis correlações
    const msgId = r?.data?.message?.id;
    const msgTarget = r?.data?.message?.target;
    if (msgId || msgTarget) {
      setSession(normalizePhoneKey(to), { lastSentPollMessageId: msgId, lastSentPollTarget: msgTarget });
    }
    return r.data;
  } catch (err) {
    console.error("❌ Erro enviar enquete:", err.response?.data || err.message);
  }
}

/* =======================================================
   ENQUETE DE BENEFICIÁRIOS COM CONTAGEM (ex.: "Fulano (3)")
   Observação: além da poll, também enviamos LIST interactive (mais confiável)
======================================================= */
async function sendBeneficiarioPoll(to, userId, categoria) {
  const normalizedTo = String(to).replace(/@.*/, "") + "@s.whatsapp.net";

  // Monta SQL para contar boletos por beneficiário conforme categoria
  let sql = "";
  let params = [userId];

  if (categoria === "novos") {
    sql =
      "SELECT beneficiario, COUNT(*) AS cnt FROM boletos WHERE usuarioId = ? AND DATE(criadoEm) = CURDATE() GROUP BY beneficiario ORDER BY cnt DESC";
  } else if (categoria === "atrasados") {
    sql =
      "SELECT beneficiario, COUNT(*) AS cnt FROM boletos WHERE usuarioId = ? AND status != 'pago' AND vencimento < NOW() GROUP BY beneficiario ORDER BY cnt DESC";
  } else if (categoria === "pagos") {
    sql =
      "SELECT beneficiario, COUNT(*) AS cnt FROM boletos WHERE usuarioId = ? AND status = 'pago' GROUP BY beneficiario ORDER BY cnt DESC";
  } else {
    // fallback vazio
    await sendTextMessage(to, `💜 Categoria inválida: ${categoria}`);
    return;
  }

  try {
    const [rows] = await db.query(sql, params);

    if (!rows.length) {
      await sendTextMessage(to, `💜 Nenhum beneficiário encontrado para "${categoria}".`);
      return;
    }

    // cria opções visíveis e mapeamento para sessão
    const options = [];
    const map = {}; // display -> beneficiario original
    for (const r of rows) {
      const ben = r.beneficiario || "(sem nome)";
      const cnt = Number(r.cnt) || 0;
      const display = `${ben} (${cnt})`;
      options.push(display);
      map[display] = ben;
    }

    // salva map na sessão para decodificar voto depois
    setSession(normalizedTo, {
      lastPollOptions: map,
      lastCategoria: categoria,
    });

    // payload enquete (pode ou não funcionar dependendo do provider)
    const payload = {
      to: normalizedTo,
      title: `💜 ${categoria} — Selecionar beneficiário`,
      options,
      count: 1, // permite 1 voto
    };

    const headers = {
      Authorization: `Bearer ${WHAPI_TOKEN}`,
      "Content-Type": "application/json",
    };

    const r = await axios.post("https://gate.whapi.cloud/messages/poll", payload, { headers });

    // tenta salvar ids retornados (quando houver)
    const msgId = r?.data?.message?.id;
    const msgTarget = r?.data?.message?.target;
    if (msgId || msgTarget) {
      setSession(normalizedTo, {
        lastSentPollMessageId: msgId,
        lastSentPollTarget: msgTarget,
        lastPollOptions: map,
        lastCategoria: categoria,
      });
    }

    // Também envia LIST interactive (backup mais confiável — seu WHAPI mostrou isso)
    const listRows = rows.map(r => ({ id: `BEN_${categoria}_${encodeURIComponent(r.beneficiario)}`, title: `${r.beneficiario} (${r.cnt})`, description: "" }));
    const listPayload = {
      to: normalizedTo,
      type: "list",
      header: { text: `💜 ${categoria}` },
      body: { text: "Selecione o beneficiário:" },
      action: {
        list: {
          label: "Ver beneficiários",
          sections: [{ title: "Beneficiários", rows: listRows }],
        },
      },
    };
    try {
      await axios.post("https://gate.whapi.cloud/messages/interactive", listPayload, { headers });
    } catch (errList) {
      // se falhar, já temos a poll enviada — não é crítico
      console.warn("⚠️ Falha ao enviar LIST interactive (não crítico):", errList?.response?.data || errList?.message);
    }

  } catch (err) {
    console.error("❌ Erro ao montar/enviar poll beneficiários:", err.response?.data || err.message);
    await sendTextMessage(to, `❌ Erro ao obter beneficiários. Tente novamente.`);
  }
}

/* =======================================================
   MENUS - BENEFICIÁRIOS E BOLETOS (LIST INTERACTIVES)
======================================================= */

async function sendBeneficiarioList(to, userId, categoria) {
  to = to.replace(/@.*/, "") + "@s.whatsapp.net";

  const beneficiarios = await getBeneficiarios(userId, categoria);

  if (!beneficiarios.length) {
    await sendTextMessage(
      to,
      `💜 Nenhum beneficiário encontrado para "${categoria}".`
    );
    return;
  }

  const rows = beneficiarios.map((ben) => ({
    id: `BEN_${categoria}_${encodeURIComponent(ben)}`,
    title: ben,
    description: "",
  }));

  const payload = {
    to,
    type: "list",
    header: { text: `💜 ${categoria}` },
    body: { text: "Selecione o beneficiário:" },
    action: {
      list: {
        label: "Ver beneficiários",
        sections: [{ title: "Beneficiários", rows }],
      },
    },
  };

  try {
    const r = await axios.post(
      "https://gate.whapi.cloud/messages/interactive",
      payload,
      { headers: { Authorization: `Bearer ${WHAPI_TOKEN}`, "Content-Type": "application/json" } }
    );

    const msgId = r?.data?.message?.id;
    if (msgId)
      setSession(to.replace(/@.*/, ""), {
        lastMessageId: msgId,
        context: { type: "benef", categoria },
      });
  } catch (err) {
    console.error("❌ Erro lista beneficiários:", err.response?.data || err.message);
  }
}

async function sendBoletosListForBeneficiario(
  to,
  userId,
  categoria,
  beneficiario
) {
  to = to.replace(/@.*/, "") + "@s.whatsapp.net";

  const boletos = await getBoletosByBeneficiario(
    userId,
    beneficiario,
    categoria
  );

  if (!boletos.length) {
    await sendTextMessage(
      to,
      `Não encontrei boletos de *${beneficiario}* na categoria "${categoria}".`
    );
    return;
  }

  const rows = boletos.map((b) => ({
    id: `BOL_${b.id}`,
    title: `R$ ${b.valor} — ${new Date(b.vencimento).toLocaleDateString(
      "pt-BR"
    )}`,
    description: b.codigoBarras?.slice(0, 40) || "",
  }));

  const payload = {
    to,
    type: "list",
    header: { text: `Boletos de ${beneficiario}` },
    body: { text: "Escolha um boleto para ver os detalhes:" },
    action: {
      list: {
        label: "Ver boletos",
        sections: [{ title: beneficiario, rows }],
      },
    },
  };

  try {
    const r = await axios.post(
      "https://gate.whapi.cloud/messages/interactive",
      payload,
      { headers: { Authorization: `Bearer ${WHAPI_TOKEN}`, "Content-Type": "application/json" } }
    );

    const msgId = r?.data?.message?.id;
    if (msgId)
      setSession(to.replace(/@.*/, ""), {
        lastMessageId: msgId,
        context: { type: "boletos", categoria, beneficiario },
      });
  } catch (err) {
    console.error("❌ Erro lista boletos:", err.response?.data || err.message);
  }
}

async function sendBoletoDetailsEdit(to, boletoId) {
  to = to.replace(/@.*/, "") + "@s.whatsapp.net";

  const [rows] = await db.query(
    "SELECT * FROM boletos WHERE id = ? LIMIT 1",
    [boletoId]
  );

  if (!rows.length) {
    await sendTextMessage(to, "❌ Boleto não encontrado.");
    return;
  }

  const boleto = rows[0];
  const session = getSession(to.replace(/@.*/, ""));

  const payload = {
    to,
    body: formatBoletoDetails(boleto),
  };

  if (session.lastMessageId) payload.edit = session.lastMessageId;

  try {
    const r = await axios.post(
      "https://gate.whapi.cloud/messages/text",
      payload,
      { headers: { Authorization: `Bearer ${WHAPI_TOKEN}`, "Content-Type": "application/json" } }
    );

    const msgId = r?.data?.message?.id;
    if (msgId)
      setSession(to.replace(/@.*/, ""), {
        lastMessageId: msgId,
        context: { type: "boletoDetalhe", boletoId },
      });
  } catch (err) {
    console.error("❌ Erro detalhes boleto:", err.response?.data || err.message);
  }
}

/* =======================================================
   Envio de um boleto com botões (PRÓXIMO / ENVIAR COMPROVANTE / COPIAR CÓDIGO)
   + envia também uma POLL com as mesmas opções e mapeamento em sessão
======================================================= */
async function sendBoletoWithButtons(to, boleto, index, total) {
  const normalized = String(to).replace(/@.*/, "") + "@s.whatsapp.net";
  const text = `Boleto ${index + 1} de ${total}\n\n${formatBoletoDetails(boleto)}`;

  // 1) Envia interactive buttons (reply buttons)
  const interactivePayload = {
    to: normalized,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text },
      action: {
        buttons: [
          { type: "reply", reply: { id: `BTN_NEXT|${boleto.id}`, title: "PRÓXIMO" } },
          { type: "reply", reply: { id: `BTN_SEND_PROOF|${boleto.id}`, title: "ENVIAR COMPROVANTE" } },
          { type: "reply", reply: { id: `BTN_COPY_CODE|${boleto.id}`, title: "COPIAR CÓDIGO DE BARRAS" } },
        ],
      },
    },
  };

  const headers = { Authorization: `Bearer ${WHAPI_TOKEN}`, "Content-Type": "application/json" };

  try {
    const rInteractive = await axios.post("https://gate.whapi.cloud/messages/interactive", interactivePayload, { headers });
    const msgId = rInteractive?.data?.message?.id;
    if (msgId) setSession(to, { lastMessageId: msgId });
  } catch (err) {
    console.error("❌ Erro enviar boleto com botões:", err.response?.data || err.message);
    // fallback: envia mensagem texto
    await sendTextMessage(to, text + "\n\nResponda 'PRÓXIMO', 'ENVIAR COMPROVANTE' ou 'COPIAR CÓDIGO DE BARRAS'.");
  }

  // 2) Envia também uma POLL com mesmas opções (para quem prefere votar)
  // Criamos mapeamento em sessão para correlacionar voto -> ação (tipo|id)
  const pollOptions = ["PRÓXIMO", "ENVIAR COMPROVANTE", "COPIAR CÓDIGO DE BARRAS"];
  const pollPayload = {
    to: normalized,
    title: `O que deseja para este boleto?`,
    options: pollOptions,
    count: 1,
  };

  // salva map na sessão para decodificar votos de poll:
  // ex: { "PRÓXIMO": "BTN_NEXT|<id>", ... }
  const actionMap = {
    [pollOptions[0]]: `BTN_NEXT|${boleto.id}`,
    [pollOptions[1]]: `BTN_SEND_PROOF|${boleto.id}`,
    [pollOptions[2]]: `BTN_COPY_CODE|${boleto.id}`,
  };
  setSession(to, { lastActionPollMap: actionMap, lastActionPollForBoleto: String(boleto.id) });

  try {
    const rPoll = await axios.post("https://gate.whapi.cloud/messages/poll", pollPayload, { headers });
    // opcional: salvar id retornado
    const pollMsgId = rPoll?.data?.message?.id;
    if (pollMsgId) {
      // guarde também o id da poll se quiser
      setSession(to, { lastActionPollMessageId: pollMsgId });
    }
  } catch (err) {
    console.warn("⚠️ Falha ao enviar poll para boleto (não crítico):", err?.response?.data || err?.message);
    // não falha o fluxo dos botões; poll é complemento
  }

  return;
}

/* =======================================================
   WEBHOOK HANDLER
   Centraliza tratamento de:
    - poll_update / action.vote
    - list_reply / reply.list_reply
    - interactive button replies
    - texto livre (IA)
    - media quando aguardando comprovante
======================================================= */
async function interpretIntent(text) {
  if (!OPENAI_KEY) return { intent: "chat" };

  const system = `
Você é Aysha. Sua missão é interpretar pedidos relacionados a boletos.

Responda APENAS um JSON assim:
{
  "intent": "boletos_novos" | "boletos_atrasados" | "boletos_pagos" | "boletos" | "chat",
  "categoria": "novos" | "atrasados" | "pagos" | null
}

"NÃO escreva nenhuma explicação".
  `;

  try {
    const r = await axios.post(
      "https://api.openai.com/v1/chat/completions",
      {
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: system },
          { role: "user", content: text }
        ]
      },
      {
        headers: {
          Authorization: `Bearer ${OPENAI_KEY}`,
          "Content-Type": "application/json"
        }
      }
    );

    const content = r.data.choices[0].message.content.trim();
    return JSON.parse(content);
  } catch (e) {
    console.error("Erro interpretIntent:", e.response?.data || e.message);
    return { intent: "chat" };
  }
}



const webhookHandler = async (req, res) => {
  try {
    // responda rápido ao Whapi
    res.status(200).send("OK");

    // log curto pra debug (remoça depois em produção)
    console.log('--- WEBHOOK RECEIVED ---');
    console.log(JSON.stringify(req.body).slice(0,4000));

    const msg = req.body?.messages?.[0];
    if (!msg) {
      console.log('Webhook sem mensagem');
      return;
    }

    // evita loop
    if (msg.from_me === true) {
      console.log('Ignorando mensagem from_me=true');
      return;
    }

    // identificar remetente corretamente (ajuste se necessário)
    const fromRaw = msg.from || msg.sender || msg.chatId || msg.author || msg.waId;
    if (!fromRaw) {
      console.log('Não foi possível identificar "from" no payload:', JSON.stringify(msg).slice(0,500));
      return;
    }
    // normaliza a chave de sessão (sem sufixo @...)
    const from = String(fromRaw);
    const fromKey = from.replace(/@.*/, "");

    // busque usuário no DB (caso precise)
    const user = await findUserByWhatsapp(from);
    if (!user) {
      const link = `https://ayshaai.com/register?phone=${from}`;
      await sendTextMessage(from, `Olá 💜\nVocê ainda não tem cadastro.\nCrie sua conta aqui:\n${link}`);
      return;
    }

    /* =======================================================
       1) TRATAR ACTION / POLL (votos)
       - agora, além do que existia, verificamos se a sessão tem lastActionPollMap
       - se tiver, mapeamos o choice para a ação (ex.: 'PRÓXIMO' -> 'BTN_NEXT|123')
    ======================================================== */

    if (msg.type === 'action' && msg.action && msg.action.type === 'vote') {
      console.log('Evento action vote recebido — RAW:', JSON.stringify(msg.action).slice(0,2000));
      let choice = null;
      const action = msg.action;
      try {
        if (Array.isArray(action.votes) && action.votes.length) {
          const first = action.votes[0];
          choice = first.name || first.optionName || first.label || first.choice || first.option || null;
          if (!choice && typeof first.index !== 'undefined') {
            const session = getSession(fromKey);
            const opts = session.lastPollOptions ? Object.keys(session.lastPollOptions) : null;
            if (Array.isArray(opts) && opts[first.index]) choice = opts[first.index];
          }
        }

        // se votes vazio (muito comum) tente poll_update no payload
        if (!choice && (msg.poll_update || msg.poll)) {
          const update = msg.poll_update || msg.poll;
          for (const opt of (update?.options || [])) {
            if (Array.isArray(opt.voters) && opt.voters.some(v => String(v).replace(/@.*/, "") === fromKey)) {
              choice = opt.name;
              break;
            }
            if (Array.isArray(opt.votes_by) && opt.votes_by.some(v => String(v).replace(/@.*/, "") === fromKey)) {
              choice = opt.name;
              break;
            }
          }
        }

        // Se ainda não encontramos, fallback: tentar escolher opção com count>0 se única
        if (!choice && (msg.poll_update || msg.poll)) {
          const update = msg.poll_update || msg.poll;
          let chosen = null;
          for (const opt of (update?.options || [])) {
            const cnt = Number(opt.votesCount || opt.votes || opt.vote_count || opt.count || 0);
            if (cnt > 0) {
              if (chosen) { chosen = null; break; } else { chosen = opt.name; }
            }
          }
          if (chosen) choice = chosen;
        }

        if (!choice) {
          console.log('action.vote não trouxe voto detectável; usando fallback: enviar lista interativa de beneficiários');
          const sess = getSession(fromKey);
          const categoria = sess.lastCategoria || 'novos';
          await sendBeneficiarioList(from, user.id, categoria);
          return;
        }

        console.log('VOTO DETECTADO via action:', choice);

        // 1) Prioridade: se session.lastActionPollMap existe, use-o
        const sess = getSession(from);
        if (sess && sess.lastActionPollMap && sess.lastActionPollMap[choice]) {
          const mappedPayload = sess.lastActionPollMap[choice]; // ex: BTN_NEXT|123
          // reutiliza a lógica do button handler:
          const [actionType, boletoId] = String(mappedPayload).split("|");
          // copiar a lógica do botão:
          const boletoList = sess.boletoList || [];
          let index = Number(sess.boletoIndex || 0);

          if (actionType === 'BTN_NEXT') {
            if (!boletoList.length) { await sendTextMessage(from, "Nenhum boleto em sessão. Abra a lista de beneficiários."); return; }
            if (index + 1 >= boletoList.length) { await sendTextMessage(from, "✅ Você chegou ao último boleto."); return; }
            index = index + 1;
            setSession(from, { boletoIndex: index });
            await sendBoletoWithButtons(from, boletoList[index], index, boletoList.length);
            return;
          }

          if (actionType === 'BTN_SEND_PROOF') {
            const targetBoletoId = boletoId || (boletoList[index] && boletoList[index].id);
            if (!targetBoletoId) { await sendTextMessage(from, "❌ Não encontrei o boleto para vincular o comprovante."); return; }
            setSession(from, { awaitingProofFor: String(targetBoletoId) });
            await sendTextMessage(from, `📎 Envie o comprovante (imagem ou PDF) para vincular ao boleto (id: ${targetBoletoId}).`);
            return;
          }

          if (actionType === 'BTN_COPY_CODE') {
            let boleto = null;
            if (boletoId) boleto = (getSession(from).boletoList || []).find(b => String(b.id) === String(boletoId));
            if (!boleto) boleto = (getSession(from).boletoList || [])[index];
            if (!boleto) { await sendTextMessage(from, "❌ Não encontrei o código do boleto."); return; }
            await sendTextMessage(from, `📋 Código de barras:\n\n\`${boleto.codigoBarras}\``);
            return;
          }

        }

        // 2) Se não for actionPoll, tenta mapear para beneficiários (lastPollOptions) como antes
        const session = getSession(fromKey);
        if (session && session.lastPollOptions && session.lastPollOptions[choice]) {
          const beneficiario = session.lastPollOptions[choice];
          const categoria = session.lastCategoria || 'novos';
          await sendBoletosListForBeneficiario(from, user.id, categoria, beneficiario);
          return;
        }

        // 3) fallback: roteia conforme opções da enquete inicial
        if (choice === 'Boletos novos') {
          await sendBeneficiarioPoll(from, user.id, 'novos'); return;
        }
        if (choice === 'Boletos atrasados') {
          await sendBeneficiarioPoll(from, user.id, 'atrasados'); return;
        }
        if (choice === 'Boletos pagos') {
          await sendBeneficiarioPoll(from, user.id, 'pagos'); return;
        }
        if (choice === 'Falar com a Aysha 💜') {
          const reply = await askAI('Vamos conversar!');
          await sendTextMessage(from, reply); return;
        }

      } catch (errAction) {
        console.error('Erro ao processar action.vote:', errAction);
        await sendBeneficiarioList(from, user.id, 'novos');
        return;
      }
    }

    /* =======================================================
       2) TRATAR POLL_UPDATE (quando vem com options/voters)
       - Similar ao action above: primeiro checar lastActionPollMap
    ======================================================== */
    if (msg.type === 'poll_update' || msg.poll_update) {
      console.log('Evento poll_update recebido — RAW:', JSON.stringify(msg.poll_update || msg.poll).slice(0,2000));
      const update = msg.poll_update || msg.poll;
      let chosen = null;

      for (const opt of (update?.options || [])) {
        if (Array.isArray(opt.voters) && opt.voters.some(v => String(v).replace(/@.*/, "") === fromKey)) {
          chosen = opt.name; break;
        }
        if (Array.isArray(opt.voters) && opt.voters.some(v => String(v).includes(fromKey))) {
          chosen = opt.name; break;
        }
      }

      if (!chosen) {
        for (const opt of (update?.options || [])) {
          if (Array.isArray(opt.votes_by) && opt.votes_by.some(v => String(v).replace(/@.*/, "") === fromKey)) {
            chosen = opt.name; break;
          }
          if (opt.votes && typeof opt.votes === 'object' && Array.isArray(opt.votes.voters) && opt.votes.voters.some(v => String(v).replace(/@.*/, "") === fromKey)) {
            chosen = opt.name; break;
          }
        }
      }

      if (!chosen) {
        for (const opt of (update?.options || [])) {
          const cnt = Number(opt.votesCount || opt.votes || opt.vote_count || opt.count || 0);
          if (cnt > 0) {
            if (chosen) { chosen = null; break; } else { chosen = opt.name; }
          }
        }
      }

      if (!chosen && (typeof update.selectedIndex !== 'undefined' || typeof update.selected_option_index !== 'undefined')) {
        const idx = update.selectedIndex ?? update.selected_option_index;
        if (Array.isArray(update.options) && update.options[idx]) chosen = update.options[idx].name;
      }

      if (!chosen) {
        console.log('Não foi possível identificar a opção votada automaticamente (poll_update).');
        return;
      }

      const choice = chosen;
      console.log('VOTO DETECTADO (resolvido):', choice);

      // prioridade: se existe lastActionPollMap, executar ação mapeada
      const sess = getSession(from);
      if (sess && sess.lastActionPollMap && sess.lastActionPollMap[choice]) {
        const mappedPayload = sess.lastActionPollMap[choice];
        const [actionType, boletoId] = String(mappedPayload).split("|");
        const boletoList = sess.boletoList || [];
        let index = Number(sess.boletoIndex || 0);

        if (actionType === 'BTN_NEXT') {
          if (!boletoList.length) { await sendTextMessage(from, "Nenhum boleto em sessão. Abra a lista de beneficiários."); return; }
          if (index + 1 >= boletoList.length) { await sendTextMessage(from, "✅ Você chegou ao último boleto."); return; }
          index = index + 1;
          setSession(from, { boletoIndex: index });
          await sendBoletoWithButtons(from, boletoList[index], index, boletoList.length);
          return;
        }

        if (actionType === 'BTN_SEND_PROOF') {
          const targetBoletoId = boletoId || (boletoList[index] && boletoList[index].id);
          if (!targetBoletoId) { await sendTextMessage(from, "❌ Não encontrei o boleto para vincular o comprovante."); return; }
          setSession(from, { awaitingProofFor: String(targetBoletoId) });
          await sendTextMessage(from, `📎 Envie o comprovante (imagem ou PDF) para vincular ao boleto (id: ${targetBoletoId}).`);
          return;
        }

        if (actionType === 'BTN_COPY_CODE') {
          let boleto = null;
          if (boletoId) boleto = (getSession(from).boletoList || []).find(b => String(b.id) === String(boletoId));
          if (!boleto) boleto = (getSession(from).boletoList || [])[index];
          if (!boleto) { await sendTextMessage(from, "❌ Não encontrei o código do boleto."); return; }
          await sendTextMessage(from, `📋 Código de barras:\n\n\`${boleto.codigoBarras}\``);
          return;
        }
      }

      // se não for actionPoll, tentar mapear a escolha aos beneficiários (lastPollOptions) como antes
      const session = getSession(fromKey);
      if (session && session.lastPollOptions && session.lastPollOptions[choice]) {
        const beneficiario = session.lastPollOptions[choice];
        const categoria = session.lastCategoria || 'novos';
        console.log('Roteando para boletos do beneficiário (via poll):', beneficiario, categoria);
        await sendBoletosListForBeneficiario(from, user.id, categoria, beneficiario);
        return;
      }

      // caso padrão: roteia conforme opção fixa da enquete inicial
      if (choice === 'Boletos novos') {
        await sendBeneficiarioPoll(from, user.id, 'novos'); return;
      }
      if (choice === 'Boletos atrasados') {
        await sendBeneficiarioPoll(from, user.id, 'atrasados'); return;
      }
      if (choice === 'Boletos pagos') {
        await sendBeneficiarioPoll(from, user.id, 'pagos'); return;
      }
      if (choice === 'Falar com a Aysha 💜') {
        const reply = await askAI('Vamos conversar!');
        await sendTextMessage(from, reply); return;
      }

      return;
    }

    /* =======================================================
       3) TRATAR LIST REPLY (quando usuário clica numa list message)
       - suportamos múltiplos formatos (msg.list_reply, msg.reply.list_reply, ListV3:BEN_...)
    ======================================================== */
    const listReplyId =
      msg.list_reply?.id ||
      msg.reply?.list_reply?.id ||
      (msg.reply && msg.reply.list_reply && msg.reply.list_reply.id) ||
      null;

    if (listReplyId) {
      console.log('Evento list_reply detectado (raw id):', listReplyId);

      // extrai substring começando em BEN_ se existir
      let benPart = null;
      const benIndex = String(listReplyId).indexOf("BEN_");
      if (benIndex >= 0) benPart = String(listReplyId).slice(benIndex); // ex: BEN_novos_Hetzner%20Online%20GmbH
      else benPart = listReplyId; // fallback

      const parts = String(benPart).split("_");
      if (parts.length >= 3) {
        const categoria = parts[1];
        const beneficiarioEncoded = parts.slice(2).join("_");
        const beneficiario = decodeURIComponent(beneficiarioEncoded);

        console.log('Beneficiário selecionado:', beneficiario, 'categoria:', categoria);

        // Busca boletos desse beneficiário — FILTRANDO APENAS NÃO-PAGOS (status != 'pago')
        let boletos = await getBoletosByBeneficiario(user.id, beneficiario, categoria);
        boletos = boletos.filter(b => String(b.status).toLowerCase() !== 'pago');

        if (!boletos.length) {
          await sendTextMessage(from, `💜 Não há boletos não pagos para *${beneficiario}* na categoria "${categoria}".`);
          return;
        }

        // salva lista na sessão
        setSession(from, { boletoList: boletos, boletoIndex: 0, lastCategoria: categoria, lastBeneficiario: beneficiario });

        // envia primeiro boleto com botões + poll
        await sendBoletoWithButtons(from, boletos[0], 0, boletos.length);
        return;
      } else {
        console.log('Formato de list_reply inesperado:', listReplyId);
        await sendTextMessage(from, `Ops — não consegui ler a seleção. Por favor tente novamente.`);
        return;
      }
    }

    /* =======================================================
       4) TRATAR BOTÕES / QUICK REPLIES / INTERACTIVE BUTTON
       - providers variam: msg.button.payload, msg.interactive.button.payload, msg.interactive.button_reply.id, msg.reply.id
    ======================================================== */
    let buttonPayload = null;
    if (msg.button && msg.button.payload) buttonPayload = msg.button.payload;
    if (!buttonPayload && msg.interactive && msg.interactive.button && msg.interactive.button.payload) buttonPayload = msg.interactive.button.payload;
    if (!buttonPayload && msg.interactive && msg.interactive.type === 'button_reply' && msg.interactive.button_reply) buttonPayload = msg.interactive.button_reply.id;
    if (!buttonPayload && msg.reply && msg.reply.id) buttonPayload = msg.reply.id;

    if (buttonPayload) {
      console.log('Evento button payload recebido:', buttonPayload);
      const payloadStr = String(buttonPayload);
      const [action, boletoId] = payloadStr.split("|");

      const session = getSession(from);
      const boletoList = session.boletoList || [];
      let index = Number(session.boletoIndex || 0);

      // PRÓXIMO
      if (action === 'BTN_NEXT' || payloadStr === 'BTN_NEXT') {
        if (!boletoList.length) { await sendTextMessage(from, "Nenhum boleto em sessão. Abra a lista de beneficiários."); return; }
        if (index + 1 >= boletoList.length) {
          await sendTextMessage(from, "✅ Você chegou ao último boleto.");
          return;
        }
        index = index + 1;
        setSession(from, { boletoIndex: index });
        await sendBoletoWithButtons(from, boletoList[index], index, boletoList.length);
        return;
      }

      // ENVIAR COMPROVANTE
      if (action === 'BTN_SEND_PROOF' || payloadStr === 'BTN_SEND_PROOF') {
        const targetBoletoId = boletoId || (boletoList[index] && boletoList[index].id);
        if (!targetBoletoId) { await sendTextMessage(from, "❌ Não encontrei o boleto para vincular o comprovante."); return; }
        setSession(from, { awaitingProofFor: String(targetBoletoId) });
        await sendTextMessage(from, `📎 Envie o comprovante (imagem ou PDF) para vincular ao boleto (id: ${targetBoletoId}).`);
        return;
      }

      // COPIAR CÓDIGO DE BARRAS
      if (action === 'BTN_COPY_CODE' || payloadStr === 'BTN_COPY_CODE') {
        let boleto = null;
        if (boletoId) boleto = (getSession(from).boletoList || []).find(b => String(b.id) === String(boletoId));
        if (!boleto) boleto = (getSession(from).boletoList || [])[index];
        if (!boleto) { await sendTextMessage(from, "❌ Não encontrei o código do boleto."); return; }
        await sendTextMessage(from, `📋 Código de barras:\n\n\`${boleto.codigoBarras}\``);
        return;
      }

      // payload desconhecido
      return;
    }

    /* =======================================================
       5) ACTION vote fallback (se vier sem dados)
    ======================================================== */
    if (msg.type === 'action' && msg.action && msg.action.type === 'vote') {
      console.log('Evento action vote (fallback) recebido — RAW:', JSON.stringify(msg.action).slice(0,2000));
      // fallback confiável: enviar lista interactive
      await sendBeneficiarioList(from, user.id, 'novos');
      return;
    }

    /* =======================================================
       6) AGUARDANDO COMPROVANTE (mídia)
       - se session.awaitingProofFor setada, esperamos imagem/documento
       - a forma de obter a URL depende do seu provider (ex.: msg.image.url, msg.document.url, msg.media)
       - aqui apenas demonstramos a lógica: confirmar recebimento e limpar flag
    ======================================================== */
    const sessNow = getSession(from);
    if (sessNow.awaitingProofFor) {
      if (msg.type && msg.type !== 'text') {
        // TODO: dependendo da WHAPI, msg pode ter: msg.image, msg.document, msg.media, com URLs ou ids.
        // Exemplo (pseudocódigo): const fileUrl = msg.document?.url || msg.image?.url || msg.media?.url;
        // Faça download/upload para seu storage e guarde referência no BD vinculando ao boleto.
        await sendTextMessage(from, `Recebi o comprovante para o boleto ${sessNow.awaitingProofFor}. Vou processar e atualizar. Obrigado!`);
        // limpar flag
        setSession(from, { awaitingProofFor: null });
        // TODO: atualizar DB marcando comprovante recebido (coluna por exemplo comprovante_url)
      } else {
        await sendTextMessage(from, `Por favor envie o comprovante como imagem ou documento para vincular ao boleto ${sessNow.awaitingProofFor}.`);
      }
      return;
    }

    /* =======================================================
       7) TEXTOS / COMANDOS NORMAIS
    ======================================================== */
    const text = (msg?.text?.body || msg?.body || '').toString().trim();

    // às vezes o cliente gera texto automático associado ao clique; se quiser bloquear:
    if (text && (text === '💜 Como posso te ajudar?' || text.toLowerCase().startsWith('como posso te ajudar'))) {
      console.log('Ignorando texto automático relacionado à enquete:', text);
      return;
    }

    // casos de menu manual
    if (['menu','ajuda','inicio','início'].includes(text.toLowerCase())) {
      await sendPollMenu(from);
      return;
    }

    // por fim, manda para a IA
    if (text) {
      const intent = await interpretIntent(text);
      console.log("INTENT DETECTADA:", intent);
    
      // usuário quer boletos? → mostrar automaticamente
      if (intent.intent === "boletos" || intent.intent.startsWith("boletos_")) {
        const categoria = intent.categoria;
    
        if (!categoria) {
          await sendTextMessage(from, "Você deseja ver boletos *novos*, *atrasados* ou *pagos*?");
          return;
        }
    
        await sendBeneficiarioPoll(from, user.id, categoria);
        return;
      }
    
      // intenção não é sobre boletos → usar IA normal
      const reply = await askAI(text);
      await sendTextMessage(from, reply);
      return;
    } else {
      console.log('Mensagem sem texto útil (possível mídia).');
    }

  } catch (err) {
    console.error('ERRO NO WEBHOOK:', err?.response?.data || err?.message || err);
  }
};

app.post("/webhook", webhookHandler);
app.post("/webhook/messages", webhookHandler);

app.listen(PORT, () => {
  console.log("🚀 Aysha Bot rodando na porta " + PORT);
});
