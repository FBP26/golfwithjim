# Collects GolfNow tee times from this PC and publishes them to the Golf With Jim site.
# GolfNow refuses GitHub's servers (since Dec 12, 2026), so the site's hourly GitHub refresh skips GolfNow
# and this PC fills it in. Runs hourly from Task Scheduler ("GolfWithJim - GolfNow from PC").
# Uses its own copy of the site in %LOCALAPPDATA%\GolfWithJim\golfnow-repo; it never touches other folders.
$ErrorActionPreference = "Continue"  # git writes progress to stderr; failures are checked by exit code
$base = Join-Path $env:LOCALAPPDATA "GolfWithJim"
$repo = Join-Path $base "golfnow-repo"
$log = Join-Path $base "golfnow-from-pc-log.txt"
New-Item -ItemType Directory -Force -Path $base | Out-Null
function Log($m) { "$(Get-Date -Format s)  $m" | Out-File -Append -Encoding utf8 $log }
# keep the log short
if ((Test-Path $log) -and (Get-Item $log).Length -gt 200KB) { Get-Content $log -Tail 400 | Set-Content -Encoding utf8 $log }

$hour = (Get-Date).Hour
if ($hour -lt 6 -or $hour -gt 21) { exit 0 }

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Recurse -Filter node.exe -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName }
if (-not $node) { Log "Node.js not found"; exit 1 }
$git = (Get-Command git.exe -ErrorAction SilentlyContinue).Source
if (-not $git) { Log "Git not found"; exit 1 }

try {
  if (-not (Test-Path (Join-Path $repo ".git"))) {
    & $git clone --depth 20 https://github.com/FBP26/golfwithjim.git $repo 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "git clone failed" }
  }
  Push-Location $repo
  try {
    for ($try = 1; $try -le 3; $try++) {
      & $git fetch --quiet origin main 2>&1 | Out-Null
      & $git reset --quiet --hard origin/main 2>&1 | Out-Null
      $out = & $node src/collect.js --collectors=golfnow --base=fixtures/live-current.json --output=fixtures/live-current.json 2>&1
      if ($LASTEXITCODE -ne 0) { throw "collect failed: $out" }
      & $git add fixtures/live-current.json
      & $git -c user.name="Jim's PC (GolfNow)" -c user.email="jimoc86@users.noreply.github.com" commit --quiet -m "Refresh GolfNow tee times from home PC" 2>&1 | Out-Null
      & $git push --quiet origin HEAD:main 2>&1 | Out-Null
      if ($LASTEXITCODE -eq 0) { Log "published: $out"; break }
      Log "push rejected (site changed meanwhile), retry $try"
      if ($try -eq 3) { throw "push failed 3 times" }
    }
  } finally { Pop-Location }
} catch { Log "ERROR $($_.Exception.Message)"; exit 1 }
