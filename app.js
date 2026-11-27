/* Seguimiento de notebooks — sitio estático.
 * Lee data/equipos.json y data/precios.json, calcula el ranking y dibuja la página.
 * Los cálculos (calcActual, calcSerie, calcOfertas) son funciones puras para poder probarlas con Node.
 */
'use strict';

const PRESUPUESTO = 1300000;
const COLORES = ['#c96442', '#2b6cb0', '#2f7d4f', '#8a5cc2', '#b7791f', '#0f8a8a', '#c2417a', '#5a6b7a', '#7a8c2a', '#9c4a2c'];

const t = (s) => new Date(s).getTime();
const money = (n) => (n == null || isNaN(n)) ? '—' : '$' + Math.round(n).toLocaleString('es-CL');
const when = (s) => {
  const d = new Date(s);
  return isNaN(d) ? '—' : d.toLocaleString('es-CL', { timeZone: 'America/Santiago', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\//.test(u)) ? u : null;

/* ---------- Cálculos ---------- */

// Mejor precio actual por equipo, con disponibilidad, cambio y valor (puntos por cada $100.000).
function calcActual(equipos, precios) {
  const ultima = Math.max(...precios.map((p) => t(p.fecha)));
  const out = equipos.map((e) => {
    const all = precios.filter((p) => p.equipo_id === e.id && p.precio != null).map((p) => ({ ...p, precio: +p.precio }));
    if (!all.length) return null;
    const conStock = all.filter((p) => p.stock !== 'agotado');
    const mine = conStock.length ? conStock : all;
    const fechas = Array.from(new Set(mine.map((p) => p.fecha))).sort((a, b) => t(a) - t(b));
    const at = (f) => mine.filter((p) => p.fecha === f).reduce((a, b) => (b.precio < a.precio ? b : a));
    const best = at(fechas[fechas.length - 1]);
    const first = at(fechas[0]);
    const prev = fechas.length > 1 ? at(fechas[fechas.length - 2]) : null;
    const disponible = conStock.length > 0 && t(fechas[fechas.length - 1]) === ultima;
    return {
      equipo_id: e.id, equipo: e.equipo, gpu: e.gpu, cpu: e.cpu, ram: e.ram + ' / ' + e.ssd, pantalla: e.pantalla,
      puntaje: +e.puntaje, resena: e.resena, nota: e.nota,
      precio_actual: best.precio, tienda: best.tienda, condicion: best.condicion, url: best.url, fecha: best.fecha,
      precio_inicial: first.precio, cambio: best.precio - first.precio,
      cambio_ultimo: prev ? best.precio - prev.precio : 0,
      minimo: Math.min(...mine.map((p) => p.precio)),
      valor: Math.round((+e.puntaje) / (best.precio / 100000) * 100) / 100,
      en_presupuesto: best.precio <= PRESUPUESTO,
      disponible,
      es_5060: /5060/.test(e.gpu)
    };
  }).filter(Boolean);
  out.sort((a, b) => (b.disponible - a.disponible) || (b.valor - a.valor));
  out.forEach((r, i) => { r.rank = i + 1; });
  return out;
}

// Mejor precio (con stock) de cada equipo en cada revisión, para el gráfico.
function calcSerie(equipos, precios) {
  const names = new Map(equipos.map((e) => [e.id, e.equipo]));
  const best = new Map();
  precios.filter((p) => p.precio != null && p.stock !== 'agotado').forEach((p) => {
    const k = p.equipo_id + '|' + p.fecha;
    const cur = best.get(k);
    if (!cur || +p.precio < cur.precio) best.set(k, { equipo_id: p.equipo_id, equipo: names.get(p.equipo_id) || p.equipo_id, fecha: p.fecha, precio: +p.precio, tienda: p.tienda });
  });
  return Array.from(best.values()).sort((a, b) => t(a.fecha) - t(b.fecha));
}

// Todas las tiendas vistas en la revisión más reciente de cada equipo.
// Si la última vez que se vio un equipo no es la revisión más reciente, quedó sin stock.
function calcOfertas(equipos, precios) {
  const ultima = Math.max(...precios.map((p) => t(p.fecha)));
  const rows = [];
  equipos.forEach((e) => {
    const mine = precios.filter((p) => p.equipo_id === e.id);
    if (!mine.length) return;
    const last = mine.map((p) => p.fecha).sort((a, b) => t(b) - t(a))[0];
    const vigente = t(last) === ultima;
    mine.filter((p) => p.fecha === last).forEach((p) => rows.push({
      equipo_id: e.id, equipo: e.equipo, tienda: p.tienda, precio: +p.precio,
      condicion: p.stock === 'agotado' ? 'Agotado' : (vigente ? p.condicion : 'Sin stock (visto antes)'),
      fecha: p.fecha,
      precio_normal: p.precio_normal == null ? null : +p.precio_normal, nota: p.nota || '', url: p.url
    }));
  });
  const fuera = (r) => (r.condicion === 'Agotado' || r.condicion.startsWith('Sin stock')) ? 1 : 0;
  rows.sort((a, b) => fuera(a) - fuera(b) || a.equipo.localeCompare(b.equipo) || a.precio - b.precio);
  return rows;
}

if (typeof module !== 'undefined') module.exports = { calcActual, calcSerie, calcOfertas, PRESUPUESTO };

/* ---------- Página ---------- */

if (typeof document !== 'undefined') {
  const el = (tag, opts = {}, ...kids) => {
    const n = document.createElement(tag);
    if (opts.cls) n.className = opts.cls;
    if (opts.text != null) n.textContent = opts.text;
    if (opts.href) { n.href = opts.href; n.target = '_blank'; n.rel = 'noopener'; }
    if (opts.attrs) Object.entries(opts.attrs).forEach(([k, v]) => n.setAttribute(k, v));
    if (opts.on) Object.entries(opts.on).forEach(([k, f]) => n.addEventListener(k, f));
    kids.forEach((k) => k != null && k !== false && n.append(k));
    return n;
  };
  const link = (text, url, cls) => safeUrl(url) ? el('a', { text, href: url, cls }) : el('span', { text, cls });
  const $ = (id) => document.getElementById(id);
  const num2 = (n) => n.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const millones = (n) => '$' + (n / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 2 }) + ' M';
  // "Lenovo LOQ 15IRX10 (83JE0184CL)" → ["Lenovo LOQ 15IRX10", "83JE0184CL"]
  const partes = (s) => { const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(s); return m ? [m[1], m[2]] : [s, '']; };
  const gpuCorta = (g) => g.replace(/\s*\(.*\)$/, '');
  const cambio = (n) => n === 0 ? 'Sin cambio' : (n < 0 ? '−' : '+') + money(Math.abs(n));

  const TABS = ['resumen', 'ranking', 'precios', 'ofertas', 'info'];
  const PTS = [['pts_gpu', 'GPU', 50], ['pts_cpu', 'CPU', 15], ['pts_ram', 'RAM', 10], ['pts_ssd', 'SSD', 10], ['pts_pantalla', 'Pantalla', 10], ['pts_resenas', 'Reseñas', 5]];
  const ORDEN = {
    valor: (a, b) => (b.disponible - a.disponible) || (b.valor - a.valor),
    puntaje: (a, b) => (b.disponible - a.disponible) || (b.puntaje - a.puntaje) || (b.valor - a.valor),
    precio: (a, b) => (b.disponible - a.disponible) || (a.precio_actual - b.precio_actual)
  };

  let DATA = null;
  let tab = 'resumen';
  let pick = '';
  let orden = 'valor';
  let soloPresupuesto = false;

  /* ----- Pestañas (con #enlace para compartir y botón atrás) ----- */

  const tabDelHash = () => { const h = location.hash.slice(1); return TABS.includes(h) ? h : 'resumen'; };

  function mostrar(nombre) {
    tab = TABS.includes(nombre) ? nombre : 'resumen';
    TABS.forEach((n) => {
      const on = n === tab;
      $('tab-' + n).setAttribute('aria-selected', on);
      $('tab-' + n).tabIndex = on ? 0 : -1;
      $('p-' + n).hidden = !on;
    });
    if (tab === 'precios' && DATA) drawChart();
  }

  function ir(nombre) {
    if (location.hash !== '#' + nombre) history.pushState(null, '', '#' + nombre);
    mostrar(nombre);
    const tope = $('contenido').offsetTop - $('tabs').offsetHeight;
    if (window.scrollY > tope) window.scrollTo(0, tope);
  }

  TABS.forEach((n) => $('tab-' + n).addEventListener('click', () => ir(n)));
  $('tabs').addEventListener('keydown', (ev) => {
    const i = TABS.indexOf(tab);
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[ev.key];
    if (j == null) return;
    ev.preventDefault();
    const n = TABS[(j + TABS.length) % TABS.length];
    ir(n);
    $('tab-' + n).focus();
  });
  window.addEventListener('popstate', () => mostrar(tabDelHash()));
  window.addEventListener('hashchange', () => mostrar(tabDelHash()));

  document.querySelectorAll('[data-orden]').forEach((b) => b.addEventListener('click', () => { orden = b.dataset.orden; renderRanking(); }));
  $('f-presupuesto').addEventListener('click', () => { soloPresupuesto = !soloPresupuesto; renderRanking(); });

  /* ----- Datos ----- */

  async function load() {
    try {
      const [eq, pr] = await Promise.all([
        fetch('data/equipos.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('equipos.json ' + r.status); return r.json(); }),
        fetch('data/precios.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('precios.json ' + r.status); return r.json(); })
      ]);
      const equipos = eq.rows, precios = pr.rows;
      DATA = {
        equipos, precios, fichas: new Map(equipos.map((e) => [e.id, e])),
        actual: calcActual(equipos, precios), serie: calcSerie(equipos, precios), ofertas: calcOfertas(equipos, precios)
      };
      render();
    } catch (err) {
      $('hero').replaceChildren(el('p', { cls: 'fail', text: 'No se pudieron cargar los datos (' + err.message + ').' }));
      $('last-check').textContent = '';
    }
  }

  // La revisión automática solo hace commit si cambió algo. Para mostrar la hora de la última revisión
  // (aunque no haya traído cambios) se consulta la última ejecución exitosa del workflow en GitHub.
  async function revisionSinCambios(last) {
    try {
      const r = await fetch('https://api.github.com/repos/GustavoVasquezS/seguimiento-notebooks/actions/workflows/precios.yml/runs?status=success&per_page=1');
      if (!r.ok) return;
      const run = (await r.json()).workflow_runs?.[0];
      if (run && t(run.updated_at) > t(last) + 5 * 60e3) {
        $('last-check').textContent = 'Revisado ' + when(run.updated_at) + ' · sin cambios';
        $('last-check').title = 'Último cambio de precios: ' + when(last);
      }
    } catch { /* sin conexión a GitHub: queda la fecha de los datos */ }
  }

  /* ----- Piezas ----- */

  const ring = (p) => {
    const n = el('span', { cls: 'ring', attrs: { role: 'img', 'aria-label': `Puntaje ${p} de 100` } }, el('b', { text: p }));
    n.style.setProperty('--p', p);
    return n;
  };
  const chipGpu = (r) => el('span', { cls: 'chip' + (r.es_5060 ? ' chip-5060' : ''), text: gpuCorta(r.gpu) });
  const pill = (r) => !r.disponible ? el('span', { cls: 'pill off', text: 'Sin stock' })
    : r.en_presupuesto ? el('span', { cls: 'pill ok', text: 'En presupuesto' })
    : el('span', { cls: 'pill warn', text: 'Sobre el tope' });
  const chev = () => el('span', { cls: 'chev', attrs: { 'aria-hidden': 'true' } });
  const btnTienda = (r) => safeUrl(r.url)
    ? el('a', { cls: 'btn btn-primary', text: (r.disponible ? 'Ir a ' : 'Ver en ') + r.tienda + ' ↗', href: r.url })
    : null;
  const barra = (label, v, max) => {
    const b = el('div', { cls: 'bar' }, el('span', { text: label }), el('span', { cls: 'track' }, el('i')), el('span', { cls: 'num', text: `${v}/${max}` }));
    b.querySelector('i').style.width = Math.max(0, Math.min(100, v / max * 100)) + '%';
    return b;
  };
  const lista = (pares) => el('dl', { cls: 'specs' }, ...pares.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));

  /* ----- Pantallas ----- */

  function render() {
    const last = DATA.precios.map((r) => r.fecha).sort((a, b) => t(b) - t(a))[0];
    $('last-check').textContent = 'Revisado ' + when(last);
    revisionSinCambios(last);
    renderResumen();
    renderRanking();
    renderOfertas();
    const sel = $('chart-pick');
    sel.replaceChildren(new Option('Todos los equipos', ''), ...DATA.actual.map((r) => new Option(r.equipo, r.equipo_id)));
    sel.value = pick;
    sel.onchange = () => { pick = sel.value; drawChart(); };
    mostrar(tabDelHash());
  }

  function renderResumen() {
    const disp = DATA.actual.filter((r) => r.disponible);
    const top = disp[0];
    if (!top) {
      $('hero').replaceChildren(el('p', { text: 'No hay equipos con stock en la última revisión.' }));
    } else {
      const [nom, cod] = partes(top.equipo);
      $('hero').replaceChildren(
        el('span', { cls: 'eyebrow', text: 'Mejor precio-calidad ahora' }),
        el('div', { cls: 'hero-row' }, ring(top.puntaje),
          el('div', { cls: 'grow' }, el('h2', { text: nom }), el('div', { cls: 'meta' }, chipGpu(top), cod ? el('span', { cls: 'code', text: cod }) : null))),
        el('div', { cls: 'hero-price' }, el('span', { cls: 'big', text: money(top.precio_actual) }), pill(top)),
        el('p', { cls: 'small', text: `${top.tienda} · ${top.condicion} · ${num2(top.valor)} pts por $100 mil` }),
        el('div', { cls: 'actions' }, btnTienda(top), el('button', { cls: 'btn', text: 'Ver detalle', on: { click: () => abrirEquipo(top.equipo_id) } }))
      );
    }

    const r5060 = disp.filter((r) => r.es_5060).sort((a, b) => a.precio_actual - b.precio_actual)[0];
    const barato = disp.slice().sort((a, b) => a.precio_actual - b.precio_actual)[0];
    const baja = disp.slice().sort((a, b) => a.cambio - b.cambio)[0];
    $('destacados').replaceChildren(
      destacado('RTX 5060 más barata', r5060, r5060 && money(r5060.precio_actual), r5060 && (r5060.en_presupuesto ? 'En presupuesto' : 'Sobre el tope')),
      destacado('Más barato con stock', barato, barato && money(barato.precio_actual), barato && gpuCorta(barato.gpu)),
      baja && baja.cambio < 0
        ? destacado('Mayor baja', baja, '−' + money(-baja.cambio), `Antes ${money(baja.precio_inicial)}`, 'good')
        : destacado('Mayor baja', null)
    );
  }

  function destacado(label, r, big, extra, cls) {
    if (!r) return el('div', { cls: 'card' }, el('span', { cls: 'card-label', text: label }), el('span', { cls: 'small', text: 'Todavía sin datos' }));
    return el('button', { cls: 'card card-btn', on: { click: () => abrirEquipo(r.equipo_id) } },
      el('span', { cls: 'card-label', text: label }),
      el('span', { cls: 'big' + (cls ? ' ' + cls : ''), text: big }),
      el('span', { cls: 'card-name', text: partes(r.equipo)[0] }),
      el('span', { cls: 'small', text: `${extra} · ${r.tienda} ›` }));
  }

  function renderRanking() {
    let rows = DATA.actual.slice();
    if (soloPresupuesto) rows = rows.filter((r) => r.disponible && r.en_presupuesto);
    rows.sort(ORDEN[orden]);
    const abiertos = new Set([...document.querySelectorAll('#ranking-list details[open]')].map((d) => d.dataset.id));
    const ol = $('ranking-list');
    ol.replaceChildren(...rows.map((r, i) => el('li', {}, itemEquipo(r, i + 1, abiertos.has(r.equipo_id)))));
    if (!rows.length) ol.append(el('li', { cls: 'sub', text: 'Ningún equipo con stock dentro del presupuesto.' }));
    document.querySelectorAll('[data-orden]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.orden === orden));
    $('f-presupuesto').setAttribute('aria-pressed', soloPresupuesto);
  }

  function itemEquipo(r, pos, abierto) {
    const f = DATA.fichas.get(r.equipo_id) || {};
    const [nom, cod] = partes(r.equipo);
    const d = el('details', { cls: 'item' + (r.disponible ? '' : ' agotado'), attrs: { id: 'eq-' + r.equipo_id, 'data-id': r.equipo_id } });
    d.open = abierto;
    d.append(
      el('summary', {},
        ring(r.puntaje),
        el('span', { cls: 'item-name', text: nom }),
        chev(),
        el('span', { cls: 'item-info' },
          el('span', { cls: 'meta' }, el('span', { cls: 'small', text: '#' + pos }), chipGpu(r), el('span', { cls: 'small', text: 'Valor ' + num2(r.valor) })),
          el('span', { cls: 'item-price' }, el('b', { text: money(r.precio_actual) }), pill(r)))),
      el('div', { cls: 'item-body' },
        el('div', {}, el('h3', { text: 'Ficha' }),
          lista([['GPU', r.gpu], ['CPU', r.cpu], ['RAM / SSD', r.ram], ['Pantalla', r.pantalla]].concat(cod ? [['Modelo', cod]] : []))),
        el('div', {}, el('h3', { text: `Puntaje ${r.puntaje} de 100` }),
          el('div', { cls: 'bars' }, ...PTS.map(([k, label, max]) => barra(label, Number.isInteger(f[k]) ? f[k] : 0, max))),
          f.resena ? el('p', { cls: 'small', text: 'Reseñas: ' + f.resena }) : null),
        el('div', {}, el('h3', { text: 'Precio' }),
          lista([
            [r.disponible ? 'Mejor ahora' : 'Último visto', `${money(r.precio_actual)} en ${r.tienda}`],
            ['Condición', r.condicion],
            ['Desde el inicio', cambio(r.cambio)],
            ['Mínimo visto', money(r.minimo)]
          ])),
        r.nota ? el('p', { cls: 'nota full', text: r.nota }) : null,
        el('div', { cls: 'actions full' }, btnTienda(r), el('button', { cls: 'btn', text: 'Ver historial', on: { click: () => verHistorial(r.equipo_id) } })))
    );
    return d;
  }

  function renderOfertas() {
    const grupos = new Map();
    DATA.ofertas.forEach((o) => { if (!grupos.has(o.equipo_id)) grupos.set(o.equipo_id, []); grupos.get(o.equipo_id).push(o); });
    const items = DATA.actual.filter((r) => grupos.has(r.equipo_id)).map((r) => {
      const rows = grupos.get(r.equipo_id).slice().sort((a, b) => a.precio - b.precio);
      const fuera = !r.disponible;
      return el('details', { cls: 'item' + (fuera ? ' agotado' : '') },
        el('summary', {},
          ring(r.puntaje),
          el('span', { cls: 'item-name', text: partes(r.equipo)[0] }),
          chev(),
          el('span', { cls: 'item-info' },
            el('span', { cls: 'meta' }, chipGpu(r), el('span', { cls: 'small', text: fuera ? 'Sin stock' : rows.length + (rows.length === 1 ? ' tienda' : ' tiendas') })),
            el('span', { cls: 'item-price' }, el('span', { cls: 'small', text: fuera ? 'Último' : 'Desde' }), el('b', { text: money(rows[0].precio) })))),
        el('ul', { cls: 'stores' }, ...rows.map((o) => el('li', {},
          el('div', { cls: 'store-row' }, link(o.tienda + ' ↗', o.url), el('b', { text: money(o.precio) })),
          el('div', { cls: 'small' }, fuera ? 'Visto por última vez el ' + when(o.fecha) : o.condicion,
            o.precio_normal && o.precio_normal > o.precio ? ' · Normal ' : null,
            o.precio_normal && o.precio_normal > o.precio ? el('s', { text: money(o.precio_normal) }) : null),
          o.nota ? el('p', { cls: 'nota', text: o.nota }) : null))));
    });
    $('ofertas-list').replaceChildren(...items);
    const conStock = DATA.ofertas.filter((o) => o.condicion !== 'Agotado' && !o.condicion.startsWith('Sin stock'));
    $('ofertas-sub').textContent = `${conStock.length} ofertas con stock en ${new Set(conStock.map((o) => o.equipo_id)).size} equipos. Toca uno para ver sus tiendas.`;
  }

  function abrirEquipo(id) {
    if (soloPresupuesto && !DATA.actual.some((r) => r.equipo_id === id && r.disponible && r.en_presupuesto)) {
      soloPresupuesto = false;
      renderRanking();
    }
    ir('ranking');
    const d = $('eq-' + id);
    if (!d) return;
    d.open = true;
    d.scrollIntoView({ block: 'start' });
    d.querySelector('summary').focus({ preventScroll: true });
  }

  function verHistorial(id) {
    pick = id;
    $('chart-pick').value = id;
    ir('precios');
  }

  /* ----- Gráfico ----- */

  function drawChart() {
    const box = $('grafico');
    if (box.offsetParent === null) return; // pestaña oculta: se dibuja al mostrarla
    box.replaceChildren();
    if (typeof d3 === 'undefined') { box.append(el('p', { cls: 'fail', text: 'No se pudo cargar la librería del gráfico.' })); return; }
    const { serie, precios } = DATA;
    let rows, key, label;
    if (!pick) { rows = serie.map((r) => ({ ...r })); key = (r) => r.equipo_id; label = (r) => r.equipo; }
    else { rows = precios.filter((r) => r.equipo_id === pick && r.precio != null && r.stock !== 'agotado').map((r) => ({ ...r, precio: +r.precio })); key = (r) => r.tienda; label = (r) => r.tienda; }
    rows.forEach((r) => { r.t = new Date(r.fecha); });
    if (!rows.length) { box.textContent = 'Sin datos con stock para este equipo.'; return; }

    const groups = d3.groups(rows, key);
    const W = Math.max(260, box.clientWidth), angosto = W < 560, H = angosto ? 250 : 320;
    const m = { top: 12, right: 12, bottom: 28, left: angosto ? 52 : 78 };
    let [t0, t1] = d3.extent(rows, (r) => r.t);
    if (+t0 === +t1) { t0 = new Date(+t0 - 3600e3); t1 = new Date(+t1 + 3600e3); }
    const lo = Math.min(d3.min(rows, (r) => r.precio), PRESUPUESTO), hi = Math.max(d3.max(rows, (r) => r.precio), PRESUPUESTO);
    const x = d3.scaleTime().domain([t0, t1]).range([m.left + 18, W - m.right - 6]); // margen para que los puntos no toquen el eje
    const y = d3.scaleLinear().domain([lo * 0.97, hi * 1.02]).nice().range([H - m.bottom, m.top]);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img')
      .attr('aria-label', pick ? 'Precio por tienda en el tiempo' : 'Mejor precio de cada equipo en el tiempo');

    // En pantallas angostas, una marca por día; si no, por hora.
    const porDia = angosto && (t1 - t0) >= 2 * 864e5;
    const fmtT = porDia
      ? (d) => d.toLocaleString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'short' })
      : (d) => d.toLocaleString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'short', hour: '2-digit' });
    const xt = porDia ? d3.timeDay.every(1) : Math.max(2, Math.floor((W - m.left - m.right) / 110));
    svg.append('g').attr('transform', `translate(0,${H - m.bottom})`).call(d3.axisBottom(x).ticks(xt).tickFormat(fmtT).tickSizeOuter(0))
      .call((g) => g.selectAll('line,path').style('stroke', 'var(--axis)'));
    svg.append('g').attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).ticks(5).tickFormat((v) => angosto ? millones(v) : '$' + Math.round(v).toLocaleString('es-CL')).tickSize(-(W - m.left - m.right)))
      .call((g) => g.select('.domain').remove()).call((g) => g.selectAll('line').style('stroke', 'var(--grid)'));
    svg.append('line').attr('x1', m.left).attr('x2', W - m.right).attr('y1', y(PRESUPUESTO)).attr('y2', y(PRESUPUESTO))
      .style('stroke', 'var(--ref)').style('stroke-dasharray', '4 4');
    svg.append('text').attr('x', W - m.right).attr('y', y(PRESUPUESTO) - 4).attr('text-anchor', 'end').text('Tope ' + (angosto ? millones(PRESUPUESTO) : money(PRESUPUESTO)));

    const color = new Map(groups.map(([k], i) => [k, COLORES[i % COLORES.length]]));
    const line = d3.line().x((r) => x(r.t)).y((r) => y(r.precio));
    groups.forEach(([k, v]) => {
      svg.append('path').datum(v).attr('d', line).attr('fill', 'none').style('stroke', color.get(k)).style('stroke-width', 2);
      svg.append('g').selectAll('circle').data(v).join('circle').attr('cx', (r) => x(r.t)).attr('cy', (r) => y(r.precio)).attr('r', 3.5).style('fill', color.get(k));
    });

    // Leyenda: con todos los equipos, cada nombre abre ese equipo por tienda.
    const leg = el('div', { cls: 'legend' });
    if (pick) leg.append(el('button', { cls: 'volver', text: '← Todos los equipos', on: { click: () => { pick = ''; $('chart-pick').value = ''; drawChart(); } } }));
    groups.forEach(([k, v]) => {
      const i = el('i'); i.style.background = color.get(k);
      leg.append(pick
        ? el('span', {}, i, label(v[0]))
        : el('button', { on: { click: () => { pick = k; $('chart-pick').value = k; drawChart(); } } }, i, label(v[0])));
    });
    box.append(leg);

    const tip = el('div', { cls: 'tip' }); tip.hidden = true; box.append(tip);
    const pts = rows.map((r) => ({ r, px: x(r.t), py: y(r.precio) }));
    const mostrarTip = (ev) => {
      const [mx, my] = d3.pointer(ev);
      let best = null, bd = Infinity;
      pts.forEach((p) => { const d = (p.px - mx) ** 2 + (p.py - my) ** 2; if (d < bd) { bd = d; best = p; } });
      if (!best || bd > 2500) { tip.hidden = true; return; }
      tip.replaceChildren(el('b', { text: label(best.r) }), money(best.r.precio) + ' · ' + best.r.tienda, el('br'), when(best.r.fecha));
      tip.hidden = false;
      tip.style.left = Math.max(0, Math.min(best.px + 10, W - 240)) + 'px';
      tip.style.top = Math.max(0, best.py - 64) + 'px';
    };
    svg.append('rect').attr('x', m.left).attr('y', m.top).attr('width', W - m.left - m.right).attr('height', H - m.top - m.bottom).style('fill', 'transparent')
      .on('pointermove', mostrarTip).on('pointerdown', mostrarTip)
      .on('pointerleave', () => { tip.hidden = true; });
  }

  let resizeTimer, anchoPrevio = window.innerWidth;
  window.addEventListener('resize', () => {
    // En celular, ocultar la barra del navegador cambia el alto: solo se redibuja si cambia el ancho.
    if (window.innerWidth === anchoPrevio) return;
    anchoPrevio = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => DATA && tab === 'precios' && drawChart(), 150);
  });

  mostrar(tabDelHash());
  load();
}
