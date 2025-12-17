/* =====================================================
   GERENCIADOR DE SESSÕES
   
   Armazena estado temporário de cada usuário WhatsApp
   (ex: boleto atual, índice, aguardando comprovante)
===================================================== */

const sessions = new Map();

/* =====================================================
   NORMALIZAR CHAVE (REMOVE SUFIXO @...)
===================================================== */
function normalize(key) {
  if (!key) return "";
  return String(key).replace(/@.*/, "").trim();
}

/* =====================================================
   OBTER SESSÃO
===================================================== */
function getSession(key) {
  const normalizedKey = normalize(key);
  return sessions.get(normalizedKey) || {};
}

/* =====================================================
   ATUALIZAR SESSÃO (MERGE COM EXISTENTE)
===================================================== */
function setSession(key, data) {
  const normalizedKey = normalize(key);
  const existing = sessions.get(normalizedKey) || {};
  
  sessions.set(normalizedKey, {
    ...existing,
    ...data,
    updatedAt: new Date().toISOString()
  });
}

/* =====================================================
   LIMPAR SESSÃO ESPECÍFICA
===================================================== */
function clearSession(key) {
  const normalizedKey = normalize(key);
  sessions.delete(normalizedKey);
  console.log(`🧹 Sessão ${normalizedKey} limpa`);
}

/* =====================================================
   LIMPAR TODAS AS SESSÕES (ENDPOINT)
===================================================== */
function clearAllSessions(req, res) {
  const count = sessions.size;
  sessions.clear();
  console.log(`🧹 ${count} sessões limpas`);
  
  if (res) {
    return res.json({ 
      success: true, 
      message: `${count} sessões limpas com sucesso` 
    });
  }
  
  return count;
}

/* =====================================================
   LISTAR SESSÕES ATIVAS (DEBUG)
===================================================== */
function listSessions() {
  const list = [];
  sessions.forEach((value, key) => {
    list.push({ key, ...value });
  });
  return list;
}

/* =====================================================
   EXPORTS
===================================================== */
module.exports = {
  getSession,
  setSession,
  clearSession,
  clearAllSessions,
  listSessions
};
