// Configuración inicial guiada tras el registro: 3 pasos como mucho,
// una sola pregunta por pantalla, siempre con salida ("Saltar").
// Cada paso guarda en el servidor al pulsar "Guardar y seguir": si el
// usuario cierra a mitad, al volver aparece donde lo dejó.
// Paso 1: cuánto dinero tiene ahora (saldo inicial de su cuenta).
// Paso 2: su primera meta (nombre + objetivo, con calculadora).
// Paso 3: sus gastos fijos del mes (alquiler + suscripciones).
import React, { useState } from 'react';
import { put, post, eurToCents, centsToEur } from './api.js';
import { availableToSpend } from './local.js';
import { IconCheck, IconTarget, IconWallet, IconRefresh } from './icons.jsx';

const GOAL_SUGGESTIONS = ['Viaje', 'Fondo de emergencia', 'Coche', 'Casa', 'Regalo'];
const TARGET_SUGGESTIONS = [100, 300, 600, 1000];

function firstIncompleteStep(d) {
  if (Number(d.summary?.balance_cents || 0) <= 0) return 1;
  if (!(d.goals || []).length) return 2;
  if (!(d.recurring || []).length) return 3;
  return 'done';
}

export default function Onboarding({ d, onDone }) {
  const [step, setStep] = useState(() => firstIncompleteStep(d));
  const [resumed] = useState(() => { const s = firstIncompleteStep(d); return typeof s === 'number' && s > 1; });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Paso 1: saldo inicial
  const [balance, setBalance] = useState('');
  // Paso 2: primera meta
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalPicked, setGoalPicked] = useState('');
  const [targetPicked, setTargetPicked] = useState(null);
  // Paso 3: fijos mensuales
  const [rent, setRent] = useState('');
  const [subs, setSubs] = useState('');

  const account = (d.accounts || [])[0];
  const monthsToGoal = goalTarget
    ? Math.max(1, Math.ceil(Number(String(goalTarget).replace(',', '.')) / 50))
    : null;

  function finish() {
    try { localStorage.setItem('cofre_onboarding_done', '1'); } catch { /* sin almacenamiento */ }
    onDone();
  }
  function skipStep() {
    if (step === 1) setStep(2);
    else if (step === 2) setStep(3);
    else setStep('done');
  }

  async function saveBalance(e) {
    e.preventDefault();
    setError('');
    if (!account) { setError('Aún estoy cargando tu cuenta. Espera un segundo.'); return; }
    const cents = eurToCents(balance);
    if (!(cents > 0)) { setError('Escribe cuánto dinero tienes ahora, o pulsa "Saltar este paso".'); return; }
    setBusy(true);
    try {
      await put(`/api/accounts/${account.id}`, { initial_balance_cents: cents });
      await d.load();
      setStep(2);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function saveGoal(e) {
    e.preventDefault();
    setError('');
    const name = (goalName || '').trim();
    const cents = eurToCents(goalTarget);
    if (!name) { setError('Escribe para qué quieres ahorrar, o pulsa "Lo hago luego".'); return; }
    if (!(cents > 0)) { setError('Escribe cuánto quieres ahorrar, o pulsa "Lo hago luego".'); return; }
    setBusy(true);
    try {
      await post('/api/goals', { name, target_amount_cents: cents });
      await d.load();
      setStep(3);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function saveFixed(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const rentCents = eurToCents(rent || '0');
      const subsCents = eurToCents(subs || '0');
      if (rentCents > 0) {
        await post('/api/recurring', { concept: 'Alquiler', amount_cents: rentCents, type: 'expense', frequency: 'monthly', day_of_month: 1, account_id: account?.id || null });
      }
      if (subsCents > 0) {
        await post('/api/recurring', { concept: 'Suscripciones', amount_cents: subsCents, type: 'expense', frequency: 'monthly', day_of_month: 1, account_id: account?.id || null });
      }
      await d.load();
      setStep('done');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const avail = availableToSpend(d);
  const goal = (d.goals || [])[0];
  const fixed = (d.recurring || []).filter((r) => r.type === 'expense').reduce((s, r) => s + Number(r.amount_cents || 0), 0);

  return (
    <div className="onb">
      {step !== 'done' && (
        <div className="onb-dots" aria-label={`Paso ${step} de 3`}>
          {[1, 2, 3].map((n) => <span key={n} className={n === step ? 'on' : n < step ? 'done' : ''} />)}
          <span className="onb-step">Paso {step} de 3</span>
        </div>
      )}
      {resumed && step !== 'done' && <p className="onb-resume">Te quedaste aquí: sigue donde lo dejaste.</p>}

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
          <button type="button" className="link" onClick={skipStep}>Saltar este paso</button>
          <button type="button" className="link" onClick={finish}>Lo configuro luego</button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={saveGoal}>
          <h2 className="onb-q">¿Para qué quieres ahorrar primero?</h2>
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
          {monthsToGoal && <p><small>Apartando 50 € al mes, lo tienes en {monthsToGoal} {monthsToGoal === 1 ? 'mes' : 'meses'}.</small></p>}
          {error && <p className="error">{error}</p>}
          <button type="submit" className="primary-big" disabled={busy}>{busy ? 'Guardando…' : 'Crear mi meta'}</button>
          <button type="button" className="link" onClick={skipStep}>Lo hago luego</button>
        </form>
      )}

      {step === 3 && (
        <form onSubmit={saveFixed}>
          <h2 className="onb-q">¿Qué pagas todos los meses?</h2>
          <p className="onb-help">Con tus gastos fijos sé cuánto te queda de verdad para gastar. Déjalo en 0 si no tienes. Puedes cambiarlo luego en Pagos fijos.</p>
          <label className="field-label" htmlFor="onb-rent">Alquiler o hipoteca al mes</label>
          <div className="amount-row">
            <input id="onb-rent" inputMode="decimal" placeholder="0,00" value={rent} onChange={(e) => setRent(e.target.value)} />
            <span className="currency">€</span>
          </div>
          <label className="field-label" htmlFor="onb-subs">Suscripciones y otros fijos al mes</label>
          <div className="amount-row">
            <input id="onb-subs" inputMode="decimal" placeholder="0,00" value={subs} onChange={(e) => setSubs(e.target.value)} />
            <span className="currency">€</span>
          </div>
          <p><small>Ejemplos: Netflix, Spotify, gimnasio, internet.</small></p>
          {error && <p className="error">{error}</p>}
          <button type="submit" className="primary-big" disabled={busy}>{busy ? 'Guardando…' : 'Guardar y terminar'}</button>
          <button type="button" className="link" onClick={skipStep}>Saltar este paso</button>
        </form>
      )}

      {step === 'done' && (
        <div>
          <h2 className="onb-q"><IconCheck size={26} className="icon-inline" /> Ya está, tu Cofre está listo</h2>
          <div className="card">
            <p><strong><IconWallet size={17} className="icon-inline-sm" /> Te queda para gastar: {centsToEur(avail.available)}</strong></p>
            {goal && <p><small><IconTarget size={15} className="icon-inline-sm" /> Tu meta "{goal.name}": {centsToEur(goal.saved_cents)} de {centsToEur(goal.target_amount_cents)}.</small></p>}
            <p><small><IconRefresh size={15} className="icon-inline-sm" /> Gastos fijos: {centsToEur(fixed)} al mes.</small></p>
            <p><small>Apunta tu primer gasto y verás cómo cambia lo que te queda.</small></p>
          </div>
          <button className="primary-big" onClick={() => { finish(); }}>Empezar</button>
        </div>
      )}
    </div>
  );
}
