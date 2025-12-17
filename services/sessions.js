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

function clearAllSessions() {
  for (const key in sessions) {
    delete sessions[key];
  }
}


module.exports = {
  getSession,
  setSession,
  clearAllSessions
};
