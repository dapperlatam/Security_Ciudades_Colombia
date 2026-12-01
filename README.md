# Dapper Security — Demo inDrive Colombia

Demo navegable de Dapper Security para inDrive Colombia. Tres vistas: Monitor (mapa nacional + panel de alertas), Territorios (delitos por ciudad y mapa local) y Alertas (fichas clasificadas de X). Vista adicional de Fuentes y metodología.

## Requisitos

La interfaz es estática. El asistente de chat requiere despliegue en Vercel (función serverless en `api/chat.js`).

### Desarrollo local con asistente

```bash
npm install          # instala @anthropic-ai/sdk
cp .env.local.example .env.local  # o crea .env.local manualmente
npx vercel dev       # servidor local con la función de chat
```

Contenido de `.env.local`:

```
ANTHROPIC_API_KEY=sk-ant-...
# CLAUDE_MODEL=claude-sonnet-5-5   # opcional; ese es el valor por defecto
```

Abre en `http://localhost:3000`.

### Desarrollo local sin asistente (solo estático)

```bash
npx serve .
```

El botón "Pregúntale a los datos" mostrará "El asistente no está disponible en este momento" si no hay función serverless activa.

## Configurar ANTHROPIC_API_KEY en Vercel

1. En el Dashboard de Vercel, ve a tu proyecto > **Settings** > **Environment Variables**.
2. Agrega:
   - **Name:** `ANTHROPIC_API_KEY`
   - **Value:** tu clave de Anthropic (`sk-ant-...`)
   - **Environments:** Production, Preview (y Development si usas `vercel dev`)
3. Opcionalmente agrega `CLAUDE_MODEL` con el ID del modelo que quieras usar.
4. Vuelve a desplegar el proyecto para que tome efecto.

## Estructura

```
index.html          Marcado
css/app.css         Estilos
js/main.js          Lógica principal
js/core/data.js     Carga de datos con fetch
data/               JSON de ciudades, alertas, delitos, geo, fuentes, config
assets/             logo.png
scripts/            Herramientas offline (Node)
```

## Cargar un lote nuevo de alertas

```bash
node scripts/merge_alertas.mjs data/incoming/lote_2026-12.json
```

El archivo de entrada debe tener el mismo esquema que `data/alertas.json`:

```json
{ "meta": { ... }, "alertas": [ { "id": "...", "fecha": "2026-12-01T10:00:00", ... } ] }
```

Campos obligatorios en cada alerta: `id`, `fecha` (ISO 8601), `ciudad`, `familia`, `clase`, `fuente`, `enlace`, `prioridad`, `estado_temporal`.

El script:
- Une por `id` sin duplicar (el registro nuevo gana; `leida` del anterior se conserva).
- Recalcula `meta.desde`, `meta.hasta`, `meta.eventos` y `meta.ultima_obstruccion_vial_por_ciudad`.
- Reporta cuántas alertas son nuevas, actualizadas e inválidas, por ciudad.
- Escribe `data/alertas.json` compacto.

## Configuración

`data/config.json`:

```json
{ "fecha_referencia": null, "usuario": { "nombre": "...", "iniciales": "WS", "rol": "Sesión activa" } }
```

`fecha_referencia`: fecha ISO para fijar el tiempo de referencia del demo (null = usa la alerta más reciente).

## Fuentes

Registradas en `data/fuentes.json`. Las 38 fuentes se muestran en la vista Fuentes del demo.
