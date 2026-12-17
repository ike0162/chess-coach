$ErrorActionPreference = "Stop"

Set-Location $PSScriptRoot

if (-not (Test-Path ".env") -and (Test-Path ".env.example")) {
    Copy-Item ".env.example" ".env"
}

function Find-Stockfish {
    if ($env:STOCKFISH_PATH -and (Test-Path $env:STOCKFISH_PATH -PathType Leaf)) {
        return $env:STOCKFISH_PATH
    }

    if (Test-Path ".env") {
        foreach ($line in Get-Content ".env") {
            if ($line -match '^\s*STOCKFISH_PATH\s*=\s*(.+?)\s*$') {
                $candidate = $Matches[1].Trim('"', "'")
                if ($candidate -and (Test-Path $candidate -PathType Leaf)) {
                    return $candidate
                }
            }
        }
    }

    $cmd = Get-Command stockfish -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }

    $cacheDir = Join-Path $PSScriptRoot ".cache\stockfish"
    if (Test-Path $cacheDir) {
        $localExe = Get-ChildItem -Path $cacheDir -Recurse -Filter "stockfish*.exe" -File -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($localExe) {
            $env:STOCKFISH_PATH = $localExe.FullName
            return $localExe.FullName
        }
    }

    return $null
}

$stockfishPath = Find-Stockfish
if (-not $stockfishPath) {
    Write-Host "Stockfish binary not found." -ForegroundColor Red
    Write-Host "Download Windows Stockfish from https://stockfishchess.org/download/ and set STOCKFISH_PATH in .env,"
    Write-Host "or place the extracted files in .cache\stockfish\."
    exit 1
}

if (-not (Test-Path ".venv")) {
    Write-Host "Creating Python virtual environment in .venv..."
    python -m venv .venv
}

$venvPython = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
$venvUvicorn = Join-Path $PSScriptRoot ".venv\Scripts\uvicorn.exe"

& $venvPython -c "import fastapi, chess, httpx, dotenv" 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Installing Python dependencies..."
    & $venvPython -m pip install --upgrade pip
    & $venvPython -m pip install -r requirements.txt
}

Write-Host ""
Write-Host "Starting Chess Coach on http://127.0.0.1:8000" -ForegroundColor Green
Write-Host "Using Stockfish: $stockfishPath"
Write-Host "Press Ctrl+C to stop."
Write-Host ""

& $venvUvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload
