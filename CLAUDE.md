# Demo Dapper Security (inDrive)

## Qué es
Demo navegable de Dapper Security, la vertical de inteligencia de seguridad de Dapper, para inDrive Colombia. Muestra alertas de X clasificadas, perfiles de delitos por ciudad y mapas. Es un demo con datos preprocesados, no un producto en producción. Prioridad: que se vea real, útil y sin errores en una reunión con el equipo de seguridad y el equipo de producto de inDrive (que trabaja en inglés).

## Contexto del cliente
- inDrive quiere pasar de herramientas reactivas a proactivas. Tiene una herramienta de "zonas de riesgo" para conductores alimentada con reportes internos; nuestro mapa de calor debe poder alimentarla.
- Su prioridad 1 es un modelo de risk scoring que construyen internamente; Dapper aporta variables externas (contexto e información institucional).
- Caso de uso operativo: entender qué evento (cierre, manifestación, operativo) afectó la operación en una zona y hora.
- Ciudades del demo: Bogotá y Medellín (con mapa por localidad o comuna), Cali y Bucaramanga (solo nivel ciudad).

## Estructura
- index.html, css/app.css, js/main.js, js/core/*, js/views/*
- data/: ciudades.json, alertas.json, delitos/*.json, geo/*, fuentes.json
- scripts/: procesamiento offline (Node). Nada de esto corre en el navegador.
- assets/: logo.png y otros estáticos

## Reglas
- Los datos de delitos y las fuentes NO se amplían ni se reextraen. Solo se edita el demo. Las fuentes oficiales salen de data/fuentes.json.
- Nunca abrir archivos de datos grandes con el editor; usar scripts.
- Todo texto visible pasa por i18n (es y en). Los textos originales de los tweets no se traducen.
- Estilo de los textos nuevos: frases cortas, sin "—" ni "·" como separador; usar comas.
- La marca es "Dapper Security". No llamar a Dapper "plataforma" ni presentarla como GovTech.
- Mantener el look actual (modo oscuro berenjena, clase body.ops, fuente Outfit, tarjetas con esquinas).
- Probar en 1280, 768 y 390 px de ancho. Cero errores en consola.
- Commit al final de cada fase con un mensaje claro.
