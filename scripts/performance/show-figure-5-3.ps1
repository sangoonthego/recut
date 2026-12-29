$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$outAbs = Join-Path $repoRoot 'artifacts\performance\chapter-5-3-2'
$meta = Get-Content (Join-Path $outAbs 'environment-metadata.json') -Raw | ConvertFrom-Json

Write-Host '===============================================================================================' -ForegroundColor Cyan
Write-Host ' ReCut API Performance Benchmark — Native k6 Summary & Table 5.9 (RECUT-PERF-03)' -ForegroundColor Cyan
Write-Host ' Target: Neon PostgreSQL perf-load-test (ep-crimson-firefly-b34txad5, ap-southeast-1, pool=20)' -ForegroundColor Cyan
Write-Host '===============================================================================================' -ForegroundColor Cyan
Write-Host ''
Write-Host '--- Native k6 Output Excerpt (PT-04: 20 VUs, 60s steady-state) ---' -ForegroundColor Yellow
$pt4Log = Get-Content (Join-Path $outAbs 'PT-04\k6-stdout.log') -Raw
$idx = $pt4Log.IndexOf('THRESHOLDS')
if ($idx -gt 0) {
  Write-Host $pt4Log.Substring([Math]::Max(0, $idx - 4))
} else {
  Write-Host $pt4Log
}

Write-Host '===============================================================================================' -ForegroundColor Cyan
Write-Host ' CONSOLIDATED BENCHMARK RESULTS — TABLE 5.9 (PT-01 to PT-04)' -ForegroundColor Cyan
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
    'Err(%)'  = ('{0:N2}%' -f $_.businessErrorPct)
    Status    = $_.status
  }
}
$tableRows | Format-Table -AutoSize
Write-Host ("Total HTTP Requests : {0} (Success: {1}, Failed: {2}, Error: {3:N2}%)" -f $meta.totals.totalHttpReqs, $meta.totals.totalHttpSucceeded, $meta.totals.totalHttpFailed, $meta.totals.overallHttpErrorPct)
Write-Host ("Total Business Ops  : {0} (Success: {1}, Failed: {2}, Error: {3:N2}%)" -f $meta.totals.totalBizReqs, $meta.totals.totalBizSucceeded, $meta.totals.totalBizFailed, $meta.totals.overallBizErrorPct)
Write-Host ("Scenarios Passed    : {0}/{1}" -f $meta.totals.passedCount, $meta.scenarios.Count)
Write-Host ''
Write-Host '[SCREENSHOT READY] Figure 5.3 — k6 Benchmark Execution Results' -ForegroundColor Green
Write-Host '[SCREENSHOT READY] Figure 5.4 — Performance Monitoring Dashboard' -ForegroundColor Green
