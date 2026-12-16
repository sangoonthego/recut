<#
.SYNOPSIS
Local convenience launcher for the Design Generation Hero smoke test against the pinned FLUX.3 profile.

.DESCRIPTION
Locates the ReCut repository root, validates prerequisites, prepares the pinned Hero generation
specification via ai/src/design-generation/prepare-baseline.ts, optionally checks authenticated Worker
capabilities via ai/design-worker/client.py, and submits a single Hero attempt when neither
-PrepareOnly nor -CheckOnly is specified.

Credentials are never accepted as parameters, printed, or written to disk. Configuration is resolved
by ai/design-worker/client.py (CLI --url > process env > repository .env).
#>
[CmdletBinding()]
param(
    [switch]$PrepareOnly,
    [switch]$CheckOnly,
    [string]$Url = "",
    [string]$Python = "python",
    [int]$Timeout = 600,
    [string]$OutputRoot = ""
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

if ($PrepareOnly -and $CheckOnly) {
    throw "Specify at most one of -PrepareOnly or -CheckOnly."
}
if ($Timeout -lt 1 -or $Timeout -gt 1800) {
    throw "Timeout must be between 1 and 1800 seconds."
}

$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)

function Write-Utf8NoBom {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$Content
    )
    [System.IO.File]::WriteAllText($Path, $Content, $Utf8NoBom)
}

function Quote-Arg {
    param([Parameter(Mandatory = $true)][AllowEmptyString()][string]$Value)
    if ($Value -eq "") {
        return '""'
    }
    if ($Value -notmatch '[\s"]') {
        return $Value
    }
    $escaped = $Value -replace '(\\*)"', '$1$1\"'
    $escaped = $escaped -replace '(\\+)$', '$1$1'
    return '"' + $escaped + '"'
}

function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][string]$Executable,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$WorkingDirectory,
        [string]$StdinText = $null
    )
    $psi = [System.Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = $Executable
    $psi.Arguments = ($Arguments | ForEach-Object { Quote-Arg $_ }) -join " "
    $psi.WorkingDirectory = $WorkingDirectory
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = ($null -ne $StdinText)
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = $Utf8NoBom
    $psi.StandardErrorEncoding = $Utf8NoBom

    $process = [System.Diagnostics.Process]::new()
    $process.StartInfo = $psi
    try {
        [void]$process.Start()
        if ($null -ne $StdinText) {
            $writer = [System.IO.StreamWriter]::new($process.StandardInput.BaseStream, $Utf8NoBom)
            $writer.Write($StdinText)
            $writer.Flush()
            $writer.Close()
        }
        $stdoutTask = $process.StandardOutput.ReadToEndAsync()
        $stderrTask = $process.StandardError.ReadToEndAsync()
        $process.WaitForExit()
        return [pscustomobject]@{
            ExitCode = $process.ExitCode
            Stdout   = $stdoutTask.GetAwaiter().GetResult()
            Stderr   = $stderrTask.GetAwaiter().GetResult()
        }
    } finally {
        $process.Dispose()
    }
}

function Read-PngDimensions {
    param([Parameter(Mandatory = $true)][string]$Path)
    $bytes = [System.IO.File]::ReadAllBytes($Path)
    $signature = @(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
    if ($bytes.Length -lt 24) {
        throw "Output PNG is truncated."
    }
    for ($i = 0; $i -lt 8; $i++) {
        if ($bytes[$i] -ne $signature[$i]) {
            throw "Output file does not have a valid PNG signature."
        }
    }
    $chunk = [System.Text.Encoding]::ASCII.GetString($bytes, 12, 4)
    if ($chunk -ne "IHDR") {
        throw "Output PNG is missing an IHDR header."
    }
    $width = ([uint32]$bytes[16] -shl 24) -bor ([uint32]$bytes[17] -shl 16) -bor ([uint32]$bytes[18] -shl 8) -bor [uint32]$bytes[19]
    $height = ([uint32]$bytes[20] -shl 24) -bor ([uint32]$bytes[21] -shl 16) -bor ([uint32]$bytes[22] -shl 8) -bor [uint32]$bytes[23]
    return [pscustomobject]@{ Width = [int]$width; Height = [int]$height }
}

function Test-PathOutsideRepo {
    param(
        [Parameter(Mandatory = $true)][string]$CandidatePath,
        [Parameter(Mandatory = $true)][string]$RepoRoot
    )
    $fullCandidate = [System.IO.Path]::GetFullPath($CandidatePath).TrimEnd('\', '/')
    $fullRepo = [System.IO.Path]::GetFullPath($RepoRoot).TrimEnd('\', '/')
    $repoPrefix = $fullRepo + [System.IO.Path]::DirectorySeparatorChar
    if ($fullCandidate.Equals($fullRepo, [System.StringComparison]::OrdinalIgnoreCase) -or
        $fullCandidate.StartsWith($repoPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Output directory must be outside the repository checkout."
    }
    $segments = $fullCandidate -split '[\\/]'
    if ($segments | Where-Object { $_.Equals(".recut-data", [System.StringComparison]::OrdinalIgnoreCase) }) {
        throw "Output directory must not use .recut-data."
    }
}

# 1. Locate repository root relative to this script (independent of current working directory).
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "../../..")).Path
$profilePath = Join-Path $repoRoot "ai/design-worker/flux3-int8-convrot-profile.json"
$prepareScript = Join-Path $repoRoot "ai/src/design-generation/prepare-baseline.ts"
$clientScript = Join-Path $repoRoot "ai/design-worker/client.py"

# 2. Validate prerequisites (never install dependencies automatically).
foreach ($requiredFile in @($profilePath, $prepareScript, $clientScript)) {
    if (-not (Test-Path -LiteralPath $requiredFile -PathType Leaf)) {
        throw "Required Design Generation file is missing: $requiredFile"
    }
}
$nodeCmd = Get-Command "node" -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $nodeCmd) {
    throw "Required prerequisite 'node' was not found on PATH."
}
$pythonCmd = Get-Command $Python -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $pythonCmd) {
    throw "Required prerequisite Python executable '$Python' was not found."
}

# Load expected pinned FLUX profile metadata.
$profileRaw = [System.IO.File]::ReadAllText($profilePath, $Utf8NoBom)
$profileDoc = $profileRaw | ConvertFrom-Json
$expectedProfileId = [string]$profileDoc.capabilities.id
$expectedRuntimeRevision = [string]$profileDoc.capabilities.runtimeRevision
$expectedModelDigest = [string]$profileDoc.capabilities.modelDigest
$expectedWorkflowDigest = [string]$profileDoc.capabilities.workflowDigest
$expectedWidth = [int]$profileDoc.capabilities.sizes[0].width
$expectedHeight = [int]$profileDoc.capabilities.sizes[0].height

# 3. Create a unique output directory outside the repository.
$baseOutputRoot = if ($OutputRoot) { $OutputRoot } else { [System.IO.Path]::GetTempPath() }
if (-not (Test-Path -LiteralPath $baseOutputRoot -PathType Container)) {
    throw "OutputRoot does not exist or is not a directory: $baseOutputRoot"
}
$runStamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$runId = [guid]::NewGuid().ToString("N").Substring(0, 12)
$runDir = Join-Path ([System.IO.Path]::GetFullPath($baseOutputRoot)) ("recut-flux3-hero-" + $runStamp + "-" + $runId)
Test-PathOutsideRepo -CandidatePath $runDir -RepoRoot $repoRoot
[void][System.IO.Directory]::CreateDirectory($runDir)

# 4. Prepare the Hero specification using the pinned profile and write UTF-8 without BOM.
$preparedPath = Join-Path $runDir "prepared.json"
$prepareResult = Invoke-Native -Executable $nodeCmd.Source `
    -Arguments @("--import", "tsx", $prepareScript, "--profile-stdin") `
    -WorkingDirectory $repoRoot `
    -StdinText $profileRaw
if ($prepareResult.ExitCode -ne 0) {
    if ($prepareResult.Stderr) {
        Write-Error $prepareResult.Stderr.Trim() -ErrorAction Continue
    }
    throw "Hero specification preparation failed with exit code $($prepareResult.ExitCode)."
}
$preparedText = $prepareResult.Stdout.Trim()
Write-Utf8NoBom -Path $preparedPath -Content ($preparedText + "`n")
$preparedDoc = $preparedText | ConvertFrom-Json
$heroSlot = $preparedDoc.slots | Where-Object { $_.spec.slotId -eq "hero" } | Select-Object -First 1
if (-not $heroSlot) {
    throw "Prepared baseline is missing the 'hero' slot."
}
if ($heroSlot.spec.modelProfileId -ne $expectedProfileId -or
    $heroSlot.spec.modelDigest -ne $expectedModelDigest -or
    $heroSlot.spec.workflowDigest -ne $expectedWorkflowDigest -or
    [int]$heroSlot.spec.inference.width -ne $expectedWidth -or
    [int]$heroSlot.spec.inference.height -ne $expectedHeight) {
    throw "Prepared Hero specification does not match the pinned FLUX profile digests or dimensions."
}

if ($PrepareOnly) {
    $summary = [ordered]@{
        mode           = "PREPARE_ONLY"
        outputDir      = $runDir
        preparedPath   = $preparedPath
        slotId         = "hero"
        profileId      = $expectedProfileId
        modelDigest    = $expectedModelDigest
        workflowDigest = $expectedWorkflowDigest
        width          = $expectedWidth
        height         = $expectedHeight
        seed           = [int]$heroSlot.spec.inference.seed
        referenceCount = @($heroSlot.references).Count
    }
    Write-Utf8NoBom -Path (Join-Path $runDir "smoke-summary.json") -Content (($summary | ConvertTo-Json -Depth 20) + "`n")
    Write-Output ($summary | ConvertTo-Json -Depth 20)
    exit 0
}

# Build client base arguments without overriding precedence unless -Url was explicitly supplied.
$clientBaseArgs = @("-B", $clientScript)
if ($Url -ne "") {
    $clientBaseArgs += @("--url", $Url)
}

# 5. Query authenticated Worker capabilities and verify pinned profile & digests.
$capsResult = Invoke-Native -Executable $pythonCmd.Source `
    -Arguments ($clientBaseArgs + @("capabilities")) `
    -WorkingDirectory $repoRoot
if ($capsResult.ExitCode -ne 0) {
    if ($capsResult.Stderr) {
        Write-Utf8NoBom -Path (Join-Path $runDir "capabilities-error.json") -Content ($capsResult.Stderr.Trim() + "`n")
        Write-Error $capsResult.Stderr.Trim() -ErrorAction Continue
    }
    throw "Worker capability check failed (exit code $($capsResult.ExitCode)). Output directory: $runDir"
}
$capsText = $capsResult.Stdout.Trim()
$capsPath = Join-Path $runDir "capabilities.json"
Write-Utf8NoBom -Path $capsPath -Content ($capsText + "`n")
$capsDoc = $capsText | ConvertFrom-Json

if ($capsDoc.protocol -ne "design-worker.v1" -or $capsDoc.ready -ne $true -or -not $capsDoc.workerEpoch) {
    throw "Worker is not ready or returned an unexpected protocol payload."
}
$matchedProfile = $capsDoc.profiles | Where-Object {
    $_.id -eq $expectedProfileId -and
    $_.runtimeRevision -eq $expectedRuntimeRevision -and
    $_.modelDigest -eq $expectedModelDigest -and
    $_.workflowDigest -eq $expectedWorkflowDigest
} | Select-Object -First 1
if (-not $matchedProfile) {
    throw "Live Worker capabilities do not match the pinned FLUX profile ($expectedProfileId) and digests."
}
$matchedSize = $matchedProfile.sizes | Where-Object {
    [int]$_.width -eq $expectedWidth -and [int]$_.height -eq $expectedHeight
} | Select-Object -First 1
if (-not $matchedSize) {
    throw "Live Worker profile does not support ${expectedWidth}x${expectedHeight}."
}

if ($CheckOnly) {
    $summary = [ordered]@{
        mode             = "CHECK_ONLY"
        outputDir        = $runDir
        preparedPath     = $preparedPath
        capabilitiesPath = $capsPath
        workerEpoch      = [string]$capsDoc.workerEpoch
        profileId        = $expectedProfileId
        runtimeRevision  = $expectedRuntimeRevision
        modelDigest      = $expectedModelDigest
        workflowDigest   = $expectedWorkflowDigest
    }
    Write-Utf8NoBom -Path (Join-Path $runDir "smoke-summary.json") -Content (($summary | ConvertTo-Json -Depth 20) + "`n")
    Write-Output ($summary | ConvertTo-Json -Depth 20)
    exit 0
}

# 6. Allocate a unique attempt ID and record identity BEFORE submission for safe reconciliation.
$attemptId = "flux3-hero-" + [guid]::NewGuid().ToString("N")
$workerEpoch = [string]$capsDoc.workerEpoch
$outputImagePath = Join-Path $runDir "hero.png"
$attemptRecord = [ordered]@{
    attemptId    = $attemptId
    workerEpoch  = $workerEpoch
    slotId       = "hero"
    preparedPath = $preparedPath
    outputPath   = $outputImagePath
    timeout      = $Timeout
    createdAt    = (Get-Date).ToUniversalTime().ToString("o")
}
Write-Utf8NoBom -Path (Join-Path $runDir "attempt.json") -Content (($attemptRecord | ConvertTo-Json -Depth 20) + "`n")

# 7. Submit the single Hero attempt via the standalone client (never auto-retry a second attempt).
$runArgs = $clientBaseArgs + @(
    "run",
    "--prepared", $preparedPath,
    "--slot", "hero",
    "--attempt", $attemptId,
    "--output", $outputImagePath,
    "--timeout", [string]$Timeout
)
$runResult = Invoke-Native -Executable $pythonCmd.Source `
    -Arguments $runArgs `
    -WorkingDirectory $repoRoot

if ($runResult.ExitCode -ne 0) {
    $errorReceiptPath = Join-Path $runDir "error-receipt.json"
    if ($runResult.Stderr) {
        Write-Utf8NoBom -Path $errorReceiptPath -Content ($runResult.Stderr.Trim() + "`n")
    }
    $failureSummary = [ordered]@{
        mode             = "SUBMISSION_FAILED_OR_AMBIGUOUS"
        outputDir        = $runDir
        attemptId        = $attemptId
        workerEpoch      = $workerEpoch
        preparedPath     = $preparedPath
        errorReceiptPath = if ($runResult.Stderr) { $errorReceiptPath } else { $null }
        reconcileCommand = "python -B ai/design-worker/client.py status --attempt $attemptId --epoch $workerEpoch"
    }
    Write-Utf8NoBom -Path (Join-Path $runDir "smoke-summary.json") -Content (($failureSummary | ConvertTo-Json -Depth 20) + "`n")
    if ($runResult.Stderr) {
        Write-Error $runResult.Stderr.Trim() -ErrorAction Continue
    }
    Write-Error ("Hero smoke run did not complete (exit code $($runResult.ExitCode)). Do NOT submit a second attempt before reconciling. " +
        "AttemptId=$attemptId WorkerEpoch=$workerEpoch OutputDir=$runDir " +
        "Inspect with: python -B ai/design-worker/client.py status --attempt $attemptId --epoch $workerEpoch") -ErrorAction Continue
    exit 1
}

# 8. Persist receipt and verify execution mode, dimensions, and SHA-256.
$receiptText = $runResult.Stdout.Trim()
$receiptPath = Join-Path $runDir "receipt.json"
Write-Utf8NoBom -Path $receiptPath -Content ($receiptText + "`n")
$receiptDoc = $receiptText | ConvertFrom-Json

if ($receiptDoc.mode -ne "REMOTE") {
    throw "Expected REMOTE execution mode but received '$($receiptDoc.mode)'. Output directory: $runDir"
}
if ([int]$receiptDoc.output.width -ne $expectedWidth -or [int]$receiptDoc.output.height -ne $expectedHeight) {
    throw "Receipt dimensions ($($receiptDoc.output.width)x$($receiptDoc.output.height)) did not match ${expectedWidth}x${expectedHeight}. Output directory: $runDir"
}
if (-not (Test-Path -LiteralPath $outputImagePath -PathType Leaf)) {
    throw "Expected output PNG was not written to $outputImagePath."
}
$pngDims = Read-PngDimensions -Path $outputImagePath
if ($pngDims.Width -ne $expectedWidth -or $pngDims.Height -ne $expectedHeight) {
    throw "Decoded PNG IHDR dimensions ($($pngDims.Width)x$($pngDims.Height)) did not match ${expectedWidth}x${expectedHeight}. Output directory: $runDir"
}
$actualSha = (Get-FileHash -Algorithm SHA256 -LiteralPath $outputImagePath).Hash.ToLowerInvariant()
if ($actualSha -ne [string]$receiptDoc.output.sha256) {
    throw "Output PNG SHA-256 mismatch against receipt. Output directory: $runDir"
}

$finalSummary = [ordered]@{
    mode             = "REMOTE"
    outputDir        = $runDir
    attemptId        = $attemptId
    workerEpoch      = $workerEpoch
    preparedPath     = $preparedPath
    capabilitiesPath = $capsPath
    receiptPath      = $receiptPath
    outputPath       = $outputImagePath
    sha256           = $actualSha
    width            = $pngDims.Width
    height           = $pngDims.Height
    profileId        = $expectedProfileId
    runtimeRevision  = [string]$receiptDoc.runtimeRevision
}
Write-Utf8NoBom -Path (Join-Path $runDir "smoke-summary.json") -Content (($finalSummary | ConvertTo-Json -Depth 20) + "`n")
Write-Output ($finalSummary | ConvertTo-Json -Depth 20)
exit 0
