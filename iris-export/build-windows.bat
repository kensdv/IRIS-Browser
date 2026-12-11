@echo off
echo Building IRIS Export Agent for Windows x64...

set GOOS=windows
set GOARCH=amd64
set CGO_ENABLED=1

go build -o iris-export.exe .

if %ERRORLEVEL% EQU 0 (
    echo Build successful: iris-export.exe
) else (
    echo Build failed
    exit /b 1
)
