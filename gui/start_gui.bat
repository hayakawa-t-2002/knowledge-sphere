@echo off
cd /d "%~dp0.."
start "知識世界" http://127.0.0.1:4173
py "%~dp0..\backend\server.py" --port 4173
