package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"os/user"
	"path/filepath"
	"runtime"
	"strings"
	"time"
	_ "github.com/mattn/go-sqlite3"
)

type Extractor interface {
	Extract() (*Bundle, error)
	GetSourceBrowser() string
	GetSourceProfile() string
}

type ChromiumExtractor struct {
	ProfilePath string
}

type FirefoxExtractor struct {
	ProfilePath string
}

func NewChromiumExtractor(browser string) (*ChromiumExtractor, error) {
	profilePath, err := findChromiumProfile(browser)
	if err != nil {
		return nil, err
	}
	return &ChromiumExtractor{ProfilePath: profilePath}, nil
}

func NewFirefoxExtractor() (*FirefoxExtractor, error) {
	profilePath, err := findFirefoxProfile()
	if err != nil {
		return nil, err
	}
	return &FirefoxExtractor{ProfilePath: profilePath}, nil
}

func findChromiumProfile(browser string) (string, error) {
	usr, err := user.Current()
	if err != nil {
		return "", err
	}

	var basePath string
	var profileName string

	switch runtime.GOOS {
	case "windows":
		basePath = filepath.Join(usr.HomeDir, "AppData", "Local", browser)
		profileName = "User Data"
	case "darwin":
		basePath = filepath.Join(usr.HomeDir, "Library", "Application Support", browser)
		profileName = "Default"
	case "linux":
		basePath = filepath.Join(usr.HomeDir, ".config", browser)
		profileName = "Default"
	default:
		return "", fmt.Errorf("unsupported OS: %s", runtime.GOOS)
	}

	if browser == "Opera" {
		basePath = filepath.Join(usr.HomeDir, "AppData", "Roaming", "Opera Software", "Opera Stable")
	}

	userDataPath := filepath.Join(basePath, profileName)
	if _, err := os.Stat(userDataPath); os.IsNotExist(err) {
		// Try finding the last used profile from Local State
		localStatePath := filepath.Join(basePath, "Local State")
		if data, err := os.ReadFile(localStatePath); err == nil {
			var localState map[string]interface{}
			if err := json.Unmarshal(data, &localState); err == nil {
				if profile, ok := localState["profile"].(map[string]interface{}); ok {
					if lastUsed, ok := profile["last_used"].(string); ok {
						userDataPath = filepath.Join(basePath, lastUsed)
					}
				}
			}
		}
	}

	return userDataPath, nil
}

func findFirefoxProfile() (string, error) {
	usr, err := user.Current()
	if err != nil {
		return "", err
	}

	var basePath string
	switch runtime.GOOS {
	case "windows":
		basePath = filepath.Join(usr.HomeDir, "AppData", "Roaming", "Mozilla", "Firefox", "Profiles")
	case "darwin":
		basePath = filepath.Join(usr.HomeDir, "Library", "Application Support", "Firefox", "Profiles")
	case "linux":
		basePath = filepath.Join(usr.HomeDir, ".mozilla", "firefox")
	default:
		return "", fmt.Errorf("unsupported OS: %s", runtime.GOOS)
	}

	entries, err := os.ReadDir(basePath)
	if err != nil {
		return "", err
	}

	// Find the default profile (usually default-release or similar)
	for _, entry := range entries {
		if entry.IsDir() && strings.Contains(entry.Name(), "default") {
			return filepath.Join(basePath, entry.Name()), nil
		}
	}

	// Fallback to first directory
	for _, entry := range entries {
		if entry.IsDir() {
			return filepath.Join(basePath, entry.Name()), nil
		}
	}

	return "", fmt.Errorf("no Firefox profile found")
}

func (e *ChromiumExtractor) Extract() (*Bundle, error) {
	cookies, err := e.extractCookies()
	if err != nil {
		return nil, fmt.Errorf("failed to extract cookies: %w", err)
	}

	localStorage, err := e.extractLocalStorage()
	if err != nil {
		// LocalStorage is optional, log but don't fail
		fmt.Printf("Warning: failed to extract localStorage: %v\n", err)
	}

	fingerprint, err := e.extractFingerprint()
	if err != nil {
		// Fingerprint is optional
		fmt.Printf("Warning: failed to extract fingerprint: %v\n", err)
	}

	hostname, _ := os.Hostname()

	return &Bundle{
		Cookies:     cookies,
		LocalStorage: localStorage,
		Fingerprint: fingerprint,
	}, nil
}

func (e *ChromiumExtractor) GetSourceBrowser() string {
	return "Chromium"
}

func (e *ChromiumExtractor) GetSourceProfile() string {
	return filepath.Base(e.ProfilePath)
}

func (e *ChromiumExtractor) extractCookies() ([]ExportedCookie, error) {
	cookiesPath := filepath.Join(e.ProfilePath, "Network", "Cookies")
	
	// Fall back to old location
	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		cookiesPath = filepath.Join(e.ProfilePath, "Cookies")
	}

	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		return []ExportedCookie{}, nil // No cookies file
	}

	// Get encryption key
	masterKey, err := e.getMasterKey()
	if err != nil {
		// Try without decryption (some cookies might be unencrypted)
		fmt.Printf("Warning: failed to get master key, attempting unencrypted extraction: %v\n", err)
		return e.extractCookiesNoDecryption(cookiesPath)
	}

	return e.extractCookiesDecrypted(cookiesPath, masterKey)
}

func (e *ChromiumExtractor) getMasterKey() ([]byte, error) {
	localStatePath := filepath.Join(filepath.Dir(e.ProfilePath), "Local State")
	data, err := os.ReadFile(localStatePath)
	if err != nil {
		return nil, err
	}

	var localState map[string]interface{}
	if err := json.Unmarshal(data, &localState); err != nil {
		return nil, err
	}

	osCrypt, ok := localState["os_crypt"].(map[string]interface{})
	if !ok {
		return nil, fmt.Errorf("os_crypt not found in Local State")
	}

	encryptedKey, ok := osCrypt["encrypted_key"].(string)
	if !ok {
		return nil, fmt.Errorf("encrypted_key not found")
	}

	// Decrypt based on OS
	switch runtime.GOOS {
	case "windows":
		return decryptDPAPI(encryptedKey)
	case "darwin":
		return decryptKeychain(encryptedKey)
	case "linux":
		return decryptLinux(encryptedKey)
	default:
		return nil, fmt.Errorf("unsupported OS for decryption")
	}
}

func (e *ChromiumExtractor) extractCookiesDecrypted(cookiesPath string, masterKey []byte) ([]ExportedCookie, error) {
	db, err := sql.Open("sqlite3", cookiesPath)
	if err != nil {
		return nil, err
	}
	defer db.Close()

	rows, err := db.Query("SELECT host_key, name, value, path, expires_utc, is_secure, is_httponly, samesite FROM cookies")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var cookies []ExportedCookie
	for rows.Next() {
		var hostKey, name, value, path string
		var expiresUtc int64
		var isSecure, isHttpOnly int
		var sameSite sql.NullString

		if err := rows.Scan(&hostKey, &name, &value, &path, &expiresUtc, &isSecure, &isHttpOnly, &sameSite); err != nil {
			continue
		}

		// Decrypt value
		decryptedValue, err := decryptCookieValue(value, masterKey)
		if err != nil {
			fmt.Printf("Warning: failed to decrypt cookie %s: %v\n", name, err)
			continue
		}

		expires := int64(0)
		if expiresUtc > 0 {
			// Chromium uses 1601 epoch
			expires = expiresUtc/1000000 - 11644473600
		}

		sameSiteVal := ""
		if sameSite.Valid {
			sameSiteVal = sameSite.String
		}

		cookies = append(cookies, ExportedCookie{
			Domain:   hostKey,
			Name:     name,
			Value:    decryptedValue,
			Path:     path,
			Expires:  expires,
			HttpOnly: isHttpOnly == 1,
			Secure:   isSecure == 1,
			SameSite: sameSiteVal,
		})
	}

	return cookies, nil
}

func (e *ChromiumExtractor) extractCookiesNoDecryption(cookiesPath string) ([]ExportedCookie, error) {
	db, err := sql.Open("sqlite3", cookiesPath)
	if err != nil {
		return nil, err
	}
	defer db.Close()

	rows, err := db.Query("SELECT host_key, name, value, path, expires_utc, is_secure, is_httponly, samesite FROM cookies")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var cookies []ExportedCookie
	for rows.Next() {
		var hostKey, name, value, path string
		var expiresUtc int64
		var isSecure, isHttpOnly int
		var sameSite sql.NullString

		if err := rows.Scan(&hostKey, &name, &value, &path, &expiresUtc, &isSecure, &isHttpOnly, &sameSite); err != nil {
			continue
		}

		expires := int64(0)
		if expiresUtc > 0 {
			expires = expiresUtc/1000000 - 11644473600
		}

		sameSiteVal := ""
		if sameSite.Valid {
			sameSiteVal = sameSite.String
		}

		cookies = append(cookies, ExportedCookie{
			Domain:   hostKey,
			Name:     name,
			Value:    value,
			Path:     path,
			Expires:  expires,
			HttpOnly: isHttpOnly == 1,
			Secure:   isSecure == 1,
			SameSite: sameSiteVal,
		})
	}

	return cookies, nil
}

func (e *ChromiumExtractor) extractLocalStorage() ([]ExportedLocalStorage, error) {
	// LocalStorage is stored in LevelDB files
	// For simplicity, we'll skip LevelDB parsing and return empty
	// A full implementation would use a LevelDB reader library
	return []ExportedLocalStorage{}, nil
}

func (e *ChromiumExtractor) extractFingerprint() (ExportedFingerprint, error) {
	preferencesPath := filepath.Join(e.ProfilePath, "Preferences")
	data, err := os.ReadFile(preferencesPath)
	if err != nil {
		return ExportedFingerprint{}, err
	}

	var prefs map[string]interface{}
	if err := json.Unmarshal(data, &prefs); err != nil {
		return ExportedFingerprint{}, err
	}

	// Extract fingerprint-relevant settings
	fingerprint := ExportedFingerprint{
		Platform: runtime.GOOS,
	}

	if ua, ok := prefs["user_agent"].(string); ok {
		fingerprint.UserAgent = ua
	}

	// Get screen resolution from monitor settings (simplified)
	fingerprint.ScreenWidth = 1920
	fingerprint.ScreenHeight = 1080

	// Get timezone from system
	_, offset := time.Now().Zone()
	fingerprint.Timezone = fmt.Sprintf("UTC%d", offset/3600)

	// Get language
	if lang, ok := prefs["intl"].(map[string]interface{}); ok {
		if acceptLang, ok := lang["accept_languages"].(string); ok {
			fingerprint.Language = acceptLang
		}
	}

	return fingerprint, nil
}

func (e *FirefoxExtractor) Extract() (*Bundle, error) {
	cookies, err := e.extractCookies()
	if err != nil {
		return nil, fmt.Errorf("failed to extract cookies: %w", err)
	}

	localStorage, err := e.extractLocalStorage()
	if err != nil {
		fmt.Printf("Warning: failed to extract localStorage: %v\n", err)
	}

	fingerprint, err := e.extractFingerprint()
	if err != nil {
		fmt.Printf("Warning: failed to extract fingerprint: %v\n", err)
	}

	hostname, _ := os.Hostname()

	return &Bundle{
		Cookies:     cookies,
		LocalStorage: localStorage,
		Fingerprint: fingerprint,
	}, nil
}

func (e *FirefoxExtractor) GetSourceBrowser() string {
	return "Firefox"
}

func (e *FirefoxExtractor) GetSourceProfile() string {
	return filepath.Base(e.ProfilePath)
}

func (e *FirefoxExtractor) extractCookies() ([]ExportedCookie, error) {
	cookiesPath := filepath.Join(e.ProfilePath, "cookies.sqlite")
	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		return []ExportedCookie{}, nil
	}

	db, err := sql.Open("sqlite3", cookiesPath)
	if err != nil {
		return nil, err
	}
	defer db.Close()

	rows, err := db.Query("SELECT host, name, value, path, expiry, isSecure, isHttpOnly, sameSite FROM moz_cookies")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var cookies []ExportedCookie
	for rows.Next() {
		var host, name, value, path string
		var expiry int64
		var isSecure, isHttpOnly int
		var sameSite sql.NullInt

		if err := rows.Scan(&host, &name, &value, &path, &expiry, &isSecure, &isHttpOnly, &sameSite); err != nil {
			continue
		}

		// Firefox uses microseconds since epoch (not 1601)
		expires := expiry / 1000000

		sameSiteVal := ""
		if sameSite.Valid {
			switch sameSite.Int {
			case 0:
				sameSiteVal = "no_restriction"
			case 1:
				sameSiteVal = "lax"
			case 2:
				sameSiteVal = "strict"
			}
		}

		cookies = append(cookies, ExportedCookie{
			Domain:   host,
			Name:     name,
			Value:    value,
			Path:     path,
			Expires:  expires,
			HttpOnly: isHttpOnly == 1,
			Secure:   isSecure == 1,
			SameSite: sameSiteVal,
		})
	}

	return cookies, nil
}

func (e *FirefoxExtractor) extractLocalStorage() ([]ExportedLocalStorage, error) {
	// Firefox LocalStorage is in webappsstore.sqlite
	// For simplicity, we'll skip parsing
	return []ExportedLocalStorage{}, nil
}

func (e *FirefoxExtractor) extractFingerprint() (ExportedFingerprint, error) {
	prefsPath := filepath.Join(e.ProfilePath, "prefs.js")
	data, err := os.ReadFile(prefsPath)
	if err != nil {
		return ExportedFingerprint{}, err
	}

	// prefs.js is in a custom format, simplified parsing
	lines := strings.Split(string(data), "\n")
	fingerprint := ExportedFingerprint{
		Platform: runtime.GOOS,
	}

	for _, line := range lines {
		if strings.Contains(line, "general.useragent.locale") {
			parts := strings.Split(line, ",")
			if len(parts) > 2 {
				fingerprint.Language = strings.Trim(strings.Trim(parts[2], "\""), "\"")
			}
		}
	}

	return fingerprint, nil
}

// Decryption functions - simplified versions
// Full implementation would use platform-specific APIs

func decryptDPAPI(encryptedKey string) ([]byte, error) {
	// Windows DPAPI decryption requires Windows API calls
	// For Go, we'd need CGO or a library like github.com/tadvi/systray
	// For now, return error - will need Windows-specific implementation
	return nil, fmt.Errorf("DPAPI decryption not implemented - requires Windows API")
}

func decryptKeychain(encryptedKey string) ([]byte, error) {
	// macOS Keychain decryption requires security framework
	// For Go, we'd need CGO or a library
	return nil, fmt.Errorf("Keychain decryption not implemented - requires macOS Security framework")
}

func decryptLinux(encryptedKey string) ([]byte, error) {
	// Linux uses libsecret or gnome-keyring
	// For Go, we'd need CGO or DBus bindings
	return nil, fmt.Errorf("Linux keyring decryption not implemented - requires libsecret")
}

func decryptCookieValue(encryptedValue string, masterKey []byte) (string, error) {
	// Chromium cookie decryption uses AES-GCM
	// This is a simplified version - full implementation would handle v10/v11 prefixes
	if strings.HasPrefix(encryptedValue, "v10") || strings.HasPrefix(encryptedValue, "v11") {
		// Strip prefix and decrypt
		return encryptedValue, nil // Simplified - would need full crypto implementation
	}
	return encryptedValue, nil
}
