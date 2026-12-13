@echo off
setlocal
cd /d "%~dp0"
set "PORT=3001"

where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js is required.
  goto failed
)

node -e "fetch('http://127.0.0.1:3001/admin/',{signal:AbortSignal.timeout(2000)}).then(async r=>{if(r.status!==401||!(r.headers.get('www-authenticate')||'').includes('Postersaz'))process.exitCode=1}).catch(()=>process.exitCode=1)"
if not errorlevel 1 (
  echo Postersaz is already running at http://127.0.0.1:3001/admin/
  pause
  exit /b 0
)

node -e "const socket=require('node:net').connect(55432,'127.0.0.1');socket.on('connect',()=>socket.end());socket.on('error',()=>process.exitCode=1);socket.setTimeout(3000,()=>{process.exitCode=1;socket.destroy()})"
if not errorlevel 1 goto start

where docker.exe >nul 2>&1
if errorlevel 1 (
  echo Docker Desktop is required when the database is stopped.
  goto failed
)
docker info >nul 2>&1
if errorlevel 1 (
  docker desktop start --timeout 60
  if errorlevel 1 goto failed
)
docker compose up -d --wait db
if errorlevel 1 goto failed

:start
call npm.cmd run build
if errorlevel 1 goto failed
node -e "const fs=require('node:fs');if(!fs.existsSync('.env'))fs.writeFileSync('.env','POSTERSAZ_ADMIN_TOKEN='+require('node:crypto').randomUUID()+'\n',{flag:'wx'})"
if errorlevel 1 goto failed
echo Local admin username: admin
echo Read the local admin password from backend/.env.
echo Keep this window open while using Postersaz.
node dist\main.js
if errorlevel 1 goto failed
exit /b 0

:failed
echo Postersaz did not start. See the error above.
pause
exit /b 1
