// Iconos SVG en línea, estilo limpio (trazo fino, sin relleno).
// REGLA: cero emojis en la UI de Cofre. Todo icono visible sale de
// aquí; las categorías se resuelven por nombre con CategoryIcon,
// así los iconos emoji que vienen de la base de datos nunca se pintan.
import React from 'react';

function Svg({ size = 20, className = '', children }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      className={className} aria-hidden="true" focusable="false">{children}</svg>
  );
}

function make(paths) {
  return function Icon({ size = 20, className = '' }) {
    return <Svg size={size} className={className}>{paths}</Svg>;
  };
}

export const IconHome = make(<><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></>);
export const IconList = make(<><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>);
export const IconChat = make(<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />);
export const IconTarget = make(<><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></>);
export const IconPlus = make(<path d="M12 5v14M5 12h14" />);
export const IconCamera = make(<><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></>);
export const IconMic = make(<><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" /></>);
export const IconCheck = make(<path d="M20 6L9 17l-5-5" />);
export const IconX = make(<path d="M18 6L6 18M6 6l12 12" />);
export const IconAlert = make(<><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><path d="M12 9v4M12 17h.01" /></>);
export const IconTrendingUp = make(<><path d="M23 6l-9.5 9.5-5-5L1 18" /><path d="M17 6h6v6" /></>);
export const IconTrendingDown = make(<><path d="M23 18l-9.5-9.5-5 5L1 6" /><path d="M17 18h6v-6" /></>);
export const IconRefresh = make(<><path d="M23 4v6h-6M1 20v-6h6" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" /></>);
export const IconTrophy = make(<><path d="M8 21h8M12 17v4" /><path d="M7 4h10v6a5 5 0 0 1-10 0V4z" /><path d="M7 6H5a2 2 0 0 0-2 2c0 2.5 2 3 4 3M17 6h2a2 2 0 0 1 2 2c0 2.5-2 3-4 3" /></>);
export const IconChart = make(<path d="M12 20V10M18 20V4M6 20v-4" />);
export const IconWallet = make(<><rect x="1" y="4" width="22" height="16" rx="2" /><path d="M1 10h22" /></>);
export const IconSettings = make(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></>);
export const IconLink = make(<><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>);
export const IconUser = make(<><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>);
export const IconDownload = make(<><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5M12 15V3" /></>);
export const IconChevronRight = make(<path d="M9 18l6-6-6-6" />);
export const IconChevronDown = make(<path d="M6 9l6 6 6-6" />);
export const IconEye = make(<><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>);
export const IconFlame = make(<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />);
export const IconCoin = make(<><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6" /><path d="M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" /></>);
export const IconCart = make(<><circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" /><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" /></>);
export const IconCar = make(<><path d="M3 13l1.6-4.8A2 2 0 0 1 6.5 7h11a2 2 0 0 1 1.9 1.2L21 13v6h-2.5" /><path d="M3 13v6h2.5M3 13h18" /><circle cx="7.5" cy="18.5" r="1.8" /><circle cx="16.5" cy="18.5" r="1.8" /><path d="M9.3 18.5h5.4" /></>);
export const IconFood = make(<><path d="M4 2v7c0 1.1.9 2 2 2s2-.9 2-2V2" /><path d="M6 2v20" /><path d="M18 2c-1.5 0-2 1-2 2v6a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V2" /><path d="M20 15v7" /></>);
export const IconHealth = make(<><circle cx="12" cy="12" r="10" /><path d="M12 8v8M8 12h8" /></>);
export const IconSport = make(<path d="M22 12h-4l-3 9L9 3l-3 9H2" />);
export const IconBag = make(<><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" /></>);
export const IconFilm = make(<><rect x="2" y="2" width="20" height="20" rx="2.18" /><path d="M7 2v20M17 2v20M2 12h20M2 7h5M2 17h5M17 17h5M17 7h5" /></>);
export const IconBulb = make(<><path d="M9 18h6M10 22h4" /><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.4 1 2.3h6c0-.9.4-1.8 1-2.3A7 7 0 0 0 12 2z" /></>);
export const IconBriefcase = make(<><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></>);
export const IconBanknote = make(<><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></>);
export const IconMoon = make(<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />);
export const IconHelp = make(<><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></>);
export const IconSave = make(<><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" /></>);
export const IconMore = make(<><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></>);

// ---------- Icono de categoría ----------
// Resuelve por clave (datos demo) o por nombre (categorías de la base
// de datos, que traen emoji en el campo icon y aquí nunca se pintan).
const CAT_ICONS = {
  cart: IconCart, home: IconHome, refresh: IconRefresh, car: IconCar, food: IconFood,
  health: IconHealth, sport: IconSport, bag: IconBag, film: IconFilm, bulb: IconBulb,
  briefcase: IconBriefcase, wallet: IconWallet, banknote: IconBanknote,
};

function keyForCategory(name, icon) {
  if (icon && CAT_ICONS[icon]) return icon;
  const n = (name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/super|alimenta/.test(n)) return 'cart';
  if (/vivienda|alquiler|hipoteca/.test(n)) return 'home';
  if (/suscrip/.test(n)) return 'refresh';
  if (/transporte|gasolina|parking|taxi|metro|autobus/.test(n)) return 'car';
  if (/restaurante|taperia|burger|pizza|comida/.test(n)) return 'food';
  if (/salud|farmacia|medico/.test(n)) return 'health';
  if (/deporte|gimnasio|padel/.test(n)) return 'sport';
  if (/compra|amazon|zara|ropa|tienda/.test(n)) return 'bag';
  if (/ocio|cine|teatro|concierto/.test(n)) return 'film';
  if (/servicio|luz|agua|internet|telefono|movil/.test(n)) return 'bulb';
  if (/nomina|sueldo|salario/.test(n)) return 'briefcase';
  if (/ingreso/.test(n)) return 'banknote';
  return 'wallet';
}

export function CategoryIcon({ name, icon, size = 20, className = '' }) {
  const C = CAT_ICONS[keyForCategory(name, icon)] || IconWallet;
  return <C size={size} className={className} />;
}
