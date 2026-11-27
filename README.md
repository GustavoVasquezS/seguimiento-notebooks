# Seguimiento de notebooks

Ranking precio-calidad e historial de precios de notebooks con GPU NVIDIA (RTX 5050, 5060 y 4060) en tiendas chilenas. Pensado para elegir un equipo que sirva para programar, probar modelos de IA en el propio computador y jugar de vez en cuando.

Sitio: <https://seguimiento-notebooks.vercel.app>

## Qué muestra

Pensado primero para celular, con una pestaña por tema:

- **Resumen:** el mejor precio-calidad del momento, la RTX 5060 más barata, el equipo más barato y la mayor baja.
- **Ranking:** puntos de calidad por cada $100.000. Se puede ordenar por valor, puntaje o precio y dejar solo los equipos en presupuesto. Cada equipo se expande para ver su ficha, el desglose del puntaje y su precio.
- **Precios:** gráfico del mejor precio de cada equipo en el tiempo, o de un equipo tienda por tienda.
- **Ofertas:** las tiendas de la última revisión agrupadas por equipo, con link directo.
- **Info:** cómo se calculan el precio, el puntaje y el valor.

Solo se consideran precios pagables sin tarjetas de tienda y de equipos con stock confirmado.

Los precios se revisan solos cada hora (página de la tienda o SoloTodo) y Claude busca equipos nuevos dos veces al día: ver [`docs/automatizacion.md`](docs/automatizacion.md).

## Usarlo en tu computador

Requiere [Node.js](https://nodejs.org) 18 o superior.

```bash
npm run dev       # abre http://localhost:3000
npm run validar   # revisa que los datos estén bien
```

No tiene dependencias ni paso de compilación: es HTML, CSS y JavaScript.

## Datos

- `data/equipos.json`: equipos candidatos, ficha técnica y puntaje.
- `data/precios.json`: historial de precios; cada revisión agrega filas al final.

El detalle de las reglas está en [`CLAUDE.md`](CLAUDE.md) y el procedimiento de actualización en [`docs/actualizar-precios.md`](docs/actualizar-precios.md).

## Publicación

Sitio estático en Vercel. Pasos en [`docs/despliegue.md`](docs/despliegue.md).

## Aviso

Los precios son referenciales y se tomaron de las páginas públicas de cada tienda en la fecha indicada. Pueden cambiar en cualquier momento: confirma siempre en la tienda antes de comprar. Este proyecto no tiene relación con las tiendas ni con las marcas mencionadas, y se entrega sin garantías (ver [`LICENSE`](LICENSE)).

## Licencia

MIT © 2026 GustavoVasquezS
