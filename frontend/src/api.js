// Cliente de la API propia. En local va por el proxy de Vite (/api);
// en EasyPanel, el frontend es un servicio aparte y habla con el
// backend por VITE_API_URL (ver frontend/.env.example).
// El token de sesion va en localStorage; la clave de Gemini NUNCA
// pasa por aqui (ver gemini.js).
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const token = () => localStorage.getItem('cofre_token') || '';

export async function api(path, opts = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}`, ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Error de red');
  return data;
}
export const get = (p) => api(p);
export const post = (p, body) => api(p, { method: 'POST', body: JSON.stringify(body || {}) });
export const put = (p, body) => api(p, { method: 'PUT', body: JSON.stringify(body || {}) });
export const del = (p) => api(p, { method: 'DELETE' });

// Euros -> centimos (la API guarda enteros para no perder decimales).
export const eurToCents = (euros) => Math.round(Number(String(euros).replace(',', '.')) * 100);
export const centsToEur = (cents) => (Number(cents || 0) / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
