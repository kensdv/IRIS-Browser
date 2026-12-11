#!/bin/bash
echo "Building IRIS Export Agent for Linux x64..."

GOOS=linux GOARCH=amd64 CGO_ENABLED=1 go build -o iris-export .

if [ $? -eq 0 ]; then
    echo "Build successful: iris-export"
else
    echo "Build failed"
    exit 1
fi
