// Cuestionario de iniciación: se abre la primera vez (registro nuevo o
// cuenta vacía) y deja la app útil desde el minuto uno. Una pregunta
// por pantalla, siempre con salida ("Saltar" y "Lo configuro luego").
// Bienvenida + 6 preguntas + resumen:
//   1. ¿Cuánto dinero tienes ahora mismo? (saldo inicial)
//   2. ¿Tienes un salario o ingreso cada mes? (ingreso recurrente)
//   3. ¿Pagas alquiler o hipoteca? (gasto fijo recurrente)
//   4. ¿Qué más pagas cada mes? (recibos, suscripciones, otros fijos)
//   5. ¿Para qué quieres ahorrar primero? (primera meta, con calculadora)
//   6. ¿Quieres guardar el cambio automáticamente? (redondeo a la meta)
// Cada respuesta guarda en el servidor al momento y el progreso se
// guarda en el dispositivo: si se cierra a mitad, al volver aparece
// donde se quedó. Volver atrás y cambiar una respuesta sustituye lo
// creado antes (sin duplicados).
import React, { useEffect, useRef, useState } from 'react';
import { put, post, del, eurToCents, centsToEur } from './api.js';
import { availableToSpend } from './local.js';
import {
  IconCheck, IconTarget, IconWallet, IconRefresh, IconBriefcase,
  IconHome, IconBulb, IconCoin, IconChevronRight,
} from './icons.jsx';

const GOAL_SUGGESTIONS = ['Viaje', 'Fondo de emergencia', 'Coche', 'Casa', 'Regalo'];
const TARGET_SUGGESTIONS = [100, 300, 600, 1000];
const TOTAL_STEPS = 6;
const PROGRESS_KEY = 'cofre_onb_progress';

// Próxima vez que cae ese día del mes, sin contar hoy: si el salario o
// el recibo es hoy, lo normal es que ya esté en el saldo que la
// persona acaba de decir, así que se programa para el mes que viene.
// El día se limita a 28 para que ningún mes se salte el movimiento.
function nextOccurrence(day) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let candidate = new Date(now.getFullYear(), now.getMonth(), day);
  if (candidate <= today) candidate = new Date(now.getFullYear(), now.getMonth() + 1, day);
  const pad = (n) => String(n).padStart(2, '0');
  return `${candidate.getFullYear()}-${pad(candidate.getMonth() + 1)}-${pad(candidate.getDate())}`;
}

function readProgress() {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null'); } catch { return null; }
}

// Selector de día del mes: chips con los días habituales y campo para
// otro día (1-28, para que ningún mes se salte el movimiento).
function DayPicker({ value, onChange, label, options }) {
  return (
    <>
      <span className="field-label" id={`day-${label}`}>{label}</span>
      <div className="onb-chips" role="group" aria-labelledby={`day-${label}`}>
        {options.map((day) => (
          <button key={day} type="button" className={`onb-chip${value === day ? ' active' : ''}`} onClick={() => onChange(day)}>
            El día {day}
          </button>
        ))}
      </div>
      <label className="field-label" htmlFor={`day-input-${label}`}>Otro día (del 1 al 28)</label>
      <input
        id={`day-input-${label}`} inputMode="numeric" placeholder="Ej. 10"
        value={options.includes(value) ? '' : (value || '')}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
    </>
  );
}

// Fila inferior: atrás a la izquierda, salida siempre a la derecha.
function NavRow({ backTarget, onBack, onDismiss }) {
  return (
    <div className="onb-nav">
      {backTarget !== null
        ? <button type="button" className="link" onClick={() => onBack(backTarget)}>‹ Atrás</button>
        : <span />}
      <button type="button" className="link" onClick={onDismiss}>Lo configuro luego</button>
    </div>
  );
}

export default function Onboarding({ d, onDone }) {
  const [step, setStep] = useState('welcome');
  const [dir, setDir] = useState(1); // 1 adelante, -1 atrás (dirección de la animación)
  const [resumed, setResumed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Lo creado en el servidor durante el cuestionario, para poder
  // sustituirlo si la persona vuelve atrás y cambia su respuesta.
  const [created, setCreated] = useState({ salary: null, rent: null, bills: [], goal: null, roundup: null });
  // Respuestas que el resumen necesita recordar.
  const [data, setData] = useState({ salaryCents: 0, salaryDay: null, roundup: null });
  const reconciled = useRef(false);

  // Respuestas de cada pantalla.
  const [balance, setBalance] = useState('');
  const [hasSalary, setHasSalary] = useState(null);
  const [salary, setSalary] = useState('');
  const [salaryDay, setSalaryDay] = useState(28);
  const [hasRent, setHasRent] = useState(null);
  const [rentConcept, setRentConcept] = useState('Alquiler');
  const [rent, setRent] = useState('');
  const [rentDay, setRentDay] = useState(1);
  const [bills, setBills] = useState('');
  const [subs, setSubs] = useState('');
  const [otherFixed, setOtherFixed] = useState('');
  const [billsDay, setBillsDay] = useState(1);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalPicked, setGoalPicked] = useState('');
  const [targetPicked, setTargetPicked] = useState(null);

  const account = (d.accounts || [])[0];

  // Al abrir, si había un cuestionario a medias en esta cuenta, se
  // retoma donde se quedó (con lo ya creado y respondido).
  useEffect(() => {
    if (reconciled.current || !account?.id) return;
    reconciled.current = true;
    const p = readProgress();
    if (p && p.accountId === account.id && p.step && p.step !== 'welcome' && p.step !== 'done') {
      setCreated(p.created || { salary: null, rent: null, bills: [], goal: null, roundup: null });
      setData(p.data || { salaryCents: 0, salaryDay: null, roundup: null });
      setStep(p.step);
      setResumed(true);
    }
  }, [account?.id]);

  // Guardar el progreso en cada avance para poder reanudar. La primera
  // pasada no escribe: aún no se ha aplicado el progreso reanudado.
  const persistReady = useRef(false);
  useEffect(() => {
    if (!reconciled.current || !account?.id) return;
    if (!persistReady.current) { persistReady.current = true; return; }
    try {
      if (step === 'done') localStorage.removeItem(PROGRESS_KEY);
      else localStorage.setItem(PROGRESS_KEY, JSON.stringify({ accountId: account.id, step, created, data }));
    } catch { /* sin almacenamiento */ }
  }, [step, created, data, account?.id]);

  function go(next) {
    setError('');
    setDir(typeof next === 'number' && typeof step === 'number' && next < step ? -1 : next === 'welcome' ? -1 : 1);
    setStep(next);
    window.scrollTo({ top: 0 });
  }
  function finish() {
    try {
      localStorage.setItem('cofre_onboarding_done', '1');
      localStorage.removeItem(PROGRESS_KEY);
    } catch { /* sin almacenamiento */ }
    onDone();
  }
  function categoryId(names, kind) {
    const cat = (d.cats || []).find((c) => names.includes(c.name) && (!kind || c.kind === kind));
    return cat ? cat.id : null;
  }
  // Borra lo creado antes en un paso si se vuelve a guardar (sin duplicados).
  async function replaceRule(oldId) {
    if (oldId) { try { await del(`/api/recurring/${oldId}`); } catch { /* ya no estaba */ } }
  }

  // --- Paso 1: saldo inicial ---
  async function saveBalance(e) {
    e.preventDefault();
    setError('');
    if (!account) { setError('Aún estoy cargando tu cuenta. Espera un segundo.'); return; }
    if (String(balance).trim() === '') { setError('Escribe cuánto dinero tienes ahora, o pulsa "Saltar este paso".'); return; }
    const cents = eurToCents(balance);
    if (!(cents >= 0)) { setError('Escribe una cantidad válida, o pulsa "Saltar este paso".'); return; }
    setBusy(true);
    try {
      await put(`/api/accounts/${account.id}`, { initial_balance_cents: cents });
      await d.load();
      go(2);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  // --- Paso 2: salario o ingreso mensual ---
  async function saveSalary(e) {
    e.preventDefault();
    setError('');
    const cents = eurToCents(salary);
    if (!(cents > 0)) { setError('Escribe cuánto cobras cada mes, o pulsa "No" si no tienes un ingreso fijo.'); return; }
    if (!(salaryDay >= 1 && salaryDay <= 28)) { setError('Elige el día que cobras, entre el 1 y el 28. Si cobras a fin de mes, elige el 28.'); return; }
    setBusy(true);
    try {
      await replaceRule(created.salary);
      const rule = await post('/api/recurring', {
        concept: 'Salario', amount_cents: cents, type: 'income', frequency: 'monthly',
        day_of_month: salaryDay, next_run: nextOccurrence(salaryDay),
        account_id: account?.id || null, category_id: categoryId(['Nómina', 'Salario', 'Ingresos'], 'income'),
      });
      setCreated((c) => ({ ...c, salary: rule.id }));
      setData((v) => ({ ...v, salaryCents: cents, salaryDay }));
      await d.load();
      go(3);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function noSalary() {
    // Si antes dijo que sí y vuelve atrás para decir que no, se borra
    // el ingreso creado: la última respuesta es la que vale.
    if (created.salary) {
      setBusy(true);
      await replaceRule(created.salary);
      setCreated((c) => ({ ...c, salary: null }));
      await d.load();
      setBusy(false);
    }
    setHasSalary(false);
    setData((v) => ({ ...v, salaryCents: 0, salaryDay: null }));
    go(3);
  }

  // --- Paso 3: alquiler o hipoteca ---
  async function saveRent(e) {
    e.preventDefault();
    setError('');
    const cents = eurToCents(rent);
    if (!(cents > 0)) { setError('Escribe cuánto pagas al mes, o pulsa "No" si no pagas alquiler ni hipoteca.'); return; }
    if (!(rentDay >= 1 && rentDay <= 28)) { setError('Elige el día que se paga, entre el 1 y el 28.'); return; }
    setBusy(true);
    try {
      await replaceRule(created.rent);
      const rule = await post('/api/recurring', {
        concept: rentConcept, amount_cents: cents, type: 'expense', frequency: 'monthly',
        day_of_month: rentDay, next_run: nextOccurrence(rentDay),
        account_id: account?.id || null, category_id: categoryId(['Vivienda'], 'expense'),
      });
      setCreated((c) => ({ ...c, rent: rule.id }));
      await d.load();
      go(4);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function noRent() {
    if (created.rent) {
      setBusy(true);
      await replaceRule(created.rent);
      setCreated((c) => ({ ...c, rent: null }));
      await d.load();
      setBusy(false);
    }
    setHasRent(false);
    go(4);
  }

  // --- Paso 4: recibos, suscripciones y otros fijos ---
  async function saveBills(e) {
    e.preventDefault();
    setError('');
    if (!(billsDay >= 1 && billsDay <= 28)) { setError('Elige el día que se cobran, entre el 1 y el 28.'); return; }
    const items = [
      { concept: 'Luz, agua e internet', cents: eurToCents(bills || '0'), cats: ['Vivienda', 'Recibos'] },
      { concept: 'Suscripciones', cents: eurToCents(subs || '0'), cats: ['Ocio', 'Suscripciones'] },
      { concept: 'Otros gastos fijos', cents: eurToCents(otherFixed || '0'), cats: [] },
    ].filter((i) => i.cents > 0);
    setBusy(true);
    try {
      for (const oldId of created.bills || []) await replaceRule(oldId);
      const ids = [];
      for (const item of items) {
        const rule = await post('/api/recurring', {
          concept: item.concept, amount_cents: item.cents, type: 'expense', frequency: 'monthly',
          day_of_month: billsDay, next_run: nextOccurrence(billsDay),
          account_id: account?.id || null, category_id: categoryId(item.cats, 'expense'),
        });
        ids.push(rule.id);
      }
      setCreated((c) => ({ ...c, bills: ids }));
      await d.load();
      go(5);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  // --- Paso 5: primera meta ---
  const monthlySave = data.salaryCents >= 50000
    ? Math.max(2000, Math.round((data.salaryCents * 0.1) / 1000) * 1000)
    : 5000;
  const goalTargetCents = eurToCents(goalTarget || '0');
  const monthsToGoal = goalTargetCents > 0
    ? Math.max(1, Math.ceil(goalTargetCents / monthlySave))
    : null;

  async function saveGoal(e) {
    e.preventDefault();
    setError('');
    const name = (goalName || '').trim();
    if (!name) { setError('Escribe para qué quieres ahorrar, o pulsa "Saltar este paso".'); return; }
    if (!(goalTargetCents > 0)) { setError('Escribe cuánto quieres ahorrar, o pulsa "Saltar este paso".'); return; }
    setBusy(true);
    try {
      if (created.goal) { try { await del(`/api/goals/${created.goal}`); } catch { /* ya no estaba */ } }
      const goal = await post('/api/goals', { name, target_amount_cents: goalTargetCents });
      setCreated((c) => ({ ...c, goal: goal.id }));
      // Si el redondeo ya apuntaba a la meta anterior, se reapunta a la
      // nueva (al borrar la antigua, su regla se borra en cascada).
      if (created.roundup && account) {
        const rule = await post('/api/roundup', { account_id: account.id, goal_id: goal.id });
        setCreated((c) => ({ ...c, roundup: rule.id }));
      }
      await d.load();
      go(6);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  // --- Paso 6: guardar el cambio (redondeo) ---
  const goal = (d.goals || []).find((g) => g.id === created.goal) || (d.goals || [])[0];

  async function saveRoundup() {
    setError('');
    if (!account) { setError('Aún estoy cargando tu cuenta. Espera un segundo.'); return; }
    setBusy(true);
    try {
      let goalId = goal?.id;
      if (!goalId) {
        const createdGoal = await post('/api/goals', { name: 'Mi primer cofre', target_amount_cents: 30000 });
        goalId = createdGoal.id;
        setCreated((c) => ({ ...c, goal: goalId }));
      }
      const rule = await post('/api/roundup', { account_id: account.id, goal_id: goalId });
      setCreated((c) => ({ ...c, roundup: rule.id }));
      setData((v) => ({ ...v, roundup: true }));
      await d.load();
      go('done');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function noRoundup() {
    if (created.roundup) {
      setBusy(true);
      try { await del(`/api/roundup/${created.roundup}`); } catch { /* ya no estaba */ }
      setCreated((c) => ({ ...c, roundup: null }));
      setBusy(false);
    }
    setData((v) => ({ ...v, roundup: false }));
    go('done');
  }

  // --- Resumen ---
  const avail = availableToSpend(d);
  const monthlyIncome = (d.recurring || [])
    .filter((r) => r.type === 'income' && r.frequency === 'monthly' && r.active !== false)
    .reduce((s, r) => s + Number(r.amount_cents || 0), 0);
  const monthlyFixed = (d.recurring || [])
    .filter((r) => r.type === 'expense' && r.frequency === 'monthly' && r.active !== false)
    .reduce((s, r) => s + Number(r.amount_cents || 0), 0);

  const backTarget = step === 1 ? 'welcome' : typeof step === 'number' ? step - 1 : null;
  const skipTarget = typeof step === 'number' ? (step < TOTAL_STEPS ? step + 1 : 'done') : null;
  const nav = <NavRow backTarget={backTarget} onBack={go} onDismiss={finish} />;

  return (
    <div className="onb">
      {typeof step === 'number' && (
        <div className="onb-dots" aria-label={`Paso ${step} de ${TOTAL_STEPS}`}>
          {Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1).map((n) => (
            <span key={n} className={n === step ? 'on' : n < step ? 'done' : ''} />
          ))}
          <span className="onb-step">Paso {step} de {TOTAL_STEPS}</span>
        </div>
      )}
      {resumed && step !== 'done' && step !== 'welcome' && (
        <p className="onb-resume">Te quedaste aquí: sigue donde lo dejaste.</p>
      )}

      <div key={String(step)} className={`onb-screen${dir < 0 ? ' back' : ''}`}>
        {step === 'welcome' && (
          <div>
            <img className="onb-logo" src="/cofre-logo.png" alt="Cofre" />
            <h2 className="onb-q">Vamos a dejar tu Cofre listo en un minuto</h2>
            <p className="onb-help">
              Te haré unas preguntas sencillas: cuánto dinero tienes, si cobras un salario,
              qué pagas cada mes y para qué quieres ahorrar. Con eso, Cofre sabrá cuánto
              te queda para gastar sin que tengas que apuntarlo todo.
            </p>
            <p className="onb-help">Puedes saltar lo que quieras y cambiarlo cuando quieras.</p>
            <button type="button" className="primary-big" onClick={() => go(1)}>
              Empezar <IconChevronRight size={20} className="icon-inline" />
            </button>
            <button type="button" className="link onb-center-link" onClick={finish}>Lo configuro luego</button>
          </div>
        )}

        {step === 1 && (
          <form onSubmit={saveBalance}>
            <h2 className="onb-q">¿Cuánto dinero tienes ahora mismo?</h2>
            <p className="onb-help">Es lo que tienes en el banco ahora. Con esto calculo cuánto te queda para gastar. Puedes cambiarlo cuando quieras.</p>
            <label className="field-label" htmlFor="onb-balance">Tu dinero ahora</label>
            <div className="amount-row">
              <input id="onb-balance" inputMode="decimal" placeholder="0,00" value={balance} onChange={(e) => setBalance(e.target.value)} autoFocus />
              <span className="currency">€</span>
            </div>
            {error && <p className="error">{error}</p>}
            <button type="submit" className="primary-big" disabled={busy}>{busy ? 'Guardando…' : 'Guardar y seguir'}</button>
            <button type="button" className="link onb-center-link" onClick={() => go(skipTarget)}>Saltar este paso</button>
            {nav}
          </form>
        )}

        {step === 2 && (
          <form onSubmit={saveSalary}>
            <h2 className="onb-q"><IconBriefcase size={26} className="icon-inline" /> ¿Tienes un salario o ingreso cada mes?</h2>
            <p className="onb-help">Si cobras cada mes, Cofre lo sumará solo el día que digas y sabrá cuánto te queda de verdad.</p>
            <div className="onb-choice">
              <button type="button" className={hasSalary === true ? 'active' : ''} onClick={() => setHasSalary(true)}>Sí, cobro cada mes</button>
              <button type="button" onClick={noSalary} disabled={busy}>No</button>
            </div>
            {hasSalary && (
              <div className="onb-reveal">
                <label className="field-label" htmlFor="onb-salary">¿Cuánto cobras al mes?</label>
                <div className="amount-row">
                  <input id="onb-salary" inputMode="decimal" placeholder="0,00" value={salary} onChange={(e) => setSalary(e.target.value)} autoFocus />
                  <span className="currency">€</span>
                </div>
                <DayPicker label="¿Qué día cobras?" value={salaryDay} onChange={setSalaryDay} options={[1, 15, 25, 28]} />
                <p><small>Si cobras a fin de mes, elige el 28.</small></p>
                {error && <p className="error">{error}</p>}
                <button type="submit" className="primary-big" disabled={busy}>{busy ? 'Guardando…' : 'Guardar y seguir'}</button>
              </div>
            )}
            <button type="button" className="link onb-center-link" onClick={() => go(skipTarget)}>Saltar este paso</button>
            {nav}
          </form>
        )}

        {step === 3 && (
          <form onSubmit={saveRent}>
            <h2 className="onb-q"><IconHome size={26} className="icon-inline" /> ¿Pagas alquiler o hipoteca?</h2>
            <p className="onb-help">Es el gasto fijo más importante: con él sé cuánto te queda libre cada mes.</p>
            <div className="onb-choice">
              <button type="button" className={hasRent === true ? 'active' : ''} onClick={() => setHasRent(true)}>Sí</button>
              <button type="button" onClick={noRent} disabled={busy}>No</button>
            </div>
            {hasRent && (
              <div className="onb-reveal">
                <span className="field-label">¿Es alquiler o hipoteca?</span>
                <div className="onb-chips">
                  {['Alquiler', 'Hipoteca'].map((c) => (
                    <button key={c} type="button" className={`onb-chip${rentConcept === c ? ' active' : ''}`} onClick={() => setRentConcept(c)}>{c}</button>
                  ))}
                </div>
                <label className="field-label" htmlFor="onb-rent">¿Cuánto pagas al mes?</label>
                <div className="amount-row">
                  <input id="onb-rent" inputMode="decimal" placeholder="0,00" value={rent} onChange={(e) => setRent(e.target.value)} autoFocus />
                  <span className="currency">€</span>
                </div>
                <DayPicker label="¿Qué día se paga?" value={rentDay} onChange={setRentDay} options={[1, 5, 10, 15]} />
                {error && <p className="error">{error}</p>}
                <button type="submit" className="primary-big" disabled={busy}>{busy ? 'Guardando…' : 'Guardar y seguir'}</button>
              </div>
            )}
            <button type="button" className="link onb-center-link" onClick={() => go(skipTarget)}>Saltar este paso</button>
            {nav}
          </form>
        )}

        {step === 4 && (
          <form onSubmit={saveBills}>
            <h2 className="onb-q"><IconBulb size={26} className="icon-inline" /> ¿Qué más pagas cada mes?</h2>
            <p className="onb-help">Recibos y suscripciones que se cobran solos. Deja en 0 lo que no tengas. Puedes cambiarlo luego en Pagos fijos.</p>
            <label className="field-label" htmlFor="onb-bills">Luz, agua e internet al mes</label>
            <div className="amount-row">
              <input id="onb-bills" inputMode="decimal" placeholder="0,00" value={bills} onChange={(e) => setBills(e.target.value)} />
              <span className="currency">€</span>
            </div>
            <label className="field-label" htmlFor="onb-subs">Suscripciones al mes</label>
            <div className="amount-row">
              <input id="onb-subs" inputMode="decimal" placeholder="0,00" value={subs} onChange={(e) => setSubs(e.target.value)} />
              <span className="currency">€</span>
            </div>
            <p><small>Ejemplos: Netflix, Spotify, gimnasio, móvil.</small></p>
            <label className="field-label" htmlFor="onb-other">Otros gastos fijos al mes</label>
            <div className="amount-row">
              <input id="onb-other" inputMode="decimal" placeholder="0,00" value={otherFixed} onChange={(e) => setOtherFixed(e.target.value)} />
              <span className="currency">€</span>
            </div>
            <DayPicker label="¿Qué día se cobran, más o menos?" value={billsDay} onChange={setBillsDay} options={[1, 5, 15, 25]} />
            {error && <p className="error">{error}</p>}
            <button type="submit" className="primary-big" disabled={busy}>{busy ? 'Guardando…' : 'Guardar y seguir'}</button>
            <button type="button" className="link onb-center-link" onClick={() => go(skipTarget)}>Saltar este paso</button>
            {nav}
          </form>
        )}

        {step === 5 && (
          <form onSubmit={saveGoal}>
            <h2 className="onb-q"><IconTarget size={26} className="icon-inline" /> ¿Para qué quieres ahorrar primero?</h2>
            <p className="onb-help">Tu primer cofre: un sobre con nombre para una meta. Puedes crear más después, o ninguno.</p>
            <div className="onb-chips">
              {GOAL_SUGGESTIONS.map((g) => (
                <button key={g} type="button" className={`onb-chip${goalPicked === g ? ' active' : ''}`} onClick={() => { setGoalPicked(g); setGoalName(g); }}>
                  <IconTarget size={16} className="icon-inline-sm" /> {g}
                </button>
              ))}
            </div>
            <label className="field-label" htmlFor="onb-goal-name">Nombre de tu meta</label>
            <input id="onb-goal-name" placeholder="Ej. Viaje a Roma" value={goalName} onChange={(e) => { setGoalName(e.target.value); setGoalPicked(''); }} />
            <label className="field-label" htmlFor="onb-goal-target">¿Cuánto quieres ahorrar?</label>
            <div className="onb-chips">
              {TARGET_SUGGESTIONS.map((t) => (
                <button key={t} type="button" className={`onb-chip${targetPicked === t ? ' active' : ''}`} onClick={() => { setTargetPicked(t); setGoalTarget(String(t)); }}>{t} €</button>
              ))}
            </div>
            <div className="amount-row">
              <input id="onb-goal-target" inputMode="decimal" placeholder="0,00" value={goalTarget} onChange={(e) => { setGoalTarget(e.target.value); setTargetPicked(null); }} />
              <span className="currency">€</span>
            </div>
            {monthsToGoal && (
              <p><small>
                Apartando {centsToEur(monthlySave)} al mes
                {data.salaryCents >= 50000 ? ' (el 10 % de tu salario)' : ''},
                lo tienes en {monthsToGoal} {monthsToGoal === 1 ? 'mes' : 'meses'}.
              </small></p>
            )}
            {error && <p className="error">{error}</p>}
            <button type="submit" className="primary-big" disabled={busy}>{busy ? 'Guardando…' : 'Crear mi meta'}</button>
            <button type="button" className="link onb-center-link" onClick={() => go(skipTarget)}>Saltar este paso</button>
            {nav}
          </form>
        )}

        {step === 6 && (
          <div>
            <h2 className="onb-q"><IconCoin size={26} className="icon-inline" /> ¿Quieres guardar el cambio automáticamente?</h2>
            <p className="onb-help">
              Cada vez que apuntes un gasto, Cofre redondea al euro siguiente y guarda la
              diferencia {goal ? <>en tu meta «{goal.name}»</> : 'en tu cofre'}.
              Si gastas 2,70 €, 0,30 € van a tu cofre. Sin que tengas que pensar en ello.
            </p>
            {!goal && <p className="onb-help">Te creo un cofre para empezar y puedes cambiarlo luego.</p>}
            {error && <p className="error">{error}</p>}
            <button type="button" className="primary-big" disabled={busy} onClick={saveRoundup}>
              {busy ? 'Activando…' : 'Sí, guarda el cambio'}
            </button>
            <button type="button" className="onb-secondary" disabled={busy} onClick={noRoundup}>No, gracias</button>
            {nav}
          </div>
        )}

        {step === 'done' && (
          <div>
            <h2 className="onb-q"><IconCheck size={26} className="icon-inline" /> Tu Cofre está listo</h2>
            <p className="onb-help">Esto es lo que ha quedado configurado. Puedes cambiarlo todo cuando quieras.</p>
            <div className="card onb-summary">
              <p className="onb-hero-line">Te queda para gastar: {centsToEur(avail.available)}</p>
              <div className="onb-row">
                <IconWallet size={19} className="icon-inline-sm" />
                <span>Tu dinero ahora</span>
                <strong>{centsToEur(avail.balance)}</strong>
              </div>
              <div className="onb-row">
                <IconBriefcase size={19} className="icon-inline-sm" />
                <span>Ingreso cada mes</span>
                <strong>{monthlyIncome > 0 ? `${centsToEur(monthlyIncome)}${data.salaryDay ? ` · día ${data.salaryDay}` : ''}` : 'Sin ingreso fijo'}</strong>
              </div>
              <div className="onb-row">
                <IconRefresh size={19} className="icon-inline-sm" />
                <span>Gastos fijos al mes</span>
                <strong>{monthlyFixed > 0 ? centsToEur(monthlyFixed) : 'Ninguno'}</strong>
              </div>
              <div className="onb-row">
                <IconTarget size={19} className="icon-inline-sm" />
                <span>Tu primera meta</span>
                <strong>{goal ? `«${goal.name}» · ${centsToEur(goal.target_amount_cents)}` : 'Sin meta todavía'}</strong>
              </div>
              <div className="onb-row">
                <IconCoin size={19} className="icon-inline-sm" />
                <span>Guardar el cambio</span>
                <strong>{data.roundup ? 'Activado' : 'Desactivado'}</strong>
              </div>
            </div>
            <p className="onb-help">Apunta tu primer gasto y verás cómo cambia lo que te queda.</p>
            <button type="button" className="primary-big" onClick={finish}>Empezar</button>
          </div>
        )}
      </div>
    </div>
  );
}
