$localBin = "$HOME/.local/bin"
if (-not (Test-Path -Path $localBin)) {
    New-Item -ItemType Directory -Path $localBin | Out-Null
}

bun compile --trim ./ghlog.ts --outfile "$localBin/ghlog.exe"
