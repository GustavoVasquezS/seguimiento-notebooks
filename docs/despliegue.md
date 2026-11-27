# Despliegue: repositorio local → GitHub → Vercel

Los comandos sirven igual en PowerShell (Windows), en Git Bash o en macOS/Linux. En VS Code: Terminal → New Terminal, en la carpeta del proyecto.

## 1. Repositorio local (hecho)

Se creó con:

```powershell
git init -b main
git add .
git commit -m "Primera versión"
```

**Correo de los commits:** el repositorio es público y cada commit muestra el correo del autor. Usa el correo noreply de GitHub (Settings → Emails → "Keep my email address private"), solo para este repositorio:

```powershell
git config --local user.email "<ID>+<usuario>@users.noreply.github.com"
```

## 2. Subir a GitHub (repositorio creado)

Repositorio: <https://github.com/GustavoVasquezS/seguimiento-notebooks>

La primera vez:

```powershell
git remote add origin https://github.com/GustavoVasquezS/seguimiento-notebooks.git
git push -u origin main
```

Después basta con `git push`.

Si se crea de nuevo en otra cuenta: repositorio vacío en <https://github.com/new>, sin README, sin .gitignore y sin licencia (ya están en el proyecto). Con GitHub CLI (`winget install GitHub.cli`, luego `gh auth login`) también sirve `gh repo create seguimiento-notebooks --public --source . --remote origin --push`.

## 3. Publicar en Vercel

1. Entra a <https://vercel.com/new> con tu cuenta de GitHub.
2. Importa el repositorio `seguimiento-notebooks`.
3. Configuración:
   - **Framework Preset:** Other
   - **Build Command:** vacío
   - **Output Directory:** vacío (la raíz del proyecto)
   - **Install Command:** vacío
4. Deploy. Queda en una dirección del tipo `https://seguimiento-notebooks.vercel.app`.

Desde ahí, cada `git push` a `main` publica una versión nueva sola. Los JSON de `data/` no se cachean (`vercel.json`), así que los precios nuevos se ven apenas termina el despliegue.

**Alternativa por terminal:** `npx vercel` (primera vez, enlaza el proyecto) y `npx vercel --prod`.

## 4. Revisar antes de cada push

```powershell
npm run validar
npm run dev   # mirar http://localhost:3000
```
