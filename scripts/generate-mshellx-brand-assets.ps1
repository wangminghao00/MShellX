Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

function Get-Color {
  param(
    [Parameter(Mandatory = $true)]
    [string] $Hex,
    [int] $Alpha = 255
  )

  $clean = $Hex.TrimStart("#")
  if ($clean.Length -ne 6) {
    throw "Invalid hex color: $Hex"
  }

  return [System.Drawing.Color]::FromArgb(
    $Alpha,
    [Convert]::ToInt32($clean.Substring(0, 2), 16),
    [Convert]::ToInt32($clean.Substring(2, 2), 16),
    [Convert]::ToInt32($clean.Substring(4, 2), 16)
  )
}

function Set-GraphicsQuality {
  param([System.Drawing.Graphics] $Graphics)

  $Graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $Graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $Graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $Graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
}

function New-RoundedRectPath {
  param(
    [single] $X,
    [single] $Y,
    [single] $Width,
    [single] $Height,
    [single] $Radius
  )

  $diameter = $Radius * 2
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath

  if ($Radius -le 0) {
    $path.AddRectangle([System.Drawing.RectangleF]::new($X, $Y, $Width, $Height))
    return $path
  }

  $arc = [System.Drawing.RectangleF]::new($X, $Y, $diameter, $diameter)
  $path.AddArc($arc, 180, 90)
  $arc.X = $X + $Width - $diameter
  $path.AddArc($arc, 270, 90)
  $arc.Y = $Y + $Height - $diameter
  $path.AddArc($arc, 0, 90)
  $arc.X = $X
  $path.AddArc($arc, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-GradientBrush {
  param(
    [System.Drawing.RectangleF] $Rect,
    [single] $Angle,
    [System.Drawing.Color[]] $Colors,
    [single[]] $Positions
  )

  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($Rect, $Colors[0], $Colors[$Colors.Length - 1], $Angle)
  $blend = New-Object System.Drawing.Drawing2D.ColorBlend
  $blend.Colors = $Colors
  $blend.Positions = $Positions
  $brush.InterpolationColors = $blend
  return $brush
}

function Add-Glow {
  param(
    [System.Drawing.Graphics] $Graphics,
    [single] $X,
    [single] $Y,
    [single] $Width,
    [single] $Height,
    [System.Drawing.Color] $CenterColor,
    [System.Drawing.Color] $EdgeColor
  )

  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddEllipse($X, $Y, $Width, $Height)

  $brush = New-Object System.Drawing.Drawing2D.PathGradientBrush($path)
  $brush.CenterColor = $CenterColor
  $brush.SurroundColors = [System.Drawing.Color[]] @($EdgeColor)
  $Graphics.FillPath($brush, $path)

  $brush.Dispose()
  $path.Dispose()
}

function Expand-StrokePath {
  param(
    [System.Drawing.Drawing2D.GraphicsPath] $Path,
    [single] $Width
  )

  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, $Width)
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

  $expanded = $Path.Clone()
  $expanded.Widen($pen)
  $pen.Dispose()
  return $expanded
}

function Get-FontFamily {
  param([string[]] $Candidates)

  foreach ($name in $Candidates) {
    try {
      return New-Object System.Drawing.FontFamily($name)
    } catch {
    }
  }

  return New-Object System.Drawing.FontFamily("Arial")
}

function Draw-TechBackdrop {
  param(
    [System.Drawing.Graphics] $Graphics,
    [System.Drawing.RectangleF] $Rect
  )

  $backgroundBrush = New-GradientBrush $Rect 32.0 `
    ([System.Drawing.Color[]] @(
      (Get-Color "#040914"),
      (Get-Color "#0B1730"),
      (Get-Color "#123860")
    )) `
    ([single[]] @(0.0, 0.56, 1.0))

  $Graphics.FillRectangle($backgroundBrush, $Rect)
  $backgroundBrush.Dispose()

  Add-Glow $Graphics ($Rect.X - $Rect.Width * 0.08) ($Rect.Y - $Rect.Height * 0.1) ($Rect.Width * 0.72) ($Rect.Height * 0.72) (Get-Color "#45D7FF" 90) (Get-Color "#45D7FF" 0)
  Add-Glow $Graphics ($Rect.Right - $Rect.Width * 0.56) ($Rect.Bottom - $Rect.Height * 0.48) ($Rect.Width * 0.6) ($Rect.Height * 0.54) (Get-Color "#FFB84B" 80) (Get-Color "#FFB84B" 0)
  Add-Glow $Graphics ($Rect.X + $Rect.Width * 0.28) ($Rect.Y + $Rect.Height * 0.24) ($Rect.Width * 0.5) ($Rect.Height * 0.44) (Get-Color "#7EF2D9" 34) (Get-Color "#7EF2D9" 0)

  $gridPen = New-Object System.Drawing.Pen((Get-Color "#9ADFFF" 22), [single]1.0)
  for ($i = 0; $i -le 8; $i++) {
    $x = $Rect.X + ($Rect.Width / 8 * $i)
    $Graphics.DrawLine($gridPen, $x, $Rect.Y, $x, $Rect.Bottom)
  }

  for ($i = 0; $i -le 8; $i++) {
    $y = $Rect.Y + ($Rect.Height / 8 * $i)
    $Graphics.DrawLine($gridPen, $Rect.X, $y, $Rect.Right, $y)
  }
  $gridPen.Dispose()

  $ringPen = New-Object System.Drawing.Pen((Get-Color "#FFFFFF" 26), [single]2.0)
  $ringPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $Graphics.DrawArc($ringPen, $Rect.X + $Rect.Width * 0.1, $Rect.Y + $Rect.Height * 0.06, $Rect.Width * 0.8, $Rect.Height * 0.8, 210, 144)
  $Graphics.DrawArc($ringPen, $Rect.X + $Rect.Width * 0.24, $Rect.Y + $Rect.Height * 0.18, $Rect.Width * 0.56, $Rect.Height * 0.56, 18, 122)
  $ringPen.Dispose()

  $linePen = New-Object System.Drawing.Pen((Get-Color "#45D7FF" 70), [single]2.2)
  $Graphics.DrawLine($linePen, $Rect.X + $Rect.Width * 0.14, $Rect.Bottom - $Rect.Height * 0.12, $Rect.Right - $Rect.Width * 0.18, $Rect.Bottom - $Rect.Height * 0.12)
  $linePen.Dispose()
}

function Draw-MShellXMark {
  param(
    [System.Drawing.Graphics] $Graphics,
    [System.Drawing.RectangleF] $Bounds
  )

  Add-Glow $Graphics ($Bounds.X - $Bounds.Width * 0.04) ($Bounds.Y + $Bounds.Height * 0.04) ($Bounds.Width * 0.72) ($Bounds.Height * 0.76) (Get-Color "#45D7FF" 90) (Get-Color "#45D7FF" 0)
  Add-Glow $Graphics ($Bounds.X + $Bounds.Width * 0.42) ($Bounds.Y) ($Bounds.Width * 0.42) ($Bounds.Height * 0.42) (Get-Color "#FFB84B" 110) (Get-Color "#FFB84B" 0)

  $mPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $mPath.AddLines([System.Drawing.PointF[]] @(
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.2, $Bounds.Y + $Bounds.Height * 0.8)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.2, $Bounds.Y + $Bounds.Height * 0.22)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.5, $Bounds.Y + $Bounds.Height * 0.56)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.8, $Bounds.Y + $Bounds.Height * 0.22)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.8, $Bounds.Y + $Bounds.Height * 0.8))
    ))

  $mShadow = New-Object System.Drawing.Drawing2D.GraphicsPath
  $mShadow.AddLines([System.Drawing.PointF[]] @(
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.22, $Bounds.Y + $Bounds.Height * 0.83)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.22, $Bounds.Y + $Bounds.Height * 0.25)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.52, $Bounds.Y + $Bounds.Height * 0.59)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.82, $Bounds.Y + $Bounds.Height * 0.25)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.82, $Bounds.Y + $Bounds.Height * 0.83))
    ))

  $mShadowStroke = Expand-StrokePath $mShadow ([single]($Bounds.Width * 0.14))
  $Graphics.FillPath((New-Object System.Drawing.SolidBrush((Get-Color "#01040B" 140))), $mShadowStroke)

  $mStroke = Expand-StrokePath $mPath ([single]($Bounds.Width * 0.14))
  $mBrush = New-GradientBrush $Bounds 90.0 `
    ([System.Drawing.Color[]] @(
      (Get-Color "#94F4FF"),
      (Get-Color "#47DBFF"),
      (Get-Color "#1CB2F2")
    )) `
    ([single[]] @(0.0, 0.52, 1.0))
  $Graphics.FillPath($mBrush, $mStroke)
  $mBrush.Dispose()

  $mHighlightPen = New-Object System.Drawing.Pen((Get-Color "#FFFFFF" 90), [single]($Bounds.Width * 0.016))
  $mHighlightPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $mHighlightPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $mHighlightPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $Graphics.DrawLines($mHighlightPen, [System.Drawing.PointF[]] @(
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.23, $Bounds.Y + $Bounds.Height * 0.31)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.5, $Bounds.Y + $Bounds.Height * 0.61)),
      ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.77, $Bounds.Y + $Bounds.Height * 0.31))
    ))
  $mHighlightPen.Dispose()

  foreach ($segment in @(
      @(
        ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.61, $Bounds.Y + $Bounds.Height * 0.18)),
        ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.86, $Bounds.Y + $Bounds.Height * 0.43))
      ),
      @(
        ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.86, $Bounds.Y + $Bounds.Height * 0.18)),
        ([System.Drawing.PointF]::new($Bounds.X + $Bounds.Width * 0.61, $Bounds.Y + $Bounds.Height * 0.43))
      )
    )) {
    $xPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $xPath.AddLines([System.Drawing.PointF[]] $segment)
    $xStroke = Expand-StrokePath $xPath ([single]($Bounds.Width * 0.074))
    $xBrush = New-GradientBrush $Bounds 45.0 `
      ([System.Drawing.Color[]] @(
        (Get-Color "#FFE59A"),
        (Get-Color "#FFBF54"),
        (Get-Color "#F49534")
      )) `
      ([single[]] @(0.0, 0.55, 1.0))
    $Graphics.FillPath($xBrush, $xStroke)
    $xBrush.Dispose()
    $xStroke.Dispose()
    $xPath.Dispose()
  }

  $promptRect = [System.Drawing.RectangleF]::new($Bounds.X + $Bounds.Width * 0.54, $Bounds.Y + $Bounds.Height * 0.71, $Bounds.Width * 0.22, $Bounds.Height * 0.075)
  $promptPath = New-RoundedRectPath $promptRect.X $promptRect.Y $promptRect.Width $promptRect.Height ([single]($Bounds.Height * 0.026))
  $promptBrush = New-GradientBrush $promptRect 0.0 `
    ([System.Drawing.Color[]] @(
      (Get-Color "#FFFFFF" 240),
      (Get-Color "#A2ECFF" 240)
    )) `
    ([single[]] @(0.0, 1.0))
  $Graphics.FillPath($promptBrush, $promptPath)

  $cursorRect = [System.Drawing.RectangleF]::new($promptRect.Right - $promptRect.Width * 0.16, $promptRect.Y + $promptRect.Height * 0.14, $promptRect.Width * 0.12, $promptRect.Height * 0.72)
  $Graphics.FillRectangle((New-Object System.Drawing.SolidBrush((Get-Color "#0A1732"))), $cursorRect)

  $promptBrush.Dispose()
  $promptPath.Dispose()
  $mPath.Dispose()
  $mShadow.Dispose()
  $mStroke.Dispose()
  $mShadowStroke.Dispose()
}

function Draw-Wordmark {
  param(
    [System.Drawing.Graphics] $Graphics,
    [single] $X,
    [single] $Y,
    [single] $Size,
    [bool] $DrawTagline,
    [string] $Tagline
  )

  $titleFamily = Get-FontFamily @("Bahnschrift", "Segoe UI", "Arial")
  $tagFamily = Get-FontFamily @("Segoe UI", "Arial")
  $titleStyle = [System.Drawing.FontStyle]::Bold

  $titleFont = New-Object System.Drawing.Font($titleFamily, $Size, $titleStyle, [System.Drawing.GraphicsUnit]::Pixel)
  $tagFont = New-Object System.Drawing.Font($tagFamily, ($Size * 0.22), [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)

  $shadowBrush = New-Object System.Drawing.SolidBrush((Get-Color "#02050E" 150))
  $mainBrush = New-Object System.Drawing.SolidBrush((Get-Color "#F5FBFF"))
  $accentBrush = New-Object System.Drawing.SolidBrush((Get-Color "#FFBF54"))
  $tagBrush = New-Object System.Drawing.SolidBrush((Get-Color "#A8DEFF" 220))
  $format = [System.Drawing.StringFormat]::GenericTypographic

  $Graphics.DrawString("MShell", $titleFont, $shadowBrush, $X + 4, $Y + 4, $format)
  $Graphics.DrawString("MShell", $titleFont, $mainBrush, $X, $Y, $format)
  $shellSize = $Graphics.MeasureString("MShell", $titleFont, 4096, $format)
  $Graphics.DrawString("X", $titleFont, $shadowBrush, $X + $shellSize.Width + 4, $Y + 4, $format)
  $Graphics.DrawString("X", $titleFont, $accentBrush, $X + $shellSize.Width, $Y, $format)

  if ($DrawTagline) {
    $tagY = $Y + $Size * 0.92
    $Graphics.DrawString($Tagline, $tagFont, $tagBrush, $X + 2, $tagY, $format)

    $linePen = New-Object System.Drawing.Pen((Get-Color "#45D7FF" 180), [single]($Size * 0.028))
    $lineStart = $X + 2
    $lineEnd = $X + [Math]::Min(420.0, ($shellSize.Width + $Size * 1.05))
    $Graphics.DrawLine($linePen, $lineStart, $tagY + $Size * 0.34, $lineEnd, $tagY + $Size * 0.34)
    $linePen.Dispose()
  }

  $shadowBrush.Dispose()
  $mainBrush.Dispose()
  $accentBrush.Dispose()
  $tagBrush.Dispose()
  $titleFont.Dispose()
  $tagFont.Dispose()
}

function Save-PngBitmap {
  param(
    [string] $Path,
    [int] $Width,
    [int] $Height,
    [scriptblock] $Draw
  )

  $bitmap = New-Object System.Drawing.Bitmap($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  Set-GraphicsQuality $graphics
  $graphics.Clear([System.Drawing.Color]::Transparent)
  & $Draw $graphics
  $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $graphics.Dispose()
  $bitmap.Dispose()
}

function Save-BmpBitmap {
  param(
    [string] $Path,
    [int] $Width,
    [int] $Height,
    [scriptblock] $Draw
  )

  $bitmap = New-Object System.Drawing.Bitmap($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  Set-GraphicsQuality $graphics
  $graphics.Clear((Get-Color "#08101E"))
  & $Draw $graphics
  $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Bmp)
  $graphics.Dispose()
  $bitmap.Dispose()
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$srcTauri = Join-Path $repoRoot "src-tauri"
$brandingDir = Join-Path $srcTauri "branding"
$windowsNsisDir = Join-Path $srcTauri "windows\nsis"
$iconsDir = Join-Path $srcTauri "icons"

foreach ($directory in @($brandingDir, $windowsNsisDir, $iconsDir)) {
  if (-not (Test-Path $directory)) {
    New-Item -ItemType Directory -Path $directory | Out-Null
  }
}

$iconSourcePath = Join-Path $brandingDir "mshellx-icon-source-1024.png"
$logoPath = Join-Path $brandingDir "mshellx-logo-wordmark.png"
$headerPath = Join-Path $windowsNsisDir "installer-header.bmp"
$sidebarPath = Join-Path $windowsNsisDir "installer-sidebar.bmp"
$iconArchivePath = Join-Path $iconsDir "icon-1024.png"

Save-PngBitmap $iconSourcePath 1024 1024 {
  param($g)

  $cardBounds = [System.Drawing.RectangleF]::new(96, 96, 832, 832)
  $shadowPath = New-RoundedRectPath 122 126 832 832 216
  $shadowBrush = New-Object System.Drawing.SolidBrush((Get-Color "#01040B" 120))
  $g.FillPath($shadowBrush, $shadowPath)
  $shadowBrush.Dispose()
  $shadowPath.Dispose()

  $cardPath = New-RoundedRectPath $cardBounds.X $cardBounds.Y $cardBounds.Width $cardBounds.Height 216
  $g.SetClip($cardPath)
  Draw-TechBackdrop $g $cardBounds
  $g.ResetClip()

  $borderPen = New-Object System.Drawing.Pen((Get-Color "#D7F6FF" 54), [single]3.0)
  $g.DrawPath($borderPen, $cardPath)
  $borderPen.Dispose()

  Draw-MShellXMark $g ([System.Drawing.RectangleF]::new(186, 164, 652, 652))
  $cardPath.Dispose()
}

Save-PngBitmap $logoPath 1600 480 {
  param($g)

  Draw-MShellXMark $g ([System.Drawing.RectangleF]::new(48, 68, 296, 296))
  Draw-Wordmark $g 386 108 148 $true "REMOTE WORKSPACE FOR TERMINAL, TRANSFER AND OPS"
}

Save-BmpBitmap $headerPath 150 57 {
  param($g)

  $headerRect = [System.Drawing.RectangleF]::new(0, 0, 150, 57)
  Draw-TechBackdrop $g $headerRect

  $overlayBrush = New-Object System.Drawing.SolidBrush((Get-Color "#06101F" 164))
  $g.FillRectangle($overlayBrush, 0, 0, 150, 57)
  $overlayBrush.Dispose()

  $iconPath = New-RoundedRectPath 9 10 36 36 10
  $iconBrush = New-GradientBrush ([System.Drawing.RectangleF]::new(9, 10, 36, 36)) 38.0 `
    ([System.Drawing.Color[]] @(
      (Get-Color "#0A1730"),
      (Get-Color "#123860")
    )) `
    ([single[]] @(0.0, 1.0))
  $g.FillPath($iconBrush, $iconPath)
  $iconBrush.Dispose()
  $g.SetClip($iconPath)
  Draw-TechBackdrop $g ([System.Drawing.RectangleF]::new(9, 10, 36, 36))
  $g.ResetClip()
  $iconBorder = New-Object System.Drawing.Pen((Get-Color "#D4F6FF" 60), [single]1.0)
  $g.DrawPath($iconBorder, $iconPath)
  $iconBorder.Dispose()
  Draw-MShellXMark $g ([System.Drawing.RectangleF]::new(12, 12, 30, 30))
  $iconPath.Dispose()

  $titleFamily = Get-FontFamily @("Bahnschrift", "Segoe UI", "Arial")
  $titleFont = New-Object System.Drawing.Font($titleFamily, 17, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $smallFont = New-Object System.Drawing.Font((Get-FontFamily @("Segoe UI", "Arial")), 7.2, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $whiteBrush = New-Object System.Drawing.SolidBrush((Get-Color "#F4FBFF"))
  $accentBrush = New-Object System.Drawing.SolidBrush((Get-Color "#FFBF54"))
  $mutedBrush = New-Object System.Drawing.SolidBrush((Get-Color "#ACDCFF" 196))
  $format = [System.Drawing.StringFormat]::GenericTypographic

  $g.DrawString("MShell", $titleFont, $whiteBrush, 52, 9, $format)
  $measure = $g.MeasureString("MShell", $titleFont, 1024, $format)
  $g.DrawString("X", $titleFont, $accentBrush, 52 + $measure.Width, 9, $format)
  $g.DrawString("Windows Installer", $smallFont, $mutedBrush, 53, 31, $format)

  $accentPen = New-Object System.Drawing.Pen((Get-Color "#45D7FF" 220), [single]1.2)
  $g.DrawLine($accentPen, 53, 47, 137, 47)
  $accentPen.Dispose()

  $titleFont.Dispose()
  $smallFont.Dispose()
  $whiteBrush.Dispose()
  $accentBrush.Dispose()
  $mutedBrush.Dispose()
}

Save-BmpBitmap $sidebarPath 164 314 {
  param($g)

  $sidebarRect = [System.Drawing.RectangleF]::new(0, 0, 164, 314)
  Draw-TechBackdrop $g $sidebarRect

  $panelBrush = New-Object System.Drawing.SolidBrush((Get-Color "#05101C" 158))
  $g.FillRectangle($panelBrush, 0, 0, 164, 314)
  $panelBrush.Dispose()

  Add-Glow $g -36 178 180 152 (Get-Color "#45D7FF" 48) (Get-Color "#45D7FF" 0)
  Add-Glow $g 72 8 118 118 (Get-Color "#FFB84B" 66) (Get-Color "#FFB84B" 0)

  $heroPath = New-RoundedRectPath 22 28 120 120 30
  $heroBrush = New-GradientBrush ([System.Drawing.RectangleF]::new(22, 28, 120, 120)) 35.0 `
    ([System.Drawing.Color[]] @(
      (Get-Color "#091427"),
      (Get-Color "#102B49")
    )) `
    ([single[]] @(0.0, 1.0))
  $g.FillPath($heroBrush, $heroPath)
  $heroBrush.Dispose()
  $g.SetClip($heroPath)
  Draw-TechBackdrop $g ([System.Drawing.RectangleF]::new(22, 28, 120, 120))
  $g.ResetClip()
  $heroBorder = New-Object System.Drawing.Pen((Get-Color "#D7F6FF" 60), [single]1.6)
  $g.DrawPath($heroBorder, $heroPath)
  $heroBorder.Dispose()
  Draw-MShellXMark $g ([System.Drawing.RectangleF]::new(36, 40, 92, 92))
  $heroPath.Dispose()

  Draw-Wordmark $g 24 172 34 $true "TERMINAL  SFTP  MONITOR  AI"

  $copyFamily = Get-FontFamily @("Segoe UI", "Arial")
  $copyFont = New-Object System.Drawing.Font($copyFamily, 10.2, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $copyBrush = New-Object System.Drawing.SolidBrush((Get-Color "#D8EEFF" 218))
  $format = [System.Drawing.StringFormat]::GenericTypographic
  $copy = "Install a focused remote workspace with sharp visuals, fast sessions and branded polish."
  $g.DrawString($copy, $copyFont, $copyBrush, ([System.Drawing.RectangleF]::new(24, 232, 116, 56)), $format)
  $copyFont.Dispose()
  $copyBrush.Dispose()
}

Copy-Item $iconSourcePath $iconArchivePath -Force

Push-Location $repoRoot
try {
  & pnpm tauri icon $iconSourcePath -o $iconsDir
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to regenerate the Tauri icon set."
  }
} finally {
  Pop-Location
}

Write-Output "Generated MShellX brand assets:"
Write-Output " - $iconSourcePath"
Write-Output " - $logoPath"
Write-Output " - $headerPath"
Write-Output " - $sidebarPath"
Write-Output " - $iconArchivePath"
