$localBin = "$HOME/.local/bin"
if (-not (Test-Path -Path $localBin)) {
    New-Item -ItemType Directory -Path $localBin | Out-Null
}

bun build ./ghlog.ts --compile --minify --bytecode --outfile "$localBin/ghlog.exe"
