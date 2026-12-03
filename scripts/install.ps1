# One-line Windows x64 installer & updater for Submarine (潜水艇)
# Usage (PowerShell):
#   irm https://raw.githubusercontent.com/MOHY-Li/submarine/main/scripts/install.ps1 | iex

$ErrorActionPreference = 'Stop'

$Repo = 'MOHY-Li/submarine'
$ApiUrl = "https://api.github.com/repos/$Repo/releases/latest"
$InstallRoot = Join-Path $env:LOCALAPPDATA 'Submarine'
$BinDir = Join-Path $InstallRoot 'bin'

function Test-TrustedUrl([string]$Url) {
    return (
        $Url.StartsWith('https://github.com/MOHY-Li/submarine/') -or
        $Url.StartsWith('https://objects.githubusercontent.com/') -or
        $Url.StartsWith('https://release-assets.githubusercontent.com/')
    )
}

Write-Host "正在获取 Submarine (潜水艇) 最新 Windows 版本..." -ForegroundColor Cyan
$Headers = @{
    Accept       = 'application/vnd.github+json'
    'User-Agent' = 'Submarine-Win-Installer'
}
$Release = Invoke-RestMethod -Uri $ApiUrl -Headers $Headers -TimeoutSec 20
$Tag = [string]$Release.tag_name
$Version = $Tag.TrimStart('v', 'V')

$ExeAsset = $Release.assets | Where-Object { $_.name -like '*windows-x64.exe' } | Select-Object -First 1
$SumAsset = $Release.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1

if (-not $ExeAsset) {
    throw "未在 $Tag Release 中找到 Windows x64 安装包，请前往 https://github.com/$Repo/releases 手动下载。"
}

$AssetName = [string]$ExeAsset.name
$AssetUrl = [string]$ExeAsset.browser_download_url
if (-not (Test-TrustedUrl $AssetUrl)) {
    throw "拒绝从非官方地址下载: $AssetUrl"
}

$TmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("submarine-install-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $TmpDir -Force | Out-Null

try {
    $InstallerPath = Join-Path $TmpDir $AssetName
    Write-Host "正在下载 Submarine $Tag ($AssetName)..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $AssetUrl -OutFile $InstallerPath -TimeoutSec 180

    if ($SumAsset) {
        $SumUrl = [string]$SumAsset.browser_download_url
        if (-not (Test-TrustedUrl $SumUrl)) {
            throw "拒绝从非官方地址下载校验文件"
        }
        $SumsText = (Invoke-WebRequest -Uri $SumUrl -TimeoutSec 20).Content
        $Expected = $null
        foreach ($Line in ($SumsText -split "`r?`n")) {
            if ($Line -match '^\s*([0-9a-fA-F]{64})\s+\*?\.?/?(.+?)\s*$') {
                if ($Matches[2] -eq $AssetName) {
                    $Expected = $Matches[1].ToLowerInvariant()
                    break
                }
            }
        }
        if (-not $Expected) {
            throw "SHA256SUMS.txt 中未找到 $AssetName 的校验值，已中止安装。"
        }
        $Actual = (Get-FileHash -Path $InstallerPath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($Actual -ne $Expected) {
            throw "SHA-256 校验失败（预期 $Expected，实际 $Actual），已中止安装。"
        }
        Write-Host "✓ SHA-256 校验通过" -ForegroundColor Green
    }

    # Close running Submarine cleanly before replacing files
    Get-Process -Name 'submarine' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 300

    Write-Host "正在静默安装 Submarine v$Version..." -ForegroundColor Cyan
    $Proc = Start-Process -FilePath $InstallerPath -ArgumentList '/S' -Wait -PassThru
    if ($Proc.ExitCode -ne 0) {
        throw "安装程序返回错误码 $($Proc.ExitCode)"
    }

    # Install Windows terminal CLI wrapper (`sub`)
    New-Item -ItemType Directory -Path $BinDir -Force | Out-Null
    $CliPs1 = Join-Path $BinDir 'sub.ps1'
    $CliUrl = "https://raw.githubusercontent.com/$Repo/$Tag/scripts/sub.ps1"
    try {
        Invoke-WebRequest -Uri $CliUrl -OutFile $CliPs1 -TimeoutSec 20
        $CmdWrapper = "@echo off`r`npowershell.exe -NoProfile -ExecutionPolicy Bypass -File `"%~dp0sub.ps1`" %*`r`n"
        Set-Content -Path (Join-Path $BinDir 'sub.cmd') -Value $CmdWrapper -Encoding ASCII
        $UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
        if (-not $UserPath) { $UserPath = '' }
        $Parts = $UserPath -split ';' | Where-Object { $_ -ne '' }
        if ($Parts -notcontains $BinDir) {
            $NewPath = (($Parts + $BinDir) -join ';')
            [Environment]::SetEnvironmentVariable('Path', $NewPath, 'User')
            Write-Host "✓ 已将 $BinDir 加入用户 PATH（重开终端后可直接使用 sub 命令）" -ForegroundColor Green
        }
    } catch {
        Write-Host "提示: 跳过安装终端 sub 命令（应用本体已安装完成）" -ForegroundColor Yellow
    }

    Write-Host ""
    Write-Host "✓ 已安装 Submarine (潜水艇) v$Version" -ForegroundColor Green
    Write-Host "可从开始菜单打开「Submarine」，或在终端运行: sub README.md / sub update"
} finally {
    Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue
}
