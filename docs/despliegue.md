# Despliegue: repositorio local → GitHub → Vercel

## 1. Repositorio local (una sola vez)

Abre una terminal en la carpeta del proyecto (en VS Code: Terminal → New Terminal):

```bash
git init -b main
git add .
git commit -m "Primera versión: sitio estático con ranking e historial de precios"
```

## 2. Subir a GitHub

**Opción A, con GitHub CLI (`gh`):**

```bash
gh auth login        # solo si no has iniciado sesión
gh repo create seguimiento-notebooks --public --source . --remote origin --push
```

**Opción B, desde la web:**

1. Crea un repositorio vacío llamado `seguimiento-notebooks` en https://github.com/new (sin README, sin .gitignore y sin licencia: ya están en el proyecto).
2. Conéctalo y sube:

   ```bash
   git remote add origin https://github.com/GustavoVasquezS/seguimiento-notebooks.git
   git push -u origin main
   ```

## 3. Publicar en Vercel

1. Entra a https://vercel.com/new con tu cuenta de GitHub.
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

```bash
npm run validar
npm run dev   # mirar http://localhost:3000
```
