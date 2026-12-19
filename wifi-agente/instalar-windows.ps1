# Instala el programa de la wifi de ROCE en este ordenador con Windows. No hace falta ser administrador.
$ErrorActionPreference = 'Stop'
$origen  = Split-Path -Parent $MyInvocation.MyCommand.Path
$destino = Join-Path $env:LOCALAPPDATA 'roce-wifi'

function Parar($msg) { Write-Host ''; Write-Host $msg -ForegroundColor Red; Read-Host 'Pulsa Intro para cerrar'; exit 1 }

try {
  if (-not (Test-Path (Join-Path $origen 'wifi-agente.env'))) { Parar 'Falta el archivo wifi-agente.env en esta carpeta.' }

  $python = $null
  try { $python = & py -3 -c 'import sys; print(sys.executable)' 2>$null } catch {}
  if (-not $python) { try { $python = & python -c 'import sys; print(sys.executable)' 2>$null } catch {} }
  if (-not $python) { Parar 'Este ordenador no tiene Python. Instalalo desde https://www.python.org/downloads/ y vuelve a abrir este instalador.' }
  $pythonw = Join-Path (Split-Path -Parent $python) 'pythonw.exe'
  if (-not (Test-Path $pythonw)) { Parar "No encuentro pythonw.exe junto a $python" }

  New-Item -ItemType Directory -Force -Path $destino | Out-Null
  Copy-Item (Join-Path $origen 'wifi_agente.py'), (Join-Path $origen 'wifi-agente.env') -Destination $destino -Force

  Write-Host 'Comprobando la conexion...'
  & $python (Join-Path $destino 'wifi_agente.py') --probar
  if ($LASTEXITCODE -ne 0) { Parar 'No ha podido conectar. Comprueba que este ordenador esta en la red del local (no en ROCE_Clientes).' }

  # Arranca solo y, si se cierra o se reinicia el ordenador, vuelve a arrancar en menos de 5 minutos (con la sesion iniciada).
  $accion  = New-ScheduledTaskAction -Execute $pythonw -Argument ('"{0}"' -f (Join-Path $destino 'wifi_agente.py')) -WorkingDirectory $destino
  $cada    = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
  $ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName 'ROCE wifi' -Action $accion -Trigger $cada -Settings $ajustes -Force | Out-Null
  Start-ScheduledTask -TaskName 'ROCE wifi'

  # El ordenador no debe suspenderse solo mientras esta enchufado (la pantalla si puede apagarse).
  powercfg /change standby-timeout-ac 0
  powercfg /change hibernate-timeout-ac 0

  Write-Host ''
  Write-Host 'Listo: el programa de la wifi esta en marcha.' -ForegroundColor Green
  Write-Host "Se ha quitado la suspension automatica de este ordenador. Registro: $destino\registro.log"
  Read-Host 'Pulsa Intro para cerrar'
} catch {
  Parar ('Error: ' + $_.Exception.Message)
}
