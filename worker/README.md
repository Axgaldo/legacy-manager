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

### Búsqueda web para la valoración

Google ha retirado la opción **«Search the entire web»** para los buscadores
nuevos (desde enero de 2026), así que no merece la pena pelearse con Custom
Search: solo permitiría buscar en una lista de dominios.

El Worker admite dos proveedores de búsqueda web completa. Con cualquiera de
ellos, **💶 Estimar valor de mercado** funciona sin depender del grounding de
Gemini.

**Opción recomendada: SerpAPI** (resultados de Google, 250 búsquedas gratis al
mes)

1. Crea una cuenta en <https://serpapi.com/>.
2. Copia tu API key.
3. Guarda el secreto y despliega:

```bash
npx wrangler secret put SERPAPI_KEY
npx wrangler deploy
```

**Opción alternativa: Brave Search API** (crédito gratuito mensual, más volumen)

1. Crea una cuenta en <https://brave.com/search/api/>.
2. Copia la API key.
3. Guarda el secreto y despliega:

```bash
npx wrangler secret put BRAVE_SEARCH_API_KEY
npx wrangler deploy
```

El Worker consulta **SerpAPI y Brave a la vez**, mezcla los resultados y elimina
duplicados. Así usa lo mejor de cada API: Google suele dar mejores resultados de
compraventa y Brave aporta cobertura adicional. Google CSE queda como último
recurso si existe una clave antigua.

Si no configuras ninguno, el autocompletado sigue funcionando, pero la
valoración fallará con un aviso de cuota porque el grounding de Gemini no está
incluido en el tier gratuito.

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

La build oficial (`https://axgaldo.github.io/legacy-manager/`) usa por defecto
`https://legacy-manager-ai.axgaldo.workers.dev`, así que no necesita secreto si
ese es tu Worker. Si usas otro Worker o dominio, crea el secreto:

- Nombre: `VITE_AI_WORKER_URL`
- Valor: la URL de tu Worker

El workflow ya lo pasa al build. Después haz push a `main` o lanza el workflow
**Deploy to GitHub Pages**.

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
  visión. La valoración usa además `SERPAPI_KEY`, `BRAVE_SEARCH_API_KEY` o
  Google CSE.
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
| La valoración falla pero el autocompletado no | Configura `SERPAPI_KEY` o `BRAVE_SEARCH_API_KEY` (el grounding gratuito de Gemini no está incluido). |

## Actualizar el Worker

```bash
cd worker
npx wrangler deploy
```

No hace falta volver a crear el KV ni los secretos.
