# Cómo hacer una revisión de precios

Procedimiento para actualizar `data/precios.json` (a mano o con Claude). Las reglas completas están en `CLAUDE.md`.

La revisión de cada hora ya es automática (`docs/automatizacion.md`). Este procedimiento sirve para una revisión a mano, por ejemplo, para confirmar un precio raro o una tienda que el script no cubre. Antes de empezar, haz `git pull`: el bot pudo haber agregado revisiones.

## Pasos

1. Para cada equipo de `data/equipos.json`, revisa las tiendas chilenas: Tecnomas, PC Factory, Falabella, Paris, Ripley, Lider, Hites, SP Digital, OPC Store, Mercado Libre (solo tienda oficial), la tienda de la marca y Acer Store. SoloTodo y Knasta sirven para encontrar dónde se vende, pero el precio se confirma en la tienda.
2. En cada página confirma **stock** (botón de compra activo; que no diga "Agotado", "Producto no disponible", "Sin stock" ni "Sin inventario").
3. Anota el precio más bajo que se puede pagar **sin tarjeta de tienda** y su condición. El precio con tarjeta de tienda va en `nota`.
4. Agrega las filas **al final** de `data/precios.json`, todas con la misma `fecha` (hora de Chile redondeada al minuto, formato `2026-11-27T15:59:00-03:00`).
5. Si encuentras un equipo nuevo que cumple los requisitos, agrégalo a `data/equipos.json` con su puntaje (escala en `CLAUDE.md`) y su `solotodo_id`. Máximo 2 por revisión.
6. Corre `npm run validar` **antes del commit**: compara contra el último commit para confirmar que solo agregaste filas al final. Corrige los errores y revisa los avisos (saltos de precio grandes, más de una fecha en la revisión, equipos nuevos fuera de rango).
7. Commit y push:

   ```bash
   git add data
   git commit -m "Precios: revisión 2026-11-27 15:59"
   git push
   ```

   Vercel redespliega solo con cada push.

## Cuándo avisar

Una revisión es importante si:

- un equipo bajó $10.000 o más;
- un equipo llegó a su precio más bajo desde que empezó el seguimiento;
- aparece un equipo nuevo con RTX 5060 a $1.300.000 o menos;
- el primero del ranking, o la RTX 5060 más barata, se quedó sin stock.
