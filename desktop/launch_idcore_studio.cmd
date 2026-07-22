@echo off
set ROOT=%~dp0..
pushd "%ROOT%"
".venv\Scripts\python.exe" "desktop\launcher.py"
popd
