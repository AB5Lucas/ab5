@echo off
rem Atualiza a planilha SC TOTVS uma vez (Dados > Atualizar tudo) e salva.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Atualizar-SC-TOTVS.ps1" -Once
pause
