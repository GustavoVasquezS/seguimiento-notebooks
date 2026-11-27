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
    kids.forEach((k) => k && n.append(k));
    return n;
  };
  const link = (text, url) => safeUrl(url) ? el('a', { text, href: url }) : el('span', { text });
  const $ = (id) => document.getElementById(id);

  let DATA = null;
  let pick = '';

  async function load() {
    try {
      const [eq, pr] = await Promise.all([
        fetch('data/equipos.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('equipos.json ' + r.status); return r.json(); }),
        fetch('data/precios.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('precios.json ' + r.status); return r.json(); })
      ]);
      const equipos = eq.rows, precios = pr.rows;
      DATA = { equipos, precios, actual: calcActual(equipos, precios), serie: calcSerie(equipos, precios), ofertas: calcOfertas(equipos, precios) };
      render();
    } catch (err) {
      $('lead').textContent = 'No se pudieron cargar los datos (' + err.message + ').';
      $('lead').className = 'lead fail';
    }
  }

  function card(target, r, extra) {
    target.replaceChildren(
      el('div', { cls: 'big', text: money(r.precio_actual) }),
      el('div', { text: r.equipo }),
      el('div', { cls: 'small' }, link(r.tienda + ' · ' + r.condicion, r.url), extra || null)
    );
  }

  function render() {
    const { actual, ofertas, precios } = DATA;
    const disp = actual.filter((r) => r.disponible);
    const top = disp[0];

    // Encabezado
    const lead = $('lead');
    if (top) {
      lead.replaceChildren('La mejor relación precio-calidad ahora es ', el('b', { text: top.equipo }), ' a ', el('b', { text: money(top.precio_actual) }), ' en ', el('b', {}, link(top.tienda + ' (' + top.condicion.toLowerCase() + ')', top.url)), '.');
    } else {
      lead.textContent = 'No hay equipos con stock en la última revisión.';
    }
    const last = precios.map((r) => r.fecha).sort((a, b) => t(b) - t(a))[0];
    $('last-check').textContent = when(last);

    // Tarjetas
    const r5060 = disp.filter((r) => r.es_5060).sort((a, b) => a.precio_actual - b.precio_actual)[0];
    if (r5060) card($('card-5060'), r5060, el('span', { cls: r5060.en_presupuesto ? 'good' : 'bad', text: r5060.en_presupuesto ? ' · dentro del presupuesto' : ' · sobre el presupuesto' }));
    else $('card-5060').textContent = 'Sin ofertas con stock';
    const cheap = disp.slice().sort((a, b) => a.precio_actual - b.precio_actual)[0];
    if (cheap) card($('card-cheap'), cheap, el('span', { text: ' · ' + cheap.gpu }));
    else $('card-cheap').textContent = 'Sin ofertas con stock';
    const drop = disp.slice().sort((a, b) => a.cambio - b.cambio)[0];
    if (drop && drop.cambio < 0) {
      $('card-drop').replaceChildren(
        el('div', { cls: 'big good', text: '−' + money(-drop.cambio) }),
        el('div', { text: drop.equipo }),
        el('div', { cls: 'small', text: 'De ' + money(drop.precio_inicial) + ' a ' + money(drop.precio_actual) + ' (' + drop.tienda + ')' })
      );
    } else $('card-drop').textContent = 'Todavía sin bajas';

    // Ranking
    const tb = $('ranking-body');
    tb.replaceChildren();
    actual.forEach((r) => {
      const tr = tb.insertRow();
      if (!r.disponible) tr.className = 'agotado';
      tr.insertCell().textContent = r.rank;
      tr.insertCell().append(el('div', { text: r.equipo }), el('div', { cls: 'small', text: r.pantalla + (r.nota ? ' · ' + r.nota : '') }));
      tr.insertCell().textContent = r.gpu;
      tr.insertCell().textContent = r.cpu;
      tr.insertCell().textContent = r.ram;
      const cp = tr.insertCell(); cp.className = 'num'; cp.textContent = r.puntaje;
      const cpr = tr.insertCell(); cpr.className = 'num';
      cpr.append(el('div', { text: money(r.precio_actual) }), el('span', {
        cls: 'pill' + (r.disponible && r.en_presupuesto ? ' ok' : ''),
        text: !r.disponible ? 'sin stock' : (r.en_presupuesto ? 'en presupuesto' : 'sobre tope')
      }));
      tr.insertCell().append(link(r.tienda, r.url), el('div', { cls: 'small', text: r.condicion }));
      const cv = tr.insertCell(); cv.className = 'num'; cv.textContent = r.valor.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const cc = tr.insertCell(); cc.className = 'num' + (r.cambio < 0 ? ' good' : r.cambio > 0 ? ' bad' : '');
      cc.textContent = r.cambio === 0 ? '0' : (r.cambio < 0 ? '−' : '+') + money(Math.abs(r.cambio));
      const cm = tr.insertCell(); cm.className = 'num'; cm.textContent = money(r.minimo);
    });

    // Ofertas
    const ob = $('ofertas-body');
    ob.replaceChildren();
    ofertas.forEach((r) => {
      const tr = ob.insertRow();
      const sinStock = r.condicion === 'Agotado' || r.condicion.startsWith('Sin stock');
      if (sinStock) tr.className = 'agotado';
      tr.insertCell().textContent = r.equipo;
      tr.insertCell().append(link(r.tienda, r.url));
      const cp = tr.insertCell(); cp.className = 'num'; cp.textContent = money(r.precio);
      tr.insertCell().textContent = r.condicion;
      const cn = tr.insertCell(); cn.className = 'num'; cn.textContent = r.precio_normal == null ? '—' : money(r.precio_normal);
      tr.insertCell().textContent = (sinStock ? 'Último precio visto: ' + when(r.fecha) + ' · ' : '') + r.nota;
    });

    // Selector del gráfico
    const sel = $('chart-pick');
    sel.replaceChildren(new Option('Todos los equipos', ''), ...actual.map((r) => new Option(r.equipo, r.equipo_id)));
    sel.value = pick;
    sel.onchange = () => { pick = sel.value; drawChart(); };
    drawChart();
  }

  function drawChart() {
    const box = $('grafico');
    box.replaceChildren();
    if (typeof d3 === 'undefined') { box.append(el('p', { cls: 'fail', text: 'No se pudo cargar la librería del gráfico.' })); return; }
    const { serie, precios } = DATA;
    let rows, key, label;
    if (!pick) { rows = serie.map((r) => ({ ...r })); key = (r) => r.equipo_id; label = (r) => r.equipo; }
    else { rows = precios.filter((r) => r.equipo_id === pick && r.precio != null && r.stock !== 'agotado').map((r) => ({ ...r, precio: +r.precio })); key = (r) => r.tienda; label = (r) => r.tienda; }
    rows.forEach((r) => { r.t = new Date(r.fecha); });
    if (!rows.length) { box.textContent = 'Sin datos con stock para este equipo.'; return; }

    const groups = d3.groups(rows, key);
    const W = Math.max(280, box.clientWidth), H = 300;
    const m = { top: 12, right: 16, bottom: 28, left: 78 };
    let [t0, t1] = d3.extent(rows, (r) => r.t);
    if (+t0 === +t1) { t0 = new Date(+t0 - 3600e3); t1 = new Date(+t1 + 3600e3); }
    const lo = Math.min(d3.min(rows, (r) => r.precio), PRESUPUESTO), hi = Math.max(d3.max(rows, (r) => r.precio), PRESUPUESTO);
    const x = d3.scaleTime().domain([t0, t1]).range([m.left, W - m.right]);
    const y = d3.scaleLinear().domain([lo * 0.97, hi * 1.02]).nice().range([H - m.bottom, m.top]);
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('role', 'img')
      .attr('aria-label', pick ? 'Precio por tienda en el tiempo' : 'Mejor precio de cada equipo en el tiempo');
    const fmtT = (d) => d.toLocaleString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'short', hour: '2-digit' });
    const xt = Math.max(2, Math.floor((W - m.left - m.right) / 110));
    svg.append('g').attr('transform', `translate(0,${H - m.bottom})`).call(d3.axisBottom(x).ticks(xt).tickFormat(fmtT).tickSizeOuter(0))
      .call((g) => g.selectAll('line,path').style('stroke', 'var(--axis)'));
    svg.append('g').attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).ticks(5).tickFormat((v) => '$' + Math.round(v).toLocaleString('es-CL')).tickSize(-(W - m.left - m.right)))
      .call((g) => g.select('.domain').remove()).call((g) => g.selectAll('line').style('stroke', 'var(--grid)'));
    svg.append('line').attr('x1', m.left).attr('x2', W - m.right).attr('y1', y(PRESUPUESTO)).attr('y2', y(PRESUPUESTO))
      .style('stroke', 'var(--ref)').style('stroke-dasharray', '4 4');
    svg.append('text').attr('x', W - m.right).attr('y', y(PRESUPUESTO) - 4).attr('text-anchor', 'end').text('Tope $1.300.000');

    const color = new Map(groups.map(([k], i) => [k, COLORES[i % COLORES.length]]));
    const line = d3.line().x((r) => x(r.t)).y((r) => y(r.precio));
    groups.forEach(([k, v]) => {
      svg.append('path').datum(v).attr('d', line).attr('fill', 'none').style('stroke', color.get(k)).style('stroke-width', 2);
      svg.append('g').selectAll('circle').data(v).join('circle').attr('cx', (r) => x(r.t)).attr('cy', (r) => y(r.precio)).attr('r', 3.5).style('fill', color.get(k));
    });

    const leg = el('div', { cls: 'legend' });
    groups.forEach(([k, v]) => { const i = el('i'); i.style.background = color.get(k); leg.append(el('span', {}, i, label(v[0]))); });
    box.append(leg);

    const tip = el('div', { cls: 'tip' }); tip.hidden = true; box.append(tip);
    const pts = rows.map((r) => ({ r, px: x(r.t), py: y(r.precio) }));
    svg.append('rect').attr('x', m.left).attr('y', m.top).attr('width', W - m.left - m.right).attr('height', H - m.top - m.bottom).style('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [mx, my] = d3.pointer(ev);
        let best = null, bd = Infinity;
        pts.forEach((p) => { const d = (p.px - mx) ** 2 + (p.py - my) ** 2; if (d < bd) { bd = d; best = p; } });
        if (!best || bd > 2500) { tip.hidden = true; return; }
        tip.replaceChildren(el('b', { text: label(best.r) }), money(best.r.precio) + ' · ' + best.r.tienda, el('br'), when(best.r.fecha));
        tip.hidden = false;
        tip.style.left = Math.max(0, Math.min(best.px + 10, W - 250)) + 'px';
        tip.style.top = Math.max(0, best.py - 60) + 'px';
      })
      .on('pointerleave', () => { tip.hidden = true; });
  }

  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => DATA && drawChart(), 150); });
  load();
}
