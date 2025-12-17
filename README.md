# 🤖 Aysha Bot - Chatbot de Boletos via WhatsApp

Sistema de gerenciamento de boletos bancários via WhatsApp integrado com Gmail.

## 📋 Funcionalidades

- ✅ **Monitoramento de Gmail** - Busca automática de PDFs de boletos
- ✅ **Processamento de PDFs** - Extração de dados via IA (OpenAI)
- ✅ **PDFs com Senha** - Suporte a PDFs protegidos
- ✅ **Chatbot WhatsApp** - Interface via WHAPI
- ✅ **Categorização** - Boletos pagos, pendentes e novos
- ✅ **Comprovantes** - Envio e vinculação de comprovantes

## 🏗️ Estrutura do Projeto

```
/app
├── index.js              # Servidor Express principal
├── webhook.js            # Handler de mensagens WhatsApp
├── cron.js               # Tarefas agendadas (Gmail monitor)
├── package.json          # Dependências
├── .env                  # Variáveis de ambiente
│
├── services/
│   ├── ai.js             # Integração OpenAI
│   ├── boletos.js        # CRUD de boletos
│   ├── db.js             # Conexão MySQL
│   ├── gmailMonitor.js   # Monitor de Gmail
│   ├── humanize.js       # Humanizador de mensagens
│   ├── openaiBoleto.js   # Extração via visão
│   ├── pdfPasswordDetector.js
│   ├── pdfProcessor.js   # Processamento de PDFs
│   ├── pdfSenha.js       # PDFs com senha
│   ├── pdfService.js     # Serviço de arquivos
│   ├── pdfSetup.js       # Configuração pdfjs
│   ├── pdfUnlocker.js    # Desbloqueador de PDFs
│   ├── sessions.js       # Gerenciador de sessões
│   ├── users.js          # Consulta de usuários
│   └── whapi.js          # Integração WHAPI
│
└── uploads/pdfs/         # PDFs baixados do Gmail
```

## ⚙️ Variáveis de Ambiente

```env
# Servidor
PORT=3006

# WhatsApp (WHAPI)
WHAPI_BASE=https://gate.whapi.cloud
WHAPI_TOKEN=seu_token

# OpenAI
OPENAI_KEY=sua_chave
OPENAI_MODEL=gpt-4o-mini
OPENAI_MAX_TOKENS=800

# MySQL
DB_HOST=localhost
DB_PORT=3306
DB_NAME=ayshaia
DB_USER=ayshaia
DB_PASS=ayshaia

# Google OAuth (Gmail)
GOOGLE_CLIENT_ID=xxx
GOOGLE_CLIENT_SECRET=xxx
GOOGLE_REDIRECT_URI=xxx
```

## 🚀 Como Executar

### Servidor Principal
```bash
node index.js
# ou com PM2:
pm2 start index.js --name aysha-bot
```

### Cron (Monitor Gmail)
```bash
node cron.js
# ou com PM2:
pm2 start cron.js --name aysha-cron
```

## 📱 Comandos WhatsApp

| Comando | Descrição |
|---------|-----------|
| `boletos` | Abre menu de categorias |
| `menu` | Exibe opções disponíveis |
| `próximo` | Próximo boleto da lista |
| `pular` | Pula PDF com senha |

## 📁 Categorias de Boletos

O sistema categoriza automaticamente os boletos via IA:

| Categoria | Emoji | Exemplos |
|-----------|-------|----------|
| Luz / Energia | 💡 | CPFL, CEMIG, ENEL, COPEL, Light |
| Água | 💧 | SABESP, COPASA, SANEPAR, CEDAE |
| Aluguel | 🏠 | Imobiliárias, Condomínios |
| Telefone / Internet | 📱 | VIVO, CLARO, TIM, NET, SKY |
| Bancos / Financeiras | 🏦 | Bradesco, Itaú, Santander, Nubank |
| Compras / Cartões | 🛒 | Magazine, Americanas, Cartões |
| Outros | 📋 | Demais boletos |

## 🔔 Notificações Automáticas

### Novos Boletos
Quando um novo boleto é detectado no Gmail, o usuário recebe:
```
🔔 Novo boleto detectado!
🏦 CPFL Energia
💰 Valor: R$ 150,00
📅 Vencimento: 15/01/2025
```

### Lembretes
O usuário pode pedir lembretes naturalmente:
- "me lembra em 3 dias"
- "avisa amanhã sobre esse boleto"
- "lembra em uma semana"

### Boletos Vencendo
Notificação automática às 9h para boletos vencendo em 3 dias.

## 🤖 IA Contextual (Aysha)

A Aysha responde de forma humanizada e contextualizada:
- **Sobre boletos**: Mostra menu, cria lembretes, envia código
- **Fora do contexto**: Educadamente redireciona para o sistema
- **Saudações**: Responde de forma amigável

## 📊 Fluxo do Sistema

1. **Gmail Monitor** (cron.js)
   - Busca e-mails com PDFs de boletos
   - Salva PDFs localmente
   - Detecta se tem senha

2. **Processamento**
   - PDFs sem senha: processados automaticamente
   - PDFs com senha: aguarda usuário fornecer senha

3. **Extração IA**
   - Texto do PDF enviado para GPT-4o-mini
   - Extrai: beneficiário, valor, vencimento, código de barras

4. **Interação WhatsApp**
   - Usuário seleciona categoria
   - Navega entre boletos
   - Envia comprovantes

## 📝 Banco de Dados

### Tabela `users`
```sql
id, nome, email, whatsappId, gmail_accessToken, gmail_refreshToken
```

### Tabela `boletos`
```sql
id, userId, beneficiario, pagador, valor, vencimento, codigoBarras, status, pdfId
```

### Tabela `pdf`
```sql
id, userId, gmailMessageId, nomeArquivo, path, isEncrypted, processed, ignored, senha
```

## 🔧 Manutenção

### Limpar Sessões
```
GET /limpar-sessoes
```

### Listar Sessões (Debug)
```
GET /sessoes
```

### Health Check
```
GET /
```

## 📄 Licença

Projeto privado - Todos os direitos reservados.

---

Desenvolvido com 💜 por Aysha AI
