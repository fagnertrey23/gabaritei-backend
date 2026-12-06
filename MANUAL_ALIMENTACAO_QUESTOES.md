# 📘 MANUAL — Alimentar o Gabaritei com Questões (Local → Online)

> Guia passo a passo para adicionar questões ao sistema localmente e atualizar a versão online (Render + Vercel).
> Guarde este arquivo para consultar sempre que precisar.

---

## 🎯 Visão Geral do Fluxo

```
1. Abre os servidores localmente
   ↓
2. Alimenta questões (JSON import ou IA conversor de texto)
   ↓
3. Testa se tudo funcionou localmente
   ↓
4. Faz commit e push para o GitHub
   ↓
5. Render e Vercel deployam automaticamente
   ↓
6. Testa em produção (online)
```

---

## 📋 Pré-requisitos

Antes de começar, certifique-se de ter instalado:
- **Node.js** (versão 18 ou superior)
- **Git**
- Conta no **GitHub** (repositório `gabaritei-backend` e `gabaritei-frontend`)
- Backend já conectado ao **Supabase** (banco online)

---

## 🏠 PARTE 1 — Ambiente Local

### Passo 1: Abra o terminal na pasta do projeto

```powershell
# No PowerShell ou Git Bash
cd "d:\Users\Trey\Documents\meu-sistema-questoes"
```

### Passo 2: Inicie o backend (terminal 1)

```powershell
npm run dev
# ou, se não tiver script dev:
node server.js
```

- O backend roda em: `http://localhost:3001`
- Deixe este terminal aberto

### Passo 3: Inicie o frontend (terminal 2)

Abra um **novo terminal** na mesma pasta:

```powershell
cd meu-front-questoes
npm run dev
```

- O frontend roda em: `http://localhost:5173`
- Deixe este terminal aberto também

### Passo 4: Acesse o sistema

Abra o navegador em: `http://localhost:5173`

Faça login com um usuário administrador (role `admin`).

---

## 📥 PARTE 2 — Alimentar Questões

Você tem **duas formas** de inserir questões:

---

### OPÇÃO A — Importar arquivo JSON (recomendado para muitas questões)

#### 1. Prepare o arquivo JSON

Crie um arquivo `.json` com este formato (exemplo):

```json
[
  {
    "disciplina": "Português",
    "assunto": "Ortografia",
    "banca": "IBADE",
    "ano": 2026,
    "enunciado": "Assinale a alternativa com a palavra escrita corretamente.",
    "alternativas": {
      "A": "paralização",
      "B": "paralisação",
      "C": "paralizassão",
      "D": "paralizacao"
    },
    "correta": "B",
    "gabarito_comentado": "A forma correta é paralisação, com 's' depois do 'l'."
  }
]
```

Regras importantes:
- O arquivo deve ser um **array** (`[ ... ]`)
- Cada questão é um objeto dentro do array
- `alternativas` deve ser um objeto com chaves `A`, `B`, `C`, `D` (e `E` se houver)
- `correta` deve ser a letra da alternativa correta (ex: `"B"`)
- Campos `disciplina`, `assunto`, `banca`, `ano` podem ser `null` se não souber

#### 2. Importe pelo painel admin

1. Acesse `http://localhost:5173`
2. Vá no **Painel Admin** → aba **Importar JSON**
3. Clique em "Escolher arquivo" e selecione seu `.json`
4. Clique em **Importar**
5. Confira a mensagem de sucesso e o número de questões importadas

---

### OPÇÃO B — Conversor de IA por texto (para copiar/colar de PDF ou site)

#### 1. Cole o texto

1. Acesse `http://localhost:5173`
2. Vá no **Painel Admin** → aba **Texto IA** (ou "Converter Texto")
3. Cole o texto bruto da prova (pode conter várias questões juntas)
4. Clique em **Pré-visualizar** para ver se a IA está identificando as questões corretamente
5. Se estiver correto, clique em **Converter com IA**
6. Confira as questões extraídas e clique em **Salvar/Importar**

> ⚠️ O conversor usa IA (Gemini). Pode demorar alguns segundos. Revise sempre o resultado antes de salvar.

---

### OPÇÃO C — Inserir uma questão por vez (manual)

1. Acesse o **Painel Admin** → aba **Questões** ou **Cadastrar Questão**
2. Preencha todos os campos manualmente
3. Salve

---

## 🧪 PARTE 3 — Testar Localmente

Depois de alimentar as questões:

1. Vá na página principal do sistema (`http://localhost:5173`)
2. Filtre por disciplina, banca, ano, etc.
3. Abra algumas questões e verifique se:
   - O enunciado aparece corretamente
   - As alternativas (A, B, C, D) aparecem
   - O gabarito está correto
4. Tente responder uma questão e verifique se salva no histórico

Se algo estiver errado, corrija localmente antes de subir para online.

---

## 🚀 PARTE 4 — Atualizar a Versão Online

Quando estiver satisfeito com as mudanças locais:

### Passo 1: Verifique o status do Git

```powershell
cd "d:\Users\Trey\Documents\meu-sistema-questoes"
git status
```

Você deve ver os arquivos modificados (ex: `server.js`, banco, etc.)

### Passo 2: Adicione os arquivos

```powershell
git add .
```

> ⚠️ **Não comita arquivos com senhas!** Nunca adicione `.env`, `node_modules/`, ou arquivos com chaves de API.

### Passo 3: Faça o commit

```powershell
git commit -m "feat: adiciona X novas questões de [disciplina]"
```

Exemplos de mensagens:
- `feat: adiciona 50 questões de Português - IBADE 2026`
- `feat: importa questões de Direito Administrativo via JSON`
- `fix: corrige gabarito da questão #123`

### Passo 4: Envie para o GitHub

```powershell
git push origin main
```

---

## ☁️ PARTE 5 — O Que Acontece Depois (Deploy Automático)

Depois do `git push`, acontece automaticamente:

| Serviço | O que faz | Tempo aproximado |
|---------|-----------|------------------|
| **GitHub** | Recebe seu código | Imediato |
| **Render (Backend)** | Detecta o push → faz build → reinicia o servidor | 2-4 minutos |
| **Vercel (Frontend)** | Detecta o push → faz build → atualiza o site | 1-2 minutos |

Você não precisa acessar o dashboard do Render ou Vercel para isso. É automático.

---

## ✅ PARTE 6 — Verificar Online

### Backend (Render)

Acesse no navegador:
```
https://gabaritei-backend.onrender.com/api/health
```

Deve retornar algo como `{"status":"ok"}` ou similar.

### Frontend (Vercel)

Acesse:
```
https://gabaritei-frontend.vercel.app/
```

1. Faça login com usuário admin
2. Vá no painel admin
3. Confira se as novas questões aparecem na lista
4. Teste abrir algumas questões e responder

---

## 📅 CHECKLIST RÁPIDO (resuma para decorar)

```
☐ 1. Abre backend: npm run dev (terminal 1)
☐ 2. Abre frontend: npm run dev (terminal 2)
☐ 3. Importa questões (JSON ou Texto IA)
☐ 4. Testa localmente: http://localhost:5173
☐ 5. Para os servidores (Ctrl+C nos dois terminais)
☐ 6. git add .
☐ 7. git commit -m "sua mensagem"
☐ 8. git push origin main
☐ 9. Aguarda 2-4 min (deploy automático)
☐ 10. Testa online: https://gabaritei-frontend.vercel.app/
```

---

## ⚠️ CUIDADOS IMPORTANTES

| Item | O que fazer |
|------|-------------|
| **.env** | Nunca comita. Contém senhas do Supabase e chaves de IA. |
| **node_modules/** | Nunca comita. Já está no `.gitignore`. |
| **Banco de dados** | Questões inseridas localmente vão para o Supabase online (mesmo banco). Não precisa exportar/importar banco manualmente. |
| **Senhas JWT** | Não altere o `JWT_SECRET` no servidor sem atualizar o frontend. |
| **Render free tier** | O backend "dorme" após 15 min sem acesso. Primeiro acesso do dia pode demorar ~30s. |

---

## 🆘 SOLUÇÃO DE PROBLEMAS

### "As questões não aparecem online"
- Verifique se fez `git push` depois de commitar
- Acesse o Render dashboard → Logs do `gabaritei-backend` para ver erros
- Confirme que o frontend está apontando para a URL correta do backend (`VITE_API_URL`)

### "Erro ao importar JSON"
- Verifique se o JSON está válido (use https://jsonlint.com para validar)
- Confira se o array está entre colchetes `[ ]`

### "Erro de sintaxe no Render"
- Se o Render der `SyntaxError`, verifique se não há texto solto sem `//` no `server.js`

### "Supabase pausado"
- Se o banco ficar inativo por 7 dias, o Supabase pausa. Acesse o sistema uma vez por semana ou use o GitHub Actions de keep-alive (já configurado).

---

## 📞 Resumo dos Comandos (copie e cole)

```powershell
# No terminal 1 (backend)
cd "d:\Users\Trey\Documents\meu-sistema-questoes"
npm run dev

# No terminal 2 (frontend)
cd "d:\Users\Trey\Documents\meu-sistema-questoes\meu-front-questoes"
npm run dev

# Depois de testar, para atualizar online:
cd "d:\Users\Trey\Documents\meu-sistema-questoes"
git add .
git commit -m "feat: adiciona novas questões"
git push origin main
```

---

## 🔗 Links Úteis

- Repositório GitHub: https://github.com/fagnertrey23/gabaritei-backend
- Backend online (Render): https://gabaritei-backend.onrender.com
- Frontend online (Vercel): https://gabaritei-frontend.vercel.app
- Supabase Dashboard: https://app.supabase.com

---

*Última atualização: dezembro de 2026*
*Sistema: Gabaritei — Sistema de Questões de Concurso Público*
