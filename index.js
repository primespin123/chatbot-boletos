require("dotenv").config();
const express = require("express");
const webhook = require("./webhook");
const { clearAllSessions } = require("./services/sessions");


const app = express();
app.use(express.json({ verify: (req,res,buf)=> req.rawBody = buf.toString() }));

app.get("/", (req,res) => res.send("🤖 Aysha Bot Online — Refatorada!"));

app.post("/webhook", webhook);
app.post("/webhook/messages", webhook);
app.get("/limpaarsessao", clearAllSessions)

app.listen(process.env.PORT || 3000, () => {
  console.log("🚀 Bot rodando refatorado na porta", process.env.PORT || 3000);
});
