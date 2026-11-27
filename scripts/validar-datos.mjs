// Valida data/equipos.json y data/precios.json antes de hacer commit.
// Uso: npm run validar   (o: node scripts/validar-datos.mjs [--base <ref de git>])
// Los errores hacen fallar la validación (código de salida 1). Los avisos se muestran pero no fallan.
// Con git, compara contra --base (por defecto HEAD) para vigilar que el historial solo crezca al final.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const errores = [];
const avisos = [];

/* ---------- Reglas (detalle en CLAUDE.md) ---------- */

const CONDICIONES = ['Internet (cualquier tarjeta)', 'Transferencia o débito', 'Con cupón'];
const PROMO = /^Promo \S/; // "Promo <banco>"
// La primera revisión usó valores que hoy no se aceptan; quedan en el historial sin romperlo.
const FIN_LEGADO = Date.parse('2026-11-25T08:40:00-03:00');
const CONDICIONES_LEGADO = ['Internet', 'Todo medio de pago'];
const PRECIO_MIN = 300000, PRECIO_MAX = 3000000; // fuera de este rango casi seguro es un error de tipeo
const REQ_MIN = 600000, REQ_MAX = 1400000;        // precio pagable exigido a un equipo nuevo
const SALTO = 0.25;                                // variación contra la fila anterior que conviene revisar
const MAX_NUEVOS = 2;                              // equipos nuevos por revisión
const PTS_MAX = { pts_gpu: 50, pts_cpu: 15, pts_ram: 10, pts_ssd: 10, pts_pantalla: 10, pts_resenas: 5 };
const CAMPOS_EQUIPO = ['id', 'solotodo_id', 'equipo', 'gpu', 'cpu', 'ram', 'ssd', 'pantalla', ...Object.keys(PTS_MAX), 'puntaje', 'resena', 'nota'];
const CAMPOS_PRECIO = ['fecha', 'equipo_id', 'tienda', 'precio', 'condicion', 'precio_normal', 'url', 'nota', 'stock'];
const RASTREO = /[?&#](utm_[a-z]+|gclid|fbclid|aff[a-z_]*|ref|tag|tracking[a-z_]*)=/i;
const FECHA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00-0[34]:00$/;

const i = process.argv.indexOf('--base');
const BASE = i > -1 ? process.argv[i + 1] : 'HEAD';
const BASE_EXPLICITA = i > -1;

/* ---------- Utilidades ---------- */

const t = (s) => Date.parse(s);
const clp = (n) => '$' + Math.round(n).toLocaleString('es-CL');
const canon = (o) => JSON.stringify(o, Object.keys(o).sort());
const legado = (p) => t(p.fecha) <= FIN_LEGADO;

const leer = (ruta) => {
  try { return JSON.parse(readFileSync(new URL('../' + ruta, import.meta.url), 'utf8')).rows ?? []; }
  catch (e) { errores.push(`${ruta}: no es JSON válido (${e.message})`); return []; }
};

// Filas del archivo en la versión BASE de git, o null si no se puede (sin git, sin commits, archivo nuevo).
const leerBase = (ruta) => {
  try {
    const txt = execFileSync('git', ['show', `${BASE}:${ruta}`], { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
    return JSON.parse(txt).rows ?? [];
  } catch { return null; }
};

const equipos = leer('data/equipos.json');
const precios = leer('data/precios.json');
const baseEquipos = leerBase('data/equipos.json');
const basePrecios = leerBase('data/precios.json');
if (basePrecios == null || baseEquipos == null) {
  (BASE_EXPLICITA ? errores : avisos).push(`No se pudo leer la versión ${BASE} en git: no se revisa que el historial solo crezca al final.`);
}

/* ---------- equipos.json ---------- */

const ids = new Set();
const solotodo = new Set();
equipos.forEach((e, n) => {
  const d = `equipos[${n}] (${e.id})`;
  if (!/^[a-z0-9-]+$/.test(e.id ?? '')) errores.push(`${d}: id inválido (solo minúsculas, números y guiones)`);
  if (ids.has(e.id)) errores.push(`${d}: id repetido`);
  ids.add(e.id);
  Object.keys(e).filter((k) => !CAMPOS_EQUIPO.includes(k)).forEach((k) => errores.push(`${d}: campo desconocido "${k}"`));
  if ('solotodo_id' in e) {
    if (!Number.isInteger(e.solotodo_id) || e.solotodo_id <= 0) errores.push(`${d}: solotodo_id debe ser un entero positivo`);
    else if (solotodo.has(e.solotodo_id)) errores.push(`${d}: solotodo_id repetido`);
    solotodo.add(e.solotodo_id);
  }
  ['equipo', 'gpu', 'cpu', 'ram', 'ssd', 'pantalla'].forEach((k) => { if (!e[k]) errores.push(`${d}: falta ${k}`); });
  ['resena', 'nota'].forEach((k) => { if (typeof e[k] !== 'string') errores.push(`${d}: ${k} debe ser texto (puede ir vacío)`); });
  let suma = 0;
  Object.entries(PTS_MAX).forEach(([k, max]) => {
    if (!Number.isInteger(e[k])) { errores.push(`${d}: ${k} debe ser un entero`); suma = NaN; return; }
    if (e[k] < 0 || e[k] > max) errores.push(`${d}: ${k} = ${e[k]} fuera de la escala (0 a ${max})`);
    suma += e[k];
  });
  if (!Number.isNaN(suma) && suma !== e.puntaje) errores.push(`${d}: puntaje ${e.puntaje} no coincide con la suma ${suma}`);
});

/* ---------- precios.json: cada fila ---------- */

const ahora = Date.now();
const vistas = new Set();
let anterior = '';
precios.forEach((p, n) => {
  const d = `precios[${n}] (${p.fecha?.slice(0, 16)} · ${p.equipo_id} · ${p.tienda})`;
  Object.keys(p).filter((k) => !CAMPOS_PRECIO.includes(k)).forEach((k) => errores.push(`${d}: campo desconocido "${k}"`));

  if (!FECHA.test(p.fecha ?? '')) errores.push(`${d}: fecha con formato inválido (${p.fecha}); usar 2026-11-27T15:59:00-03:00`);
  else if (t(p.fecha) > ahora + 3600e3) errores.push(`${d}: fecha en el futuro`);
  if (anterior && t(p.fecha) < t(anterior)) errores.push(`${d}: las filas deben ir en orden de fecha`);
  anterior = p.fecha;

  if (!ids.has(p.equipo_id)) errores.push(`${d}: equipo_id no existe en equipos.json`);
  if (!p.tienda || !p.condicion) errores.push(`${d}: falta tienda o condición`);
  const clave = `${p.fecha}|${p.equipo_id}|${p.tienda}`;
  if (vistas.has(clave)) errores.push(`${d}: fila repetida (misma fecha, equipo y tienda)`);
  vistas.add(clave);

  if (!Number.isInteger(p.precio)) errores.push(`${d}: precio debe ser un entero en CLP`);
  else if (p.precio < PRECIO_MIN || p.precio > PRECIO_MAX) errores.push(`${d}: precio ${clp(p.precio)} fuera de rango (${clp(PRECIO_MIN)} a ${clp(PRECIO_MAX)}); ¿error de tipeo?`);
  if (p.precio_normal != null) {
    if (!Number.isInteger(p.precio_normal)) errores.push(`${d}: precio_normal debe ser un entero o null`);
    else if (Number.isInteger(p.precio) && p.precio_normal < p.precio) errores.push(`${d}: precio_normal ${clp(p.precio_normal)} es menor que el precio ${clp(p.precio)}`);
  }

  if (p.condicion && !CONDICIONES.includes(p.condicion) && !PROMO.test(p.condicion)) {
    if (!(CONDICIONES_LEGADO.includes(p.condicion) && legado(p))) {
      errores.push(`${d}: condición "${p.condicion}" no permitida; usar ${CONDICIONES.map((c) => `"${c}"`).join(', ')} o "Promo <banco>"`);
    }
  }
  if (p.stock != null) {
    if (p.stock !== 'agotado') errores.push(`${d}: stock solo puede ser "agotado"`);
    else if (!legado(p)) errores.push(`${d}: las filas nuevas no llevan stock; si la tienda está agotada, no se agrega la fila (regla 4)`);
  }

  if (!/^https:\/\//.test(p.url ?? '')) errores.push(`${d}: url debe empezar con https://`);
  else if (RASTREO.test(p.url)) errores.push(`${d}: url con parámetros de rastreo o afiliado; usar el link directo`);
  if (typeof p.nota !== 'string') errores.push(`${d}: nota debe ser texto (puede ir vacío)`);
});

/* ---------- precios.json: historial contra git ---------- */

let nuevas = null; // filas agregadas respecto de BASE
if (basePrecios) {
  const comunes = Math.min(precios.length, basePrecios.length);
  const cambio = Array.from({ length: comunes }, (_, n) => n).find((n) => canon(precios[n]) !== canon(basePrecios[n]));
  if (cambio != null) {
    const b = basePrecios[cambio];
    errores.push(`precios[${cambio}] (${b.fecha?.slice(0, 16)} · ${b.equipo_id} · ${b.tienda}) cambió o se borró respecto de ${BASE}: las filas antiguas no se editan ni se borran, solo se agregan al final (regla 1)`);
  } else if (precios.length < basePrecios.length) {
    errores.push(`precios.json tiene ${precios.length} filas y ${BASE} tenía ${basePrecios.length}: no se borran filas del historial (regla 1)`);
  } else {
    nuevas = precios.slice(basePrecios.length);
  }
}

if (nuevas && nuevas.length) {
  const fechas = new Set(nuevas.map((p) => p.fecha));
  if (fechas.size > 1) avisos.push(`Las filas nuevas tienen ${fechas.size} fechas distintas (${[...fechas].map((f) => f.slice(0, 16)).join(', ')}). Todas las filas de una revisión llevan la misma fecha (regla 2).`);
  const fechasBase = new Set(basePrecios.map((p) => p.fecha));
  fechas.forEach((f) => { if (fechasBase.has(f)) avisos.push(`Se agregaron filas a una revisión que ya estaba registrada (${f.slice(0, 16)}).`); });
}

// Saltos grandes contra la fila anterior de la misma tienda y equipo: suele ser un error de tipeo.
const ultima = precios.length ? Math.max(...precios.map((p) => t(p.fecha))) : 0;
// Sin git se revisa la última revisión; si el historial cambió, ya hay un error y no se suman avisos.
const revisar = nuevas ?? (basePrecios ? [] : precios.filter((p) => t(p.fecha) === ultima));
revisar.forEach((p) => {
  const n = precios.indexOf(p);
  const prev = precios.slice(0, n).reverse().find((q) => q.equipo_id === p.equipo_id && q.tienda === p.tienda && t(q.fecha) < t(p.fecha));
  if (prev && Number.isInteger(p.precio) && Math.abs(p.precio - prev.precio) / prev.precio > SALTO) {
    avisos.push(`${p.equipo_id} en ${p.tienda}: pasó de ${clp(prev.precio)} a ${clp(p.precio)} (${p.fecha.slice(0, 16)}). Confirma que no sea un error de tipeo.`);
  }
});

/* ---------- Equipos nuevos y equipos sin precios ---------- */

equipos.filter((e) => !precios.some((p) => p.equipo_id === e.id)).forEach((e) => {
  avisos.push(`${e.id} no tiene ninguna fila de precios: no aparece en el ranking.`);
});

if (baseEquipos) {
  const antes = new Set(baseEquipos.map((e) => e.id));
  const nuevos = equipos.filter((e) => !antes.has(e.id));
  if (nuevos.length > MAX_NUEVOS) avisos.push(`Se agregaron ${nuevos.length} equipos nuevos; el máximo por revisión es ${MAX_NUEVOS}.`);
  nuevos.forEach((e) => {
    const actuales = precios.filter((p) => p.equipo_id === e.id && t(p.fecha) === ultima && Number.isInteger(p.precio));
    if (!actuales.length) { avisos.push(`Equipo nuevo ${e.id}: no tiene precio en la última revisión (requisito: con stock).`); return; }
    const mejor = Math.min(...actuales.map((p) => p.precio));
    if (mejor < REQ_MIN || mejor > REQ_MAX) avisos.push(`Equipo nuevo ${e.id}: su mejor precio (${clp(mejor)}) está fuera del requisito de ${clp(REQ_MIN)} a ${clp(REQ_MAX)}.`);
  });
}

/* ---------- Los cálculos de la página no deben fallar con estos datos ---------- */

try {
  const { calcActual, calcSerie, calcOfertas } = require('../app.js');
  const actual = calcActual(equipos, precios);
  calcSerie(equipos, precios); calcOfertas(equipos, precios);
  const top = actual.find((r) => r.disponible);
  console.log(`Equipos: ${equipos.length} · Filas de precios: ${precios.length} · Revisiones: ${new Set(precios.map((p) => p.fecha)).size}`);
  if (nuevas) console.log(`Filas nuevas respecto de ${BASE}: ${nuevas.length}`);
  if (top) console.log(`Primero del ranking: ${top.equipo} a ${clp(top.precio_actual)} en ${top.tienda}`);
} catch (e) { errores.push('Los cálculos de app.js fallaron: ' + e.message); }

if (avisos.length) console.warn(`\n${avisos.length} aviso(s):\n- ` + avisos.join('\n- '));
if (errores.length) {
  console.error(`\n${errores.length} problema(s):\n- ` + errores.join('\n- '));
  process.exit(1);
}
console.log('\nDatos OK');
