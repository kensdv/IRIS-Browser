package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/user"
	"path/filepath"
	"runtime"
	"strings"
	"time"
	_ "github.com/mattn/go-sqlite3"
	"golang.org/x/sys/windows/registry"
)

type Extractor interface {
	Extract() (*Bundle, error)
	GetSourceBrowser() string
	GetSourceProfile() string
	GetProfilePath() string
	GetCookieCount() (int, error)
	IsLocked() bool
}

type ChromiumExtractor struct {
	ProfilePath string
	BrowserName string
	DisplayName string
}

type FirefoxExtractor struct {
	ProfilePath string
	DisplayName string
}

type DiscoveredProfile struct {
	Browser      string
	BrowserPath  string
	ProfilePath  string
	DisplayName  string
	CookieCount  int
	LastModified time.Time
	IsLocked     bool
	EstimatedLogins int
}

func NewChromiumExtractor(browser, profilePath, displayName string) (*ChromiumExtractor, error) {
	return &ChromiumExtractor{
		ProfilePath: profilePath,
		BrowserName: browser,
		DisplayName: displayName,
	}, nil
}

func NewFirefoxExtractor(profilePath, displayName string) (*FirefoxExtractor, error) {
	return &FirefoxExtractor{
		ProfilePath: profilePath,
		DisplayName: displayName,
	}, nil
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
	return e.BrowserName
}

func (e *ChromiumExtractor) GetSourceProfile() string {
	return e.DisplayName
}

func (e *ChromiumExtractor) GetProfilePath() string {
	return e.ProfilePath
}

func (e *ChromiumExtractor) GetCookieCount() (int, error) {
	cookiesPath := filepath.Join(e.ProfilePath, "Network", "Cookies")
	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		cookiesPath = filepath.Join(e.ProfilePath, "Cookies")
		if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
			return 0, nil
		}
	}

	// Try opening read-only with WAL-safe URI first
	uri := fmt.Sprintf("file:%s?immutable=1&mode=ro", cookiesPath)
	db, err := sql.Open("sqlite3", uri)
	if err == nil {
		defer db.Close()
		var count int
		err = db.QueryRow("SELECT COUNT(*) FROM cookies").Scan(&count)
		if err == nil {
			return count, nil
		}
	}

	// Fallback: copy DB with WAL files to temp directory
	tempDir, err := os.MkdirTemp("", "iris-cookies-*")
	if err != nil {
		return 0, err
	}
	defer os.RemoveAll(tempDir)

	tempCookiesPath := filepath.Join(tempDir, "Cookies")
	
	// Copy main DB
	if err := copyFile(cookiesPath, tempCookiesPath); err != nil {
		return 0, err
	}

	// Copy WAL and SHM files if they exist
	walPath := cookiesPath + "-wal"
	shmPath := cookiesPath + "-shm"
	
	if _, err := os.Stat(walPath); err == nil {
		if err := copyFile(walPath, tempCookiesPath+"-wal"); err != nil {
			// Non-fatal, continue without WAL
		}
	}
	
	if _, err := os.Stat(shmPath); err == nil {
		if err := copyFile(shmPath, tempCookiesPath+"-shm"); err != nil {
			// Non-fatal, continue without SHM
		}
	}

	// Open the copy
	db, err = sql.Open("sqlite3", tempCookiesPath)
	if err != nil {
		return 0, err
	}
	defer db.Close()

	var count int
	err = db.QueryRow("SELECT COUNT(*) FROM cookies").Scan(&count)
	if err != nil {
		return 0, err
	}

	return count, nil
}

func copyFile(src, dst string) error {
	source, err := os.Open(src)
	if err != nil {
		return err
	}
	defer source.Close()

	destination, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer destination.Close()

	_, err = io.Copy(destination, source)
	return err
}

func (e *ChromiumExtractor) IsLocked() bool {
	// Check for lock file
	lockPath := filepath.Join(e.ProfilePath, "SingletonLock")
	if _, err := os.Stat(lockPath); err == nil {
		return true
	}

	// Try to open cookies DB in read-only mode - if it fails, it's locked
	cookiesPath := filepath.Join(e.ProfilePath, "Network", "Cookies")
	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		cookiesPath = filepath.Join(e.ProfilePath, "Cookies")
	}

	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		return false
	}

	uri := fmt.Sprintf("file:%s?immutable=1&mode=ro", cookiesPath)
	db, err := sql.Open("sqlite3", uri)
	if err != nil {
		return true
	}
	defer db.Close()

	// Try a simple query
	_, err = db.Query("SELECT 1 LIMIT 1")
	return err != nil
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
	return e.DisplayName
}

func (e *FirefoxExtractor) GetProfilePath() string {
	return e.ProfilePath
}

func (e *FirefoxExtractor) GetCookieCount() (int, error) {
	cookiesPath := filepath.Join(e.ProfilePath, "cookies.sqlite")
	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		return 0, nil
	}

	uri := fmt.Sprintf("file:%s?immutable=1&mode=ro", cookiesPath)
	db, err := sql.Open("sqlite3", uri)
	if err != nil {
		return 0, err
	}
	defer db.Close()

	var count int
	err = db.QueryRow("SELECT COUNT(*) FROM moz_cookies").Scan(&count)
	if err != nil {
		return 0, err
	}

	return count, nil
}

func (e *FirefoxExtractor) IsLocked() bool {
	// Firefox uses parent.lock
	lockPath := filepath.Join(e.ProfilePath, "parent.lock")
	if _, err := os.Stat(lockPath); err == nil {
		return true
	}

	// Try to open DB
	cookiesPath := filepath.Join(e.ProfilePath, "cookies.sqlite")
	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		return false
	}

	uri := fmt.Sprintf("file:%s?immutable=1&mode=ro", cookiesPath)
	db, err := sql.Open("sqlite3", uri)
	if err != nil {
		return true
	}
	defer db.Close()

	_, err = db.Query("SELECT 1 LIMIT 1")
	return err != nil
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

// Discovery methods

type BrowserInstallation struct {
	Name string
	Path string
	UserDataDir string
}

func DiscoverBrowsers() ([]BrowserInstallation, error) {
	var browsers []BrowserInstallation

	switch runtime.GOOS {
	case "windows":
		browsers = discoverBrowsersWindows()
	case "darwin":
		browsers = discoverBrowsersMacOS()
	case "linux":
		browsers = discoverBrowsersLinux()
	default:
		return nil, fmt.Errorf("unsupported OS: %s", runtime.GOOS)
	}

	return browsers, nil
}

func discoverBrowsersWindows() []BrowserInstallation {
	var browsers []BrowserInstallation
	usr, _ := user.Current()

	// Scan registry for installed browsers
	registryKeys := []struct {
		name string
		key registry.Key
		path string
	}{
		{"Chrome", registry.CURRENT_USER, `Software\Google\Chrome`},
		{"Chrome", registry.LOCAL_MACHINE, `Software\Google\Chrome`},
		{"Edge", registry.CURRENT_USER, `Software\Microsoft\Edge`},
		{"Edge", registry.LOCAL_MACHINE, `Software\Microsoft\Edge`},
		{"Brave", registry.CURRENT_USER, `Software\BraveSoftware\Brave-Browser`},
		{"Brave", registry.LOCAL_MACHINE, `Software\BraveSoftware\Brave-Browser`},
		{"Vivaldi", registry.CURRENT_USER, `Software\Vivaldi`},
		{"Vivaldi", registry.LOCAL_MACHINE, `Software\Vivaldi`},
		{"Opera", registry.CURRENT_USER, `Software\Opera Software`},
		{"Opera", registry.LOCAL_MACHINE, `Software\Opera Software`},
		{"Firefox", registry.CURRENT_USER, `Software\Mozilla\Firefox`},
		{"Firefox", registry.LOCAL_MACHINE, `Software\Mozilla\Firefox`},
	}

	for _, rk := range registryKeys {
		key, err := registry.OpenKey(rk.key, `Software\Microsoft\Windows\CurrentVersion\Uninstall`, registry.READ)
		if err != nil {
			continue
		}
		defer key.Close()

		subkeys, err := key.ReadSubKeyNames(-1)
		if err != nil {
			continue
		}

		for _, subkey := range subkeys {
			if strings.Contains(strings.ToLower(subkey), strings.ToLower(rk.name)) {
				installKey, err := registry.OpenKey(rk.key, `Software\Microsoft\Windows\CurrentVersion\Uninstall\`+subkey, registry.READ)
				if err != nil {
					continue
				}

				installPath, _, err := installKey.GetStringValue("InstallLocation")
				installKey.Close()
				if err == nil && installPath != "" {
					// Found via registry
					// Map to user data directory
					var userDataDir string
					switch rk.name {
					case "Chrome":
						userDataDir = filepath.Join(usr.HomeDir, "AppData", "Local", "Google", "Chrome", "User Data")
					case "Edge":
						userDataDir = filepath.Join(usr.HomeDir, "AppData", "Local", "Microsoft", "Edge", "User Data")
					case "Brave":
						userDataDir = filepath.Join(usr.HomeDir, "AppData", "Local", "BraveSoftware", "Brave-Browser", "User Data")
					case "Vivaldi":
						userDataDir = filepath.Join(usr.HomeDir, "AppData", "Local", "Vivaldi", "User Data")
					case "Opera":
						userDataDir = filepath.Join(usr.HomeDir, "AppData", "Roaming", "Opera Software", "Opera Stable")
					case "Firefox":
						userDataDir = filepath.Join(usr.HomeDir, "AppData", "Roaming", "Mozilla", "Firefox", "Profiles")
					}

					if _, err := os.Stat(userDataDir); err == nil {
						browsers = append(browsers, BrowserInstallation{
							Name: rk.name,
							Path: installPath,
							UserDataDir: userDataDir,
						})
					}
				}
			}
		}
	}

	// Fallback to known paths if registry scan found nothing
	if len(browsers) == 0 {
		candidates := []struct {
			name string
			appDataPath string
			programFilesPath string
			exeName string
		}{
			{"Chrome", filepath.Join(usr.HomeDir, "AppData", "Local", "Google", "Chrome", "User Data"), filepath.Join(os.Getenv("ProgramFiles"), "Google", "Chrome", "Application"), "chrome.exe"},
			{"Edge", filepath.Join(usr.HomeDir, "AppData", "Local", "Microsoft", "Edge", "User Data"), filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application"), "msedge.exe"},
			{"Brave", filepath.Join(usr.HomeDir, "AppData", "Local", "BraveSoftware", "Brave-Browser", "User Data"), filepath.Join(os.Getenv("ProgramFiles"), "BraveSoftware", "Brave-Browser", "Application"), "brave.exe"},
			{"Vivaldi", filepath.Join(usr.HomeDir, "AppData", "Local", "Vivaldi", "User Data"), filepath.Join(os.Getenv("ProgramFiles"), "Vivaldi", "Application"), "vivaldi.exe"},
			{"Opera", filepath.Join(usr.HomeDir, "AppData", "Roaming", "Opera Software", "Opera Stable"), filepath.Join(os.Getenv("ProgramFiles"), "Opera"), "opera.exe"},
			{"Firefox", filepath.Join(usr.HomeDir, "AppData", "Roaming", "Mozilla", "Firefox", "Profiles"), filepath.Join(os.Getenv("ProgramFiles"), "Mozilla Firefox"), "firefox.exe"},
		}

		for _, c := range candidates {
			if _, err := os.Stat(c.appDataPath); err == nil {
				browsers = append(browsers, BrowserInstallation{
					Name: c.name,
					Path: filepath.Join(c.programFilesPath, c.exeName),
					UserDataDir: c.appDataPath,
				})
			}
		}
	}

	return browsers
}

func discoverBrowsersMacOS() []BrowserInstallation {
	var browsers []BrowserInstallation
	usr, _ := user.Current()

	// Known browser paths
	candidates := []struct {
		name string
		appName string
		userDataDir string
	}{
		{"Chrome", "Google Chrome.app", filepath.Join(usr.HomeDir, "Library", "Application Support", "Google", "Chrome")},
		{"Edge", "Microsoft Edge.app", filepath.Join(usr.HomeDir, "Library", "Application Support", "Microsoft Edge")},
		{"Brave", "Brave Browser.app", filepath.Join(usr.HomeDir, "Library", "Application Support", "BraveSoftware", "Brave-Browser")},
		{"Vivaldi", "Vivaldi.app", filepath.Join(usr.HomeDir, "Library", "Application Support", "Vivaldi")},
		{"Opera", "Opera.app", filepath.Join(usr.HomeDir, "Library", "Application Support", "com.operasoftware.Opera")},
		{"Firefox", "Firefox.app", filepath.Join(usr.HomeDir, "Library", "Application Support", "Firefox")},
	}

	for _, c := range candidates {
		appPath := filepath.Join("/Applications", c.appName)
		if _, err := os.Stat(appPath); err == nil {
			browsers = append(browsers, BrowserInstallation{
				Name: c.name,
				Path: appPath,
				UserDataDir: c.userDataDir,
			})
		}
	}

	return browsers
}

func discoverBrowsersLinux() []BrowserInstallation {
	var browsers []BrowserInstallation
	usr, _ := user.Current()

	// Known browser paths
	candidates := []struct {
		name string
		configPath string
	}{
		{"Chrome", filepath.Join(usr.HomeDir, ".config", "google-chrome")},
		{"Chromium", filepath.Join(usr.HomeDir, ".config", "chromium")},
		{"Edge", filepath.Join(usr.HomeDir, ".config", "microsoft-edge")},
		{"Brave", filepath.Join(usr.HomeDir, ".config", "BraveSoftware", "Brave-Browser")},
		{"Vivaldi", filepath.Join(usr.HomeDir, ".config", "vivaldi")},
		{"Opera", filepath.Join(usr.HomeDir, ".config", "opera")},
		{"Firefox", filepath.Join(usr.HomeDir, ".mozilla", "firefox")},
	}

	for _, c := range candidates {
		if _, err := os.Stat(c.configPath); err == nil {
			browsers = append(browsers, BrowserInstallation{
				Name: c.name,
				Path: "", // Would need PATH check
				UserDataDir: c.configPath,
			})
		}
	}

	return browsers
}

func DiscoverProfiles() ([]DiscoveredProfile, error) {
	browsers, err := DiscoverBrowsers()
	if err != nil {
		return nil, err
	}

	var profiles []DiscoveredProfile

	for _, browser := range browsers {
		var browserProfiles []DiscoveredProfile

		switch browser.Name {
		case "Chrome", "Edge", "Brave", "Vivaldi", "Opera", "Chromium":
			browserProfiles = discoverChromiumProfiles(browser)
		case "Firefox":
			browserProfiles = discoverFirefoxProfiles(browser)
		}

		profiles = append(profiles, browserProfiles...)
	}

	return profiles, nil
}

func discoverChromiumProfiles(browser BrowserInstallation) []DiscoveredProfile {
	var profiles []DiscoveredProfile

	// Read Local State for profile info
	localStatePath := filepath.Join(browser.UserDataDir, "Local State")
	localStateData, err := os.ReadFile(localStatePath)
	var profileInfo map[string]interface{}
	if err == nil {
		json.Unmarshal(localStateData, &profileInfo)
	}

	// Enumerate profile directories
	entries, err := os.ReadDir(browser.UserDataDir)
	if err != nil {
		return profiles
	}

	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}

		profileName := entry.Name()

		// Skip system profiles
		if profileName == "System Profile" || profileName == "Guest Profile" {
			continue
		}

		profilePath := filepath.Join(browser.UserDataDir, profileName)

		// Get display name from info_cache if available
		displayName := profileName
		if infoCache, ok := profileInfo["profile"].(map[string]interface{}); ok {
			if info, ok := infoCache["info_cache"].(map[string]interface{}); ok {
				if profileInfo, ok := info[profileName].(map[string]interface{}); ok {
					if name, ok := profileInfo["name"].(string); ok {
						displayName = name
					}
				}
			}
		}

		// Count cookies
		cookieCount := 0
		extractor, _ := NewChromiumExtractor(browser.Name, profilePath, displayName)
		if extractor != nil {
			cookieCount, _ = extractor.GetCookieCount()
		}

		// Get last modified
		var lastModified time.Time
		if info, err := os.Stat(profilePath); err == nil {
			lastModified = info.ModTime()
		}

		// Check if locked
		isLocked := false
		if extractor != nil {
			isLocked = extractor.IsLocked()
		}

		// Estimate logins (count domains with non-expired cookies)
		estimatedLogins := estimateLoginsChromium(profilePath)

		profiles = append(profiles, DiscoveredProfile{
			Browser: browser.Name,
			BrowserPath: browser.Path,
			ProfilePath: profilePath,
			DisplayName: displayName,
			CookieCount: cookieCount,
			LastModified: lastModified,
			IsLocked: isLocked,
			EstimatedLogins: estimatedLogins,
		})
	}

	return profiles
}

func discoverFirefoxProfiles(browser BrowserInstallation) []DiscoveredProfile {
	var profiles []DiscoveredProfile

	// Parse profiles.ini
	profilesIniPath := filepath.Join(browser.UserDataDir, "profiles.ini")
	profilesIniData, err := os.ReadFile(profilesIniPath)
	if err != nil {
		return profiles
	}

	// Simple INI parsing
	lines := strings.Split(string(profilesIniData), "\n")
	var currentProfile *struct {
		path string
		name string
		isRelative bool
	}

	for _, line := range lines {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "[Profile") {
			if currentProfile != nil {
				profilePath := currentProfile.path
				if currentProfile.isRelative {
					profilePath = filepath.Join(browser.UserDataDir, currentProfile.path)
				}

				cookieCount := 0
				extractor, _ := NewFirefoxExtractor(profilePath, currentProfile.name)
				if extractor != nil {
					cookieCount, _ = extractor.GetCookieCount()
				}

				var lastModified time.Time
				if info, err := os.Stat(profilePath); err == nil {
					lastModified = info.ModTime()
				}

				isLocked := false
				if extractor != nil {
					isLocked = extractor.IsLocked()
				}

				estimatedLogins := estimateLoginsFirefox(profilePath)

				profiles = append(profiles, DiscoveredProfile{
					Browser: browser.Name,
					BrowserPath: browser.Path,
					ProfilePath: profilePath,
					DisplayName: currentProfile.name,
					CookieCount: cookieCount,
					LastModified: lastModified,
					IsLocked: isLocked,
					EstimatedLogins: estimatedLogins,
				})
			}
			currentProfile = &struct {
				path string
				name string
				isRelative bool
			}{}
		} else if strings.HasPrefix(line, "Path=") {
			if currentProfile != nil {
				currentProfile.path = strings.TrimPrefix(line, "Path=")
			}
		} else if strings.HasPrefix(line, "Name=") {
			if currentProfile != nil {
				currentProfile.name = strings.TrimPrefix(line, "Name=")
			}
		} else if strings.HasPrefix(line, "IsRelative=") {
			if currentProfile != nil {
				currentProfile.isRelative = strings.TrimPrefix(line, "IsRelative=") == "1"
			}
		}
	}

	return profiles
}

func estimateLoginsChromium(profilePath string) int {
	// Simplified: count distinct domains with cookies
	cookiesPath := filepath.Join(profilePath, "Network", "Cookies")
	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		cookiesPath = filepath.Join(profilePath, "Cookies")
	}

	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		return 0
	}

	uri := fmt.Sprintf("file:%s?immutable=1&mode=ro", cookiesPath)
	db, err := sql.Open("sqlite3", uri)
	if err != nil {
		return 0
	}
	defer db.Close()

	rows, err := db.Query("SELECT DISTINCT host_key FROM cookies WHERE expires_utc > strftime('%s', 'now')")
	if err != nil {
		return 0
	}
	defer rows.Close()

	count := 0
	for rows.Next() {
		count++
	}

	return count
}

func estimateLoginsFirefox(profilePath string) int {
	cookiesPath := filepath.Join(profilePath, "cookies.sqlite")
	if _, err := os.Stat(cookiesPath); os.IsNotExist(err) {
		return 0
	}

	uri := fmt.Sprintf("file:%s?immutable=1&mode=ro", cookiesPath)
	db, err := sql.Open("sqlite3", uri)
	if err != nil {
		return 0
	}
	defer db.Close()

	rows, err := db.Query("SELECT DISTINCT host FROM moz_cookies WHERE expiry > strftime('%s', 'now')")
	if err != nil {
		return 0
	}
	defer rows.Close()

	count := 0
	for rows.Next() {
		count++
	}

	return count
}
