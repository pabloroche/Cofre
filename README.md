<img src="frontend/public/cofre-logo.png" width="160" alt="Cofre">

# Cofre

### Control de ahorros y dinero, con un asistente de IA que apunta por ti

App móvil primero (también escritorio) para registrar gastos hablando o a mano,
controlar presupuestos, cumplir metas de ahorro y consultar tus finanzas en
lenguaje natural.

- **Un gasto en menos de 5 segundos:** botón grande o frase al asistente.
- **Asistente IA con Gemini, modelo BYOK:** cada usuario pega **su propia clave
  gratuita** en **Ajustes > IA** dentro de la app. La clave se guarda **solo en
  su dispositivo** (localStorage). **No hay ninguna clave de Gemini en ningún
  servicio, ni en variables de entorno, ni en este repositorio.** Sin clave,
  todo lo manual funciona igual.
- **La IA propone, tú confirmas:** nada se guarda sin que aceptes la tarjeta
  de confirmación editable.

## Instalar Cofre en el móvil (PWA) y camino a App Store

La app ya es una **PWA instalable**: no hace falta pasar por ninguna
tienda para tenerla como una app más en el móvil.

**Qué hay ya hecho (diciembre 2026):**

- `frontend/public/manifest.webmanifest`: nombre, iconos 192/512 y
  maskable, `display: standalone`, `start_url /?source=pwa`.
- Iconos generados desde el logo real (`icon-192.png`, `icon-512.png`,
  `icon-maskable-512.png`, `apple-touch-icon.png` 180×180 opaco).
- `frontend/public/sw.js`: service worker mínimo (guarda la shell para
  abrir sin conexión; la API y las navegaciones van siempre a la red
  primero, así que nunca se sirve una versión vieja).
- `frontend/index.html`: manifest, apple-touch-icon y metas de
  `mobile-web-app-capable` / `apple-mobile-web-app-capable`.
- `frontend/nginx.conf`: tipo MIME `application/manifest+json` para
  `.webmanifest`.

**Cómo instalarla hoy:**

- **Android (Chrome):** abre la URL de Cofre → menú → "Añadir a pantalla
  de inicio" (o "Instalar app"). Se abre a pantalla completa, sin el
  navegador.
- **iPhone (Safari):** abre la URL de Cofre → Compartir → "Añadir a
  pantalla de inicio". Se abre a pantalla completa, sin el navegador.

**Qué faltaría para publicar en App Store (decisión pendiente, no hecho):**

- Envoltorio nativo tipo **Capacitor** (o PWABuilder) para empaquetar la
  PWA como app de App Store / Google Play.
- Cuenta **Apple Developer** (99 $/año) y ficha en **App Store Connect**.
- **Capturas** de pantalla, **política de privacidad** y notas de revisión.
- **Push nativa** (avisos con la app cerrada): aún no existe; la base de
  avisos está en `GET /api/widgets/summary` y la tabla `notifications`.

## Qué lleva el MVP

- **Inicio:** lo que te queda para gastar, apuntar gasto, foto del ticket,
  previsión de fin de mes, "¿me lo puedo permitir?", suscripciones, tus
  metas, límites y últimos gastos. El gráfico de 6 meses y las categorías
  están en "Ver el gráfico y las categorías".
- **Gastos:** añadir, editar, borrar, filtrar por mes y tipo.
- **Metas de ahorro** con aportaciones, progreso y cuánto apartar al mes.
- **Recurrentes:** se generan solos al llegar su fecha; se pueden pausar y borrar.
- **Presupuestos** por categoría con avisos al 80 % y al 100 %.
- **Ajustes > IA:** campo de clave, Probar conexión, Borrar clave y los 5 pasos
  para crear la clave gratuita en Google AI Studio.

> Las funciones estrella ya están implementadas (ver **Funciones estrella**
> más abajo y [ROADMAP.md](ROADMAP.md)): foto del ticket, detector de
> suscripciones, redondeo, cofres compartidos, retos, "¿me lo puedo
> permitir?", predicción, importación CSV y base de widgets/avisos.

## Estructura del repo

```
Cofre/
├── Dockerfile                # Frontend (copia de frontend/Dockerfile: EasyPanel busca aquí por defecto)
├── frontend/                 # React + Vite (la web que ves en el movil)
│   ├── public/cofre-logo.png # Logo de Cofre
│   ├── public/manifest.webmanifest # PWA: nombre, iconos, standalone
│   ├── public/sw.js          # Service worker mínimo (caché de la shell)
│   ├── public/icon-*.png     # Iconos PWA 192/512/maskable + apple-touch-icon
│   ├── src/                  # Pantallas: Inicio, Gastos, Asistente, Metas...
│   ├── Dockerfile            # Imagen nginx con el frontend compilado
│   ├── nginx.conf
│   └── .env.example          # Solo VITE_API_URL
├── backend/                  # Node + Express (la API)
│   ├── index.js              # Auth, movimientos, metas, recurrentes, resumen
│   ├── Dockerfile            # Imagen Node de la API (contexto: esta carpeta)
│   ├── db/init.sql           # Copia de db/init.sql (Docker no puede copiar fuera del contexto)
│   └── .env.example          # DATABASE_URL, JWT_SECRET, PORT, NODE_ENV
├── db/
│   └── init.sql              # Esquema inicial de Postgres (16 tablas)
├── docker-compose.yml        # Los 3 servicios en local (pruebas)
├── .env.example              # Todas las variables, separadas por servicio
└── ROADMAP.md                # Fases y Funciones estrella
```

## Variables de entorno (exactas, por servicio)

**No hay `GEMINI_API_KEY` en ningún servicio.** La clave de Gemini la pone
cada usuario en Ajustes > IA y vive solo en su dispositivo.

### Servicio frontend (la web)

| Variable | Ejemplo | Para qué |
|---|---|---|
| `VITE_API_URL` | `https://cofre-api.tudominio.com` | URL pública del servicio backend. Es variable **de build**: Vite la incrusta al compilar. Sin `https://` delante no vale. |

### Servicio backend (la API)

| Variable | Ejemplo | Para qué |
|---|---|---|
| `DATABASE_URL` | `postgres://cofre:TU_CONTRASENA@HOST:5432/cofre` | Conexión a Postgres (la da EasyPanel en el paso 1). |
| `JWT_SECRET` | Frase larga al azar (p. ej. `openssl rand -hex 32`) | Secreto que firma las sesiones. No lo compartas. |
| `PORT` | `3000` | Puerto en el que escucha la API. |
| `NODE_ENV` | `production` | Entorno. |
| `FRONTEND_URL` | `https://cofre.tudominio.com` | URL pública del frontend. Autoriza sus llamadas (CORS). Sin ella el navegador las bloquea. |

### Servicio Postgres (la base de datos)

Las credenciales las pone el propio servicio Postgres de EasyPanel al crearlo.
Usa estas:

| Dato | Valor sugerido |
|---|---|
| Nombre de la base de datos | `cofre` |
| Usuario | `cofre` |
| Contraseña | Una que inventes tú (larga; la necesitas para `DATABASE_URL`) |

---

## Despliegue en EasyPanel (paso a paso)

Son **3 servicios**: 1 base de datos Postgres + 1 app backend + 1 app
frontend. Haz los pasos **en orden, uno cada vez**. No hace falta tocar código.

### Paso 1. Crea la base de datos Postgres

1. En EasyPanel, crea un servicio nuevo de tipo **PostgreSQL**.
2. Ponle estos datos:
   - **Nombre de la base de datos:** `cofre`
   - **Usuario:** `cofre`
   - **Contraseña:** una que inventes tú (larga, apúntala).
3. Espera a que el servicio esté en verde / corriendo.
4. Copia la **URL de conexión** que te muestra EasyPanel. Tiene esta pinta:
   `postgres://cofre:TU_CONTRASENA@HOST:5432/cofre`
   (EasyPanel te da el HOST y el puerto reales; no inventes el host.)

### Paso 2. Crea las tablas con el SQL inicial (antes del primer arranque)

1. En EasyPanel, abre el **servicio Postgres** que acabas de crear.
2. Abre su **consola / terminal SQL** (si tu EasyPanel no tiene consola SQL
   dentro, conéctate con tu cliente de Postgres favorito usando los datos
   del paso 1).
3. Copia el contenido completo del archivo **`db/init.sql`** de este repo y
   pégalo en la consola. Ejecútalo.
4. Tienen que existir estas 16 tablas: `users`, `accounts`, `categories`,
   `recurring_rules`, `transactions`, `budgets`, `goals`,
   `goal_contributions`, `ai_sessions`, `tickets`, `roundup_rules`,
   `goal_members`, `challenges`, `streaks`, `notifications`,
   `import_batches`.
5. Las categorías del sistema (Alimentación, Transporte, Vivienda…) se crean
   solas con ese SQL. El SQL es idempotente: se puede ejecutar varias veces
   sin romper nada.
6. Nota: la API también aplica sola `db/init.sql` al arrancar, pero ejecútalo
   a mano esta primera vez para comprobar que la base de datos está bien.

### Paso 3. Crea el servicio backend (la API)

1. En EasyPanel, crea un servicio nuevo de tipo **App** (o "desde GitHub").
2. Conecta el repositorio privado **`pabloroche/Cofre`**, rama **`main`**.
3. Tipo de despliegue: **Dockerfile**. Ruta del Dockerfile:
   **`backend/Dockerfile`**.
   Ojo: este paso es obligatorio. Si dejas el valor por defecto
   (`Dockerfile`), EasyPanel te construirá el frontend en vez del backend
   y fallará. Tiene que ser `backend/Dockerfile`. EasyPanel usa como
   contexto de build la carpeta donde está el Dockerfile, no la raíz del
   repo: por eso `backend/Dockerfile` lleva las rutas sin el prefijo
   `backend/` y la SQL va también en `backend/db/init.sql`.
4. Puerto: **3000**.
5. Pon estas variables de entorno (solo estas 5, nada de IA):
   - `DATABASE_URL` = la URL del paso 1
   - `JWT_SECRET` = una frase larga al azar
   - `PORT` = `3000`
   - `NODE_ENV` = `production`
   - `FRONTEND_URL` = la URL pública del frontend (la del paso 4, con
     `https://` delante). Autoriza sus llamadas (CORS).
6. Activa el dominio y HTTPS que te dé EasyPanel. Apunta esa URL: es la que
   necesita el frontend. Por ejemplo: `https://cofre-api.tudominio.com`
7. Despliega y espera a que esté en verde. Comprueba que responde abriendo
   `https://cofre-api.tudominio.com/api/health` en el navegador: tiene que
   decir `{"ok":true}`.

### Paso 4. Crea el servicio frontend (la web)

1. En EasyPanel, crea otro servicio nuevo de tipo **App** (o "desde GitHub").
2. Conecta el mismo repositorio **`pabloroche/Cofre`**, rama **`main`**.
3. Tipo de despliegue: **Dockerfile**. Ruta del Dockerfile: deja el valor
   por defecto **`Dockerfile`** (en la raíz del repo hay una copia del
   frontend, puesta ahí justo para esto). Poner `frontend/Dockerfile`
   vale igual.
4. Puerto: **80** (nginx sirve la web compilada).
5. Pon esta variable **de build** (en EasyPanel, en el apartado de build args
   o variables de construcción del servicio):
   - `VITE_API_URL` = la URL pública del backend del paso 3, por ejemplo
     `https://cofre-api.tudominio.com`
   - Ojo: si cambias esta URL después, hay que **reconstruir** el frontend,
     porque Vite la incrusta al compilar.
6. Activa el dominio y HTTPS que te dé EasyPanel. Esa es la URL de la app.

### Paso 5. Abre la app y haz la primera prueba

1. Abre el dominio del frontend en el móvil.
2. Crea tu cuenta (email + contraseña, mínimo 6 caracteres).
3. Apunta un gasto de prueba: **12,50 € en el súper**.
4. Comprueba que el saldo baja 12,50 € y que el gasto aparece en Movimientos.
5. Si quieres el asistente: crea tu clave gratuita en
   [Google AI Studio](https://aistudio.google.com/app/apikey), ve a
   **Ajustes > IA**, pégala, pulsa **Probar conexión** y luego
   **Guardar en este dispositivo**. Prueba con la frase:
   *"Me he gastado 3,20 en un café"* y confirma la tarjeta.

### Si algo falla

- `failed to read dockerfile: open Dockerfile: no such file or directory`:
  la ruta del Dockerfile del servicio está mal. Frontend: deja el valor
  por defecto `Dockerfile` (hay una copia en la raíz) o pon
  `frontend/Dockerfile`. Backend: tiene que ser `backend/Dockerfile`.
- `COPY backend/package.json: not found` o `COPY db: not found` al
  construir el backend: el `backend/Dockerfile` estaba escrito para
  contexto en la raíz y EasyPanel usa como contexto la carpeta del
  Dockerfile. Está corregido: `backend/Dockerfile` ya no lleva el
  prefijo `backend/` y la SQL va en `backend/db/init.sql`. Solo
  redespliega el servicio.
- No responde `/api/health`: el backend no está en verde. Mira sus logs
  en EasyPanel. (Ojo: `/api/health` siempre devuelve `{"ok":true}` cuando
  responde; no prueba la base de datos. La prueba de la base es la línea
  "Base de datos lista (init.sql aplicado)." en los logs.)
- Error CORS en el navegador (`blocked by CORS policy`, sin
  `Access-Control-Allow-Origin`): pon `FRONTEND_URL` en el backend con
  la URL pública del frontend y redespliega el backend. Si sigue igual,
  el backend no está respondiendo: abre `/api/health` en el navegador
  (tiene que decir `{"ok":true}`) y mira los logs del backend.
- `BD no lista` en los logs del backend: revisa `DATABASE_URL` (usuario,
  contraseña, host y nombre `cofre`).
- `FALTA JWT_SECRET`: pon `JWT_SECRET` en el servicio backend.
- La app abre pero dice "Error de red" al entrar: revisa `VITE_API_URL` en
  el frontend y **reconstruye** el servicio frontend.

---

## Funciones estrella (lo que viene después, no es el MVP)

Ideas priorizadas por impacto / dificultad. El detalle, con fases y qué es
MVP, v1.1/v2 y visión App Store, está en [ROADMAP.md](ROADMAP.md).

| # | Función | Impacto | Dificultad | Estado |
|---|---|---|---|---|
| 1 | Foto del ticket y la IA extrae el gasto | Muy alto | Media | ✅ Implementado |
| 2 | Detector de suscripciones olvidadas / que suben de precio | Muy alto | Media | ✅ Implementado |
| 3 | Regla del redondeo (la diferencia va a una meta) | Alto | Baja | ✅ Implementado |
| 4 | "¿Me lo puedo permitir?" (IA con saldo, fijos y metas) | Muy alto | Media | ✅ Implementado |
| 5 | Predicción de fin de mes y alertas inteligentes | Alto | Media | ✅ Implementado |
| 6 | Importación de movimientos por CSV del banco | Alto | Media | ✅ Implementado |
| 7 | Cofres compartidos (pareja, piso, viaje en grupo) | Muy alto | Alta | ✅ Implementado |
| 8 | Retos y rachas de ahorro gamificados | Alto | Media | ✅ Implementado |
| 9 | Widgets y notificaciones | Alto | Alta | 🟡 Base preparada (push nativa: fase App Store) |

## Cómo probar cada función estrella

1. **Foto del ticket:** Inicio → Foto del ticket → haz una foto a un
   ticket (o elige una de la galería) → "Leer con la IA" (necesita clave
   Gemini) → revisa y "Guardar gasto". Sin clave, rellena los datos a mano.
2. **Detector de suscripciones:** crea un recurrente (ej. Netflix 12,99 €)
   y apunta 2-3 cargos iguales en meses distintos, o deja que detecte los
   repetidos. Verás el aviso en Recurrentes → Detector de suscripciones.
3. **Regla del redondeo:** crea una meta, ve a Metas → Regla del redondeo,
   elige cuenta y meta y actívala. Apunta un gasto de 12,50 €: verás un
   movimiento de 0,50 € "Redondeo a meta" y la meta sube 0,50 €.
4. **"¿Me lo puedo permitir?":** en Asistente escribe "¿Me puedo permitir
   unos auriculares de 120 euros?" o usa la caja con importe y concepto.
5. **Predicción de fin de mes:** apunta gastos varios días y mira Inicio →
   Fin de mes. Si te vas a pasar del presupuesto, sale la alerta.
6. **Movimientos del banco (CSV):** exporta un CSV de tu banco (fecha,
   concepto, importe) y súbelo en Más → Ajustes → Avanzado → "Elegir el
   archivo del banco". Comprueba qué columna es cada cosa, revisa la vista
   previa y pulsa Guardar.
7. **Cofres compartidos:** en una meta pulsa Compartir este cofre, añade
   a una persona y apunta una aportación poniendo tu nombre: verás el
   desglose por persona.
8. **Retos y rachas:** Más → Retos → crea un reto (ej. ahorrar 50 € esta
   semana) y mira tu racha de días sin gasto innecesario.
9. **Widgets y avisos:** los avisos salen en Inicio (presupuesto al 80 %,
   meta que vence, cargo próximo). La base de widgets está en
   `GET /api/widgets/summary`; la push nativa queda para la fase App Store.

## Probar en local (opcional)

```bash
cp .env.example .env
# Edita .env: pon JWT_SECRET y la contraseña de Postgres.
docker compose up --build
# Frontend: http://localhost:8080   Backend: http://localhost:3000
```

Sin Docker, con Node 20+:

```bash
# 1) Levanta un Postgres local y ejecuta db/init.sql en la base "cofre".
# 2) En backend/: npm install && npm start   (usa DATABASE_URL de tu .env)
# 3) En frontend/: npm install && npm run dev (abre http://localhost:5173)
```

## Licencia

MIT. Cuando se publique en abierto, este mismo repo se hará público.
