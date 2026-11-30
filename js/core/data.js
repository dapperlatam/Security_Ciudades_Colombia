// js/core/data.js
// Carga todos los archivos de datos en paralelo y los retorna como un objeto.

export async function loadAllData() {
  const [
    ciudades,
    alertas,
    bogota,
    medellin,
    cali,
    bucaramanga,
    geoColombia,
    geoBogota,
    geoMedellin,
  ] = await Promise.all([
    fetch('./data/ciudades.json').then(r => r.json()),
    fetch('./data/alertas.json').then(r => r.json()),
    fetch('./data/delitos/bogota.json').then(r => r.json()),
    fetch('./data/delitos/medellin.json').then(r => r.json()),
    fetch('./data/delitos/cali.json').then(r => r.json()),
    fetch('./data/delitos/bucaramanga.json').then(r => r.json()),
    fetch('./data/geo/colombia.topo.json').then(r => r.json()),
    fetch('./data/geo/bogota_localidades.geojson').then(r => r.json()),
    fetch('./data/geo/medellin_comunas.geojson').then(r => r.json()),
  ]);

  return {
    ciudades,
    alertas,
    delitos: { bogota, medellin, cali, bucaramanga },
    geo: { colombia: geoColombia, bogota: geoBogota, medellin: geoMedellin },
  };
}
