# 一键发版：推进版本 → 测试 → 打包 → 校验 → 收尾
# 为什么要脚本：这几步以前是我手敲的（bump / 测试 / 打包 / sidecar / finalize），
# 顺序一错就被「交付一致性」拦住，还漏过 bump。
#
# 用法：
#   pwsh tools/ship.ps1              # 全流程
#   pwsh tools/ship.ps1 -SkipPack    # 只跑测试和收尾（不重打 zip）
param(
  [switch]$SkipPack,
  [string]$Delivery = ''
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw '找不到 node' }

function Step($name, [scriptblock]$body) {
  Write-Host ''
  Write-Host "▶ $name" -ForegroundColor Cyan
  $t0 = Get-Date
  & $body
  if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne $null) { throw "$name 失败（exit $LASTEXITCODE）" }
  $ms = [int]((Get-Date) - $t0).TotalMilliseconds
  Write-Host "  ✓ $name ${ms}ms" -ForegroundColor Green
}

# ① 推进构建号（跨天从 .01 起，同一天递增）
Step '推进构建号' {
  & $node (Join-Path $root 'tools/bump-build.mjs')
}

# ② 全量测试
Step '全量测试' {
  & $node (Join-Path $root 'tools/test-all.mjs') | Select-String -Pattern '❌|全部 21 组|断言合计' | ForEach-Object { $_.Line }
}

# ②b 重生测试清单（第 84 轮补）：test-all 会重写 last-run.json，
# 而 docs 里的清单是从它生成的 —— 不重新生成，doc-health 必红。
& $node (Join-Path $root 'tools/gen-test-table.mjs')
& $node (Join-Path $root 'tools/build-toc.mjs')

if (-not $SkipPack) {
  # ③ 重打交付包 + 更新指纹
  $dst = $Delivery
  if (-not $dst) {
    $ym = Get-Date -Format 'yyyy-MM'
    $dst = "E:\工作DSH\数智化\$ym"
  }
  if (-not (Test-Path $dst)) { throw "交付目录不存在：$dst" }

  Step "重打交付包（$dst）" {
    $tmp = Join-Path $env:TEMP ("pitwall-pack-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
    Copy-Item $root $tmp -Recurse -Force
    $zip = Join-Path $dst '会话看板-源码备份-2026-11-22.zip'
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    Compress-Archive -Path "$tmp\*" -DestinationPath $zip -CompressionLevel Optimal
    Remove-Item $tmp -Recurse -Force
  }

  Step '更新 sha256 指纹' {
    $files = @(
      'client.js', 'index.js',
      'tools/check-delivery.mjs', 'tools/test-all.mjs', 'tools/doc-health.mjs',
      'tools/bump-build.mjs', 'tools/gen-test-table.mjs', 'tools/ship.ps1', 'tools/design-audit.mjs', 'tools/row-audit.mjs',
      'test/jitter.mjs', 'test/key-nav.mjs', 'test/dock-reset.mjs',
      'test/acceptance.mjs', 'test/fixtures/boot-flip.js', 'test/harness.mjs'
    )
    $lines = foreach ($f in $files) {
      $p = Join-Path $root $f
      if (-not (Test-Path $p)) { throw "指纹清单里的文件不存在：$f" }
      $h = (Get-FileHash $p -Algorithm SHA256).Hash
      "$f $h"
    }
    $out = Join-Path $dst '会话看板-源码备份-2026-11-22.sha256'
    Set-Content -Path $out -Value ($lines -join "`n") -Encoding ascii -NoNewline
    Add-Content -Path $out -Value "`n" -Encoding ascii -NoNewline
    Write-Host "  指纹 $($files.Count) 个文件"
  }
}

# ④ 收尾：目录 / 清单 / 一致性 / 体检
Step '收尾检查' {
  & $node (Join-Path $root 'tools/finalize.mjs') --quick
}

Write-Host ''
Write-Host '发版完成 ✅' -ForegroundColor Green
