@echo off
REM VerifAI Security Operations Center - Windows installer (double-click to run)
title VerifAI Security Operations Center Installer
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1"
pause
