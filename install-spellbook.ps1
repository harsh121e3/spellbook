#Requires -Version 5.1
param(
    [switch]$NoLaunch,
    [switch]$PerUserOnly
)

$ErrorActionPreference = 'Stop'

$sourceExe = Join-Path $PSScriptRoot 'target\release\spellbook.exe'
$sourceIcon = Join-Path $PSScriptRoot 'src-tauri\icons\icon.ico'

if (!(Test-Path -LiteralPath $sourceExe)) {
    throw "Release binary not found at $sourceExe. Run 'cargo build --release -p spellbook' first."
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$installDir = if ($PerUserOnly -or !$isAdmin) {
    Join-Path $env:LOCALAPPDATA 'Programs\Spellbook'
} else {
    'C:\Program Files\Spellbook'
}

$targetExe = Join-Path $installDir 'Spellbook.exe'
$targetIcon = Join-Path $installDir 'Spellbook.ico'
$startMenuLink = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Spellbook.lnk'
$desktopLink = Join-Path $env:USERPROFILE 'Desktop\Spellbook.lnk'

# 1. Stop any running Spellbook process (and wait for file handles to release)
Get-Process -Name 'Spellbook', 'spellbook' -ErrorAction SilentlyContinue | ForEach-Object {
    $proc = $_
    try {
        Stop-Process -InputObject $proc -Force -ErrorAction Stop
        $null = $proc.WaitForExit(5000)
    } catch {
        Write-Warning "Could not stop process $($proc.Name) (PID $($proc.Id)) without Administrator privileges."
    }
}
Start-Sleep -Milliseconds 700

# 2. Install release executable and icon (with brief retry for AV/OS handle release)
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
$copied = $false
for ($i = 0; $i -lt 6; $i++) {
    try {
        Copy-Item -LiteralPath $sourceExe -Destination $targetExe -Force
        $copied = $true
        break
    } catch {
        Start-Sleep -Milliseconds 500
    }
}
if (!$copied) { Copy-Item -LiteralPath $sourceExe -Destination $targetExe -Force }
if (Test-Path -LiteralPath $sourceIcon) {
    Copy-Item -LiteralPath $sourceIcon -Destination $targetIcon -Force
}

# 3. Update Start Menu and Desktop shortcuts
$shell = New-Object -ComObject WScript.Shell
foreach ($linkPath in @($startMenuLink, $desktopLink)) {
    $shortcut = $shell.CreateShortcut($linkPath)
    $shortcut.TargetPath = $targetExe
    $shortcut.Arguments = ''
    $shortcut.WorkingDirectory = $installDir
    if (Test-Path -LiteralPath $targetIcon) {
        $shortcut.IconLocation = "$targetIcon,0"
    }
    $shortcut.Description = 'Spellbook hardware control for ASUS TUF & ROG laptops'
    $shortcut.Save()
    Write-Output "Updated shortcut: $linkPath -> $targetExe"
}

Write-Output "Installed Spellbook to $targetExe"

if (!$NoLaunch) {
    Start-Process -FilePath $targetExe -WorkingDirectory $installDir
    Write-Output "Launched Spellbook"
}
