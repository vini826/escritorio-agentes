# Gera o instalador: dist\EscritorioAgentes-Setup-<versão>.exe
# Precisa de: Node instalado (o node.exe dele vai embutido), .NET Framework 4 (já vem no Windows) e Inno Setup 6.
# Uso: powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = "Stop"
$raiz = $PSScriptRoot
Set-Location $raiz

$versao = (Get-Content package.json -Raw | ConvertFrom-Json).version
Write-Host "Escritório dos agentes $versao"

# 1. pasta build limpa
if (Test-Path build) { Remove-Item build -Recurse -Force }
New-Item -ItemType Directory build\app | Out-Null

# 2. app (servidor, hook, página)
Copy-Item server.mjs, hook.mjs, instalar.mjs, package.json build\app
Copy-Item public build\app\public -Recurse

# 3. Node embutido (renomeado para não confundir com outros node.exe do PC)
$node = (Get-Command node).Source
Copy-Item $node build\EscritorioNode.exe
$licenca = Join-Path (Split-Path $node) "LICENSE"
if (Test-Path $licenca) { Copy-Item $licenca build\LICENCA-NODE.txt } else { "Node.js - licença MIT - https://github.com/nodejs/node/blob/main/LICENSE" | Set-Content build\LICENCA-NODE.txt }

# 4. ícone
if (-not (Test-Path programa\escritorio.ico)) { node ferramentas\icone.mjs }
Copy-Item programa\escritorio.ico build\

# 5. programa da bandeja (C#)
$partes = $versao.Split(".")
"[assembly: System.Reflection.AssemblyVersion(""$versao.0"")]`n[assembly: System.Reflection.AssemblyFileVersion(""$versao.0"")]" | Set-Content build\Versao.cs -Encoding UTF8
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /codepage:65001 /target:winexe /optimize+ /platform:anycpu `
  /win32icon:programa\escritorio.ico /out:build\Escritorio.exe `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll `
  programa\Escritorio.cs build\Versao.cs
if ($LASTEXITCODE -ne 0) { throw "Falhou a compilação do Escritorio.exe" }
Remove-Item build\Versao.cs

# 6. instalador
$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw "Inno Setup 6 não encontrado (winget install JRSoftware.InnoSetup)" }
& $iscc /Q "/DVersao=$versao" instalador\escritorio.iss
if ($LASTEXITCODE -ne 0) { throw "Falhou o Inno Setup" }

$saida = Get-Item "dist\EscritorioAgentes-Setup-$versao.exe"
Write-Host ("Pronto: {0} ({1:N1} MB)" -f $saida.FullName, ($saida.Length / 1MB))
