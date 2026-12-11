#!/bin/bash
echo "Building IRIS Export Agent for macOS Universal..."

# Build Intel
echo "Building for Intel (amd64)..."
GOOS=darwin GOARCH=amd64 CGO_ENABLED=1 go build -o iris-export-amd64 .

# Build Apple Silicon
echo "Building for Apple Silicon (arm64)..."
GOOS=darwin GOARCH=arm64 CGO_ENABLED=1 go build -o iris-export-arm64 .

# Combine into universal binary
echo "Creating universal binary..."
lipo -create -output iris-export iris-export-amd64 iris-export-arm64

# Clean up
rm iris-export-amd64 iris-export-arm64

if [ $? -eq 0 ]; then
    echo "Build successful: iris-export (universal)"
else
    echo "Build failed"
    exit 1
fi
