const sessions = new Map();

function normalize(key) {
  return String(key || "").replace(/@.*/, "");
}

function getSession(key) {
  return sessions.get(normalize(key)) || {};
}

function setSession(key, data) {
  const k = normalize(key);
  sessions.set(k, {
    ...(sessions.get(k) || {}),
    ...data
  });
}

function clearAllSessions(req, res) {
  sessions.clear();
  console.log("🧹 Todas as sessões foram limpas");
  if (res) {
    return res.json({ success: true, message: "Sessões limpas com sucesso" });
  }
}


module.exports = {
  getSession,
  setSession,
  clearAllSessions
};
