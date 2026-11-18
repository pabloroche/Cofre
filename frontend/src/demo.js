// Modo demo: datos de ejemplo realistas que viven SOLO en el frontend.
// Nunca se envian al backend ni tocan la base de datos real.
// La capa de API (api.js) responde a las lecturas con estos datos y
// bloquea cualquier escritura, avisando con el evento cofre:need-account.
import { affordabilityLocal } from './local.js';

const DEMO_KEY = 'cofre_demo';
export const DEMO_USER = { id: 'demo', email: 'demo@cofre.local', currency: 'EUR', demo: true };
export function isDemo() { return typeof localStorage !== 'undefined' && localStorage.getItem(DEMO_KEY) === '1'; }
export function enterDemo() { localStorage.setItem(DEMO_KEY, '1'); }
export function exitDemo() { localStorage.removeItem(DEMO_KEY); }

const CURRENT_MONTH = () => new Date().toISOString().slice(0, 7);
const pad = (n) => String(n).padStart(2, '0');
const addDays = (date, n) => { const d = new Date(date); d.setDate(d.getDate() + n); return d; };
const addMonths = (date, n) => { const d = new Date(date); d.setMonth(d.getMonth() + n); return d; };
const isoDate = (d) => d.toISOString().slice(0, 10);

const CATS = [
  { id: 'demo-cat-super', name: 'Supermercado', kind: 'expense', icon: 'cart', color: '#34c759' },
  { id: 'demo-cat-vivienda', name: 'Vivienda', kind: 'expense', icon: 'home', color: '#0a84ff' },
  { id: 'demo-cat-suscripciones', name: 'Suscripciones', kind: 'expense', icon: 'refresh', color: '#af52de' },
  { id: 'demo-cat-transporte', name: 'Transporte', kind: 'expense', icon: 'car', color: '#ff9500' },
  { id: 'demo-cat-restaurantes', name: 'Restaurantes', kind: 'expense', icon: 'food', color: '#ff375f' },
  { id: 'demo-cat-salud', name: 'Salud', kind: 'expense', icon: 'health', color: '#30b0c7' },
  { id: 'demo-cat-deporte', name: 'Deporte', kind: 'expense', icon: 'sport', color: '#32ade6' },
  { id: 'demo-cat-compras', name: 'Compras', kind: 'expense', icon: 'bag', color: '#bf5af2' },
  { id: 'demo-cat-ocio', name: 'Ocio', kind: 'expense', icon: 'film', color: '#ff9f0a' },
  { id: 'demo-cat-servicios', name: 'Servicios', kind: 'expense', icon: 'bulb', color: '#ffd60a' },
  { id: 'demo-cat-nomina', name: 'Nómina', kind: 'income', icon: 'briefcase', color: '#34c759' },
  { id: 'demo-cat-otros', name: 'Otros', kind: 'income', icon: 'wallet', color: '#8e8e93' },
];

// Movimientos del mes: comercios españoles reales, con la nómina,
// el alquiler y las suscripciones que cualquiera reconoce.
const TX_DEFS = [
  { day: 1, type: 'income', concept: 'Nómina', amount: 245000, cat: 'Nómina' },
  { day: 2, type: 'expense', concept: 'Alquiler', amount: 65000, cat: 'Vivienda' },
  { day: 3, type: 'expense', concept: 'Mercadona', amount: 8740, cat: 'Supermercado' },
  { day: 5, type: 'expense', concept: 'Netflix', amount: 1299, cat: 'Suscripciones' },
  { day: 6, type: 'expense', concept: 'Spotify', amount: 1099, cat: 'Suscripciones' },
  { day: 7, type: 'expense', concept: 'Gimnasio', amount: 3500, cat: 'Deporte' },
  { day: 8, type: 'expense', concept: 'iCloud', amount: 299, cat: 'Suscripciones' },
  { day: 9, type: 'expense', concept: 'Gasolina Repsol', amount: 4500, cat: 'Transporte' },
  { day: 10, type: 'income', concept: 'Devolución Hacienda', amount: 18000, cat: 'Otros' },
  { day: 12, type: 'expense', concept: 'Mercadona', amount: 6420, cat: 'Supermercado' },
  { day: 14, type: 'expense', concept: 'Restaurante La Tapería', amount: 3850, cat: 'Restaurantes' },
  { day: 16, type: 'expense', concept: 'Farmacia', amount: 1230, cat: 'Salud' },
  { day: 18, type: 'expense', concept: 'Carrefour', amount: 5280, cat: 'Supermercado' },
  { day: 20, type: 'expense', concept: 'Amazon', amount: 2999, cat: 'Compras' },
  { day: 21, type: 'expense', concept: 'Café', amount: 320, cat: 'Restaurantes' },
];

const HISTORY_EXPENSE = [98400, 112000, 105000, 121000, 98000];

export function buildDemoData(month) {
  const [y, m] = (month || CURRENT_MONTH()).split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const today = new Date();
  const isCurrent = month === CURRENT_MONTH();
  const day = isCurrent ? today.getDate() : daysInMonth;
  const date = (d) => `${y}-${pad(m)}-${pad(Math.min(d, daysInMonth))}`;
  const catByName = (name) => CATS.find((c) => c.name === name);

  const txs = TX_DEFS.map((t, i) => ({
    id: `demo-tx-${i}`,
    user_id: 'demo', account_id: 'demo-acc-1', account_name: 'Cuenta principal',
    category_id: catByName(t.cat)?.id || null, category_name: t.cat, category_icon: catByName(t.cat)?.icon || 'wallet',
    type: t.type, amount_cents: t.amount, concept: t.concept, note: '', date: date(t.day), source: 'manual',
  })).sort((a, b) => b.date.localeCompare(a.date));

  const income = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount_cents, 0);
  const expense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount_cents, 0);
  const byCatMap = {};
  txs.filter((t) => t.type === 'expense').forEach((t) => {
    const k = t.category_name;
    byCatMap[k] = byCatMap[k] || { name: k, icon: t.category_icon, color: catByName(k)?.color || '#6b7280', total: 0 };
    byCatMap[k].total += t.amount_cents;
  });
  const by_category = Object.values(byCatMap).sort((a, b) => b.total - a.total);

  const history = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    const mm = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    history.push({ month: mm, type: 'expense', total: i === 0 ? expense : HISTORY_EXPENSE[5 - i] });
    history.push({ month: mm, type: 'income', total: 263000 });
  }

  const goals = [
    { id: 'demo-goal-roma', name: 'Viaje a Roma', target_amount_cents: 60000, saved_cents: 52500, deadline: isoDate(addMonths(today, 2)), shared: false, share_code: null, account_id: null },
    { id: 'demo-goal-fondo', name: 'Fondo de emergencia', target_amount_cents: 100000, saved_cents: 20000, deadline: null, shared: false, share_code: null, account_id: null },
  ];

  const nextRun = (dom) => {
    const d = new Date(today.getFullYear(), today.getMonth(), dom);
    if (d < today) d.setMonth(d.getMonth() + 1);
    return isoDate(d);
  };
  const recurring = [
    { id: 'demo-r1', concept: 'Netflix', amount_cents: 1299, type: 'expense', frequency: 'monthly', day_of_month: 5, next_run: nextRun(5), active: true },
    { id: 'demo-r2', concept: 'Spotify', amount_cents: 1099, type: 'expense', frequency: 'monthly', day_of_month: 6, next_run: nextRun(6), active: true },
    { id: 'demo-r3', concept: 'Alquiler', amount_cents: 65000, type: 'expense', frequency: 'monthly', day_of_month: 2, next_run: nextRun(2), active: true },
    { id: 'demo-r4', concept: 'Gimnasio', amount_cents: 3500, type: 'expense', frequency: 'monthly', day_of_month: 7, next_run: nextRun(7), active: true },
    { id: 'demo-r5', concept: 'Nómina', amount_cents: 245000, type: 'income', frequency: 'monthly', day_of_month: 1, next_run: nextRun(1), active: true },
    { id: 'demo-r6', concept: 'iCloud', amount_cents: 299, type: 'expense', frequency: 'monthly', day_of_month: 8, next_run: nextRun(8), active: true },
  ];

  const budgets = [
    { id: 'demo-b1', category_id: 'demo-cat-super', category_name: 'Supermercado', monthly_limit_cents: 40000, spent_cents: 20440 },
    { id: 'demo-b2', category_id: null, category_name: null, monthly_limit_cents: 150000, spent_cents: expense },
  ];

  const daily = Math.round(expense / Math.max(1, day));
  const projected = Math.round(daily * daysInMonth);
  const forecastAlerts = [];
  if (projected > 150000) forecastAlerts.push(`Vas a pasarte del presupuesto: proyección ${projected / 100} € frente a un límite de 1500 €.`);
  if (projected > income) forecastAlerts.push(`Vas a gastar más de lo que ingresas este mes (${projected / 100} € frente a ${income / 100} €).`);
  const forecast = { month, day, days_in_month: daysInMonth, income_cents: income, expense_cents: expense, daily_cents: daily, projected_cents: projected, budget_limit_cents: 150000, alerts: forecastAlerts };

  const subscriptions = recurring.filter((r) => r.type === 'expense').map((r) => ({
    source: 'recurrente', id: r.id, concept: r.concept, amount_cents: r.amount_cents,
    frequency: r.frequency, next_run: r.next_run, active: r.active, last_date: date(r.day_of_month),
    price_up: false, unused: false, suggestion: 'Al día.',
  }));

  const challenges = [
    { id: 'demo-ch1', kind: 'weekly_savings', title: 'Ahorrar 50 € esta semana', target_amount_cents: 5000, status: 'active', start_date: isoDate(addDays(today, -2)), end_date: isoDate(addDays(today, 5)) },
  ];
  const challengeProgress = { challenge: challenges[0], progress: 3200, target: 5000, detail: 'Aportado a metas en el periodo.' };
  const streak = { kind: 'no_unnecessary', current_streak: 6, longest_streak: 12 };

  return {
    summary: { month, income_cents: income, expense_cents: expense, balance_cents: 312050, by_category, history },
    txs, cats: CATS,
    accounts: [{ id: 'demo-acc-1', name: 'Cuenta principal', initial_balance_cents: 0 }],
    goals, recurring, budgets, forecast, alerts: [],
    subscriptions, challenges, challengeProgress, streak,
  };
}

// Responde a una lectura GET de la app con datos demo.
// Devuelve undefined si la ruta no es de demo (entonces api.js
// sigue con la llamada real al backend).
export function demoApi(path) {
  const url = new URL(path, 'http://demo.local');
  const p = url.pathname;
  const month = url.searchParams.get('month') || CURRENT_MONTH();
  const data = buildDemoData(month);
  switch (p) {
    case '/api/summary': return data.summary;
    case '/api/transactions': return data.txs;
    case '/api/categories': return data.cats;
    case '/api/accounts': return data.accounts;
    case '/api/goals': return data.goals;
    case '/api/recurring': return data.recurring;
    case '/api/budgets': return data.budgets;
    case '/api/forecast': return data.forecast;
    case '/api/alerts': return data.alerts;
    case '/api/subscriptions': return data.subscriptions;
    case '/api/roundup': return [];
    case '/api/challenges': return data.challenges;
    case '/api/streaks': return data.streak;
    case '/api/notifications': return [];
    case '/api/tickets': return [];
    case '/api/auth/me': return DEMO_USER;
    case '/api/widgets/summary': return { balance_cents: data.summary.balance_cents, income_cents: data.summary.income_cents, expense_cents: data.summary.expense_cents };
    case '/api/affordability': {
      const amount = Number(url.searchParams.get('amount_cents')) || 0;
      const concept = url.searchParams.get('concept') || 'eso';
      if (amount <= 0) throw new Error('Dime cuánto cuesta.');
      return affordabilityLocal(amount, concept, { summary: data.summary, recurring: data.recurring, goals: data.goals });
    }
    default:
      if (p.startsWith('/api/challenges/') && p.endsWith('/progress')) return data.challengeProgress;
      if (p.startsWith('/api/goals/') && p.endsWith('/members')) return [];
      if (p.startsWith('/api/goals/shared/')) return { by_person: [] };
      return undefined;
  }
}
