package main

import (
	"archive/zip"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"runtime"
	"time"
)

type BundleManifest struct {
	FormatVersion   string    `json:"formatVersion"`
	ExportedAt      int64     `json:"exportedAt"`
	SourceBrowser   string    `json:"sourceBrowser"`
	SourceOS        string    `json:"sourceOS"`
	SourceProfile   string    `json:"sourceProfile"`
	MachineHostname  string    `json:"machineHostname"`
	CookieCount     int       `json:"cookieCount"`
	IsEncrypted     bool      `json:"isEncrypted"`
}

type BundleMeta struct {
	CookiesChecksum     string `json:"cookies_checksum"`
	LocalStorageChecksum string `json:"localstorage_checksum"`
	FingerprintChecksum string `json:"fingerprint_checksum"`
}

type ExportedCookie struct {
	Domain   string `json:"domain"`
	Name     string `json:"name"`
	Value    string `json:"value"`
	Path     string `json:"path"`
	Expires  int64  `json:"expires"` // Unix timestamp
	HttpOnly bool   `json:"httpOnly"`
	Secure   bool   `json:"secure"`
	SameSite string `json:"sameSite"`
}

type ExportedLocalStorage struct {
	Origin string                 `json:"origin"`
	Data   map[string]interface{} `json:"data"`
}

type ExportedFingerprint struct {
	Platform     string   `json:"platform"`
	UserAgent    string   `json:"userAgent"`
	ScreenWidth  int      `json:"screenWidth"`
	ScreenHeight int      `json:"screenHeight"`
	Timezone     string   `json:"timezone"`
	Language     string   `json:"language"`
	WebGLVendor  string   `json:"webglVendor"`
	WebGLRenderer string  `json:"webglRenderer"`
	Fonts        []string `json:"fonts"`
}

type Bundle struct {
	Manifest    BundleManifest
	Cookies     []ExportedCookie
	LocalStorage []ExportedLocalStorage
	Fingerprint ExportedFingerprint
}

const CurrentFormatVersion = "1.0"

func CreateBundle(cookies []ExportedCookie, localStorage []ExportedLocalStorage, fingerprint ExportedFingerprint, sourceBrowser, sourceProfile, hostname string, passphrase string) ([]byte, error) {
	manifest := BundleManifest{
		FormatVersion:  CurrentFormatVersion,
		ExportedAt:     time.Now().Unix(),
		SourceBrowser:  sourceBrowser,
		SourceOS:       getOS(),
		SourceProfile:  sourceProfile,
		MachineHostname: hostname,
		CookieCount:    len(cookies),
		IsEncrypted:    passphrase != "",
	}

	bundle := Bundle{
		Manifest:    manifest,
		Cookies:     cookies,
		LocalStorage: localStorage,
		Fingerprint: fingerprint,
	}

	// Create temp file for ZIP
	tmpFile, err := os.CreateTemp("", "iris-export-*.zip")
	if err != nil {
		return nil, fmt.Errorf("failed to create temp file: %w", err)
	}
	defer os.Remove(tmpFile.Name())
	tmpFile.Close()

	zipWriter := zip.NewWriter(nil)
	defer zipWriter.Close()

	// Write manifest
	manifestData, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("failed to marshal manifest: %w", err)
	}
	if err := writeZipEntry(zipWriter, "manifest.json", manifestData); err != nil {
		return nil, err
	}

	// Write cookies (optionally encrypted)
	cookiesData, err := json.MarshalIndent(cookies, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("failed to marshal cookies: %w", err)
	}
	if passphrase != "" {
		cookiesData, err = encryptAES256GCM(cookiesData, passphrase)
		if err != nil {
			return nil, fmt.Errorf("failed to encrypt cookies: %w", err)
		}
	}
	if err := writeZipEntry(zipWriter, "cookies.json", cookiesData); err != nil {
		return nil, err
	}

	// Write localStorage
	localStorageData, err := json.MarshalIndent(localStorage, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("failed to marshal localStorage: %w", err)
	}
	if err := writeZipEntry(zipWriter, "localstorage.json", localStorageData); err != nil {
		return nil, err
	}

	// Write fingerprint
	fingerprintData, err := json.MarshalIndent(fingerprint, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("failed to marshal fingerprint: %w", err)
	}
	if err := writeZipEntry(zipWriter, "fingerprint.json", fingerprintData); err != nil {
		return nil, err
	}

	// Write meta with checksums
	meta := BundleMeta{
		CookiesChecksum:     sha256Sum(cookiesData),
		LocalStorageChecksum: sha256Sum(localStorageData),
		FingerprintChecksum: sha256Sum(fingerprintData),
	}
	metaData, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("failed to marshal meta: %w", err)
	}
	if err := writeZipEntry(zipWriter, "meta.json", metaData); err != nil {
		return nil, err
	}

	// Write README
	readme := `IRIS Browser Export Bundle

This file contains your active browser session data including:
- Cookies (login sessions)
- LocalStorage
- Fingerprint signals

IMPORTANT: Send this file only to your trusted operator via a secure channel.
Your operator will import this into IRIS Browser to restore your session.

Format Version: ` + CurrentFormatVersion + `
Exported: ` + time.Unix(manifest.ExportedAt, 0).Format(time.RFC3339) + `
`
	if err := writeZipEntry(zipWriter, "README.txt", []byte(readme)); err != nil {
		return nil, err
	}

	if err := zipWriter.Close(); err != nil {
		return nil, fmt.Errorf("failed to close zip writer: %w", err)
	}

	// Read the ZIP file into memory
	data, err := os.ReadFile(tmpFile.Name())
	if err != nil {
		return nil, fmt.Errorf("failed to read zip file: %w", err)
	}

	return data, nil
}

func writeZipEntry(zipWriter *zip.Writer, name string, data []byte) error {
	writer, err := zipWriter.Create(name)
	if err != nil {
		return fmt.Errorf("failed to create zip entry %s: %w", name, err)
	}
	_, err = writer.Write(data)
	if err != nil {
		return fmt.Errorf("failed to write zip entry %s: %w", name, err)
	}
	return nil
}

func sha256Sum(data []byte) string {
	hash := sha256.Sum256(data)
	return fmt.Sprintf("%x", hash)
}

func encryptAES256GCM(plaintext []byte, passphrase string) ([]byte, error) {
	// Derive key from passphrase using SHA-256
	key := sha256.Sum256([]byte(passphrase))

	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}

	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}

	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}

	ciphertext := gcm.Seal(nonce, nonce, plaintext, nil)
	return ciphertext, nil
}

func getOS() string {
	switch os := runtime.GOOS; os {
	case "windows":
		return "Windows"
	case "darwin":
		return "macOS"
	case "linux":
		return "Linux"
	default:
		return os
	}
}
