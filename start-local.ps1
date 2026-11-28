$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$url = 'http://127.0.0.1:3000'

function Test-LabReady {
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri "$url/api/health" -TimeoutSec 1
    return $response.StatusCode -eq 200
  } catch {
    return $false
  }
}

if (-not (Test-LabReady)) {
  Start-Process -FilePath 'node' `
    -ArgumentList 'server.js' `
    -WorkingDirectory $root `
    -WindowStyle Hidden

  $ready = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    if (Test-LabReady) {
      $ready = $true
      break
    }
  }
  if (-not $ready) {
    throw '本机服务没有启动成功，请确认电脑已安装 Node.js。'
  }
}

Start-Process -FilePath $url
