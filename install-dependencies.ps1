<#
.SYNOPSIS
  Downloads and installs everything Campus Event Finder needs (Windows).

.DESCRIPTION
  Reads dependencies.yml, then:
    1. checks Node.js and npm meet the minimum versions (offers to install
       Node.js LTS with winget if it is missing or too old)
    2. downloads the exact package versions from the lockfiles (npm ci) for
       the server and the client
    3. confirms every package listed in dependencies.yml is installed

.PARAMETER Yes
  Install Node.js with winget without asking, if it is needed.

.EXAMPLE
  .\install-dependencies.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install-dependencies.ps1
#>
param([switch]$Yes)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$manifest = Join-Path $root 'dependencies.yml'

function Write-Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Write-Ok($text) { Write-Host "  [ok] $text" -ForegroundColor Green }
function Write-Bad($text) { Write-Host "  [!!] $text" -ForegroundColor Red }

if (-not (Test-Path $manifest)) { Write-Bad "dependencies.yml not found in $root"; exit 1 }
$yml = Get-Content $manifest

# ---------------------------------------------------------------- read the manifest
# Small reader for the parts we need (no YAML module required).
function Get-Minimum($tool) {
  $inTool = $false
  foreach ($line in $yml) {
    if ($line -match "^\s{2}$($tool):\s*$") { $inTool = $true; continue }
    if ($inTool -and $line -match '^\s{4}minimum:\s*"?([\d.]+)"?') { return [version]$Matches[1] }
    if ($inTool -and $line -match '^\s{0,2}\S') { $inTool = $false }
  }
  throw "No minimum version for $tool in dependencies.yml"
}

$packages = @()      # @{ folder; name }
$folder = $null
$inPackages = $false
foreach ($line in $yml) {
  if ($line -match '^packages:') { $inPackages = $true; continue }
  if ($inPackages -and $line -match '^\S') { $inPackages = $false }
  if (-not $inPackages) { continue }
  if ($line -match '^\s{2}(\w+):') { $folder = $Matches[1]; continue }
  if ($line -match '^\s+-\s+name:\s*"?([^"#]+?)"?\s*$') { $packages += @{ folder = $folder; name = $Matches[1] } }
}
$folders = $packages | ForEach-Object { $_.folder } | Select-Object -Unique

$nodeMin = Get-Minimum 'node'
$npmMin = Get-Minimum 'npm'
Write-Host "Campus Event Finder - installing dependencies" -ForegroundColor White
Write-Host "Requires Node.js $nodeMin+, npm $npmMin+; $($packages.Count) packages in: $($folders -join ', ')"

# ---------------------------------------------------------------- 1. Node.js + npm
function Get-ToolVersion($cmd) {
  $exe = Get-Command $cmd -ErrorAction SilentlyContinue
  if (-not $exe) { return $null }
  $v = (& $cmd -v) 2>$null
  if ($v -match '(\d+\.\d+\.\d+)') { return [version]$Matches[1] }
  return $null
}

Write-Step 'Checking Node.js and npm'
$nodeVersion = Get-ToolVersion 'node'
if (-not $nodeVersion -or $nodeVersion -lt $nodeMin) {
  if ($nodeVersion) { Write-Bad "Node.js $nodeVersion is too old (need $nodeMin+)." } else { Write-Bad 'Node.js is not installed.' }
  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if (-not $winget) {
    Write-Host '  Install Node.js LTS from https://nodejs.org/en/download, open a new terminal, and run this script again.'
    exit 1
  }
  $answer = 'y'
  if (-not $Yes) { $answer = Read-Host '  Install Node.js LTS now with winget? (y/n)' }
  if ($answer -notmatch '^(y|yes)$') { Write-Host '  Cancelled. Install Node.js LTS from https://nodejs.org and run this again.'; exit 1 }
  winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) { Write-Bad 'winget could not install Node.js.'; exit 1 }
  # Pick up the new PATH in this window.
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  $nodeVersion = Get-ToolVersion 'node'
  if (-not $nodeVersion -or $nodeVersion -lt $nodeMin) {
    Write-Host '  Node.js was installed. Open a NEW terminal and run this script again.' -ForegroundColor Yellow
    exit 1
  }
}
Write-Ok "Node.js $nodeVersion"

$npmVersion = Get-ToolVersion 'npm'
if (-not $npmVersion -or $npmVersion -lt $npmMin) {
  Write-Bad "npm $npmMin+ is required (found: $npmVersion). Reinstall Node.js LTS, which includes npm."
  exit 1
}
Write-Ok "npm $npmVersion"

# ---------------------------------------------------------------- 2. download packages
foreach ($f in $folders) {
  $dir = Join-Path $root $f
  Write-Step "Downloading $f packages"
  Push-Location $dir
  try {
    if (Test-Path 'package-lock.json') {
      npm ci --no-audit --no-fund       # exact versions from the lockfile
    } else {
      npm install --no-audit --no-fund
    }
    if ($LASTEXITCODE -ne 0) { Write-Bad "npm failed in $f (check your internet connection)."; exit 1 }
  } finally {
    Pop-Location
  }
}

# ---------------------------------------------------------------- 3. verify
Write-Step 'Checking every package from dependencies.yml'
$missing = 0
foreach ($p in $packages) {
  $pj = Join-Path $root (Join-Path $p.folder (Join-Path 'node_modules' (Join-Path $p.name 'package.json')))
  if (Test-Path $pj) {
    $v = (Get-Content $pj -Raw | ConvertFrom-Json).version
    Write-Ok "$($p.folder): $($p.name) $v"
  } else {
    Write-Bad "$($p.folder): $($p.name) is missing"
    $missing++
  }
}
if ($missing -gt 0) { Write-Bad "$missing package(s) missing. Run the script again."; exit 1 }

Write-Host "`nAll dependencies are installed." -ForegroundColor Green
Write-Host 'Start the app:   npm start      then open http://localhost:4000'
Write-Host 'Run the tests:   npm test'
