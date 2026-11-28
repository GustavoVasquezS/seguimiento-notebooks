# Actualización automática

El sitio se actualiza solo, en dos niveles.

## 1. Precios y stock, cada hora (GitHub Actions)

`.github/workflows/precios.yml` corre en el minuto 17 de cada hora. GitHub puede atrasarlo unos minutos. El workflow hace cuatro pasos:

1. `node scripts/revisar-precios.mjs` revisa cada equipo de `data/equipos.json`:
   - **Directo en la tienda:** Paris (precio internet y precio Cencosud de la página), Tecnomas (precio por transferencia) y OPC Store (JSON de Shopify).
   - **API pública de SoloTodo** (`solotodo_id` de cada equipo) para el resto de las tiendas: Falabella, Ripley, PC Factory, Lider y otras. Solo se usan datos de menos de 6 horas: SoloTodo revisa Falabella y Ripley cada ~3 horas, y la nota de la fila dice la hora del dato. Se omite Mercado Libre.
   - En Falabella, Paris, Ripley, Lider y Hites el precio oferta de SoloTodo es con tarjeta de tienda: se registra el precio normal y el de tarjeta va en `nota`.
   - Agrega una revisión al final de `data/precios.json` **solo si cambió algo** (precio, condición o tiendas con stock).
   - Si la tienda responde 404 (retiró la página del producto), cuenta como sin stock.
   - Si una tienda que tenía stock en la revisión anterior no se pudo verificar, no escribe nada y el workflow falla. Así una tienda caída no aparece como "sin stock". La hora siguiente lo vuelve a intentar.
2. `node scripts/buscar-candidatos.mjs` escribe en `data/candidatos.json` los notebooks de SoloTodo que cumplen los requisitos y no están en `equipos.json`.
3. `npm run validar`: si hay errores, no se hace commit.
4. Si `data/` cambió, hace commit y push a `main` como `github-actions[bot]`. Vercel publica cada push.

La página muestra "Revisado <hora> · sin cambios" con la última ejecución exitosa del workflow, aunque esa hora no haya traído cambios.

### Comandos

```powershell
node scripts/revisar-precios.mjs --dry   # muestra la revisión sin escribir nada
node scripts/buscar-candidatos.mjs
gh workflow run precios.yml              # corre el workflow ahora (requiere gh)
gh run list --workflow precios.yml       # últimas ejecuciones
```

Sin `gh`, se puede correr a mano desde GitHub: pestaña **Actions** → **Precios cada hora** → **Run workflow**.

### Si algo falla

- **Una tienda cambió su página:** el lector de esa tienda está en `LECTORES` dentro de `scripts/revisar-precios.mjs`. Mientras tanto, se usa SoloTodo si tiene un dato reciente.
- **Un equipo nuevo:** agrégale `solotodo_id`, el número que aparece en la URL de su ficha en solotodo.cl (`/products/<id>`). Sin ese campo, solo se revisan las tiendas que se leen directo y que ya estén en el historial.
- **GitHub desactiva los workflows programados** de un repositorio sin actividad por 60 días. Se reactivan en la pestaña Actions.

## 2. Equipos nuevos y criterio, 2 veces al día (Claude)

Una tarea programada de Claude Code en la nube corre a las 10:00 y a las 19:00. Lee `CLAUDE.md` y `data/candidatos.json`, y por cada candidato:

- confirma en la tienda el precio pagable sin tarjeta de tienda y el stock;
- si cumple los requisitos, lo agrega a `equipos.json` con su `solotodo_id` y su puntaje según la escala (máximo 2 por revisión);
- si no cumple, lo anota en `data/descartados.json` con el motivo, para no revisarlo de nuevo;
- revisa los avisos del validador (saltos de más de 25 %) y deja una nota si algo no cuadra.

Después corre `npm run validar`, hace commit y push. Los precios del equipo nuevo llegan en la siguiente revisión de cada hora.
