// Busca en SoloTodo notebooks que cumplen los requisitos y todavía no están en data/equipos.json.
// Escribe data/candidatos.json para que Claude los revise (ver docs/automatizacion.md).
// Uso: node scripts/buscar-candidatos.mjs
// El archivo no guarda precios ni horas: así solo cambia (y hace commit) cuando aparece o sale un candidato.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const API = 'https://publicapi.solotodo.com';
const BUSQUEDAS = ['rtx 5050', 'rtx 5060', 'rtx 5070', 'rtx 4060', 'rtx 4070'];
const GPUS = /^RTX (50[5-9]0|40[6-9]0)/;
const REQ_MIN = 600000, REQ_MAX = 1400000;

const pedir = async (u) => {
  const r = await fetch(API + u, { signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`SoloTodo ${r.status} en ${u}`);
  return r.json();
};

const equipos = JSON.parse(readFileSync(RAIZ + 'data/equipos.json', 'utf8')).rows;
// data/descartados.json: candidatos que Claude ya revisó y no cumplen ({ rows: [{ solotodo_id, motivo, fecha }] }).
const descartados = existsSync(RAIZ + 'data/descartados.json') ? JSON.parse(readFileSync(RAIZ + 'data/descartados.json', 'utf8')).rows : [];
const conocidos = new Set([...equipos.map((e) => e.solotodo_id), ...descartados.map((d) => d.solotodo_id)].filter(Boolean));
const vistos = new Map();

for (const q of BUSQUEDAS) {
  for (let page = 1; page <= 5; page++) {
    const j = await pedir(`/categories/1/browse/?search=${encodeURIComponent(q)}&page_size=100&page=${page}`);
    for (const b of j.results) {
      for (const pe of b.product_entries) {
        const p = pe.product, s = p.specs || {};
        const precio = pe.metadata?.prices_per_currency?.find((x) => x.currency === 1);
        if (!precio || conocidos.has(p.id) || vistos.has(p.id)) continue;
        const ssd = (s.storage_drive || []).filter((d) => d.drive_type_name === 'SSD').reduce((a, d) => a + (d.capacity_value || 0), 0);
        const ok = GPUS.test(s.dedicated_video_card_name || '') && (s.dedicated_video_card_memory_value || 0) >= 8192
          && (s.ram_quantity_value || 0) >= 16 && ssd >= 500
          && s.screen_size_size >= 15 && s.screen_size_size < 17
          && +precio.offer_price <= REQ_MAX && +precio.normal_price >= REQ_MIN;
        if (!ok) continue;
        vistos.set(p.id, {
          solotodo_id: p.id, nombre: p.name, gpu: s.pretty_dedicated_video_card || s.dedicated_video_card_unicode,
          cpu: s.processor_unicode, ram: s.pretty_ram || s.ram_quantity_unicode, ssd: ssd >= 1000 ? '1 TB' : ssd + ' GB',
          pantalla: s.screen_unicode + (s.screen_refresh_rate_unicode ? ' ' + s.screen_refresh_rate_unicode : ''),
          ficha: `https://www.solotodo.cl/products/${p.id}`
        });
      }
    }
    if (j.results.length < 100) break;
  }
}

const rows = [...vistos.values()].sort((a, b) => a.solotodo_id - b.solotodo_id);
const out = {
  nota: 'Notebooks en SoloTodo que cumplen GPU, RAM, SSD, pantalla y precio (oferta ≤ $1.400.000) y no están en equipos.json ni en descartados.json. Claude los revisa, confirma precio pagable y stock en la tienda, y agrega los que sirvan con su puntaje.',
  rows
};
writeFileSync(RAIZ + 'data/candidatos.json', JSON.stringify(out, null, 1) + '\n');
console.log(`Candidatos: ${rows.length}`);
for (const r of rows) console.log(`  ${r.solotodo_id} ${r.nombre} · ${r.gpu}`);
