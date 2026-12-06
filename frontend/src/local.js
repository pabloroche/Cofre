// Asistente local: entiende frases en español SIN llamar a Gemini.
// Solo usa los datos que la app ya tiene cargados (resumen del mes,
// categorias, metas, recurrentes). Devuelve el mismo formato de accion
// que parsePhrase de gemini.js, mas tres acciones propias:
// consultar_ingresos, consultar_saldo y consultar_suscripciones.

const norm = (s) => (s || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

function findAmount(text) {
  const m = String(text).match(/(\d{1,6})(?:[.,](\d{1,2}))?/);
  return m ? parseFloat(`${m[1]}.${m[2] || '0'}`) : null;
}

function cleanConcept(s) {
  const c = (s || '')
    .replace(/[¿?¡!.,;:"']+$/g, '')
    .replace(/^(el|la|los|las|un|una|unos|unas)\s+/i, '')
    .trim();
  return c ? c.charAt(0).toUpperCase() + c.slice(1) : '';
}

const CAT_KEYWORDS = [
  [/mercadona|carrefour|lidl|aldi|supermercado|\bsuper\b|eroski|\bdia\b/, 'Supermercado'],
  [/netflix|spotify|hbo|disney|prime|icloud|suscrip/, 'Suscripciones'],
  [/alquiler|hipoteca|comunidad/, 'Vivienda'],
  [/gasolina|repsol|cepsa|diesel|parking|autobus|metro|taxi|transporte/, 'Transporte'],
  [/restaurante|\bbar\b|cafeteria|cafe|taperia|burger|pizza/, 'Restaurantes'],
  [/farmacia|medico|salud/, 'Salud'],
  [/gimnasio|deporte|padel/, 'Deporte'],
  [/cine|teatro|concierto|ocio/, 'Ocio'],
  [/amazon|zara|ropa|tienda|compras/, 'Compras'],
  [/\bluz\b|\bagua\b|\bgas\b|internet|telefono|movil/, 'Servicios'],
  [/nomina|sueldo|salario/, 'Nómina'],
];

// Adivina la categoria por el nombre literal o por palabras clave
// (Mercadona -> Supermercado, Netflix -> Suscripciones...).
// Exportada para que el formulario de gasto la sugiera al escribir.
export function guessCategory(text, cats) {
  const q = norm(text);
  for (const c of cats || []) {
    if (q.includes(norm(c.name))) return c;
  }
  for (const [re, name] of CAT_KEYWORDS) {
    if (re.test(q)) {
      const hit = (cats || []).find((c) => norm(c.name) === norm(name));
      if (hit) return hit;
    }
  }
  return null;
}

export function parseLocalPhrase(phrase, d) {
  const q = norm(phrase);
  const cats = d.cats || [];
  const amount = findAmount(phrase);

  // 1. ¿Me lo puedo permitir? — "¿me puedo permitir unos auriculares de 120 euros?"
  if (/permitir|me llega|puedo comprar|comprarme/.test(q) && amount !== null) {
    const concepto = phrase
      .replace(/^.*?(?:me\s+puedo\s+permitir|puedo\s+permitirme|permitirme|permitir|puedo\s+comprarme?|comprarme|comprar|me\s+llega(?:\s+para)?)\s*(?:unos?|unas?|un|una)?\s*/i, '')
      .replace(/\s*(?:de|por)\s*\d+.*$/i, '');
    return { accion: 'preguntar_permitir', importe: amount, concepto: cleanConcept(concepto) || 'eso' };
  }

  // 2. Aportar a una meta — "aporta 50 € a la meta del viaje"
  const mAportar = phrase.match(/(?:aportar|aporta|meter|mete|apartar|añadir|añade)\s+(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?)?\s*(?:a\s+(?:mi\s+|la\s+)?meta\s*(?:de\s+|del\s+)?(.+))?/i);
  if (mAportar) {
    return { accion: 'aportar_meta', meta: cleanConcept(mAportar[2] || ''), importe: parseFloat(mAportar[1].replace(',', '.')) };
  }

  // 3. Recurrente — "todos los meses pago 12,99 de Netflix"
  if (/cada mes|todos los meses|al mes|mensual/.test(q) && /pago|me cobran|cobran/.test(q) && amount !== null) {
    const m = phrase.match(/(?:pago|me cobran|cobran)\s+(?:de\s+)?(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?)?\s*(?:de\s+)?(.+)?/i);
    if (m) {
      return { accion: 'crear_recurrente', tipo: 'expense', importe: parseFloat(m[1].replace(',', '.')), concepto: cleanConcept(m[2] || '') || 'Recurrente', frecuencia: 'monthly', dia: 1 };
    }
  }

  // 4. Consultas (sin importe): gastos, ingresos, saldo, meta, suscripciones
  if (/cuanto (he gastado|gaste|llevo gastado|gasto)|gastos (de|del|en|este)|que gastos|mis gastos/.test(q)) {
    const cat = guessCategory(phrase, cats.filter((c) => c.kind === 'expense'));
    return { accion: 'consultar_gastos', categoria: cat ? cat.name : '' };
  }
  if (/cuanto (he ingresado|he cobrado|ingrese|cobre)|ingresos (de|del|este)|mis ingresos/.test(q)) {
    return { accion: 'consultar_ingresos' };
  }
  if (/cuanto (tengo|me queda|queda)|mi saldo|saldo (actual|total)|cuanto dinero (tengo|me queda)|que me queda/.test(q)) {
    return { accion: 'consultar_saldo' };
  }
  if (/suscrip/.test(q)) {
    return { accion: 'consultar_suscripciones' };
  }
  if (/como va (mi |la )?meta|estado de (mi |la )?meta|cuanto llevo (en |ahorrado en )?(mi |la )?meta|\bmi meta\b/.test(q)) {
    const m = q.match(/meta\s+(?:de\s+|del\s+)?(.+?)(?:\?|$)/);
    return { accion: 'consultar_meta', meta: m ? cleanConcept(m[1]) : '' };
  }

  // 5. Crear gasto / ingreso — "me he gastado 5 € en el Mercadona"
  const mGasto = phrase.match(/(?:me he gastado|he gastado|gast[eé]|gasto|pagu[eé]|he pagado)\s+(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?)?\s*(?:en\s+|de\s+|por\s+)?(.+)?/i);
  if (mGasto) {
    const cat = guessCategory(mGasto[2] || '', cats.filter((c) => c.kind === 'expense'));
    return { accion: 'crear_movimiento', tipo: 'expense', importe: parseFloat(mGasto[1].replace(',', '.')), concepto: cleanConcept(mGasto[2] || '') || 'Gasto', categoria: cat ? cat.name : '' };
  }
  const mIngreso = phrase.match(/(?:he cobrado|cobr[eé]|he ingresado|ingres[eé]|me han pagado)\s+(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?)?\s*(?:de\s+|por\s+)?(.+)?/i);
  if (mIngreso) {
    const cat = guessCategory(mIngreso[2] || '', cats.filter((c) => c.kind === 'income'));
    return { accion: 'crear_movimiento', tipo: 'income', importe: parseFloat(mIngreso[1].replace(',', '.')), concepto: cleanConcept(mIngreso[2] || '') || 'Ingreso', categoria: cat ? cat.name : '' };
  }

  // 6. Crear meta — "quiero ahorrar 600 € para un viaje a Roma"
  if (/ahorrar|meta/.test(q) && amount !== null) {
    const m = phrase.match(/(?:quiero\s+ahorrar|ahorrar|meta(?:\s+de)?)\s+(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?)?\s*(?:para\s+(.+))?/i);
    if (m) {
      return { accion: 'crear_meta', nombre: cleanConcept(m[2] || '') || 'Mi meta', objetivo: parseFloat(m[1].replace(',', '.')) };
    }
  }

  return { accion: 'no_entendido' };
}

// Disponibilidad local: mismo calculo que /api/affordability del backend,
// pero con los datos que la app ya tiene cargados (sin llamar al servidor).
// d = { summary, recurring, goals } con importes en centimos.
export function availableToSpend(d) {
  const balance = Number(d.summary?.balance_cents || 0);
  const income = Number(d.summary?.income_cents || 0);
  const expense = Number(d.summary?.expense_cents || 0);
  const fixed = (d.recurring || [])
    .filter((r) => r.type === 'expense' && r.active !== false)
    .reduce((s, r) => s + monthlyCents(r), 0);
  const goalsMonthly = (d.goals || [])
    .filter((g) => g.deadline)
    .reduce((s, g) => {
      const monthsLeft = Math.max(1, Math.ceil((new Date(g.deadline) - new Date()) / (1000 * 60 * 60 * 24 * 30)));
      return s + Math.max(0, (Number(g.target_amount_cents) - Number(g.saved_cents)) / monthsLeft);
    }, 0);
  return { balance, income, expense, fixed, goalsMonthly, available: balance - fixed - Math.round(goalsMonthly) };
}

function monthlyCents(r) {
  const a = Number(r.amount_cents || 0);
  if (r.frequency === 'daily') return a * 30;
  if (r.frequency === 'weekly') return a * 4;
  if (r.frequency === 'yearly') return Math.round(a / 12);
  return a;
}

// Misma respuesta que /api/affordability: veredicto, razones y disponible.
export function affordabilityLocal(amountCents, concept, d) {
  const a = availableToSpend(d);
  const available = a.available;
  let verdict = 'mejor_no';
  let verdictText = 'Mejor no, o espera a fin de mes.';
  if (amountCents <= available * 0.5) { verdict = 'si'; verdictText = 'Sí, te lo puedes permitir sin tocar tus metas.'; }
  else if (amountCents <= available) { verdict = 'con_cuidado'; verdictText = 'Te lo puedes permitir, pero justo: dejarías poco colchón para tus metas.'; }
  return {
    amount_cents: amountCents, concept,
    balance_cents: a.balance, fixed_cents: a.fixed,
    goals_monthly_cents: Math.round(a.goalsMonthly),
    month_income_cents: a.income, month_expense_cents: a.expense,
    available_cents: available, verdict, verdict_text: verdictText,
    reasons: [
      `Saldo actual: ${a.balance / 100} €.`,
      `Gastos fijos de este mes: ${a.fixed / 100} €.`,
      `Tus metas necesitan unos ${Math.round(a.goalsMonthly) / 100} € este mes.`,
      `Este mes llevas ${a.expense / 100} € gastados de ${a.income / 100} € ingresados.`,
    ],
  };
}
