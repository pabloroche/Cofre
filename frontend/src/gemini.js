// Asistente IA con Gemini — modelo BYOK.
// La clave la pega cada usuario en Ajustes > IA y se guarda SOLO
// en localStorage de SU dispositivo. Nunca se envia a nuestra API
// ni se guarda en la base de datos. Sin clave, el asistente no
// se activa y la app sigue funcionando en modo manual.
const KEY_NAME = 'cofre_gemini_key';
const MODEL = 'gemini-3.8-flash';

export const getGeminiKey = () => localStorage.getItem(KEY_NAME) || '';
export const saveGeminiKey = (key) => localStorage.setItem(KEY_NAME, key.trim());
export const clearGeminiKey = () => localStorage.removeItem(KEY_NAME);
export const hasGeminiKey = () => Boolean(getGeminiKey());

async function geminiAsk(prompt) {
  const key = getGeminiKey();
  if (!key) throw new Error('No hay clave de Gemini. Ponla en Ajustes > IA.');
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || '';
    // Un 400 por modelo retirado no es un problema de clave: que se
    // vea el mensaje real de Google en vez de "clave no valida".
    if (res.status === 400 && msg.toLowerCase().includes('model')) throw new Error(msg);
    if (res.status === 400 || res.status === 403) throw new Error('Clave no valida. Revisala en Ajustes > IA.');
    if (res.status === 429) throw new Error('Cuota gratuita agotada por ahora. Intentalo mas tarde.');
    throw new Error(msg || 'Gemini no responde ahora mismo.');
  }
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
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
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: 'Lee este ticket de compra. Devuelve SOLO un JSON valido: {"comercio":"nombre","importe":12.5,"fecha":"YYYY-MM-DD"}. Si algo no se lee, pon null en ese campo.' },
            { inlineData: { mimeType: match[1], data: match[2] } },
          ],
        }],
      }),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || 'Gemini Vision no responde.');
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('No se pudo leer el ticket. Rellena los datos a mano.');
  return JSON.parse(text.slice(start, end + 1));
}
