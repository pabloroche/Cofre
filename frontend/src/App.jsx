import React, { useEffect, useRef, useState } from 'react';
import { api, get, post, put, del, eurToCents, centsToEur } from './api.js';
import { getGeminiKey, saveGeminiKey, clearGeminiKey, hasGeminiKey, testGeminiConnection, parsePhrase } from './gemini.js';
import { isDemo, enterDemo, exitDemo, DEMO_USER } from './demo.js';
import { parseLocalPhrase, availableToSpend } from './local.js';
import { TicketUpload, Subscriptions, SubscriptionAlerts, RoundupSettings, Challenges, AffordabilityBox, ForecastAndAlerts, CsvImport, SharedGoal } from './star.jsx';
import {
  IconHome, IconList, IconChat, IconTarget, IconPlus, IconCamera, IconMic, IconCheck,
  IconTrendingUp, IconTrendingDown, IconRefresh, IconTrophy, IconSettings, IconEye,
  IconChevronRight, IconChevronDown, IconSave, CategoryIcon,
} from './icons.jsx';

const MONTH = new Date().toISOString().slice(0, 7);
const eur = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const FREQ_LABEL = { monthly: 'Mensual', weekly: 'Semanal', daily: 'Diaria', yearly: 'Anual' };
const fmtAmount = (cents) => (Number.isFinite(Number(cents)) ? centsToEur(cents) : '—');

function useData(user) {
  const [summary, setSummary] = useState(null);
  const [txs, setTxs] = useState([]);
  const [cats, setCats] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [goals, setGoals] = useState([]);
  const [recurring, setRecurring] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [month, setMonth] = useState(MONTH);
  const [error, setError] = useState('');
  async function load(m = month) {
    try {
      setError('');
      const [s, t, c, a, g, r, b] = await Promise.all([
        get(`/api/summary?month=${m}`), get(`/api/transactions?month=${m}`),
        get('/api/categories'), get('/api/accounts'), get('/api/goals'),
        get('/api/recurring'), get(`/api/budgets?month=${m}`),
      ]);
      setSummary(s); setTxs(t); setCats(c); setAccounts(a); setGoals(g); setRecurring(r); setBudgets(b);
    } catch (e) { setError(e.message); }
  }
  useEffect(() => { if (user) load(); }, [user, month]);
  return { summary, txs, cats, accounts, goals, recurring, budgets, month, setMonth, load, error, setError };
}

function Auth({ onLogin, onDemo, initialMode = 'login' }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState(initialMode);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      const d = await post(`/api/auth/${mode}`, { email, password });
      localStorage.setItem('cofre_token', d.token);
      onLogin(d.user);
    } catch (err) { setError(err.message); }
  }
  return (
    <div className="auth">
      <div className="auth-hero">
        <img className="logo" src="/cofre-logo.png" alt="Cofre" />
        <h1>Cofre</h1>
        <p>Tu dinero, tus metas y tus gastos. Sin complicaciones.</p>
      </div>
      <div className="card">
        <form onSubmit={submit}>
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" placeholder="Contraseña (min. 6 caracteres)" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error && <p className="error">{error}</p>}
          <button type="submit">{mode === 'login' ? 'Entrar' : 'Crear mi cuenta'}</button>
        </form>
        <button className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? '¿No tienes cuenta? Crear una' : '¿Ya tienes cuenta? Entrar'}
        </button>
        <button className="demo-cta" onClick={onDemo}><IconEye size={18} className="icon-inline-sm" /> Probar sin cuenta — ver la demo</button>
        <p><small>Explora la app con datos de ejemplo. Nada se guarda hasta que crees tu cuenta.</small></p>
        <p><small>Tu clave de Gemini, si la usas, vive solo en tu dispositivo.</small></p>
      </div>
    </div>
  );
}

function TxForm({ cats, accounts, onSave, initial }) {
  const [type, setType] = useState(initial?.type || 'expense');
  const [amount, setAmount] = useState(initial ? (initial.amount_cents / 100).toString().replace('.', ',') : '');
  const [concept, setConcept] = useState(initial?.concept || '');
  const [categoryId, setCategoryId] = useState(initial?.category_id || '');
  const [accountId, setAccountId] = useState(initial?.account_id || accounts[0]?.id || '');
  const [date, setDate] = useState(initial?.date || new Date().toISOString().slice(0, 10));
  // Al crear, solo se ven importe y concepto: categoría, cuenta y fecha
  // llevan valores por defecto y se abren con "Más detalles". Al editar
  // se ven todos los campos desde el principio.
  const [showMore, setShowMore] = useState(Boolean(initial));
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); onSave({ type, amount_cents: eurToCents(amount), concept, category_id: categoryId || null, account_id: accountId || null, date }); }}>
      <div className="segmented">
        <button type="button" className={type === 'expense' ? 'active' : ''} onClick={() => setType('expense')}>Gasto</button>
        <button type="button" className={type === 'income' ? 'active' : ''} onClick={() => setType('income')}>Ingreso</button>
      </div>
      <input inputMode="decimal" placeholder="Importe en € (ej. 12,50)" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus={!initial} />
      <input placeholder="Concepto (ej. Supermercado)" value={concept} onChange={(e) => setConcept(e.target.value)} required />
      {!showMore ? (
        <button type="button" className="link details-toggle" onClick={() => setShowMore(true)}>
          Más detalles: categoría, cuenta y fecha <IconChevronDown size={15} className="icon-inline-sm" />
        </button>
      ) : (
        <>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Categoría">
            <option value="">Sin categoría</option>
            {cats.filter((c) => c.kind === type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Cuenta">
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </>
      )}
      <button type="submit">{initial ? 'Guardar cambios' : 'Apuntar gasto'}</button>
    </form>
  );
}

function Home({ d, go }) {
  const { summary } = d;
  if (!summary) return <p>Cargando…</p>;
  const months = {};
  (summary.history || []).forEach((h) => { months[h.month] = months[h.month] || { income: 0, expense: 0 }; months[h.month][h.type] = Number(h.total); });
  const keys = Object.keys(months).sort().slice(-6);
  const max = Math.max(1, ...keys.map((k) => months[k].expense));
  const day = new Date().getDate();
  const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const daily = summary.expense_cents / Math.max(1, day);
  // Lo primero es lo que puedes gastar, no el saldo total: el total
  // engaña porque incluye el dinero apartado en metas y los fijos.
  const avail = availableToSpend(d);
  return (
    <div>
      <div className="hero rise" style={{ '--d': '0ms' }}>
        <span className="hero-label">Disponible para gastar</span>
        <strong>{centsToEur(avail.available)}</strong>
        <div className="hero-chips">
          <span className="chip"><IconTrendingUp size={14} className="icon-inline-sm" /> Ingresos: {centsToEur(summary.income_cents)}</span>
          <span className="chip"><IconTrendingDown size={14} className="icon-inline-sm" /> Gastos: {centsToEur(summary.expense_cents)}</span>
        </div>
        <small>Saldo total: {centsToEur(summary.balance_cents)} · Fijos del mes: {centsToEur(avail.fixed)} · Metas: {centsToEur(Math.round(avail.goalsMonthly))} / mes</small>
        <small>Ritmo: {centsToEur(Math.round(daily))} / día · Proyección a fin de mes: {centsToEur(Math.round(daily * daysInMonth))} de gasto</small>
      </div>

      <div className="quick-actions rise" style={{ '--d': '70ms' }}>
        <button className="qa-hero" onClick={() => go('movimientos', { openForm: true })}>
          <IconPlus size={22} /> Apuntar gasto
        </button>
        <div className="qa-row">
          <button className="qa" onClick={() => go('movimientos', { scrollTo: 'ticket' })}>
            <IconCamera size={26} /> Foto del ticket
          </button>
          <button className="qa" onClick={() => go('asistente')}>
            <IconChat size={26} /> Asistente
          </button>
        </div>
      </div>

      <div className="rise" style={{ '--d': '140ms' }}><ForecastAndAlerts d={d} /></div>
      <div className="rise" style={{ '--d': '200ms' }}><AffordabilityBox d={d} /></div>
      <div className="rise" style={{ '--d': '260ms' }}><SubscriptionAlerts d={d} onOpen={() => go('recurrentes')} /></div>

      {d.goals.length > 0 ? (
        <div className="rise" style={{ '--d': '320ms' }}>
          <h3 className="section-title">Tus metas</h3>
          {d.goals.slice(0, 2).map((g) => {
            const pct = Math.min(100, Math.round((Number(g.saved_cents) / Number(g.target_amount_cents)) * 100));
            return (
              <div key={g.id} className="card" onClick={() => go('metas')} style={{ cursor: 'pointer' }}>
                <div className="row between"><strong><IconTarget size={17} className="icon-inline-sm" /> {g.name}</strong><span>{centsToEur(g.saved_cents)} / {centsToEur(g.target_amount_cents)}</span></div>
                <div className="progress gold"><div style={{ width: `${pct}%` }} /></div>
                <small>{pct}% conseguido</small>
              </div>
            );
          })}
          {d.goals.length > 2 && <button className="link" onClick={() => go('metas')}>Ver las {d.goals.length} metas <IconChevronRight size={15} className="icon-inline-sm" /></button>}
        </div>
      ) : (
        <div className="rise" style={{ '--d': '320ms' }}>
          <div className="card">
            <strong>Crea tu primera meta</strong>
            <p><small>Un viaje, un fondo de emergencia o lo que quieras: aparta poco a poco y la app te dice cuánto te falta.</small></p>
            <button onClick={() => go('metas')}>Crear mi primera meta</button>
          </div>
        </div>
      )}

      <div className="rise" style={{ '--d': '380ms' }}>
        <h3 className="section-title">Últimos 6 meses · gastos</h3>
        <div className="chart">
          {keys.map((k, i) => (
            <div key={k} className="bar-col">
              <div className={`bar${k === MONTH ? ' gold' : ''}`} style={{ height: `${Math.max(4, (months[k].expense / max) * 100)}px`, animationDelay: `${i * 70}ms` }} title={centsToEur(months[k].expense)} />
              <small>{k.slice(5)}</small>
            </div>
          ))}
        </div>
      </div>
      <div className="rise" style={{ '--d': '440ms' }}>
        <h3 className="section-title">Por categoría este mes</h3>
        <div className="card">
          {(summary.by_category || []).map((c) => (
            <div key={c.name} className="row between" style={{ padding: '6px 0' }}><span className="cat-row"><CategoryIcon name={c.name} icon={c.icon} size={18} /> {c.name}</span><strong>{centsToEur(c.total)}</strong></div>
          ))}
          {(!summary.by_category || summary.by_category.length === 0) && <p>Aún no hay gastos este mes. Apunta el primero con el botón de arriba o con el asistente.</p>}
        </div>
      </div>
      <div className="rise" style={{ '--d': '500ms' }}>
        <h3 className="section-title">Presupuestos</h3>
        {d.budgets.map((b) => {
          const pct = Math.round((Number(b.spent_cents) / Number(b.monthly_limit_cents)) * 100);
          return (
            <div key={b.id} className="card">
              <div className="row between"><span>{b.category_name || 'Global'}</span><span>{centsToEur(b.spent_cents)} / {centsToEur(b.monthly_limit_cents)} ({pct}%)</span></div>
              <div className="progress"><div style={{ width: `${Math.min(100, pct)}%`, background: pct >= 100 ? '#ff3b30' : pct >= 80 ? '#ff9500' : '#34c759' }} /></div>
            </div>
          );
        })}
        {d.budgets.length === 0 && <p><small>Sin presupuestos. Crea uno en Movimientos.</small></p>}
      </div>
    </div>
  );
}

function Movements({ d, openForm, onFormOpened, scrollTo, onScrolled }) {
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState('');
  const [budgetCat, setBudgetCat] = useState('');
  const [budgetLimit, setBudgetLimit] = useState('');
  const list = d.txs.filter((t) => !filter || t.type === filter);
  useEffect(() => { if (openForm) { setShowForm(true); onFormOpened(); } }, [openForm]);
  useEffect(() => {
    if (scrollTo) {
      const el = document.getElementById(scrollTo);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      onScrolled();
    }
  }, [scrollTo]);
  async function save(data) {
    try {
      if (editing) await put(`/api/transactions/${editing.id}`, data);
      else await post('/api/transactions', data);
      setEditing(null); setShowForm(false); d.load();
    } catch (e) { d.setError(e.message); }
  }
  return (
    <div>
      <div className="row">
        <input type="month" value={d.month} onChange={(e) => d.setMonth(e.target.value)} />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrar">
          <option value="">Todos</option><option value="expense">Gastos</option><option value="income">Ingresos</option>
        </select>
        <button onClick={() => { setEditing(null); setShowForm(!showForm); }}>Apuntar gasto</button>
      </div>
      {showForm && <TxForm cats={d.cats} accounts={d.accounts} onSave={save} />}
      {editing && <TxForm cats={d.cats} accounts={d.accounts} initial={editing} onSave={save} />}
      <div className="card">
        {list.map((t) => (
          <div key={t.id} className="tx-row">
            <span className="tx-icon" onClick={() => setEditing(t)}><CategoryIcon name={t.category_name} icon={t.category_icon} size={20} /></span>
            <span className="tx-main" onClick={() => setEditing(t)}>
              <strong>{t.concept}</strong>
              <small>{t.date} · {t.source === 'ia' ? 'IA' : t.source === 'recurrente' ? 'Recurrente' : 'Manual'}</small>
            </span>
            <span className="tx-amount">
              <strong className={t.type === 'expense' ? 'red' : 'green'}>{t.type === 'expense' ? '−' : '+'}{centsToEur(t.amount_cents)}</strong>
              <button className="small" onClick={async () => { if (confirm('¿Borrar este movimiento?')) { await del(`/api/transactions/${t.id}`); d.load(); } }}>Borrar</button>
            </span>
          </div>
        ))}
        {list.length === 0 && <p>No hay movimientos en este mes. Apunta el primero con el botón de arriba.</p>}
      </div>
      <h3 className="section-title">Presupuesto mensual</h3>
      <form className="card form" onSubmit={async (e) => { e.preventDefault(); try { await post('/api/budgets', { category_id: budgetCat || null, monthly_limit_cents: eurToCents(budgetLimit) }); setBudgetLimit(''); d.load(); } catch (err) { d.setError(err.message); } }}>
        <select value={budgetCat} onChange={(e) => setBudgetCat(e.target.value)} aria-label="Categoría del presupuesto">
          <option value="">Global (todo el mes)</option>
          {d.cats.filter((c) => c.kind === 'expense').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input inputMode="decimal" placeholder="Límite en €" value={budgetLimit} onChange={(e) => setBudgetLimit(e.target.value)} required />
        <button type="submit">Guardar presupuesto</button>
      </form>
      <div id="ticket"><TicketUpload d={d} /></div>
      <CsvImport d={d} />
    </div>
  );
}

// Resumen legible de lo que propone la IA (antes era un JSON en crudo).
function ProposalCard({ proposal, d, onConfirm, onDiscard }) {
  const { kind, data } = proposal;
  const catName = (id) => d.cats.find((c) => c.id === id)?.name || 'Sin categoría';
  const accName = (id) => d.accounts.find((a) => a.id === id)?.name || '';
  const goalName = (id) => d.goals.find((g) => g.id === id)?.name || '';
  let title = ''; let amount = null; let rows = [];
  if (kind === 'movimiento') {
    title = data.type === 'income' ? 'Nuevo ingreso' : 'Nuevo gasto';
    amount = data.amount_cents;
    rows = [['Concepto', data.concept], ['Categoría', catName(data.category_id)], ['Cuenta', accName(data.account_id)], ['Fecha', data.date]];
  } else if (kind === 'recurrente') {
    title = 'Nuevo recurrente';
    amount = data.amount_cents;
    rows = [['Concepto', data.concept], ['Frecuencia', `${FREQ_LABEL[data.frequency] || data.frequency} · día ${data.day_of_month}`], ['Cuenta', accName(data.account_id)]];
  } else if (kind === 'meta') {
    title = 'Nueva meta de ahorro';
    amount = data.target_amount_cents;
    rows = [['Nombre', data.name]];
  } else if (kind === 'aportacion') {
    title = 'Aportación a meta';
    amount = data.amount_cents;
    rows = [['Meta', goalName(proposal.goalId)]];
  }
  return (
    <div className="card proposal">
      <h3>{title}</h3>
      {amount !== null && <div className="proposal-amount">{fmtAmount(amount)}</div>}
      <dl>
        {rows.filter(([, v]) => v).map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}
      </dl>
      <div className="row">
        <button onClick={onConfirm}><IconCheck size={17} className="icon-inline-sm" /> Guardar</button>
        <button className="secondary" onClick={onDiscard}>Descartar</button>
      </div>
    </div>
  );
}

function Assistant({ d }) {
  const [phrase, setPhrase] = useState('');
  const [proposal, setProposal] = useState(null);
  const [answer, setAnswer] = useState('');
  const [answerIsError, setAnswerIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);
  const hasKey = hasGeminiKey();
  // Sin clave (o en demo) el asistente sigue funcionando en modo local:
  // entiende frases en español con reglas y responde con los datos
  // que la app ya tiene. Con clave, va por Gemini como siempre.
  const localMode = d.demo || !hasKey;

  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setAnswer('Tu navegador no tiene reconocimiento de voz. Escríbelo.'); setAnswerIsError(true); return; }
    // Si ya está escuchando, parar (evita dos reconocimientos a la vez).
    if (listening && recRef.current) { try { recRef.current.stop(); } catch { /* ya parado */ } return; }
    const rec = new SR();
    rec.lang = 'es-ES'; rec.interimResults = false; rec.maxAlternatives = 1;
    recRef.current = rec;
    setListening(true);
    setAnswer(''); setAnswerIsError(false);
    // Seguridad: si el reconocimiento se queda colgado, pararlo a los 20 s.
    const safety = setTimeout(() => { try { rec.stop(); } catch { /* ya parado */ } }, 20000);
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript || '';
      setPhrase(text);
      if (e.results[0].isFinal && text.trim()) ask(text);
    };
    rec.onerror = (e) => {
      clearTimeout(safety);
      setListening(false);
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setAnswer('Sin permiso de micrófono. Actívalo en el navegador y prueba otra vez, o escríbelo.');
      else if (e.error === 'no-speech') setAnswer('No te he oído. Prueba otra vez o escríbelo.');
      else setAnswer('No se pudo escuchar. Escríbelo.');
      setAnswerIsError(true);
    };
    rec.onend = () => { clearTimeout(safety); setListening(false); };
    try { rec.start(); } catch { clearTimeout(safety); setListening(false); }
  }

  async function ask(text) {
    const q = (typeof text === 'string' ? text : phrase).trim();
    if (!q || busy) return;
    setBusy(true); setProposal(null); setAnswer(''); setAnswerIsError(false); setStatus('');
    try {
      if (localMode && !d.summary) { setAnswer('Aún estoy cargando tus datos. Espera un segundo y prueba otra vez.'); return; }
      const p = localMode ? parseLocalPhrase(q, d) : await parsePhrase(q, d.cats, (s) => setStatus(s));
      if (p.accion === 'crear_movimiento') {
        const cat = d.cats.find((c) => c.name.toLowerCase() === String(p.categoria || '').toLowerCase());
        setProposal({ kind: 'movimiento', data: { type: p.tipo === 'income' ? 'income' : 'expense', amount_cents: eurToCents(p.importe), concept: p.concepto || 'Gasto', category_id: cat?.id || null, account_id: d.accounts[0]?.id || null, date: new Date().toISOString().slice(0, 10), source: 'ia' } });
      } else if (p.accion === 'crear_recurrente') {
        setProposal({ kind: 'recurrente', data: { type: p.tipo === 'income' ? 'income' : 'expense', amount_cents: eurToCents(p.importe), concept: p.concepto || 'Recurrente', frequency: p.frecuencia || 'monthly', day_of_month: p.dia || 1, next_run: new Date().toISOString().slice(0, 10), account_id: d.accounts[0]?.id || null } });
      } else if (p.accion === 'crear_meta') {
        setProposal({ kind: 'meta', data: { name: p.nombre, target_amount_cents: eurToCents(p.objetivo) } });
      } else if (p.accion === 'consultar_gastos') {
        const s = d.summary;
        const total = p.categoria
          ? (s.by_category || []).find((c) => c.name.toLowerCase().includes(String(p.categoria).toLowerCase()))
          : null;
        setAnswer(total ? `En ${p.categoria} llevas ${centsToEur(total.total)} este mes.` : `Este mes llevas ${centsToEur(s.expense_cents)} gastados y ${centsToEur(s.income_cents)} ingresados.`);
      } else if (p.accion === 'consultar_meta') {
        const g = d.goals.find((x) => !p.meta || x.name.toLowerCase().includes(String(p.meta).toLowerCase()));
        setAnswer(g ? `Tu meta "${g.name}": ${centsToEur(g.saved_cents)} de ${centsToEur(g.target_amount_cents)} (${Math.round((Number(g.saved_cents) / Number(g.target_amount_cents)) * 100)}%).` : 'No encuentro esa meta.');
      } else if (p.accion === 'aportar_meta') {
        const g = d.goals.find((x) => x.name.toLowerCase().includes(String(p.meta || '').toLowerCase()));
        if (g) setProposal({ kind: 'aportacion', goalId: g.id, data: { amount_cents: eurToCents(p.importe) } });
        else setAnswer('No encuentro esa meta. Créala primero en Metas.');
      } else if (p.accion === 'consultar_ingresos') {
        const n = (d.txs || []).filter((t) => t.type === 'income').length;
        setAnswer(`Este mes has ingresado ${centsToEur(d.summary.income_cents)} en ${n} ingreso${n === 1 ? '' : 's'}.`);
      } else if (p.accion === 'consultar_saldo') {
        const a = availableToSpend(d);
        setAnswer(`Tu saldo es ${centsToEur(a.balance)}. Disponible para gastar, tras fijos y metas: ${centsToEur(a.available)}.`);
      } else if (p.accion === 'consultar_suscripciones') {
        const subs = (d.recurring || []).filter((r) => r.type === 'expense' && r.frequency === 'monthly' && r.active !== false);
        const total = subs.reduce((sum, r) => sum + Number(r.amount_cents || 0), 0);
        setAnswer(subs.length
          ? `Tienes ${subs.length} suscripciones mensuales que suman ${centsToEur(total)} al mes: ${subs.map((r) => `${r.concept} (${centsToEur(r.amount_cents)})`).join(', ')}.`
          : 'No tienes suscripciones mensuales registradas.');
      } else if (p.accion === 'preguntar_permitir') {
        const r = await get(`/api/affordability?amount_cents=${eurToCents(p.importe)}&concept=${encodeURIComponent(p.concepto || 'eso')}`);
        setAnswer(`${r.verdict === 'si' ? 'Sí' : r.verdict === 'con_cuidado' ? 'Sí, pero justo' : 'Mejor no'}: ${r.verdict_text} Saldo: ${centsToEur(r.balance_cents)} · Fijos del mes: ${centsToEur(r.fixed_cents)} · Disponible: ${centsToEur(r.available_cents)}.`);
      } else {
        setAnswer('No lo he entendido. Prueba con: "Me he gastado 12,50 en el súper" o "¿Qué gastos he hecho este mes?"');
      }
    } catch (e) {
      // El error (503, timeout, sin clave...) siempre llega aquí y el
      // spinner se limpia en finally: nunca se queda cargando.
      setAnswer(e.message);
      setAnswerIsError(true);
    } finally {
      setBusy(false); setStatus('');
    }
  }
  async function confirm() {
    try {
      if (proposal.kind === 'movimiento') await post('/api/transactions', proposal.data);
      if (proposal.kind === 'recurrente') await post('/api/recurring', proposal.data);
      if (proposal.kind === 'meta') await post('/api/goals', proposal.data);
      if (proposal.kind === 'aportacion') await post(`/api/goals/${proposal.goalId}/contribute`, proposal.data);
      setProposal(null); setPhrase(''); setAnswer('Guardado.'); setAnswerIsError(false); d.load();
    } catch (e) { setAnswer(e.message); setAnswerIsError(true); }
  }
  return (
    <div>
      <div className="assistant-input">
        <input placeholder='Ej. Me he gastado 12,50 en el súper' value={phrase} onChange={(e) => setPhrase(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} disabled={busy} />
        <button className={`mic-btn${listening ? ' listening' : ''}`} onClick={listen} aria-label="Hablar" disabled={busy}><IconMic size={22} /></button>
        <button onClick={() => ask()} disabled={busy}>{busy ? '…' : 'Enviar'}</button>
      </div>
      {localMode && (
        <p><small>{d.demo ? (<><IconEye size={14} className="icon-inline-sm" /> Modo demo: el asistente responde con los datos de ejemplo.</>) : 'Modo local: sin IA, responde con tus datos.'}{!hasKey && ' Pega tu clave en Más › Ajustes › IA para activar la IA.'}</small></p>
      )}
      {localMode && (
        <div className="chips-row">
          {['¿Cuánto he gastado este mes?', '¿Cómo va mi meta?', '¿Me puedo permitir unos auriculares de 120 €?'].map((sug) => (
            <button key={sug} type="button" className="chip-btn" onClick={() => { setPhrase(sug); ask(sug); }}>{sug}</button>
          ))}
        </div>
      )}
      {listening && <p className="listening-hint"><IconMic size={16} className="icon-inline-sm" /> Escuchando… habla ahora</p>}
      {busy && <p><small>{status || 'Pensando…'}</small></p>}
      {answer && <p className={`card answer${answerIsError ? ' error-text' : ''}`}>{answer}</p>}
      {proposal && <ProposalCard proposal={proposal} d={d} onConfirm={confirm} onDiscard={() => setProposal(null)} />}
      <p><small>{localMode ? 'Tú confirmas antes de guardar. Nada se guarda sin que lo aceptes.' : 'La IA propone, tú confirmas. Nada se guarda sin que lo aceptes.'}</small></p>
      <AffordabilityBox d={d} />
    </div>
  );
}

function Goals({ d }) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [amounts, setAmounts] = useState({});
  const [contributor, setContributor] = useState('');
  return (
    <div>
      <form className="card form" onSubmit={async (e) => { e.preventDefault(); try { await post('/api/goals', { name, target_amount_cents: eurToCents(target), deadline: deadline || null }); setName(''); setTarget(''); setDeadline(''); d.load(); } catch (err) { d.setError(err.message); } }}>
        <h3>Nueva meta de ahorro</h3>
        <input placeholder="Nombre (ej. Viaje a Roma)" value={name} onChange={(e) => setName(e.target.value)} required />
        <input inputMode="decimal" placeholder="Objetivo en € (ej. 600)" value={target} onChange={(e) => setTarget(e.target.value)} required />
        <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        <input placeholder="Tu nombre (para cofres compartidos)" value={contributor} onChange={(e) => setContributor(e.target.value)} />
        <button type="submit">Crear meta</button>
      </form>
      {d.goals.map((g) => {
        const pct = Math.min(100, Math.round((Number(g.saved_cents) / Number(g.target_amount_cents)) * 100));
        const monthly = g.deadline ? (() => { const months = Math.max(1, (new Date(g.deadline) - new Date()) / (1000 * 60 * 60 * 24 * 30)); return Math.max(0, (Number(g.target_amount_cents) - Number(g.saved_cents)) / months); })() : null;
        return (
          <div key={g.id} className="card">
            <div className="row between"><strong><IconTarget size={17} className="icon-inline-sm" /> {g.name}</strong><span>{centsToEur(g.saved_cents)} / {centsToEur(g.target_amount_cents)} ({pct}%)</span></div>
            <div className="progress gold"><div style={{ width: `${pct}%` }} /></div>
            {g.deadline && <small>Fecha límite: {g.deadline}{monthly !== null && ` · aparta ${centsToEur(Math.round(monthly))} al mes para llegar`}</small>}
            <div className="row" style={{ marginTop: 10 }}>
              <input inputMode="decimal" placeholder="Aportar €" value={amounts[g.id] || ''} onChange={(e) => setAmounts({ ...amounts, [g.id]: e.target.value })} />
              <button onClick={async () => { try { await post(`/api/goals/${g.id}/contribute`, { amount_cents: eurToCents(amounts[g.id]), contributor_name: contributor || undefined }); setAmounts({ ...amounts, [g.id]: '' }); d.load(); } catch (err) { d.setError(err.message); } }}>Aportar</button>
              <button className="small" onClick={async () => { if (confirm(`¿Borrar la meta "${g.name}"?`)) { await del(`/api/goals/${g.id}`); d.load(); } }}>Borrar</button>
            </div>
            <SharedGoal d={d} goal={g} />
          </div>
        );
      })}
      {d.goals.length === 0 && <p>Aún no hay metas. Crea la primera arriba.</p>}
      <RoundupSettings d={d} />
    </div>
  );
}

function Recurring({ d }) {
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState('expense');
  const [frequency, setFrequency] = useState('monthly');
  const [day, setDay] = useState('1');
  return (
    <div>
      <form className="card form" onSubmit={async (e) => { e.preventDefault(); try { await post('/api/recurring', { concept, amount_cents: eurToCents(amount), type, frequency, day_of_month: Number(day), account_id: d.accounts[0]?.id || null }); setConcept(''); setAmount(''); d.load(); } catch (err) { d.setError(err.message); } }}>
        <h3>Nuevo gasto / ingreso recurrente</h3>
        <input placeholder="Concepto (ej. Netflix, Alquiler, Nómina)" value={concept} onChange={(e) => setConcept(e.target.value)} required />
        <input inputMode="decimal" placeholder="Importe en €" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        <div className="row">
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo"><option value="expense">Gasto</option><option value="income">Ingreso</option></select>
          <select value={frequency} onChange={(e) => setFrequency(e.target.value)} aria-label="Frecuencia"><option value="monthly">Mensual</option><option value="weekly">Semanal</option><option value="daily">Diario</option><option value="yearly">Anual</option></select>
          <input type="number" min="1" max="31" placeholder="Día" value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <button type="submit">Crear recurrente</button>
      </form>
      {d.recurring.map((r) => (
        <div key={r.id} className="card">
          <div className="row between">
            <span><IconRefresh size={15} className="icon-inline-sm" /> {r.concept} · <strong>{centsToEur(r.amount_cents)}</strong> · {FREQ_LABEL[r.frequency] || r.frequency} · próximo: {r.next_run} · {r.active ? 'activo' : 'en pausa'}</span>
            <span>
              <button className="small" onClick={async () => { await put(`/api/recurring/${r.id}`, { active: !r.active }); d.load(); }}>{r.active ? 'Pausar' : 'Reanudar'}</button>{' '}
              <button className="small" onClick={async () => { if (confirm(`¿Borrar "${r.concept}"?`)) { await del(`/api/recurring/${r.id}`); d.load(); } }}>Borrar</button>
            </span>
          </div>
        </div>
      ))}
      {d.recurring.length === 0 && <p>No hay recurrentes. El alquiler, la nómina o Netflix van aquí.</p>}
      <h3 className="section-title">Detector de suscripciones</h3>
      <Subscriptions d={d} />
    </div>
  );
}

function Settings({ d, user, onLogout, onCreateAccount }) {
  const [key, setKey] = useState(getGeminiKey());
  const [showKey, setShowKey] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgIsError, setMsgIsError] = useState(false);
  const [testing, setTesting] = useState(false);
  const [lastTest, setLastTest] = useState(localStorage.getItem('cofre_gemini_test') || '');
  async function test() {
    if (testing) return;
    setTesting(true);
    setMsg('Probando conexión…'); setMsgIsError(false);
    try { await testGeminiConnection(); const now = new Date().toLocaleString('es-ES'); localStorage.setItem('cofre_gemini_test', now); setLastTest(now); setMsg('Conexión correcta.'); setMsgIsError(false); }
    catch (e) { setMsg(e.message); setMsgIsError(true); }
    finally { setTesting(false); }
  }
  function exportCsv() {
    const rows = [['fecha', 'tipo', 'concepto', 'categoria', 'importe_eur', 'cuenta', 'origen']];
    d.txs.forEach((t) => rows.push([t.date, t.type, t.concept, t.category_name || '', (Number(t.amount_cents) / 100).toFixed(2), t.account_name || '', t.source]));
    const blob = new Blob([rows.map((r) => r.map((x) => `"${String(x).replaceAll('"', '""')}"`).join(';')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `cofre-movimientos-${d.month}.csv`; a.click();
  }
  return (
    <div>
      <div className="card">
        <h3>Tu cuenta</h3>
        {user.demo ? (
          <>
            <p>Estás en modo demo, con datos de ejemplo. Nada se guarda.</p>
            <div className="row">
              <button onClick={onCreateAccount}>Crear mi cuenta</button>
              <button className="secondary" onClick={onLogout}>Salir de la demo</button>
            </div>
          </>
        ) : (
          <>
            <p>{user.email} · Moneda: {user.currency}</p>
            <button onClick={onLogout}>Cerrar sesión</button>
          </>
        )}
      </div>
      <div className="card">
        <h3><IconChat size={19} className="icon-inline" /> IA — Asistente Gemini</h3>
        <p><strong>Estado:</strong> {hasGeminiKey() ? 'activado en este dispositivo' : 'desactivado (la app funciona igual en modo manual)'}</p>
        {lastTest && <p><small>Última prueba correcta: {lastTest}</small></p>}
        <p><small>Tu clave se guarda solo en este dispositivo. No se sube a ningún servidor ni se comparte. Quien tenga acceso desbloqueado a este dispositivo podría verla: crea la clave solo para esta app y revócala en Google AI Studio si pierdes el dispositivo.</small></p>
        <div className="row">
          <input type={showKey ? 'text' : 'password'} placeholder="Pega aquí tu clave de Gemini" value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="secondary" onClick={() => setShowKey(!showKey)}>{showKey ? 'Ocultar' : 'Mostrar'}</button>
        </div>
        <div className="row">
          <button onClick={() => { saveGeminiKey(key); setMsg('Clave guardada solo en este dispositivo.'); setMsgIsError(false); d.load(); }}>Guardar en este dispositivo</button>
          <button className="secondary" onClick={test} disabled={testing}>{testing ? 'Probando…' : 'Probar conexión'}</button>
          <button className="danger" onClick={() => { clearGeminiKey(); setKey(''); localStorage.removeItem('cofre_gemini_test'); setLastTest(''); setMsg('Clave borrada. El asistente seguirá en modo local.'); setMsgIsError(false); }}>Borrar clave</button>
        </div>
        {msg && <p className={msgIsError ? 'error-text' : ''}>{msg}</p>}
        <h4>Cómo crear la clave gratuita (5 pasos)</h4>
        <ol>
          <li>Entra en <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Google AI Studio</a> con tu cuenta de Google.</li>
          <li>Abre el apartado de claves de API y crea una clave nueva.</li>
          <li>Copia la clave generada.</li>
          <li>Vuelve aquí, pégala en el campo y pulsa <strong>Probar conexión</strong>.</li>
          <li>Si la prueba sale correcta, pulsa <strong>Guardar en este dispositivo</strong>. Listo.</li>
        </ol>
        <p><small>Si cambias de móvil o de navegador, vuelve a pegar tu clave en el nuevo dispositivo: tus datos te esperan en tu cuenta, pero la clave nunca viaja con ellos.</small></p>
      </div>
      <div className="card">
        <h3>Datos</h3>
        <button className="secondary" onClick={exportCsv}>Exportar movimientos del mes (CSV)</button>
      </div>
    </div>
  );
}

function More({ go }) {
  const items = [
    ['recurrentes', IconRefresh, 'Recurrentes', 'Alquiler, nómina, Netflix… y el detector de suscripciones'],
    ['retos', IconTrophy, 'Retos y rachas', 'Ahorra cada semana y mantén la racha sin gasto innecesario'],
    ['ajustes', IconSettings, 'Ajustes', 'Tu cuenta, la clave de Gemini y exportar tus datos'],
  ];
  return (
    <div className="card menu-list">
      {items.map(([id, MenuIcon, title, desc]) => (
        <button key={id} className="menu-row" onClick={() => go(id)}>
          <span className="menu-icon"><MenuIcon size={19} /></span>
          <span>{title}<small>{desc}</small></span>
          <span className="chev"><IconChevronRight size={18} /></span>
        </button>
      ))}
    </div>
  );
}

// Splash de entrada: logo a pantalla completa al abrir la app.
// Se cierra solo (~1,1 s) o al tocar. No se muestra con movimiento reducido.
function Splash({ onDone }) {
  return (
    <div className="splash" onClick={onDone} aria-hidden="true">
      <img className="splash-logo" src="/cofre-logo.png" alt="" />
      <span className="splash-name">Cofre</span>
      <span className="splash-tag">Tu dinero, tus metas</span>
    </div>
  );
}

const TITLES = {
  inicio: 'Inicio', movimientos: 'Movimientos', asistente: 'Asistente', metas: 'Metas',
  recurrentes: 'Recurrentes', retos: 'Retos', ajustes: 'Ajustes', mas: 'Más',
};
const SUBTITLES = {
  inicio: 'Tu dinero, de un vistazo.',
  movimientos: 'Apunta gastos e ingresos y revisa el mes.',
  metas: 'Ahorra poco a poco para lo que quieres.',
  recurrentes: 'Tus pagos fijos y las suscripciones.',
  retos: 'Pequeños retos para ahorrar sin darte cuenta.',
  ajustes: 'Tu cuenta, tu clave y tus datos.',
  mas: 'Todo lo demás, en un sitio.',
};
const NAV = [
  ['inicio', 'Inicio', IconHome, false],
  ['movimientos', 'Movimientos', IconList, false],
  ['asistente', 'Asistente', IconChat, true],
  ['metas', 'Metas', IconTarget, false],
  ['mas', 'Más', null, false],
];

export default function App() {
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('inicio');
  const [txOpen, setTxOpen] = useState(false);
  const [scrollToId, setScrollToId] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [gateOpen, setGateOpen] = useState(false);
  const [splash, setSplash] = useState(() => typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const d = useData(user);
  useEffect(() => {
    if (!splash) return;
    const t = setTimeout(() => setSplash(false), 1150);
    return () => clearTimeout(t);
  }, [splash]);
  useEffect(() => {
    // Al abrir, entrar en demo si estaba activada; si no, recuperar la sesion.
    if (isDemo()) { setUser(DEMO_USER); return; }
    if (localStorage.getItem('cofre_token')) get('/api/auth/me').then(setUser).catch(() => localStorage.removeItem('cofre_token'));
  }, []);
  // En demo, cualquier intento de guardar abre el aviso de crear cuenta.
  useEffect(() => {
    const onGate = () => setGateOpen(true);
    window.addEventListener('cofre:need-account', onGate);
    return () => window.removeEventListener('cofre:need-account', onGate);
  }, []);
  function startDemo() { enterDemo(); setUser(DEMO_USER); setTab('inicio'); }
  function leaveDemo(mode = 'login') { exitDemo(); setUser(null); setAuthMode(mode); setTab('inicio'); }
  function go(next, opts = {}) {
    if (opts.openForm) setTxOpen(true);
    if (opts.scrollTo) setScrollToId(opts.scrollTo);
    setTab(next);
  }
  if (!user) return <div className="app">{splash && <Splash onDone={() => setSplash(false)} />}<Auth onLogin={setUser} onDemo={startDemo} initialMode={authMode} /></div>;
  const activeNav = ['recurrentes', 'retos', 'ajustes'].includes(tab) ? 'mas' : tab;
  const subtitle = tab === 'asistente'
    ? ((user.demo || !hasGeminiKey()) ? 'Responde con tus datos, sin IA.' : 'Habla o escribe: la IA propone y tú confirmas.')
    : SUBTITLES[tab];
  return (
    <div className="app">
      {splash && <Splash onDone={() => setSplash(false)} />}
      {gateOpen && (
        <div className="gate-overlay" onClick={() => setGateOpen(false)}>
          <div className="card gate-card" onClick={(e) => e.stopPropagation()}>
            <h3><IconSave size={19} className="icon-inline" /> Para guardar necesitas una cuenta</h3>
            <p>Estás explorando la demo con datos de ejemplo. Crea tu cuenta gratis y tus datos serán tuyos de verdad.</p>
            <div className="row">
              <button onClick={() => { setGateOpen(false); leaveDemo('register'); }}>Crear cuenta gratis</button>
              <button className="secondary" onClick={() => setGateOpen(false)}>Seguir explorando</button>
            </div>
          </div>
        </div>
      )}
      <header className="topbar"><h1><img className="logo" src="/cofre-logo.png" alt="Cofre" /> Cofre</h1>{user.demo ? <span className="demo-badge">MODO DEMO</span> : <span>{user.email}</span>}</header>
      {user.demo && (
        <div className="demo-bar" role="status">
          <span><IconEye size={16} className="icon-inline-sm" /> <strong>MODO DEMO</strong> · datos de ejemplo, nada se guarda</span>
          <span className="demo-bar-actions">
            <button className="gold" onClick={() => leaveDemo('register')}>Crear cuenta</button>
            <button className="secondary" onClick={() => leaveDemo('login')}>Salir</button>
          </span>
        </div>
      )}
      {d.error && <p className="error">{d.error}</p>}
      <main key={tab} className="page-enter">
        <h2 className="page-title">{TITLES[tab]}</h2>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
        {tab === 'inicio' && <Home d={d} go={go} />}
        {tab === 'movimientos' && <Movements d={d} openForm={txOpen} onFormOpened={() => setTxOpen(false)} scrollTo={scrollToId} onScrolled={() => setScrollToId('')} />}
        {tab === 'asistente' && <Assistant d={d} />}
        {tab === 'metas' && <Goals d={d} />}
        {tab === 'recurrentes' && <Recurring d={d} />}
        {tab === 'retos' && <Challenges d={d} />}
        {tab === 'ajustes' && <Settings d={d} user={user} onCreateAccount={() => leaveDemo('register')} onLogout={() => { if (user.demo) leaveDemo('login'); else { localStorage.removeItem('cofre_token'); setUser(null); } }} />}
        {tab === 'mas' && <More go={go} />}
      </main>
      <nav className="tabbar">
        {NAV.map(([id, label, NavIcon, center]) => (
          <button key={id} className={`${activeNav === id ? 'active' : ''}${center ? ' center' : ''}`} onClick={() => setTab(id)}>
            <span className="tab-icon">{NavIcon ? <NavIcon size={center ? 26 : 22} /> : <span className="tab-dots" aria-hidden="true">•••</span>}</span>{label}
          </button>
        ))}
      </nav>
    </div>
  );
}
