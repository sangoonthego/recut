param(
  [string]$ProjectId = 'tiny-pond-22967474',
  [string]$BranchName = 'perf-load-test',
  [string]$OutputRoot = 'artifacts/performance/chapter-5-3-2',
  [int]$PoolMax = 20,
  [int]$CooldownSeconds = 15
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $repoRoot

$outAbs = Join-Path $repoRoot $OutputRoot
New-Item -ItemType Directory -Force -Path $outAbs | Out-Null

Write-Host '==========================================================================' -ForegroundColor Cyan
Write-Host ' ReCut API Performance Benchmark Suite (RECUT-PERF-03 — Neon Test Branch)' -ForegroundColor Cyan
Write-Host '==========================================================================' -ForegroundColor Cyan
Write-Host " Project   : $ProjectId"
Write-Host " Branch    : $BranchName (dedicated child of shared-dev)"
Write-Host " Pool Max  : $PoolMax | Mode: Mock AI / Mock Worker (No GPU)"
Write-Host " Evidence  : $OutputRoot"
Write-Host ''

# Retrieve pooled connection string securely in memory (never printed or written to .env)
$conn = (neon connection-string $BranchName --project-id $ProjectId --pooled --extended=false).Trim()
if (-not $conn -or $conn -notmatch '^postgres') {
  throw 'Failed to retrieve Neon pooled connection string.'
}
$env:RECUT_PERF_DATABASE_URL = $conn

# 1. SMOKE test first
Write-Host '>>> [1/5] Running SMOKE (1 VU, 5s) on dedicated Neon branch...' -ForegroundColor Yellow
$smokeDir = Join-Path $outAbs 'SMOKE'
node --import tsx scripts/performance/run-api-load-benchmark.mts --mode smoke --scenario SMOKE --target neon-branch --pool-max $PoolMax --dashboard true --output-dir $smokeDir
$smokeExit = $LASTEXITCODE
if ($smokeExit -ne 0) {
  @{ status = 'SMOKE_FAILED'; smokeExit = $smokeExit; finishedAt = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content (Join-Path $outAbs '.suite-done.json')
  throw "SMOKE test failed with exit code $smokeExit. Aborting full benchmark."
}
Write-Host '>>> SMOKE PASSED. Waiting 5s before PT-01...' -ForegroundColor Green
Start-Sleep -Seconds 5

# 2. Sequential Official Scenarios PT-01..PT-04
$scenarios = @('PT-01', 'PT-02', 'PT-03', 'PT-04')
$results = @()
for ($i = 0; $i -lt $scenarios.Count; $i++) {
  $sc = $scenarios[$i]
  $stepNum = $i + 2
  Write-Host ''
  Write-Host ">>> [$stepNum/5] Running $sc (60s steady-state, Neon $BranchName)..." -ForegroundColor Yellow
  $scDir = Join-Path $outAbs $sc
  node --import tsx scripts/performance/run-api-load-benchmark.mts --mode run --scenario $sc --target neon-branch --pool-max $PoolMax --dashboard true --output-dir $scDir
  $rc = $LASTEXITCODE
  $results += [pscustomobject]@{ Scenario = $sc; ExitCode = $rc }
  if ($i -lt ($scenarios.Count - 1)) {
    Write-Host ">>> Cooldown ${CooldownSeconds}s before $($scenarios[$i + 1])..." -ForegroundColor DarkGray
    Start-Sleep -Seconds $CooldownSeconds
  }
}

# Clear secret from session env immediately after k6 finishes
Remove-Item Env:RECUT_PERF_DATABASE_URL -ErrorAction SilentlyContinue

# 3. Generate Consolidated Dashboard + CSV + Table 5.9 Markdown
Write-Host ''
Write-Host '>>> Building consolidated dark Grafana-style dashboard & Table 5.9 report...' -ForegroundColor Cyan
node --import tsx scripts/performance/build-benchmark-dashboard.mts $OutputRoot

# 4. Print clean screenshot-ready Consolidated Table (Figure 5.3)
$meta = Get-Content (Join-Path $outAbs 'environment-metadata.json') -Raw | ConvertFrom-Json
Write-Host ''
Write-Host '===============================================================================================' -ForegroundColor Cyan
Write-Host ' CONSOLIDATED BENCHMARK RESULTS — TABLE 5.9 (Neon perf-load-test, poolMax=20, Mock AI/Worker)' -ForegroundColor Cyan
Write-Host '===============================================================================================' -ForegroundColor Cyan
$tableRows = $meta.scenarios | ForEach-Object {
  [pscustomobject]@{
    Scenario  = $_.id
    VUs       = $_.vus
    HttpReqs  = $_.httpReqs
    BizOps    = $_.businessReqs
    'Avg(ms)' = [math]::Round($_.businessAvgMs, 2)
    'p95(ms)' = [math]::Round($_.businessP95Ms, 2)
    'p99(ms)' = [math]::Round($_.businessP99Ms, 2)
    'Req/s'   = [math]::Round($_.httpRps, 2)
    'Err(%)'  = [math]::Round($_.businessErrorPct, 2)
    Status    = $_.status
  }
}
$tableRows | Format-Table -AutoSize
Write-Host ("Total HTTP Requests : {0} (Success: {1}, Failed: {2}, Error: {3:N2}%)" -f $meta.totals.totalHttpReqs, $meta.totals.totalHttpSucceeded, $meta.totals.totalHttpFailed, $meta.totals.overallHttpErrorPct)
Write-Host ("Total Business Ops  : {0} (Success: {1}, Failed: {2}, Error: {3:N2}%)" -f $meta.totals.totalBizReqs, $meta.totals.totalBizSucceeded, $meta.totals.totalBizFailed, $meta.totals.overallBizErrorPct)
Write-Host ("Scenarios Passed    : {0}/{1}" -f $meta.totals.passedCount, $meta.scenarios.Count)
Write-Host ''
Write-Host '[SCREENSHOT READY] Figure 5.3 — k6 Benchmark Execution Results' -ForegroundColor Green

# 5. Open Consolidated Dashboard in default browser (Figure 5.4)
$dashPath = Join-Path $outAbs 'consolidated-dashboard.html'
try {
  Start-Process $dashPath
} catch {
  Write-Host "Note: Could not auto-launch browser from this session: $($_.Exception.Message)" -ForegroundColor Yellow
}
Write-Host '[SCREENSHOT READY] Figure 5.4 — Performance Monitoring Dashboard' -ForegroundColor Green
Write-Host "Dashboard opened: $dashPath"
Write-Host 'Leave this terminal and browser window open for screenshots.' -ForegroundColor DarkGray

@{
  status = 'COMPLETED'
  finishedAt = (Get-Date).ToString('o')
  results = $results
  dashboard = $dashPath
} | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $outAbs '.suite-done.json')
