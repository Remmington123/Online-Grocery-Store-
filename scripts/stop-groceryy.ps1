# Stops the Groceryy API (port 4000) and website (port 3000) started by the desktop shortcut.
# Pass -All to also stop the database and email containers.
param([switch]$All)
$stopped = $false
foreach ($port in 3000, 4000, 3100) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object {
        Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
        $stopped = $true
    }
}
if ($All) { Push-Location (Split-Path -Parent $PSScriptRoot); docker compose stop; Pop-Location }
if ($stopped) { Write-Host "Groceryy stopped." } else { Write-Host "Groceryy was not running." }
