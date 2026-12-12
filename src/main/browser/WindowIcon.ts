import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { app } from "electron";

/**
 * Chrome draws its window-class icon from chrome.dll, which gives us a single
 * generic IRIS mark per engine. To put each profile's own tag on its window
 * (title bar and taskbar), a tiny PowerShell helper sends WM_SETICON with the
 * profile ICO. The helper stays alive until the browser exits so the HICON
 * handle remains valid for the lifetime of the window.
 *
 * Chrome may hand the window to a different process than the one we spawned,
 * so the helper finds the window by the profile's --user-data-dir.
 */

const HELPER_SCRIPT = `param([string]$UserDataDir, [string]$IconPath)
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class IrisWindowIcon {
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
}
'@
$deadline = (Get-Date).AddSeconds(25)
$target = $null
while ((Get-Date) -lt $deadline) {
  foreach ($proc in Get-Process) {
    if ($proc.MainWindowHandle -eq 0) { continue }
    $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.Id)" -ErrorAction SilentlyContinue).CommandLine
    if ($cmd -and $cmd.Contains($UserDataDir)) { $target = $proc; break }
  }
  if ($target) { break }
  Start-Sleep -Milliseconds 250
}
if (-not $target) { exit 2 }
$icon = New-Object System.Drawing.Icon($IconPath)
[void][IrisWindowIcon]::SendMessage($target.MainWindowHandle, 0x0080, [IntPtr]1, $icon.Handle)
[void][IrisWindowIcon]::SendMessage($target.MainWindowHandle, 0x0080, [IntPtr]0, $icon.Handle)
Wait-Process -Id $target.Id -ErrorAction SilentlyContinue
`;

function helperScriptPath(): string {
  const dir = path.join(app.getPath("userData"), "engines");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "iris-window-icon.ps1");
  try {
    if (fs.readFileSync(file, "utf8") !== HELPER_SCRIPT) {
      fs.writeFileSync(file, HELPER_SCRIPT, "utf8");
    }
  } catch {
    fs.writeFileSync(file, HELPER_SCRIPT, "utf8");
  }
  return file;
}

/** Apply the profile's icon to a Chrome process that uses this user-data-dir. */
export function setProfileWindowIcon(userDataDir: string, icoPath: string): void {
  if (process.platform !== "win32" || !userDataDir || !fs.existsSync(icoPath)) return;
  try {
    const child = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        helperScriptPath(),
        "-UserDataDir",
        userDataDir,
        "-IconPath",
        icoPath
      ],
      {
        // detached:true makes PowerShell exit immediately on Windows when the
        // browser is launched from Electron. A normal child with unref()
        // outlives the app process just fine.
        detached: false,
        stdio: "ignore",
        windowsHide: true
      }
    );
    child.on("error", (error) => {
      console.warn("[IRIS] Could not set the profile window icon:", error.message);
    });
    child.unref();
  } catch (error) {
    console.warn("[IRIS] Could not start the window icon helper:", (error as Error).message);
  }
}
