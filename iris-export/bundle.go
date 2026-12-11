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
	"net"
	"net/http"
	"os"
	"runtime"
	"strings"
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

type EgressData struct {
	ObservedPublicIp string `json:"observedPublicIp"`
	Country          string `json:"country"`
	Region           string `json:"region"`
	City             string `json:"city"`
	ASN              string `json:"asn"`
	IPType           string `json:"ipType"` // residential | isp | datacenter | vpn
	Timezone         string `json:"timezone"`
	SourceVpnDetected bool   `json:"sourceVpnDetected"`
}

type Bundle struct {
	Manifest    BundleManifest
	Cookies     []ExportedCookie
	LocalStorage []ExportedLocalStorage
	Fingerprint ExportedFingerprint
	Egress      EgressData
}

const CurrentFormatVersion = "1.0"

func CreateBundle(cookies []ExportedCookie, localStorage []ExportedLocalStorage, fingerprint ExportedFingerprint, sourceBrowser, sourceProfile, hostname string, passphrase string) ([]byte, error) {
	// Query egress data
	egress, err := queryEgressData()
	if err != nil {
		return nil, fmt.Errorf("failed to query egress data: %w", err)
	}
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
		Egress:      egress,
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

	// Write egress
	egressData, err := json.MarshalIndent(egress, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("failed to marshal egress: %w", err)
	}
	if err := writeZipEntry(zipWriter, "egress.json", egressData); err != nil {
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

func queryEgressData() (EgressData, error) {
	// Query public IP
	ip, err := getPublicIP()
	if err != nil {
		return EgressData{}, fmt.Errorf("failed to get public IP: %w", err)
	}

	// Geolocate IP
	geo, err := geolocateIP(ip)
	if err != nil {
		return EgressData{}, fmt.Errorf("failed to geolocate IP: %w", err)
	}

	// Detect VPN
	vpnDetected := detectVPN()

	// Infer IP type from ASN
	ipType := inferIPType(geo.ASN)

	// Get system timezone
	tz := getSystemTimezone()

	return EgressData{
		ObservedPublicIp: ip,
		Country:          geo.Country,
		Region:           geo.Region,
		City:             geo.City,
		ASN:              geo.ASN,
		IPType:           ipType,
		Timezone:         tz,
		SourceVpnDetected: vpnDetected,
	}, nil
}

func getPublicIP() (string, error) {
	// Query multiple public IP echo endpoints for reliability
	endpoints := []string{
		"https://api.ipify.org",
		"https://api64.ipify.org",
		"https://ifconfig.me/ip",
	}

	for _, endpoint := range endpoints {
		resp, err := http.Get(endpoint)
		if err != nil {
			continue
		}
		defer resp.Body.Close()

		if resp.StatusCode == 200 {
			data, err := io.ReadAll(resp.Body)
			if err != nil {
				continue
			}
			return strings.TrimSpace(string(data)), nil
		}
	}

	return "", fmt.Errorf("all IP endpoints failed")
}

type GeoData struct {
	Country string
	Region  string
	City    string
	ASN     string
}

func geolocateIP(ip string) (GeoData, error) {
	// Use ip-api.com for geolocation (free tier, no API key needed)
	resp, err := http.Get(fmt.Sprintf("http://ip-api.com/json/%s", ip))
	if err != nil {
		return GeoData{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		return GeoData{}, fmt.Errorf("geolocation API returned status %d", resp.StatusCode)
	}

	var result struct {
		Country string `json:"country"`
		Region  string `json:"regionName"`
		City    string `json:"city"`
		As      string `json:"as"`
		ISP     string `json:"isp"`
		Status  string `json:"status"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return GeoData{}, err
	}

	if result.Status != "success" {
		return GeoData{}, fmt.Errorf("geolocation failed: %s", result.Status)
	}

	// Extract ASN from AS string (e.g., "AS5384 Emirates Telecommunications Group")
	asn := result.As
	if space := strings.Index(result.As, " "); space > 0 {
		asn = result.As[:space]
	}

	return GeoData{
		Country: result.Country,
		Region:  result.Region,
		City:    result.City,
		ASN:     asn,
	}, nil
}

func detectVPN() bool {
	// Detect if VPN is active by checking for common VPN interface names
	// This is a simplified detection - a full implementation would check more indicators
	switch runtime.GOOS {
	case "windows":
		// Check for common VPN adapter names via Windows API
		// For now, return false - would need CGO for Windows API
		return false
	case "darwin":
		// Check for utun* interfaces (common VPN on macOS)
		interfaces, err := net.Interfaces()
		if err != nil {
			return false
		}
		for _, iface := range interfaces {
			if strings.HasPrefix(iface.Name, "utun") || strings.HasPrefix(iface.Name, "tun") {
				return true
			}
		}
	case "linux":
		// Check for tun* or tap* interfaces
		interfaces, err := net.Interfaces()
		if err != nil {
			return false
		}
		for _, iface := range interfaces {
			if strings.HasPrefix(iface.Name, "tun") || strings.HasPrefix(iface.Name, "tap") {
				return true
			}
		}
	}
	return false
}

func inferIPType(asn string) string {
	// Commercial VPN ASNs (simplified list)
	vpnASNs := map[string]bool{
		"AS13335": true, // Cloudflare
		"AS16509": true, // Amazon
		"AS15169": true, // Google
		"AS14061": true, // DigitalOcean
		"AS20473": true, // Choopa
		"AS16276": true, // OVH
		"AS32475": true, // SingleHop
		"AS50300": true, // A2 Hosting
		"AS9009":  true, // M247
		"AS39869": true, // Heficed
		"AS204467": true, // VPS Dime
		"AS1299":  true, // Telia
		"AS174":   true, // Cogent
	}

	if vpnASNs[asn] {
		return "vpn"
	}

	// Datacenter ASNs (simplified list)
	datacenterASNs := map[string]bool{
		"AS32475": true, // SingleHop
		"AS41564": true, // PhoenixNAP
		"AS53667": true, // FranTech Solutions
		"AS51167": true, // Contabo
		"AS24940": true, // Hetzner
		"AS31019": true, // MeanX
		"AS16276": true, // OVH
		"AS209940": true, // WSS
	}

	if datacenterASNs[asn] {
		return "datacenter"
	}

	// Default to residential/isp
	return "residential"
}

func getSystemTimezone() string {
	// Get system timezone
	tz, _ := time.Now().Zone()
	if tz == "" {
		// Fallback to UTC
		return "UTC"
	}
	return tz
}
