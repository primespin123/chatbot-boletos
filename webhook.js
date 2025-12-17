const { askAI, interpretIntent } = require("./services/ai");
const { sendText, sendImage } = require("./services/whapi");
const { getBoletos, saveComprovante, getComprovante } = require("./services/boletos");
const { getSession, setSession } = require("./services/sessions");
const fs = require("fs");
const axios = require("axios");

module.exports = async (req,res)=>{
  res.send("OK");

  const msg = req.body?.messages?.[0];
  if (!msg || msg.from_me) return;

  const from = msg.from;
  const text = msg.text?.body || msg.body || "";

  const sess = getSession(from);

  // Se aguardando comprovante
  if (sess.awaitingProofFor){
    const media = msg.image || msg.document;
    if (!media){
      sendText(from, "Envie imagem ou PDF como comprovante.");
      return;
    }

    const url = media.url;
    const filename = Date.now() + "_" + (media.filename || "comp");
    const path = "./uploads/" + filename;

    const file = await axios.get(url, {
      responseType:"arraybuffer",
      headers:{ Authorization:`Bearer ${process.env.WHAPI_TOKEN}` }
    });
    fs.writeFileSync(path, file.data);

    const publicUrl = process.env.BASE_URL + "/uploads/" + filename;
    await saveComprovante(sess.awaitingProofFor, publicUrl);

    sendText(from, "📎 Comprovante recebido e anexado!");
    setSession(from,{ awaitingProofFor:null });
    return;
  }

  // Interpretar intenção
  if (text){
    const intent = await interpretIntent(text);

    if (intent.intent.startsWith("boletos")){
      sendText(from,"Selecione beneficiário (implementação reduzida para demonstração)");
      return;
    }

    if (intent.intent === "ver_comprovante"){
      const url = await getComprovante(intent.boletoId);
      if (!url){
        sendText(from,"❌ Nenhum comprovante anexado.");
        return;
      }
      await sendImage(from, url, "📎 Seu comprovante");
      return;
    }

    // fallback: conversa
    const reply = await askAI(text);
    await sendText(from, reply);
  }
};
