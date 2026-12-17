# Instalar-Tarefa.ps1
# Cria a tarefa agendada que deixa o Atualizar-SC-TOTVS.ps1 rodando sempre que este usuario entra no Windows
# (o Excel precisa de uma sessao aberta para atualizar a consulta). Rode uma vez, no PowerShell deste usuario.
$script = Join-Path $PSScriptRoot "Atualizar-SC-TOTVS.ps1"
# Sem janela (conhost --headless): no Windows 11 o Terminal mostrava a janela e fechar ela parava a atualizacao no meio.
$conhost = Join-Path $env:SystemRoot "System32\conhost.exe"
if (Test-Path -LiteralPath $conhost) {
  $action = New-ScheduledTaskAction -Execute $conhost -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Headless"
} else {
  $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Headless"
}
# Ao entrar no Windows e, para religar se o script cair, a cada 10 min (o script sai sozinho se ja estiver rodando).
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$watch = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
$trigger = @($logon, $watch)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName "AB5 Hub - Atualizar SC TOTVS" -Action $action -Trigger $trigger -Settings $settings -Description "Atualiza a planilha SC TOTVS para o AB5 Hub" -Force | Out-Null
Start-ScheduledTask -TaskName "AB5 Hub - Atualizar SC TOTVS"
Write-Host "Tarefa criada e iniciada. Log: $(Join-Path $PSScriptRoot 'atualizar-sc-totvs.log')"
