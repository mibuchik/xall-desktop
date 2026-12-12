$ErrorActionPreference = "Stop"

$Repo = "mibuchik/xall-desktop"
$Release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "xall-desktop-installer" }
$Tag = $Release.tag_name
$Ver = $Tag.TrimStart("v")
$Asset = "XaLL-Desktop-Setup-$Ver-win-x64.exe"
$Base = "https://github.com/$Repo/releases/download/$Tag"

$TmpDir = Join-Path $env:TEMP "xall-desktop-install-$PID"
New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null

try {
    Write-Host "[xall-desktop] Downloading $Asset ($Tag)..."
    $SumsPath = Join-Path $TmpDir "SHA256SUMS.txt"
    $ExePath = Join-Path $TmpDir $Asset
    Invoke-WebRequest -Uri "$Base/SHA256SUMS.txt" -OutFile $SumsPath -UseBasicParsing
    Invoke-WebRequest -Uri "$Base/$Asset" -OutFile $ExePath -UseBasicParsing

    $Expected = (Get-Content $SumsPath | Where-Object { $_ -match "\s+\*?$([regex]::Escape($Asset))$" } | Select-Object -First 1).Split(" ", [System.StringSplitOptions]::RemoveEmptyEntries)[0].ToLower()
    $Actual = (Get-FileHash -Path $ExePath -Algorithm SHA256).Hash.ToLower()
    if (-not $Expected -or $Expected -ne $Actual) {
        throw "SHA-256 verification failed! expected=$Expected actual=$Actual"
    }

    Write-Host "[xall-desktop] SHA-256 verified ($($Actual.Substring(0, 12))...). Launching installer..."
    Start-Process -FilePath $ExePath -Wait
} finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $TmpDir
}
