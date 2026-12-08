import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);

// PWA instalable: el service worker guarda la shell para abrir sin
// conexión. Con guardia: si el navegador no lo admite o falla, la app
// sigue funcionando igual (nunca rompe la carga).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* Sin service worker: la app funciona igual, solo sin caché offline. */
    });
  });
}
