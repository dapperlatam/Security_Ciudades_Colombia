// scripts/extract_data.mjs
// Lee index.html línea a línea (streaming), extrae variables de datos y el PNG del logo.
import { createReadStream } from 'fs';
import { createInterface } from 'readline';
import { writeFileSync, mkdirSync } from 'fs';

const FILE = 'index.html';

const rl = createInterface({ input: createReadStream(FILE), crlfDelay: Infinity });
const dataLines = {};
let firstPng = null;
let lineNum = 0;

for await (const line of rl) {
  lineNum++;

  // Detectar líneas de datos: const NOMBRE = ...;
  // La línea COMPLETA debe empezar con "const " y la variable debe ser ALL_CAPS_WITH_UNDERSCORE
  const m = line.match(/^const ([A-Z][A-Z0-9_]+) = ([\s\S]*);$/);
  if (m) {
    const name = m[1];
    const value = m[2];
    dataLines[name] = value;
    console.log(`  Línea ${lineNum}: encontrada ${name} (${value.length} chars)`);
    continue;
  }

  // Extraer primer PNG base64
  if (!firstPng) {
    const imgMatch = line.match(/src="data:image\/png;base64,([^"]+)"/);
    if (imgMatch) {
      firstPng = imgMatch[1];
      console.log(`  Línea ${lineNum}: PNG encontrado (${firstPng.length} chars base64)`);
    }
  }
}

console.log(`\nVariables encontradas: ${Object.keys(dataLines).join(', ')}`);

// Mapa variable → archivo de salida
const MAP = {
  CIUDADES:        'data/ciudades.json',
  DATOS_BOGOTA:    'data/delitos/bogota.json',
  DATOS_MEDELLIN:  'data/delitos/medellin.json',
  DATOS_CALI:      'data/delitos/cali.json',
  DATOS_BUCARAMANGA: 'data/delitos/bucaramanga.json',
  GEO_COLOMBIA:    'data/geo/colombia.topo.json',
  GEO_BOGOTA:      'data/geo/bogota_localidades.geojson',
  GEO_MEDELLIN:    'data/geo/medellin_comunas.geojson',
  ALERTAS_DATA:    'data/alertas.json',
};

let ok = 0, err = 0;
for (const [varName, outFile] of Object.entries(MAP)) {
  if (!dataLines[varName]) {
    console.warn(`  ADVERTENCIA: ${varName} no encontrada en index.html`);
    err++;
    continue;
  }
  try {
    // Parsear como JSON (las variables son JSON válido)
    const parsed = JSON.parse(dataLines[varName]);
    writeFileSync(outFile, JSON.stringify(parsed));
    const size = Buffer.byteLength(dataLines[varName], 'utf8');
    console.log(`  Escribió ${outFile} (${(size/1024).toFixed(0)} KB)`);
    ok++;
  } catch (e) {
    console.error(`  ERROR parseando ${varName}: ${e.message}`);
    err++;
  }
}

// Escribir PNG
if (firstPng) {
  const buf = Buffer.from(firstPng, 'base64');
  writeFileSync('assets/logo.png', buf);
  console.log(`  Escribió assets/logo.png (${buf.length} bytes)`);
} else {
  console.warn('  ADVERTENCIA: no se encontró PNG en index.html');
}

console.log(`\nFin: ${ok} JSON escritos, ${err} errores.`);
