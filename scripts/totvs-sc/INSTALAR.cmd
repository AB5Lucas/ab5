@echo off
rem Instala a tarefa que atualiza a planilha SC TOTVS para o AB5 Hub (rode uma vez, no PC com o TOTVS).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Atualizar-SC-TOTVS.ps1" -Once
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Instalar-Tarefa.ps1"
pause
