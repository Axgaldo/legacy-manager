# Worker de IA de Legacy Manager

Proxy para que el navegador nunca reciba la API key de Gemini. Valida la sesión
de Firebase, limita el uso y devuelve JSON estructurado para:

- `POST /analyze`: autocompletar campos a partir de 1–3 fotos.
- `POST /value`: estimar un rango de mercado con búsqueda web.

## Requisitos

- Cuenta de Cloudflare (el plan gratuito sirve).
- API key de Google AI Studio.
- La **Web API key** de Firebase del proyecto (`VITE_FIREBASE_API_KEY`).
- Node 20 o superior.

## 1. Instalar dependencias

```bash
cd worker
npm install
```

## 2. Iniciar sesión en Cloudflare

```bash
npx wrangler login
```

Se abrirá el navegador para autorizar Wrangler.

## 3. Crear el medidor de uso (recomendado)

```bash
npx wrangler kv namespace create AI_USAGE
```

Copia el `id` que devuelve y descomenta el bloque `[[kv_namespaces]]` de
`wrangler.toml`:

```toml
[[kv_namespaces]]
binding = "AI_USAGE"
id = "EL_ID_QUE_HA_DEVUELTO"
```

Sin KV el Worker funciona, pero no habrá contador ni límites.

## 4. Guardar los secretos

```bash
npx wrangler secret put GEMINI_API_KEY
```

Pega la API key de Google AI Studio.

```bash
npx wrangler secret put FIREBASE_API_KEY
```

Pega la misma Web API key de Firebase que usa la app
(`VITE_FIREBASE_API_KEY`). Se usa solo para validar el token de sesión.

### Búsqueda web opcional

El Worker intenta primero la búsqueda integrada de Gemini (Google Search
grounding). Si tu tier gratuito no la permite, puedes configurar Google Custom
Search:

```bash
npx wrangler secret put GOOGLE_CSE_KEY
npx wrangler secret put GOOGLE_CSE_CX
```

- `GOOGLE_CSE_KEY`: API key de Google Cloud con Custom Search API activada.
- `GOOGLE_CSE_CX`: ID del motor de búsqueda de
  <https://programmablesearchengine.google.com/> (configúralo para buscar en
  toda la web y en español).

Google Custom Search tiene 100 consultas gratuitas al día. Si no configuras
estas claves, la valoración usará grounding de Gemini.

## 5. Desplegar

```bash
npx wrangler deploy
```

Wrangler mostrará una URL parecida a:

```
https://legacy-manager-ai.TU-SUBDOMINIO.workers.dev
```

## 6. Conectar la app

### En local

Añade a `.env.local`:

```
VITE_AI_WORKER_URL=https://legacy-manager-ai.TU-SUBDOMINIO.workers.dev
```

Reinicia `npm run dev`.

### En GitHub Pages

1. GitHub → Settings → Secrets and variables → Actions → New repository secret.
2. Nombre: `VITE_AI_WORKER_URL`
3. Valor: la URL del Worker.
4. Haz push a `main` o lanza el workflow **Deploy to GitHub Pages**.

El workflow ya pasa ese secreto al build. Si el secreto no existe, la app
oculta los botones de IA y sigue funcionando igual.

## Configuración de límites

En `wrangler.toml`:

```toml
[vars]
GEMINI_MODEL = "gemini-2.5-flash"
DAILY_ANALYZE_LIMIT = "30"
DAILY_VALUE_LIMIT = "10"
MONTHLY_LIMIT = "200"
```

- `GEMINI_MODEL`: cámbialo si Google retira el modelo. Debe ser un modelo con
  visión y, para valoración, con búsqueda web o con CSE configurado.
- `DAILY_*`: límite por usuario y día.
- `MONTHLY_LIMIT`: límite mensual compartido por ambos botones.

Los contadores se guardan en KV y se muestran en la app (`usos/límite hoy`).
No hay endpoint público de cuota de Gemini; el medidor es la protección real.

## CORS

`ALLOWED_ORIGINS` en `wrangler.toml`:

```toml
ALLOWED_ORIGINS = "https://axgaldo.github.io,http://localhost:5173,http://127.0.0.1:5173"
```

Si usas otro dominio o puerto, añádelo separado por comas.

## Probar

1. Abre la app y entra en un bien.
2. Añade una foto.
3. Pulsa **✨ Autocompletar con IA**.
4. Revisa los campos rellenados.
5. Pulsa **💶 Estimar valor de mercado**.

Si ya hay un valor escrito, la estimación se muestra pero no se sobrescribe.

## Privacidad

- El tier gratuito de Gemini puede usar el contenido para mejorar sus
  productos. Está aceptado explícitamente para este proyecto.
- El Worker no guarda imágenes ni respuestas; solo contadores de uso en KV.
- La API key de Gemini nunca llega al navegador.

## Problemas frecuentes

| Error | Causa probable |
| --- | --- |
| `401 Falta la sesión de Firebase` | No hay usuario autenticado o el token caducó. |
| `401 Sesión no válida` | `FIREBASE_API_KEY` incorrecta o proyecto distinto. |
| `429 Límite diario/mensual` | Se alcanzó el límite configurado en KV. |
| `502 Gemini no pudo completar` | Modelo no disponible, cuota agotada o grounding no permitido. |
| Error CORS | El origen no está en `ALLOWED_ORIGINS`. |
| La valoración falla pero el autocompletado no | Configura `GOOGLE_CSE_KEY`/`GOOGLE_CSE_CX` o usa un tier con grounding. |

## Actualizar el Worker

```bash
cd worker
npx wrangler deploy
```

No hace falta volver a crear el KV ni los secretos.
