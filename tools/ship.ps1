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

# 活宿主探测的判定码（第 159 轮）：由 tools/live-verdict.mjs 给出，收尾那句按它说话。
# 第 141 轮那版是一个布尔 $liveProbeFailed，把「宿主没重启」和「探不到」压成同一句警告。
$script:liveVerdictCode = 'no-result'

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
# ⚠ -SkipPack 不推进构建号（第 183 轮）：这一档只跑测试与收尾，
# 若顺手 bump 而不重打 zip，交付包立刻比树旧，下一次 check-delivery 必报「回退包过期」。
if (-not $SkipPack) {
  Step '推进构建号' {
    & $node (Join-Path $root 'tools/bump-build.mjs')
  }
} else {
  Write-Host '  ▶ -SkipPack：不推进构建号（避免交付包比树旧）' -ForegroundColor Yellow
}

# ② 全量测试
Step '全量测试' {
  & $node (Join-Path $root 'tools/test-all.mjs') | Select-String -Pattern '❌|全部 \d+ 组|断言合计' | ForEach-Object { $_.Line }
}


# ⚠ $stamp 必须在 Step 外面定义（第 95 轮）。
# Step 的 scriptblock 有作用域隔离 —— 定义在里面的话，
# 「更新 sha256 指纹」那一步拿到的是空串，文件名变成「源码备份-.sha256」。
$stamp = Get-Date -Format "yyyy-MM-dd"

# ⚠ $dst 也必须定义在 if (-not $SkipPack) 外面（第 160 轮）。
# 实测：跑 `ship.ps1 -SkipPack` 时 $dst 是 $null，后面「重打交付包」那一步
# Join-Path 直接抛 "Cannot bind argument to parameter 'Path' because it is null"，
# 于是 -SkipPack 这条路径**从来就走不通** —— 而它恰恰是「只跑测试和收尾」的省时档。
# 交付目录的解析和打包无关，属于全程都要用的前置，挪出来。
  $dst = $Delivery
  if (-not $dst) {
    $ym = Get-Date -Format 'yyyy-MM'
    $dst = "E:\工作DSH\数智化\$ym"
  }
  if (-not (Test-Path $dst)) { throw "交付目录不存在：$dst" }

if (-not $SkipPack) {
# ④e 可审计留档（第 111 轮做，第 115 轮挪到打包**之前**）
# 工程十二审实测的假绿：留档原来跑在打包之后，于是包里的 host-manifest.json
# 是**上一版**的（写着 same=true，而真值是 false）——
# 那件东西的全部价值就在于它不能是假绿，所以必须先进包。
Write-Host ''
Write-Host '  ▶ 可审计留档（打包前）' -ForegroundColor Cyan
& $node (Join-Path $root 'tools/asar-manifest.mjs') --write
$global:LASTEXITCODE = 0



  # ④ 生成交付目录的 README（第 96 轮，工程十审 #4）
  # check-delivery 的前两项（文件数 / 组数）都靠它 —— 没有 README 就静默跳过，
  # 5 项里只剩 1 项在跑，却仍打印「交付一致性检查通过 ✅」。缺的是文件，不是检查。
  # ④b 拷交付 HTML（第 97 轮，工程十审 #4 剩下两项之一）
  # check-delivery 第 3 项要求「交付 HTML 与 _shots 快照完全一致」，
  # 而 _shots/skin-biotech.html 由 tools/skin-biotech.mjs 生成 —— 之前谁都没跑过它，
  # 于是那项检查一直是「两个都不存在 → 静默跳过」。
  Step '生成并拷交付 HTML' {
    & $node (Join-Path $root 'tools/skin-biotech.mjs') | Out-Null
    $snap = Join-Path $root '../_shots/skin-biotech.html'
    if (-not (Test-Path $snap)) { throw "皮肤 HTML 没生成：$snap" }
    Copy-Item $snap (Join-Path $dst '会话看板-生物仪表皮肤.html') -Force
  }
# ④a 活宿主探测（第 108 轮做，第 128 轮挪到 README 之前）
# 产品对标十二审实测的假绿：「ship.ps1 第 129 行注释写『不阻塞，但记在交付 README』
# —— 而 gen-delivery-readme 第 80 行只是把**命令**写进 README，不写结果；
# 而且 ④b 生成 README 在 ④d 探测**之前**，就算写结果也是上一版。
# 这和你第 100 轮修的『自检读到上一版 README』是同一类错，隔了一层。」
# 修：探测挪到最前面，结果写进 %TEMP%/pitwall-host-live-result.json，README 读它。
Write-Host ''
Write-Host '  ▶ 活宿主探测（README 之前）' -ForegroundColor Cyan
$probeFile = Join-Path $env:TEMP 'pitwall-host-live-result.json'
& $node (Join-Path $root 'tools/host-live-check.mjs') --json | Out-File -Encoding utf8 $probeFile
# ⚠ 第 159 轮：判定不再由这里「按退出码猜」，而是读 host-live-check 写下的 verdict。
# 原来三件事被压成同一句「有一条检查没生效」：
#   ① 宿主是更早的构建（bump 在 ① 步先跑，所以发版时**必然**如此）
#   ② 版本串一样、代码不一样（改了没 bump，重启也解不掉 → 真缺陷，必须拦住）
#   ③ 探不到宿主（是「没测」，不是「不一致」）
$probe = $null
try { $probe = Get-Content $probeFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $probe = $null }
$verdict = $null
if ($null -ne $probe -and $null -ne $probe.verdict) { $verdict = $probe.verdict }
$script:liveVerdictCode = if ($null -eq $verdict) { 'no-result' } else { [string]$verdict.code }
if ($null -eq $verdict) {
  Write-Host '    ⚠ 没读到判定（探测没跑或崩了）—— 这次真机未核对' -ForegroundColor Yellow
} else {
  $color = if ($verdict.code -eq 'verified') { 'Green' } elseif ($verdict.blocksShip) { 'Red' } else { 'Yellow' }
  $mark = if ($verdict.code -eq 'verified') { '✓' } elseif ($verdict.blocksShip) { '❌' } else { '⚠' }
  Write-Host ('    ' + $mark + ' [' + $verdict.code + '] ' + $verdict.title) -ForegroundColor $color
  if ($verdict.detail) { Write-Host ('      ' + $verdict.detail) -ForegroundColor DarkGray }
  if ($verdict.action -and $verdict.action -ne '无需操作') { Write-Host ('      下一步：' + $verdict.action) -ForegroundColor DarkGray }
  # 只有「改了没 bump」这种重启也解不掉的，才真的拦住发版。
  if ($verdict.blocksShip) { throw ('活宿主判定为真缺陷：' + $verdict.title) }
}
$global:LASTEXITCODE = 0

  # ④b 生成交付 README（第 100 轮回调顺序）
  # 第 98 轮我把它放在自检之后，于是自检读到的是**上一版** README ——
  # 这轮实测它读到「30 组」，而实际已是 31 组。自检必须看到最终文件。
  Step '生成交付 README' {
    & $node (Join-Path $root 'tools/gen-delivery-readme.mjs') $dst
  }
}

# ④ 收尾：目录 / 清单 / 一致性 / 体检

Step '收尾检查' {
  & $node (Join-Path $root 'tools/finalize.mjs') --quick
}

# ④c 交付物功能自检（第 98 轮做，第 129 轮挪到 finalize 之后）
# 工程十三审实测的那个洞：
#   「④c 自检跑在 ④ finalize 之前，而 finalize 里三个步骤都会写 docs/SKIN-BIOTECH.md
#    （build-toc / gen-test-table / doc-health）。我完整复现了：
#      ① 模拟 test-all 重生失败：docs 里留旧表
#      ③ ship 的 ④c 自检 → exit=0「0 个内容不符 / 0 个没进包」← 绿
#      ④ ship 的 ④ finalize → exit=0「已生成测试清单：38 组 / 515 条」
#      ⑤ finalize 之后 → 树被改回新表，包没变
#      ⑥ 发版完成后再跑一次自检 → exit=1「1 个内容不符（docs/SKIN-BIOTECH.md）」
#    自检绿过、finalize 改了树、ship 照样 exit 0、包是旧的。」
# 修：自检挪到 finalize 之后 —— 它必须看到**最终形态的树**。
# ⚠ 打包和 sha256 必须在 finalize **之后**（第 137 轮）。
# 第 129 轮我把自检挪到 finalize 之后，但打包还留在前面 ——
# 于是 finalize 改了树、包是旧的，check-delivery 报「回退包与当前一致（16 个文件）（过期：client.js、index.js、…）」。
# 这和「先产坏包后报绿」是同一类错，只是这次它**报红**了，所以能看见。
# 规则很简单：**包里装的必须是最终形态的树**，所以打包只能是最后一步（除了自检）。

if (-not $SkipPack) {
  Step "重打交付包（$dst）" {
    $tmp = Join-Path $env:TEMP ("pitwall-pack-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
    # ⚠ 排除 .git / _scratch / node_modules（第 95 轮，工程十审 #5）。
    # 原来的包是 1584 条目 / 37.93 MB：.git 1444 条、_scratch 60 条、真源码只有 80 条。
    # 更要命的是 _scratch\pre51\client.js 的 BUILD = 2026-11-30.46 与包根同名 ——
    # 解包后按文件名回退，会拿到 11-30 的旧版。
    # robocopy 的退出码 0~7 都算成功，必须显式归零，否则 Step 会误判失败。
    & robocopy $root $tmp /E /XD ".git" "_scratch" "node_modules" /XF "last-run.json" ".suite.lock" ".fail-*.log" "host-manifest.json" "host-live-result.json" /NFL /NDL /NJH /NJS | Out-Null
    $global:LASTEXITCODE = 0
    # ⚠ 包名不能再写死日期（第 95 轮）：它一直叫「2026-11-22」，内容是 12-01 —— 名字在说谎。
    $zip = Join-Path $dst ("会话看板-源码备份-" + $stamp + ".zip")
# ⚠ 先清掉**旧日期的包和 sha256**（第 137 轮）。
# 实测：今天打了 2026-12-02.zip，但昨天的 2026-12-01.zip/.sha256 还在目录里，
# 而 check-delivery 用 zips[0] 取第一个 —— 拿到的是昨天那个，于是报
# 「回退包与当前一致（16 个文件）（过期：client.js、index.js、…）」。
# 那句报错说的是真话，但它指的**不是我刚打的包**。
# 交付目录里同时存在两代包，本身就是个坑：谁知道该拿哪个回退。
Get-ChildItem $dst -Filter '会话看板-源码备份-*.zip' | Where-Object { $_.Name -ne ('会话看板-源码备份-' + $stamp + '.zip') } | Remove-Item -Force -ErrorAction SilentlyContinue
Get-ChildItem $dst -Filter '会话看板-源码备份-*.sha256' | Where-Object { $_.Name -ne ('会话看板-源码备份-' + $stamp + '.sha256') } | Remove-Item -Force -ErrorAction SilentlyContinue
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
    # ⚠ sha256 的文件名也要跟 zip 名一致（第 95 轮）：
    # 原来它也写死 2026-11-22，新 zip 叫 2026-12-01 → check-delivery 报「回退包缺 .sha256」。
    $out = Join-Path $dst ('会话看板-源码备份-' + $stamp + '.sha256')
    Set-Content -Path $out -Value ($lines -join "`n") -Encoding ascii -NoNewline
    Add-Content -Path $out -Value "`n" -Encoding ascii -NoNewline
    Write-Host "  指纹 $($files.Count) 个文件"
  }

# ⚠ 交付一致性检查必须**在打包之后**（第 137 轮）。
# 它验的是「交付目录里的回退包和源码树一致」，所以包不在就无从验起。
# 原来它挂在 finalize 里 —— 那时包还没打，于是永远报「回退包过期」；
# 而我把它挪出 finalize 之后，如果不在这里补上，它就**再也没人跑**了。
  Step '交付一致性（在打包之后）' {
    & $node (Join-Path $root 'tools/check-delivery.mjs')
  }
} else {
  Write-Host '  ▶ -SkipPack：跳过重打包 / sha256 / 交付一致性（只跑 finalize 与功能自检）' -ForegroundColor Yellow
}

Step '交付物功能自检（在 finalize 之后）' {
  $selfCheck = Join-Path $root 'tools/功能自检脚本.mjs'
  if (-not (Test-Path $selfCheck)) { throw "自检脚本不存在：$selfCheck" }
  Copy-Item $selfCheck (Join-Path $dst '功能自检脚本.mjs') -Force
  $env:PITWALL_ROOT = $root
  & $node (Join-Path $dst '功能自检脚本.mjs') $dst
}

Write-Host ''
# 收尾那句（第 159 轮）：说清「这次到底核对了什么」，不再用「有一条检查没生效」兜底 ——
# 那句话把「宿主还没重启」（正常）和「探不到宿主」（没测）说成同一件事，说多了就没人看。
switch ($script:liveVerdictCode) {
  'verified' {
    Write-Host '发版完成 ✅（真机已核对：内存里跑的就是这份源码）' -ForegroundColor Green
  }
  'needs-restart' {
    # 发版流程里 bump 在探测之前，所以这一支是**发版的常态**，不是缺陷。
    Write-Host '发版完成 ✅（真机未核对：宿主是更早的一次构建）' -ForegroundColor Green
    Write-Host '  ↑ 不是失败。重启 DSH 后跑一次 node tools/host-live-check.mjs，判成 verified 才算真机核对过。' -ForegroundColor DarkGray
  }
  'unreachable' {
    Write-Host '发版完成（真机未核对：探不到宿主 —— 是「没测」，不是「不一致」）⚠' -ForegroundColor Yellow
    Write-Host '  ↑ DSH 没开，或宿主冷启动超过 75 秒。开着 DSH 时重跑一次 tools/host-live-check.mjs。' -ForegroundColor Yellow
  }
  default {
    Write-Host ('发版完成（真机未核对：' + $script:liveVerdictCode + '）⚠') -ForegroundColor Yellow
  }
}
