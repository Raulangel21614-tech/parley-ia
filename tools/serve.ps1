# Servidor estático mínimo para probar la PWA en local (sin Node ni Python).
# Uso: powershell -ExecutionPolicy Bypass -File tools\serve.ps1 [-Port 8765]
# Prueba de extremo a extremo con la base de datos local de pruebas (backend/tests/fake_supabase.py):
#      powershell -ExecutionPolicy Bypass -File tools\serve.ps1 -Port 8766 -TestBackend http://127.0.0.1:54321
#      (solo en memoria: sirve un config.js de prueba y permite esa dirección en la CSP; no modifica ningún fichero)
param([int]$Port = 8765, [string]$TestBackend = "")
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\web")).Path
$types = @{ ".html"="text/html; charset=utf-8"; ".js"="text/javascript; charset=utf-8"; ".css"="text/css; charset=utf-8";
  ".json"="application/json"; ".webmanifest"="application/manifest+json"; ".svg"="image/svg+xml"; ".png"="image/png"; ".ico"="image/x-icon" }
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$Port/")
$l.Start()
Write-Host "Sirviendo $root en http://localhost:$Port/ $(if ($TestBackend) { "(backend de PRUEBA: $TestBackend)" })"
while ($l.IsListening) {
  $ctx = $l.GetContext()
  $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
  if ($path -eq "") { $path = "index.html" }
  $file = [IO.Path]::GetFullPath((Join-Path $root $path))
  if (-not $file.StartsWith($root) -or -not (Test-Path $file -PathType Leaf)) {
    $ctx.Response.StatusCode = 404
  } else {
    $bytes = [IO.File]::ReadAllBytes($file)
    if ($TestBackend -and $path -eq "config.js") {
      $bytes = [Text.Encoding]::UTF8.GetBytes("window.APP_CONFIG = { SUPABASE_URL: `"$TestBackend`", SUPABASE_ANON_KEY: `"sb_publishable_localtest`", VAPID_PUBLIC_KEY: `"`", KALSHI_FEE_COEF: 0.07 };")
    } elseif ($TestBackend -and $path -eq "index.html") {
      $html = [Text.Encoding]::UTF8.GetString($bytes).Replace("connect-src 'self' https://*.supabase.co", "connect-src 'self' https://*.supabase.co $TestBackend")
      $bytes = [Text.Encoding]::UTF8.GetBytes($html)
    }
    $ext = [IO.Path]::GetExtension($file).ToLower()
    $ctx.Response.ContentType = $(if ($types[$ext]) { $types[$ext] } else { "application/octet-stream" })
    $ctx.Response.Headers.Add("Cache-Control", "no-store")
    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
  }
  $ctx.Response.Close()
}
