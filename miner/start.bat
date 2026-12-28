@echo off
chcp 65001 >nul
title ISKBets Coin
cd /d "%~dp0"
if not exist iskb.mjs goto zip
if exist node.exe goto lokal
node -e "process.exit(+process.versions.node.split('.')[0]>=20?0:1)" >nul 2>nul
if not errorlevel 1 goto finns

echo Downloading Node.js (36 MB), this is only done once...
"%SystemRoot%\System32\curl.exe" -fL --retry 2 -o node.tgz https://registry.npmjs.org/node-win-x64/-/node-win-x64-22.24.0.tgz
if errorlevel 1 goto fel
"%SystemRoot%\System32\certutil.exe" -hashfile node.tgz SHA256 | "%SystemRoot%\System32\findstr.exe" /i 1483f591dd42567c6ff6a322a648345467b276e9f4bdd3756f3f8ca9ce93aa8e >nul
if errorlevel 1 goto fel
"%SystemRoot%\System32\tar.exe" -xzf node.tgz package/bin/node.exe
if errorlevel 1 goto fel
move /y package\bin\node.exe node.exe >nul
rmdir /s /q package
del node.tgz
if not exist node.exe goto fel

:lokal
node.exe iskb.mjs
goto slut

:finns
node iskb.mjs
goto slut

:zip
echo Extract the zip file first: right-click it and choose "Extract All".
goto slut

:fel
if exist node.tgz del node.tgz
echo.
echo Node.js could not be downloaded. Install it from https://nodejs.org and start this file again.

:slut
echo.
pause
