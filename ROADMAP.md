# Cofre — Roadmap

Qué está hecho, qué viene después y qué es visión de futuro. El MVP no se
infla: cada fase tiene un criterio de salida verificable.

## Estado

| Fase | Contenido | Estado |
|---|---|---|
| 0. Fundaciones | Repo privado, estructura `frontend/` + `backend/`, Docker, Postgres | ✅ Hecho |
| 1. Dinero manual | Cuentas, categorías, movimientos, panel del mes | ✅ Hecho |
| 2. Asistente IA | Ajustes > IA (clave local, probar, borrar), registro por lenguaje natural y voz, consultas del mes, confirmaciones | ✅ Hecho |
| 3. Automatizar | Recurrentes, presupuestos con alertas, metas con aportaciones | ✅ Hecho |
| 4. Funciones estrella (v1.1) | Ticket, suscripciones, redondeo, cofres compartidos, retos, "¿me lo puedo permitir?", predicción, CSV, base de widgets/avisos | ✅ Hecho |
| 5. Uso real | Uso diario personal 4-6 semanas; correcciones según fricciones reales | ⏳ Siguiente |
| 6. Apertura | Limpieza, documentación, licencia MIT y publicación en GitHub | ⏳ Después de la fase 5 |

## Funciones estrella — priorizadas por impacto / dificultad

| # | Función | Impacto | Dificultad | Fase | Estado |
|---|---|---|---|---|---|
| 1 | Foto del ticket y la IA extrae el gasto | Muy alto | Media | v1.1 | ✅ Implementado |
| 2 | Detector de suscripciones olvidadas / que suben de precio | Muy alto | Media | v1.1 | ✅ Implementado |
| 3 | Regla del redondeo (la diferencia va a una meta) | Alto | Baja | v1.1 | ✅ Implementado |
| 4 | "¿Me lo puedo permitir?" (IA con saldo, fijos y metas) | Muy alto | Media | v1.1 | ✅ Implementado |
| 5 | Predicción de fin de mes y alertas inteligentes | Alto | Media | v1.1 | ✅ Implementado |
| 6 | Importación de movimientos por CSV del banco | Alto | Media | v1.1 | ✅ Implementado |
| 7 | Cofres compartidos (pareja, piso, viaje en grupo) | Muy alto | Alta | v1.1 | ✅ Implementado |
| 8 | Retos y rachas de ahorro gamificados | Alto | Media | v1.1 | ✅ Implementado |
| 9 | Widgets y notificaciones | Alto | Alta | Base lista | 🟡 Base preparada |

### 1. Foto del ticket — ✅
En Inicio → Foto del ticket. Con clave Gemini, Gemini
Vision extrae importe, comercio y fecha y propone el gasto para confirmar
antes de guardar. Sin clave, la foto se guarda y rellenas los datos a mano.
La foto va directa del navegador a Google con la clave del usuario: nunca pasa
por el servidor. Endpoint: `POST /api/tickets`, `POST /api/tickets/:id/confirm`.

### 2. Detector de suscripciones — ✅
En Recurrentes → Detector de suscripciones. Cruza las reglas recurrentes con
los cargos repetidos de los últimos 90 días. Marca: ⬆ subió de precio, 💤 sin
uso (60-75 días sin cargos) y sugiere revisar, pausar o crear la regla
recurrente. Endpoint: `GET /api/subscriptions`.

### 3. Regla del redondeo — ✅
En Metas → 🪙 Regla del redondeo. Por cuenta y meta: cada gasto redondea al
euro superior y la diferencia va sola a la meta (ej.: 12,50 € → 0,50 € a la
meta). Se registra como aportación de tipo `roundup`, trazable. Endpoints:
`GET/POST/PUT/DELETE /api/roundup`.

### 4. "¿Me lo puedo permitir?" — ✅
En Asistente, hablando ("¿Me puedo permitir unos auriculares de 120 euros?")
o en la caja 🤔 ¿Me lo puedo permitir? La respuesta usa datos reales: saldo,
gastos fijos del mes, presupuestos y lo que necesitan tus metas este mes, y
termina en un veredicto: sí / sí, pero justo / mejor no. Endpoint:
`GET /api/affordability?amount_cents=12000&concept=auriculares`.

### 5. Predicción de fin de mes y alertas inteligentes — ✅
En Inicio → 📈 Fin de mes: proyección con el ritmo de gasto actual y alertas
si te vas a pasar del presupuesto o a gastar más de lo que ingresas. Los
avisos (presupuesto al 80 %/100 %, meta que vence, cargo próximo) se guardan
en notificaciones, una sola vez al día. Endpoints: `GET /api/forecast`,
`GET /api/alerts`, `GET /api/notifications`.

### 6. Importación CSV del banco — ✅
En Más → Ajustes → Avanzado → "Elegir el archivo del banco". Subes el CSV, compruebas
qué columna es cada cosa (fecha, concepto, importe), ves la vista previa y luego
guardas. Los importes negativos entran como gastos. Nada se guarda hasta pulsar Guardar.
Endpoint: `POST /api/import`.

### 7. Cofres compartidos — ✅
En Metas, botón 🔗 Compartir este cofre: genera un código para compartir,
añade personas (pareja, piso, viaje) y cada aportación guarda quién aporta.
El progreso por persona se ve en la meta y en `GET /api/goals/shared/:code`.

### 8. Retos y rachas — ✅
Pestaña 🏆 Retos: racha de días sin gasto innecesario (ocio, restaurantes,
compras) con récord, y retos semanales/mensuales (ahorrar X, no pasarse del
presupuesto, semana limpia) con progreso y cierre (conseguido / no
conseguido). Endpoints: `GET /api/streaks`, `GET/POST/PUT /api/challenges`,
`GET /api/challenges/:id/progress`.

### 9. Widgets y notificaciones — 🟡 Base preparada
La base está lista: `GET /api/widgets/summary` (saldo, mes, meta principal,
próximo recurrente, avisos sin leer, en un solo JSON pensado para un widget)
y la tabla `notifications` con los avisos de presupuesto/meta/suscripción.
La **push nativa** (notificaciones en el móvil con la app cerrada) queda como
siguiente paso, porque exige app nativa / PWA con service worker y permisos
del sistema: es trabajo de la fase App Store, no de esta v1.1.

## Visión App Store (futuro, no es el MVP)

- **PWA instalable ✅ (diciembre 2026):** manifest, iconos 192/512/maskable,
  apple-touch-icon, `display: standalone` y service worker mínimo. Se instala
  desde el navegador con "Añadir a pantalla de inicio" (Android e iOS).
  Detalle en README → "Instalar Cofre en el móvil (PWA) y camino a App Store".
- Publicación en App Store / Google Play (envoltorio nativo tipo Capacitor o
  PWABuilder, cuenta Apple Developer, ficha en App Store Connect, capturas,
  política de privacidad, notas de revisión y push nativa) — decisión
  pendiente, no construido.
- Sincronización entre dispositivos y modo familiar con cuentas compartidas.
- Foto del ticket con más comercios y categorización automática fina.
- Conexión bancaria (agregadores) — solo si compensa coste y regulación.
- Multimoneda y presupuestos por etiqueta.

## Criterios de salida de la fase de uso real

- Gastos registrados al menos 5 días por semana durante 4-6 semanas.
- Menos del 10 % de propuestas de la IA corregidas antes de confirmar.
- Un ciclo mensual completo: nómina, alquiler y suscripciones generados solos.
- Cierre de mes revisado y exportación CSV comprobada.
- Al menos una meta activa con aportaciones reales (a ser posible, con redondeo).
