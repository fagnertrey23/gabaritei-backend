# 🚀 Deploy do Gabaritei — Render (Backend) + Vercel (Frontend)

Este guia te mostra como colocar o projeto online **sem gastar nada**, usando:
- **Backend:** Render (free tier)
- **Banco:** Supabase (já está configurado, free tier)
- **Frontend:** Vercel (free tier)

---

## Passo 1: Backend no Render

### 1.1 Crie uma conta no Render
Acesse [render.com](https://render.com) e crie uma conta gratuita.

### 1.2 Conecte o repositório
No dashboard do Render, clique em **"New +"** → **"Web Service"** → conecte seu GitHub ou faça upload direto da pasta do projeto.

Escolha a pasta raiz do backend (`d:\Users\Trey\Documents\meu-sistema-questoes\`).

### 1.3 Configure o serviço
| Campo | Valor |
|-------|-------|
| Runtime | Node |
| Build Command | `npm install` |
| Start Command | `node server.js` |
| Region | **Virginia (EUA)** — free tier; São Paulo exige plano pago |

> ⚠️ **Importante:** O free tier do Render só permite região **Virginia (US East)**. A Supabase aceita conexões IPv4 de lá. O código em `server.js` já força `family: 4` no pool PostgreSQL para evitar erro `ENETUNREACH`.

### 1.4 Variáveis de ambiente
No Render, vá em **Environment Variables** e adicione (use **parâmetros separados** — evita problema de IPv6 no Render):

| Chave | Valor |
|-------|-------|
| `DB_HOST` | `db.seu-projeto.supabase.co` (host do Supabase, sem `postgresql://`) |
| `DB_PORT` | `5432` |
| `DB_NAME` | `postgres` |
| `DB_USER` | `postgres` |
| `DB_PASSWORD` | `SUA_SENHA_DO_SUPABASE` |
| `FLOW_API_KEY` | `sk-flow-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX` |
| `FLOW_BASE_URL` | `https://flowcode.lol/v1` |
| `FLOW_MODEL` | `claude-opus-5-5` |
| `GEMINI_API_KEY` | `SUA_CHAVE_GEMINI_AQUI` |
| `JWT_SECRET` | `SUA_CHAVE_JWT_SECRETA_AQUI` |
| `JWT_RESET_SECRET` | `SUA_CHAVE_JWT_RESET_AQUI` |
| `NODE_ENV` | `production` |
| `PORT` | `3001` |

> ⚠️ **Importante:** Não use `DATABASE_URL` completa. Use `DB_HOST` + `DB_PASSWORD` separados — o código em `server.js` monta a conexão forçando `family: 4` (IPv4) pra evitar `ENETUNREACH`.

⚠️ **Nota:** A chave Flow (`sk-flow...`) está desabilitada. O sistema usará automaticamente o Gemini como fallback.

### 1.5 Deploy
Clique em **"Create Web Service"**. O Render vai fazer o build e deploy. Anote a URL gerada (ex: `https://gabaritei-backend.onrender.com`).

---

## Passo 2: Frontend no Vercel

### 2.1 Crie uma conta no Vercel
Acesse [vercel.com](https://vercel.com) e crie uma conta gratuita.

### 2.2 Importe o projeto
Clique em **"Add New"** → **"Project"** → importe o GitHub ou faça upload da pasta `meu-front-questoes/`.

### 2.3 Configure o build
| Campo | Valor |
|-------|-------|
| Framework Preset | Vite |
| Build Command | `npm install && npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install` |

### 2.4 Variável de ambiente
Adicione:
| Chave | Valor |
|-------|-------|
| `VITE_API_URL` | `https://SEU-BACKEND.onrender.com` (substitua pela URL do Render) |

### 2.5 Deploy
Clique em **"Deploy"**. O Vercel vai gerar uma URL tipo `https://gabaritei-front.vercel.app`.

---

## Passo 3: Ajuste o CORS no backend (importante)

O `server.js` já foi atualizado para aceitar **qualquer subdomínio do Vercel** via regex (`/\.vercel\.app$/`). Não precisa editar nada — o CORS já está configurado para:

```javascript
app.use(cors({
  origin: [
    'http://192.168.1.7:5173',
    'http://localhost:5173',
    'http://localhost:3000',
    process.env.FRONTEND_URL,
    // Permite qualquer subdomínio do Vercel (ex: gabaritei-front.vercel.app, gabaritei-git-main.vercel.app)
    /\.vercel\.app$/
  ].filter(Boolean),
  credentials: true
}));
```

> ✅ **Pronto:** Qualquer URL `*.vercel.app` já está liberada automaticamente.

---

## Resumo das URLs

| Serviço | URL | Para que serve |
|---------|-----|----------------|
| Backend (Render) | `https://SEU-BACKEND.onrender.com` | API do sistema |
| Frontend (Vercel) | `https://SEU-FRONTEND.vercel.app` | Interface do usuário |
| Banco (Supabase) | Já configurado | Armazenamento das questões |

---

## Arquivos criados/modificados para o deploy

- `render.yaml` — Configuração do serviço no Render
- `vercel.json` — Configuração do build no Vercel
- `backend.env.example` — Exemplo de variáveis de ambiente do backend
- `meu-front-questoes/.env.example` — Exemplo de variáveis de ambiente do frontend
- `meu-front-questoes/src/config/api.js` — Centraliza a URL da API
- `package.json` (root) — Adicionado script `"start": "node server.js"`

Todos os arquivos do frontend que tinham `http://192.168.1.7:3001` hardcoded foram atualizados para usar `API_URL` da variável de ambiente.
