param([string]$SdkRoot = $env:ANDROID_HOME)
$ErrorActionPreference = 'Stop'
if (!$SdkRoot) { $SdkRoot = $env:ANDROID_SDK_ROOT }
if (!$SdkRoot) { $SdkRoot = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (!(Test-Path -LiteralPath $SdkRoot)) { throw 'Set ANDROID_HOME to an installed Android SDK.' }
$sdk = (Resolve-Path -LiteralPath $SdkRoot).Path
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$source = Join-Path $root 'android/src/main'
$output = Join-Path $root 'android/build'
$tool = Get-ChildItem -LiteralPath (Join-Path $sdk 'build-tools') -Directory | Sort-Object Name -Descending | Select-Object -First 1
$platform = Join-Path $sdk 'platforms/android-35/android.jar'
if (!(Test-Path -LiteralPath $platform)) { throw 'Android SDK platform 35 is required.' }
foreach ($folder in @($output, (Join-Path $output 'generated'), (Join-Path $output 'classes'), (Join-Path $output 'dex'))) { New-Item -ItemType Directory -Force -Path $folder | Out-Null }
function Invoke-BuildTool([string]$Command, [string[]]$Arguments) { & $Command @Arguments; if ($LASTEXITCODE -ne 0) { throw "Build command failed: $Command" } }
$aapt = Join-Path $tool.FullName 'aapt2.exe'
$resources = Join-Path $output 'resources.zip'
$unsigned = Join-Path $output 'unsigned.apk'
$aligned = Join-Path $output 'aligned.apk'
$apk = Join-Path $output 'careplank-debug.apk'
Invoke-BuildTool $aapt @('compile','--dir',(Join-Path $source 'res'),'-o',$resources)
Invoke-BuildTool $aapt @('link','-o',$unsigned,'--manifest',(Join-Path $source 'AndroidManifest.xml'),'-I',$platform,'--java',(Join-Path $output 'generated'),'--min-sdk-version','28','--target-sdk-version','35','--version-code','1','--version-name','0.1.0',$resources)
$javaFiles = @(Get-ChildItem -LiteralPath (Join-Path $source 'java'),(Join-Path $output 'generated') -Recurse -Filter '*.java' | ForEach-Object FullName)
Invoke-BuildTool (Get-Command javac).Source (@('--release','8','-classpath',$platform,'-d',(Join-Path $output 'classes'))+$javaFiles)
$classes = Join-Path $output 'classes.jar'
Invoke-BuildTool (Get-Command jar).Source @('cf',$classes,'-C',(Join-Path $output 'classes'),'.')
Invoke-BuildTool (Join-Path $tool.FullName 'd8.bat') @('--lib',$platform,'--min-api','28','--output',(Join-Path $output 'dex'),$classes)
Invoke-BuildTool (Get-Command jar).Source @('uf',$unsigned,'-C',(Join-Path $output 'dex'),'classes.dex')
Invoke-BuildTool (Join-Path $tool.FullName 'zipalign.exe') @('-f','-p','4',$unsigned,$aligned)
$keystore = Join-Path $output 'debug.keystore'
$keyFile = Join-Path $output 'debug-signing.key'
if (!(Test-Path -LiteralPath $keystore)) {
    $env:CAREPLANK_DEBUG_KEY_PASSWORD = [Guid]::NewGuid().ToString('N')
    Invoke-BuildTool (Get-Command keytool).Source @('-genkeypair','-keystore',$keystore,'-storepass:env','CAREPLANK_DEBUG_KEY_PASSWORD','-keypass:env','CAREPLANK_DEBUG_KEY_PASSWORD','-alias','careplank-debug','-keyalg','RSA','-keysize','2048','-validity','3650','-dname','CN=Careplank local debug')
    [IO.File]::WriteAllText($keyFile,$env:CAREPLANK_DEBUG_KEY_PASSWORD)
} else { $env:CAREPLANK_DEBUG_KEY_PASSWORD = [IO.File]::ReadAllText($keyFile) }
try {
    Invoke-BuildTool (Join-Path $tool.FullName 'apksigner.bat') @('sign','--ks',$keystore,'--ks-key-alias','careplank-debug','--ks-pass','env:CAREPLANK_DEBUG_KEY_PASSWORD','--key-pass','env:CAREPLANK_DEBUG_KEY_PASSWORD','--out',$apk,$aligned)
    Invoke-BuildTool (Join-Path $tool.FullName 'apksigner.bat') @('verify','--verbose',$apk)
    Write-Output "Android debug APK: $apk"
} finally { Remove-Item Env:CAREPLANK_DEBUG_KEY_PASSWORD -ErrorAction SilentlyContinue }
