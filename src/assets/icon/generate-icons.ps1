Add-Type -AssemblyName System.Drawing
$srcPath = Join-Path $PSScriptRoot "logo.jpg"
if (-not (Test-Path $srcPath)) {
  Write-Error "Source logo not found at $srcPath"
  exit 1
}
$img = [System.Drawing.Image]::FromFile($srcPath)
$sizes = @(72,96,128,144,152,192,384,512)
foreach ($size in $sizes) {
  $bitmap = New-Object System.Drawing.Bitmap $size,$size
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.DrawImage($img,0,0,$size,$size)
  $outPath = Join-Path $PSScriptRoot "icon-$size.png"
  $bitmap.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
  $graphics.Dispose()
  Write-Host "Generated $outPath"
}
# Also generate favicon.png (96x96)
$faviconSize = 96
$bitmap = New-Object System.Drawing.Bitmap $faviconSize,$faviconSize
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$graphics.DrawImage($img,0,0,$faviconSize,$faviconSize)
$faviconPath = Join-Path $PSScriptRoot "favicon.png"
$bitmap.Save($faviconPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bitmap.Dispose()
$graphics.Dispose()
Write-Host "Generated favicon.png"
$img.Dispose()

