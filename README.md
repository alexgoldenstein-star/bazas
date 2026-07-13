# La Podrida — MVP jugable

Prototipo funcional: login real (Supabase Auth), reparto seguro server-side,
apuestas, bazas, puntaje, avance de rondas (variante pirámide: 1,2,3...max...3,2,1)
e historial de partidas por cuenta (quién ganó, contra quién). Probado con
simulaciones automáticas de 3, 4, 5 y 8 bots jugando partidas completas —
reparto, turnos, reglas de asistencia y puntaje quedaron verificados de punta
a punta. Las queries de historial (ganador, conteo de victorias por amigo)
también se probaron aparte contra un Postgres.

Estructura:
- `shared/` — tipos y motor de reglas puro (sin dependencias).
- `server/` — sala Colyseus autoritativa: reparto seguro (`crypto.randomInt`),
  verificación del login (Supabase) y guardado del historial en Postgres.
- `client/` — PWA en React/Vite, con pantalla de login/registro e historial.
- `supabase/migration.sql` — el SQL que crea las tablas de perfiles/partidas.
- `test/simulate.ts` — bots que juegan una partida completa contra el server real.

## 0. Crear el proyecto de Supabase (una sola vez, ~5 minutos)

1. Entrá a https://supabase.com → **New project** (gratis).
2. Cuando esté listo: **SQL Editor** → pegá el contenido de `supabase/migration.sql` → **Run**.
3. **Authentication → Providers**: Email ya viene activado (alcanza para arrancar).
   Si más adelante querés el botón de Google, ahí mismo activás el provider
   "Google" (pide un Client ID/Secret de Google Cloud Console — es un paso
   aparte, no bloquea nada de lo demás).
4. **Authentication → URL Configuration**: poné la URL de tu frontend (la de
   Vercel, una vez desplegado) en "Site URL" y "Redirect URLs".
5. Anotá estos 4 datos, están en **Settings → API** y **Settings → API → JWT Settings**:
   - `Project URL` → va a ser `SUPABASE_URL`
   - `anon public key` → va a ser `SUPABASE_ANON_KEY`
   - `JWT Secret` → va a ser `SUPABASE_JWT_SECRET` (¡ojo, es distinto a la anon key!)
   - `Connection string` (Settings → Database → Connection string → **URI**, modo *pooled*) → va a ser `DATABASE_URL`

## 1. Correr todo en tu compu

```bash
# terminal 1: backend
cd server
npm install
cp .env.example .env      # completá con los 4 datos de Supabase de arriba
npm run dev                # queda escuchando en ws://localhost:2567

# terminal 2: frontend
cd client
npm install
cp .env.example .env
npm run dev                 # se abre en http://localhost:5173
```

Sin completar el `.env` del server (o sea, sin `SUPABASE_JWT_SECRET`), el
juego sigue funcionando en modo "test" para bots/desarrollo, pero el login
real del cliente no va a poder autenticar contra el server.

## 2. Verificar que la lógica funciona (sin Supabase, sin abrir navegador)

```bash
# con el backend corriendo SIN configurar SUPABASE_JWT_SECRET (modo test)
npm install            # en la raíz del proyecto
SERVER_URL=ws://localhost:2567 NUM_BOTS=4 npm run sim
```

Debería terminar con `[sim] PASS ✅`.

## 3. Ponerlo online para que jueguen desde cualquier lado, con historial

Dos despliegues: el backend necesita WebSockets persistentes (no anda en
hosting 100% serverless como Vercel), el frontend sí puede ir a Vercel.

### 3a. Backend → Fly.io (gratis)

```bash
fly auth login
fly launch --no-deploy   # usa el fly.toml que ya está armado
fly secrets set SUPABASE_JWT_SECRET="..." DATABASE_URL="postgresql://..."
fly deploy
```

Te da una URL tipo `https://la-podrida-server.fly.dev`. Con `wss://` en vez
de `https://`, es el `VITE_SERVER_URL` del frontend.

### 3b. Frontend → Vercel

Pasame la URL del backend y las 2 claves públicas de Supabase (`SUPABASE_URL`
y `SUPABASE_ANON_KEY` — la anon key es pública, se puede compartir) y lo
despliego directo. O si preferís hacerlo vos:

```bash
cd client
cat > .env.production << EOF
VITE_SERVER_URL=wss://la-podrida-server.fly.dev
VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
EOF
npm run build
npx vercel deploy --prod
```

## 4. Subirlo a GitHub y automatizar los despliegues

Conviene: una vez que el repo está en GitHub, Vercel y Fly.io despliegan
solos en cada push, sin comandos manuales.

```bash
cd la-podrida-mvp
git init
git add .
git commit -m "MVP jugable: reglas, reparto seguro, login y historial"
git remote add origin https://github.com/alexgoldenstein-star/bazas.git
git branch -M main
git push -u origin main
```

Después:

- **Vercel**: Dashboard → Add New Project → importar el repo de GitHub →
  Root Directory = `client` → cargar las 3 variables (`VITE_SERVER_URL`,
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). Desde ahí, cada push a
  `main` redespliega el frontend solo.
- **Fly.io**: ya te dejé `.github/workflows/fly-deploy.yml`. Solo falta que
  generes un token (`fly tokens create deploy`) y lo cargues como secret
  `FLY_API_TOKEN` en GitHub (repo → Settings → Secrets and variables →
  Actions). Desde ahí, cada push que toque `server/` redespliega el backend solo.

El `.gitignore` ya está armado para que `node_modules` y los `.env` con
credenciales nunca se suban.

## Notas

- El login por Google queda funcionando en el código apenas actives el
  provider en Supabase — no hace falta tocar nada más.
- Las reglas de "obligo" (la última apuesta no puede cerrar la suma exacta de
  bazas) están implementadas pero **apagadas por default** — se activan en
  `shared/rules.ts` (`forceMismatchOnLastBid: true`) si las usan en su grupo.
- El orden de fuerza de las cartas (`rankOrder` en `shared/rules.ts`) usa
  As bajo → Rey alto por default. Si juegan con otro orden (tipo Truco), es
  un solo array para cambiar.
- El historial (quién ganó, victorias por amigo) se guarda solo cuando la
  partida llega al final (`game_end`). Partidas abandonadas a mitad no quedan
  registradas.
