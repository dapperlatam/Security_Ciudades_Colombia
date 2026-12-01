// js/core/data.js
// Carga todos los archivos de datos en paralelo y los retorna como un objeto.

export async function loadAllData() {
  const [
    ciudades,
    alertasRaw,
    bogota,
    medellin,
    cali,
    bucaramanga,
    geoColombia,
    geoBogota,
    geoMedellin,
    fuentes,
    config,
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
    fetch('./data/fuentes.json').then(r => r.json()),
    fetch('./data/config.json').then(r => r.json()),
  ]);

  // Fecha de referencia: config o la alerta más reciente (siempre UTC)
  const alertasOrdenadas = [...alertasRaw.alertas].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const REF = new Date((config.fecha_referencia || alertasOrdenadas[0].fecha) + 'Z');

  // Anotar cada alerta con estado_mostrado y vigente (sin tocar alertas.json)
  alertasRaw.alertas.forEach(a => {
    a.tipo_temporal = a.estado_temporal;
    const horas = (REF - new Date(a.fecha + 'Z')) / 3_600_000;
    if (a.estado_temporal === 'Alerta en curso') {
      a.vigente = horas <= 24;
      a.estado_mostrado = a.vigente ? 'Alerta en curso' : 'Alerta pasada';
    } else if (a.estado_temporal === 'Alerta anticipada') {
      a.vigente = horas <= 72;
      a.estado_mostrado = a.vigente ? 'Alerta anticipada' : 'Alerta pasada';
    } else {
      a.vigente = false;
      a.estado_mostrado = a.estado_temporal;
    }
  });

  // Resumen de estados en desarrollo
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    const resumen = {};
    alertasRaw.alertas.forEach(a => { resumen[a.estado_mostrado] = (resumen[a.estado_mostrado] || 0) + 1; });
    console.log('[Dapper Security] Resumen de estados de alerta:', resumen);
  }

  // Mapa de fuentes de X por nombre_en_alertas
  const fuentesMap = {};
  fuentes.fuentes.filter(f => f.nombre_en_alertas).forEach(f => {
    fuentesMap[f.nombre_en_alertas] = f;
  });

  // Fuente oficial de delitos por ciudad
  const fuentesDelitos = {};
  Object.entries(fuentes.delitos_por_ciudad).forEach(([ciudad, fuenteId]) => {
    const f = fuentes.fuentes.find(x => x.id === fuenteId);
    if (f) fuentesDelitos[ciudad] = f;
  });

  return {
    ciudades,
    alertas: alertasRaw,
    delitos: { bogota, medellin, cali, bucaramanga },
    geo: { colombia: geoColombia, bogota: geoBogota, medellin: geoMedellin },
    fuentes: fuentes.fuentes,
    fuentesMap,
    fuentesDelitos,
    config,
    REF,
  };
}
