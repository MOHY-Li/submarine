# Submarine (潜水艇) Windows CLI helper (`sub`)
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$CliArgs
)

$ErrorActionPreference = 'Stop'
$Repo = 'MOHY-Li/submarine'
$ApiUrl = "https://api.github.com/repos/$Repo/releases/latest"

function Find-SubmarineExe {
    $Candidates = @(
        (Join-Path $env:LOCALAPPDATA 'Submarine\submarine.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Submarine\submarine.exe'),
        (Join-Path $env:ProgramFiles 'Submarine\submarine.exe')
    )
    foreach ($C in $Candidates) {
        if (Test-Path -LiteralPath $C) { return $C }
    }
    return $null
}

function Get-InstalledVersion([string]$ExePath) {
    if (-not $ExePath -or -not (Test-Path -LiteralPath $ExePath)) { return '0.0.0' }
    $Info = (Get-Item -LiteralPath $ExePath).VersionInfo
    if ($Info.ProductVersion) { return ($Info.ProductVersion -split '[\-\+ ]')[0] }
    if ($Info.FileVersion) { return ($Info.FileVersion -split '[\-\+ ]')[0] }
    return '0.0.0'
}

function Test-VersionNewer([string]$Latest, [string]$Current) {
    $A = ($Latest.TrimStart('v', 'V') -split '[\-\+]')[0] -split '\.'
    $B = ($Current.TrimStart('v', 'V') -split '[\-\+]')[0] -split '\.'
    for ($i = 0; $i -lt 3; $i++) {
        $av = if ($i -lt $A.Length) { [int]$A[$i] } else { 0 }
        $bv = if ($i -lt $B.Length) { [int]$B[$i] } else { 0 }
        if ($av -gt $bv) { return $true }
        if ($av -lt $bv) { return $false }
    }
    return $false
}

function Show-Help {
@"
Submarine (潜水艇) — Markdown 阅读与编辑器

用法:
  sub                      打开潜水艇（自动续潜上次文档）
  sub <file.md | dir>      打开指定 Markdown 文件或目录
  sub -s <file.md>         潜望分屏模式打开
  sub -e <file.md>         上浮编辑模式打开
  sub --theme abyss <file> 指定主题（auto / abyss / surface / logbook / trench）
  sub -v, --version        查看当前版本
  sub update [--check]     检查并从 GitHub Releases 一键更新
"@ | Write-Host
}

$Exe = Find-SubmarineExe

if (-not $CliArgs -or $CliArgs.Count -eq 0) {
    if (-not $Exe) { throw "未找到 Submarine，请运行安装脚本: irm https://raw.githubusercontent.com/$Repo/main/scripts/install.ps1 | iex" }
    Start-Process -FilePath $Exe
    exit 0
}

$First = $CliArgs[0]
if ($First -in @('-h', '--help')) {
    Show-Help
    exit 0
}

if ($First -in @('-v', '--version', 'version')) {
    if (-not $Exe) { throw "未安装 Submarine" }
    $Ver = Get-InstalledVersion $Exe
    Write-Host "Submarine (潜水艇) v$Ver (windows-x64)"
    exit 0
}

if ($First -in @('update', 'upgrade')) {
    $CheckOnly = $CliArgs -contains '--check' -or $CliArgs -contains '-c'
    $Force = $CliArgs -contains '--force' -or $CliArgs -contains '-f'
    $Cur = Get-InstalledVersion $Exe
    Write-Host "正在检查 $Repo 最新版本（当前 v$Cur · windows-x64）..."
    $Rel = Invoke-RestMethod -Uri $ApiUrl -Headers @{ Accept = 'application/vnd.github+json'; 'User-Agent' = "Submarine-CLI/$Cur" } -TimeoutSec 20
    $Tag = [string]$Rel.tag_name
    $Latest = $Tag.TrimStart('v', 'V')
    if (-not (Test-VersionNewer $Latest $Cur) -and -not $Force) {
        Write-Host "✓ 已是最新版本 v$Cur（最新 Release: $Tag）" -ForegroundColor Green
        exit 0
    }
    if ($CheckOnly) {
        Write-Host "发现新版本: v$Cur -> v$Latest"
        Write-Host "Release 页面: $($Rel.html_url)"
        Write-Host "运行 sub update 即可一键更新。"
        exit 0
    }
    Write-Host "开始更新: v$Cur -> v$Latest..."
    & ([ScriptBlock]::Create((Invoke-RestMethod -Uri "https://raw.githubusercontent.com/$Repo/$Tag/scripts/install.ps1" -TimeoutSec 20)))
    exit 0
}

if (-not $Exe) {
    throw "未找到 Submarine，可运行: irm https://raw.githubusercontent.com/$Repo/main/scripts/install.ps1 | iex"
}

$Forward = @()
$SkipResolve = $false
foreach ($Arg in $CliArgs) {
    if ($SkipResolve) {
        $Forward += $Arg
        $SkipResolve = $false
    } elseif ($Arg -eq '--theme') {
        $Forward += $Arg
        $SkipResolve = $true
    } elseif ($Arg.StartsWith('-')) {
        $Forward += $Arg
    } elseif (Test-Path -LiteralPath $Arg) {
        $Forward += (Resolve-Path -LiteralPath $Arg).Path
    } else {
        $Forward += $Arg
    }
}

Start-Process -FilePath $Exe -ArgumentList $Forward
