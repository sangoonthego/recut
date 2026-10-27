# Historical illustration authoring only. The user-selected real photo is not generated here.
# The checked-in PNG is authoritative. Font/GDI+ differences can change rerendered bytes.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$assetDirectory = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'fixtures/generation-context-v1/serum-minimal/assets'))
[IO.Directory]::CreateDirectory($assetDirectory) | Out-Null
$assetPath = Join-Path $assetDirectory 'product-hero.png'
if ([IO.File]::Exists($assetPath)) { throw 'Refusing to overwrite the user-selected Golden Fixture hero.' }
$bitmap = [Drawing.Bitmap]::new(768, 1024, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
$graphics = [Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$graphics.Clear([Drawing.Color]::Transparent)
function RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$radius) {
    $path = [Drawing.Drawing2D.GraphicsPath]::new()
    $diameter = $radius * 2
    $path.AddArc($x, $y, $diameter, $diameter, 180, 90)
    $path.AddArc($x + $w - $diameter, $y, $diameter, $diameter, 270, 90)
    $path.AddArc($x + $w - $diameter, $y + $h - $diameter, $diameter, $diameter, 0, 90)
    $path.AddArc($x, $y + $h - $diameter, $diameter, $diameter, 90, 90)
    $path.CloseFigure()
    return $path
}
function RoundedFill($x, $y, $w, $h, $radius, $first, $last, $outline) {
    $path = RoundedPath $x $y $w $h $radius
    $brush = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new($x, $y), [Drawing.Point]::new($x + $w, $y), [Drawing.ColorTranslator]::FromHtml($first), [Drawing.ColorTranslator]::FromHtml($last))
    $pen = [Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml($outline), 2)
    try { $graphics.FillPath($brush, $path); $graphics.DrawPath($pen, $path) }
    finally { $path.Dispose(); $brush.Dispose(); $pen.Dispose() }
}
function LabelText([string]$text, [single]$top, [single]$size, [Drawing.FontStyle]$style) {
    $font = [Drawing.Font]::new('Segoe UI', $size, $style, [Drawing.GraphicsUnit]::Pixel)
    $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#352044'))
    $format = [Drawing.StringFormat]::new()
    $format.Alignment = [Drawing.StringAlignment]::Center
    try { $graphics.DrawString($text, $font, $brush, [Drawing.RectangleF]::new(250, $top, 268, 70), $format) }
    finally { $font.Dispose(); $brush.Dispose(); $format.Dispose() }
}
try {
    $shadow = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(28, 40, 19, 57))
    try { $graphics.FillEllipse($shadow, 211, 882, 346, 30) } finally { $shadow.Dispose() }
    RoundedFill 287 112 194 230 74 '#FCFAF6' '#D8D1E1' '#C8BED2'
    RoundedFill 255 302 258 72 16 '#432354' '#271332' '#271332'
    RoundedFill 222 358 324 530 48 '#AD8BD1' '#593479' '#482660'
    $highlight = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(58, 255, 255, 255))
    $highlightPath = RoundedPath 245 395 23 115 11
    try { $graphics.FillPath($highlight, $highlightPath) } finally { $highlight.Dispose(); $highlightPath.Dispose() }
    RoundedFill 250 530 268 234 16 '#FAF4E9' '#F0E5D3' '#D2BE9D'
    LabelText 'MOC' 551 49 ([Drawing.FontStyle]::Bold)
    LabelText 'HYDRATING' 627 19 ([Drawing.FontStyle]::Regular)
    LabelText 'SERUM' 658 29 ([Drawing.FontStyle]::Regular)
    LabelText 'RESEARCH FIXTURE' 719 11 ([Drawing.FontStyle]::Regular)
    $bitmap.Save($assetPath, [Drawing.Imaging.ImageFormat]::Png)
    Write-Output "Original synthetic serum illustration saved: $assetPath (768x1024 RGBA PNG)."
} finally { $graphics.Dispose(); $bitmap.Dispose() }
