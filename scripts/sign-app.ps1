# Sign the IRIS app and its generated engine files so Windows Smart App
# Control / SmartScreen stops treating them as unknown binaries.
#
#   .\scripts\sign-app.ps1 -SelfSigned
#   .\scripts\sign-app.ps1 -PfxPath C:\certs\iris.pfx -PfxPassword "..."
#
# Close all IRIS browsers before signing; a locked chrome.dll cannot be signed.

param(
  [string]$AppDir = (Join-Path $env:LOCALAPPDATA "Programs\IRIS Browser"),
  [string]$EngineRoot = (Join-Path $env:APPDATA "iris-browser\engines"),
  [string]$PfxPath = "",
  [string]$PfxPassword = "",
  [switch]$SelfSigned,
  [switch]$Timestamp
)

$ErrorActionPreference = "Stop"
$cert = $null

if ($SelfSigned) {
  $subject = "CN=IRIS Browser (Local)"
  $cert = Get-ChildItem Cert:\CurrentUser\My |
    Where-Object { $_.Subject -eq $subject -and $_.HasPrivateKey } |
    Select-Object -First 1
  if (-not $cert) {
    $cert = New-SelfSignedCertificate `
      -Type CodeSigningCert `
      -Subject $subject `
      -CertStoreLocation Cert:\CurrentUser\My `
      -KeyExportPolicy Exportable `
      -NotAfter (Get-Date).AddYears(5)
  }
  # Trust the local certificate for this user so the signature is accepted.
  foreach ($store in @("Cert:\CurrentUser\TrustedPublisher", "Cert:\CurrentUser\Root")) {
    $existing = Get-ChildItem $store | Where-Object { $_.Thumbprint -eq $cert.Thumbprint }
    if (-not $existing) {
      $tmp = Join-Path $env:TEMP ("iris-cert-" + $cert.Thumbprint + ".cer")
      Export-Certificate -Cert $cert -FilePath $tmp | Out-Null
      Import-Certificate -FilePath $tmp -CertStoreLocation $store | Out-Null
      Remove-Item $tmp -Force -ErrorAction SilentlyContinue
    }
  }
} elseif ($PfxPath) {
  $secure = ConvertTo-SecureString $PfxPassword -AsPlainText -Force
  $cert = Import-PfxCertificate -FilePath $PfxPath -CertStoreLocation Cert:\CurrentUser\My -Password $secure
} else {
  $cert = Get-ChildItem Cert:\CurrentUser\My |
    Where-Object { $_.HasPrivateKey -and $_.EnhancedKeyUsageList.ObjectId -contains "1.3.6.1.5.5.7.3.3" } |
    Select-Object -First 1
  if (-not $cert) { throw "No code-signing certificate found. Use -SelfSigned or -PfxPath." }
}

$files = New-Object System.Collections.Generic.List[System.IO.FileInfo]
if (Test-Path $AppDir) {
  Get-ChildItem $AppDir -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -eq "IRIS Browser.exe" -or $_.Extension -eq ".node" } |
    ForEach-Object { $files.Add($_) }
}
if (Test-Path $EngineRoot) {
  Get-ChildItem $EngineRoot -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object {
      $_.Name -eq "chrome.dll" -or $_.Name -eq "chrome.exe" -or
      $_.Name -eq "chrome_proxy.exe" -or $_.Name -like "iris-*.exe"
    } |
    ForEach-Object { $files.Add($_) }
}
if ($files.Count -eq 0) { throw "No files found under $AppDir or $EngineRoot." }

$ok = 0
$failed = 0
foreach ($file in $files) {
  try {
    if ($Timestamp) {
      $sig = Set-AuthenticodeSignature -LiteralPath $file.FullName -Certificate $cert `
        -TimestampServer "http://timestamp.digicert.com"
    } else {
      $sig = Set-AuthenticodeSignature -LiteralPath $file.FullName -Certificate $cert
    }
    if ($sig.Status -eq "Valid") {
      $ok++
      Write-Host ("SIGNED  " + $file.FullName)
    } else {
      $failed++
      Write-Host ("FAILED  " + $file.FullName + " -> " + $sig.Status) -ForegroundColor Yellow
    }
  } catch {
    $failed++
    Write-Host ("LOCKED  " + $file.FullName + " -> " + $_.Exception.Message) -ForegroundColor Yellow
  }
}

Write-Host ""
Write-Host ("Done: {0} signed, {1} failed. Certificate: {2} ({3})" -f $ok, $failed, $cert.Subject, $cert.Thumbprint)
