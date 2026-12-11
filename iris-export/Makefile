.PHONY: all windows macos linux clean deps

all: windows macos linux

deps:
	go mod download
	go mod tidy

windows:
	./build-windows.bat

macos:
	chmod +x build-macos.sh
	./build-macos.sh

linux:
	chmod +x build-linux.sh
	./build-linux.sh

clean:
	rm -f iris-export iris-export.exe iris-export-amd64 iris-export-arm64

run:
	go run .
