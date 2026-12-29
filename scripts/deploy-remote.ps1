# Deploiement Wab-infos -> N0C via SSH (Windows).
# Usage:
#   npm run deploy:web
#   npm run deploy:redaction
#   npm run deploy:remote          (web + redaction, sans rebuild local)
#   powershell -File scripts/deploy-remote.ps1 ssh
#   powershell -File scripts/deploy-remote.ps1 exec -- "cd ~/wab-infos && git pull"
param(
  [Parameter(Position = 0)]
  [ValidateSet('web', 'redaction', 'cms', 'all', 'ssh', 'exec', 'upload', 'restart')]
  [string]$Target = 'web',

  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$Rest
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$DeployEnv = Join-Path $RepoRoot 'deploy\.env.deploy'

function Read-DeployEnv {
  if (-not (Test-Path $DeployEnv)) {
    throw "Fichier deploy/.env.deploy manquant. Lancez : npm run deploy:setup"
  }
  $vars = @{}
  Get-Content $DeployEnv | ForEach-Object {
    $line = $_.Trim()
    if (-not $line -or $line.StartsWith('#')) { return }
    $eq = $line.IndexOf('=')
    if ($eq -lt 1) { return }
    $key = $line.Substring(0, $eq).Trim()
    $val = $line.Substring($eq + 1).Trim()
    $vars[$key] = $val
  }
  return $vars
}

function Get-SshTarget {
  param([hashtable]$Env)
  $sshAlias = $Env['DEPLOY_SSH_HOST']
  if (-not $sshAlias) { $sshAlias = 'wab-noc' }
  return $sshAlias
}

function Get-RemotePath {
  param([hashtable]$Env)
  $path = $Env['DEPLOY_REMOTE_PATH']
  if (-not $path) { $path = '~/wab-infos' }
  return $path
}

function Invoke-Remote {
  param([string]$SshHost, [string]$Command)
  ssh $SshHost $Command
  if ($LASTEXITCODE -ne 0) {
    throw "Commande SSH echouee (code $LASTEXITCODE)"
  }
}

function Send-File {
  param([string]$SshHost, [string]$LocalPath, [string]$RemotePath)
  if (-not (Test-Path $LocalPath)) {
    throw "Fichier local introuvable : $LocalPath"
  }
  scp $LocalPath "${SshHost}:${RemotePath}"
  if ($LASTEXITCODE -ne 0) {
    throw "scp echoue pour $LocalPath"
  }
}

function Restart-RemotePassenger {
  param([string]$SshHost, [string]$RemoteBase, [string]$AppRelativePath)
  # Turbopack peut externaliser pg sous un nom hashÃ© (pg-<hash>) absent de node_modules.
  # On recrÃ©e l'alias attendu Ã  partir du paquet pg installÃ© avant de redÃ©marrer.
  $appDir = "$RemoteBase/$AppRelativePath"
  $shim = 'cd ' + $appDir + ' && for pkg in pg firebase-admin sharp tesseract.js; do if [ -d "node_modules/$pkg" ]; then for name in $(grep -rhoE "$pkg-[a-f0-9]{8,}" .next/server 2>/dev/null | sort -u); do [ -e "node_modules/$name" ] || cp -r "node_modules/$pkg" "node_modules/$name"; done; fi; done'
  Invoke-Remote -SshHost $SshHost -Command "$shim && mkdir -p $appDir/tmp && touch $appDir/tmp/restart.txt && echo restart Passenger: $AppRelativePath"
}

$envVars = Read-DeployEnv
$sshHost = Get-SshTarget -Env $envVars
$remoteBase = Get-RemotePath -Env $envVars

Push-Location $RepoRoot
try {
  switch ($Target) {
    'ssh' {
      ssh $sshHost
      return
    }
    'exec' {
      $cmd = ($Rest -join ' ').Trim()
      if (-not $cmd) { throw 'Usage: deploy-remote.ps1 exec -- "votre commande"' }
      Invoke-Remote -SshHost $sshHost -Command $cmd
      return
    }
    'upload' {
      $file = $Rest[0]
      if (-not $file) { throw 'Usage: deploy-remote.ps1 upload -- web-next-build.tar.gz' }
      $local = if ([IO.Path]::IsPathRooted($file)) { $file } else { Join-Path $RepoRoot $file }
      Send-File -SshHost $sshHost -LocalPath $local -RemotePath "$remoteBase/$(Split-Path -Leaf $local)"
      return
    }
    'web' {
      Write-Host 'Build web + pack + upload + extraction + restart...' -ForegroundColor Cyan
      $prodRedactionUrl = $envVars['REDACTION_PUBLIC_URL']
      if (-not $prodRedactionUrl) {
        $prodRedactionUrl = 'https://app.wab-infos.com'
      }
      $env:NEXT_PUBLIC_REDACTION_URL = $prodRedactionUrl
      Write-Host "Build avec NEXT_PUBLIC_REDACTION_URL=$prodRedactionUrl" -ForegroundColor DarkGray
      if (Test-Path (Join-Path $RepoRoot 'web-next-build.tar.gz')) {
        Remove-Item -Force (Join-Path $RepoRoot 'web-next-build.tar.gz') -ErrorAction SilentlyContinue
      }
      npm run build:web:pack
      if ($LASTEXITCODE -ne 0) {
        throw "Build/pack web echoue (code $LASTEXITCODE) - ancien tar NON envoye."
      }
      $tarPath = Join-Path $RepoRoot 'web-next-build.tar.gz'
      if (-not (Test-Path $tarPath)) {
        throw 'Archive web-next-build.tar.gz absente apres le pack.'
      }
      Send-File -SshHost $sshHost -LocalPath $tarPath -RemotePath "$remoteBase/web-next-build.tar.gz"
      # Remplacement atomique de .next : extraction dans un dossier temporaire,
      # vÃ©rification du BUILD_ID, puis bascule. Ã‰vite l'empilement des anciens
      # chunks (5,6 Go constatÃ©s) qui finissait par saturer le quota disque et
      # bloquait l'Ã©criture du cache ISR (accueil figÃ©).
      Invoke-Remote -SshHost $sshHost -Command "cd $remoteBase && rm -rf apps/web/.next.new && mkdir -p apps/web/.next.new && tar -xzf web-next-build.tar.gz -C apps/web/.next.new .next && test -f apps/web/.next.new/.next/BUILD_ID && { [ ! -e apps/web/.next ] || mv apps/web/.next apps/web/.next.old-`$(date +%s); } && mv apps/web/.next.new/.next apps/web/.next && rm -rf apps/web/.next.new && tar -xzf web-next-build.tar.gz -C apps/web public && rm -rf apps/web/.next.old-* 2>/dev/null || true && test -f apps/web/.next/BUILD_ID && echo web unpack OK"
      Restart-RemotePassenger -SshHost $sshHost -RemoteBase $remoteBase -AppRelativePath 'apps/web'
      Send-File -SshHost $sshHost -LocalPath (Join-Path $RepoRoot 'scripts/restart-web-node.sh') -RemotePath "$remoteBase/scripts/restart-web-node.sh"
      Invoke-Remote -SshHost $sshHost -Command "tr -d '\r' < $remoteBase/scripts/restart-web-node.sh | bash -s $remoteBase/apps/web"
      $apkPushCmd = "sleep 6 && SECRET=`$(grep -h -m1 '^REVALIDATION_SECRET=' $remoteBase/apps/web/.env* 2>/dev/null | head -n1 | cut -d= -f2- | tr -d '\042\047\r') && [ -n `$SECRET ] && curl -sS --retry 3 --retry-delay 3 -m 15 -X POST https://wab-infos.com/api/cron/apk-push -H x-revalidation-secret:`$SECRET || true"
      Invoke-Remote -SshHost $sshHost -Command $apkPushCmd
      Write-Host 'Deploiement web termine (processus node recharge).' -ForegroundColor Green
    }
    'redaction' {
      Write-Host 'Build redaction + pack + upload + extraction + restart...' -ForegroundColor Cyan
      $prodRedactionUrl = $envVars['REDACTION_PUBLIC_URL']
      if (-not $prodRedactionUrl) {
        $prodRedactionUrl = 'https://app.wab-infos.com'
      }
      $env:NEXT_PUBLIC_REDACTION_URL = $prodRedactionUrl
      Write-Host "Build avec NEXT_PUBLIC_REDACTION_URL=$prodRedactionUrl" -ForegroundColor DarkGray
      if (Test-Path (Join-Path $RepoRoot 'redaction-next-build.tar.gz')) {
        Remove-Item -Force (Join-Path $RepoRoot 'redaction-next-build.tar.gz') -ErrorAction SilentlyContinue
      }
      npm run build:redaction:pack
      if ($LASTEXITCODE -ne 0) {
        throw "Build/pack redaction echoue (code $LASTEXITCODE) - ancien tar NON envoye."
      }
      $tarPath = Join-Path $RepoRoot 'redaction-next-build.tar.gz'
      if (-not (Test-Path $tarPath)) {
        throw 'Archive redaction-next-build.tar.gz absente apres le pack.'
      }
      Send-File -SshHost $sshHost -LocalPath $tarPath -RemotePath "$remoteBase/redaction-next-build.tar.gz"
      Send-File -SshHost $sshHost -LocalPath (Join-Path $RepoRoot 'apps/redaction/public/sw-redaction.js') -RemotePath "$remoteBase/apps/redaction/public/sw-redaction.js"
      Send-File -SshHost $sshHost -LocalPath (Join-Path $RepoRoot 'apps/redaction/public/fcm-background.js') -RemotePath "$remoteBase/apps/redaction/public/fcm-background.js"
      # Le serveur peut avoir un package.json plus ancien que le build : sans cette
      # synchronisation, les nouvelles dÃ©pendances (ex. pg pour le module RH) ne
      # sont pas installÃ©es et les routes rÃ©pondent 500.
      Send-File -SshHost $sshHost -LocalPath (Join-Path $RepoRoot 'apps/redaction/package.json') -RemotePath "$remoteBase/apps/redaction/package.json"
      Send-File -SshHost $sshHost -LocalPath (Join-Path $RepoRoot 'package-lock.json') -RemotePath "$remoteBase/package-lock.json"
      Invoke-Remote -SshHost $sshHost -Command "cd $remoteBase && rm -rf apps/redaction/.next.new && mkdir -p apps/redaction/.next.new && tar -xzf redaction-next-build.tar.gz -C apps/redaction/.next.new && test -f apps/redaction/.next.new/.next/BUILD_ID && { [ ! -e apps/redaction/.next ] || mv apps/redaction/.next apps/redaction/.next.old-`$(date +%s); } && mv apps/redaction/.next.new/.next apps/redaction/.next && rm -rf apps/redaction/.next.new && rm -rf apps/redaction/.next.old-* 2>/dev/null || true && test -f apps/redaction/.next/BUILD_ID && echo redaction unpack OK"
      Invoke-Remote -SshHost $sshHost -Command "cd $remoteBase && bash scripts/noc-npm-install.sh redaction"
      Restart-RemotePassenger -SshHost $sshHost -RemoteBase $remoteBase -AppRelativePath 'apps/redaction'
      Write-Host 'Deploiement redaction termine (Passenger redemarre via tmp/restart.txt).' -ForegroundColor Green
    }
    'cms' {
      Write-Host 'Build + pack CMS...' -ForegroundColor Cyan
      Remove-Item (Join-Path $RepoRoot 'cms-build.tar.gz') -Force -ErrorAction SilentlyContinue
      npm run build:cms
      if ($LASTEXITCODE -ne 0) { throw "Build CMS echoue (code $LASTEXITCODE) - ancien tar NON envoye." }
      npm run pack:cms-build
      if ($LASTEXITCODE -ne 0) { throw "Pack CMS echoue (code $LASTEXITCODE)." }
      Send-File -SshHost $sshHost -LocalPath (Join-Path $RepoRoot 'cms-build.tar.gz') -RemotePath "$remoteBase/cms-build.tar.gz"
      Invoke-Remote -SshHost $sshHost -Command "cd $remoteBase && rm -rf apps/cms/dist && tar -xzf cms-build.tar.gz -C apps/cms"
      Restart-RemotePassenger -SshHost $sshHost -RemoteBase $remoteBase -AppRelativePath 'apps/cms'
      Write-Host 'Deploiement CMS termine (Passenger redemarre via tmp/restart.txt).' -ForegroundColor Green
    }
    'all' {
      & $PSCommandPath web
      & $PSCommandPath redaction
      Write-Host 'Deploiement web + redaction termine.' -ForegroundColor Green
    }
    'restart' {
      $app = if ($Rest -and $Rest.Count -gt 0 -and $Rest[0]) { $Rest[0] } else { 'all' }
      $apps = switch ($app) {
        'web' { @('apps/web') }
        'redaction' { @('apps/redaction') }
        'cms' { @('apps/cms') }
        'all' { @('apps/web', 'apps/redaction', 'apps/cms') }
        default { throw "Usage: deploy-remote.ps1 restart [web|redaction|cms|all]" }
      }
      foreach ($relative in $apps) {
        Restart-RemotePassenger -SshHost $sshHost -RemoteBase $remoteBase -AppRelativePath $relative
      }
      Write-Host "Passenger redemarre ($($apps -join ', '))." -ForegroundColor Green
    }
  }
} finally {
  Pop-Location
}
