-- ============================================================
-- Cofre — esquema inicial de PostgreSQL
-- Idempotente: se puede ejecutar varias veces sin romper nada.
-- Ejecutar 1 sola vez en la base de datos vacia de EasyPanel
-- (o dejar que docker-compose lo ejecute al arrancar).
-- Importes en CENTIMOS (enteros): 1250 = 12,50 EUR.
-- NO hay ninguna columna para claves de Gemini: la clave de
-- cada usuario vive solo en su dispositivo (Ajustes > IA).
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Usuarios
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Cuentas (efectivo, banco, tarjeta...)
CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'bank',
  initial_balance_cents INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Categorias (user_id NULL = categoria del sistema)
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '💰',
  color TEXT NOT NULL DEFAULT '#6b7280',
  kind TEXT NOT NULL DEFAULT 'expense' CHECK (kind IN ('expense','income')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name, kind)
);

-- 4. Reglas de gastos / ingresos recurrentes
CREATE TABLE IF NOT EXISTS recurring_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  concept TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  type TEXT NOT NULL DEFAULT 'expense' CHECK (type IN ('income','expense')),
  frequency TEXT NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('daily','weekly','monthly','yearly')),
  day_of_month INTEGER CHECK (day_of_month BETWEEN 1 AND 31),
  next_run DATE NOT NULL DEFAULT CURRENT_DATE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_recurring_next_run ON recurring_rules(active, next_run);

-- 5. Movimientos (ingresos y gastos)
CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  recurring_rule_id UUID REFERENCES recurring_rules(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('income','expense')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  concept TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','ia','recurrente','importacion')),
  ticket_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_user_category ON transactions(user_id, category_id);

-- 6. Presupuestos mensuales (category_id NULL = limite global)
CREATE TABLE IF NOT EXISTS budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
  monthly_limit_cents INTEGER NOT NULL CHECK (monthly_limit_cents > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, category_id)
);

-- 7. Metas de ahorro
CREATE TABLE IF NOT EXISTS goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  target_amount_cents INTEGER NOT NULL CHECK (target_amount_cents > 0),
  deadline DATE,
  shared BOOLEAN NOT NULL DEFAULT FALSE,
  share_code TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Aportaciones a metas (cada aportacion es tambien un movimiento trazable)
CREATE TABLE IF NOT EXISTS goal_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  kind TEXT NOT NULL DEFAULT 'manual' CHECK (kind IN ('manual','roundup','shared')),
  contributor_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contributions_goal ON goal_contributions(goal_id);


-- 9. Sesiones del asistente IA (solo metadatos; NUNCA la clave ni conversaciones)
CREATE TABLE IF NOT EXISTS ai_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- 10. Tickets (foto del ticket; la imagen va en base64, sin IA solo se guarda)
CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
  image_base64 TEXT NOT NULL,
  merchant TEXT,
  amount_cents INTEGER CHECK (amount_cents IS NULL OR amount_cents > 0),
  ticket_date DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id, created_at DESC);

-- 11. Regla del redondeo (por cuenta: cada gasto redondea al euro y la diferencia va a la meta)
CREATE TABLE IF NOT EXISTS roundup_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  goal_id UUID NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, account_id)
);

-- 12. Miembros de un cofre compartido (pareja, piso, viaje en grupo)
CREATE TABLE IF NOT EXISTS goal_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (goal_id, display_name)
);

-- 13. Retos de ahorro (semanales / mensuales)
CREATE TABLE IF NOT EXISTS challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('weekly_savings','monthly_budget','no_unnecessary_week')),
  title TEXT NOT NULL,
  target_amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (target_amount_cents >= 0),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','won','lost')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_challenges_user ON challenges(user_id, status);

-- 14. Rachas (dias seguidos cumpliendo: sin gasto innecesario o dentro de presupuesto)
CREATE TABLE IF NOT EXISTS streaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('no_unnecessary','under_budget')),
  current_streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  last_day DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind)
);

-- 15. Avisos / notificaciones (presupuesto, meta, suscripcion; la push nativa queda para App Store)
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('budget','goal','subscription','recurring','forecast')),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

-- 16. Lotes de importacion CSV del banco
CREATE TABLE IF NOT EXISTS import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL DEFAULT '',
  total_rows INTEGER NOT NULL DEFAULT 0,
  imported_rows INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Categorias del sistema (se insertan solo si no existen; el WHERE NOT EXISTS
-- evita duplicados porque user_id NULL nunca choca en el UNIQUE)
INSERT INTO categories (user_id, name, icon, color, kind)
SELECT * FROM (VALUES
  (NULL::uuid, 'Alimentación', '🛒', '#22c55e', 'expense'),
  (NULL, 'Transporte', '🚗', '#3b82f6', 'expense'),
  (NULL, 'Vivienda', '🏠', '#f59e0b', 'expense'),
  (NULL, 'Ocio', '🎬', '#a855f7', 'expense'),
  (NULL, 'Salud', '💊', '#ef4444', 'expense'),
  (NULL, 'Suscripciones', '🔁', '#06b6d4', 'expense'),
  (NULL, 'Compras', '🛍️', '#ec4899', 'expense'),
  (NULL, 'Restaurantes', '🍽️', '#f97316', 'expense'),
  (NULL, 'Otros gastos', '💰', '#6b7280', 'expense'),
  (NULL, 'Nómina', '💼', '#16a34a', 'income'),
  (NULL, 'Otros ingresos', '💵', '#059669', 'income')
) AS v(user_id, name, icon, color, kind)
WHERE NOT EXISTS (
  SELECT 1 FROM categories c
  WHERE c.user_id IS NULL AND c.name = v.name AND c.kind = v.kind
);
