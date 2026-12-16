const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const production = process.env.NODE_ENV === 'production';
if (production && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('Configure JWT_SECRET com pelo menos 32 caracteres no ambiente da hospedagem.');
}
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-change-this-secret-before-deploying';
const db = new Database(process.env.DB_PATH || path.join(__dirname, 'siteez.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0,
 verify_hash TEXT, verify_expires INTEGER, resend_after INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS projects (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
 name TEXT NOT NULL, kind TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
 data TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id)
);
`);
// Migração compatível com bancos SQLite já existentes.
try { db.exec('ALTER TABLE users ADD COLUMN resend_after INTEGER NOT NULL DEFAULT 0'); } catch (err) { if (!String(err.message).includes('duplicate column')) throw err; }
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '200kb' }));
// Não exponha a pasta raiz: ela contém server.js e o banco SQLite.
// A página inicial é servida explicitamente pela rota abaixo.
const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const aiLimit = rateLimit({ windowMs: 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v, max = 200) => String(v || '').trim().slice(0, max);
function tokenFor(user) {
 return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}
function requireAuth(req, res, next) {
 const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '';
 if (!token) return res.status(401).json({ error: 'Entre na sua conta para continuar.' });
 try { req.user = jwt.verify(token, JWT_SECRET); next(); }
 catch { return res.status(401).json({ error: 'Sessão expirada. Entre novamente.' }); }
}
async function sendVerification(email, code) {
 if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS || !process.env.EMAIL_FROM) {
   if (!production) console.log('[DEV] Código de confirmação para', email, ':', code);
   else throw new Error('O envio de e-mail ainda não foi configurado na hospedagem.');
   return;
 }
 const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
  secure: Number(process.env.SMTP_PORT || 587) === 465,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
 });
 await transporter.sendMail({
  from: process.env.EMAIL_FROM, to: email,
  subject: 'Seu código de confirmação — SEU SITE.EZ',
  text: 'Seu código de confirmação é ' + code + '. Ele expira em 15 minutos.'
 });
}
app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'SEU SITE.EZ 2.0' }));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.post('/api/auth/register', authLimit, async (req, res) => {
 const email = clean(req.body.email, 254).toLowerCase();
 const password = String(req.body.password || '');
 if (!emailPattern.test(email) || password.length < 8 || password.length > 100)
  return res.status(400).json({ error: 'Informe um e-mail válido e uma senha de 8 a 100 caracteres.' });
 if (db.prepare('SELECT id FROM users WHERE email = ?').get(email))
  return res.status(409).json({ error: 'Este e-mail já está cadastrado. Tente entrar.' });
 const code = String(crypto.randomInt(100000, 1000000));
 const verifyHash = await bcrypt.hash(code, 10);
 const passwordHash = await bcrypt.hash(password, 12);
 const result = db.prepare('INSERT INTO users (email,password_hash,verify_hash,verify_expires) VALUES (?,?,?,?)')
  .run(email, passwordHash, verifyHash, Date.now() + 15 * 60 * 1000);
 try { await sendVerification(email, code); }
 catch (err) {
  db.prepare('DELETE FROM users WHERE id = ?').run(result.lastInsertRowid);
  return res.status(503).json({ error: err.message });
 }
 res.status(201).json({ message: 'Conta criada. Confira seu e-mail para pegar o código de confirmação.' });
});

app.post('/api/auth/resend-code', authLimit, async (req, res) => {
 const email = clean(req.body.email, 254).toLowerCase();
 const user = db.prepare('SELECT * FROM users WHERE email = ? AND verified = 0').get(email);
 if (!user) return res.json({ message: 'Se a conta existir e precisar de confirmação, enviaremos um novo código.' });
 const now = Date.now();
 if (Number(user.resend_after || 0) > now) {
  const wait = Math.ceil((Number(user.resend_after) - now) / 1000);
  return res.status(429).json({ error: 'Aguarde ' + wait + ' segundos antes de pedir outro código.' });
 }
 const code = String(crypto.randomInt(100000, 1000000));
 const hash = await bcrypt.hash(code, 10);
 try { await sendVerification(email, code); }
 catch (err) { return res.status(503).json({ error: err.message }); }
 db.prepare('UPDATE users SET verify_hash=?,verify_expires=?,resend_after=? WHERE id=?')
  .run(hash, now + 900000, now + 30000, user.id);
 res.json({ message: 'Novo código enviado. Confira seu e-mail.' });
});

app.post('/api/auth/verify', authLimit, async (req, res) => {
 const email = clean(req.body.email, 254).toLowerCase();
 const code = clean(req.body.code, 6);
 const user = db.prepare('SELECT * FROM users WHERE email = ? AND verified = 0').get(email);
 if (!user || !user.verify_hash || Date.now() > user.verify_expires || !/^\d{6}$/.test(code) || !(await bcrypt.compare(code, user.verify_hash)))
  return res.status(400).json({ error: 'Código inválido ou expirado. Peça outro código.' });
 db.prepare('UPDATE users SET verified=1,verify_hash=NULL,verify_expires=NULL WHERE id=?').run(user.id);
 res.json({ message: 'E-mail confirmado!', token: tokenFor(user), user: { id: user.id, email: user.email } });
});

app.post('/api/auth/login', authLimit, async (req, res) => {
 const email = clean(req.body.email, 254).toLowerCase();
 const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
 if (!user || !(await bcrypt.compare(String(req.body.password || ''), user.password_hash)))
  return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
 if (!user.verified) return res.status(403).json({ error: 'Confirme seu e-mail antes de entrar.' });
 res.json({ token: tokenFor(user), user: { id: user.id, email: user.email } });
});

app.get('/api/me', requireAuth, (req, res) => {
 res.json({ user: { id: Number(req.user.sub), email: req.user.email } });
});

app.get('/api/projects', requireAuth, (req, res) => {
 const projects = db.prepare('SELECT id,name,kind,description,data,created_at FROM projects WHERE user_id=? ORDER BY id DESC')
  .all(Number(req.user.sub)).map(p => ({ ...p, data: JSON.parse(p.data || '{}') }));
 res.json({ projects });
});
app.post('/api/projects', requireAuth, (req, res) => {
 const name = clean(req.body.name, 80), kind = clean(req.body.kind, 50), description = clean(req.body.description, 1000);
 if (!name || !kind) return res.status(400).json({ error: 'Informe o nome e o tipo do projeto.' });
 const result = db.prepare('INSERT INTO projects (user_id,name,kind,description,data) VALUES (?,?,?,?,?)')
  .run(Number(req.user.sub), name, kind, description, JSON.stringify(req.body.data || {}));
 res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Projeto salvo.' });
});

app.post('/api/ai', requireAuth, aiLimit, async (req, res) => {
 if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'IA.Hc ainda não foi ativada: falta configurar a chave de IA no servidor.' });
 const prompt = clean(req.body.prompt, 4000);
 if (!prompt) return res.status(400).json({ error: 'Escreva o que você quer criar.' });
 try {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
   method: 'POST',
   headers: { 'Authorization': 'Bearer ' + process.env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
   body: JSON.stringify({
    model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
    messages: [
     { role: 'system', content: 'Você é IA.Hc, assistente do SEU SITE.EZ. Ajude iniciantes em português do Brasil a planejar sites e aplicativos. Seja claro, seguro e prático. Não afirme que publicou ou executou algo.' },
     { role: 'user', content: prompt }
    ],
    temperature: 0.7
   })
  });
  const payload = await response.json();
  if (!response.ok) return res.status(502).json({ error: 'O serviço de IA não respondeu corretamente. Confira a configuração do servidor.' });
  res.json({ answer: payload.choices?.[0]?.message?.content || 'Não consegui gerar uma resposta agora.' });
 } catch { res.status(502).json({ error: 'Não foi possível conectar à IA agora.' }); }
});

app.get('*', (req, res, next) => {
 if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Rota não encontrada.' });
 res.sendFile(path.join(__dirname, 'index.html'));
});
app.listen(PORT, () => console.log('SEU SITE.EZ 2.0 rodando na porta ' + PORT));
