param(
  [switch]$OneFile,
  [string]$CloudEnvFile = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$distMode = if ($OneFile) { "--onefile" } else { "--onedir" }
$distPath = Join-Path $root "dist-desktop"
$workPath = Join-Path $root "build-desktop"
$desktopVenv = Join-Path $root ".venv-desktop"
$desktopPython = Join-Path $desktopVenv "Scripts\\python.exe"
$python312 = "C:\\Users\\XO\\AppData\\Local\\Programs\\Python\\Python312\\python.exe"
$venvPython = Join-Path $root ".venv\\Scripts\\python.exe"

foreach ($target in @($distPath, $workPath, $desktopVenv)) {
  $resolvedTarget = [IO.Path]::GetFullPath($target)
  $expectedParent = [IO.Path]::GetFullPath($root).TrimEnd('\')
  if ((Split-Path -Parent $resolvedTarget) -ne $expectedParent) {
    throw "Build cleanup target is outside the project: $resolvedTarget"
  }
}
if (Test-Path $distPath) { Remove-Item -LiteralPath $distPath -Recurse -Force }
if (Test-Path $workPath) { Remove-Item -LiteralPath $workPath -Recurse -Force }

if (Test-Path $desktopPython) {
  $desktopVersion = & $desktopPython -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"
  if ($desktopVersion -ne "3.12") {
    Remove-Item -LiteralPath $desktopVenv -Recurse -Force
  }
}

if (-not (Test-Path $desktopPython)) {
  if (Test-Path $python312) {
    & $python312 -m venv $desktopVenv
  }
  elseif (Test-Path $venvPython) {
    & $venvPython -m venv $desktopVenv
  }
  else {
    python -m venv $desktopVenv
  }
}

$pythonBin = $desktopPython

Push-Location (Join-Path $root "frontend")
npm install
if ($LASTEXITCODE -ne 0) { throw "npm install failed." }
npm run build
if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
Pop-Location

& $pythonBin -m pip install -r (Join-Path $root "requirements-desktop.txt")
if ($LASTEXITCODE -ne 0) { throw "Desktop Python dependency installation failed." }

& $pythonBin -m PyInstaller `
  --clean `
  --noconfirm `
  --windowed `
  $distMode `
  --distpath $distPath `
  --workpath $workPath `
  --specpath (Join-Path $root "desktop") `
  --name "IDCore Studio" `
  --paths (Join-Path $root "backend") `
  --add-data ((Join-Path $root "frontend\\dist") + ";frontend\\dist") `
  --add-data ((Join-Path $root "templates") + ";templates") `
  --add-data ((Join-Path $root "configs") + ";configs") `
  --add-data ((Join-Path $root "uploads") + ";uploads") `
  --add-data ((Join-Path $root "outputs") + ";outputs") `
  (Join-Path $root "desktop\\launcher.py")
if ($LASTEXITCODE -ne 0) { throw "PyInstaller build failed." }

$releaseRoot = if ($OneFile) { $distPath } else { Join-Path $distPath "IDCore Studio" }
Copy-Item -LiteralPath (Join-Path $root "desktop\launch_idcore_live.vbs") -Destination (Join-Path $releaseRoot "IDCore Live.vbs") -Force
Copy-Item -LiteralPath (Join-Path $root "desktop\install_idcore_live.vbs") -Destination (Join-Path $releaseRoot "Install IDCore Live.vbs") -Force
if ($CloudEnvFile) {
  $resolvedCloudEnv = (Resolve-Path -LiteralPath $CloudEnvFile).Path
  $sourceValues = @{}
  foreach ($line in Get-Content -LiteralPath $resolvedCloudEnv) {
    if ($line -match '^([A-Za-z_][A-Za-z0-9_]*)=(.*)$') {
      $sourceValues[$matches[1]] = $matches[2]
    }
  }
  $supabaseUrl = if ($sourceValues.ContainsKey("SUPABASE_URL")) { $sourceValues["SUPABASE_URL"] } else { $sourceValues["NEXT_PUBLIC_SUPABASE_URL"] }
  $serviceRoleKey = $sourceValues["SUPABASE_SERVICE_ROLE_KEY"]
  if (-not $supabaseUrl -or -not $serviceRoleKey) {
    throw "Cloud env must contain SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY."
  }
  $cloudConfig = @(
    "SUPABASE_URL=$supabaseUrl"
    "SUPABASE_SERVICE_ROLE_KEY=$serviceRoleKey"
    "SUPABASE_SCHEMA=id_core"
    "SUPABASE_IMAGES_BUCKET=idcore-images"
    "IDCORE_SYNC_INTERVAL_SECONDS=180"
  )
  [IO.File]::WriteAllLines((Join-Path $releaseRoot "cloud-sync.env"), $cloudConfig)
}

$zipPath = Join-Path $distPath "IDCore-Studio-Windows.zip"
if (Test-Path $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
if ($OneFile) {
  $zipItems = @((Join-Path $distPath "IDCore Studio.exe"))
  if (Test-Path (Join-Path $releaseRoot "cloud-sync.env")) {
    $zipItems += (Join-Path $releaseRoot "cloud-sync.env")
  }
  Compress-Archive -LiteralPath $zipItems -DestinationPath $zipPath -CompressionLevel Optimal
}
else {
  Compress-Archive -LiteralPath $releaseRoot -DestinationPath $zipPath -CompressionLevel Optimal
}

$liveReleaseRoot = Join-Path $distPath "IDCore Live"
New-Item -ItemType Directory -Path $liveReleaseRoot -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $root "desktop\launch_idcore_live.vbs") -Destination (Join-Path $liveReleaseRoot "IDCore Live.vbs") -Force
Copy-Item -LiteralPath (Join-Path $root "desktop\install_idcore_live.vbs") -Destination (Join-Path $liveReleaseRoot "Install IDCore Live.vbs") -Force
$liveZipPath = Join-Path $distPath "IDCore-Live-Windows.zip"
if (Test-Path $liveZipPath) { Remove-Item -LiteralPath $liveZipPath -Force }
Compress-Archive -LiteralPath $liveReleaseRoot -DestinationPath $liveZipPath -CompressionLevel Optimal

Write-Host "Windows release: $releaseRoot"
Write-Host "Distribution ZIP: $zipPath"
Write-Host "Live-only ZIP: $liveZipPath"
