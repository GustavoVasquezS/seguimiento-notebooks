# CLAUDE.md — Seguimiento de notebooks

Contexto del proyecto para Claude (Claude Code, Claude en el chat o una tarea programada). Léelo antes de cambiar código o datos.

## Qué es

Sitio web estático que muestra un **ranking precio-calidad** y el **historial de precios** de notebooks con GPU NVIDIA vendidos en tiendas chilenas. Nació como un panel en Claude (noviembre de 2026) para decidir la compra de un notebook durante la semana de Black Friday, y se trasladó a este repositorio para publicarlo en GitHub y Vercel.

- Idioma del sitio, los datos y la documentación: **español de Chile**. Montos en CLP con punto de miles (`$1.266.990`).
- Sin dependencias ni paso de compilación: HTML + CSS + JavaScript, con d3 v7.9.0 incluido en `vendor/` (licencia ISC en `vendor/d3-LICENSE.txt`).
- Hosting: Vercel como sitio estático (sin framework). `vercel.json` evita que se cacheen los JSON de `data/`.

## Estructura

```
index.html                 Página: pestañas Resumen, Ranking, Precios, Ofertas e Info, y textos fijos
styles.css                 Estilos (primero para celular; modo claro y oscuro)
vendor/d3.min.js           Librería de gráficos (d3 v7.9.0)
app.js                     Cálculos puros (calcActual, calcSerie, calcOfertas) + dibujo de la página (pestañas, tarjetas, gráfico)
data/equipos.json          Equipos candidatos, ficha y puntaje
data/precios.json          Historial: una fila por tienda y equipo en cada revisión
data/candidatos.json       Notebooks de SoloTodo que cumplen los requisitos y aún no están en equipos.json
scripts/validar-datos.mjs  Valida los JSON y que los cálculos no fallen
scripts/revisar-precios.mjs   Revisión automática de precios (cada hora en GitHub Actions y en el PC)
scripts/revision-pc.ps1       Tarea de Windows que corre la revisión desde el PC (Paris bloquea a GitHub)
scripts/buscar-candidatos.mjs Escribe data/candidatos.json
.github/workflows/precios.yml Corre la revisión cada hora y hace push si hubo cambios
docs/automatizacion.md     Cómo funciona la actualización automática
docs/actualizar-precios.md Procedimiento para una revisión de precios
docs/despliegue.md         Pasos para GitHub y Vercel
```

## Diseño de la página

- Primero para celular (desde 360 px de ancho). Las pestañas siguen el patrón de los comparadores: puntaje en un círculo, precio primero y la ficha expandible.
  - **Resumen:** el mejor precio-calidad y tres destacados.
  - **Ranking:** tarjetas que se expanden con la ficha, el desglose del puntaje y el precio.
  - **Precios:** el gráfico.
  - **Ofertas:** tiendas agrupadas por equipo.
  - **Info:** la metodología en preguntas desplegables.
- Cada pestaña tiene su enlace (`#ranking`, `#precios`…), que sirve para compartir y para el botón atrás.
- Textos breves a la vista y el detalle en `<details>`. Botones y pestañas de al menos 44 px de alto.
- Para probar en tamaño celular: `npm run dev` y las herramientas de desarrollo del navegador (Ctrl+Shift+M).

## Comandos

- `npm run dev` → sirve el sitio en http://localhost:3000 (abrir `index.html` directo no sirve: `fetch` necesita un servidor).
- `npm run validar` → valida los datos. **Correrlo antes de cada commit que toque `data/`.** Los errores lo hacen fallar y los avisos solo se muestran.
  - Errores: formato y campos, condiciones permitidas, `stock` y condiciones antiguas solo en la primera revisión, precio entre $300.000 y $3.000.000, `precio_normal` ≥ precio, filas repetidas, fechas futuras, URL con rastreo o afiliado, pts fuera de escala, y que las filas de `precios.json` en `HEAD` sigan iguales y en el mismo orden (solo se agrega al final).
  - Avisos: filas nuevas con más de una fecha, saltos de más de 25 % en la misma tienda, más de 2 equipos nuevos, equipo nuevo fuera de $600.000–$1.400.000 o sin precio en la última revisión, y equipos sin precios.
  - Para revisar un commit ya hecho: `node scripts/validar-datos.mjs --base HEAD~1`.

## Datos

`data/equipos.json` → `{ rows, meta }`. Cada fila: `id` (minúsculas, números y guiones), `solotodo_id` (opcional: id del producto en SoloTodo, para la revisión automática), `equipo`, `gpu`, `cpu`, `ram`, `ssd`, `pantalla`, `pts_gpu`, `pts_cpu`, `pts_ram`, `pts_ssd`, `pts_pantalla`, `pts_resenas`, `puntaje` (= suma de los pts), `resena`, `nota`.

`data/precios.json` → `{ rows, meta }`. Cada fila: `fecha` (ISO con offset de Chile, p. ej. `2026-11-27T09:02:00-03:00`), `equipo_id`, `tienda`, `precio` (entero CLP), `condicion`, `precio_normal` (entero o `null`), `url` (link directo, sin afiliados), `nota`, y opcional `stock: "agotado"` (solo en filas antiguas; ver regla 4).

Reglas que no se rompen:

1. **Solo se agregan filas al final de `precios.json`.** Nunca se borran ni se editan filas antiguas: son el historial.
2. Todas las filas de una misma revisión llevan **la misma `fecha`**.
3. **Precio que se registra:** el más bajo que se puede pagar **sin tarjetas de tienda** (CMR, Cencosud, Ripley, Lider BCI): precio internet con tarjeta de crédito bancaria, o transferencia/débito, o cupón que no exija tarjeta de tienda. El precio con tarjeta de tienda va solo en `nota`. Condiciones para filas nuevas: `Internet (cualquier tarjeta)`, `Transferencia o débito`, `Con cupón`, `Promo <banco>`. En la primera revisión (25-nov-2026 08:40) también se usaron `Internet` y `Todo medio de pago`; quedan así en el historial, pero no se usan en filas nuevas.
4. **Stock confirmado:** solo se registra una tienda si su página permite comprar. Si está agotada o no se pudo verificar, no se agrega fila. Un equipo sin filas en la revisión más reciente aparece como "sin stock". La primera revisión tiene una fila con `stock: "agotado"` (victus-5050 en Paris); el código y el validador la aceptan para no romper el historial, pero las filas nuevas no llevan ese campo. En la revisión automática cuenta como stock el botón de compra en la página o la disponibilidad reciente en SoloTodo; si una tienda que tenía stock en la revisión anterior no se puede verificar, se conserva su último precio verificado por hasta 24 horas, con la nota "Sin verificar desde dd-mm hh:mm (motivo)"; después queda como sin stock (decidido el 28-nov-2026, porque Paris bloquea a GitHub y una sola tienda detenía toda la revisión).
5. No inventar precios. Fuentes válidas, en orden: la página de la tienda; o la API pública de SoloTodo si su dato tiene menos de 6 horas (en la revisión automática, para tiendas que no se pueden leer directo, como Falabella o Ripley). La fila dice su fuente en `nota` ("Leído en la tienda" o "Fuente: SoloTodo (hh:mm)"). En SoloTodo el precio oferta de Falabella, Paris, Ripley, Lider y Hites es con tarjeta de tienda: se registra el precio normal. Otros agregadores (Knasta) solo van en `nota`. Decidido el 27-nov-2026; ventana de SoloTodo ampliada de 2 a 6 horas el 28-nov-2026 porque SoloTodo revisa Falabella y Ripley cada ~3 horas.

## Cómo se calcula el ranking

- Puntaje (máx. 100). La GPU pesa más porque la VRAM decide qué modelos de IA corren en el equipo.
  - GPU 50: RTX 5060 = 45, RTX 4060 = 40, RTX 5050 = 35, o 32 si es de 75 W o menos o si las reseñas muestran menos rendimiento que otras RTX 5050.
  - CPU 15: relativo dentro del grupo. 15 = la más potente (Core i7-14650HX); 14 = Ryzen AI 7 350; 10–12 = Core i5/i7 HX o H de 13.ª gen y Ryzen 7 serie 200; 8 = generación más antigua (Ryzen 7 170, Zen 3+).
  - RAM 10: 16 GB = 7, o 6 si viene en un solo módulo (confirmado o probable; si no está confirmado, se dice en `nota`); 24 GB = 9; 32 GB = 10.
  - SSD 10: 512 GB = 5, 1 TB = 9.
  - Pantalla 10: 1080p a 144 o 165 Hz = 6; 1200p a 144 Hz = 7; 1200p o 2K a 165 Hz = 8.
  - Reseñas 5: según notas publicadas (Notebookcheck, PC Gamer, valoraciones en tiendas); sin reseñas todavía = 3.
- Valor = puntaje / (mejor precio actual / 100.000). Ordena primero los equipos con stock y luego por valor.
- Requisitos de un equipo nuevo: 15–16", ≥16 GB RAM, ≥512 GB SSD, NVIDIA RTX 5050/5060/4060 o superior con ≥8 GB de VRAM, precio pagable entre $600.000 y $1.400.000, con stock, vendido en Chile.
- Tope de presupuesto mostrado en la página: `PRESUPUESTO = 1300000` en `app.js` (la página dice "Presupuesto $600.000–$1.300.000"). El límite para sumar un equipo es más amplio ($1.400.000) para seguir los que están un poco sobre el tope por si bajan; en el ranking aparecen como "sobre tope". Otras tiendas pueden tener precios más altos que ese límite: lo que cuenta es el mejor precio.

## Privacidad

El repositorio es público: no agregar datos personales del dueño (nombre real completo, bancos o tarjetas que usa, dirección, correos). Hablar siempre de "el comprador" o del uso general. Los commits se firman con el correo noreply de GitHub, no con un correo personal (`git config --local user.email`).

## Estado y próximos pasos

- [x] Proyecto local creado desde el panel de Claude, con el historial hasta el 27-nov-2026 09:02.
- [x] Primer commit y repositorio en GitHub: <https://github.com/GustavoVasquezS/seguimiento-notebooks> (`docs/despliegue.md`).
- [x] Publicado en Vercel conectado al repositorio (cada push redespliega): <https://seguimiento-notebooks.vercel.app>
- [x] Diseño para celular con pestañas y detalle desplegable.
- [x] Revisión automática cada hora con GitHub Actions + SoloTodo, una tarea de Windows en el PC (para Paris) y Claude 2 veces al día para candidatos nuevos (`docs/automatizacion.md`). La tarea antigua del panel de Claude termina el 29-nov-2026.
