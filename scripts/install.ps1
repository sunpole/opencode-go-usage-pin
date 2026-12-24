#requires -Version 5.1
<#
.SYNOPSIS
Installs (or removes) the Go Usage Pin GUI plugin for OpenCode Desktop into the current user's OpenCode config folder.

.DESCRIPTION
Copies the plugin files into:
  $XDG_CONFIG_HOME/opencode/plugins/go-usage-pin   (or %USERPROFILE%\.config\opencode\plugins\go-usage-pin)
OpenCode Desktop discovers plugins in that folder automatically.

.PARAMETER Uninstall
Removes the installed plugin folder instead of installing it.

.EXAMPLE
./scripts/install.ps1
./scripts/install.ps1 -Uninstall
#>
[CmdletBinding()]
param(
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$pluginId = 'go-usage-pin'
$root = Split-Path -Parent $PSScriptRoot
$configBase = if ($env:XDG_CONFIG_HOME) { $env:XDG_CONFIG_HOME } else { Join-Path $HOME '.config' }
$dest = Join-Path $configBase "opencode\plugins\$pluginId"

if ($Uninstall) {
    if (Test-Path -LiteralPath $dest) {
        Remove-Item -LiteralPath $dest -Recurse -Force
        Write-Host "Removed $pluginId from $dest"
    }
    else {
        Write-Host "$pluginId is not installed in $dest"
    }
    exit 0
}

$gui = Join-Path $root 'gui'
$src = Join-Path $root 'src'
if (-not (Test-Path -LiteralPath (Join-Path $gui 'plugin.toml')) -or -not (Test-Path -LiteralPath (Join-Path $src 'server.mjs'))) {
    throw "gui\plugin.toml or src\server.mjs was not found next to this script. Run the script from a repository checkout."
}

if (Test-Path -LiteralPath $dest) {
    Remove-Item -LiteralPath $dest -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item -LiteralPath $gui -Destination (Join-Path $dest 'gui') -Recurse -Force
Copy-Item -LiteralPath $src -Destination (Join-Path $dest 'src') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $root 'package.json') -Destination (Join-Path $dest 'package.json') -Force
foreach ($extra in @('README.md', 'CHANGELOG.md', 'LICENSE', 'CREDITS.md')) {
    $srcFile = Join-Path $root $extra
    if (Test-Path -LiteralPath $srcFile) {
        Copy-Item -LiteralPath $srcFile -Destination (Join-Path $dest $extra) -Force
    }
}

Write-Host "Installed Go Usage Pin package to $dest"
Write-Host "Next: open (or reload) OpenCode Desktop, approve the updated plugin (server-rpc capability) if asked, and check Settings -> Extensions -> Plugins."
Write-Host "If OpenCode Desktop was open while installing, it may need a restart to pick up the new folder."
Write-Host "Keep this folder out of opencode.jsonc plugins unless you want the server part (CommandCode/ChatGPT limits) loaded explicitly."
