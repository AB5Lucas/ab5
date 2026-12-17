# Atualizar-SC-TOTVS.ps1
# Atualiza a planilha "SC TOTVS.xlsx" (consulta Power Query/ODBC "Crystal" ao banco do TOTVS) e salva, para o OneDrive
# mandar o arquivo novo ao AB5 Hub. Roda o tempo todo num PC da AB5 que tem o TOTVS/ODBC:
#   - todo dia no horario "dailyAt" (config.json);
#   - quando o Hub pede (alguem clicou em Buscar/Sincronizar numa SC do TOTVS): pergunta ao Hub a cada "pollSeconds".
# Enquanto roda, nao deixa o PC entrar em suspensao (a tela pode apagar/bloquear).
# Quando este arquivo muda no OneDrive (versao nova), o script se reinicia sozinho com a versao nova.
# Uso: powershell -ExecutionPolicy Bypass -File Atualizar-SC-TOTVS.ps1 [-Once] [-Config caminho\config.json]
param(
  [string]$Config = (Join-Path $PSScriptRoot "config.json"),
  [switch]$Once,
  [switch]$Headless
)
$ErrorActionPreference = "Stop"
$cfg = Get-Content -LiteralPath $Config -Raw -Encoding UTF8 | ConvertFrom-Json
$logFile = Join-Path $PSScriptRoot "atualizar-sc-totvs.log"
$self = $MyInvocation.MyCommand.Path
$version = "2026-12-17b"

# Planilha: "workbook" do config.json; vazio = "SC TOTVS.xlsx" na pasta acima desta (a pasta do script fica dentro de
# Geral\06 SOLICITACOES DE COMPRAS\TOTVS no OneDrive, entao funciona em qualquer PC que sincroniza essa pasta).
$workbook = [string]$cfg.workbook
if (-not $workbook -or -not (Test-Path -LiteralPath $workbook)) {
  $workbook = Join-Path (Split-Path -Parent $PSScriptRoot) "SC TOTVS.xlsx"
}

function Log([string]$msg) {
  $line = "{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $msg
  Write-Host $line
  # O OneDrive pode estar enviando o log: nunca deixa uma falha ao gravar o log derrubar o script.
  for ($i = 0; $i -lt 3; $i++) {
    try {
      Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
      if ((Get-Item -LiteralPath $logFile).Length -gt 400KB) { (Get-Content -LiteralPath $logFile -Tail 2000) | Set-Content -LiteralPath $logFile -Encoding UTF8 }
      return
    } catch { Start-Sleep -Milliseconds 500 }
  }
}

# "computer" no config.json: o unico PC que atualiza a planilha. Em qualquer outro, o script tira a propria tarefa
# agendada e para (assim a troca de PC e feita so pelo config.json, sem ir ao PC antigo).
if ($cfg.computer -and $env:COMPUTERNAME -ne [string]$cfg.computer) {
  $msg = "Este PC ($env:COMPUTERNAME) nao e o PC configurado ($($cfg.computer))"
  try {
    Unregister-ScheduledTask -TaskName "AB5 Hub - Atualizar SC TOTVS" -Confirm:$false -ErrorAction Stop
    Log "$msg`: tarefa agendada removida; script encerrado."
  } catch {
    Log "$msg`: script encerrado (tarefa agendada nao encontrada ou nao removida: $($_.Exception.Message))."
  }
  exit 0
}

function Invoke-Hub([string]$fn, [hashtable]$body) {
  $json = [System.Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Compress))
  Invoke-RestMethod -Method Post -Uri ("{0}/rest/v1/rpc/{1}" -f $cfg.supabaseUrl.TrimEnd('/'), $fn) `
    -Headers @{ apikey = $cfg.anonKey } -ContentType "application/json; charset=utf-8" -Body $json -TimeoutSec 30
}

# Mantem o PC acordado enquanto o script roda (ES_CONTINUOUS | ES_SYSTEM_REQUIRED).
try {
  Add-Type -Namespace AB5 -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
  [void][AB5.Power]::SetThreadExecutionState([uint32]2147483649)
} catch { }

function Get-Summary($wb) {
  # Linhas, ultima SC e ultima emissao da tabela da consulta (para o log mostrar se vieram dados novos).
  foreach ($ws in $wb.Worksheets) {
    foreach ($lo in $ws.ListObjects) {
      try {
        $rows = $lo.ListRows.Count
        $num = ""; $dt = ""
        foreach ($c in $lo.ListColumns) {
          if ($c.Name -eq "NUMERO" -and $rows -gt 0) { foreach ($v in $c.DataBodyRange.Value2) { if ([string]$v -gt $num) { $num = [string]$v } } }
          if ($c.Name -eq "DATA REDUZIDA" -and $rows -gt 0) { foreach ($v in $c.DataBodyRange.Value2) { if ([string]$v -gt $dt) { $dt = [string]$v } } }
        }
        return "$rows linhas, ultima SC $num, ultima emissao $dt"
      } catch { }
    }
  }
  return "?"
}

# Excel oculto que sobrou de uma atualizacao interrompida (janela do script fechada no meio, 17/12) segura a planilha e
# todo Open seguinte falha com "O Microsoft Excel nao pode acessar o arquivo". So fecha os Excel abertos por automacao
# (linha de comando com /automation ou -Embedding); o Excel aberto pela pessoa nao e tocado.
function Stop-OrphanExcel {
  try {
    $orphans = @(Get-CimInstance Win32_Process -Filter "Name='EXCEL.EXE'" | Where-Object { $_.CommandLine -match '/automation|-Embedding' })
    foreach ($p in $orphans) { try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch { } }
    if ($orphans.Count) { Log "Fechado(s) $($orphans.Count) Excel oculto(s) que ficou(aram) de uma atualizacao interrompida."; Start-Sleep -Seconds 3 }
  } catch { }
}

function Update-Workbook {
  if (-not (Test-Path -LiteralPath $workbook)) { throw "Planilha nao encontrada: $workbook" }
  Stop-OrphanExcel
  $excel = New-Object -ComObject Excel.Application
  $excel.Visible = $false
  $excel.DisplayAlerts = $false
  $excel.AskToUpdateLinks = $false
  $wb = $null
  try {
    # O arquivo pode estar preso pelo OneDrive por alguns segundos: tenta abrir de novo antes de desistir.
    for ($try = 1; ; $try++) {
      try { $wb = $excel.Workbooks.Open($workbook, 0, $false); break }
      catch { if ($try -ge 4) { throw }; Log "Abrir a planilha falhou (tentativa $try): $($_.Exception.Message.Split([char]10)[0]); tentando de novo em 20 s"; Start-Sleep -Seconds 20 }
    }
    if ($wb.ReadOnly) { throw "A planilha abriu somente leitura (alguem esta com ela aberta?)" }
    $before = Get-Summary $wb
    # Consulta em primeiro plano e uma a uma: o Refresh so volta quando os dados chegaram (o RefreshAll da consulta
    # do Power Query roda em segundo plano e o arquivo era salvo antes de os dados chegarem).
    $n = 0
    foreach ($ws in $wb.Worksheets) {
      foreach ($lo in $ws.ListObjects) {
        $qt = $null
        try { $qt = $lo.QueryTable } catch { }
        if ($qt) {
          try { $qt.BackgroundQuery = $false } catch { }
          [void]$qt.Refresh($false)
          $n++
        }
      }
    }
    foreach ($c in $wb.Connections) {
      try { $c.OLEDBConnection.BackgroundQuery = $false } catch { }
      try { $c.ODBCConnection.BackgroundQuery = $false } catch { }
    }
    if ($n -eq 0) { $wb.RefreshAll() }
    $excel.CalculateUntilAsyncQueriesDone()
    $after = Get-Summary $wb
    Log "Consulta: antes $before; depois $after ($n tabela(s) atualizada(s))."
    # O OneDrive pode estar enviando a versao anterior ("Documento nao salvo"): tenta salvar de novo algumas vezes.
    for ($try = 1; ; $try++) {
      try { $wb.Save(); break }
      catch { if ($try -ge 6) { throw }; Log "Salvar falhou (tentativa $try): $($_.Exception.Message); tentando de novo em 15 s"; Start-Sleep -Seconds 15 }
    }
  } finally {
    if ($wb) { try { $wb.Close($false) | Out-Null } catch { }; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb) }
    try { $excel.Quit() } catch { }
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
    Stop-OrphanExcel
    try { Invoke-Hub "totvs_agent_done" @{ _token = $cfg.token; _ok = $false; _error = $err } | Out-Null } catch { }
  }
}

$daily = [TimeSpan]::Parse($(if ($cfg.dailyAt) { $cfg.dailyAt } else { "06:30" }))
$poll = [int]$(if ($cfg.pollSeconds) { $cfg.pollSeconds } else { 60 })
$lastDaily = $null
$stamp = (Get-Item -LiteralPath $self).LastWriteTimeUtc
if ($Once) { Log "Script $version (manual) no PC $env:COMPUTERNAME (planilha: $workbook)."; Run-Refresh "manual"; exit 0 }

# No Windows 11 o Terminal mostra a janela mesmo com -WindowStyle Hidden, e fechar a janela matava o script no meio da
# atualizacao (Excel oculto preso). Sem janela de verdade: reabre o script pelo conhost --headless e sai.
$conhost = Join-Path $env:SystemRoot "System32\conhost.exe"
function Start-Self {
  $args2 = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", "`"$self`"", "-Config", "`"$Config`"", "-Headless")
  if (Test-Path -LiteralPath $conhost) { Start-Process -FilePath $conhost -ArgumentList (@("--headless", "powershell.exe") + $args2) -WindowStyle Hidden }
  else { Start-Process -FilePath "powershell.exe" -WindowStyle Hidden -ArgumentList $args2 }
}
if (-not $Headless) { Start-Self; exit 0 }

# Uma copia so: a tarefa agendada tenta iniciar a cada 10 min (para religar se cair); se ja ha uma rodando, sai.
$mutex = New-Object System.Threading.Mutex($false, "AB5HubAtualizarSCTOTVS")
$owned = $false
try { $owned = $mutex.WaitOne(90000) } catch [System.Threading.AbandonedMutexException] { $owned = $true }
if (-not $owned) { exit 0 }
# A tarefa agendada criada pelo instalador antigo chama o powershell.exe direto, e no Windows 11 isso abre a janela
# preta a cada 10 min (o vigia da tarefa). Troca a acao da propria tarefa para o conhost --headless (nenhuma janela),
# sem precisar rodar o INSTALAR.cmd de novo no PC.
function Repair-Task {
  $name = "AB5 Hub - Atualizar SC TOTVS"
  try {
    $t = Get-ScheduledTask -TaskName $name -ErrorAction Stop
    if (-not (Test-Path -LiteralPath $conhost)) { return }
    if (@($t.Actions | Where-Object { $_.Execute -match 'conhost' -and $_.Arguments -match '--headless' }).Count -gt 0) { return }
    $new = New-ScheduledTaskAction -Execute $conhost -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$self`" -Headless"
    Set-ScheduledTask -TaskName $name -Action $new -ErrorAction Stop | Out-Null
    Log "Tarefa agendada ajustada para rodar sem janela (conhost --headless)."
  } catch {
    Log "Nao consegui ajustar a tarefa agendada para rodar sem janela: $($_.Exception.Message). Rode o INSTALAR.cmd de novo neste PC."
  }
}
Repair-Task
Log "Script $version iniciado no PC $env:COMPUTERNAME (planilha: $workbook; diario as $daily; pergunta ao Hub a cada $poll s)."

while ($true) {
  try {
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
    # Versao nova do script no OneDrive: reinicia com ela (a tarefa agendada nao precisa ser instalada de novo).
    $cur = (Get-Item -LiteralPath $self).LastWriteTimeUtc
    if ($cur -ne $stamp) {
      Start-Sleep -Seconds 10
      Log "Versao nova do script encontrada; reiniciando."
      $mutex.ReleaseMutex()
      Start-Self
      exit 0
    }
  } catch {
    Log "Erro no ciclo: $($_.Exception.Message)"
  }
  Start-Sleep -Seconds $poll
}
