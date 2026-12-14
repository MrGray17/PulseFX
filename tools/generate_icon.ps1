param([string]$Output='app/build/pulsefx.ico')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$images=@()
foreach($size in @(16,24,32,48,64,128,256)) {
    $bitmap=[Drawing.Bitmap]::new($size,$size)
    $graphics=[Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $graphics.ScaleTransform($size/256.0,$size/256.0)
        $shape=[Drawing.Drawing2D.GraphicsPath]::new()
        $shape.AddArc(8,8,80,80,180,90);$shape.AddArc(168,8,80,80,270,90)
        $shape.AddArc(168,168,80,80,0,90);$shape.AddArc(8,168,80,80,90,90);$shape.CloseFigure()
        $brush=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(20,20),[Drawing.Point]::new(235,235),[Drawing.Color]::FromArgb(166,120,255),[Drawing.Color]::FromArgb(54,98,245))
        $graphics.FillPath($brush,$shape);$brush.Dispose();$shape.Dispose()
        $pen=[Drawing.Pen]::new([Drawing.Color]::White,12)
        $pen.StartCap=[Drawing.Drawing2D.LineCap]::Round;$pen.EndCap=$pen.StartCap
        $heights=@(42,78,120,164,120,78,42)
        for($i=0;$i -lt 7;$i++){$x=50+$i*26;$half=$heights[$i]/2;$graphics.DrawLine($pen,[single]$x,[single](128-$half),[single]$x,[single](128+$half))}
        $pen.Dispose()
        $stream=[IO.MemoryStream]::new();$bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
        $images+=,@{Size=$size;Bytes=$stream.ToArray()};$stream.Dispose()
    } finally {$graphics.Dispose();$bitmap.Dispose()}
}
$file=[IO.File]::Create((Join-Path (Get-Location) $Output));$writer=[IO.BinaryWriter]::new($file)
try {
    $writer.Write([uint16]0);$writer.Write([uint16]1);$writer.Write([uint16]$images.Count)
    $offset=6+16*$images.Count
    foreach($entry in $images){
        $dimension=if($entry.Size -eq 256){0}else{$entry.Size}
        $writer.Write([byte]$dimension);$writer.Write([byte]$dimension);$writer.Write([byte]0);$writer.Write([byte]0)
        $writer.Write([uint16]1);$writer.Write([uint16]32);$writer.Write([uint32]$entry.Bytes.Length);$writer.Write([uint32]$offset)
        $offset+=$entry.Bytes.Length
    }
    foreach($entry in $images){$writer.Write([byte[]]$entry.Bytes)}
} finally {$writer.Dispose();$file.Dispose()}
