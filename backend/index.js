// Cofre — API Node + Express + PostgreSQL.
// Importes en CENTIMOS (enteros): 1250 = 12,50 EUR.
// Sin ninguna clave de Gemini en el servidor: la clave de cada
// usuario vive solo en su dispositivo (Ajustes > IA, localStorage).
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'solo-para-desarrollo-local-cambialo';
if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  console.error('FALTA JWT_SECRET en variables de entorno. La app arranca igual, pero pon una en EasyPanel.');
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Al arrancar, crea las tablas si no existen (init.sql es idempotente).
// OJO: en Docker index.js vive en /app y db en /app/db; en el repo index.js
// vive en backend/ y db en <repo>/db. Se busca en los dos sitios.
async function initDb(retries = 10) {
  const candidates = [
    path.join(__dirname, 'db', 'init.sql'),
    path.join(__dirname, '..', 'db', 'init.sql'),
  ];
  const sqlPath = candidates.find((p) => fs.existsSync(p));
  if (!sqlPath) throw new Error(`No se encontró db/init.sql (buscado en: ${candidates.join(', ')})`);
  const sql = fs.readFileSync(sqlPath, 'utf8');
  for (let i = 1; i <= retries; i++) {
    try {
      await pool.query(sql);
      console.log('Base de datos lista (init.sql aplicado).');
      return;
    } catch (e) {
      console.error(`BD no lista (intento ${i}/${retries}): ${e.message}`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  console.error('No se pudo conectar a PostgreSQL. Revisa DATABASE_URL en EasyPanel.');
}

// CORS: qué orígenes (frontends) pueden llamar a esta API.
// Se autoriza con FRONTEND_URL en variables de entorno del backend:
// la URL pública del frontend, o varias separadas por comas.
// Sin esa variable se permite cualquier origen (como hasta ahora,
// útil en local). En EasyPanel hay que ponerla: si el navegador
// no ve Access-Control-Allow-Origin en la respuesta, bloquea la
// llamada aunque el backend esté en verde.
const FRONTEND_URLS = (process.env.FRONTEND_URL || '')
  .split(',')
  // El Origin del navegador nunca lleva barra final; si la URL
  // configurada la lleva, no coincidiría nunca. Se quita aquí.
  .map((u) => u.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const corsOptions = FRONTEND_URLS.length
  ? { origin: FRONTEND_URLS, credentials: true }
  : {};
console.log('CORS: orígenes permitidos:', FRONTEND_URLS.length ? FRONTEND_URLS.join(', ') : '(todos)');

const app = express();
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));

// ---------- utilidades ----------
const toCents = (euros) => Math.round(Number(euros) * 100);
const validCents = (c) => Number.isInteger(c) && c > 0;
const monthOf = (d) => (d || new Date().toISOString().slice(0, 10)).slice(0, 7);
function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Falta el token de sesion. Entra de nuevo.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Sesion caducada. Entra de nuevo.' });
  }
}
const sign = (user) => jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '30d' });

// Genera los movimientos de las reglas recurrentes vencidas (hasta hoy).
async function runRecurring(userId) {
  const { rows } = await pool.query(
    'SELECT * FROM recurring_rules WHERE user_id = $1 AND active = TRUE AND next_run <= CURRENT_DATE',
    [userId]
  );
  const generated = [];
  for (const r of rows) {
    let runDate = new Date(r.next_run);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let guard = 0;
    while (runDate <= today && guard++ < 370) {
      const iso = runDate.toISOString().slice(0, 10);
      const exists = await pool.query(
        'SELECT 1 FROM transactions WHERE recurring_rule_id = $1 AND date = $2 LIMIT 1',
        [r.id, iso]
      );
      if (exists.rowCount === 0) {
        const ins = await pool.query(
          `INSERT INTO transactions (user_id, account_id, category_id, recurring_rule_id, type, amount_cents, concept, date, source)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'recurrente') RETURNING *`,
          [r.user_id, r.account_id, r.category_id, r.id, r.type, r.amount_cents, r.concept, iso]
        );
        generated.push(ins.rows[0]);
      }
      const next = new Date(runDate);
      if (r.frequency === 'daily') next.setDate(next.getDate() + 1);
      else if (r.frequency === 'weekly') next.setDate(next.getDate() + 7);
      else if (r.frequency === 'yearly') next.setFullYear(next.getFullYear() + 1);
      else next.setMonth(next.getMonth() + 1);
      runDate = next;
    }
    await pool.query('UPDATE recurring_rules SET next_run = $1 WHERE id = $2', [
      runDate.toISOString().slice(0, 10), r.id,
    ]);
  }
  return generated;
}

// ---------- salud ----------
app.get('/api/health', (req, res) => res.json({ ok: true }));

// ---------- auth ----------
app.post('/api/auth/register', async (req, res) => {
  const { email, password, currency } = req.body || {};
  if (!email || !password || password.length < 6) {
    return res.status(400).json({ error: 'Email valido y contrasena de al menos 6 caracteres.' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      'INSERT INTO users (email, password_hash, currency) VALUES ($1,$2,$3) RETURNING id, email, currency',
      [email.toLowerCase().trim(), hash, currency || 'EUR']
    );
    const user = rows[0];
    await pool.query(
      "INSERT INTO accounts (user_id, name, type, initial_balance_cents) VALUES ($1,'Banco','bank',0)",
      [user.id]
    );
    res.json({ token: sign(user), user });
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ error: 'Ese email ya tiene cuenta.' });
    console.error(e);
    res.status(500).json({ error: 'No se pudo crear la cuenta.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [(email || '').toLowerCase().trim()]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password || '', user.password_hash))) {
    return res.status(401).json({ error: 'Email o contrasena incorrectos.' });
  }
  res.json({ token: sign(user), user: { id: user.id, email: user.email, currency: user.currency } });
});

app.get('/api/auth/me', auth, async (req, res) => {
  const { rows } = await pool.query('SELECT id, email, currency FROM users WHERE id = $1', [req.user.id]);
  res.json(rows[0]);
});

// ---------- cuentas y categorias ----------
app.get('/api/accounts', auth, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM accounts WHERE user_id = $1 ORDER BY created_at', [req.user.id]);
  res.json(rows);
});
app.post('/api/accounts', auth, async (req, res) => {
  const { name, type, initial_balance_cents } = req.body || {};
  if (!name) return res.status(400).json({ error: 'La cuenta necesita un nombre.' });
  const { rows } = await pool.query(
    'INSERT INTO accounts (user_id, name, type, initial_balance_cents) VALUES ($1,$2,$3,$4) RETURNING *',
    [req.user.id, name, type || 'bank', Number(initial_balance_cents) || 0]
  );
  res.json(rows[0]);
});
// Cambiar el saldo inicial de una cuenta propia (lo usa la configuración
// inicial tras el registro: "¿cuánto dinero tienes ahora?").
app.put('/api/accounts/:id', auth, async (req, res) => {
  const amount = Number((req.body || {}).initial_balance_cents);
  if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: 'El saldo tiene que ser 0 o más.' });
  const { rows } = await pool.query(
    'UPDATE accounts SET initial_balance_cents = $1 WHERE id = $2 AND user_id = $3 RETURNING *',
    [Math.round(amount), req.params.id, req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Cuenta no encontrada.' });
  res.json(rows[0]);
});
app.get('/api/categories', auth, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT * FROM categories WHERE user_id IS NULL OR user_id = $1 ORDER BY kind, name',
    [req.user.id]
  );
  res.json(rows);
});
app.post('/api/categories', auth, async (req, res) => {
  const { name, icon, color, kind } = req.body || {};
  if (!name) return res.status(400).json({ error: 'La categoria necesita un nombre.' });
  const { rows } = await pool.query(
    'INSERT INTO categories (user_id, name, icon, color, kind) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [req.user.id, name, icon || '💰', color || '#6b7280', kind === 'income' ? 'income' : 'expense']
  );
  res.json(rows[0]);
});

// ---------- movimientos ----------
app.get('/api/transactions', auth, async (req, res) => {
  const { month, type, category_id } = req.query;
  const params = [req.user.id];
  let where = 't.user_id = $1';
  if (month) {
    // Fin de mes exclusivo (primer dia del mes siguiente): '2026-11-31' no existe y tumbaba la consulta.
    const [y, m] = month.split('-').map(Number);
    const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    params.push(`${month}-01`, next);
    where += ` AND t.date >= $${params.length - 1} AND t.date < $${params.length}`;
  }
  if (type) { params.push(type); where += ` AND t.type = $${params.length}`; }
  if (category_id) { params.push(category_id); where += ` AND t.category_id = $${params.length}`; }
  const { rows } = await pool.query(
    `SELECT t.*, c.name AS category_name, c.icon AS category_icon, a.name AS account_name
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN accounts a ON a.id = t.account_id WHERE ${where} ORDER BY t.date DESC, t.created_at DESC LIMIT 500`,
    params
  );
  res.json(rows);
});

app.post('/api/transactions', auth, async (req, res) => {
  const { account_id, category_id, type, amount_cents, concept, note, date, source } = req.body || {};
  if (!validCents(Number(amount_cents))) return res.status(400).json({ error: 'El importe tiene que ser mayor que 0.' });
  if (!concept || !['income', 'expense'].includes(type)) {
    return res.status(400).json({ error: 'Faltan el concepto o el tipo (ingreso/gasto).' });
  }
  const { rows } = await pool.query(
    `INSERT INTO transactions (user_id, account_id, category_id, type, amount_cents, concept, note, date, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [req.user.id, account_id || null, category_id || null, type, Number(amount_cents),
     concept, note || '', date || new Date().toISOString().slice(0, 10),
     ['manual', 'ia', 'recurrente'].includes(source) ? source : 'manual']
  );
  const roundup = await applyRoundup(req.user.id, rows[0]);
  res.json({ ...rows[0], roundup_cents: roundup });
});

app.put('/api/transactions/:id', auth, async (req, res) => {
  const { account_id, category_id, type, amount_cents, concept, note, date } = req.body || {};
  if (!validCents(Number(amount_cents))) return res.status(400).json({ error: 'El importe tiene que ser mayor que 0.' });
  const { rows } = await pool.query(
    `UPDATE transactions SET account_id=$1, category_id=$2, type=$3, amount_cents=$4, concept=$5, note=$6, date=$7
     WHERE id=$8 AND user_id=$9 RETURNING *`,
    [account_id || null, category_id || null, type, Number(amount_cents), concept, note || '', date, req.params.id, req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Movimiento no encontrado.' });
  res.json(rows[0]);
});

app.delete('/api/transactions/:id', auth, async (req, res) => {
  await pool.query('DELETE FROM transactions WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});

// ---------- resumen mensual + ultimos 6 meses ----------
app.get('/api/summary', auth, async (req, res) => {
  const month = monthOf(req.query.month);
  await runRecurring(req.user.id);
  const totals = await pool.query(
    `SELECT type, COALESCE(SUM(amount_cents),0)::bigint AS total FROM transactions
     WHERE user_id = $1 AND to_char(date,'YYYY-MM') = $2 GROUP BY type`,
    [req.user.id, month]
  );
  const byCat = await pool.query(
    `SELECT COALESCE(c.name,'Sin categoria') AS name, COALESCE(c.color,'#6b7280') AS color,
            COALESCE(c.icon,'💰') AS icon, COALESCE(SUM(t.amount_cents),0)::bigint AS total
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.user_id = $1 AND t.type = 'expense' AND to_char(t.date,'YYYY-MM') = $2
     GROUP BY c.name, c.color, c.icon ORDER BY total DESC`,
    [req.user.id, month]
  );
  const history = await pool.query(
    `SELECT to_char(date,'YYYY-MM') AS month, type, COALESCE(SUM(amount_cents),0)::bigint AS total
     FROM transactions WHERE user_id = $1 AND date >= CURRENT_DATE - INTERVAL '6 months'
     GROUP BY 1, 2 ORDER BY 1`,
    [req.user.id]
  );
  const balances = await pool.query(
    `SELECT COALESCE(SUM(initial_balance_cents),0)::bigint AS initial FROM accounts WHERE user_id = $1`,
    [req.user.id]
  );
  const allTotals = await pool.query(
    `SELECT type, COALESCE(SUM(amount_cents),0)::bigint AS total FROM transactions WHERE user_id = $1 GROUP BY type`,
    [req.user.id]
  );
  const income = Number((totals.rows.find((r) => r.type === 'income') || {}).total || 0);
  const expense = Number((totals.rows.find((r) => r.type === 'expense') || {}).total || 0);
  const allIncome = Number((allTotals.rows.find((r) => r.type === 'income') || {}).total || 0);
  const allExpense = Number((allTotals.rows.find((r) => r.type === 'expense') || {}).total || 0);
  res.json({
    month, income_cents: income, expense_cents: expense,
    balance_cents: Number(balances.rows[0].initial) + allIncome - allExpense,
    by_category: byCat.rows, history: history.rows,
  });
});

// ---------- presupuestos ----------
app.get('/api/budgets', auth, async (req, res) => {
  const month = monthOf(req.query.month);
  const { rows } = await pool.query(
    `SELECT b.*, c.name AS category_name,
       COALESCE((SELECT SUM(amount_cents) FROM transactions t WHERE t.user_id = b.user_id
         AND t.type = 'expense' AND to_char(t.date,'YYYY-MM') = $2
         AND (b.category_id IS NULL OR t.category_id = b.category_id)), 0)::bigint AS spent_cents
     FROM budgets b LEFT JOIN categories c ON c.id = b.category_id WHERE b.user_id = $1`,
    [req.user.id, month]
  );
  res.json(rows);
});
app.post('/api/budgets', auth, async (req, res) => {
  const { category_id, monthly_limit_cents } = req.body || {};
  if (!validCents(Number(monthly_limit_cents))) return res.status(400).json({ error: 'El limite tiene que ser mayor que 0.' });
  const { rows } = await pool.query(
    `INSERT INTO budgets (user_id, category_id, monthly_limit_cents) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, category_id) DO UPDATE SET monthly_limit_cents = EXCLUDED.monthly_limit_cents RETURNING *`,
    [req.user.id, category_id || null, Number(monthly_limit_cents)]
  );
  res.json(rows[0]);
});
app.delete('/api/budgets/:id', auth, async (req, res) => {
  await pool.query('DELETE FROM budgets WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});

// ---------- metas de ahorro ----------
app.get('/api/goals', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT g.*, COALESCE((SELECT SUM(amount_cents) FROM goal_contributions WHERE goal_id = g.id),0)::bigint AS saved_cents
     FROM goals g WHERE g.user_id = $1 ORDER BY g.created_at`,
    [req.user.id]
  );
  res.json(rows);
});
app.post('/api/goals', auth, async (req, res) => {
  const { name, target_amount_cents, deadline, account_id } = req.body || {};
  if (!name || !validCents(Number(target_amount_cents))) {
    return res.status(400).json({ error: 'La meta necesita nombre y objetivo mayor que 0.' });
  }
  const { rows } = await pool.query(
    'INSERT INTO goals (user_id, account_id, name, target_amount_cents, deadline) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [req.user.id, account_id || null, name, Number(target_amount_cents), deadline || null]
  );
  res.json(rows[0]);
});
app.delete('/api/goals/:id', auth, async (req, res) => {
  await pool.query('DELETE FROM goals WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});
app.post('/api/goals/:id/contribute', auth, async (req, res) => {
  const { amount_cents, account_id, date, contributor_name } = req.body || {};
  if (!validCents(Number(amount_cents))) return res.status(400).json({ error: 'La aportacion tiene que ser mayor que 0.' });
  const goal = await pool.query('SELECT * FROM goals WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!goal.rows.length) return res.status(404).json({ error: 'Meta no encontrada.' });
  const tx = await pool.query(
    `INSERT INTO transactions (user_id, account_id, type, amount_cents, concept, date, source)
     VALUES ($1,$2,'expense',$3,$4,$5,'manual') RETURNING *`,
    [req.user.id, account_id || goal.rows[0].account_id, Number(amount_cents),
     `Aportacion a meta: ${goal.rows[0].name}`, date || new Date().toISOString().slice(0, 10)]
  );
  const { rows } = await pool.query(
    "INSERT INTO goal_contributions (goal_id, transaction_id, amount_cents, date, kind, contributor_name) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *",
    [req.params.id, tx.rows[0].id, Number(amount_cents), date || new Date().toISOString().slice(0, 10),
     contributor_name ? 'shared' : 'manual', contributor_name || null]
  );
  res.json(rows[0]);
});

// ---------- recurrentes ----------
app.get('/api/recurring', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT r.*, c.name AS category_name FROM recurring_rules r
     LEFT JOIN categories c ON c.id = r.category_id WHERE r.user_id = $1 ORDER BY r.next_run`,
    [req.user.id]
  );
  res.json(rows);
});
app.post('/api/recurring', auth, async (req, res) => {
  const { account_id, category_id, concept, amount_cents, type, frequency, day_of_month, next_run } = req.body || {};
  if (!concept || !validCents(Number(amount_cents))) {
    return res.status(400).json({ error: 'El recurrente necesita concepto e importe mayor que 0.' });
  }
  const { rows } = await pool.query(
    `INSERT INTO recurring_rules (user_id, account_id, category_id, concept, amount_cents, type, frequency, day_of_month, next_run)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [req.user.id, account_id || null, category_id || null, concept, Number(amount_cents),
     type === 'income' ? 'income' : 'expense',
     ['daily', 'weekly', 'monthly', 'yearly'].includes(frequency) ? frequency : 'monthly',
     day_of_month ? Number(day_of_month) : null,
     next_run || new Date().toISOString().slice(0, 10)]
  );
  res.json(rows[0]);
});
app.put('/api/recurring/:id', auth, async (req, res) => {
  const { active } = req.body || {};
  const { rows } = await pool.query(
    'UPDATE recurring_rules SET active = $1 WHERE id = $2 AND user_id = $3 RETURNING *',
    [active !== false, req.params.id, req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Regla no encontrada.' });
  res.json(rows[0]);
});
app.delete('/api/recurring/:id', auth, async (req, res) => {
  await pool.query('DELETE FROM recurring_rules WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});
app.post('/api/recurring/run', auth, async (req, res) => {
  res.json({ generated: await runRecurring(req.user.id) });
});


// ============================================================
// FUNCIONES ESTRELLA (v1.1) — tickets, suscripciones, redondeo,
// cofres compartidos, retos/rachas, "me lo puedo permitir",
// prediccion de fin de mes, importacion CSV y avisos/widgets.
// La clave de Gemini NUNCA pasa por el servidor: la extraccion
// del ticket la hace el frontend con la clave local del usuario.
// ============================================================

// ---------- redondeo: se aplica al crear un gasto ----------
async function applyRoundup(userId, tx) {
  if (tx.type !== 'expense' || !tx.account_id) return 0;
  const { rows } = await pool.query(
    `SELECT rr.*, g.name AS goal_name FROM roundup_rules rr
     JOIN goals g ON g.id = rr.goal_id
     WHERE rr.user_id = $1 AND rr.account_id = $2 AND rr.active = TRUE LIMIT 1`,
    [userId, tx.account_id]
  );
  if (!rows.length) return 0;
  const diff = (100 - (Number(tx.amount_cents) % 100)) % 100;
  if (diff <= 0) return 0;
  const r = rows[0];
  const rtx = await pool.query(
    `INSERT INTO transactions (user_id, account_id, type, amount_cents, concept, date, source)
     VALUES ($1,$2,'expense',$3,$4,$5,'manual') RETURNING *`,
    [userId, tx.account_id, diff, `Redondeo a meta: ${r.goal_name}`, tx.date]
  );
  await pool.query(
    `INSERT INTO goal_contributions (goal_id, transaction_id, amount_cents, date, kind)
     VALUES ($1,$2,$3,$4,'roundup')`,
    [r.goal_id, rtx.rows[0].id, diff, tx.date]
  );
  return diff;
}

// ---------- 1. tickets ----------
app.post('/api/tickets', auth, async (req, res) => {
  const { image_base64, merchant, amount_cents, ticket_date } = req.body || {};
  if (!image_base64 || image_base64.length > 8000000) {
    return res.status(400).json({ error: 'La foto del ticket es obligatoria (max. ~6 MB).' });
  }
  const { rows } = await pool.query(
    `INSERT INTO tickets (user_id, image_base64, merchant, amount_cents, ticket_date)
     VALUES ($1,$2,$3,$4,$5) RETURNING id, merchant, amount_cents, ticket_date, status, created_at`,
    [req.user.id, image_base64, merchant || null,
     amount_cents ? Number(amount_cents) : null, ticket_date || null]
  );
  res.json(rows[0]);
});
app.get('/api/tickets', auth, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, merchant, amount_cents, ticket_date, status, created_at FROM tickets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
    [req.user.id]
  );
  res.json(rows);
});
app.post('/api/tickets/:id/confirm', auth, async (req, res) => {
  const { account_id, category_id, concept, amount_cents, date } = req.body || {};
  const t = await pool.query('SELECT * FROM tickets WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!t.rows.length) return res.status(404).json({ error: 'Ticket no encontrado.' });
  const ticket = t.rows[0];
  const cents = Number(amount_cents || ticket.amount_cents);
  if (!validCents(cents)) return res.status(400).json({ error: 'El ticket necesita un importe mayor que 0.' });
  const tx = await pool.query(
    `INSERT INTO transactions (user_id, account_id, category_id, type, amount_cents, concept, date, source, ticket_id)
     VALUES ($1,$2,$3,'expense',$4,$5,$6,'ia',$7) RETURNING *`,
    [req.user.id, account_id || null, category_id || null, cents,
     concept || ticket.merchant || 'Ticket', date || ticket.ticket_date || new Date().toISOString().slice(0, 10), ticket.id]
  );
  await pool.query("UPDATE tickets SET status = 'confirmed', transaction_id = $1 WHERE id = $2", [tx.rows[0].id, ticket.id]);
  res.json({ transaction: tx.rows[0], roundup_cents: await applyRoundup(req.user.id, tx.rows[0]) });
});

// ---------- 2. detector de suscripciones ----------
app.get('/api/subscriptions', auth, async (req, res) => {
  const out = [];
  const rules = await pool.query(
    `SELECT r.*, c.name AS category_name FROM recurring_rules r
     LEFT JOIN categories c ON c.id = r.category_id
     WHERE r.user_id = $1 AND r.type = 'expense' ORDER BY r.amount_cents DESC`,
    [req.user.id]
  );
  for (const r of rules.rows) {
    const lastTx = await pool.query(
      'SELECT date, amount_cents FROM transactions WHERE recurring_rule_id = $1 ORDER BY date DESC LIMIT 1',
      [r.id]
    );
    const last = lastTx.rows[0];
    const daysSince = last ? Math.floor((Date.now() - new Date(last.date)) / 864e5) : 999;
    const priceUp = last ? Number(last.amount_cents) > Number(r.amount_cents) : false;
    out.push({
      source: 'recurrente', id: r.id, concept: r.concept,
      amount_cents: Number(r.amount_cents), frequency: r.frequency,
      next_run: r.next_run, active: r.active, last_date: last ? last.date : null,
      price_up: priceUp, unused: daysSince > 75,
      suggestion: !r.active ? 'En pausa.' : priceUp ? `Subio de precio (ultimo cargo ${Number(last.amount_cents) / 100} €). Revisa si te compensa.` : daysSince > 75 ? 'Sin cargos en mas de 75 dias. ¿La sigues usando?' : 'Al dia.',
    });
  }
  const rep = await pool.query(
    `SELECT lower(regexp_replace(concept, '[^a-z0-9 ]', '', 'g')) AS key,
            min(concept) AS concept, count(*)::int AS times,
            max(amount_cents)::bigint AS last_amount, min(amount_cents)::bigint AS min_amount,
            max(amount_cents)::bigint AS max_amount, max(date) AS last_date,
            count(DISTINCT to_char(date, 'YYYY-MM'))::int AS months
     FROM transactions WHERE user_id = $1 AND type = 'expense'
       AND date >= CURRENT_DATE - INTERVAL '90 days'
     GROUP BY 1 HAVING count(*) >= 2 ORDER BY times DESC`,
    [req.user.id]
  );
  for (const t of rep.rows) {
    if (out.some((o) => o.concept.toLowerCase() === String(t.concept).toLowerCase())) continue;
    const priceUp = Number(t.max_amount) > Number(t.min_amount);
    const daysSince = Math.floor((Date.now() - new Date(t.last_date)) / 864e5);
    out.push({
      source: 'detectada', concept: t.concept, amount_cents: Number(t.last_amount),
      times: t.times, months: t.months, last_date: t.last_date,
      price_up: priceUp, price_change_cents: Number(t.max_amount) - Number(t.min_amount),
      unused: daysSince > 60,
      suggestion: priceUp ? `Subio ${((Number(t.max_amount) - Number(t.min_amount)) / 100).toFixed(2)} € respecto al cargo mas barato. Revisa el plan.` : daysSince > 60 ? 'No hay cargos en 60 dias. ¿Sigue activa?' : `Cargo repetido ${t.times} veces en ${t.months} meses. Si es una suscripcion, creala como recurrente.`,
    });
  }
  res.json(out);
});

// ---------- 3. regla del redondeo ----------
app.get('/api/roundup', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT rr.*, a.name AS account_name, g.name AS goal_name FROM roundup_rules rr
     JOIN accounts a ON a.id = rr.account_id JOIN goals g ON g.id = rr.goal_id
     WHERE rr.user_id = $1 ORDER BY rr.created_at`,
    [req.user.id]
  );
  res.json(rows);
});
app.post('/api/roundup', auth, async (req, res) => {
  const { account_id, goal_id } = req.body || {};
  if (!account_id || !goal_id) return res.status(400).json({ error: 'Elige cuenta y meta.' });
  const { rows } = await pool.query(
    `INSERT INTO roundup_rules (user_id, account_id, goal_id) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, account_id) DO UPDATE SET goal_id = EXCLUDED.goal_id, active = TRUE RETURNING *`,
    [req.user.id, account_id, goal_id]
  );
  res.json(rows[0]);
});
app.put('/api/roundup/:id', auth, async (req, res) => {
  const { rows } = await pool.query(
    'UPDATE roundup_rules SET active = $1 WHERE id = $2 AND user_id = $3 RETURNING *',
    [req.body.active !== false, req.params.id, req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Regla no encontrada.' });
  res.json(rows[0]);
});
app.delete('/api/roundup/:id', auth, async (req, res) => {
  await pool.query('DELETE FROM roundup_rules WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});

// ---------- 4. cofres compartidos ----------
app.post('/api/goals/:id/share', auth, async (req, res) => {
  const code = require('crypto').randomBytes(4).toString('hex');
  const { rows } = await pool.query(
    "UPDATE goals SET shared = TRUE, share_code = $1 WHERE id = $2 AND user_id = $3 RETURNING *",
    [code, req.params.id, req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Meta no encontrada.' });
  res.json(rows[0]);
});
app.get('/api/goals/:id/members', auth, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT * FROM goal_members WHERE goal_id = $1 ORDER BY created_at',
    [req.params.id]
  );
  res.json(rows);
});
app.post('/api/goals/:id/members', auth, async (req, res) => {
  const { display_name, email } = req.body || {};
  if (!display_name) return res.status(400).json({ error: 'Ponle un nombre a la persona.' });
  const goal = await pool.query('SELECT id FROM goals WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!goal.rows.length) return res.status(404).json({ error: 'Meta no encontrada.' });
  const { rows } = await pool.query(
    'INSERT INTO goal_members (goal_id, display_name, email) VALUES ($1,$2,$3) ON CONFLICT (goal_id, display_name) DO NOTHING RETURNING *',
    [req.params.id, display_name, email || null]
  );
  res.json(rows[0] || { display_name, email: email || null });
});
app.get('/api/goals/:id/contributions', auth, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT * FROM goal_contributions WHERE goal_id = $1 ORDER BY date DESC, created_at DESC',
    [req.params.id]
  );
  res.json(rows);
});
app.get('/api/goals/shared/:code', async (req, res) => {
  const g = await pool.query(
    `SELECT g.id, g.name, g.target_amount_cents, g.deadline,
            COALESCE((SELECT SUM(amount_cents) FROM goal_contributions WHERE goal_id = g.id),0)::bigint AS saved_cents
     FROM goals g WHERE g.share_code = $1 AND g.shared = TRUE`,
    [req.params.code]
  );
  if (!g.rows.length) return res.status(404).json({ error: 'Cofre compartido no encontrado.' });
  const members = await pool.query('SELECT display_name FROM goal_members WHERE goal_id = $1', [g.rows[0].id]);
  const byPerson = await pool.query(
    `SELECT COALESCE(contributor_name, 'Sin nombre') AS who, SUM(amount_cents)::bigint AS total
     FROM goal_contributions WHERE goal_id = $1 GROUP BY 1 ORDER BY 2 DESC`,
    [g.rows[0].id]
  );
  res.json({ ...g.rows[0], members: members.rows, by_person: byPerson.rows });
});

// ---------- 5. retos y rachas ----------
const UNNECESSARY = ['Ocio', 'Restaurantes', 'Compras'];
async function unnecessaryDays(userId, daysBack = 120) {
  const cats = await pool.query(
    'SELECT id FROM categories WHERE (user_id IS NULL OR user_id = $1) AND name = ANY($2)',
    [userId, UNNECESSARY]
  );
  const ids = cats.rows.map((r) => r.id);
  if (!ids.length) return new Set();
  const tx = await pool.query(
    `SELECT DISTINCT date FROM transactions WHERE user_id = $1 AND type = 'expense'
     AND category_id = ANY($2::uuid[]) AND date >= CURRENT_DATE - ($3 || ' days')::interval`,
    [userId, ids, daysBack]
  );
  return new Set(tx.rows.map((r) => new Date(r.date).toISOString().slice(0, 10)));
}
function streakFromSet(daysSet) {
  const iso = (d) => d.toISOString().slice(0, 10);
  let current = 0;
  let d = new Date();
  if (daysSet.has(iso(d))) d.setDate(d.getDate() - 1);
  while (!daysSet.has(iso(d))) { current++; d.setDate(d.getDate() - 1); if (current > 400) break; }
  return current;
}
app.get('/api/streaks', auth, async (req, res) => {
  const daysSet = await unnecessaryDays(req.user.id);
  const current = streakFromSet(daysSet);
  // racha mas larga en los ultimos 120 dias
  let longest = 0; let run = 0;
  const d = new Date();
  for (let i = 0; i < 120; i++) {
    const day = new Date(d); day.setDate(d.getDate() - i);
    if (daysSet.has(day.toISOString().slice(0, 10))) { longest = Math.max(longest, run); run = 0; }
    else run++;
  }
  longest = Math.max(longest, run);
  await pool.query(
    `INSERT INTO streaks (user_id, kind, current_streak, longest_streak, last_day)
     VALUES ($1,'no_unnecessary',$2,$3,CURRENT_DATE)
     ON CONFLICT (user_id, kind) DO UPDATE SET current_streak = EXCLUDED.current_streak,
       longest_streak = GREATEST(streaks.longest_streak, EXCLUDED.longest_streak), last_day = CURRENT_DATE`,
    [req.user.id, current, longest]
  );
  res.json({ kind: 'no_unnecessary', current_streak: current, longest_streak: longest });
});
app.get('/api/challenges', auth, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM challenges WHERE user_id = $1 ORDER BY created_at DESC', [req.user.id]);
  res.json(rows);
});
app.post('/api/challenges', auth, async (req, res) => {
  const { kind, title, target_amount_cents, start_date, end_date } = req.body || {};
  if (!title || !end_date || !['weekly_savings', 'monthly_budget', 'no_unnecessary_week'].includes(kind)) {
    return res.status(400).json({ error: 'El reto necesita tipo, titulo y fecha de fin.' });
  }
  const { rows } = await pool.query(
    `INSERT INTO challenges (user_id, kind, title, target_amount_cents, start_date, end_date)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [req.user.id, kind, title, Number(target_amount_cents) || 0,
     start_date || new Date().toISOString().slice(0, 10), end_date]
  );
  res.json(rows[0]);
});
app.put('/api/challenges/:id', auth, async (req, res) => {
  const { rows } = await pool.query(
    'UPDATE challenges SET status = $1 WHERE id = $2 AND user_id = $3 RETURNING *',
    [req.body.status === 'won' ? 'won' : req.body.status === 'lost' ? 'lost' : 'active', req.params.id, req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Reto no encontrado.' });
  res.json(rows[0]);
});
app.get('/api/challenges/:id/progress', auth, async (req, res) => {
  const c = await pool.query('SELECT * FROM challenges WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!c.rows.length) return res.status(404).json({ error: 'Reto no encontrado.' });
  const ch = c.rows[0];
  let progress = 0; let detail = '';
  if (ch.kind === 'weekly_savings') {
    const r = await pool.query(
      'SELECT COALESCE(SUM(amount_cents),0)::bigint AS total FROM goal_contributions gc JOIN goals g ON g.id = gc.goal_id WHERE g.user_id = $1 AND gc.date BETWEEN $2 AND $3',
      [req.user.id, ch.start_date, ch.end_date]
    );
    progress = Number(r.rows[0].total); detail = 'Aportado a metas en el periodo.';
  } else if (ch.kind === 'monthly_budget') {
    const r = await pool.query(
      "SELECT COALESCE(SUM(amount_cents),0)::bigint AS total FROM transactions WHERE user_id = $1 AND type = 'expense' AND to_char(date,'YYYY-MM') = to_char($2::date,'YYYY-MM')",
      [req.user.id, ch.start_date]
    );
    progress = Number(r.rows[0].total); detail = 'Gastado en el mes del reto.';
  } else {
    const daysSet = await unnecessaryDays(req.user.id, 30);
    let clean = 0;
    const d = new Date(ch.start_date); const end = new Date(ch.end_date);
    while (d <= end) { if (!daysSet.has(d.toISOString().slice(0, 10))) clean++; d.setDate(d.getDate() + 1); }
    progress = clean; detail = 'Dias sin gasto innecesario en el periodo.';
  }
  res.json({ challenge: ch, progress, target: Number(ch.target_amount_cents), detail });
});

// ---------- 6. "me lo puedo permitir?" ----------
app.get('/api/affordability', auth, async (req, res) => {
  const amount = Number(req.query.amount_cents) || 0;
  const concept = req.query.concept || 'eso';
  if (amount <= 0) return res.status(400).json({ error: 'Dime cuanto cuesta.' });
  const month = monthOf();
  const s = await pool.query(
    `SELECT type, COALESCE(SUM(amount_cents),0)::bigint AS total FROM transactions
     WHERE user_id = $1 AND to_char(date,'YYYY-MM') = $2 GROUP BY type`,
    [req.user.id, month]
  );
  const bal = await pool.query(
    `SELECT COALESCE(SUM(initial_balance_cents),0)::bigint AS initial FROM accounts WHERE user_id = $1`,
    [req.user.id]
  );
  const all = await pool.query(
    'SELECT type, COALESCE(SUM(amount_cents),0)::bigint AS total FROM transactions WHERE user_id = $1 GROUP BY type',
    [req.user.id]
  );
  const fixed = await pool.query(
    `SELECT COALESCE(SUM(CASE frequency WHEN 'daily' THEN amount_cents*30 WHEN 'weekly' THEN amount_cents*4 WHEN 'yearly' THEN amount_cents/12 ELSE amount_cents END),0)::bigint AS total
     FROM recurring_rules WHERE user_id = $1 AND type = 'expense' AND active = TRUE`,
    [req.user.id]
  );
  const goals = await pool.query(
    `SELECT g.*, COALESCE((SELECT SUM(amount_cents) FROM goal_contributions WHERE goal_id = g.id),0)::bigint AS saved
     FROM goals g WHERE g.user_id = $1 AND g.deadline IS NOT NULL`,
    [req.user.id]
  );
  let goalsMonthly = 0;
  for (const g of goals.rows) {
    const monthsLeft = Math.max(1, Math.ceil((new Date(g.deadline) - new Date()) / (1000 * 60 * 60 * 24 * 30)));
    goalsMonthly += Math.max(0, (Number(g.target_amount_cents) - Number(g.saved)) / monthsLeft);
  }
  const income = Number((s.rows.find((r) => r.type === 'income') || {}).total || 0);
  const expense = Number((s.rows.find((r) => r.type === 'expense') || {}).total || 0);
  const allIncome = Number((all.rows.find((r) => r.type === 'income') || {}).total || 0);
  const allExpense = Number((all.rows.find((r) => r.type === 'expense') || {}).total || 0);
  const balance = Number(bal.rows[0].initial) + allIncome - allExpense;
  const fixedCents = Number(fixed.rows[0].total);
  const available = balance - fixedCents - Math.round(goalsMonthly);
  const reasons = [
    `Saldo actual: ${balance / 100} €.`,
    `Gastos fijos de este mes: ${fixedCents / 100} €.`,
    `Tus metas necesitan unos ${Math.round(goalsMonthly) / 100} € este mes.`,
    `Este mes llevas ${expense / 100} € gastados de ${income / 100} € ingresados.`,
  ];
  let verdict = 'mejor_no'; let verdictText = 'Mejor no, o espera a fin de mes.';
  if (amount <= available * 0.5) { verdict = 'si'; verdictText = 'Si, te lo puedes permitir sin tocar tus metas.'; }
  else if (amount <= available) { verdict = 'con_cuidado'; verdictText = 'Te lo puedes permitir, pero justo: dejarias poco colchon para tus metas.'; }
  res.json({ amount_cents: amount, concept, balance_cents: balance, fixed_cents: fixedCents, goals_monthly_cents: Math.round(goalsMonthly), month_income_cents: income, month_expense_cents: expense, available_cents: available, verdict, verdict_text: verdictText, reasons });
});

// ---------- 7. prediccion de fin de mes + avisos ----------
app.get('/api/forecast', auth, async (req, res) => {
  const month = monthOf();
  const now = new Date();
  const day = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const s = await pool.query(
    `SELECT type, COALESCE(SUM(amount_cents),0)::bigint AS total FROM transactions
     WHERE user_id = $1 AND to_char(date,'YYYY-MM') = $2 GROUP BY type`,
    [req.user.id, month]
  );
  const income = Number((s.rows.find((r) => r.type === 'income') || {}).total || 0);
  const expense = Number((s.rows.find((r) => r.type === 'expense') || {}).total || 0);
  const daily = expense / Math.max(1, day);
  const projected = Math.round(daily * daysInMonth);
  const limits = await pool.query(
    'SELECT COALESCE(SUM(monthly_limit_cents),0)::bigint AS total FROM budgets WHERE user_id = $1',
    [req.user.id]
  );
  const limit = Number(limits.rows[0].total);
  const alerts = [];
  if (limit > 0 && projected > limit) alerts.push(`Vas a pasarte del presupuesto: proyeccion ${projected / 100} € frente a un limite de ${limit / 100} €.`);
  if (income > 0 && projected > income) alerts.push(`Vas a gastar mas de lo que ingresas este mes (${projected / 100} € frente a ${income / 100} €).`);
  if (projected > expense * 1.5 && day <= 10) alerts.push('Ritmo alto a principio de mes: si sigues asi, el cierre se dispara.');
  res.json({ month, day, days_in_month: daysInMonth, income_cents: income, expense_cents: expense, daily_cents: Math.round(daily), projected_cents: projected, budget_limit_cents: limit, alerts });
});
app.get('/api/alerts', auth, async (req, res) => {
  const month = monthOf();
  const alerts = [];
  const budgets = await pool.query(
    `SELECT b.*, c.name AS category_name,
       COALESCE((SELECT SUM(amount_cents) FROM transactions t WHERE t.user_id = b.user_id
         AND t.type = 'expense' AND to_char(t.date,'YYYY-MM') = $2
         AND (b.category_id IS NULL OR t.category_id = b.category_id)), 0)::bigint AS spent_cents
     FROM budgets b LEFT JOIN categories c ON c.id = b.category_id WHERE b.user_id = $1`,
    [req.user.id, month]
  );
  for (const b of budgets.rows) {
    const pct = Number(b.spent_cents) / Number(b.monthly_limit_cents);
    if (pct >= 1) alerts.push({ kind: 'budget', title: `Presupuesto superado: ${b.category_name || 'global'}`, body: `Llevas ${Number(b.spent_cents) / 100} € de ${Number(b.monthly_limit_cents) / 100} €.` });
    else if (pct >= 0.8) alerts.push({ kind: 'budget', title: `Presupuesto al ${Math.round(pct * 100)}%: ${b.category_name || 'global'}`, body: `Llevas ${Number(b.spent_cents) / 100} € de ${Number(b.monthly_limit_cents) / 100} €.` });
  }
  const goals = await pool.query(
    `SELECT g.*, COALESCE((SELECT SUM(amount_cents) FROM goal_contributions WHERE goal_id = g.id),0)::bigint AS saved
     FROM goals g WHERE g.user_id = $1 AND g.deadline IS NOT NULL AND g.deadline <= CURRENT_DATE + INTERVAL '30 days'`,
    [req.user.id]
  );
  for (const g of goals.rows) {
    const pct = Math.round((Number(g.saved) / Number(g.target_amount_cents)) * 100);
    if (pct < 100) alerts.push({ kind: 'goal', title: `Tu meta "${g.name}" vence pronto`, body: `Llevas el ${pct}% y vence el ${g.deadline}.` });
  }
  const upcoming = await pool.query(
    `SELECT concept, amount_cents, next_run FROM recurring_rules
     WHERE user_id = $1 AND active = TRUE AND next_run <= CURRENT_DATE + INTERVAL '3 days' ORDER BY next_run LIMIT 5`,
    [req.user.id]
  );
  for (const r of upcoming.rows) {
    alerts.push({ kind: 'recurring', title: `Cargo proximo: ${r.concept}`, body: `${Number(r.amount_cents) / 100} € el ${r.next_run}.` });
  }
  for (const a of alerts) {
    // Un aviso igual, una sola vez al dia (evita duplicados).
    const seen = await pool.query(
      `SELECT 1 FROM notifications WHERE user_id = $1 AND kind = $2 AND title = $3
       AND created_at >= CURRENT_DATE LIMIT 1`,
      [req.user.id, a.kind, a.title]
    );
    if (seen.rowCount === 0) {
      await pool.query(
        'INSERT INTO notifications (user_id, kind, title, body) VALUES ($1,$2,$3,$4)',
        [req.user.id, a.kind, a.title, a.body]
      );
    }
  }
  res.json(alerts);
});
app.get('/api/notifications', auth, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
    [req.user.id]
  );
  res.json(rows);
});
app.post('/api/notifications/:id/read', auth, async (req, res) => {
  await pool.query('UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});

// ---------- 9. base para widgets (la push nativa queda para App Store) ----------
app.get('/api/widgets/summary', auth, async (req, res) => {
  const s = await getSummaryData(req.user.id);
  const goals = await pool.query(
    `SELECT g.name, g.target_amount_cents,
            COALESCE((SELECT SUM(amount_cents) FROM goal_contributions WHERE goal_id = g.id),0)::bigint AS saved_cents
     FROM goals g WHERE g.user_id = $1 ORDER BY g.created_at LIMIT 1`,
    [req.user.id]
  );
  const next = await pool.query(
    'SELECT concept, amount_cents, next_run FROM recurring_rules WHERE user_id = $1 AND active = TRUE ORDER BY next_run LIMIT 1',
    [req.user.id]
  );
  const unread = await pool.query(
    "SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND is_read = FALSE",
    [req.user.id]
  );
  res.json({
    balance_cents: s.balance_cents, month_income_cents: s.income_cents, month_expense_cents: s.expense_cents,
    top_goal: goals.rows[0] ? { name: goals.rows[0].name, pct: Math.round((Number(goals.rows[0].saved_cents) / Number(goals.rows[0].target_amount_cents)) * 100) } : null,
    next_recurring: next.rows[0] || null, unread_notifications: unread.rows[0].n,
  });
});
async function getSummaryData(userId) {
  const month = monthOf();
  const totals = await pool.query(
    `SELECT type, COALESCE(SUM(amount_cents),0)::bigint AS total FROM transactions
     WHERE user_id = $1 AND to_char(date,'YYYY-MM') = $2 GROUP BY type`,
    [userId, month]
  );
  const balances = await pool.query('SELECT COALESCE(SUM(initial_balance_cents),0)::bigint AS initial FROM accounts WHERE user_id = $1', [userId]);
  const allTotals = await pool.query('SELECT type, COALESCE(SUM(amount_cents),0)::bigint AS total FROM transactions WHERE user_id = $1 GROUP BY type', [userId]);
  const income = Number((totals.rows.find((r) => r.type === 'income') || {}).total || 0);
  const expense = Number((totals.rows.find((r) => r.type === 'expense') || {}).total || 0);
  const allIncome = Number((allTotals.rows.find((r) => r.type === 'income') || {}).total || 0);
  const allExpense = Number((allTotals.rows.find((r) => r.type === 'expense') || {}).total || 0);
  return { income_cents: income, expense_cents: expense, balance_cents: Number(balances.rows[0].initial) + allIncome - allExpense };
}

// ---------- 8. importacion CSV del banco ----------
app.post('/api/import', auth, async (req, res) => {
  const { filename, rows } = req.body || {};
  if (!Array.isArray(rows) || !rows.length) return res.status(400).json({ error: 'No hay filas para importar.' });
  const cats = await pool.query('SELECT id, lower(name) AS name FROM categories WHERE user_id IS NULL OR user_id = $1', [req.user.id]);
  const byName = new Map(cats.rows.map((c) => [c.name, c.id]));
  let imported = 0; let skipped = 0;
  for (const r of rows) {
    const cents = Number(r.amount_cents);
    if (!Number.isInteger(cents) || cents === 0 || !r.concept || !r.date) { skipped++; continue; }
    const type = cents < 0 || r.type === 'expense' ? 'expense' : 'income';
    await pool.query(
      `INSERT INTO transactions (user_id, category_id, type, amount_cents, concept, date, source)
       VALUES ($1,$2,$3,$4,$5,$6,'importacion')`,
      [req.user.id, r.category_name ? byName.get(String(r.category_name).toLowerCase()) || null : null,
       type, Math.abs(cents), String(r.concept).slice(0, 200), r.date]
    );
    imported++;
  }
  const batch = await pool.query(
    'INSERT INTO import_batches (user_id, filename, total_rows, imported_rows) VALUES ($1,$2,$3,$4) RETURNING *',
    [req.user.id, filename || 'importacion.csv', rows.length, imported]
  );
  res.json({ batch: batch.rows[0], imported, skipped });
});


// ---------- ruta no encontrada ----------
// El frontend es un servicio aparte (ver frontend/). Esta API solo responde /api/*.
app.use((req, res) => res.status(404).json({ error: 'Ruta de API no encontrada.' }));

// Un error en una ruta devuelve 500 JSON en vez de tumbar el proceso.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno. Intentalo de nuevo.' });
});
pool.on('error', (err) => console.error('Error del pool de Postgres:', err.message));

initDb().then(() => {
  app.listen(PORT, () => console.log(`Cofre escuchando en el puerto ${PORT}`));
});
