# Dapper Security — Demo inDrive Colombia

Demo navegable de Dapper Security para inDrive Colombia. Tres vistas: Monitor (mapa nacional + panel de alertas), Territorios (delitos por ciudad y mapa local) y Alertas (fichas clasificadas de X). Vista adicional de Fuentes y metodología.

## Requisitos

Solo un servidor estático. No hay bundler ni dependencias de Node en producción.

```bash
npx serve .
```

Abre en `http://localhost:3000`.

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
