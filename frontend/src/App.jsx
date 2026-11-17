import React, { useEffect, useMemo, useState } from 'react';
import { api, get, post, put, del, eurToCents, centsToEur } from './api.js';
import { getGeminiKey, saveGeminiKey, clearGeminiKey, hasGeminiKey, testGeminiConnection, parsePhrase } from './gemini.js';
import { TicketUpload, Subscriptions, RoundupSettings, Challenges, AffordabilityBox, ForecastAndAlerts, CsvImport, SharedGoal } from './star.jsx';

const MONTH = new Date().toISOString().slice(0, 7);
const eur = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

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

function Auth({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('login');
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
      <h1><img className="logo" src="/cofre-logo.png" alt="Cofre" /> Cofre</h1>
      <p>Controla tu dinero, tus metas y tus gastos. Tu clave de Gemini, si la usas, vive solo en tu dispositivo.</p>
      <form onSubmit={submit}>
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Contraseña (min. 6 caracteres)" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="error">{error}</p>}
        <button type="submit">{mode === 'login' ? 'Entrar' : 'Crear mi cuenta'}</button>
      </form>
      <button className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? '¿No tienes cuenta? Crear una' : '¿Ya tienes cuenta? Entrar'}
      </button>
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
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); onSave({ type, amount_cents: eurToCents(amount), concept, category_id: categoryId || null, account_id: accountId || null, date }); }}>
      <div className="row">
        <button type="button" className={type === 'expense' ? 'active' : ''} onClick={() => setType('expense')}>Gasto</button>
        <button type="button" className={type === 'income' ? 'active' : ''} onClick={() => setType('income')}>Ingreso</button>
      </div>
      <input inputMode="decimal" placeholder="Importe en € (ej. 12,50)" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      <input placeholder="Concepto (ej. Supermercado)" value={concept} onChange={(e) => setConcept(e.target.value)} required />
      <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
        <option value="">Sin categoría</option>
        {cats.filter((c) => c.kind === type).map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
      </select>
      <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      <button type="submit">{initial ? 'Guardar cambios' : 'Apuntar'}</button>
    </form>
  );
}

function Home({ d }) {
  const { summary } = d;
  if (!summary) return <p>Cargando…</p>;
  const months = {};
  (summary.history || []).forEach((h) => { months[h.month] = months[h.month] || { income: 0, expense: 0 }; months[h.month][h.type] = Number(h.total); });
  const keys = Object.keys(months).sort().slice(-6);
  const max = Math.max(1, ...keys.map((k) => months[k].expense));
  const day = new Date().getDate();
  const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const daily = summary.expense_cents / Math.max(1, day);
  return (
    <div>
      <ForecastAndAlerts d={d} />
      <div className="card balance">
        <span>Saldo total</span>
        <strong>{centsToEur(summary.balance_cents)}</strong>
        <div className="row"><span>🟢 Ingresos: {centsToEur(summary.income_cents)}</span><span>🔴 Gastos: {centsToEur(summary.expense_cents)}</span></div>
        <small>Ritmo: {centsToEur(Math.round(daily))} / día · Proyección a fin de mes: {centsToEur(Math.round(daily * daysInMonth))} de gasto</small>
      </div>
      <h3>Últimos 6 meses (gastos)</h3>
      <div className="chart">
        {keys.map((k) => (
          <div key={k} className="bar-col">
            <div className="bar" style={{ height: `${Math.max(4, (months[k].expense / max) * 100)}px` }} title={centsToEur(months[k].expense)} />
            <small>{k.slice(5)}</small>
          </div>
        ))}
      </div>
      <h3>Por categoría este mes</h3>
      {(summary.by_category || []).map((c) => (
        <div key={c.name} className="row between"><span>{c.icon} {c.name}</span><strong>{centsToEur(c.total)}</strong></div>
      ))}
      {(!summary.by_category || summary.by_category.length === 0) && <p>Aún no hay gastos este mes. Apunta el primero abajo o con el asistente.</p>}
      <h3>Presupuestos</h3>
      {d.budgets.map((b) => {
        const pct = Math.round((Number(b.spent_cents) / Number(b.monthly_limit_cents)) * 100);
        return (
          <div key={b.id} className="card">
            <div className="row between"><span>{b.category_name || 'Global'}</span><span>{centsToEur(b.spent_cents)} / {centsToEur(b.monthly_limit_cents)} ({pct}%)</span></div>
            <div className="progress"><div style={{ width: `${Math.min(100, pct)}%`, background: pct >= 100 ? '#ef4444' : pct >= 80 ? '#f59e0b' : '#22c55e' }} /></div>
          </div>
        );
      })}
      {d.budgets.length === 0 && <p>Sin presupuestos. Crea uno en Movimientos → Presupuestos.</p>}
    </div>
  );
}

function Movements({ d }) {
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState('');
  const [budgetCat, setBudgetCat] = useState('');
  const [budgetLimit, setBudgetLimit] = useState('');
  const list = d.txs.filter((t) => !filter || t.type === filter);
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
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">Todos</option><option value="expense">Gastos</option><option value="income">Ingresos</option>
        </select>
        <button onClick={() => { setEditing(null); setShowForm(!showForm); }}>+ Apuntar</button>
      </div>
      {showForm && <TxForm cats={d.cats} accounts={d.accounts} onSave={save} />}
      {editing && <TxForm cats={d.cats} accounts={d.accounts} initial={editing} onSave={save} />}
      {list.map((t) => (
        <div key={t.id} className="row between card">
          <span onClick={() => setEditing(t)} style={{ cursor: 'pointer' }}>
            {t.category_icon || '💰'} {t.concept} · <small>{t.date} · {t.source === 'ia' ? 'IA' : t.source === 'recurrente' ? 'Recurrente' : 'Manual'}</small>
          </span>
          <span>
            <strong className={t.type === 'expense' ? 'red' : 'green'}>{t.type === 'expense' ? '−' : '+'}{centsToEur(t.amount_cents)}</strong>{' '}
            <button className="small" onClick={async () => { if (confirm('¿Borrar este movimiento?')) { await del(`/api/transactions/${t.id}`); d.load(); } }}>Borrar</button>
          </span>
        </div>
      ))}
      {list.length === 0 && <p>No hay movimientos en este mes.</p>}
      <h3>Presupuesto mensual</h3>
      <form className="card form" onSubmit={async (e) => { e.preventDefault(); try { await post('/api/budgets', { category_id: budgetCat || null, monthly_limit_cents: eurToCents(budgetLimit) }); setBudgetLimit(''); d.load(); } catch (err) { d.setError(err.message); } }}>
        <select value={budgetCat} onChange={(e) => setBudgetCat(e.target.value)}>
          <option value="">Global (todo el mes)</option>
          {d.cats.filter((c) => c.kind === 'expense').map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </select>
        <input inputMode="decimal" placeholder="Límite en €" value={budgetLimit} onChange={(e) => setBudgetLimit(e.target.value)} required />
        <button type="submit">Guardar presupuesto</button>
      </form>
      <TicketUpload d={d} />
      <CsvImport d={d} />
    </div>
  );
}

function Assistant({ d }) {
  const [phrase, setPhrase] = useState('');
  const [proposal, setProposal] = useState(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const hasKey = hasGeminiKey();
  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setAnswer('Tu navegador no tiene reconocimiento de voz. Escríbelo.'); return; }
    const rec = new SR(); rec.lang = 'es-ES'; setListening(true);
    rec.onresult = (e) => setPhrase(e.results[0][0].transcript);
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); setAnswer('No se pudo escuchar. Escríbelo.'); };
    rec.start();
  }
  async function ask() {
    if (!phrase.trim()) return;
    setBusy(true); setProposal(null); setAnswer('');
    try {
      const p = await parsePhrase(phrase, d.cats);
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
      } else if (p.accion === 'preguntar_permitir') {
        const r = await get(`/api/affordability?amount_cents=${eurToCents(p.importe)}&concept=${encodeURIComponent(p.concepto || 'eso')}`);
        setAnswer(`${r.verdict === 'si' ? 'Sí' : r.verdict === 'con_cuidado' ? 'Sí, pero justo' : 'Mejor no'}: ${r.verdict_text} Saldo: ${centsToEur(r.balance_cents)} · Fijos del mes: ${centsToEur(r.fixed_cents)} · Disponible: ${centsToEur(r.available_cents)}.`);
      } else {
        setAnswer('No lo he entendido. Prueba con: "Me he gastado 12,50 en el súper" o "¿Qué gastos he hecho este mes?"');
      }
    } catch (e) { setAnswer(e.message); }
    setBusy(false);
  }
  async function confirm() {
    try {
      if (proposal.kind === 'movimiento') await post('/api/transactions', proposal.data);
      if (proposal.kind === 'recurrente') await post('/api/recurring', proposal.data);
      if (proposal.kind === 'meta') await post('/api/goals', proposal.data);
      if (proposal.kind === 'aportacion') await post(`/api/goals/${proposal.goalId}/contribute`, proposal.data);
      setProposal(null); setPhrase(''); setAnswer('Guardado. ✔'); d.load();
    } catch (e) { setAnswer(e.message); }
  }
  if (!hasKey) {
    return (
      <div className="card">
        <h3>Asistente desactivado</h3>
        <p>Para hablar con el asistente necesitas tu clave gratuita de Gemini. La app funciona igual sin ella, apuntando a mano.</p>
        <p>Ve a <strong>Ajustes → IA</strong>, pega tu clave y pulsa <strong>Probar conexión</strong>.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="row">
        <input placeholder='Ej. Me he gastado 12,50 en el súper' value={phrase} onChange={(e) => setPhrase(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} />
        <button onClick={listen}>{listening ? 'Escuchando…' : '🎤'}</button>
        <button onClick={ask} disabled={busy}>{busy ? '…' : 'Enviar'}</button>
      </div>
      {answer && <p className="card">{answer}</p>}
      {proposal && (
        <div className="card confirm">
          <h3>Revisa antes de guardar</h3>
          <pre>{JSON.stringify(proposal, null, 2)}</pre>
          <div className="row">
            <button onClick={confirm}>✔ Guardar</button>
            <button onClick={() => setProposal(null)}>Descartar</button>
          </div>
        </div>
      )}
      <p><small>La IA propone, tú confirmas. Nada se guarda sin que lo aceptes.</small></p>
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
            <div className="row between"><strong>🎯 {g.name}</strong><span>{centsToEur(g.saved_cents)} / {centsToEur(g.target_amount_cents)} ({pct}%)</span></div>
            <div className="progress"><div style={{ width: `${pct}%` }} /></div>
            {g.deadline && <small>Fecha límite: {g.deadline}{monthly !== null && ` · aparta ${centsToEur(Math.round(monthly))} al mes para llegar`}</small>}
            <div className="row">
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
          <select value={type} onChange={(e) => setType(e.target.value)}><option value="expense">Gasto</option><option value="income">Ingreso</option></select>
          <select value={frequency} onChange={(e) => setFrequency(e.target.value)}><option value="monthly">Mensual</option><option value="weekly">Semanal</option><option value="daily">Diario</option><option value="yearly">Anual</option></select>
          <input type="number" min="1" max="31" placeholder="Día" value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <button type="submit">Crear recurrente</button>
      </form>
      {d.recurring.map((r) => (
        <div key={r.id} className="row between card">
          <span>🔁 {r.concept} · <strong>{centsToEur(r.amount_cents)}</strong> · {r.frequency === 'monthly' ? 'mensual' : r.frequency} · próximo: {r.next_run} · {r.active ? 'activo' : 'en pausa'}</span>
          <span>
            <button className="small" onClick={async () => { await put(`/api/recurring/${r.id}`, { active: !r.active }); d.load(); }}>{r.active ? 'Pausar' : 'Reanudar'}</button>{' '}
            <button className="small" onClick={async () => { if (confirm(`¿Borrar "${r.concept}"?`)) { await del(`/api/recurring/${r.id}`); d.load(); } }}>Borrar</button>
          </span>
        </div>
      ))}
      {d.recurring.length === 0 && <p>No hay recurrentes. El alquiler, la nómina o Netflix van aquí.</p>}
      <h3>Detector de suscripciones</h3>
      <Subscriptions d={d} />
    </div>
  );
}

function Settings({ d, user, onLogout }) {
  const [key, setKey] = useState(getGeminiKey());
  const [showKey, setShowKey] = useState(false);
  const [msg, setMsg] = useState('');
  const [lastTest, setLastTest] = useState(localStorage.getItem('cofre_gemini_test') || '');
  async function test() {
    setMsg('Probando conexión…');
    try { await testGeminiConnection(); const now = new Date().toLocaleString('es-ES'); localStorage.setItem('cofre_gemini_test', now); setLastTest(now); setMsg('✔ Conexión correcta.'); }
    catch (e) { setMsg(`✘ ${e.message}`); }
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
        <p>{user.email} · Moneda: {user.currency}</p>
        <button onClick={onLogout}>Cerrar sesión</button>
      </div>
      <div className="card">
        <h3>🤖 IA — Asistente Gemini</h3>
        <p><strong>Estado:</strong> {hasGeminiKey() ? 'activado en este dispositivo' : 'desactivado (la app funciona igual en modo manual)'}</p>
        {lastTest && <p><small>Última prueba correcta: {lastTest}</small></p>}
        <p><small>Tu clave se guarda solo en este dispositivo. No se sube a ningún servidor ni se comparte. Quien tenga acceso desbloqueado a este dispositivo podría verla: crea la clave solo para esta app y revócala en Google AI Studio si pierdes el dispositivo.</small></p>
        <div className="row">
          <input type={showKey ? 'text' : 'password'} placeholder="Pega aquí tu clave de Gemini" value={key} onChange={(e) => setKey(e.target.value)} />
          <button onClick={() => setShowKey(!showKey)}>{showKey ? 'Ocultar' : 'Mostrar'}</button>
        </div>
        <div className="row">
          <button onClick={() => { saveGeminiKey(key); setMsg('✔ Clave guardada solo en este dispositivo.'); d.load(); }}>Guardar en este dispositivo</button>
          <button onClick={test}>Probar conexión</button>
          <button onClick={() => { clearGeminiKey(); setKey(''); localStorage.removeItem('cofre_gemini_test'); setLastTest(''); setMsg('Clave borrada. Asistente desactivado.'); }}>Borrar clave</button>
        </div>
        {msg && <p>{msg}</p>}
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
        <button onClick={exportCsv}>Exportar movimientos del mes (CSV)</button>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('inicio');
  const d = useData(user);
  useEffect(() => {
    if (localStorage.getItem('cofre_token')) get('/api/auth/me').then(setUser).catch(() => localStorage.removeItem('cofre_token'));
  }, []);
  if (!user) return <Auth onLogin={setUser} />;
  const tabs = [
    ['inicio', '🏠 Inicio'], ['movimientos', '📋 Movimientos'], ['asistente', '🤖 Asistente'],
    ['metas', '🎯 Metas'], ['recurrentes', '🔁 Recurrentes'], ['retos', '🏆 Retos'], ['ajustes', '⚙️ Ajustes'],
  ];
  return (
    <div className="app">
      <header><h1><img className="logo" src="/cofre-logo.png" alt="Cofre" /> Cofre</h1><span>{user.email}</span></header>
      {d.error && <p className="error">{d.error}</p>}
      <main>
        {tab === 'inicio' && <Home d={d} />}
        {tab === 'movimientos' && <Movements d={d} />}
        {tab === 'asistente' && <Assistant d={d} />}
        {tab === 'metas' && <Goals d={d} />}
        {tab === 'recurrentes' && <Recurring d={d} />}
        {tab === 'retos' && <Challenges d={d} />}
        {tab === 'ajustes' && <Settings d={d} user={user} onLogout={() => { localStorage.removeItem('cofre_token'); setUser(null); }} />}
      </main>
      <nav>
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
    </div>
  );
}
