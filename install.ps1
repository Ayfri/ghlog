bun build ./ghlog.ts --compile --outfile ghlog.exe

# Move to ~/.local/bin
$localBin = "$HOME/.local/bin"
if (-not (Test-Path -Path $localBin)) {
    New-Item -ItemType Directory -Path $localBin
}

Move-Item -Path "ghlog.exe" -Destination "$localBin/ghlog.exe" -Force
