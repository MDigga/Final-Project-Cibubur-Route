@echo off
echo Menjalankan server lokal RuteKita 3D di http://localhost:8080 ...
start "" "http://localhost:8080"
powershell -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 8080
