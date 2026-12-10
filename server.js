const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const multer = require('multer');
const dns = require('dns');
const { promisify } = require('util');
require('dotenv').config();

// FORÇA IPv4 no Node.js inteiro
dns.setDefaultResultOrder('ipv4first');

// Define o fuso horário para o de Brasília para todo o processo Node.js
process.env.TZ = 'America/Sao_Paulo';

// Pool será inicializado após resolver IPv4
let pool;

// Função assíncrona para criar pool com IPv4 resolvido
async function inicializarPool() {
  const dbHost = process.env.DB_HOST || (process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : 'localhost');
  let dbHostIpv4 = dbHost;

  // Resolve DNS para IPv4 explicitamente (await)
  try {
    const lookup = promisify(dns.lookup);
    const { address } = await lookup(dbHost, { family: 4 });
    dbHostIpv4 = address;
    console.log(`[DB] Resolved ${dbHost} -> ${address} (IPv4)`);
  } catch (err) {
    console.warn(`[DB] Could not resolve ${dbHost} to IPv4, using hostname:`, err.message);
  }

  pool = new Pool({
    host: dbHostIpv4,
    port: process.env.DB_PORT ? parseInt(process.env.DB_PORT) : 5432,
    database: process.env.DB_NAME || 'postgres',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || (process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).password : ''),
    family: 4,
    ssl: { rejectUnauthorized: false }
  });

  return pool;
}

// Inicializa pool imediatamente
inicializarPool().catch(err => {
  console.error('[DB] Falha ao inicializar pool:', err);
  process.exit(1);
});

const JWT_SECRET = 'rengafusher23@#'; // IMPORTANTE: Troque por uma chave segura e guarde em variáveis de ambiente
const JWT_RESET_SECRET = 'outrachavesecretareset23@#'; // Chave SEPARADA para redefini��o de senha

// Função para limpar o campo 'correta' proveniente de extração de IA ou input do usuário
// Ex: "Letra A" -> "A", "Gabarito: A" -> "A", "Alternativa A" -> "A", "A)" -> "A", "A e B" -> "A e B"
function normalizarAlternativas(valor) {
    if (valor === undefined || valor === null) return '';
    // Se for n�mero, converte para letra (1=A, 2=B, 3=C...)
    if (typeof valor === 'number') {
        return String.fromCharCode(64 + Math.floor(valor));
    }
    // Se for array, pega o primeiro elemento
    if (Array.isArray(valor)) {
        if (valor.length === 0) return '';
        const primeiro = valor[0];
        if (typeof primeiro === 'number') {
            return String.fromCharCode(64 + Math.floor(primeiro));
        }
        return normalizarAlternativas(primeiro);
    }
    // Se for objeto, tenta pegar a primeira chave/valor comum
    if (typeof valor === 'object') {
        // Se tiver propriedade 'correta', usa ela
        if ('correta' in valor) return normalizarAlternativas(valor.correta);
        if ('value' in valor) return normalizarAlternativas(valor.value);
        const chaves = Object.keys(valor);
        if (chaves.length > 0) return String(chaves[0]);
        return '';
    }
    let str = String(valor).toUpperCase().trim().replace(/\s+/g, ' ');
    // Remove acentos e caracteres especiais
    str = str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    
    // Adicionado para tratar "Certo" e "Errado"
    if (str === 'CERTO') return 'C';
    if (str === 'ERRADO') return 'E';

    return str;
}

// Usada apenas em inserts de extra��o: limpa texto como "Letra A", "Gabarito: A e B", etc.
// IMPORTANTE: N�o extrai letras do texto da alternativa (ex: "Certo" -> "C" � errado!)
// Apenas normaliza se j� for uma letra A-E, ou converte n�mero para letra
function extrairAlternativaCorreta(valor) {
    if (!valor) return 'A';
    // Se for n�mero, converte para letra (1=A, 2=B, 3=C...)
    if (typeof valor === 'number') {
        return String.fromCharCode(64 + Math.floor(valor));
    }
    const str = String(valor).toUpperCase().trim();

    // Adicionado para tratar "Certo" e "Errado" na extra��o/inser��o
    if (str === 'CERTO') return 'C';
    if (str === 'ERRADO') return 'E';

    // Se j� for uma letra A-E, retorna diretamente
    if (/^[A-E]$/.test(str)) {
        return str;
    }
    // Se tiver formato "LETRA" (ex: "A" "B"), extrai a letra
    const letraMatch = str.match(/^([A-E])$/);
    if (letraMatch) {
        return letraMatch[1];
    }
    // Caso contr�rio, retorna 'A' como fallback (considerando que n�o conseguiu identificar)
    return 'A';
}

// Função automática para criar as tabelas e otimizações
const inicializarBanco = async () => {
  try {
    // Se a variável de ambiente RESET_DB for 'true', apaga todas as tabelas
    if (process.env.RESET_DB === 'true') {
      console.log('RESET_DB está configurado como true. Apagando todas as tabelas...');
      await pool.query('DROP TABLE IF EXISTS historico_respostas CASCADE;'); // CASCADE para remover dependências
      await pool.query('DROP TABLE IF EXISTS questoes CASCADE;');
      await pool.query('DROP TABLE IF EXISTS usuarios CASCADE;');
      console.log('Todas as tabelas apagadas com sucesso.');
    }

    // 1. Tabela de Usuários
    await pool.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        senha VARCHAR(255) NOT NULL,
        nome VARCHAR(255),
        data_criacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    // Garante que a coluna 'role' exista, mesmo se a tabela já existia
    await pool.query(`
      ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS role VARCHAR(50) NOT NULL DEFAULT 'user';
    `);
    // Garante que a coluna 'nome' exista em tabelas já criadas anteriormente
    await pool.query(`
      ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nome VARCHAR(255);
    `);
    // Garante que a coluna 'foto_url' exista para persistir a foto de perfil entre dispositivos
    await pool.query(`
      ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS foto_url TEXT;
    `);
    // Garante que a coluna 'ultimo_acesso' exista para rastrear quando o usuario acessou pela ultima vez
    await pool.query(`
      ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ultimo_acesso TIMESTAMP;
    `);

    // 2. Tabela de Questões
    await pool.query(`
      CREATE TABLE IF NOT EXISTS questoes (
        id SERIAL PRIMARY KEY,
        enunciado TEXT NOT NULL,
        alternativas JSONB NOT NULL,
        correta VARCHAR(10) NOT NULL,
        disciplina TEXT NOT NULL,
        assunto TEXT NOT NULL,
        gabarito_comentado TEXT
      );
    `);
    // Remove trigger e fun��o existentes ANTES de qualquer altera��o de tipo de coluna.
    // Isso evita o erro: "cannot alter type of a column used in a trigger definition"
    // que ocorre porque o trigger function preencher_assunto_pai() referencia NEW.assunto.
    await pool.query(`DROP TRIGGER IF EXISTS trigger_preencher_assunto_pai ON questoes;`);
    await pool.query(`DROP FUNCTION IF EXISTS preencher_assunto_pai();`);

    // Garante que as colunas 'banca' e 'ano' existam, permitindo nulos por enquanto para retrocompatibilidade
    await pool.query(`
      ALTER TABLE questoes ADD COLUMN IF NOT EXISTS banca VARCHAR(255);
    `);
    await pool.query(`
      ALTER TABLE questoes ADD COLUMN IF NOT EXISTS ano INT;
    `);

    // Aumenta o tamanho da coluna correta para aceitar m�ltiplas alternativas (ex: "A e B")
    await pool.query(`
      ALTER TABLE questoes ALTER COLUMN correta TYPE VARCHAR(10);
    `);

    // Coluna assunto_pai para hierarquia de assuntos
    await pool.query(`
      ALTER TABLE questoes ADD COLUMN IF NOT EXISTS assunto_pai TEXT;
    `);
    // Preenche assunto_pai para registros existentes que est�o NULL
    await pool.query(`
      UPDATE questoes 
      SET assunto_pai = 
        CASE 
          WHEN POSITION(',' IN assunto) > 0 THEN TRIM(SUBSTRING(assunto FROM 1 FOR POSITION(',' IN assunto) - 1))
          WHEN POSITION(' - ' IN assunto) > 0 THEN TRIM(SUBSTRING(assunto FROM 1 FOR POSITION(' - ' IN assunto) - 1))
          ELSE TRIM(assunto)
        END
      WHERE assunto_pai IS NULL AND assunto IS NOT NULL;
    `);

    // Altera o tipo das colunas para TEXT para acomodar strings mais longas
    await pool.query(`
      ALTER TABLE questoes ALTER COLUMN disciplina TYPE TEXT;
    `);
    await pool.query(`
      ALTER TABLE questoes ALTER COLUMN assunto TYPE TEXT;
    `);
    await pool.query(`
      ALTER TABLE questoes ALTER COLUMN banca TYPE TEXT;
    `);

    // Adiciona coluna para imagens (URLs) associadas � quest�o
    await pool.query(`
      ALTER TABLE questoes ADD COLUMN IF NOT EXISTS imagens JSONB;
    `);

    // Trigger function para preencher assunto_pai automaticamente
    await pool.query(`
      CREATE OR REPLACE FUNCTION preencher_assunto_pai()
      RETURNS TRIGGER AS $$
      BEGIN
        IF NEW.assunto_pai IS NULL AND NEW.assunto IS NOT NULL THEN
          NEW.assunto_pai := CASE
            WHEN POSITION(',' IN NEW.assunto) > 0 THEN TRIM(SUBSTRING(NEW.assunto FROM 1 FOR POSITION(',' IN NEW.assunto) - 1))
            WHEN POSITION(' - ' IN NEW.assunto) > 0 THEN TRIM(SUBSTRING(NEW.assunto FROM 1 FOR POSITION(' - ' IN NEW.assunto) - 1))
            ELSE TRIM(NEW.assunto)
          END;
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await pool.query(`
      CREATE TRIGGER trigger_preencher_assunto_pai
      BEFORE INSERT OR UPDATE OF assunto ON questoes
      FOR EACH ROW
      EXECUTE FUNCTION preencher_assunto_pai();
    `);

    // 3. Tabela de Histórico (Para gerar estatísticas depois)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS historico_respostas (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
        questao_id INT REFERENCES questoes(id) ON DELETE CASCADE,
        acertou BOOLEAN NOT NULL,
        data_resposta TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Tabela de Comentários
    await pool.query(`
      CREATE TABLE IF NOT EXISTS comentarios (
        id SERIAL PRIMARY KEY,
        texto TEXT NOT NULL,
        questao_id INT REFERENCES questoes(id) ON DELETE CASCADE NOT NULL,
        user_id INT REFERENCES usuarios(id) ON DELETE CASCADE NOT NULL,
        autor_email VARCHAR(255) NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 4. Índices de Otimização (Buscas ultra-rápidas)
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_comentarios_questao_id ON comentarios (questao_id);
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_questoes_disciplina ON questoes (disciplina);
      CREATE INDEX IF NOT EXISTS idx_questoes_assunto ON questoes (assunto);
      CREATE INDEX IF NOT EXISTS idx_questoes_banca ON questoes (banca);
      CREATE INDEX IF NOT EXISTS idx_questoes_ano ON questoes (ano);
    `);

    // 5. TABELA DE CADERNOS DE QUESTÕES (Sistema de Cadernos)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS cadernos (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
        nome VARCHAR(255) NOT NULL,
        filtros JSONB NOT NULL DEFAULT '{}',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_cadernos_user_id ON cadernos (user_id);`);

    // Tabela de progresso dentro do caderno (questões já respondidas)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS caderno_progresso (
        id SERIAL PRIMARY KEY,
        caderno_id INT REFERENCES cadernos(id) ON DELETE CASCADE,
        user_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
        questao_id INT REFERENCES questoes(id) ON DELETE CASCADE,
        respondida BOOLEAN DEFAULT false,
        acertou BOOLEAN,
        data_resposta TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(caderno_id, user_id, questao_id)
      );
    `);

    // 6. TABELA DE VOTOS EM COMENTÁRIOS (Upvotes/Downvotes)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS comentario_votos (
        id SERIAL PRIMARY KEY,
        comentario_id INT REFERENCES comentarios(id) ON DELETE CASCADE,
        user_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
        voto SMALLINT NOT NULL CHECK (voto IN (1, -1)),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(comentario_id, user_id)
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_comentario_votos_comentario ON comentario_votos (comentario_id);`);

    // 7. TABELA DE SIMULADOS
    await pool.query(`
      CREATE TABLE IF NOT EXISTS simulados (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
        nome VARCHAR(255),
        total_questoes INT NOT NULL,
        tempo_limite_segundos INT,
        filtros JSONB DEFAULT '{}',
        status VARCHAR(20) DEFAULT 'em_andamento' CHECK (status IN ('em_andamento', 'finalizado', 'pausado')),
        tempo_gasto_segundos INT DEFAULT 0,
        acertos INT DEFAULT 0,
        erros INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        finalizado_em TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS simulado_respostas (
        id SERIAL PRIMARY KEY,
        simulado_id INT REFERENCES simulados(id) ON DELETE CASCADE,
        questao_id INT REFERENCES questoes(id) ON DELETE CASCADE,
        alternativa_marcada VARCHAR(10),
        acertou BOOLEAN,
        tempo_na_questao_segundos INT DEFAULT 0,
        ordem INT NOT NULL,
        respondida_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 8. TABELA DE ATIVIDADE DIÁRIA (Gamificação - Streak)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_atividade_diaria (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES usuarios(id) ON DELETE CASCADE,
        data DATE NOT NULL DEFAULT CURRENT_DATE,
        questoes_respondidas INT DEFAULT 0,
        UNIQUE(user_id, data)
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_user_atividade_user_data ON user_atividade_diaria (user_id, data);`);

    // 9. TABELA DE METAS DIÁRIAS
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_metas (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES usuarios(id) ON DELETE CASCADE UNIQUE,
        meta_questoes_diaria INT DEFAULT 20,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 6. SEEDING: Verifica se a tabela está vazia e insere dados iniciais"
    const res = await pool.query('SELECT COUNT(*) FROM questoes');
    if (res.rows[0].count === '0') {
      console.log('Tabela de questões vazia. Inserindo dados iniciais...');
      const seedData = [
        {
          enunciado: "Qual das seguintes alternativas é uma tecnologia de banco de dados comumente usada para buscas ultra-rápidas por palavras-chave?",
          alternativas: { "A": "PostgreSQL", "B": "Redis", "C": "Elasticsearch", "D": "SQLite" },
          correta: "C",
          disciplina: "Tecnologia da Informação",
          assunto: "Motores de Busca e Indexação",
          banca: "TechProvas",
          ano: 2023,
          gabarito_comentado: "O Elasticsearch é um motor de busca distribuído baseado no Lucene. Ele indexa os dados em formato JSON e permite buscas textuais complexas extremamente rápidas."
        },
        {
          enunciado: "No contexto de React, qual Hook é usado para executar efeitos colaterais em componentes funcionais, como buscar dados ou manipular o DOM?",
          alternativas: { "A": "useState", "B": "useEffect", "C": "useContext", "D": "useReducer" },
          correta: "B",
          disciplina: "Desenvolvimento Web",
          assunto: "Frameworks Frontend",
          banca: "DevConcursos",
          ano: 2022,
          gabarito_comentado: "O Hook useEffect é usado para executar efeitos colaterais após a renderização do componente, como chamadas de API, assinaturas ou manipulação direta do DOM."
        }
      ];

      for (const q of seedData) {
        await pool.query(
          `INSERT INTO questoes (enunciado, alternativas, correta, disciplina, assunto, banca, ano, gabarito_comentado, imagens) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [q.enunciado, q.alternativas, q.correta, q.disciplina, q.assunto, q.banca, q.ano, q.gabarito_comentado, JSON.stringify([])]
        );
      }
      console.log('Dados iniciais inseridos com sucesso!');
    }

    console.log("Banco de dados inicializado e otimizado com sucesso!");
  } catch (err) {
    console.error("Erro ao inicializar o banco de dados:", err);
  }
};

// Inicializa pool e banco sequencialmente
async function iniciarServidor() {
  try {
    await inicializarPool();
    await inicializarBanco();

    const app = express();
    const PORT = process.env.PORT || 3001;

    app.use(cors({
  origin: [
    'http://192.168.1.7:5173',
    'http://localhost:5173',
    'http://localhost:5176',
    'http://localhost:3000',
    process.env.FRONTEND_URL,
    // Permite qualquer subdomínio do Vercel (ex: gabaritei-front.vercel.app, gabaritei-git-main.vercel.app)
    /\.vercel\.app$/
  ].filter(Boolean),
  credentials: true
}));
app.use(express.json());

// Middleware para verificar o token JWT
const verificarToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Formato "Bearer TOKEN"

  if (!token) {
    return res.status(401).json({ erro: "Acesso negado. Nenhum token fornecido." });
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ erro: "Token inválido ou expirado." });
    }
    req.user = decoded; // Adiciona as informações do usuário (id, role) à requisição
    next();
  });
};

// Middleware para verificar o privilégio de administrador
const verificarAdmin = (req, res, next) => {
    verificarToken(req, res, () => { // verificarToken já trata 401/403 e chama next()
        if (res.headersSent) { // Se verificarToken já enviou uma resposta, pare
            return;
        }
        if (!req.user || req.user.role !== 'admin') {
            return res.status(403).json({ erro: "Acesso negado. Necessita de privilégios de administrador." });
        }
        next();
    });
};

// Middleware para verificar o token JWT opcionalmente
const verificarTokenOpcional = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    req.user = null;
    return next();
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      req.user = null;
    } else {
      req.user = decoded;
    }
    next();
  });
};

// --- ROTAS DE AUTENTICA��O ---

// ROTA: Registrar um novo usuário
app.post('/api/auth/registrar', async (req, res) => {
  const { email, senha } = req.body;
  if (!email || !senha || senha.length < 6) {
    return res.status(400).json({ erro: "Email e uma senha com no mínimo 6 caracteres são obrigatórios." });
  }

  try {
    const hashedSenha = await bcrypt.hash(senha, 10); // Gera o hash da senha
    const role = email === 'admin@admin.com' ? 'admin' : 'user'; // Atribui o role com base no email
    const novoUsuario = await pool.query(
      'INSERT INTO usuarios (email, senha, role) VALUES ($1, $2, $3) RETURNING id, email, role',
      [email, hashedSenha, role]
    );
    res.status(201).json(novoUsuario.rows[0]);
  } catch (err) {
    if (err.code === '23505') { // Código de violação de chave única (email já existe)
      return res.status(409).json({ erro: "Este email já está em uso." });
    }
    console.error("Erro ao registrar usuário:", err);
    res.status(500).json({ erro: "Erro interno ao registrar usuário." });
  }
});
// ROTA: Registrar um novo usuário (alias em inglês para compatibilidade com o frontend)
app.post('/api/auth/register', async (req, res) => {
  const { email, senha } = req.body;
  if (!email || !senha || senha.length < 6) {
    return res.status(400).json({ erro: "Email e uma senha com no mínimo 6 caracteres são obrigatórios." });
  }

  try {
    const hashedSenha = await bcrypt.hash(senha, 10);
    const role = email === 'admin@admin.com' ? 'admin' : 'user';
    const novoUsuario = await pool.query(
      'INSERT INTO usuarios (email, senha, role) VALUES ($1, $2, $3) RETURNING id, email, role',
      [email, hashedSenha, role]
    );
    res.status(201).json(novoUsuario.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: "Este email já está em uso." });
    }
    console.error("Erro ao registrar usuário:", err);
    res.status(500).json({ erro: "Erro interno ao registrar usuário." });
  }
});


// ROTA: Fazer login
app.post('/api/auth/login', async (req, res) => {
const { email, senha } = req.body;
if (!email || !senha) {
return res.status(400).json({ erro: "Email e senha são obrigatórios." });
}

try {
const userResult = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
if (userResult.rows.length === 0) {
  return res.status(401).json({ erro: "Credenciais inválidas." }); // Usuário não encontrado
}

const user = userResult.rows[0];
const senhaValida = await bcrypt.compare(senha, user.senha);

if (!senhaValida) {
  return res.status(401).json({ erro: "Credenciais inválidas." }); // Senha incorreta
}

const token = jwt.sign({ id: user.id, role: user.role, email: user.email }, JWT_SECRET, { expiresIn: '8h' }); // Gera o token, incluindo email no payload
await pool.query('UPDATE usuarios SET ultimo_acesso = NOW() WHERE id = $1', [user.id]);
    res.json({ token, user: { id: user.id, email: user.email, role: user.role } });
} catch (err) {
console.error("Erro ao fazer login:", err);
res.status(500).json({ erro: "Erro interno ao fazer login." });
}
});

// NOVA ROTA: Alterar senha do usuário logado
app.post('/api/auth/alterar-senha', verificarToken, async (req, res) => {
  const { senhaAtual, novaSenha } = req.body;
  const userId = req.user.id;

  if (!senhaAtual || !novaSenha) {
    return res.status(400).json({ erro: "Senha atual e nova senha são obrigatórias." });
  }

  if (novaSenha.length < 6) {
    return res.status(400).json({ erro: "A nova senha deve ter no mínimo 6 caracteres." });
  }

  try {
    const userResult = await pool.query('SELECT * FROM usuarios WHERE id = $1', [userId]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ erro: "Usuário não encontrado." });
    }

    const user = userResult.rows[0];
    const senhaValida = await bcrypt.compare(senhaAtual, user.senha);
    if (!senhaValida) {
      return res.status(401).json({ erro: "Senha atual incorreta." });
    }

    const hashedSenha = await bcrypt.hash(novaSenha, 10);
    await pool.query('UPDATE usuarios SET senha = $1 WHERE id = $2', [hashedSenha, userId]);

    res.json({ mensagem: "Senha alterada com sucesso!" });
  } catch (err) {
    console.error("Erro ao alterar senha:", err);
    res.status(500).json({ erro: "Erro interno ao alterar senha." });
  }
});

// NOVA ROTA: Alterar nome de usuário do usuário logado
app.post('/api/auth/alterar-nome', verificarToken, async (req, res) => {
  const { nome } = req.body;
  const userId = req.user.id;

  if (!nome || !nome.trim()) {
    return res.status(400).json({ erro: "O nome é obrigatório." });
  }

  const nomeTrimmed = nome.trim();

  if (nomeTrimmed.length > 255) {
    return res.status(400).json({ erro: "O nome deve ter no máximo 255 caracteres." });
  }

  try {
    const userResult = await pool.query('SELECT * FROM usuarios WHERE id = $1', [userId]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ erro: "Usuário não encontrado." });
    }

    await pool.query('UPDATE usuarios SET nome = $1 WHERE id = $2', [nomeTrimmed, userId]);

    res.json({ mensagem: "Nome alterado com sucesso!", nome: nomeTrimmed });
  } catch (err) {
    console.error("Erro ao alterar nome:", err);
    res.status(500).json({ erro: "Erro interno ao alterar nome." });
  }
});

// NOVA ROTA: Salvar URL da foto de perfil do usuario logado (persiste entre dispositivos)
app.post('/api/auth/alterar-foto', verificarToken, async (req, res) => {
  const { foto_url } = req.body;
  const userId = req.user.id;

  if (!foto_url) {
    return res.status(400).json({ erro: 'A URL da foto é obrigatória.' });
  }

  try {
    const userResult = await pool.query('SELECT * FROM usuarios WHERE id = $1', [userId]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    await pool.query('UPDATE usuarios SET foto_url = $1 WHERE id = $2', [foto_url, userId]);

    res.json({ mensagem: 'Foto atualizada com sucesso!', foto_url });
  } catch (err) {
    console.error('Erro ao alterar foto:', err);
    res.status(500).json({ erro: 'Erro interno ao alterar foto.' });
  }
});

// NOVA ROTA: Verificar o token e retornar dados do usuário
app.get('/api/auth/verify-token', verificarToken, async (req, res) => {
try {
    const userId = req.user.id; // ID do usuário vem do token decodificado pelo middleware verificarToken

    const userResult = await pool.query('SELECT id, email, nome, role, foto_url, ultimo_acesso FROM usuarios WHERE id = $1', [userId]);
    const userFromDb = userResult.rows[0];

    if (!userFromDb) {
        return res.status(404).json({ erro: "Usuário não encontrado no banco de dados." });
    }

    // Atualiza o último_acesso do usuário
    await pool.query('UPDATE usuarios SET ultimo_acesso = NOW() WHERE id = $1', [userFromDb.id]);

    // Retorna os dados do usuário atualizados do banco de dados
    res.json({ user: userFromDb });

} catch (error) {
    console.error("Erro ao verificar token:", error);
    res.status(500).json({ erro: "Erro interno do servidor ao verificar token." });
}
});

// ROTA: Solicitar redefini��o de senha
app.post('/api/auth/forgot-password', async (req, res) => {
    const { email } = req.body;

    if (!email) {
        return res.status(400).json({ erro: "O e-mail � obrigat�rio." });
    }

    try {
        const userResult = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);

        // Por seguran�a, SEMPRE retorne sucesso, mesmo que o email n�o exista.
        // Isso previne que um atacante descubra quais e-mails est�o cadastrados.
        if (userResult.rows.length === 0) {
            console.log(`[Forgot-PW] Tentativa de redefini��o para e-mail n�o cadastrado: ${email}`);
            return res.json({ mensagem: "Se um usu�rio com este e-mail existir, um link de redefini��o foi enviado." });
        }

        const user = userResult.rows[0];

        // Gera um token de redefini��o com validade curta (ex: 15 minutos)
        const resetToken = jwt.sign({ id: user.id }, JWT_RESET_SECRET, { expiresIn: '15m' });

        // URL que o usu�rio ir� clicar no e-mail
        // ATEN��O: Altere 'http://localhost:5173' para a URL do seu frontend em produ��o
        const resetUrl = `http://localhost:5173/reset-password/${resetToken}`;

        // --- CONFIGURA��O DO ENVIO DE E-MAIL (usando nodemailer) ---
        // **IMPORTANTE**: Substitua com suas credenciais de e-mail reais.
        // Recomendo usar vari�veis de ambiente (process.env) para isso.
        const transporter = nodemailer.createTransport({
            host: "smtp.gmail.com", // Exemplo para Gmail
            port: 587,
            secure: false, // true para porta 465, false para outras
            auth: {
                user: 'seu-email@gmail.com', // SEU_EMAIL
                pass: 'sua-senha-de-app',    // SUA_SENHA_DE_APP (n�o a senha normal)
            },
        });

        const mailOptions = {
            from: '"Meu Sistema de Quest�es" <no-reply@meusistema.com>',
            to: user.email,
            subject: 'Redefini��o de Senha',
            html: `
                <h1>Redefini��o de Senha</h1>
                <p>Voc� solicitou a redefini��o de sua senha no Meu Sistema de Quest�es.</p>
                <p>Clique no link abaixo para criar uma nova senha. Este link � v�lido por 15 minutos.</p>
                <a href="${resetUrl}" style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Redefinir Senha</a>
                <p>Se voc� n�o solicitou isso, por favor, ignore este e-mail.</p>
            `
        };

        await transporter.sendMail(mailOptions);
        
        console.log(`[Forgot-PW] Link de redefini��o enviado para: ${email}`);
        res.json({ mensagem: "Se um usu�rio com este e-mail existir, um link de redefini��o foi enviado." });

    } catch (err) {
        console.error("Erro em /api/auth/forgot-password:", err);
        // N�o vaze o erro para o cliente, mas retorne a mensagem gen�rica.
        res.json({ mensagem: "Se um usu�rio com este e-mail existir, um link de redefini��o foi enviado." });
    }
});

// ROTA: Redefinir a senha com o token
app.post('/api/auth/reset-password/:token', async (req, res) => {
    const { token } = req.params;
    const { password } = req.body;

    if (!token || !password || password.length < 6) {
        return res.status(400).json({ erro: "Token e uma nova senha com no m�nimo 6 caracteres s�o obrigat�rios." });
    }

    try {
        // Verifica o token usando a SECRET de redefini��o
        const decoded = jwt.verify(token, JWT_RESET_SECRET);
        
        const userId = decoded.id;
        const hashedSenha = await bcrypt.hash(password, 10);

        const updateResult = await pool.query(
            'UPDATE usuarios SET senha = $1 WHERE id = $2',
            [hashedSenha, userId]
        );

        if (updateResult.rowCount === 0) {
            return res.status(404).json({ erro: "Usu�rio n�o encontrado. O token pode ser inv�lido." });
        }

        res.json({ mensagem: "Senha redefinida com sucesso! Voc� j� pode fazer o login." });

    } catch (err) {
        if (err instanceof jwt.TokenExpiredError) {
            return res.status(401).json({ erro: "Token expirado. Por favor, solicite a redefini��o novamente." });
        }
        if (err instanceof jwt.JsonWebTokenError) {
            return res.status(401).json({ erro: "Token inv�lido." });
        }
        console.error("Erro em /api/auth/reset-password:", err);
        res.status(500).json({ erro: "Erro interno ao redefinir a senha." });
    }
});

// ROTA: Validar o token de redefini��o de senha
app.get('/api/auth/reset-password/:token', async (req, res) => {
    const { token } = req.params;

    try {
        jwt.verify(token, JWT_RESET_SECRET);
        res.json({ valid: true });
    } catch (err) {
        if (err instanceof jwt.TokenExpiredError) {
            return res.status(401).json({ valid: false, erro: "Token expirado. Por favor, solicite a redefini��o novamente." });
        }
        if (err instanceof jwt.JsonWebTokenError) {
            return res.status(401).json({ valid: false, erro: "Token inv�lido." });
        }
        console.error("Erro em /api/auth/reset-password/:token:", err);
        res.status(500).json({ valid: false, erro: "Erro interno ao validar o token." });
    }
});

// ROTA 1: Buscar questões COM PAGINAÇÃO e totalizadores
app.get('/api/questoes', verificarTokenOpcional, async (req, res) => {
    // Recebe a página e o limite da URL, com valores padrão se não informados
    const { disciplina, assunto, assunto_pai, banca, ano, status, page = 1, limit = 5 } = req.query;
    const userId = req.user ? req.user.id : null;
    
    // Calcula quantas questões pular (OFFSET)
    const offset = (page - 1) * limit;
    
    let whereClauses = [];
    let queryParams = [];
    
    const addParam = (val) => {
        queryParams.push(val);
        return `$${queryParams.length}`;
    };

    if (disciplina) {
        whereClauses.push(`LOWER(q.disciplina) = LOWER(${addParam(disciplina)})`);
    }

    if (assunto) {
        whereClauses.push(`LOWER(q.assunto) = LOWER(${addParam(assunto)})`);
    }

    if (assunto_pai) {
        whereClauses.push(`LOWER(q.assunto_pai) = LOWER(${addParam(assunto_pai)})`);
    }

    if (banca) {
        whereClauses.push(`LOWER(q.banca) = LOWER(${addParam(banca)})`);
    }

    if (ano) {
        whereClauses.push(`q.ano = ${addParam(ano)}`);
    }

    // Processamento dos filtros de status, que dependem do usuário estar logado
    if (status && userId) {
        const statusFilters = status.split(',');

        if (statusFilters.includes('respondidas')) {
            whereClauses.push(`EXISTS (SELECT 1 FROM historico_respostas hr WHERE hr.questao_id = q.id AND hr.user_id = ${addParam(userId)})`);
        }
        if (statusFilters.includes('nao_respondidas')) {
            whereClauses.push(`NOT EXISTS (SELECT 1 FROM historico_respostas hr WHERE hr.questao_id = q.id AND hr.user_id = ${addParam(userId)})`);
        }
        if (statusFilters.includes('corretas')) {
            whereClauses.push(`EXISTS (SELECT 1 FROM historico_respostas hr WHERE hr.questao_id = q.id AND hr.user_id = ${addParam(userId)} AND hr.acertou = TRUE)`);
        }
        if (statusFilters.includes('incorretas')) {
            // Apenas questões que o usuário respondeu e NUNCA acertou
            whereClauses.push(`q.id IN (
                SELECT questao_id 
                FROM historico_respostas 
                WHERE user_id = ${addParam(userId)} 
                GROUP BY questao_id 
                HAVING bool_or(acertou) = FALSE
            )`);
        }
    }

    const whereString = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // A query de total não precisa de LIMIT e OFFSET
    const queryTextTotal = `SELECT COUNT(*) FROM questoes q ${whereString}`;
    const totalParams = [...queryParams]; // Clona os parâmetros para a query de total

    // Adiciona parâmetros de paginação para a query principal
    const limitParam = addParam(limit);
    const offsetParam = addParam(offset);
    const queryTextQuestoes = `SELECT q.id, q.enunciado, q.alternativas, q.disciplina, q.assunto, q.assunto_pai, q.banca, q.ano, q.imagens FROM questoes q ${whereString} ORDER BY q.id LIMIT ${limitParam} OFFSET ${offsetParam}`;

    try {
        // Promise.all executa as duas consultas ao mesmo tempo (mais rápido)
        const [resultadoQuestoes, resultadoTotal] = await Promise.all([
            pool.query(queryTextQuestoes, queryParams),
            pool.query(queryTextTotal, totalParams)
        ]);

        const totalItems = parseInt(resultadoTotal.rows[0].count);

        // Devolve no formato que o Frontend (App.jsx) está esperando
        res.json({
            data: resultadoQuestoes.rows,
            total: totalItems,
            currentPage: parseInt(page),
            totalPages: Math.ceil(totalItems / limit)
        });
    } catch (err) {
        console.error("Erro ao buscar questões:", err);
        res.status(500).json({ erro: "Erro ao buscar questões no banco de dados." });
    }
});

// ROTA 2: Verificar a resposta E SALVAR NO HISTÓRICO
app.post('/api/responder', verificarToken, async (req, res) => {
    const { questaoId, alternativaMarcada } = req.body;
    const userId = req.user.id; // ID do usuário vem do token verificado

    console.log('[/api/responder] Recebido:', { questaoId, alternativaMarcada, userId });

    try {
        const resultado = await pool.query('SELECT correta, gabarito_comentado FROM questoes WHERE id = $1', [questaoId]);
        
        if (resultado.rows.length === 0) {
            return res.status(404).json({ erro: "Questão não encontrada." });
        }

        const questao = resultado.rows[0];

        if (!alternativaMarcada) {
            return res.status(400).json({ erro: "A propriedade 'alternativaMarcada' é obrigatória." });
        }

        const corretaNormalizada = normalizarAlternativas(questao.correta);
        const marcadaNormalizada = normalizarAlternativas(alternativaMarcada);
        const acertou = corretaNormalizada === marcadaNormalizada;
        
        // Busca o histórico ANTERIOR a essa resposta
        const historicoAnterior = await pool.query(
            'SELECT acertou, data_resposta FROM historico_respostas WHERE user_id = $1 AND questao_id = $2 ORDER BY data_resposta DESC LIMIT 1',
            [userId, questaoId]
        );

        // Salva a tentativa ATUAL no banco de dados
        await pool.query(
            'INSERT INTO historico_respostas (user_id, questao_id, acertou) VALUES ($1, $2, $3)',
            [userId, questaoId, acertou]
        );

        res.json({
            acertou: acertou,
            alternativaCorreta: corretaNormalizada,
            gabaritoComentado: questao.gabarito_comentado,
            historico: historicoAnterior.rows[0] || null // Envia o histórico da última tentativa anterior
        });
    } catch (err) {
        console.error("ERRO NO ENDPOINT /api/responder:", err);
        res.status(500).json({ 
            erro: "Ocorreu um erro inesperado ao processar sua resposta.",
            detalhes: err.message,
            stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
        });
    }
});

// ROTA 3: Buscar opções para os filtros
app.get('/api/opcoes-filtro', async (req, res) => {
    // Parâmetros opcionais para filtrar bancas e anos conforme disciplina/assunto selecionados
    const { disciplina, assunto, assunto_pai } = req.query;

    try {
        // Disciplinas e assuntos sempre retornam completos (não são filtrados)
        const [disciplinasResult, assuntosResult, assuntosPaiResult] = await Promise.all([
            pool.query('SELECT DISTINCT disciplina FROM questoes WHERE disciplina IS NOT NULL ORDER BY disciplina'),
            pool.query('SELECT DISTINCT assunto, disciplina FROM questoes WHERE assunto IS NOT NULL ORDER BY disciplina, assunto'),
            pool.query('SELECT DISTINCT assunto_pai, disciplina FROM questoes WHERE assunto_pai IS NOT NULL ORDER BY disciplina, assunto_pai')
        ]);

        const disciplinas = disciplinasResult.rows.map(row => row.disciplina);
        
        // Assuntos filhos agrupados por disciplina (formato original)
        const assuntosPorDisciplina = {};
        assuntosResult.rows.forEach(row => {
            if (!assuntosPorDisciplina[row.disciplina]) {
                assuntosPorDisciplina[row.disciplina] = [];
            }
            assuntosPorDisciplina[row.disciplina].push(row.assunto);
        });

        // Assuntos pai agrupados por disciplina
        const assuntosPaiPorDisciplina = {};
        assuntosPaiResult.rows.forEach(row => {
            if (!assuntosPaiPorDisciplina[row.disciplina]) {
                assuntosPaiPorDisciplina[row.disciplina] = [];
            }
            if (!assuntosPaiPorDisciplina[row.disciplina].includes(row.assunto_pai)) {
                assuntosPaiPorDisciplina[row.disciplina].push(row.assunto_pai);
            }
        });

        // Mapeamento: assunto_pai -> lista de assuntos filhos (por disciplina)
        const filhosPorAssuntoPai = {};
        assuntosResult.rows.forEach(row => {
            let pai = null;
            if (row.assunto.includes(',')) {
                pai = row.assunto.substring(0, row.assunto.indexOf(',')).trim();
            } else if (row.assunto.includes(' - ')) {
                pai = row.assunto.substring(0, row.assunto.indexOf(' - ')).trim();
            } else {
                pai = row.assunto;
            }
            const chave = `${row.disciplina}|${pai}`;
            if (!filhosPorAssuntoPai[chave]) {
                filhosPorAssuntoPai[chave] = [];
            }
            if (!filhosPorAssuntoPai[chave].includes(row.assunto)) {
                filhosPorAssuntoPai[chave].push(row.assunto);
            }
        });

        // --- BANCAS E ANOS: filtrados conforme disciplina/assunto selecionados ---
        let whereExtra = '';
        let paramsBancas = [];
        let paramsAnos = [];
        let idxB = 1;
        let idxA = 1;

        if (disciplina) {
            whereExtra += ` AND LOWER(disciplina) = LOWER($${idxB})`;
            paramsBancas.push(disciplina);
            idxB++;
        }
        if (assunto) {
            whereExtra += ` AND LOWER(assunto) = LOWER($${idxB})`;
            paramsBancas.push(assunto);
            idxB++;
        } else if (assunto_pai) {
            whereExtra += ` AND LOWER(assunto_pai) = LOWER($${idxB})`;
            paramsBancas.push(assunto_pai);
            idxB++;
        }

        // Monta where para anos (mesma lógica)
        let whereExtraAnos = '';
        if (disciplina) {
            whereExtraAnos += ` AND LOWER(disciplina) = LOWER($${idxA})`;
            paramsAnos.push(disciplina);
            idxA++;
        }
        if (assunto) {
            whereExtraAnos += ` AND LOWER(assunto) = LOWER($${idxA})`;
            paramsAnos.push(assunto);
            idxA++;
        } else if (assunto_pai) {
            whereExtraAnos += ` AND LOWER(assunto_pai) = LOWER($${idxA})`;
            paramsAnos.push(assunto_pai);
            idxA++;
        }

        const [bancasResult, anosResult] = await Promise.all([
            pool.query(`SELECT DISTINCT banca FROM questoes WHERE banca IS NOT NULL${whereExtra} ORDER BY banca`, paramsBancas),
            pool.query(`SELECT DISTINCT ano FROM questoes WHERE ano IS NOT NULL${whereExtraAnos} ORDER BY ano DESC`, paramsAnos)
        ]);

        const bancas = bancasResult.rows.map(row => row.banca);
        const anos = anosResult.rows.map(row => row.ano);

        res.json({
            disciplinas,
            assuntosPorDisciplina,
            assuntosPaiPorDisciplina,
            filhosPorAssuntoPai,
            bancas,
            anos
        });

    } catch (err) {
        console.error("Erro ao buscar opções de filtro:", err);
        res.status(500).json({ erro: "Erro ao buscar opções para os filtros." });
    }
});

app.delete('/api/historico', verificarToken, async (req, res) => {
    const userId = req.user.id;
    try {
        await pool.query('DELETE FROM historico_respostas WHERE user_id = $1', [userId]);
        res.json({ mensagem: 'Histórico geral limpo com sucesso.' });
    } catch (err) {
        console.error('Erro ao limpar histórico:', err);
        res.status(500).json({ erro: 'Erro ao limpar histórico.' });
    }
});

app.delete('/api/historico/disciplina', verificarToken, async (req, res) => {
    const userId = req.user.id;
    const { disciplina } = req.body;
    if (!disciplina) {
        return res.status(400).json({ erro: 'Informe a disciplina.' });
    }
    try {
        const result = await pool.query('DELETE FROM historico_respostas WHERE user_id = $1 AND questao_id IN (SELECT id FROM questoes WHERE LOWER(disciplina) = LOWER($2))', [userId, disciplina]);
        const removidos = result.rowCount || 0;
        const msg = removidos > 0 ? `${removidos} registro(s) de "${disciplina}" removido(s).` : 'Nenhum registro encontrado para essa disciplina.';
        res.json({ mensagem: msg });
    } catch (err) {
        console.error('Erro ao limpar histórico por disciplina:', err);
        res.status(500).json({ erro: 'Erro ao limpar histórico por disciplina.' });
    }
});

// ROTA 4: Coletar estatísticas do usuário
app.get('/api/estatisticas', verificarToken, async (req, res) => {
    const userId = req.user.id;

    try {
        // 1. Estatísticas Gerais
        const statsGeraisQuery = `
            SELECT 
                COUNT(*) AS totalRespostas,
                SUM(CASE WHEN acertou = true THEN 1 ELSE 0 END) AS totalAcertos
            FROM historico_respostas
            WHERE user_id = $1;
        `;
        const statsGeraisResult = await pool.query(statsGeraisQuery, [userId]);
        const { totalrespostas, totalacertos } = statsGeraisResult.rows[0];
        const totalRespostas = parseInt(totalrespostas) || 0;
        const totalAcertos = parseInt(totalacertos) || 0;
        const totalErros = totalRespostas - totalAcertos;
        const Aproveitamento  = totalRespostas > 0 ? (totalAcertos / totalRespostas) * 100 : 0;

        // 2. Desempenho por Disciplina
        const disciplinaQuery = `
            SELECT 
                q.disciplina,
                COUNT(h.id) AS total,
                SUM(CASE WHEN h.acertou = true THEN 1 ELSE 0 END) AS acertos
            FROM historico_respostas h
            JOIN questoes q ON h.questao_id = q.id
            WHERE h.user_id = $1
            GROUP BY q.disciplina;
        `;
        const disciplinaResult = await pool.query(disciplinaQuery, [userId]);
        const acertosPorDisciplina = {};
        disciplinaResult.rows.forEach(row => {
            const total = parseInt(row.total);
            const acertos = parseInt(row.acertos);
            acertosPorDisciplina[row.disciplina] = {
                total,
                acertos,
                Aproveitamento : total > 0 ? (acertos / total) * 100 : 0
            };
        });

        // 3. Últimas 10 Respostas
        const ultimasRespostasQuery = `
            SELECT h.id, h.questao_id, h.acertou, h.data_resposta, q.disciplina
            FROM historico_respostas h
            JOIN questoes q ON h.questao_id = q.id
            WHERE h.user_id = $1
            ORDER BY h.data_resposta DESC
            LIMIT 10;
        `;
        const ultimasRespostasResult = await pool.query(ultimasRespostasQuery, [userId]);

        res.json({
            totalRespostas,
            totalAcertos,
            totalErros,
            Aproveitamento ,
            acertosPorDisciplina,
            ultimasRespostas: ultimasRespostasResult.rows
        });

    } catch (err) {
        console.error("Erro ao coletar estatísticas:", err);
        res.status(500).json({ erro: "Erro interno ao buscar estatísticas." });
    }
});



// ROTA TEMPOR�RIA PARA GARANTIR A CRIA��O DA TABELA
app.get('/api/admin/fix-database', async (req, res) => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS comentarios (
                id SERIAL PRIMARY KEY,
                texto TEXT NOT NULL,
                questao_id INT REFERENCES questoes(id) ON DELETE CASCADE NOT NULL,
                user_id INT REFERENCES usuarios(id) ON DELETE CASCADE NOT NULL,
                autor_email VARCHAR(255) NOT NULL,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        `);
        await pool.query(`
            CREATE INDEX IF NOT EXISTS idx_comentarios_questao_id ON comentarios (questao_id);
        `);
        res.status(200).send('Tabela de coment�rios e �ndice verificados/criados com sucesso. Voc� j� pode fechar esta aba e tentar adicionar um coment�rio no sistema.');
    } catch (err) {
        console.error("ERRO AO TENTAR CRIAR TABELA DE COMENTARIOS:", err);
        res.status(500).json({ erro: 'Falha ao criar tabela de coment�rios.', detalhes: err.message });
    }
});

// --- ROTAS DE COMENT�RIOS ---

// ROTA: Buscar comentários de uma questão, ordenados por score
app.get('/api/questoes/:id/comentarios', verificarTokenOpcional, async (req, res) => {
    const { id } = req.params;
    const userId = req.user ? req.user.id : null;

    try {
        const result = await pool.query(
            `SELECT 
                c.id, 
                c.texto, 
                c.autor_email, 
                c.created_at,
                COALESCE(SUM(v.voto), 0) AS score,
                (SELECT voto FROM comentario_votos WHERE comentario_id = c.id AND user_id = $2) as user_voto
            FROM comentarios c
            LEFT JOIN comentario_votos v ON c.id = v.comentario_id
            WHERE c.questao_id = $1
            GROUP BY c.id
            ORDER BY score DESC, c.created_at DESC`,
            [id, userId]
        );
        res.json(result.rows);
    } catch (err) {
        console.error("Erro ao buscar comentários:", err);
        res.status(500).json({ erro: "Erro interno ao buscar comentários." });
    }
});

// ROTA: Adicionar um novo comentário a uma questão
app.post('/api/questoes/:id/comentarios', verificarToken, async (req, res) => {
    const { id } = req.params;
    const questao_id = parseInt(id, 10);
    const { texto } = req.body;
    const { id: user_id, email: autor_email } = req.user;

    if (isNaN(questao_id)) {
        return res.status(400).json({ erro: 'O ID da quest�o � inv�lido.' });
    }

    if (!texto || texto.trim() === '') {
        return res.status(400).json({ erro: 'O texto do comentário não pode estar vazio.' });
    }

    try {
        const result = await pool.query(
            'INSERT INTO comentarios (texto, questao_id, user_id, autor_email) VALUES ($1, $2, $3, $4) RETURNING *',
            [texto, questao_id, user_id, autor_email]
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error("DETALHES DO ERRO PG:", err); // Log detalhado do erro do PostgreSQL
        console.error("Erro ao adicionar comentário:", err);
        res.status(500).json({ erro: "Erro interno ao adicionar comentário." });
    }
});

// ROTA: Listar todos os comentários (Admin)
app.get('/api/admin/comentarios', verificarAdmin, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT 
                c.id, 
                c.texto, 
                c.autor_email, 
                c.created_at, 
                q.id as questao_id, 
                LEFT(q.enunciado, 100) as questao_enunciado
            FROM comentarios c
            JOIN questoes q ON c.questao_id = q.id
            ORDER BY c.created_at DESC
        `);
        res.json(result.rows);
    } catch (err) {
        console.error("Erro ao buscar todos os comentários:", err);
        res.status(500).json({ erro: "Erro interno ao buscar comentários para administração." });
    }
});

// ROTA: Editar um comentário (Admin)
app.put('/api/admin/comentarios/:id', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    const { texto } = req.body;

    if (!texto || texto.trim() === '') {
        return res.status(400).json({ erro: 'O texto do comentário não pode estar vazio.' });
    }

    try {
        const result = await pool.query(
            'UPDATE comentarios SET texto = $1 WHERE id = $2 RETURNING *',
            [texto, id]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({ erro: 'Comentário não encontrado.' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error("Erro ao editar comentário:", err);
        res.status(500).json({ erro: "Erro interno ao editar comentário." });
    }
});

// ROTA: Deletar um comentário (Admin)
app.delete('/api/admin/comentarios/:id', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    try {
        const result = await pool.query('DELETE FROM comentarios WHERE id = $1', [id]);
        if (result.rowCount === 0) {
            return res.status(404).json({ erro: 'Comentário não encontrado.' });
        }
        res.status(200).json({ mensagem: 'Comentário deletado com sucesso.' });
    } catch (err) {
        console.error("Erro ao deletar comentário:", err);
        res.status(500).json({ erro: "Erro interno ao deletar comentário." });
    }
});

// ROTA: Alterar a senha de um usu�rio (Admin)
app.put('/api/admin/users/:id/password', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    const { novaSenha } = req.body;

    if (!novaSenha || novaSenha.length < 6) {
        return res.status(400).json({ erro: "A nova senha � obrigat�ria e deve ter no m�nimo 6 caracteres." });
    }

    try {
        const hashedSenha = await bcrypt.hash(novaSenha, 10);
        const updateResult = await pool.query(
            'UPDATE usuarios SET senha = $1 WHERE id = $2',
            [hashedSenha, id]
        );

        if (updateResult.rowCount === 0) {
            return res.status(404).json({ erro: "Usu�rio n�o encontrado." });
        }

        res.json({ mensagem: "Senha do usu�rio atualizada com sucesso." });
    } catch (err) {
        console.error("Erro ao alterar senha do usu�rio:", err);
        res.status(500).json({ erro: "Erro interno ao alterar a senha do usu�rio." });
    }
});


// --- ROTAS DE ADMINISTRAÇÃO DE USUÁRIOS ---

// ROTA: Buscar todos os usuários (Admin)
app.get('/api/admin/users', verificarAdmin, async (req, res) => {
    try {
        const result = await pool.query('SELECT id, email, nome, role, foto_url, data_criacao FROM usuarios ORDER BY id ASC');
        res.json(result.rows);
    } catch (err) {
        console.error("Erro ao buscar usuários:", err);
        res.status(500).json({ erro: "Erro interno ao buscar usuários." });
    }
});


// ROTA: Buscar todos os usuarios com detalhes completos (inclui ultimo_acesso e status online)
app.get('/api/admin/users/detalhes', verificarAdmin, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT id, email, nome, role, foto_url, data_criacao, ultimo_acesso
            FROM usuarios
            ORDER BY id ASC
        `);
        const agora = Date.now();
        const usuarios = result.rows.map(u => ({
            ...u,
            online: u.ultimo_acesso
                ? (agora - new Date(u.ultimo_acesso).getTime()) < 5 * 60 * 1000
                : false,
            ultimo_acesso: u.ultimo_acesso || null
        }));
        res.json(usuarios);
    } catch (err) {
        console.error("Erro ao buscar usuarios detalhados:", err);
        res.status(500).json({ erro: "Erro interno ao buscar usuarios." });
    }
});

// ROTA: Buscar estatísticas de um usuario (Admin)
app.get('/api/admin/users/:id/estatisticas', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    try {
        // Usa historico_respostas (tabela real) com coluna 'acertou'
        const [qtdQuestoes, qtdCadernos, qtdSimulados, aproveitamento] = await Promise.all([
            pool.query('SELECT COUNT(*) as total FROM historico_respostas WHERE user_id = $1', [id]),
            pool.query('SELECT COUNT(*) as total FROM cadernos WHERE user_id = $1', [id]),
            pool.query('SELECT COUNT(*) as total FROM simulados WHERE user_id = $1', [id]),
            pool.query(`
                SELECT
                    COUNT(*) as total,
                    SUM(CASE WHEN acertou THEN 1 ELSE 0 END) as corretas
                FROM historico_respostas WHERE user_id = $1
            `, [id])
        ]);
        const total = parseInt(qtdQuestoes.rows[0].total) || 0;
        const corretas = parseInt(aproveitamento.rows[0].corretas) || 0;
        const pct = total > 0 ? Math.round((corretas / total) * 100) : 0;
        res.json({
            questoes_respondidas: total,
            aproveitamento: pct,
            cadernos: parseInt(qtdCadernos.rows[0].total) || 0,
            simulados: parseInt(qtdSimulados.rows[0].total) || 0
        });
    } catch (err) {
        console.error("Erro ao buscar estatísticas do usuario:", err);
        res.status(500).json({ erro: "Erro interno ao buscar estatísticas." });
    }
});

// ROTA: Editar tudo de um usuario (Admin) - nome, email, senha, foto, role
app.put('/api/admin/users/:id', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    const { nome, email, senha, foto_url, role } = req.body;

    try {
        const updates = [];
        const values = [];
        let paramIdx = 1;

        if (nome !== undefined) {
            updates.push(`nome = $${paramIdx++}`);
            values.push(nome);
        }
        if (email !== undefined) {
            updates.push(`email = $${paramIdx++}`);
            values.push(email);
        }
        if (foto_url !== undefined) {
            updates.push(`foto_url = $${paramIdx++}`);
            values.push(foto_url);
        }
        if (role !== undefined) {
            updates.push(`role = $${paramIdx++}`);
            values.push(role);
        }
        if (senha !== undefined && senha !== null && senha.toString().trim() !== '') {
            if (senha.toString().length < 6) {
                return res.status(400).json({ erro: "A senha deve ter no minimo 6 caracteres." });
            }
            const hashedSenha = await bcrypt.hash(senha.toString(), 10);
            updates.push(`senha = $${paramIdx++}`);
            values.push(hashedSenha);
        }

        if (updates.length === 0) {
            return res.status(400).json({ erro: "Nenhum campo para atualizar." });
        }

        values.push(id);
        const query = `UPDATE usuarios SET ${updates.join(', ')} WHERE id = $${paramIdx} RETURNING id, email, nome, role, foto_url`;
        // prepare: false evita erro de prepared statement com query dinamica
        const result = await pool.query({ text: query, values: values, prepare: false });

        if (result.rowCount === 0) {
            return res.status(404).json({ erro: "Usuario nao encontrado." });
        }

        res.json({ mensagem: "Usuario atualizado com sucesso.", usuario: result.rows[0] });
    } catch (err) {
        console.error("Erro ao editar usuario:", err);
        console.error("Detalhes: id=", id, "campos recebidos:", { nome: !!nome, email: !!email, senha: !!senha, foto_url: !!foto_url, role: !!role });
        res.status(500).json({ erro: "Erro interno ao editar usuario." });
    }
});

// ROTA: Deletar um usuário (Admin)
app.delete('/api/admin/users/:id', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    try {
        const deleteResult = await pool.query('DELETE FROM usuarios WHERE id = $1', [id]);
        if (deleteResult.rowCount === 0) {
            return res.status(404).json({ erro: "Usuário não encontrado." });
        }
        res.status(200).json({ mensagem: "Usuário deletado com sucesso." });
    } catch (err) {
        console.error("Erro ao deletar usuário:", err);
        res.status(500).json({ erro: "Erro interno ao deletar usuário." });
    }
});

// ROTA: Alterar o papel de um usuário (Admin)
app.put('/api/admin/users/:id/role', verificarAdmin, async (req, res) => {
    const { id } = req.params;
    const { role } = req.body;

    if (!role || (role !== 'admin' && role !== 'user')) {
        return res.status(400).json({ erro: "Papel (role) inválido. Use 'admin' ou 'user'." });
    }

    try {
        const updateResult = await pool.query('UPDATE usuarios SET role = $1 WHERE id = $2 RETURNING id, role', [role, id]);
        if (updateResult.rowCount === 0) {
            return res.status(404).json({ erro: "Usuário não encontrado." });
        }
        res.json(updateResult.rows[0]);
    } catch (err) {
        console.error("Erro ao alterar papel do usuário:", err);
        res.status(500).json({ erro: "Erro interno ao alterar o papel do usuário." });
    }
});



// --- 

// --- ALIASES EM PORTUGUÊS PARA COMPATIBILIDADE COM FRONTEND ---
app.get('/api/admin/usuarios', verificarAdmin, async (req, res) => {
  try {
    const result = await pool.query('SELECT id, email, role, data_criacao FROM usuarios ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    console.error("Erro ao buscar usuários:", err);
    res.status(500).json({ erro: "Erro interno ao buscar usuários." });
  }
});

app.delete('/api/admin/usuarios/:id', verificarAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const deleteResult = await pool.query('DELETE FROM usuarios WHERE id = $1', [id]);
    if (deleteResult.rowCount === 0) {
      return res.status(404).json({ erro: "Usuário não encontrado." });
    }
    res.status(200).json({ mensagem: "Usuário deletado com sucesso." });
  } catch (err) {
    console.error("Erro ao deletar usuário:", err);
    res.status(500).json({ erro: "Erro interno ao deletar usuário." });
  }
});

app.put('/api/admin/usuarios/:id/role', verificarAdmin, async (req, res) => {
  const { id } = req.params;
  const { role } = req.body;

  if (!role || (role !== 'admin' && role !== 'user')) {
    return res.status(400).json({ erro: "Papel (role) inválido. Use 'admin' ou 'user'." });
  }

  try {
    const updateResult = await pool.query('UPDATE usuarios SET role = $1 WHERE id = $2 RETURNING id, role', [role, id]);
    if (updateResult.rowCount === 0) {
      return res.status(404).json({ erro: "Usuário não encontrado." });
    }
    res.json(updateResult.rows[0]);
  } catch (err) {
    console.error("Erro ao alterar papel do usuário:", err);
    res.status(500).json({ erro: "Erro interno ao alterar o papel do usuário." });
  }
});

// Aliases promote/demote (frontend usa promote para virar admin, demote para virar user)
app.put('/api/admin/usuarios/:id/promote', verificarAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const updateResult = await pool.query('UPDATE usuarios SET role = $1 WHERE id = $2 RETURNING id, role', ['admin', id]);
    if (updateResult.rowCount === 0) {
      return res.status(404).json({ erro: "Usuário não encontrado." });
    }
    res.json(updateResult.rows[0]);
  } catch (err) {
    console.error("Erro ao promover usuário:", err);
    res.status(500).json({ erro: "Erro interno ao promover usuário." });
  }
});

app.put('/api/admin/usuarios/:id/demote', verificarAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const updateResult = await pool.query('UPDATE usuarios SET role = $1 WHERE id = $2 RETURNING id, role', ['user', id]);
    if (updateResult.rowCount === 0) {
      return res.status(404).json({ erro: "Usuário não encontrado." });
    }
    res.json(updateResult.rows[0]);
  } catch (err) {
    console.error("Erro ao rebaixar usuário:", err);
    res.status(500).json({ erro: "Erro interno ao rebaixar usuário." });
  }
});
// --- ROTAS DE ADMINISTRAÇÃO DE QUESTÕES ---

// ROTA: Inserir questões em massa via JSON
// Exemplo de formato JSON para envio:
// [
//   {
//     "disciplina": "Português",
//     "assunto": "Ortografia, Grafia e Emprego de Iniciais Maiúsculas",
//     "banca": "IBADE",
//     "ano": 2026,
//     "enunciado": "O Coren encaminhou comunicado aos profissionais de enfermagem contendo orientações sobre atualização cadastral e regularização documental. O texto passou por revisão ortográfica antes da publicação oficial. Assinale a alternativa em que todas as palavras estão grafadas corretamente.",
//     "alternativas": {
//       "A": "paralização – excessão – sindicância.",
//       "B": "regularização – encaminhamento – assessoramento.",
//       "C": "previlégio – atualização – impecilho.",
//       "D": "análise – recadastramento – fiscalização.",
//       "E": "intervenção – autorização – pesquisa."
//     },
//     "correta": "B",
//     "gabarito_comentado": "A alternativa B apresenta todas as palavras grafadas corretamente de acordo com a norma-padrão da língua portuguesa ('regularização', 'encaminhamento', 'assessoramento'). Nas outras opções há incorreções como 'paralização' (o correto é paralisação), 'excessão' (exceção), 'previlégio' (privilégio) e 'impecilho' (empecilho)."
//   }
// ]
app.post('/api/admin/questoes/bulk', verificarAdmin, async (req, res) => {
    const questoes = req.body;

    if (!Array.isArray(questoes) || questoes.length === 0) {
        return res.status(400).json({ erro: "O corpo da requisição deve ser um array não vazio de questões." });
    }

    try {
        const client = await pool.connect();
        let insertedCount = 0;
        let errorCount = 0;
        let errors = [];

        for (const q of questoes) {
            try {
                // Validação básica dos campos da questão
                if (!q.enunciado || !q.alternativas || !q.correta || !q.disciplina || !q.assunto || !q.banca || !q.ano) {
                    errors.push(`Questão inválida (campos obrigatórios faltando): ${JSON.stringify(q)}`);
                    errorCount++;
                    continue;
                }
                
                const imagensStr = q.imagens ? JSON.stringify(q.imagens) : '[]';
                
                                await client.query(
                                    `INSERT INTO questoes (enunciado, alternativas, correta, disciplina, assunto, banca, ano, gabarito_comentado, imagens) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                                    [q.enunciado, q.alternativas, extrairAlternativaCorreta(q.correta), q.disciplina, q.assunto, q.banca, q.ano, q.gabarito_comentado || null, imagensStr]
                                );
                insertedCount++;
            } catch (innerErr) {
                errors.push(`Erro ao inserir questão ${q.enunciado ? `"${q.enunciado.substring(0, 50)}..."` : '(sem enunciado)'}: ${innerErr.message}`);
                errorCount++;
            }
        }
        client.release();

        if (errorCount > 0) {
            return res.status(207).json({ // 207 Multi-Status
                mensagem: `Processamento concluído com ${insertedCount} questões inseridas e ${errorCount} erros.`,
                erros: errors
            });
        }

        res.status(201).json({ mensagem: `${insertedCount} questões inseridas com sucesso!` });

    } catch (err) {
        console.error("ERRO NO ENDPOINT /api/admin/questoes/bulk:", err);
        res.status(500).json({ 
            erro: "Ocorreu um erro inesperado ao processar a inserção em massa de questões.",
            detalhes: err.message,
            stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
        });
    }
});
// ==========================================
// ROTA: Importar questões via upload de arquivo JSON (Admin)
// ==========================================
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB max
});

app.post('/api/admin/questoes/importar-json', verificarAdmin, upload.single('arquivo'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ erro: 'Nenhum arquivo enviado. Envie um arquivo JSON.' });
  }

  let questoes;
  try {
    questoes = JSON.parse(req.file.buffer.toString('utf8'));
  } catch (e) {
    return res.status(400).json({ erro: 'Arquivo JSON inválido: ' + e.message });
  }

  if (!Array.isArray(questoes) || questoes.length === 0) {
    return res.status(400).json({ erro: 'O arquivo JSON deve conter um array não vazio de questões.' });
  }

  try {
    const client = await pool.connect();
    let insertedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;
    let errors = [];

    for (const q of questoes) {
      try {
        // Validação básica dos campos obrigatórios
        if (!q.enunciado || !q.alternativas || !q.correta || !q.disciplina || !q.assunto || !q.banca || !q.ano) {
          errors.push(`Questão inválida (campos obrigatórios faltando): ${JSON.stringify(q).substring(0, 100)}...`);
          errorCount++;
          continue;
        }

        // Verifica duplicata por (enunciado, banca, ano)
        const existe = await client.query(
          'SELECT id FROM questoes WHERE enunciado = $1 AND banca = $2 AND ano = $3',
          [q.enunciado, q.banca, q.ano]
        );
        if (existe.rows.length > 0) {
          skippedCount++;
          continue;
        }

        const imagensStr = q.imagens ? JSON.stringify(q.imagens) : '[]';

        await client.query(
          `INSERT INTO questoes (enunciado, alternativas, correta, disciplina, assunto, banca, ano, gabarito_comentado, imagens)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            q.enunciado,
            typeof q.alternativas === 'string' ? q.alternativas : JSON.stringify(q.alternativas),
            extrairAlternativaCorreta(q.correta),
            q.disciplina,
            q.assunto,
            q.banca,
            q.ano,
            q.gabarito_comentado || null,
            imagensStr
          ]
        );
        insertedCount++;
      } catch (innerErr) {
        errors.push(`Erro ao inserir questão "${q.enunciado ? q.enunciado.substring(0, 50) : '(sem enunciado)'}...": ${innerErr.message}`);
        errorCount++;
      }
    }
    client.release();

    return res.status(201).json({
      mensagem: `${insertedCount} questões inseridas com sucesso${skippedCount > 0 ? ', ' + skippedCount + ' ignoradas (já existiam)' : ''}${errorCount > 0 ? ', ' + errorCount + ' com erro' : ''}.`,
      inseridas: insertedCount,
      ignoradas: skippedCount,
      erros: errorCount,
      detalhes: errors.length > 0 ? errors : undefined
    });

  } catch (err) {
    console.error("ERRO NO ENDPOINT /api/admin/questoes/importar-json:", err);
    res.status(500).json({
      erro: "Ocorreu um erro inesperado ao importar questões via JSON.",
      detalhes: err.message,
      stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
  }
});

// ==========================================
// ROTA: Converter texto extraído de questões em JSON usando IA (Admin)
// ==========================================
app.post('/api/admin/questoes/converter-texto', verificarAdmin, async (req, res) => {
    const { texto, apiKey } = req.body;

    if (!texto || texto.trim().length < 10) {
        return res.status(400).json({ erro: 'Texto das questões é obrigatório.' });
    }

    try {
        const prompt = `
Você é um assistente especializado em converter questões de concursos públicos para formato JSON.

Conteúdo extraído de uma página de questões:
${texto}

Instruções:
1. Extraia TODAS as questões deste texto.
2. Para cada questão, identifique: enunciado, alternativas (A, B, C, D), alternativa correta, gabarito_comentado se houver.
3. TAMBÉM identifique do cabeçalho/conteúdo: disciplina, assunto, banca e ano da prova.
4. Retorne SOMENTE um objeto JSON válido, sem markdown, sem explicações adicionais, neste formato:
{
  "metadados": {
    "disciplina": "nome da disciplina ou null",
    "assunto": "nome do assunto ou null",
    "banca": "nome da banca ou null",
    "ano": "ano da prova ou null"
  },
  "questoes": [
    {
      "enunciado": "texto completo da questão",
      "alternativas": { "A": "texto", "B": "texto", "C": "texto", "D": "texto" },
      "correta": "letra da alternativa correta (A, B, C ou D)",
      "gabarito_comentado": "explicação da resposta se houver, senão null"
    }
  ]
}
5. Se não conseguir identificar alternativas ou correta de uma questão, pule aquela questão.
6. Se não encontrar disciplina/assunto/banca/ano no texto, coloque null no metadados.
7. Se houver imagens, ignore-as.
`;

        let iaResposta;
        let erroIA = null;

        // Tenta Flow primeiro (chave do .env ou chave informada pelo usuário)
        const flowKey = apiKey || process.env.FLOW_API_KEY;
        if (flowKey) {
            try {
                const axios = require('axios');
                const flowResponse = await axios.post(
                    `${process.env.FLOW_BASE_URL || 'https://flowcode.lol/v1'}/chat/completions`,
                    {
                        model: process.env.FLOW_MODEL || 'claude-opus-5-5',
                        messages: [
                            { role: 'system', content: 'Você converte questões de concursos para formato JSON válido. Retorne apenas JSON puro.' },
                            { role: 'user', content: prompt }
                        ],
                        temperature: 0.3,
                        max_tokens: 8000
                    },
                    {
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${flowKey}`
                        },
                        timeout: 120000
                    }
                );
                iaResposta = flowResponse.data?.choices?.[0]?.message?.content || '';
            } catch (flowErr) {
                erroIA = `Flow: ${flowErr.message}`;
                console.error('Erro no Flow:', flowErr.message);
            }
        }

        // Fallback para Gemini se Flow falhar
        if (!iaResposta && process.env.GEMINI_API_KEY) {
            try {
                const axios = require('axios');
                const geminiResponse = await axios.post(
                    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${process.env.GEMINI_API_KEY}`,
                    { contents: [{ parts: [{ text: prompt }] }] },
                    { headers: { 'Content-Type': 'application/json' }, timeout: 120000 }
                );
                iaResposta = geminiResponse.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            } catch (gemErr) {
                erroIA = erroIA ? erroIA + `; Gemini: ${gemErr.message}` : `Gemini: ${gemErr.message}`;
                console.error('Erro no Gemini:', gemErr.message);
            }
        }

        if (!iaResposta) {
            return res.status(500).json({
                erro: 'Não foi possível converter o texto usando IA.',
                detalhes: erroIA || 'Nenhuma chave de IA configurada.'
            });
        }

        // Limpa a resposta para extrair apenas o JSON
        let jsonStr = iaResposta.trim();
        // Remove markdown code blocks se houver
        jsonStr = jsonStr.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

        let resultadoIA;
        try {
            resultadoIA = JSON.parse(jsonStr);
        } catch (parseErr) {
            // Tenta extrair objeto do meio do texto
            const objMatch = jsonStr.match(/\{[\s\S]*\}/);
            if (objMatch) {
                try {
                    resultadoIA = JSON.parse(objMatch[0]);
                } catch (e) {
                    return res.status(500).json({ erro: 'Resposta da IA não pôde ser convertida para JSON válido.', detalhes: e.message });
                }
            } else {
                return res.status(500).json({ erro: 'Resposta da IA não contém um objeto JSON válido.' });
            }
        }

        const metadados = resultadoIA.metadados || {};
        const questoes = resultadoIA.questoes || [];

        if (!Array.isArray(questoes) || questoes.length === 0) {
            return res.status(400).json({ erro: 'Nenhuma questão foi identificada no texto.' });
        }

        // Adiciona metadados a cada questão (usando o que a IA detectou)
        questoes = questoes.map(q => ({
            ...q,
            disciplina: q.disciplina || metadados.disciplina || null,
            assunto: q.assunto || metadados.assunto || null,
            banca: q.banca || metadados.banca || null,
            ano: q.ano || metadados.ano || null,
            imagens: q.imagens || []
        }));

        // Insere no banco (reutiliza lógica de verificação de duplicatas)
        const client = await pool.connect();
        let insertedCount = 0;
        let skippedCount = 0;
        let errorCount = 0;
        let errors = [];

        for (const q of questoes) {
            try {
                if (!q.enunciado || !q.alternativas || !q.correta) {
                    errors.push(`Questão inválida (campos obrigatórios faltando): ${JSON.stringify(q).substring(0, 100)}...`);
                    errorCount++;
                    continue;
                }

                const existe = await client.query(
                    'SELECT id FROM questoes WHERE enunciado = $1 AND banca = $2 AND ano = $3',
                    [q.enunciado, q.banca, q.ano]
                );
                if (existe.rows.length > 0) {
                    skippedCount++;
                    continue;
                }

                const imagensStr = q.imagens ? JSON.stringify(q.imagens) : '[]';

                await client.query(
                    `INSERT INTO questoes (enunciado, alternativas, correta, disciplina, assunto, banca, ano, gabarito_comentado, imagens)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                    [
                        q.enunciado,
                        typeof q.alternativas === 'string' ? q.alternativas : JSON.stringify(q.alternativas),
                        extrairAlternativaCorreta(q.correta),
                        q.disciplina,
                        q.assunto,
                        q.banca,
                        q.ano,
                        q.gabarito_comentado || null,
                        imagensStr
                    ]
                );
                insertedCount++;
            } catch (innerErr) {
                errors.push(`Erro ao inserir questão "${q.enunciado ? q.enunciado.substring(0, 50) : '(sem enunciado)'}...": ${innerErr.message}`);
                errorCount++;
            }
        }
        client.release();

        return res.status(201).json({
            mensagem: `${insertedCount} questões convertidas e inseridas com sucesso${skippedCount > 0 ? ', ' + skippedCount + ' ignoradas (já existiam)' : ''}${errorCount > 0 ? ', ' + errorCount + ' com erro' : ''}.`,
            inseridas: insertedCount,
            ignoradas: skippedCount,
            erros: errorCount,
            questoesEncontradas: questoes.length,
            detalhes: errors.length > 0 ? errors : undefined
        });

    } catch (err) {
        console.error("ERRO NO ENDPOINT /api/admin/questoes/converter-texto:", err);
        res.status(500).json({
            erro: "Ocorreu um erro inesperado ao converter texto para questões.",
            detalhes: err.message,
            stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
        });
    }
});

// ROTA: Extrair quest�es de uma URL usando IA (DeepSeek/Gemini) + Puppeteer
app.post('/api/scrape-url', verificarAdmin, async (req, res) => {
    const { url, geminiApiKey, iaProvider } = req.body;

    if (!url || !/^https?:\/\/.+/.test(url)) {
        return res.status(400).json({ erro: "URL inv�lida" });
    }

    // Configura��o das chaves de IA
    const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || '';
    const GEMINI_API_KEY = geminiApiKey || process.env.GEMINI_API_KEY || '';
    const FLOW_API_KEY = process.env.FLOW_API_KEY || '';
    const FLOW_BASE_URL = process.env.FLOW_BASE_URL || 'https://flowcode.lol/v1';
    const FLOW_MODEL = process.env.FLOW_MODEL || 'claude-opus-5-5';
    
    // Escolhe qual IA usar (padr�o: DeepSeek)
    const usarIA = iaProvider || 'deepseek';

    try {
        const puppeteer = require('puppeteer');
        const axios = require('axios');
        const cheerio = require('cheerio');

        console.log('[Scrape] Iniciando scraping de:', url);
        console.log('[Scrape] Usando IA:', usarIA);

        // 1. ABRIR A P�GINA COM PUPPETEER
        const browser = await puppeteer.launch({
            headless: 'new',
            args: [
                '--no-sandbox', 
                '--disable-setuid-sandbox', 
                '--disable-dev-shm-usage', 
                '--disable-gpu',
                '--disable-web-security',
                '--disable-features=IsolateOrigins,site-per-process'
            ]
        });

        const page = await browser.newPage();
        
        // Configura��es anti-detec��o
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
        await page.setExtraHTTPHeaders({
            'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7'
        });
        
        // Bloqueia recursos n�o essenciais
        await page.setRequestInterception(true);
        page.on('request', (req) => {
            const resourceType = req.resourceType();
            if (['image', 'stylesheet', 'font', 'media'].includes(resourceType)) {
                req.abort();
            } else {
                req.continue();
            }
        });

        console.log('[Scrape] Navegando para URL...');
        try {
            await page.goto(url, { 
                waitUntil: 'domcontentloaded',
                timeout: 60000 
            });
        } catch (navError) {
            console.log('[Scrape] Erro na navega��o, tentando continuar mesmo assim:', navError.message);
        }

                // Aguarda carregamento de conte�do din�mico
        console.log('[Scrape] Aguardando carregamento da p�gina...');
        await new Promise(r => setTimeout(r, 3000));
        
        // Tenta lidar com poss�veis popups/banners
        try {
            await page.evaluate(() => {
                document.querySelectorAll('[class*=\"close\"], [class*=\"modal\"], [class*=\"popup\"] button').forEach(el => {
                    if (el.textContent.includes('Fechar') || el.textContent.includes('X') || el.textContent.includes('x')) {
                        el.click();
                    }
                });
            });
            await new Promise(r => setTimeout(r, 1000));
        } catch (e) {}
        
        // ROLA A P�GINA V�RIAS VEZES para carregar MAIS quest�es
        console.log('[Scrape] Rolando p�gina para carregar mais quest�es...');
        for (let scrollCount = 0; scrollCount < 5; scrollCount++) {
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
            await new Promise(r => setTimeout(r, 3000));
            console.log(`[Scrape] Rolagem ${scrollCount + 1}/5 conclu�da`);
        }
        
        // Volta ao topo
        await page.evaluate(() => window.scrollTo(0, 0));
        await new Promise(r => setTimeout(r, 1000));

        // Extrai o texto principal da p�gina
                const pageText = await page.evaluate(() => {
                    const elements = document.querySelectorAll('script, style, nav, header, footer, aside, iframe, .ad, .sidebar, .menu');
                    elements.forEach(el => el.remove());
            
                    const main = document.querySelector('main, article, .content, .main-content, .questoes, .exercicios, .page-content') || document.body;
                    return main.innerText;
                });

                // Extrai URLs de imagens da p�gina
                const pageImages = await page.evaluate(() => {
                    const imgs = document.querySelectorAll('main img, article img, .content img, .questoes img, img[src*="quest"], img[src*="prova"], img[src*="exercicio"]');
                    return Array.from(imgs).map(img => img.src).filter(src => src && !src.startsWith('data:') && !src.includes('logo') && !src.includes('icon'));
                });
                console.log(`[Scrape] ${pageImages.length} imagens encontradas na p�gina`);

        await browser.close();

        console.log('[Scrape] Texto extra�do:', pageText.substring(0, 300) + '...');

        if (!pageText || pageText.length < 50) {
            return res.status(422).json({ 
                erro: "N�o foi poss�vel extrair conte�do da p�gina.",
                textPreview: pageText?.substring(0, 300),
                sugestao: "A p�gina pode estar vazia ou ter prote��o anti-bot. Tente um link diferente."
            });
        }

        // 2. ENVIAR PARA IA (DeepSeek ou Gemini) EXTRAIR AS QUEST�ES
        console.log(`[Scrape] Enviando texto para ${usarIA === 'deepseek' ? 'DeepSeek' : 'Gemini'} analisar...`);
        
        let questoes = [];
        let iaUsada = '';
        
        const prompt = `Voc� � um especialista em extrair quest�es de concursos de textos de p�ginas web.

        Analise o texto ABAIXO e extraia **TODAS AS QUEST�ES** que encontrar, SEM EXCE��O. N�o pare at� ter extra�do cada quest�o presente no texto.

        Para cada quest�o, retorne UM objeto JSON seguindo EXATAMENTE este formato:
        {
          "disciplina": "Nome da disciplina (ex: Portugu�s, Matem�tica, Direito...)",
          "assunto": "Assunto espec�fico da quest�o",
          "banca": "Nome da banca organizadora (se n�o identificar, coloque 'N�o identificada')",
          "ano": 2024,
          "enunciado": "Texto completo do enunciado da quest�o",
          "alternativas": {
            "A": "Texto da alternativa A",
            "B": "Texto da alternativa B",
            "C": "Texto da alternativa C",
            "D": "Texto da alternativa D",
            "E": "Texto da alternativa E (se houver)"
          },
          "correta": "Letra da alternativa correta (A, B, C, D ou E). Se n�o conseguir identificar, coloque apenas a primeira letra",
                    "gabarito_comentado": "Explica��o do gabarito (se n�o tiver, deixe string vazia)",
                    "imagens": ["URLs das imagens associadas a esta quest�o. Se n�o houver, use array vazio []"]
                  }

                  LISTA DE IMAGENS ENCONTRADAS NA P�GINA (associe cada uma � quest�o correspondente):
                  ${JSON.stringify(pageImages)}

                  REGRAS IMPORTANTES:
        - Retorne APENAS um array JSON v�lido, sem markdown, sem explica��es, sem texto extra.
        - EXTRAIA ABSOLUTAMENTE TODAS AS QUEST�ES DO TEXTO, n�o pare at� ter extra�do cada uma.
        - Se n�o encontrar nenhuma quest�o, retorne array vazio [].
        - Preencha TODOS os campos para cada quest�o.
        - Inclua TODAS as alternativas (A, B, C, D, E se houver).
        - O campo "correta" deve ser APENAS a letra (A, B, C, D ou E).

        TEXTO DA P�GINA:
        ${pageText.substring(0, 30000)}`;

        // TENTA DEEPSEEK PRIMEIRO
        if (usarIA === 'deepseek' || usarIA === 'ambos') {
            try {
                console.log('[Scrape] Chamando DeepSeek API...');
                const deepseekResponse = await axios.post(
                    'https://api.deepseek.com/v1/chat/completions',
                    {
                        model: 'deepseek-chat',
                        messages: [
                            { role: 'system', content: 'Voc� � um especialista em extrair quest�es de concurso. Retorne APENAS JSON v�lido, sem markdown.' },
                            { role: 'user', content: prompt }
                        ],
                        temperature: 0.1,
                        max_tokens: 8192
                    },
                    {
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
                        },
                        timeout: 60000
                    }
                );

                const deepseekText = deepseekResponse.data?.choices?.[0]?.message?.content || '';
                console.log('[Scrape] Resposta DeepSeek recebida:', deepseekText.substring(0, 200));
                
                try {
                    let clean = deepseekText.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
                    const parsed = JSON.parse(clean);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        questoes = parsed;
                        iaUsada = 'DeepSeek';
                        console.log('[Scrape] DeepSeek encontrou', questoes.length, 'quest�es!');
                    }
                } catch (e) {
                    const match = deepseekText.match(/\[[\s\S]*\]/);
                    if (match) {
                        try {
                            const parsed = JSON.parse(match[0]);
                            if (Array.isArray(parsed) && parsed.length > 0) {
                                questoes = parsed;
                                iaUsada = 'DeepSeek';
                            }
                        } catch (e2) {}
                    }
                }
            } catch (deepseekError) {
                console.log('[Scrape] DeepSeek falhou:', deepseekError.message);
                if (deepseekError.response) {
                    console.log('[Scrape] Detalhes DeepSeek:', JSON.stringify(deepseekError.response.data));
                }
            }
        }

        // FLUXX/FLOW: CHAMA A API FLOW (OpenAI-compatible) SE SELECIONADO
        if (questoes.length === 0 && usarIA === 'flow') {
            try {
                if (!FLOW_API_KEY) {
                    throw new Error('FLOW_API_KEY n�o configurada no servidor.');
                }
                console.log('[Scrape] Chamando API Flow...');
                const flowResponse = await axios.post(
                    `${FLOW_BASE_URL}/chat/completions`,
                    {
                        model: FLOW_MODEL,
                        messages: [
                            { role: 'system', content: 'Voc� � um assistente especialista em extrair quest�es de concursos p�blicos. Retorne apenas um array JSON v\u00e1lido com as quest�es encontradas, sem markdown.' },
                            { role: 'user', content: prompt }
                        ],
                        temperature: 0.1,
                        max_tokens: 8192
                    },
                    {
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${FLOW_API_KEY}`
                        },
                        timeout: 60000
                    }
                );

                const flowText = flowResponse.data?.choices?.[0]?.message?.content || '';
                console.log('[Scrape] Resposta Flow:', flowText.substring(0, 200));

                try {
                    let clean = flowText.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
                    const parsed = JSON.parse(clean);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        questoes = parsed;
                        iaUsada = 'Flow';
                        console.log('[Scrape] Flow encontrou', questoes.length, 'quest�es!');
                    }
                } catch (e) {
                    const match = flowText.match(/\[[\s\S]*\]/);
                    if (match) {
                        try {
                            const parsed = JSON.parse(match[0]);
                            if (Array.isArray(parsed) && parsed.length > 0) {
                                questoes = parsed;
                                iaUsada = 'Flow';
                            }
                        } catch (e2) {}
                    }
                }
            } catch (flowError) {
                console.log('[Scrape] Flow falhou:', flowError.message);
                if (flowError.response) {
                    console.log('[Scrape] Detalhes Flow:', JSON.stringify(flowError.response.data));
                }
            }
        }

        // FALLBACK: TENTA GEMINI SE DEEPSEEK FALHOU
        if (questoes.length === 0 && (usarIA === 'gemini' || usarIA === 'ambos')) {
            try {
                console.log('[Scrape] Tentando Gemini como fallback...');
                const geminiResponse = await axios.post(
                    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
                    { contents: [{ parts: [{ text: prompt }] }] },
                    { headers: { 'Content-Type': 'application/json' }, timeout: 30000 }
                );

                const geminiText = geminiResponse.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
                console.log('[Scrape] Resposta Gemini:', geminiText.substring(0, 200));
                
                try {
                    let clean = geminiText.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
                    const parsed = JSON.parse(clean);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        questoes = parsed;
                        iaUsada = 'Gemini';
                    }
                } catch (e) {
                    const match = geminiText.match(/\[[\s\S]*\]/);
                    if (match) {
                        try {
                            const parsed = JSON.parse(match[0]);
                            if (Array.isArray(parsed)) questoes = parsed;
                            iaUsada = 'Gemini';
                        } catch (e2) {}
                    }
                }
            } catch (geminiError) {
                console.log('[Scrape] Gemini tamb�m falhou:', geminiError.message);
            }
        }

        // SE IA FALHOU, TENTA EXTRA��O MANUAL
        if (questoes.length === 0) {
            console.log('[Scrape] IA n�o encontrou quest�es. Tentando extra��o manual...');
            
            const lines = pageText.split('\n');
            let currentQuestion = null;
            let currentDiscipline = '';
            let currentBanca = '';
            let currentYear = new Date().getFullYear();
            
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i].trim();
                if (!line) continue;
                
                const infoMatch = line.match(/(.+?)\s+Ano:\s*(\d{4})\s+Banca:\s*(.+?)(?:\s+�rg�o:|$)/);
                if (infoMatch) {
                    currentDiscipline = infoMatch[1].trim();
                    currentYear = parseInt(infoMatch[2]);
                    currentBanca = infoMatch[3].trim();
                    continue;
                }
                
                const qNumberMatch = line.match(/^Q\d+/);
                if (qNumberMatch) {
                    if (currentQuestion && currentQuestion.enunciado && Object.keys(currentQuestion.alternativas).length >= 2) {
                        questoes.push(currentQuestion);
                    }
                    
                    let enunciado = '';
                    let j = i + 1;
                    while (j < lines.length && !lines[j].trim().match(/^Alternativas/i)) {
                        if (lines[j].trim() && !lines[j].trim().match(/^Q\d+/) && !lines[j].trim().match(/^[A-E]\)/)) {
                            enunciado += lines[j].trim() + ' ';
                        }
                        j++;
                    }
                    
                    currentQuestion = {
                        disciplina: currentDiscipline || 'N�o identificada',
                        assunto: 'N�o identificado',
                        banca: currentBanca || 'N�o identificada',
                        ano: currentYear,
                        enunciado: enunciado.trim(),
                        alternativas: {},
                        correta: null,
                        gabarito_comentado: ''
                    };
                    continue;
                }
                
                if (currentQuestion) {
                    const altMatch = line.match(/^([A-E])\s+(.+)/);
                    if (altMatch) {
                        currentQuestion.alternativas[altMatch[1].toUpperCase()] = altMatch[2].trim();
                    }
                    
                    const gabMatch = line.match(/Gabarito:\s*([A-E])/i);
                    if (gabMatch) {
                        currentQuestion.correta = gabMatch[1].toUpperCase();
                    }
                }
            }
            
            if (currentQuestion && currentQuestion.enunciado && Object.keys(currentQuestion.alternativas).length >= 2) {
                questoes.push(currentQuestion);
            }
            
            if (questoes.length > 0) {
                iaUsada = 'Manual (regex)';
            }
        }

        // Verifica se encontrou quest�es
        if (questoes.length === 0) {
            return res.status(422).json({
                erro: "N�o foi poss�vel extrair quest�es",
                textPreview: pageText.substring(0, 500),
                sugestao: "O texto da p�gina n�o cont�m quest�es no formato reconhec�vel. Tente um link diferente ou use upload manual."
            });
        }

        // 3. INSERE AS QUEST�ES NO BANCO
        const client = await pool.connect();
        let insertedCount = 0;
        let errors = [];

        for (const q of questoes) {
            try {
                if (!q.enunciado || !q.alternativas || typeof q.alternativas !== 'object' || Object.keys(q.alternativas).length < 2) {
                    errors.push(`Quest�o inv�lida: enunciado ou alternativas faltando`);
                    continue;
                }

                const disciplina = q.disciplina || 'N�o identificada';
                const assunto = q.assunto || 'N�o identificado';
                const banca = q.banca || 'N�o identificada';
                const ano = parseInt(q.ano) || new Date().getFullYear();
                const correta = extrairAlternativaCorreta(q.correta);
                const gabarito = q.gabarito_comentado || '';

                const imagensQuestao = Array.isArray(q.imagens) ? JSON.stringify(q.imagens) : '[]';

                                await client.query(
                                    `INSERT INTO questoes (enunciado, alternativas, correta, disciplina, assunto, banca, ano, gabarito_comentado, imagens) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                                    [q.enunciado, JSON.stringify(q.alternativas), correta, disciplina, assunto, banca, ano, gabarito, imagensQuestao]
                                );
                insertedCount++;
            } catch (innerErr) {
                errors.push(`Erro na quest�o: ${innerErr.message}`);
            }
        }
        client.release();

        // Prepara preview
        const preview = questoes.slice(0, 3).map(q => ({
            disciplina: q.disciplina || 'N/I',
            banca: q.banca || 'N/I',
            enunciado: (q.enunciado || '').substring(0, 100) + '...',
            alternativas: q.alternativas ? Object.keys(q.alternativas).length + ' alternativas' : '0'
        }));

        res.status(201).json({
            mensagem: `${insertedCount} quest�es extra�das com sucesso via ${iaUsada}!`,
            questoes_encontradas: questoes.length,
            questoes_inseridas: insertedCount,
            ia_utilizada: iaUsada,
            preview: preview,
            erros: errors.length > 0 ? errors : undefined
        });

    } catch (error) {
        console.error("ERRO NO SCRAPING:", error);
        
        if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
            return res.status(503).json({
                erro: "N�o foi poss�vel acessar a URL",
                detalhes: error.message,
                sugestao: "Verifique se a URL est� correta e o site est� acess�vel."
            });
        }
        
        res.status(500).json({
            erro: "Erro ao processar scraping",
            detalhes: error.message
        });
    }
});


// ROTA: Excluir quest�es por disciplina e/ou assunto (Admin)
app.delete('/api/admin/questoes/por-materia', verificarAdmin, async (req, res) => {
    const { disciplina, assunto } = req.body;
    
    if (!disciplina && !assunto) {
        return res.status(400).json({ erro: "Informe ao menos uma disciplina ou assunto para excluir." });
    }

    try {
        let whereClauses = [];
        let queryParams = [];
        let paramIndex = 1;

        if (disciplina) {
            whereClauses.push(`LOWER(disciplina) = LOWER($${paramIndex})`);
            queryParams.push(disciplina);
            paramIndex++;
        }

        if (assunto) {
            whereClauses.push(`LOWER(assunto) = LOWER($${paramIndex})`);
            queryParams.push(assunto);
            paramIndex++;
        }

        const whereString = whereClauses.join(' AND ');
        
        const result = await pool.query(
            `DELETE FROM questoes WHERE ${whereString} RETURNING id`,
            queryParams
        );

        const excluidas = result.rowCount;

        res.json({ 
            mensagem: `${excluidas} quest�o(�es) exclu�da(s) com sucesso!`,
            excluidas: excluidas
        });
    } catch (err) {
        console.error("Erro ao excluir quest�es por mat�ria:", err);
        res.status(500).json({ erro: "Erro interno ao excluir quest�es." });
    }
});

// ROTA: Excluir quest�es por banca (e opcionalmente por disciplina) (Admin)
app.delete('/api/admin/questoes/por-banca', verificarAdmin, async (req, res) => {
    const { banca, disciplina } = req.body;

    if (!banca) {
        return res.status(400).json({ erro: 'Informe a banca para excluir.' });
    }

    try {
        let whereClauses = [];
        let queryParams = [];
        let paramIndex = 1;

        whereClauses.push(`LOWER(banca) = LOWER($${paramIndex})`);
        queryParams.push(banca);
        paramIndex++;

        if (disciplina) {
            whereClauses.push(`LOWER(disciplina) = LOWER($${paramIndex})`);
            queryParams.push(disciplina);
            paramIndex++;
        }

        const whereString = whereClauses.join(' AND ');
        
        const result = await pool.query(
            `DELETE FROM questoes WHERE ${whereString} RETURNING id`,
            queryParams
        );

        const excluidas = result.rowCount;
        const inDisciplina = disciplina ? ` da disciplina "${disciplina}"` : '';
        const msg = `Total de ${excluidas} quest�o(�es) da banca "${banca}"${inDisciplina} foram exclu�da(s).`;

        res.json({ 
            mensagem: excluidas > 0 ? msg : `Nenhuma quest�o encontrada para a banca "${banca}"${inDisciplina}.`,
            excluidas: excluidas
        });
    } catch (err) {
        console.error("Erro ao excluir quest�es por banca:", err);
        res.status(500).json({ erro: "Erro interno ao excluir quest�es." });
    }
});

// ROTA: Remover quest�es duplicadas (Admin)
app.delete('/api/admin/questoes/duplicadas', verificarAdmin, async (req, res) => {
    try {
        // Encontra e remove duplicatas baseado em enunciado + disciplina + assunto
        // Usa TRIM() para normalizar espa�os e BTRIM() para remover espa�os extras no in�cio/fim
        // Tamb�m limita o GROUP BY a textos de at� 1024 caracteres para evitar problemas com textos enormes
        const result = await pool.query(`
            DELETE FROM questoes
            WHERE id NOT IN (
                SELECT MIN(id)
                FROM questoes
                GROUP BY TRIM(BTRIM(LOWER(enunciado))), TRIM(BTRIM(LOWER(disciplina))), TRIM(BTRIM(LOWER(assunto)))
            )
            RETURNING id
        `);

        const removidas = result.rowCount;

        console.log(`[RemoverDuplicadas] ${removidas} quest�es duplicadas removidas`);

        res.json({
            mensagem: `${removidas} quest�o(�es) duplicada(s) removida(s) com sucesso!`,
            removidas: removidas
        });
    } catch (err) {
        console.error("Erro ao remover duplicatas:", err);
        res.status(500).json({ erro: "Erro interno ao remover duplicatas." });
    }
});

// ROTA: Buscar lista de disciplinas, assuntos e bancas para o gerenciamento de quest�es
app.get('/api/admin/questoes/materias', verificarAdmin, async (req, res) => {
    try {
        const [disciplinasResult, assuntosResult, bancasResult] = await Promise.all([
            pool.query('SELECT DISTINCT disciplina, COUNT(*) as total FROM questoes GROUP BY disciplina ORDER BY disciplina'),
            pool.query('SELECT DISTINCT assunto, disciplina, COUNT(*) as total FROM questoes GROUP BY assunto, disciplina ORDER BY disciplina, assunto'),
            pool.query('SELECT banca, COUNT(*) as total FROM questoes WHERE banca IS NOT NULL GROUP BY banca ORDER BY banca')
        ]);
        
        res.json({
            disciplinas: disciplinasResult.rows,
            assuntos: assuntosResult.rows,
            bancas: bancasResult.rows
        });
    } catch (err) {
        console.error("Erro ao buscar mat�rias:", err);
        res.status(500).json({ erro: "Erro ao buscar mat�rias." });
    }
});

// ROTA: Gerar explica��o de IA para uma quest�o (usando DeepSeek)
app.post('/api/questoes/:id/explicacao-ia', verificarToken, async (req, res) => {
    const { id } = req.params;
    try {
        // Busca a quest�o completa no banco de dados
        const result = await pool.query(
            'SELECT enunciado, alternativas, correta, disciplina, assunto, banca, ano, gabarito_comentado FROM questoes WHERE id = $1',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ erro: "Quest�o n�o encontrada." });
        }

        const questao = result.rows[0];
        const alternativasFormatadas = Object.entries(questao.alternativas)
            .map(([letra, texto]) => `${letra}) ${texto}`)
            .join('\n');

        // Monta o prompt para a IA
        const prompt = `Voc� � um professor especialista em concursos p�blicos. Analise a quest�o abaixo e forne�a uma explica��o DID�TICA e DETALHADA.

DISCIPLINA: ${questao.disciplina}
ASSUNTO: ${questao.assunto}
BANCA: ${questao.banca}
ANO: ${questao.ano}

ENUNCIADO:
${questao.enunciado}

ALTERNATIVAS:
${alternativasFormatadas}

ALTERNATIVA CORRETA: ${questao.correta}
${questao.gabarito_comentado ? `GABARITO COMENTADO DO PROFESSOR: ${questao.gabarito_comentado}` : ''}

INSTRU��ES:
1. Explique de forma CONCISA (m�ximo 2 frases) por que a alternativa ${questao.correta} � a CORRETA.
2. Para CADA alternativa errada, d� APENAS UMA frase curta explicando o erro.
3. Se houver um conceito te�rico importante, resuma em no m�ximo 1 frase.
4. Seja DIRETO e OBJETIVO. Nada de introdu��es ou enrola��o.
5. Resposta final deve ter NO M�XIMO 150 palavras.
6. FORMATE a resposta EXATAMENTE assim, com emojis e pulando linha entre cada letra:

? Alternativa ${questao.correta} (CORRETA): [explica��o curta do porqu� est� certa]

? Alternativa [letra]: [explica��o curta do erro]

? Alternativa [letra]: [explica��o curta do erro]

... (repita para cada alternativa errada)

?? Resumo: [conceito te�rico em 1 frase, se relevante]

N�O use markdown, apenas texto puro com emojis e quebras de linha.`;

        // Chama a IA (DeepSeek ou Flow)
        const axios = require('axios');
        const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || '';
        const FLOW_API_KEY = process.env.FLOW_API_KEY || '';
        const FLOW_BASE_URL = process.env.FLOW_BASE_URL || 'https://flowcode.lol/v1';
        const FLOW_MODEL = process.env.FLOW_MODEL || 'claude-opus-5-5';

        console.log(`[Explica��oIA] Gerando explica��o para quest�o ${id}...`);
        
        const deepseekResponse = await axios.post(
            'https://api.deepseek.com/v1/chat/completions',
            {
                model: 'deepseek-chat',
                messages: [
                    { role: 'system', content: 'Voc� � um professor especialista em concursos p�blicos. Forne�a explica��es did�ticas, detalhadas e bem estruturadas. Use apenas texto puro, sem markdown.' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.7,
                max_tokens: 4096
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
                },
                timeout: 60000
            }
        );

        const explicacao = deepseekResponse.data?.choices?.[0]?.message?.content || '';
        
        if (!explicacao) {
            throw new Error('Resposta vazia da API DeepSeek');
        }

        console.log(`[Explica��oIA] Explica��o gerada com sucesso para quest�o ${id} (${explicacao.length} caracteres)`);

        res.json({ explicacao });
    } catch (err) {
        console.error("ERRO NO ENDPOINT /api/questoes/:id/explicacao-ia:", err);

        // Se falhar com DeepSeek, tenta Flow como alternativa
        if (FLOW_API_KEY) {
            try {
                console.log('[ExplicacaoIA] Tentando Flow como alternativa...');
                const flowResponse = await axios.post(
                    `${FLOW_BASE_URL}/chat/completions`,
                    {
                        model: FLOW_MODEL,
                        messages: [
                            { role: 'system', content: 'Voc� � um professor especialista em concursos p�blicos. Forne�a explica��es did�ticas, detalhadas e bem estruturadas. Use apenas texto puro, sem markdown.' },
                            { role: 'user', content: prompt }
                        ],
                        temperature: 0.7,
                        max_tokens: 4096
                    },
                    {
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${FLOW_API_KEY}`
                        },
                        timeout: 60000
                    }
                );

                const explicacao = flowResponse.data?.choices?.[0]?.message?.content || '';
                if (explicacao) {
                    console.log(`[ExplicacaoIA] Explica��o gerada via Flow para quest�o ${id} (${explicacao.length} caracteres)`);
                    return res.json({ explicacao });
                }
                throw new Error('Resposta vazia da API Flow');
            } catch (flowErr) {
                console.error('Erro no fallback Flow:', flowErr.message);
            }
        }

        // Se falhar com DeepSeek e Flow, tenta fallback com Gemini
        try {
            const axios = require('axios');
            const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
            
            const result = await pool.query(
                'SELECT enunciado, alternativas, correta, disciplina, assunto, banca, ano, gabarito_comentado FROM questoes WHERE id = $1',
                [id]
            );
            
            if (result.rows.length === 0) {
                return res.status(404).json({ erro: "Quest�o n�o encontrada." });
            }
            
            const questao = result.rows[0];
            const alternativasFormatadas = Object.entries(questao.alternativas)
                .map(([letra, texto]) => `${letra}) ${texto}`)
                .join('\n');

            const promptFallback = `Explique detalhadamente por que a alternativa ${questao.correta} � a correta para esta quest�o de ${questao.disciplina} (${questao.assunto}, ${questao.banca}, ${questao.ano}) e por que as outras est�o erradas. Enunciado: ${questao.enunciado}. Alternativas: ${alternativasFormatadas}. Gabarito: ${questao.gabarito_comentado || 'N/A'}`;

            const geminiResponse = await axios.post(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
                { contents: [{ parts: [{ text: promptFallback }] }] },
                { headers: { 'Content-Type': 'application/json' }, timeout: 30000 }
            );

            const explicacao = geminiResponse.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            res.json({ explicacao });
        } catch (fallbackErr) {
            console.error("Erro no fallback Gemini:", fallbackErr);
            res.status(500).json({
                erro: "Ocorreu um erro ao gerar a explica��o de IA.",
                detalhes: err.message
            });
        }
    }
});


// ==========================================
// ROTAS DO SISTEMA DE CADERNOS
// ==========================================

// ROTA: Criar um novo caderno
app.post('/api/cadernos', verificarToken, async (req, res) => {
  const { nome, filtros } = req.body;
  const userId = req.user.id;

  if (!nome || !filtros) {
    return res.status(400).json({ erro: 'Nome e filtros são obrigatórios.' });
  }

  try {
    const result = await pool.query(
      'INSERT INTO cadernos (user_id, nome, filtros) VALUES ($1, $2, $3) RETURNING *',
      [userId, nome, JSON.stringify(filtros)]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Erro ao criar caderno:', err);
    res.status(500).json({ erro: 'Erro interno ao criar caderno.' });
  }
});

// ROTA: Listar todos os cadernos do usuário
app.get('/api/cadernos', verificarToken, async (req, res) => {
  const userId = req.user.id;
  try {
    const result = await pool.query(
      `SELECT c.*, 
        (SELECT COUNT(*) FROM caderno_progresso cp WHERE cp.caderno_id = c.id) as questoes_respondidas,
        (SELECT COUNT(*) FROM caderno_progresso cp WHERE cp.caderno_id = c.id AND cp.acertou = true) as acertos
      FROM cadernos c 
      WHERE c.user_id = $1 
      ORDER BY c.updated_at DESC`,
      [userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Erro ao buscar cadernos:', err);
    res.status(500).json({ erro: 'Erro ao buscar cadernos.' });
  }
});

// ROTA: Caderno de erros automático (DEVE vir antes de /api/cadernos/:id para não ser capturado pelo parâmetro :id)
app.get('/api/cadernos/erros/questoes', verificarToken, async (req, res) => {
  const userId = req.user.id;
  const { page = 1, limit = 5 } = req.query;
  const offset = (page - 1) * limit;

  try {
    const [questoesResult, totalResult] = await Promise.all([
      pool.query(
        `SELECT q.*,
          (SELECT h.acertou FROM historico_respostas h WHERE h.questao_id = q.id AND h.user_id = $1 ORDER BY h.data_resposta DESC LIMIT 1) as ultimo_acerto
        FROM questoes q
        WHERE (
          SELECT h.acertou FROM historico_respostas h
          WHERE h.questao_id = q.id AND h.user_id = $1
          ORDER BY h.data_resposta DESC LIMIT 1
        ) = FALSE
        ORDER BY q.id
        LIMIT $2 OFFSET $3`,
        [userId, limit, offset]
      ),
      pool.query(
        `SELECT COUNT(*) as total
        FROM questoes q
        WHERE (
          SELECT h.acertou FROM historico_respostas h
          WHERE h.questao_id = q.id AND h.user_id = $1
          ORDER BY h.data_resposta DESC LIMIT 1
        ) = FALSE`,
        [userId]
      )
    ]);

    res.json({
      data: questoesResult.rows,
      total: parseInt(totalResult.rows[0].total),
      currentPage: parseInt(page),
      totalPages: Math.ceil(parseInt(totalResult.rows[0].total) / limit)
    });
  } catch (err) {
    console.error('Erro ao buscar caderno de erros:', err);
    res.status(500).json({ erro: 'Erro ao buscar caderno de erros.' });
  }
});


// ROTA: Buscar um caderno específico com progresso
app.get('/api/cadernos/:id', verificarToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  try {
    const cadernoResult = await pool.query('SELECT * FROM cadernos WHERE id = $1 AND user_id = $2', [id, userId]);
    if (cadernoResult.rows.length === 0) {
      return res.status(404).json({ erro: 'Caderno não encontrado.' });
    }
    res.json(cadernoResult.rows[0]);
  } catch (err) {
    console.error('Erro ao buscar caderno:', err);
    res.status(500).json({ erro: 'Erro ao buscar caderno.' });
  }
});

// ROTA: Buscar questões de um caderno com filtros salvos
app.get('/api/cadernos/:id/questoes', verificarToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  const { page = 1, limit = 5 } = req.query;

  try {
    const cadernoResult = await pool.query('SELECT * FROM cadernos WHERE id = $1 AND user_id = $2', [id, userId]);
    if (cadernoResult.rows.length === 0) {
      return res.status(404).json({ erro: 'Caderno não encontrado.' });
    }

    const filtros = cadernoResult.rows[0].filtros;
    let whereClauses = [];
    let queryParams = [];
    let paramIdx = 1;

    if (filtros.disciplina) {
      whereClauses.push(`LOWER(q.disciplina) = LOWER($${paramIdx})`);
      queryParams.push(filtros.disciplina);
      paramIdx++;
    }
    if (filtros.assunto) {
      whereClauses.push(`LOWER(q.assunto) = LOWER($${paramIdx})`);
      queryParams.push(filtros.assunto);
      paramIdx++;
    }
    if (filtros.banca) {
      whereClauses.push(`LOWER(q.banca) = LOWER($${paramIdx})`);
      queryParams.push(filtros.banca);
      paramIdx++;
    }
    if (filtros.ano) {
      whereClauses.push(`q.ano = $${paramIdx}`);
      queryParams.push(filtros.ano);
      paramIdx++;
    }

    const whereString = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const offset = (page - 1) * limit;

    const [questoesResult, totalResult] = await Promise.all([
      pool.query(
        `SELECT q.*, cp.respondida as ja_respondida, cp.acertou as acertou_anterior
        FROM questoes q
        LEFT JOIN caderno_progresso cp ON q.id = cp.questao_id AND cp.caderno_id = $${paramIdx} AND cp.user_id = $${paramIdx + 1}
        ${whereString}
        ORDER BY q.id
        LIMIT $${paramIdx + 2} OFFSET $${paramIdx + 3}`,
        [...queryParams, id, userId, limit, offset]
      ),
      pool.query(`SELECT COUNT(*) FROM questoes q ${whereString}`, queryParams)
    ]);

    res.json({
      data: questoesResult.rows,
      total: parseInt(totalResult.rows[0].count),
      currentPage: parseInt(page),
      totalPages: Math.ceil(parseInt(totalResult.rows[0].count) / limit)
    });
  } catch (err) {
    console.error('Erro ao buscar questões do caderno:', err);
    res.status(500).json({ erro: 'Erro ao buscar questões do caderno.' });
  }
});

// ROTA: Deletar um caderno
app.delete('/api/cadernos/:id', verificarToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  try {
    const result = await pool.query('DELETE FROM cadernos WHERE id = $1 AND user_id = $2', [id, userId]);
    if (result.rowCount === 0) {
      return res.status(404).json({ erro: 'Caderno não encontrado.' });
    }
    res.json({ mensagem: 'Caderno deletado com sucesso.' });
  } catch (err) {
    console.error('Erro ao deletar caderno:', err);
    res.status(500).json({ erro: 'Erro ao deletar caderno.' });
  }
});

// ROTA: Salvar progresso no caderno
app.post('/api/cadernos/:id/responder', verificarToken, async (req, res) => {
  const { id: cadernoId } = req.params;
  const userId = req.user.id;
  const { questaoId, acertou } = req.body;

  try {
    await pool.query(
      `INSERT INTO caderno_progresso (caderno_id, user_id, questao_id, respondida, acertou)
       VALUES ($1, $2, $3, true, $4)
       ON CONFLICT (caderno_id, user_id, questao_id) 
       DO UPDATE SET respondida = true, acertou = $4, data_resposta = CURRENT_TIMESTAMP`,
      [cadernoId, userId, questaoId, acertou]
    );

    await pool.query('UPDATE cadernos SET updated_at = CURRENT_TIMESTAMP WHERE id = $1', [cadernoId]);

    res.json({ mensagem: 'Progresso salvo com sucesso.' });
  } catch (err) {
    console.error('Erro ao salvar progresso:', err);
    res.status(500).json({ erro: 'Erro ao salvar progresso.' });
  }
});

// ==========================================
// ROTAS DO SISTEMA DE SIMULADOS
// ==========================================

// Criar um novo simulado
app.post('/api/simulados', verificarToken, async (req, res) => {
  const { nome, total_questoes, tempo_limite_segundos, filtros } = req.body;
  const userId = req.user.id;

  if (!total_questoes || total_questoes < 1) {
    return res.status(400).json({ erro: 'Total de questões é obrigatório.' });
  }

  try {
    let whereClauses = [];
    let queryParams = [];
    let paramIdx = 1;

    if (filtros?.disciplina) {
      whereClauses.push(`LOWER(disciplina) = LOWER($${paramIdx})`);
      queryParams.push(filtros.disciplina);
      paramIdx++;
    }
    if (filtros?.assunto) {
      whereClauses.push(`LOWER(assunto) = LOWER($${paramIdx})`);
      queryParams.push(filtros.assunto);
      paramIdx++;
    }
    if (filtros?.banca) {
      whereClauses.push(`LOWER(banca) = LOWER($${paramIdx})`);
      queryParams.push(filtros.banca);
      paramIdx++;
    }
    if (filtros?.ano) {
      whereClauses.push(`ano = $${paramIdx}`);
      queryParams.push(filtros.ano);
      paramIdx++;
    }

    const whereString = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const questoesResult = await pool.query(
      `SELECT id FROM questoes ${whereString} ORDER BY RANDOM() LIMIT $${paramIdx}`,
      [...queryParams, total_questoes]
    );

    if (questoesResult.rows.length === 0) {
      return res.status(404).json({ erro: 'Nenhuma questão encontrada com esses filtros.' });
    }

    const simuladoResult = await pool.query(
      `INSERT INTO simulados (user_id, nome, total_questoes, tempo_limite_segundos, filtros, status)
       VALUES ($1, $2, $3, $4, $5, 'em_andamento') RETURNING *`,
      [userId, nome || 'Simulado', questoesResult.rows.length, tempo_limite_segundos || null, JSON.stringify(filtros || {})]
    );

    const simulado = simuladoResult.rows[0];

    for (let i = 0; i < questoesResult.rows.length; i++) {
      await pool.query(
        'INSERT INTO simulado_respostas (simulado_id, questao_id, ordem) VALUES ($1, $2, $3)',
        [simulado.id, questoesResult.rows[i].id, i + 1]
      );
    }

    res.status(201).json(simulado);
  } catch (err) {
    console.error('Erro ao criar simulado:', err);
    res.status(500).json({ erro: 'Erro ao criar simulado.' });
  }
});

// Listar simulados do usuário
app.get('/api/simulados', verificarToken, async (req, res) => {
  const userId = req.user.id;
  try {
    const result = await pool.query(
      'SELECT * FROM simulados WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Erro ao buscar simulados:', err);
    res.status(500).json({ erro: 'Erro ao buscar simulados.' });
  }
});

// Buscar um simulado com suas questões
app.get('/api/simulados/:id', verificarToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  try {
    const simuladoResult = await pool.query(
      'SELECT * FROM simulados WHERE id = $1 AND user_id = $2',
      [id, userId]
    );
    if (simuladoResult.rows.length === 0) {
      return res.status(404).json({ erro: 'Simulado não encontrado.' });
    }

    const questoesResult = await pool.query(
      `SELECT q.*, sr.ordem, sr.alternativa_marcada, sr.acertou, sr.respondida_em
       FROM simulado_respostas sr
       JOIN questoes q ON sr.questao_id = q.id
       WHERE sr.simulado_id = $1
       ORDER BY sr.ordem`,
      [id]
    );

    const simulado = simuladoResult.rows[0];
    simulado.questoes = questoesResult.rows;

    res.json(simulado);
  } catch (err) {
    console.error('Erro ao buscar simulado:', err);
    res.status(500).json({ erro: 'Erro ao buscar simulado.' });
  }
});

// Responder questão do simulado
app.post('/api/simulados/:id/responder', verificarToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  const { questaoId, alternativaMarcada, tempoNaQuestao } = req.body;

  try {
    const simuladoCheck = await pool.query(
      'SELECT * FROM simulados WHERE id = $1 AND user_id = $2 AND status = \'em_andamento\'',
      [id, userId]
    );
    if (simuladoCheck.rows.length === 0) {
      return res.status(400).json({ erro: 'Simulado não encontrado ou já finalizado.' });
    }

    const questaoResult = await pool.query('SELECT correta FROM questoes WHERE id = $1', [questaoId]);
    if (questaoResult.rows.length === 0) {
      return res.status(404).json({ erro: 'Questão não encontrada.' });
    }

    const correta = normalizarAlternativas(questaoResult.rows[0].correta);
    const marcada = normalizarAlternativas(alternativaMarcada);
    const acertou = correta === marcada;

    await pool.query(
      `UPDATE simulado_respostas 
       SET alternativa_marcada = $1, acertou = $2, tempo_na_questao_segundos = $3, respondida_em = CURRENT_TIMESTAMP
       WHERE simulado_id = $4 AND questao_id = $5`,
      [alternativaMarcada, acertou, tempoNaQuestao || 0, id, questaoId]
    );

    await pool.query(
      `INSERT INTO historico_respostas (user_id, questao_id, acertou) VALUES ($1, $2, $3)`,
      [userId, questaoId, acertou]
    );

    // Atualizar atividade diária
    await pool.query(
      `INSERT INTO user_atividade_diaria (user_id, data, questoes_respondidas)
       VALUES ($1, CURRENT_DATE, 1)
       ON CONFLICT (user_id, data) 
       DO UPDATE SET questoes_respondidas = user_atividade_diaria.questoes_respondidas + 1`,
      [userId]
    );

    res.json({ acertou, alternativaCorreta: correta });
  } catch (err) {
    console.error('Erro ao responder questão do simulado:', err);
    res.status(500).json({ erro: 'Erro ao responder.' });
  }
});

// Finalizar simulado
app.put('/api/simulados/:id/finalizar', verificarToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  const { tempoGasto } = req.body;

  try {
    const statsResult = await pool.query(
      `SELECT 
        COUNT(*) FILTER (WHERE acertou = true) as acertos,
        COUNT(*) FILTER (WHERE acertou = false) as erros
       FROM simulado_respostas 
       WHERE simulado_id = $1 AND acertou IS NOT NULL`,
      [id]
    );

    const { acertos, erros } = statsResult.rows[0];

    const result = await pool.query(
      `UPDATE simulados 
       SET status = 'finalizado', 
           tempo_gasto_segundos = $1, 
           acertos = $2, 
           erros = $3,
           finalizado_em = CURRENT_TIMESTAMP
       WHERE id = $4 AND user_id = $5
       RETURNING *`,
      [tempoGasto || 0, acertos, erros, id, userId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ erro: 'Simulado não encontrado.' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Erro ao finalizar simulado:', err);
    res.status(500).json({ erro: 'Erro ao finalizar simulado.' });
  }
});

// ==========================================
// ROTAS DE VOTOS EM COMENTÁRIOS (Upvotes/Downvotes)
// ==========================================

// Votar em um comentário
app.post('/api/comentarios/:id/voto', verificarToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  const { voto } = req.body;

  if (![1, -1, 0].includes(voto)) {
    return res.status(400).json({ erro: 'Voto inválido. Use 1 para upvote, -1 para downvote, ou 0 para remover.' });
  }

  try {
    if (voto === 0) {
      await pool.query('DELETE FROM comentario_votos WHERE comentario_id = $1 AND user_id = $2', [id, userId]);
    } else {
      await pool.query(
        `INSERT INTO comentario_votos (comentario_id, user_id, voto) VALUES ($1, $2, $3)
         ON CONFLICT (comentario_id, user_id) DO UPDATE SET voto = $3`,
        [id, userId, voto]
      );
    }

    const resultado = await pool.query(
      `SELECT 
        COALESCE(SUM(CASE WHEN voto = 1 THEN 1 ELSE 0 END), 0) as upvotes,
        COALESCE(SUM(CASE WHEN voto = -1 THEN 1 ELSE 0 END), 0) as downvotes
       FROM comentario_votos WHERE comentario_id = $1`,
      [id]
    );

    res.json({ ...resultado.rows[0], score: parseInt(resultado.rows[0].upvotes) - parseInt(resultado.rows[0].downvotes) });
  } catch (err) {
    console.error('Erro ao votar:', err);
    res.status(500).json({ erro: 'Erro ao processar voto.' });
  }
});

// ==========================================
// ROTAS DE GAMIFICAÇÃO E ATIVIDADE
// ==========================================

// Buscar streak e atividade do usuário
app.get('/api/usuario/streak', verificarToken, async (req, res) => {
  const userId = req.user.id;
  
  try {
    const streakResult = await pool.query(
      `WITH dias_ativos AS (
        SELECT DISTINCT data FROM user_atividade_diaria 
        WHERE user_id = $1 AND questoes_respondidas > 0
        ORDER BY data DESC
      ),
      streak_calc AS (
        SELECT data,
               data - (ROW_NUMBER() OVER (ORDER BY data DESC)) * INTERVAL '1 day' as grp
        FROM dias_ativos
        WHERE data >= CURRENT_DATE - INTERVAL '30 days'
      )
      SELECT COUNT(*) as streak FROM streak_calc 
      WHERE grp = (SELECT grp FROM streak_calc ORDER BY data DESC LIMIT 1)`,
      [userId]
    );

    const hojeResult = await pool.query(
      'SELECT questoes_respondidas FROM user_atividade_diaria WHERE user_id = $1 AND data = CURRENT_DATE',
      [userId]
    );

    const metaResult = await pool.query(
      'SELECT meta_questoes_diaria FROM user_metas WHERE user_id = $1',
      [userId]
    );

    res.json({
      streak: parseInt(streakResult.rows[0]?.streak || 0),
      questoes_hoje: parseInt(hojeResult.rows[0]?.questoes_respondidas || 0),
      meta_diaria: parseInt(metaResult.rows[0]?.meta_questoes_diaria || 20)
    });
  } catch (err) {
    console.error('Erro ao buscar streak:', err);
    res.status(500).json({ erro: 'Erro ao buscar dados de atividade.' });
  }
});

// Atualizar meta diária
app.put('/api/usuario/metas', verificarToken, async (req, res) => {
  const userId = req.user.id;
  const { meta_questoes_diaria } = req.body;

  if (!meta_questoes_diaria || meta_questoes_diaria < 1) {
    return res.status(400).json({ erro: 'Meta deve ser maior que zero.' });
  }

  try {
    await pool.query(
      `INSERT INTO user_metas (user_id, meta_questoes_diaria) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET meta_questoes_diaria = $2, updated_at = CURRENT_TIMESTAMP`,
      [userId, meta_questoes_diaria]
    );
    res.json({ mensagem: 'Meta atualizada com sucesso.' });
  } catch (err) {
    console.error('Erro ao atualizar meta:', err);
    res.status(500).json({ erro: 'Erro ao atualizar meta.' });
  }
});

app.get('/', (req, res) => {
    res.send('<h1>API do Sistema de Questões está no ar!</h1>');
});

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Servidor rodando em http://0.0.0.0:${PORT}`);
    });
  } catch (err) {
    console.error('Falha ao iniciar servidor:', err);
    process.exit(1);
  }
}

iniciarServidor();
