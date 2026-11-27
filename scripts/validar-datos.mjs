// Valida data/equipos.json y data/precios.json antes de hacer commit.
// Uso: npm run validar   (o: node scripts/validar-datos.mjs)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const errores = [];
const leer = (ruta) => {
  try { return JSON.parse(readFileSync(new URL('../' + ruta, import.meta.url), 'utf8')); }
  catch (e) { errores.push(`${ruta}: no es JSON válido (${e.message})`); return { rows: [] }; }
};

const equipos = leer('data/equipos.json').rows ?? [];
const precios = leer('data/precios.json').rows ?? [];
const ids = new Set();
const PTS = ['pts_gpu', 'pts_cpu', 'pts_ram', 'pts_ssd', 'pts_pantalla', 'pts_resenas'];

equipos.forEach((e, i) => {
  const d = `equipos[${i}] (${e.id})`;
  if (!/^[a-z0-9-]+$/.test(e.id ?? '')) errores.push(`${d}: id inválido`);
  if (ids.has(e.id)) errores.push(`${d}: id repetido`);
  ids.add(e.id);
  ['equipo', 'gpu', 'cpu', 'ram', 'ssd', 'pantalla'].forEach((k) => { if (!e[k]) errores.push(`${d}: falta ${k}`); });
  const suma = PTS.reduce((s, k) => s + (Number.isInteger(e[k]) ? e[k] : NaN), 0);
  if (Number.isNaN(suma)) errores.push(`${d}: faltan puntos por criterio`);
  else if (suma !== e.puntaje) errores.push(`${d}: puntaje ${e.puntaje} no coincide con la suma ${suma}`);
});

const fechaOk = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00-0[34]:00$/;
let anterior = '';
precios.forEach((p, i) => {
  const d = `precios[${i}] (${p.equipo_id} · ${p.tienda})`;
  if (!fechaOk.test(p.fecha ?? '')) errores.push(`${d}: fecha con formato inválido (${p.fecha})`);
  if (anterior && new Date(p.fecha) < new Date(anterior)) errores.push(`${d}: las filas deben ir en orden de fecha`);
  anterior = p.fecha;
  if (!ids.has(p.equipo_id)) errores.push(`${d}: equipo_id no existe en equipos.json`);
  if (!Number.isInteger(p.precio) || p.precio < 100000) errores.push(`${d}: precio inválido`);
  if (p.precio_normal != null && !Number.isInteger(p.precio_normal)) errores.push(`${d}: precio_normal inválido`);
  if (!/^https:\/\//.test(p.url ?? '')) errores.push(`${d}: url debe empezar con https://`);
  if (!p.tienda || !p.condicion) errores.push(`${d}: falta tienda o condición`);
  if (p.stock != null && p.stock !== 'agotado') errores.push(`${d}: stock solo puede ser "agotado"`);
});

// Los cálculos de la página no deben fallar con estos datos.
try {
  const { calcActual, calcSerie, calcOfertas } = require('../app.js');
  const actual = calcActual(equipos, precios);
  calcSerie(equipos, precios); calcOfertas(equipos, precios);
  const top = actual.find((r) => r.disponible);
  console.log(`Equipos: ${equipos.length} · Filas de precios: ${precios.length} · Revisiones: ${new Set(precios.map((p) => p.fecha)).size}`);
  if (top) console.log(`Primero del ranking: ${top.equipo} a $${top.precio_actual.toLocaleString('es-CL')} en ${top.tienda}`);
} catch (e) { errores.push('Los cálculos de app.js fallaron: ' + e.message); }

if (errores.length) {
  console.error(`\n${errores.length} problema(s):\n- ` + errores.join('\n- '));
  process.exit(1);
}
console.log('Datos OK');
