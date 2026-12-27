# Installs the exact dependencies from package-lock.json, checks the code and makes the release zip.
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  foreach ($step in 'ci', 'run typecheck', 'test', 'run package') {
    & npm.cmd $step.Split(' ')
    if ($LASTEXITCODE) { throw "npm $step failed" }
  }
} finally { Pop-Location }
