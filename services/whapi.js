const axios = require("axios");
const TOKEN = process.env.WHAPI_TOKEN;

function normalize(to){
  return String(to).replace(/@.*/,"") + "@s.whatsapp.net";
}

async function sendText(to, body){
  try {
    await axios.post("https://gate.whapi.cloud/messages/text", {
      to: normalize(to),
      body
    },{ headers:{ Authorization:`Bearer ${TOKEN}` }});
  } catch(e){
    console.error("Erro sendText:", e.response?.data || e.message);
  }
}

async function sendImage(to, url, caption=""){
  try {
    await axios.post("https://gate.whapi.cloud/messages/image", {
      to: normalize(to),
      media:{ url, caption }
    },{ headers:{ Authorization:`Bearer ${TOKEN}` }});
  } catch(e){
    console.error("Erro sendImage:", e.response?.data || e.message);
  }
}

module.exports = { sendText, sendImage, normalize };
