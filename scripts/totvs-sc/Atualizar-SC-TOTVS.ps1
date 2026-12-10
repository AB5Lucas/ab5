# Atualizar-SC-TOTVS.ps1
# Atualiza a planilha "SC TOTVS.xlsx" (Dados > Atualizar tudo: consulta ODBC "Crystal" ao banco do TOTVS) e salva,
# para o OneDrive mandar o arquivo novo ao AB5 Hub. Roda o tempo todo num PC da AB5 que tem o TOTVS/ODBC:
#   - todo dia no horario "dailyAt" (config.json);
#   - quando o Hub pede (alguem clicou em Buscar/Sincronizar numa SC do TOTVS): pergunta ao Hub a cada "pollSeconds".
# Uso: powershell -ExecutionPolicy Bypass -File Atualizar-SC-TOTVS.ps1 [-Once] [-Config caminho\config.json]
param(
  [string]$Config = (Join-Path $PSScriptRoot "config.json"),
  [switch]$Once
)
$ErrorActionPreference = "Stop"
$cfg = Get-Content -LiteralPath $Config -Raw -Encoding UTF8 | ConvertFrom-Json
$logFile = Join-Path $PSScriptRoot "atualizar-sc-totvs.log"

# Planilha: "workbook" do config.json; vazio = "SC TOTVS.xlsx" na pasta acima desta (a pasta do script fica dentro de
# Geral\06 SOLICITACOES DE COMPRAS\TOTVS no OneDrive, entao funciona em qualquer PC que sincroniza essa pasta).
$workbook = [string]$cfg.workbook
if (-not $workbook -or -not (Test-Path -LiteralPath $workbook)) {
  $workbook = Join-Path (Split-Path -Parent $PSScriptRoot) "SC TOTVS.xlsx"
}

function Log([string]$msg) {
  $line = "{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $msg
  Write-Host $line
  Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
  # Log nao cresce sem fim: guarda as ultimas 2000 linhas.
  if ((Get-Item -LiteralPath $logFile).Length -gt 400KB) { (Get-Content -LiteralPath $logFile -Tail 2000) | Set-Content -LiteralPath $logFile -Encoding UTF8 }
}

function Invoke-Hub([string]$fn, [hashtable]$body) {
  $json = [System.Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Compress))
  Invoke-RestMethod -Method Post -Uri ("{0}/rest/v1/rpc/{1}" -f $cfg.supabaseUrl.TrimEnd('/'), $fn) `
    -Headers @{ apikey = $cfg.anonKey } -ContentType "application/json; charset=utf-8" -Body $json -TimeoutSec 30
}

function Update-Workbook {
  if (-not (Test-Path -LiteralPath $workbook)) { throw "Planilha nao encontrada: $workbook" }
  $excel = New-Object -ComObject Excel.Application
  $excel.Visible = $false
  $excel.DisplayAlerts = $false
  $excel.AskToUpdateLinks = $false
  $wb = $null
  try {
    $wb = $excel.Workbooks.Open($workbook, 0, $false)
    if ($wb.ReadOnly) { throw "A planilha abriu somente leitura (alguem esta com ela aberta?)" }
    # Consulta em primeiro plano: o RefreshAll so volta quando os dados chegaram.
    foreach ($c in $wb.Connections) { try { $c.OLEDBConnection.BackgroundQuery = $false } catch { } }
    $wb.RefreshAll()
    $excel.CalculateUntilAsyncQueriesDone()
    # O OneDrive pode estar enviando a versao anterior ("Documento nao salvo"): tenta salvar de novo algumas vezes.
    for ($try = 1; ; $try++) {
      try { $wb.Save(); break }
      catch { if ($try -ge 6) { throw }; Log "Salvar falhou (tentativa $try): $($_.Exception.Message); tentando de novo em 15 s"; Start-Sleep -Seconds 15 }
    }
  } finally {
    if ($wb) { $wb.Close($false) | Out-Null; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb) }
    $excel.Quit()
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  }
}

function Run-Refresh([string]$why) {
  Log "Atualizando a planilha ($why)..."
  try {
    Update-Workbook
    Log "Planilha atualizada e salva."
    try { Invoke-Hub "totvs_agent_done" @{ _token = $cfg.token; _ok = $true; _error = $null } | Out-Null } catch { Log "Aviso ao Hub falhou: $($_.Exception.Message)" }
  } catch {
    $err = $_.Exception.Message
    Log "ERRO ao atualizar: $err"
    try { Invoke-Hub "totvs_agent_done" @{ _token = $cfg.token; _ok = $false; _error = $err } | Out-Null } catch { }
  }
}

$daily = [TimeSpan]::Parse($(if ($cfg.dailyAt) { $cfg.dailyAt } else { "06:30" }))
$poll = [int]$(if ($cfg.pollSeconds) { $cfg.pollSeconds } else { 60 })
$lastDaily = $null
Log "Script iniciado no PC $env:COMPUTERNAME (planilha: $workbook; diario as $daily; pergunta ao Hub a cada $poll s)."
if ($Once) { Run-Refresh "manual"; exit 0 }

while ($true) {
  $now = Get-Date
  if ($now.TimeOfDay -ge $daily -and $lastDaily -ne $now.Date) {
    $lastDaily = $now.Date
    Run-Refresh "atualizacao diaria"
  }
  try {
    $r = Invoke-Hub "totvs_agent_poll" @{ _token = $cfg.token }
    if ($r.refresh) { Run-Refresh "pedido do Hub" }
  } catch {
    Log "Hub sem resposta: $($_.Exception.Message)"
  }
  Start-Sleep -Seconds $poll
}
