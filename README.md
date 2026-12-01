# Dapper Security — Demo inDrive Colombia

Demo navegable de Dapper Security para inDrive Colombia. Vistas: Monitor (mapa nacional y panel de alertas), Territorios (delitos por ciudad y mapa local), Alertas (fichas clasificadas de X), Fuentes, Notificaciones, Variables para modelos y Riesgo post-elecciones.

## Requisitos

La interfaz es estática. El asistente de chat requiere despliegue en Vercel (función serverless en `api/chat.js`).

### Desarrollo local con asistente

```bash
npm install
cp .env.local.example .env.local   # o crea .env.local manualmente
npx vercel dev
```

Contenido de `.env.local`:

```
ANTHROPIC_API_KEY=sk-ant-...
# CLAUDE_MODEL=claude-haiku-4-5-20251001   # opcional; ese es el valor por defecto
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
js/core/i18n.js     Motor de internacionalización (es / en)
js/i18n/es.js       Diccionario en español
js/i18n/en.js       Diccionario en inglés
js/views/           Vistas: ciudadMap, chat, notificaciones, variables, riesgo
api/chat.js         Función serverless Vercel para el asistente
data/               JSON de ciudades, alertas, delitos, geo, fuentes, config, riesgo, variables
assets/             logo.png
scripts/            Herramientas offline (Node, no corren en el navegador)
```

## Cargar un lote nuevo de alertas de X

El flujo completo para incorporar un archivo `.xlsx` exportado de la herramienta de X:

### 1. Convertir XLSX a JSON clasificado

```bash
ANTHROPIC_API_KEY=sk-ant-... node scripts/convert_xlsx_alertas.mjs data/incoming/lote_2026-12.xlsx
```

Genera `data/incoming/lote_2026-12_convertido.json`. El script filtra con heurística de seguridad y clasifica con Claude (familia, clase, subtipo, prioridad). Usa caché en `data/incoming/.cache_clasificacion.json` para no reclasificar tweets ya procesados.

### 2. Geocodificar las alertas nuevas

```bash
NOMINATIM_CONTACT=tu@email.com node scripts/geocode_alertas.mjs
```

Actualiza `data/alertas_geo.json` con coordenadas y zonas (localidad/comuna) para Bogotá y Medellín. Requiere conexión a internet (Nominatim + OSM Overpass). Usa caché en `data/cache/nominatim.json`.

### 3. Fusionar con alertas.json

```bash
node scripts/merge_alertas.mjs data/incoming/lote_2026-12_convertido.json
```

El archivo de entrada debe seguir el esquema de `data/alertas.json`:

```json
{ "meta": { ... }, "alertas": [ { "id": "...", "fecha": "2026-12-01T10:00:00", ... } ] }
```

Campos obligatorios en cada alerta: `id`, `fecha` (ISO 8601), `ciudad`, `familia`, `clase`, `fuente`, `enlace`, `prioridad`, `estado_temporal`.

El script:
- Une por `id` sin duplicar (el registro nuevo gana; `leida` del anterior se conserva).
- Recalcula `meta.desde`, `meta.hasta`, `meta.eventos` y `meta.ultima_obstruccion_vial_por_ciudad`.
- Reporta cuántas alertas son nuevas, actualizadas e inválidas, por ciudad.
- Escribe `data/alertas.json` compacto.

## Regenerar data/variables.json

Si se agregan nuevas fuentes de delitos o alertas, regenera el catálogo de variables:

```bash
node scripts/build_variables.mjs
```

Recalcula los conteos de registros en `data/variables.json` a partir de `data/alertas.json` y los archivos `data/delitos/*.json`.

## Verificar i18n

Para detectar claves faltantes entre los diccionarios `es` y `en`:

```bash
node scripts/check_i18n.mjs
```

## Configuración

`data/config.json`:

```json
{
  "fecha_referencia": null,
  "mostrar_matriz_riesgo": false,
  "usuario": { "nombre": "Wendy Sánchez", "iniciales": "WS", "rol": "Sesión activa" }
}
```

- `fecha_referencia`: fecha ISO para fijar el tiempo de referencia del demo (`null` = usa la alerta más reciente).
- `mostrar_matriz_riesgo`: si `true`, muestra la pestaña de matriz en la vista de Riesgo.
- `usuario`: nombre, iniciales y rol que aparecen en el encabezado.

## Fuentes

Registradas en `data/fuentes.json`. Las 38 fuentes (26 cuentas de X, 8 estadísticas y 4 de georreferencia) se muestran en la vista Fuentes del demo.
