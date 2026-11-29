// Revisión automática de precios (la corre GitHub Actions cada hora; ver docs/automatizacion.md).
// Uso: node scripts/revisar-precios.mjs [--dry]
//   --dry  muestra la revisión sin escribir data/precios.json
// Fuentes, en orden de preferencia:
//   1. La página de la tienda, cuando se puede leer (Paris, Tecnomas, OPC Store).
//   2. La API pública de SoloTodo, si su dato tiene menos de 6 horas (SoloTodo revisa Falabella y Ripley cada ~3 horas).
// Agrega una revisión al final de data/precios.json solo si cambió algo (precio, condición o tiendas con stock).
// Si una tienda que tenía stock en la revisión anterior no se pudo verificar (bloqueo, página caída, dato viejo en
// SoloTodo), conserva su último precio verificado hasta 24 horas, con la nota "Sin verificar desde dd-mm hh:mm (motivo)".
// Pasadas las 24 horas, la tienda queda como sin stock. Así una falla puntual no muestra un "sin stock" falso ni detiene
// la revisión de las demás tiendas.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const DRY = process.argv.includes('--dry');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const API = 'https://publicapi.solotodo.com';
const FRESCO_MS = 6 * 3600e3;
const MANTENER_MS = 24 * 3600e3;
const SIN_VERIFICAR = 'Sin verificar desde';
const PRECIO_MIN = 300000, PRECIO_MAX = 3000000;

// En estas tiendas el precio oferta de SoloTodo exige la tarjeta de la tienda: se usa el precio normal.
const TARJETA_TIENDA = { Falabella: 'Tarjeta CMR', Paris: 'Tarjeta Cencosud', Ripley: 'Tarjeta Ripley', Lider: 'Lider BCI', Hites: 'Tarjeta Hites', 'La Polar': 'Tarjeta La Polar', Abcdin: 'Tarjeta Abcdin' };
// En estas el precio oferta es por transferencia o débito.
const OFERTA_TRANSFERENCIA = new Set(['Tecnomas', 'PC Factory', 'SP Digital', 'Winpy']);
// Marketplaces con vendedores de terceros: no se usan.
const EXCLUIDAS = new Set(['Mercado Libre']);

const clp = (n) => '$' + Math.round(n).toLocaleString('es-CL').replace(/,/g, '.');
const nombreTienda = (s) => s.replace(/\.cl$/i, '').trim();
const limpiarUrl = (u) => { const x = new URL(u); x.search = ''; x.hash = ''; return x.toString(); };
const host = (u) => new URL(u).hostname.replace(/^www\./, '');

const NAVEGADOR = { 'user-agent': UA, 'accept-language': 'es-CL,es;q=0.9' };
async function pedir(url, comoJson, headers = NAVEGADOR) {
  let ultimo;
  for (let intento = 0; intento < 3; intento++) {
    try {
      const r = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(25000) });
      if (r.status === 429 || r.status >= 500) {
        const espera = Math.min(30, +r.headers.get('retry-after') || 5 * (intento + 1));
        ultimo = new Error('HTTP ' + r.status);
        await new Promise((res) => setTimeout(res, espera * 1000));
        continue;
      }
      if (!r.ok) { const e = new Error('HTTP ' + r.status); e.final = true; e.status = r.status; throw e; }
      return comoJson ? await r.json() : await r.text();
    } catch (e) {
      ultimo = e;
      if (e.final) break;
      await new Promise((res) => setTimeout(res, 1500 * (intento + 1)));
    }
  }
  throw ultimo;
}

// Fecha de Chile con su offset, sin segundos: 2026-11-27T17:07:00-03:00
function fechaChile(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const off = p.timeZoneName.replace('GMT', '') || '+00:00';
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00${off}`;
}

/* ---------- Lectura directa en la tienda ---------- */

// Extrae el objeto JSON que empieza en t[i] ('{'), respetando strings.
function objetoEn(t, i) {
  let nivel = 0, enStr = false;
  for (let j = i; j < t.length; j++) {
    const c = t[j];
    if (enStr) { if (c === '\\') j++; else if (c === '"') enStr = false; continue; }
    if (c === '"') enStr = true;
    else if (c === '{') nivel++;
    else if (c === '}' && --nivel === 0) return JSON.parse(t.slice(i, j + 1));
  }
  throw new Error('JSON incompleto');
}

function ofertasLd(t) {
  const out = [];
  for (const m of t.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try { const j = JSON.parse(m[1]); for (const x of [].concat(j['@graph'] || j)) if (x.offers) out.push(...[].concat(x.offers)); } catch { /* bloque inválido */ }
  }
  return out;
}

// Cada lector devuelve { stock: false } o { stock: true, precio, precio_normal, condicion, nota }.
const LECTORES = {
  'paris.cl': async (url) => {
    const t = (await pedir(url)).replace(/\\"/g, '"');
    const i = t.indexOf('"prices":{"regular"');
    if (i < 0) throw new Error('la página no trae precios');
    const pr = objetoEn(t, i + '"prices":'.length);
    const monto = (x) => x?.value?.centAmount ?? null;
    const regular = monto(pr.regular), oferta = monto(pr.offer);
    const precio = oferta ?? regular;
    const tarjeta = /cencosud/i.test(pr.paymentMethod?.method || '') ? monto(pr.paymentMethod) : null;
    const stock = /agregar al carro/i.test(t) && !/agotado/i.test(t);
    if (!stock) return { stock: false };
    return {
      stock, precio, precio_normal: regular > precio ? regular : null, condicion: 'Internet (cualquier tarjeta)',
      nota: tarjeta && tarjeta < precio ? `Con Tarjeta Cencosud: ${clp(tarjeta)}` : ''
    };
  },
  'tecnomas.cl': async (url, ref) => {
    // El precio del JSON-LD es el de transferencia o débito (el más bajo de la tienda).
    // El de otros medios de pago se toma de SoloTodo solo si su precio oferta coincide con el de la página.
    const o = ofertasLd(await pedir(url)).find((x) => x.price);
    if (!o) throw new Error('la página no trae precio');
    if (!/InStock/i.test(o.availability || '')) return { stock: false };
    const precio = Math.round(+o.price);
    const normal = ref && Math.round(+ref.offer_price) === precio ? Math.round(+ref.normal_price) : null;
    if (normal === precio) return { stock: true, precio, precio_normal: null, condicion: 'Internet (cualquier tarjeta)', nota: 'Mismo precio con todo medio de pago' };
    if (normal > precio) return { stock: true, precio, precio_normal: normal, condicion: 'Transferencia o débito', nota: `Con otros medios de pago: ${clp(normal)}` };
    return { stock: true, precio, precio_normal: null, condicion: 'Transferencia o débito', nota: '' };
  },
  'opcstore.cl': async (url) => {
    // Shopify responde 429 a un user-agent de navegador desde un script; sin él responde normal.
    const j = await pedir(limpiarUrl(url).replace(/\/$/, '') + '.js', true, { accept: 'application/json' });
    if (!j.available) return { stock: false };
    const precio = Math.round(j.price / 100), lista = j.compare_at_price ? Math.round(j.compare_at_price / 100) : null;
    return { stock: true, precio, precio_normal: lista > precio ? lista : null, condicion: 'Internet (cualquier tarjeta)', nota: '' };
  }
};
const lector = (url) => { try { return LECTORES[host(url)]; } catch { return null; } };

/* ---------- SoloTodo ---------- */

function desdeSoloTodo(tienda, reg, normalPrevio) {
  const normal = Math.round(+reg.normal_price), oferta = Math.round(+reg.offer_price);
  const hora = new Date(reg.timestamp).toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fuente = `Fuente: SoloTodo (${hora})`;
  if (TARJETA_TIENDA[tienda]) {
    return { precio: normal, condicion: 'Internet (cualquier tarjeta)', precio_normal: normalPrevio > normal ? normalPrevio : null,
      nota: (oferta < normal ? `Con ${TARJETA_TIENDA[tienda]}: ${clp(oferta)}. ` : '') + fuente };
  }
  if (OFERTA_TRANSFERENCIA.has(tienda) && oferta < normal) {
    return { precio: oferta, condicion: 'Transferencia o débito', precio_normal: normal, nota: `Con otros medios de pago: ${clp(normal)}. ` + fuente };
  }
  return { precio: normal, condicion: 'Internet (cualquier tarjeta)', precio_normal: normalPrevio > normal ? normalPrevio : null,
    nota: (oferta < normal ? `Precio oferta ${clp(oferta)} con condición sin verificar. ` : '') + fuente };
}

/* ---------- Revisión ---------- */

const leer = (f) => JSON.parse(readFileSync(RAIZ + f, 'utf8'));
const equipos = leer('data/equipos.json').rows;
const precios = leer('data/precios.json').rows;
const ultimaFecha = precios.reduce((a, p) => (Date.parse(p.fecha) > Date.parse(a) ? p.fecha : a), precios[0].fecha);
const ultima = precios.filter((p) => p.fecha === ultimaFecha);
// "2026-11-28T12:16:00-03:00" -> "28-11 12:16" (las fechas ya vienen en hora de Chile).
const fechaCorta = (f) => `${f.slice(8, 10)}-${f.slice(5, 7)} ${f.slice(11, 16)}`;
const previa = (id, tienda) => precios.filter((p) => p.equipo_id === id && p.tienda === tienda).at(-1);

const tiendas = Object.fromEntries((await pedir(API + '/stores/?page_size=500', true)).map((s) => [s.id, nombreTienda(s.name)]));
const ahora = Date.now();
const filas = [];
const sinVerificar = [];
const avisos = [];

for (const e of equipos) {
  const entidades = e.solotodo_id ? await pedir(`${API}/products/${e.solotodo_id}/entities/`, true) : [];
  // Estado por tienda: { fila } con stock, { agotado: true } confirmado sin stock, o { error } si no se pudo leer.
  const estado = new Map();

  // 1. Lectura directa: URL del historial y, si no hay, la de SoloTodo.
  const urls = new Map();
  for (const p of precios.filter((x) => x.equipo_id === e.id)) if (lector(p.url)) urls.set(p.tienda, p.url);
  for (const en of [...entidades].sort((a, b) => Date.parse(b.last_updated) - Date.parse(a.last_updated))) {
    const t = tiendas[en.store];
    if (t && en.is_visible && lector(en.external_url) && !urls.has(t)) urls.set(t, limpiarUrl(en.external_url));
  }
  for (const [tienda, url] of urls) {
    try {
      const ref = entidades.filter((x) => tiendas[x.store] === tienda && x.active_registry).sort((a, b) => Date.parse(b.active_registry.timestamp) - Date.parse(a.active_registry.timestamp))[0]?.active_registry;
      const r = await lector(url)(url, ref);
      if (!r.stock) { estado.set(tienda, { agotado: true }); continue; }
      const prev = previa(e.id, tienda);
      if (r.precio_normal == null && prev?.precio_normal > r.precio) r.precio_normal = prev.precio_normal;
      estado.set(tienda, { fila: { tienda, ...r, url, nota: [r.nota, 'Leído en la tienda'].filter(Boolean).join('. ') } });
    } catch (err) {
      // 404 o 410: la tienda retiró la página del producto, así que no se puede comprar.
      if (err.status === 404 || err.status === 410) { estado.set(tienda, { agotado: true }); continue; }
      estado.set(tienda, { error: err.message });
    }
  }

  // 2. SoloTodo para el resto (y de respaldo si la lectura directa falló).
  const porTienda = new Map();
  for (const en of entidades) {
    const tienda = tiendas[en.store];
    if (!tienda || EXCLUIDAS.has(tienda) || !en.is_visible) continue;
    const reg = en.active_registry;
    const fresco = reg ? ahora - Date.parse(reg.timestamp) < FRESCO_MS : ahora - Date.parse(en.last_pricing_update || en.last_updated) < FRESCO_MS;
    if (!fresco) continue;
    const cur = porTienda.get(tienda);
    if (!reg || !reg.is_available) { if (!cur) porTienda.set(tienda, { agotado: true }); continue; }
    const prev = previa(e.id, tienda);
    const f = { tienda, ...desdeSoloTodo(tienda, reg, prev?.precio_normal ?? null), url: prev?.url || limpiarUrl(en.external_url) };
    if (!cur?.fila || f.precio < cur.fila.precio) porTienda.set(tienda, { fila: f });
  }
  for (const [tienda, s] of porTienda) {
    const actual = estado.get(tienda);
    if (!actual || (actual.error && s.fila)) estado.set(tienda, s);
  }

  // 3. Resultado del equipo.
  for (const [tienda, s] of estado) {
    if (s.fila) {
      const f = s.fila;
      if (!Number.isInteger(f.precio) || f.precio < PRECIO_MIN || f.precio > PRECIO_MAX) { avisos.push(`${e.id} en ${tienda}: precio ${f.precio} fuera de rango, se omite`); continue; }
      if (f.precio_normal != null && f.precio_normal < f.precio) f.precio_normal = null;
      filas.push({ equipo_id: e.id, ...f });
    }
  }
  // 4. Tiendas con stock en la revisión anterior que ahora no se pudieron verificar: se conserva su último precio
  // verificado hasta MANTENER_MS. Después quedan como sin stock.
  for (const p of ultima.filter((x) => x.equipo_id === e.id)) {
    const s = estado.get(p.tienda);
    if (s && !s.error) continue;
    const motivo = s?.error || 'sin dato reciente';
    const verificada = precios.filter((x) => x.equipo_id === e.id && x.tienda === p.tienda && !(x.nota || '').startsWith(SIN_VERIFICAR)).at(-1);
    const desde = verificada?.fecha ?? p.fecha;
    if (ahora - Date.parse(desde) >= MANTENER_MS) {
      avisos.push(`${e.id} en ${p.tienda}: ${motivo}; sin verificar desde ${fechaCorta(desde)}, queda sin stock`);
      continue;
    }
    sinVerificar.push(`${e.id} en ${p.tienda}: ${motivo} (se conserva el precio verificado el ${fechaCorta(desde)})`);
    filas.push({ equipo_id: e.id, tienda: p.tienda, precio: p.precio, condicion: p.condicion, precio_normal: p.precio_normal ?? null, url: p.url,
      nota: `${SIN_VERIFICAR} ${fechaCorta(desde)} (${motivo}). Se conserva el último precio verificado.` });
  }
}

const fecha = fechaChile();
const orden = new Map(equipos.map((e, i) => [e.id, i]));
filas.sort((a, b) => orden.get(a.equipo_id) - orden.get(b.equipo_id) || a.precio - b.precio);
const nuevas = filas.map((f) => ({ fecha, equipo_id: f.equipo_id, tienda: f.tienda, precio: f.precio, condicion: f.condicion, precio_normal: f.precio_normal ?? null, url: f.url, nota: f.nota }));

const clave = (r) => `${r.equipo_id}|${r.tienda}|${r.precio}|${r.condicion}`;
const antes = new Set(ultima.map(clave)), despues = new Set(nuevas.map(clave));
const cambios = [...despues].filter((k) => !antes.has(k)).map((k) => '+ ' + k).concat([...antes].filter((k) => !despues.has(k)).map((k) => '- ' + k));

for (const a of avisos) console.log('Aviso: ' + a);
console.log(`Revisión ${fecha}: ${nuevas.length} filas (anterior ${ultimaFecha}: ${ultima.length}).`);
for (const c of cambios) console.log('  ' + c);

if (sinVerificar.length) {
  console.log('Tiendas sin verificar (se conserva su último precio verificado):');
  for (const s of sinVerificar) console.log('  ' + s);
}
if (!nuevas.length) { console.log('No se escribe la revisión: no se encontró ninguna tienda con stock.'); process.exit(1); }
if (!cambios.length) { console.log('Sin cambios respecto de la revisión anterior.'); process.exit(0); }
if (DRY) { console.log(JSON.stringify(nuevas, null, 1)); process.exit(0); }

// Agrega las filas al final, una por línea, igual que el resto del archivo.
const ruta = RAIZ + 'data/precios.json';
const txt = readFileSync(ruta, 'utf8').replace(/\r\n/g, '\n');
const linea = (r) => '  {' + Object.entries(r).map(([k, v]) => JSON.stringify(k) + ': ' + JSON.stringify(v)).join(', ') + '}';
const marca = '}\n ],\n "meta"';
const i = txt.lastIndexOf(marca);
if (i < 0) throw new Error('No encontré el cierre de "rows" en data/precios.json');
const out = txt.slice(0, i + 1) + ',\n' + nuevas.map(linea).join(',\n') + txt.slice(i + 1);
JSON.parse(out);
writeFileSync(ruta, out);
console.log(`Agregadas ${nuevas.length} filas a data/precios.json.`);
