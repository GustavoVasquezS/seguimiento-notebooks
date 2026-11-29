# Revisión de precios desde el PC del comprador, con el Programador de tareas de Windows (cada hora, minuto 47).
# Paris bloquea las lecturas desde GitHub Actions (HTTP 403); desde una red de casa responde. Ver docs/automatizacion.md.
# Trabaja en un clon aparte (%LOCALAPPDATA%\seguimiento-notebooks-bot), así que no toca la carpeta de desarrollo.
# Hace push a main solo si cambió algo y el validador pasó.
#
# Uso (PowerShell):
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\revision-pc.ps1              # corre una revisión ahora
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\revision-pc.ps1 -Instalar     # crea la tarea de cada hora
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\revision-pc.ps1 -Desinstalar  # borra la tarea
# Registro: %LOCALAPPDATA%\seguimiento-notebooks-bot.log
param([switch]$Instalar, [switch]$Desinstalar)

$ErrorActionPreference = 'Continue'
$Nombre = 'Seguimiento notebooks - precios'
$Repo = 'https://github.com/GustavoVasquezS/seguimiento-notebooks.git'
$Dev = Split-Path -Parent $PSScriptRoot
$Clon = Join-Path $env:LOCALAPPDATA 'seguimiento-notebooks-bot'
$Log = Join-Path $env:LOCALAPPDATA 'seguimiento-notebooks-bot.log'

if ($Desinstalar) {
  Unregister-ScheduledTask -TaskName $Nombre -Confirm:$false
  Write-Output "Tarea '$Nombre' borrada."
  exit 0
}

if ($Instalar) {
  $arg = "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  $accion = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument $arg
  $inicio = (Get-Date).Date.AddMinutes(47)
  $disparador = New-ScheduledTaskTrigger -Once -At $inicio -RepetitionInterval (New-TimeSpan -Hours 1)
  $ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName $Nombre -Action $accion -Trigger $disparador -Settings $ajustes -Force `
    -Description 'Revisa precios de notebooks cada hora y hace push a GitHub si cambiaron (scripts\revision-pc.ps1).' | Out-Null
  Write-Output "Tarea '$Nombre' creada: cada hora en el minuto 47, solo con la sesión iniciada. Registro: $Log"
  exit 0
}

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
if ((Test-Path $Log) -and (Get-Item $Log).Length -gt 1MB) { Move-Item $Log "$Log.anterior" -Force }

function Write-Registro([string]$texto) {
  Add-Content -Path $Log -Encoding UTF8 -Value ("[{0:yyyy-MM-dd HH:mm:ss}] {1}" -f (Get-Date), $texto)
}

# Corre un programa, copia su salida al registro y devuelve el código de salida.
function Invoke-Paso([string]$exe, [string[]]$argumentos) {
  & $exe @argumentos 2>&1 | ForEach-Object { Add-Content -Path $Log -Encoding UTF8 -Value "    $_" }
  return $LASTEXITCODE
}

Write-Registro '--- Revisión desde el PC'
if (-not (Test-Path (Join-Path $Clon '.git'))) {
  if ((Invoke-Paso 'git' @('clone', '-q', $Repo, $Clon)) -ne 0) { Write-Registro 'ERROR: no se pudo clonar el repositorio.'; exit 1 }
}
# Los commits salen con el mismo autor y correo (noreply de GitHub) que la carpeta de desarrollo.
foreach ($k in 'user.name', 'user.email') {
  $v = (& git -C $Dev config $k)
  if ($v) { & git -C $Clon config $k $v }
}

Set-Location $Clon
for ($intento = 1; $intento -le 2; $intento++) {
  # El clon es solo del bot: se deja igual a origin/main antes de cada revisión.
  if ((Invoke-Paso 'git' @('fetch', '-q', 'origin', 'main')) -ne 0) { Write-Registro 'ERROR: git fetch falló (¿sin internet?).'; exit 1 }
  Invoke-Paso 'git' @('reset', '-q', '--hard', 'origin/main') | Out-Null
  Invoke-Paso 'git' @('clean', '-qfd', 'data') | Out-Null

  if ((Invoke-Paso 'node' @('scripts/revisar-precios.mjs')) -ne 0) { Write-Registro 'ERROR: revisar-precios.mjs falló.'; exit 1 }
  if ((Invoke-Paso 'node' @('scripts/buscar-candidatos.mjs')) -ne 0) {
    Write-Registro 'Aviso: buscar-candidatos.mjs falló; se deja candidatos.json como estaba.'
    Invoke-Paso 'git' @('checkout', '--', 'data/candidatos.json') | Out-Null
  }
  if ((Invoke-Paso 'node' @('scripts/validar-datos.mjs')) -ne 0) { Write-Registro 'ERROR: el validador encontró errores; no hay commit.'; exit 1 }

  & git add data/
  & git diff --cached --quiet
  if ($LASTEXITCODE -eq 0) { Write-Registro 'Sin cambios: no hay commit.'; exit 0 }

  $msg = 'Datos: revisión automática desde el PC ' + (Get-Date -Format 'dd-MM-yyyy HH:mm')
  if ((Invoke-Paso 'git' @('commit', '-q', '-m', $msg)) -ne 0) { Write-Registro 'ERROR: git commit falló.'; exit 1 }
  if ((Invoke-Paso 'git' @('push', '-q', 'origin', 'HEAD:main')) -eq 0) { Write-Registro "Push hecho: $msg"; exit 0 }
  # Si main avanzó (por ejemplo, un commit de GitHub Actions), se repite la revisión sobre la versión nueva.
  Write-Registro "Push rechazado (intento $intento); se repite sobre origin/main."
}
Write-Registro 'ERROR: no se pudo hacer push después de 2 intentos.'
exit 1
