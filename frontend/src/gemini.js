// Asistente IA con Gemini — modelo BYOK.
// La clave la pega cada usuario en Ajustes > IA y se guarda SOLO
// en localStorage de SU dispositivo. Nunca se envia a nuestra API
// ni se guarda en la base de datos. Sin clave, el asistente no
// se activa y la app sigue funcionando en modo manual.
const KEY_NAME = 'cofre_gemini_key';

// Cadena de modelos: si el primero esta saturado (503) o da error,
// se prueba el siguiente. El 3.8 es el actual; el 2.5, el de reserva.
const MODELS = ['gemini-3.8-flash', 'gemini-2.5-flash'];

// Ninguna llamada puede quedarse colgada mas de 30 s: el AbortController
// la corta y el error llega a la pantalla (nunca un spinner infinito).
const TIMEOUT_MS = 30000;
// Reintentos por modelo en 429/503, con espera creciente entre ellos.
const MAX_TRIES_PER_MODEL = 2;
const RETRYABLE = new Set([429, 503]);

export const getGeminiKey = () => localStorage.getItem(KEY_NAME) || '';
export const saveGeminiKey = (key) => localStorage.setItem(KEY_NAME, key.trim());
export const clearGeminiKey = () => localStorage.removeItem(KEY_NAME);
export const hasGeminiKey = () => Boolean(getGeminiKey());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Una sola llamada a Gemini con timeout, reintentos y cambio de modelo.
// Siempre resuelve con el texto o rechaza con un error en español:
// ninguna promesa queda colgada y ningun estado de carga queda vivo.
async function callGemini(contents) {
  const key = getGeminiKey();
  if (!key) throw new Error('No hay clave de Gemini. Ponla en Ajustes > IA.');
  let lastError = null;

  for (const model of MODELS) {
    for (let attempt = 1; attempt <= MAX_TRIES_PER_MODEL; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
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
        // 429 (cuota) y 503 (modelo saturado): reintentar con espera
        // creciente; si el modelo no se recupera, pasa al siguiente.
        if (RETRYABLE.has(res.status)) {
          lastError = new Error(
            res.status === 503
              ? 'Gemini está saturado ahora mismo. Inténtalo de nuevo en unos segundos.'
              : 'Demasiadas peticiones a Gemini. Espera unos segundos e inténtalo de nuevo.'
          );
          if (attempt < MAX_TRIES_PER_MODEL) await sleep(1500 * attempt);
          continue;
        }
        // Un 400 por modelo retirado no es un problema de clave: que se
        // vea el mensaje real de Google en vez de "clave no valida".
        if (res.status === 400 && msg.toLowerCase().includes('model')) throw new Error(msg);
        if (res.status === 400 || res.status === 403) throw new Error('Clave no válida. Revísala en Ajustes > IA.');
        if (res.status === 404) throw new Error('Ese modelo de Gemini ya no existe. Actualiza la app.');
        throw new Error(msg || 'Gemini no responde ahora mismo.');
      } catch (e) {
        if (e.name === 'AbortError') {
          // La llamada tardo mas de 30 s. El otro modelo colgaria igual
          // (es la misma red), asi que el error sale directo.
          throw new Error('Gemini ha tardado demasiado. Comprueba tu conexión e inténtalo de nuevo.');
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

async function geminiAsk(prompt) {
  return callGemini([{ parts: [{ text: prompt }] }]);
}

export async function testGeminiConnection() {
  const answer = await geminiAsk('Responde solo con la palabra OK.');
  if (!answer.toUpperCase().includes('OK')) throw new Error('La respuesta no fue la esperada.');
  return true;
}

// Interpreta una frase y devuelve UNA accion en JSON. La app siempre
// muestra la accion como tarjeta editable y solo guarda al confirmar.
export async function parsePhrase(phrase, categories) {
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
  const raw = await geminiAsk(prompt);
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
export async function extractTicket(imageDataUrl) {
  const key = getGeminiKey();
  if (!key) throw new Error('Sin clave de Gemini: la foto se guarda, pero sin extraccion automatica.');
  const match = imageDataUrl.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  if (!match) throw new Error('La foto no es una imagen valida.');
  const text = await callGemini([{
    parts: [
      { text: 'Lee este ticket de compra. Devuelve SOLO un JSON valido: {"comercio":"nombre","importe":12.5,"fecha":"YYYY-MM-DD"}. Si algo no se lee, pon null en ese campo.' },
      { inlineData: { mimeType: match[1], data: match[2] } },
    ],
  }]);
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('No se pudo leer el ticket. Rellena los datos a mano.');
  return JSON.parse(text.slice(start, end + 1));
}
