const sessions = new Map();
const normalize = p => String(p||"").replace(/@.*/, "");

function setSession(phone,obj){
  const k = normalize(phone);
  sessions.set(k,{ ...(sessions.get(k)||{}), ...obj });
}
function getSession(phone){
  return sessions.get(normalize(phone)) || {};
}

module.exports = { setSession, getSession, normalize };
