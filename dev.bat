@echo off
call npm run build:renderer
call npm run build:main
call npm run build:preload
set NODE_ENV=development
node_modules\electron\dist\electron.exe .
