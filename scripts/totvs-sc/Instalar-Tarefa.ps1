# Instalar-Tarefa.ps1
# Cria a tarefa agendada que deixa o Atualizar-SC-TOTVS.ps1 rodando sempre que este usuario entra no Windows
# (o Excel precisa de uma sessao aberta para atualizar a consulta). Rode uma vez, no PowerShell deste usuario.
$script = Join-Path $PSScriptRoot "Atualizar-SC-TOTVS.ps1"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName "AB5 Hub - Atualizar SC TOTVS" -Action $action -Trigger $trigger -Settings $settings -Description "Atualiza a planilha SC TOTVS para o AB5 Hub" -Force | Out-Null
Start-ScheduledTask -TaskName "AB5 Hub - Atualizar SC TOTVS"
Write-Host "Tarefa criada e iniciada. Log: $(Join-Path $PSScriptRoot 'atualizar-sc-totvs.log')"
