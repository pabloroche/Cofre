// Asistente IA con Gemini — modelo BYOK.
// La clave la pega cada usuario en Ajustes > IA y se guarda SOLO
// en localStorage de SU dispositivo. Nunca se envia a nuestra API
// ni se guarda en la base de datos. Sin clave, el asistente no
// se activa y la app sigue funcionando en modo manual.
const KEY_NAME = 'cofre_gemini_key';

// Cadena de modelos: si el primero esta saturado (503) o tarda demasiado,
// se prueba el siguiente. Empieza por el 3.5-flash-lite: es el que respondio
// en vivo cuando el 3.8 estaba saturado (probado por Pablo 2026-11-17).
// El 3.8 es el modelo actual y queda de reserva; el 2.5-flash quedo
// deprecado en nov 2026 y ya no esta en la cadena.
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'];

// Ninguna llamada puede quedarse colgada: el AbortController la corta y
// se pasa al siguiente modelo (nunca un spinner infinito). Las fotos
// tardan mas, asi que tienen mas margen.
const TIMEOUT_MS = 30000;
const IMAGE_TIMEOUT_MS = 45000;

export const getGeminiKey = () => localStorage.getItem(KEY_NAME) || '';
export const saveGeminiKey = (key) => localStorage.setItem(KEY_NAME, key.trim());
export const clearGeminiKey = () => localStorage.removeItem(KEY_NAME);
export const hasGeminiKey = () => Boolean(getGeminiKey());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Una sola llamada a Gemini con timeout, cambio de modelo y progreso.
// Reglas: 503 (saturado) y timeout -> al siguiente modelo DIRECTO, sin
// reintentar el mismo (ya se sabe que esta saturado); 429 (cuota) -> una
// espera y un reintento del mismo modelo. Siempre resuelve con el texto
// o rechaza con un error en español; ninguna promesa queda colgada.
async function callGemini(contents, { timeoutMs = TIMEOUT_MS, onProgress } = {}) {
  const key = getGeminiKey();
  if (!key) throw new Error('No hay clave de Gemini. Ponla en Ajustes > IA.');
  let lastError = null;
  const tell = (s) => { try { onProgress && onProgress(s); } catch { /* el progreso nunca rompe la llamada */ } };

  for (const model of MODELS) {
    let retried429 = false;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents }),
            signal: ctrl.signal,
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          return data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        }
        const msg = data?.error?.message || '';
        if (res.status === 503) {
          lastError = new Error('Gemini está saturado ahora mismo. Inténtalo de nuevo en unos segundos.');
          tell('Gemini saturado, probando otro modelo…');
          break; // al siguiente modelo, no reintentar el saturado
        }
        if (res.status === 429) {
          lastError = new Error('Demasiadas peticiones a Gemini. Espera unos segundos e inténtalo de nuevo.');
          if (!retried429) {
            retried429 = true;
            tell('Demasiadas peticiones, esperando un momento…');
            await sleep(2000);
            continue;
          }
          break;
        }
        // Un 400 por modelo retirado no es un problema de clave: que se
        // vea el mensaje real de Google en vez de "clave no valida".
        if (res.status === 400 && msg.toLowerCase().includes('model')) throw new Error(msg);
        if (res.status === 400 || res.status === 403) throw new Error('Clave no válida. Revísala en Ajustes > IA.');
        if (res.status === 404) throw new Error('Ese modelo de Gemini ya no existe. Actualiza la app.');
        throw new Error(msg || 'Gemini no responde ahora mismo.');
      } catch (e) {
        if (e.name === 'AbortError') {
          // La llamada tardo demasiado: suele ser el modelo saturado,
          // no la red. Probar el siguiente modelo en vez de rendirse.
          lastError = new Error('Gemini ha tardado demasiado. Comprueba tu conexión e inténtalo de nuevo.');
          tell('Sin respuesta, probando otro modelo…');
          break;
        }
        if (e instanceof TypeError) {
          // Fallo de red (sin internet, DNS...): el otro modelo fallaria igual.
          throw new Error('No hay conexión con Gemini. Comprueba tu internet e inténtalo de nuevo.');
        }
        throw e; // error ya traducido a español: sale directo.
      } finally {
        clearTimeout(timer);
      }
    }
    // Este modelo no respondio bien: probar el siguiente de la cadena.
  }
  throw lastError || new Error('Gemini no responde ahora mismo.');
}

async function geminiAsk(prompt, onProgress) {
  return callGemini([{ parts: [{ text: prompt }] }], { onProgress });
}

export async function testGeminiConnection() {
  const answer = await geminiAsk('Responde solo con la palabra OK.');
  if (!answer.toUpperCase().includes('OK')) throw new Error('La respuesta no fue la esperada.');
  return true;
}

// Interpreta una frase y devuelve UNA accion en JSON. La app siempre
// muestra la accion como tarjeta editable y solo guarda al confirmar.
export async function parsePhrase(phrase, categories, onProgress) {
  const cats = categories.map((c) => `${c.name} (${c.kind})`).join(', ');
  const prompt = `Eres el asistente de una app de ahorros. Categorias disponibles: ${cats}.
Frase del usuario: "${phrase}"
Devuelve SOLO un JSON valido, sin texto extra, con una de estas formas:
{"accion":"crear_movimiento","tipo":"expense"|"income","importe":12.5,"concepto":"texto","categoria":"nombre exacto de la lista"}
{"accion":"crear_recurrente","tipo":"expense"|"income","importe":9.99,"concepto":"texto","frecuencia":"monthly"|"weekly"|"daily"|"yearly","dia":5}
{"accion":"consultar_gastos","categoria":"nombre o vacio","mes":"YYYY-MM o vacio"}
{"accion":"consultar_meta","meta":"nombre o vacio"}
{"accion":"crear_meta","nombre":"texto","objetivo":500}
{"accion":"aportar_meta","meta":"nombre","importe":50}
{"accion":"preguntar_permitir","importe":120,"concepto":"unos auriculares"}
{"accion":"no_entendido"}
Si no hay importe claro, usa accion "no_entendido".`;
  const raw = await geminiAsk(prompt, onProgress);
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end < 0) return { accion: 'no_entendido' };
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return { accion: 'no_entendido' };
  }
}

// Foto del ticket (Gemini Vision): extrae importe, comercio y fecha.
// La foto sale del navegador del usuario DIRECTA a Google con SU clave:
// nunca pasa por nuestra API ni se guarda en el servidor (la copia en
// la tabla tickets es solo para que el usuario la vea en su cuenta).
export async function extractTicket(imageDataUrl, onProgress) {
  const key = getGeminiKey();
  if (!key) throw new Error('Sin clave de Gemini: la foto se guarda, pero sin extraccion automatica.');
  const match = imageDataUrl.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  if (!match) throw new Error('La foto no es una imagen valida.');
  const text = await callGemini([{
    parts: [
      { text: 'Lee este ticket de compra. Devuelve SOLO un JSON valido: {"comercio":"nombre","importe":12.5,"fecha":"YYYY-MM-DD"}. Si algo no se lee, pon null en ese campo.' },
      { inlineData: { mimeType: match[1], data: match[2] } },
    ],
  }], { timeoutMs: IMAGE_TIMEOUT_MS, onProgress });
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('No se pudo leer el ticket. Rellena los datos a mano.');
  return JSON.parse(text.slice(start, end + 1));
}
