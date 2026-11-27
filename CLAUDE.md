# CLAUDE.md — Seguimiento de notebooks

Contexto del proyecto para Claude (Claude Code, Claude en el chat o una tarea programada). Léelo antes de cambiar código o datos.

## Qué es

Sitio web estático que muestra un **ranking precio-calidad** y el **historial de precios** de notebooks con GPU NVIDIA vendidos en tiendas chilenas. Nació como un panel en Claude (noviembre de 2026) para decidir la compra de un notebook durante la semana de Black Friday, y se trasladó a este repositorio para publicarlo en GitHub y Vercel.

- Idioma del sitio, los datos y la documentación: **español de Chile**. Montos en CLP con punto de miles (`$1.266.990`).
- Sin dependencias ni paso de compilación: HTML + CSS + JavaScript, con d3 v7.9.0 incluido en `vendor/` (licencia ISC en `vendor/d3-LICENSE.txt`).
- Hosting: Vercel como sitio estático (sin framework). `vercel.json` evita que se cacheen los JSON de `data/`.

## Estructura

```
index.html                 Página (estructura y textos fijos)
styles.css                 Estilos (modo claro y oscuro)
vendor/d3.min.js           Librería de gráficos (d3 v7.9.0)
app.js                     Cálculos puros (calcActual, calcSerie, calcOfertas) + dibujo de la página
data/equipos.json          Equipos candidatos, ficha y puntaje
data/precios.json          Historial: una fila por tienda y equipo en cada revisión
scripts/validar-datos.mjs  Valida los JSON y que los cálculos no fallen
docs/actualizar-precios.md Procedimiento para una revisión de precios
docs/despliegue.md         Pasos para GitHub y Vercel
```

## Comandos

- `npm run dev` → sirve el sitio en http://localhost:3000 (abrir `index.html` directo no sirve: `fetch` necesita un servidor).
- `npm run validar` → valida los datos. **Correrlo antes de cada commit que toque `data/`.**

## Datos

`data/equipos.json` → `{ rows, meta }`. Cada fila: `id` (minúsculas, números y guiones), `equipo`, `gpu`, `cpu`, `ram`, `ssd`, `pantalla`, `pts_gpu`, `pts_cpu`, `pts_ram`, `pts_ssd`, `pts_pantalla`, `pts_resenas`, `puntaje` (= suma de los pts), `resena`, `nota`.

`data/precios.json` → `{ rows, meta }`. Cada fila: `fecha` (ISO con offset de Chile, p. ej. `2026-11-27T09:02:00-03:00`), `equipo_id`, `tienda`, `precio` (entero CLP), `condicion`, `precio_normal` (entero o `null`), `url` (link directo, sin afiliados), `nota`, y opcional `stock: "agotado"`.

Reglas que no se rompen:

1. **Solo se agregan filas al final de `precios.json`.** Nunca se borran ni se editan filas antiguas: son el historial.
2. Todas las filas de una misma revisión llevan **la misma `fecha`**.
3. **Precio que se registra:** el más bajo que se puede pagar **sin tarjetas de tienda** (CMR, Cencosud, Ripley, Lider BCI): precio internet con tarjeta de crédito bancaria, o transferencia/débito, o cupón que no exija tarjeta de tienda. El precio con tarjeta de tienda va solo en `nota`. Condiciones usadas: `Internet (cualquier tarjeta)`, `Transferencia o débito`, `Con cupón`, `Promo <banco>`.
4. **Stock confirmado:** solo se registra una tienda si su página permite comprar. Si está agotada o no se pudo verificar, no se agrega fila. Un equipo sin filas en la revisión más reciente aparece como "sin stock".
5. No inventar precios. Si un agregador (SoloTodo, Knasta) muestra algo que la tienda no confirma, se anota en `nota` y no se usa como precio.

## Cómo se calcula el ranking

- Puntaje (máx. 100): GPU 50 (RTX 5060 = 45, RTX 4060 = 40, RTX 5050 = 35, o 32 si es de 75 W o menos), CPU 15, RAM 10 (16 GB = 7, o 6 en un solo módulo; 24 GB = 9; 32 GB = 10), SSD 10 (512 GB = 5, 1 TB = 9), pantalla 10 (1080p 144 Hz = 6; 1200p o 2K a 165 Hz = 8), reseñas 5. La GPU pesa más porque la VRAM decide qué modelos de IA corren en el equipo.
- Valor = puntaje / (mejor precio actual / 100.000). Ordena primero los equipos con stock y luego por valor.
- Requisitos de un equipo nuevo: 15–16", ≥16 GB RAM, ≥512 GB SSD, NVIDIA RTX 5050/5060/4060 o superior con ≥8 GB de VRAM, precio pagable entre $600.000 y $1.400.000, con stock, vendido en Chile.
- Tope de presupuesto mostrado en la página: `PRESUPUESTO = 1300000` en `app.js`.

## Privacidad

El repositorio es público: no agregar datos personales del dueño (nombre real completo, bancos o tarjetas que usa, dirección, correos). Hablar siempre de "el comprador" o del uso general.

## Estado y próximos pasos

- [x] Proyecto local creado desde el panel de Claude, con el historial hasta el 27-nov-2026 09:02.
- [ ] Primer commit y repositorio en GitHub (`docs/despliegue.md`).
- [ ] Publicar en Vercel conectado al repositorio (cada push redespliega).
- [ ] Opcional: que la revisión automática de precios haga commit de `data/precios.json` en GitHub en vez de escribir en el panel de Claude. La tarea programada actual termina el 29-nov-2026.
