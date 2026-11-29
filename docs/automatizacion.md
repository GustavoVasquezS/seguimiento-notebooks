# Actualización automática

El sitio se actualiza solo, en tres niveles: GitHub Actions y una tarea en el PC del comprador revisan los precios cada hora, y Claude revisa equipos nuevos 2 veces al día.

## 1. Precios y stock, cada hora (GitHub Actions)

`.github/workflows/precios.yml` corre en el minuto 17 de cada hora. GitHub puede atrasarlo unos minutos. El workflow hace cuatro pasos:

1. `node scripts/revisar-precios.mjs` revisa cada equipo de `data/equipos.json`:
   - **Directo en la tienda:** Paris (precio internet y precio Cencosud de la página), Tecnomas (precio por transferencia) y OPC Store (JSON de Shopify).
   - **API pública de SoloTodo** (`solotodo_id` de cada equipo) para el resto de las tiendas: Falabella, Ripley, PC Factory, Lider y otras. Solo se usan datos de menos de 6 horas: SoloTodo revisa Falabella y Ripley cada ~3 horas, y la nota de la fila dice la hora del dato. Se omite Mercado Libre.
   - En Falabella, Paris, Ripley, Lider y Hites el precio oferta de SoloTodo es con tarjeta de tienda: se registra el precio normal y el de tarjeta va en `nota`.
   - Agrega una revisión al final de `data/precios.json` **solo si cambió algo** (precio, condición o tiendas con stock).
   - Si la tienda responde 404 (retiró la página del producto), cuenta como sin stock.
   - Si una tienda que tenía stock en la revisión anterior no se pudo verificar (bloqueo, página caída o dato viejo en SoloTodo), se conserva su último precio verificado por hasta 24 horas, con la nota "Sin verificar desde dd-mm hh:mm (motivo)". Pasadas las 24 horas, la tienda queda como sin stock. Así una falla puntual no muestra un "sin stock" falso ni detiene la revisión de las demás tiendas.
   - **Paris bloquea las lecturas desde GitHub** (HTTP 403) y SoloTodo no tiene datos de Paris de varios equipos. Desde GitHub, Paris queda "sin verificar"; lo actualiza la tarea del PC (sección 1b).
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

GitHub ejecuta los workflows programados con atraso y a veces se salta horas (el 28-nov-2026 corrió 3 veces en 24 horas). La tarea del PC cubre esas horas mientras el PC está encendido.

## 1b. Precios desde el PC, cada hora (Programador de tareas de Windows)

`scripts/revision-pc.ps1` hace lo mismo que el workflow, pero desde la red de la casa, donde Paris sí responde:

- Trabaja en un clon aparte, `%LOCALAPPDATA%seguimiento-notebooks-bot`, que deja igual a `origin/main` antes de cada revisión. No toca la carpeta de desarrollo.
- Corre `revisar-precios.mjs`, `buscar-candidatos.mjs` y el validador. Si `data/` cambió, hace commit ("Datos: revisión automática desde el PC …") y push a `main` con el autor y correo noreply de la carpeta de desarrollo. Si el push es rechazado porque `main` avanzó, repite la revisión una vez.
- Corre en el minuto 47 de cada hora, solo con la sesión de Windows iniciada. Si el PC estaba apagado o suspendido, corre apenas vuelve.
- Registro: `%LOCALAPPDATA%seguimiento-notebooks-bot.log`.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scriptsevision-pc.ps1               # una revisión ahora
powershell -NoProfile -ExecutionPolicy Bypass -File scriptsevision-pc.ps1 -Instalar      # crea la tarea de cada hora
powershell -NoProfile -ExecutionPolicy Bypass -File scriptsevision-pc.ps1 -Desinstalar   # borra la tarea
Get-Content $env:LOCALAPPDATAseguimiento-notebooks-bot.log -Tail 30                        # últimas líneas del registro
```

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
