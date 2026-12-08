import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { get, post, put, del, eurToCents, centsToEur } from './api.js';
import { hasGeminiKey, extractTicket } from './gemini.js';
import {
  IconCamera, IconCheck, IconX, IconAlert, IconTrendingUp, IconRefresh, IconTrophy,
  IconCoin, IconFlame, IconHelp, IconDownload, IconLink, IconUser, IconMoon,
  IconChevronRight,
} from './icons.jsx';

// Avisos de suscripción: mismo componente en la lista y en el resumen.
function SubBadges({ s }) {
  return (
    <>
      {s.price_up && <span className="badge red"><IconTrendingUp size={13} className="icon-inline-sm" /> Subió de precio</span>}{' '}
      {s.unused && <span className="badge amber"><IconMoon size={13} className="icon-inline-sm" /> Sin uso</span>}{' '}
      {!s.price_up && !s.unused && <span className="badge green"><IconCheck size={13} className="icon-inline-sm" /> Al día</span>}
    </>
  );
}

// ---------- 1. Foto del ticket ----------
// Sin selector de archivo visible: dos botones grandes con palabras
// disparan dos inputs ocultos. "Hacer foto" abre la cámara trasera
// directamente (capture="environment" en iOS y Android; en escritorio
// se ignora y se abre el selector normal). "Elegir de la galería" abre
// la galería sin cámara. El botón de Inicio dispara la cámara con la
// referencia (openCamera): es el mismo toque del usuario, sin pasos
// intermedios. Tras la foto: vista previa, "Leer con la IA", los datos
// a revisar con etiquetas y "Guardar gasto".
export const TicketUpload = forwardRef(function TicketUpload({ d }, ref) {
  const [img, setImg] = useState('');
  const [merchant, setMerchant] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [msg, setMsg] = useState('');
  const [msgKind, setMsgKind] = useState('');
  const [busy, setBusy] = useState(false);
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  useImperativeHandle(ref, () => ({ openCamera: () => cameraRef.current?.click() }));
  function onFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setImg(String(r.result));
    r.readAsDataURL(f);
    // Permitir repetir la misma foto: vaciar el input tras leerlo.
    e.target.value = '';
  }
  async function extract() {
    if (!img) return;
    setBusy(true); setMsg(''); setMsgKind('');
    try {
      const t = await extractTicket(img, (s) => { setMsg(s); setMsgKind(''); });
      if (t.comercio) setMerchant(t.comercio);
      if (t.importe) setAmount(String(t.importe).replace('.', ','));
      if (t.fecha) setDate(t.fecha);
      setMsg('Ticket leído. Revisa los datos y pulsa Guardar gasto.'); setMsgKind('ok');
    } catch (err) { setMsg(err.message); setMsgKind('error'); }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); setMsg(''); setMsgKind('');
    try {
      const ticket = await post('/api/tickets', { image_base64: img, merchant, amount_cents: eurToCents(amount), ticket_date: date });
      await post(`/api/tickets/${ticket.id}/confirm`, { account_id: d.accounts[0]?.id || null, concept: merchant || 'Ticket', amount_cents: eurToCents(amount), date });
      setMsg(`Gasto guardado: ${merchant || 'ticket'}, ${centsToEur(eurToCents(amount))}.`);
      setMsgKind('ok'); setImg(''); setMerchant(''); setAmount(''); d.load();
    } catch (err) { setMsg(err.message); setMsgKind('error'); }
    finally { setBusy(false); }
  }
  function resetPhoto() { setImg(''); setMerchant(''); setAmount(''); setMsg(''); }
  return (
    <div className="card" id="ticket">
      <h3><IconCamera size={19} className="icon-inline" /> Foto del ticket</h3>
      <p><small>Haz una foto al ticket y la IA rellena el gasto por ti. Tú revisas antes de guardar.</small></p>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" onChange={onFile} className="file-hidden" aria-hidden="true" tabIndex={-1} />
      <input ref={galleryRef} type="file" accept="image/*" onChange={onFile} className="file-hidden" aria-hidden="true" tabIndex={-1} />
      {!img && (
        <div className="ticket-actions">
          <button className="primary-big" onClick={() => cameraRef.current?.click()}><IconCamera size={22} className="icon-inline-sm" /> Hacer foto al ticket</button>
          <button className="secondary" onClick={() => galleryRef.current?.click()}>Elegir de la galería</button>
        </div>
      )}
      {img && <img src={img} alt="Ticket" style={{ maxWidth: '100%', borderRadius: 14, marginTop: 10 }} />}
      {img && (
        <div className="form" style={{ marginTop: 10 }}>
          <p><strong>Revisa los datos y pulsa Guardar gasto.</strong></p>
          <div className="row">
            <button onClick={extract} disabled={busy || !hasGeminiKey()}>{busy ? 'Leyendo…' : 'Leer con la IA'}</button>
            {!hasGeminiKey() && <small>Sin clave Gemini: la foto se guarda, pero rellena los datos a mano.</small>}
          </div>
          <label className="field-label" htmlFor="ticket-merchant">¿Dónde compraste?</label>
          <input id="ticket-merchant" placeholder="Comercio" value={merchant} onChange={(e) => setMerchant(e.target.value)} />
          <label className="field-label" htmlFor="ticket-amount">¿Cuánto?</label>
          <input id="ticket-amount" inputMode="decimal" placeholder="Importe en €" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <label className="field-label" htmlFor="ticket-date">¿Cuándo?</label>
          <input id="ticket-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <button onClick={save} disabled={busy || !amount}>Guardar gasto</button>
          <button type="button" className="link" onClick={resetPhoto}>Hacer otra foto</button>
        </div>
      )}
      {msg && <p className={msgKind === 'error' ? 'error-text' : msgKind === 'ok' ? 'green' : ''}>{msg}</p>}
    </div>
  );
});

// ---------- 2. Detector de suscripciones ----------
export function Subscriptions({ d }) {
  const [list, setList] = useState([]);
  useEffect(() => { get('/api/subscriptions').then(setList).catch(() => {}); }, [d.txs]);
  if (!list.length) return <p>No se detectan suscripciones todavía. Aparecen aquí cuando un cargo se repite cada mes.</p>;
  return (
    <div>
      {list.map((s, i) => (
        <div key={i} className="card">
          <div className="row between">
            <strong><IconRefresh size={15} className="icon-inline-sm" /> {s.concept}</strong>
            <span>{centsToEur(s.amount_cents)}{s.frequency ? ` · ${s.frequency}` : ''}{s.times ? ` · ${s.times} cargos` : ''}</span>
          </div>
          <p><SubBadges s={s} /></p>
          <p><small>{s.suggestion}</small></p>
          {s.source === 'recurrente' && s.active && (
            <button className="small" onClick={async () => { await put(`/api/recurring/${s.id}`, { active: false }); d.load(); }}>Pausar suscripción</button>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------- 2b. Alertas de suscripciones (resumen compacto para Inicio) ----------
export function SubscriptionAlerts({ d, onOpen }) {
  const [list, setList] = useState(null);
  useEffect(() => { get('/api/subscriptions').then(setList).catch(() => setList([])); }, [d.txs]);
  if (!list || list.length === 0) return null;
  const problems = list.filter((s) => s.price_up || s.unused);
  if (problems.length === 0) {
    return (
      <div className="card">
        <div className="row between">
          <span><strong><IconRefresh size={15} className="icon-inline-sm" /> Suscripciones</strong><br /><small>{list.length} detectadas · todas al día</small></span>
          <span className="badge green"><IconCheck size={13} className="icon-inline-sm" /> Al día</span>
        </div>
      </div>
    );
  }
  return (
    <div className="card">
      <div className="row between">
        <strong><IconRefresh size={15} className="icon-inline-sm" /> Suscripciones · {problems.length} aviso{problems.length > 1 ? 's' : ''}</strong>
        <button className="small" onClick={onOpen}>Ver todas</button>
      </div>
      {problems.slice(0, 3).map((s, i) => (
        <p key={i}>
          <small>{s.concept} · {centsToEur(s.amount_cents)} · </small>
          <SubBadges s={s} />
        </p>
      ))}
    </div>
  );
}

// ---------- 3. Regla del redondeo ----------
export function RoundupSettings({ d }) {
  const [rules, setRules] = useState([]);
  const [accountId, setAccountId] = useState('');
  const [goalId, setGoalId] = useState('');
  async function load() { setRules(await get('/api/roundup').catch(() => [])); }
  useEffect(() => { load(); }, [d.goals]);
  return (
    <div className="card">
      <h3><IconCoin size={19} className="icon-inline" /> Guarda el cambio <span className="badge">La más fácil</span></h3>
      <p><small>La forma más fácil de ahorrar sin darte cuenta: cada gasto redondea al euro superior y lo que sobra va solo a tu cofre. Si gastas 2,70 €, 0,30 € van a tu cofre.</small></p>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); await post('/api/roundup', { account_id: accountId || d.accounts[0]?.id, goal_id: goalId || d.goals[0]?.id }); load(); }}>
        <select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Cuenta">
          {d.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="Meta">
          {d.goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <button type="submit" disabled={!d.goals.length}>Activar Guarda el cambio</button>
      </form>
      {rules.map((r) => (
        <div key={r.id} className="row between">
          <span>{r.account_name} <IconChevronRight size={13} className="icon-inline-sm" /> {r.goal_name} · {r.active ? 'activo' : 'en pausa'}</span>
          <span>
            <button className="small" onClick={async () => { await put(`/api/roundup/${r.id}`, { active: !r.active }); load(); }}>{r.active ? 'Pausar' : 'Reanudar'}</button>{' '}
            <button className="small" onClick={async () => { await del(`/api/roundup/${r.id}`); load(); }}>Borrar</button>
          </span>
        </div>
      ))}
      {!d.goals.length && <p>Crea primero una meta para activar el redondeo.</p>}
    </div>
  );
}

// ---------- 5. Retos y rachas ----------
export function Challenges({ d }) {
  const [list, setList] = useState([]);
  const [progress, setProgress] = useState({});
  const [streak, setStreak] = useState(null);
  const [kind, setKind] = useState('weekly_savings');
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('');
  const [end, setEnd] = useState('');
  async function load() {
    const ch = await get('/api/challenges').catch(() => []);
    setList(ch);
    const p = {};
    for (const c of ch) p[c.id] = await get(`/api/challenges/${c.id}/progress`).catch(() => null);
    setProgress(p);
    setStreak(await get('/api/streaks').catch(() => null));
  }
  useEffect(() => { load(); }, []);
  return (
    <div>
      {streak && (
        <div className="card streak-card">
          <span><IconFlame size={18} className="icon-inline-sm" /> Racha sin gasto innecesario</span>
          <strong>{streak.current_streak} días</strong>
          <small>Récord: {streak.longest_streak} días · Sin gastar en ocio, restaurantes ni compras.</small>
        </div>
      )}
      <form className="card form" onSubmit={async (e) => { e.preventDefault(); await post('/api/challenges', { kind, title, target_amount_cents: eurToCents(target || '0'), end_date: end }); setTitle(''); setTarget(''); load(); }}>
        <h3>Nuevo reto</h3>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo de reto">
          <option value="weekly_savings">Ahorrar una cantidad esta semana</option>
          <option value="monthly_budget">No pasarme del presupuesto del mes</option>
          <option value="no_unnecessary_week">Una semana sin gasto innecesario</option>
        </select>
        <input placeholder="Título (ej. Ahorrar 50 € esta semana)" value={title} onChange={(e) => setTitle(e.target.value)} required />
        {kind !== 'no_unnecessary_week' && <input inputMode="decimal" placeholder="Objetivo en €" value={target} onChange={(e) => setTarget(e.target.value)} />}
        <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} required />
        <button type="submit">Crear reto</button>
      </form>
      {list.map((c) => {
        const p = progress[c.id];
        const pct = p && p.target > 0 ? Math.min(100, Math.round((p.progress / p.target) * 100)) : p ? Math.min(100, p.progress * 10) : 0;
        return (
          <div key={c.id} className="card">
            <div className="row between"><strong><IconTrophy size={16} className="icon-inline-sm" /> {c.title}</strong><span>{c.status === 'active' ? 'En curso' : c.status === 'won' ? (<><IconCheck size={14} className="icon-inline-sm" /> Conseguido</>) : 'No conseguido'}</span></div>
            {p && <p><small>{p.detail} Progreso: {c.kind === 'no_unnecessary_week' ? `${p.progress} días limpios` : centsToEur(p.progress)} {p.target > 0 && `de ${centsToEur(p.target)}`}.</small></p>}
            <div className="progress gold"><div style={{ width: `${pct}%` }} /></div>
            {c.status === 'active' && (
              <div className="row">
                <button className="small" onClick={async () => { await put(`/api/challenges/${c.id}`, { status: 'won' }); load(); }}><IconCheck size={13} className="icon-inline-sm" /> Lo conseguí</button>
                <button className="small" onClick={async () => { await put(`/api/challenges/${c.id}`, { status: 'lost' }); load(); }}>No lo conseguí</button>
              </div>
            )}
          </div>
        );
      })}
      {list.length === 0 && <p>No hay retos todavía. Crea el primero arriba.</p>}
    </div>
  );
}

// ---------- 6. "¿Me lo puedo permitir?" ----------
export function AffordabilityBox({ d }) {
  const [amount, setAmount] = useState('');
  const [concept, setConcept] = useState('');
  const [result, setResult] = useState(null);
  async function ask() {
    const r = await get(`/api/affordability?amount_cents=${eurToCents(amount)}&concept=${encodeURIComponent(concept || 'eso')}`).catch((e) => ({ error: e.message }));
    setResult(r.error ? { error: r.error } : r);
  }
  return (
    <div className="card">
      <h3><IconHelp size={19} className="icon-inline" /> ¿Me lo puedo permitir?</h3>
      <div className="row">
        <input inputMode="decimal" placeholder="¿Cuánto cuesta? €" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input placeholder="¿En qué? (ej. auriculares)" value={concept} onChange={(e) => setConcept(e.target.value)} />
        <button onClick={ask} disabled={!amount}>Preguntar</button>
      </div>
      {result && !result.error && (
        <div>
          <p><strong className={result.verdict === 'si' ? 'green' : result.verdict === 'con_cuidado' ? 'amber-text' : 'red'}>
            {result.verdict === 'si' ? <IconCheck size={18} className="icon-inline-sm" /> : result.verdict === 'con_cuidado' ? <IconAlert size={18} className="icon-inline-sm" /> : <IconX size={18} className="icon-inline-sm" />}
            {' '}{result.verdict === 'si' ? 'Sí' : result.verdict === 'con_cuidado' ? 'Sí, pero justo' : 'Mejor no'}:
          </strong> {result.verdict_text}</p>
          {result.reasons.map((r, i) => <p key={i}><small>· {r}</small></p>)}
          <p><small>Disponible tras fijos y metas: {centsToEur(result.available_cents)}.</small></p>
        </div>
      )}
      {result?.error && <p className="error">{result.error}</p>}
      <p><small>También puedes preguntárselo al asistente hablando: "¿Me puedo permitir unos auriculares de 120 euros?"</small></p>
    </div>
  );
}

// ---------- 7. Predicción de fin de mes y avisos ----------
export function ForecastAndAlerts({ d }) {
  const [forecast, setForecast] = useState(null);
  const [alerts, setAlerts] = useState([]);
  useEffect(() => {
    get('/api/forecast').then(setForecast).catch(() => {});
    get('/api/alerts').then(setAlerts).catch(() => {});
  }, [d.month, d.txs]);
  if (!forecast) return null;
  return (
    <div>
      <div className="card">
        <div className="row between"><strong><IconTrendingUp size={17} className="icon-inline-sm" /> Fin de mes (día {forecast.day} de {forecast.days_in_month})</strong><span>{centsToEur(forecast.projected_cents)} previstos</span></div>
        <small>Ritmo actual: {centsToEur(forecast.daily_cents)} / día · Gastado: {centsToEur(forecast.expense_cents)} · Ingresado: {centsToEur(forecast.income_cents)}</small>
        {forecast.alerts.map((a, i) => <p key={i} className="error"><IconAlert size={15} className="icon-inline-sm" /> {a}</p>)}
      </div>
      {alerts.map((a, i) => (
        <div key={i} className="card"><strong>{a.title}</strong><p><small>{a.body}</small></p></div>
      ))}
    </div>
  );
}

// ---------- 8. Movimientos del banco (archivo CSV) ----------
// Vive en Ajustes > Avanzado, fuera de la navegación principal: es una
// tarea de una vez, no de cada día. Sin selector de archivo visible:
// un botón grande con palabras dispara el input oculto. Lenguaje llano:
// "qué columna es cada cosa" y "Guardar". Nada se guarda hasta pulsar Guardar.
export function CsvImport({ d }) {
  const [cols, setCols] = useState([]);
  const [rows, setRows] = useState([]);
  const [map, setMap] = useState({ date: 0, concept: 1, amount: 2 });
  const [msg, setMsg] = useState('');
  const [msgKind, setMsgKind] = useState('');
  const [fileName, setFileName] = useState('');
  const fileRef = useRef(null);
  function parseCsv(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const delim = lines[0].includes(';') ? ';' : ',';
    const parsed = lines.map((l) => l.split(delim).map((x) => x.replace(/^"|"$/g, '').trim()));
    const header = parsed[0];
    const looksHeader = /fecha|date|concepto|importe|amount/i.test(header.join(' '));
    setCols(header);
    setRows(looksHeader ? parsed.slice(1) : parsed);
    const idx = (re) => header.findIndex((h) => re.test(h));
    setMap({ date: Math.max(0, idx(/fecha|date/i)), concept: Math.max(0, idx(/concepto|description|descripcion/i)), amount: Math.max(0, idx(/importe|amount|total/i)) });
    setMsg(`${parsed.length} filas leídas. Comprueba qué columna es cada cosa y pulsa Guardar.`);
  }
  function onFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    const r = new FileReader();
    r.onload = () => parseCsv(String(r.result));
    r.readAsText(f);
    e.target.value = '';
  }
  async function doImport() {
    const data = rows.map((r) => ({
      date: (r[map.date] || '').slice(0, 10),
      concept: r[map.concept] || 'Importado',
      amount_cents: eurToCents(String(r[map.amount] || '0').replace(/\./g, '').replace(',', '.')),
    })).filter((r) => r.date && r.concept);
    const res = await post('/api/import', { filename: fileName, rows: data }).catch((e) => ({ error: e.message }));
    if (res.error) { setMsg(res.error); setMsgKind('error'); }
    else { setMsg(`Guardados ${res.imported} movimientos (${res.skipped} saltados).`); setMsgKind('ok'); setRows([]); d.load(); }
  }
  return (
    <div className="card">
      <h3><IconDownload size={19} className="icon-inline" /> Tus movimientos del banco</h3>
      <p><small>Si tu banco te da un archivo con tus movimientos (CSV), súbelo aquí y la app los apunta por ti.</small></p>
      <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={onFile} className="file-hidden" aria-hidden="true" tabIndex={-1} />
      {rows.length === 0 && (
        <button className="primary-big" onClick={() => fileRef.current?.click()}>Elegir el archivo del banco</button>
      )}
      {rows.length > 0 && (
        <div>
          <p><small>¿Qué columna es cada cosa?</small></p>
          <div className="row">
            <label>Fecha <select value={map.date} onChange={(e) => setMap({ ...map, date: Number(e.target.value) })}>{cols.map((c, i) => <option key={i} value={i}>{c}</option>)}</select></label>
            <label>Concepto <select value={map.concept} onChange={(e) => setMap({ ...map, concept: Number(e.target.value) })}>{cols.map((c, i) => <option key={i} value={i}>{c}</option>)}</select></label>
            <label>Importe <select value={map.amount} onChange={(e) => setMap({ ...map, amount: Number(e.target.value) })}>{cols.map((c, i) => <option key={i} value={i}>{c}</option>)}</select></label>
          </div>
          <p><small>Vista previa (primeras 5 filas):</small></p>
          {rows.slice(0, 5).map((r, i) => (
            <p key={i}><small>{r[map.date]} · {r[map.concept]} · {r[map.amount]} €</small></p>
          ))}
          <button onClick={doImport}>Guardar {rows.length} movimientos</button>
        </div>
      )}
      {msg && <p className={msgKind === 'error' ? 'error-text' : msgKind === 'ok' ? 'green' : ''}>{msg}</p>}
      <p><small>Los importes negativos se guardan como gastos. Revisa siempre la vista previa: nada se guarda hasta pulsar Guardar.</small></p>
    </div>
  );
}

// ---------- 4. Cofre compartido (por meta) ----------
export function SharedGoal({ d, goal }) {
  const [members, setMembers] = useState([]);
  const [code, setCode] = useState(goal.share_code || '');
  const [name, setName] = useState('');
  const [byPerson, setByPerson] = useState([]);
  async function load() {
    setMembers(await get(`/api/goals/${goal.id}/members`).catch(() => []));
    const sc = goal.share_code || code;
    if (goal.shared && sc) {
      const pub = await get(`/api/goals/shared/${sc}`).catch(() => null);
      if (pub) setByPerson(pub.by_person || []);
    }
  }
  useEffect(() => { load(); }, [goal.id, goal.share_code]);
  if (!goal.shared) {
    return <button className="small" onClick={async () => { const g = await post(`/api/goals/${goal.id}/share`, {}); setCode(g.share_code); d.load(); }}><IconLink size={14} className="icon-inline-sm" /> Compartir este cofre</button>;
  }
  return (
    <div style={{ marginTop: 8 }}>
      <p><small><IconLink size={14} className="icon-inline-sm" /> Cofre compartido · código: <strong>{code}</strong> (cualquiera con el código puede ver el progreso).</small></p>
      {byPerson.map((p, i) => <p key={i}><small>· {p.who}: {centsToEur(p.total)}</small></p>)}
      <div className="row">
        <input placeholder="Nombre de la persona (ej. Alba)" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="small" onClick={async () => { if (!name.trim()) return; await post(`/api/goals/${goal.id}/members`, { display_name: name.trim() }); setName(''); load(); }}>Añadir persona</button>
      </div>
      {members.map((m) => <p key={m.id}><small><IconUser size={14} className="icon-inline-sm" /> {m.display_name}{m.email ? ` (${m.email})` : ''}</small></p>)}
    </div>
  );
}
