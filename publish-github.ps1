param(
    [string]$Owner = "RakaSetyaPramudya",
    [string]$Repository = "gesturecam-ai",
    [ValidateSet("public", "private")]
    [string]$Visibility = "public"
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$Description = "A browser-based AI camera that recognizes hand gestures to trigger real-time effects, sounds, and downloadable video recordings."
$Homepage = "https://$($Owner.ToLower()).github.io/$Repository/"
$RemoteUrl = "https://github.com/$Owner/$Repository.git"
$Topics = @(
    "javascript",
    "mediapipe",
    "computer-vision",
    "hand-tracking",
    "gesture-recognition",
    "webcam",
    "mediarecorder",
    "web-audio-api",
    "github-pages",
    "web-app"
)

function Require-Command {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$InstallHint
    )

    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Perintah '$Name' belum terpasang. $InstallHint"
    }
}

function Run-Checked {
    param(
        [Parameter(Mandatory = $true)][string]$Label,
        [Parameter(Mandatory = $true)][scriptblock]$Command
    )

    Write-Host "`n==> $Label" -ForegroundColor Cyan
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Label gagal dengan exit code $LASTEXITCODE."
    }
}

function Test-NativeCommand {
    param(
        [Parameter(Mandatory = $true)][scriptblock]$Command
    )

    $previousErrorAction = $ErrorActionPreference
    $nativePreferenceVariable = Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue
    $previousNativePreference = $null

    if ($null -ne $nativePreferenceVariable) {
        $previousNativePreference = $PSNativeCommandUseErrorActionPreference
        $PSNativeCommandUseErrorActionPreference = $false
    }

    try {
        $ErrorActionPreference = "SilentlyContinue"
        & $Command *> $null
        return ($LASTEXITCODE -eq 0)
    } finally {
        $ErrorActionPreference = $previousErrorAction
        if ($null -ne $nativePreferenceVariable) {
            $PSNativeCommandUseErrorActionPreference = $previousNativePreference
        }
    }
}

Write-Host "GestureCam AI - GitHub Publisher" -ForegroundColor Green
Write-Host "Target: https://github.com/$Owner/$Repository"

Require-Command -Name "git" -InstallHint "Pasang Git melalui https://git-scm.com/download/win"
Require-Command -Name "gh" -InstallHint "Jalankan: winget install --id GitHub.cli"

$gitName = (git config --get user.name 2>$null)
$gitEmail = (git config --get user.email 2>$null)
if ([string]::IsNullOrWhiteSpace($gitName) -or [string]::IsNullOrWhiteSpace($gitEmail)) {
    throw "Identitas Git belum lengkap. Atur dulu: git config --global user.name `"Raka Setya Pramudya`" dan git config --global user.email `"EMAIL_GITHUB_LU`""
}

Write-Host "Git author: $gitName <$gitEmail>" -ForegroundColor DarkGray

Write-Host "`n==> Memeriksa login GitHub CLI" -ForegroundColor Cyan
$isAuthenticated = Test-NativeCommand { gh auth status }
if (-not $isAuthenticated) {
    Write-Host "Belum login. Browser GitHub akan dibuka untuk autentikasi." -ForegroundColor Yellow
    gh auth login --web --git-protocol https
    if ($LASTEXITCODE -ne 0) {
        throw "Login GitHub CLI gagal."
    }
}

if (Get-Command "node" -ErrorAction SilentlyContinue) {
    Run-Checked -Label "Menjalankan unit test" -Command { npm test }
    Run-Checked -Label "Memeriksa sintaks JavaScript" -Command { npm run check }
} else {
    Write-Host "`nNode.js tidak ditemukan; test lokal dilewati. GitHub Actions tetap akan menjalankan test." -ForegroundColor Yellow
}

if (-not (Test-Path ".git")) {
    Run-Checked -Label "Menginisialisasi Git" -Command { git init }
}

Run-Checked -Label "Menggunakan branch main" -Command { git branch -M main }
Run-Checked -Label "Menambahkan file project" -Command { git add . }

$headObject = git for-each-ref --format="%(objectname)" refs/heads/main
$hasHead = -not [string]::IsNullOrWhiteSpace(($headObject -join "`n"))

$changes = git status --porcelain
if (-not $hasHead) {
    Run-Checked -Label "Membuat commit awal" -Command { git commit -m "feat: initial GestureCam AI portfolio release" }
} elseif (-not [string]::IsNullOrWhiteSpace(($changes -join "`n"))) {
    Run-Checked -Label "Menyimpan perubahan" -Command { git commit -m "chore: prepare GestureCam AI for GitHub" }
} else {
    Write-Host "`nTidak ada perubahan baru untuk di-commit." -ForegroundColor DarkGray
}

Write-Host "`n==> Memeriksa repository GitHub" -ForegroundColor Cyan
$repoExists = Test-NativeCommand { gh repo view "$Owner/$Repository" }

if (-not $repoExists) {
    $visibilityFlag = if ($Visibility -eq "public") { "--public" } else { "--private" }
    Run-Checked -Label "Membuat repository $Owner/$Repository" -Command {
        gh repo create "$Owner/$Repository" $visibilityFlag --description $Description --homepage $Homepage
    }
} else {
    Write-Host "Repository sudah ada; script akan memakai repository tersebut." -ForegroundColor DarkGray
}

$remoteNames = @(git remote)
if ($remoteNames -notcontains "origin") {
    Run-Checked -Label "Menambahkan remote origin" -Command { git remote add origin $RemoteUrl }
} else {
    $origin = git remote get-url origin
    if ($origin -ne $RemoteUrl) {
        Run-Checked -Label "Memperbarui remote origin" -Command { git remote set-url origin $RemoteUrl }
    }
}

Write-Host "`n==> Mengatur description, homepage, dan topics" -ForegroundColor Cyan
$editArgs = @("repo", "edit", "$Owner/$Repository", "--description", $Description, "--homepage", $Homepage, "--enable-wiki=false")
foreach ($topic in $Topics) {
    $editArgs += @("--add-topic", $topic)
}
& gh @editArgs
if ($LASTEXITCODE -ne 0) {
    Write-Host "Sebagian metadata repository gagal diperbarui, tetapi proses push tetap dilanjutkan." -ForegroundColor Yellow
}

Write-Host "`n==> Mengaktifkan GitHub Pages melalui GitHub Actions" -ForegroundColor Cyan
$pagesExists = Test-NativeCommand { gh api "repos/$Owner/$Repository/pages" }
$pagesPayload = '{"build_type":"workflow"}'

if ($pagesExists) {
    $pagesPayload | gh api --method PUT "repos/$Owner/$Repository/pages" --input - *> $null
} else {
    $pagesPayload | gh api --method POST "repos/$Owner/$Repository/pages" --input - *> $null
}

if ($LASTEXITCODE -ne 0) {
    Write-Host "Pages belum berhasil diaktifkan otomatis. Nanti buka Settings > Pages > Source: GitHub Actions." -ForegroundColor Yellow
}

Run-Checked -Label "Push ke GitHub" -Command { git push -u origin main }

Write-Host "`nSELESAI" -ForegroundColor Green
Write-Host "Repository : https://github.com/$Owner/$Repository"
Write-Host "Live demo  : $Homepage"
Write-Host "Actions    : https://github.com/$Owner/$Repository/actions"
Write-Host "`nDeployment biasanya membutuhkan beberapa saat. Cek tab Actions sampai workflow berwarna hijau." -ForegroundColor Yellow

Start-Process "https://github.com/$Owner/$Repository"
