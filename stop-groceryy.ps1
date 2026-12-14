# Stops the background Groceryy server started by the desktop shortcut (port 3100).
$conn = Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue
if ($conn) {
    $conn | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
    Write-Host "Groceryy stopped."
} else {
    Write-Host "Groceryy is not running."
}
