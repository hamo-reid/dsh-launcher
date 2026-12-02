# 本地开发 / 故障排查手册（TROUBLESHOOTING）

收录本仓库/本机开发中真实遇到的故障与解法。遇到问题先按症状查这里。

---

## 1. 启动 profile 报 "Cannot find package 'xxx'"（profile link 依赖缺失）

**症状**：`run:start` 后 dsh 退出，日志里 cordis-loader 报：
`failed to import loader entry … : Cannot find package '@linxin666/…'`

**根因**：profile 的 `dependencies` 里有 `link:` 依赖（指向插件库），但该依赖在 profile 的 `node_modules` 里**链接缺失**。pnpm 依赖 `.modules.yaml` 快照判定"已安装"，**惰性不重建缺失链接**——`pnpm install`、`pnpm install --force` 都回 "Already up to date" 却仍缺失。

**修复**（用 app 捆绑 node 跑 pnpm）：
```bash
cd <profile 目录>            # 如 ~/dsh-launcher/dsh/homes/official/profiles/web
rm -rf node_modules
ELECTRON_RUN_AS_NODE=1 "<项目>/node_modules/electron/dist/electron.exe" "<项目>/node_modules/pnpm/bin/pnpm.cjs" install
# 然后用 node 验证链接可解析，别用 ls：
node -e "require.resolve('<pkg>/package.json')"
```

**预防**：启动前若不放心，先在 DSH 页用"重新安装/修复"重建 profile，或对该 plugin 执行"安装到 profile"。

---

## 2. 启动 dsh 报 "does not provide an export named 'createZstdDecompress' / 'stripTypeScriptTypes'"

**根因**：运行 dsh 的 **Node 版本过旧**。dsh 需要 Node **≥22.6**（`node:zlib` zstd、`node:module` type-strip 实验 API，Node 20 没有）。
启动 dsh 的 Node 来源：本 app 用 **用户偏好（可选系统 Node）+ 捆绑 Node 兜底**。捆绑 Node 版本由 **Electron** 决定——
- Electron 33 → Node 20.18 ❌（跑不了 dsh）
- Electron 40 → Node 24.15 ✅（满足）

**修复**：升级/确认 Electron ≥35（内置 Node 22+），当前锁定 Electron 40。若想用系统 Node 启动，在「设置 → 运行环境」开启"优先系统 Node"（会探测系统 `node --version`，>=22.6 才启用）。

**查看捆绑 Node 版本**（无需 GUI）：
```bash
ELECTRON_RUN_AS_NODE=1 pnpm exec electron -e "console.log(process.versions.node)"
```

---

## 3. 启动 dsh 报 "HMR service requires --expose-internals"

**根因**：dsh web profile 的 HMR 服务（`@deepseek-ai/cordis-plugin-hmr`）要求以 Node flag `--expose-internals` 启动。
**修复**：`run.ts` 的启动 argv 已带 `--expose-internals`（对 tsx 与 bin 模式都加）。若未来再弹类似 `--xxx is required`，在该 argv 里补对应 flag。
> 验证 flag 生效：`ELECTRON_RUN_AS_NODE=1 pnpm exec electron --expose-internals -e "require('node:internal/perf/utils')"`。

---

## 4. 用命令行 / 脚本跑 pnpm（调试）

不要依赖全局 pnpm；用项目自带的 pnpm + Electron 捆绑 node：
```bash
ELECTRON_RUN_AS_NODE=1 "<项目>/node_modules/electron/dist/electron.exe" "<项目>/node_modules/pnpm/bin/pnpm.cjs" <子命令> [--flags]
# 例：官方 dsh 网络重试安装预期会带 --fetch-retries=3
```

---

## 5. Windows bash 的 ls/路径失灵（拿不准就用 node）

- **`ls <path>/node_modules` 显示 0 条或报错**：pnpm 的 node_modules 大量是 junction/软链，Git Bash `ls` 常失灵。改用：
  ```bash
  node -e "console.log(require('fs').readdirSync('<abs路径>/node_modules'))"
  node -e "console.log(require('fs').readlinkSync('<链接路径>'))"
  ```
- **路径写法**：给 node 用 `C:/...` 或项目内 `join()`；bash 的 `/c/...` 拼给 node 会变成 `C:\c\...` 读不到。

---

## 6. 发版相关故障

见 [RELEASE.md](./RELEASE.md)。关键点：
- tag 必须 **annotated（`-a` + `-F changelog`）**，tag 页才显示说明。
- Release 正文由 `gh release create --notes-file docs/releases/<tag>.md` 写入（不要用 `softprops` 的 body 机制——其正文在本 runner 上会为空）。
- 发版完成务必 `git push origin dev:main dev:release` 对齐三分支（见 [BRANCHING.md](./BRANCHING.md)）。

---

## 7. 误删真实数据目录（PowerShell 自动变量 + 无守卫的删除）· 事故复盘

**事故**：一个「隔离测试」脚本把 `$home` 当自定义变量用：

```powershell
$home = "$root\home"                              # ← 失败：$home 是只读自动变量
Remove-Item -Recurse -Force "$home\dsh-launcher"  # ← 用到的仍是真实 home
```

第一行**只报错、不中止**，脚本继续执行；于是第二行删掉了**真实的 `~/dsh-launcher`**
（`app.sqlite`、`dsh/`、`plugins/`、`logs/`）。`Remove-Item` 不进回收站，无卷影副本则不可恢复。

**两个根因**（必须同时防）：

1. **变量名与 PowerShell 自动/只读变量冲突** —— `$home`、`$host`、`$profile`、`$args`、
   `$input`、`$error`、`$matches`、`$psitem`、`$null`、`$true`、`$false`，以及 `$env:*`。
   赋值失败但（默认）**不中止**。
2. **破坏性命令没有路径守卫** —— `Remove-Item -Recurse -Force` 直接作用在变量拼出的路径上。

**实测结论**（本机 Windows PowerShell 5.1，`-Command` 模式）：

| 措施 | 能否拦住 |
|---|---|
| 默认 `$ErrorActionPreference` | ❌ 继续执行（事故根因） |
| `$ErrorActionPreference = 'Stop'` | ✅ 立即中止 |
| `Set-StrictMode -Version Latest` | ❌ 无效（变量本就已存在） |
| 路径白名单守卫 | ✅ 直接拒绝 |

**硬性规则**：

- **R1** 任何 `Remove-Item -Recurse -Force` / `rm -rf` 之前，目标必须是 `Join-Path` 得到的
  **绝对路径**，并通过**白名单根**校验 —— 用 [`scripts/safe-remove.ps1`](../scripts/safe-remove.ps1)，
  不要手写裸删除。
- **R2** 脚本开头一律 `$ErrorActionPreference = 'Stop'`（让失败的赋值/命令立即中止）。
- **R3** 自定义变量避开自动变量名，用领域前缀：`$verifyRoot`、`$dataDir`、`$dshHome` —— **绝不用 `$home`**。
- **R4** 破坏性命令先 `-WhatIf` 预演，或先 `Write-Output` 出解析后的绝对路径再执行。
- **R5** 隔离测试必须断言目标在 `$env:TEMP` 之内；`~/dsh-launcher`、`~/.dsh` 等真实用户目录
  **永不**作为测试目标。
- **R6** 优先「移动到备份目录」而不是直接删除。

**事后恢复顺序**：回收站（`Remove-Item` 不进）→ 卷影副本 / 还原点
（`vssadmin list shadows`，需管理员）→ 文件恢复工具 → 重建（dsh 运行时、插件库都可再获取；
`~/.dsh` 下的 profile 数据与此目录独立，通常不受影响）。

---

## 8. 安全地隔离测试打包产物（不碰真实数据）

真实数据目录硬编码为 `~/dsh-launcher`（`app.setPath('userData', join(os.homedir(),'dsh-launcher'))`），
**没有 env 覆盖**。Windows 上 `os.homedir()` 走 `USERPROFILE`，所以隔离靠改**子进程**的 `USERPROFILE`：

```powershell
$ErrorActionPreference = 'Stop'
$verifyRoot = Join-Path $env:TEMP 'dsh-verify'        # 绝不用 $home
$verifyHome = Join-Path $verifyRoot 'home'
if (-not $verifyHome.StartsWith($env:TEMP, [StringComparison]::OrdinalIgnoreCase)) { throw "REFUSE: outside TEMP" }

# 起 GUI 前先确认没有真实实例在跑（portable 进程名同为 "Dsh Launcher"）
Get-Process | Where-Object { $_.ProcessName -like '*Dsh*' } | Stop-Process -Force -ErrorAction SilentlyContinue

$env:USERPROFILE = $verifyHome                        # 子进程继承
Start-Process -FilePath "$verifyRoot\artifacts\Dsh-Launcher-<ver>-portable.exe"
Start-Sleep -Seconds 30
Get-Process | Where-Object { $_.ProcessName -like '*Dsh*' } | Stop-Process -Force
```

注意事项：

- **旧版本首跑不写设置库**（要手动完成向导才会写）。要造「旧格式数据」，直接合成一个
  **单行 `app` 行**的 `app.sqlite` 更可靠（v0.3.0 前的格式）。
- 读设置库用项目自带 `sql.js`，**绝对路径** require（脚本放 TEMP 时相对 require 会失败）：
  `require('C:/workspaces/profile-manager/node_modules/sql.js')`。
- 清理隔离目录用 `scripts/safe-remove.ps1 -Path $verifyRoot -Root $env:TEMP`。

---

## 9. 手动重装 / 接入 dsh（无 GUI）

启动器的官方安装布局（见 `core/dsh/dsh.ts`）：

```
<versionRepo>/<name>/node_modules/@deepseek-ai/dsh      # 安装本体（<name> 官方安装固定为 official）
<versionRepo>/<name>/node_modules/.bin/dsh.cmd          # 可执行 shim（Windows）
<versionRepo>/../homes/<name>                           # 官方安装的默认 home
```

`<versionRepo>` 默认 `~/dsh-launcher/dsh/versions`。**home 可以不是默认值** —— 如果用户的数据在
`~/.dsh`（dsh 的默认 home），注册条目时把 `home` 指过去，profile 才会显示。

**查出「原来装的是哪个版本」**（无需 GUI）：读某个 profile 的运行时链接目标，路径里带版本：

```powershell
(Get-Item "$env:USERPROFILE\.dsh\profiles\node_modules\@deepseek-ai\dsh" -Force).Target
# → ...\.pnpm\@deepseek-ai+dsh@0.1.1-rc.2_<hash>\node_modules\@deepseek-ai\dsh
```

**重装**（用系统 pnpm 即可；启动器自身走 `runPnpm`，参数等价）：

```powershell
$target = Join-Path $env:USERPROFILE 'dsh-launcher\dsh\versions\official'
New-Item -ItemType Directory -Force $target | Out-Null
Set-Location $target
pnpm add '@deepseek-ai/dsh@<version>' --fetch-retries=3 --fetch-retry-maxtimeout=60000
& "$target\node_modules\.bin\dsh.CMD" --version   # 冒烟
```

**注册**：写 `app.sqlite` 的 `dsh` 行（`{"dshes":[entry]}`，entry 至少含
`id/name/execPath/version/home`，managed 安装再加 `managed:true` + `versionDir`）。

**坑：pnpm 的 peer-hash 会变。** 重装同一个版本，`.pnpm` 目录名里的 `_<hash>` 后缀可能不同
（`…_7adf…` → `…_7b32…`），导致 `<home>/profiles/node_modules` 里的 junction 全部悬空。
修法二选一：

- **重指向**（外科、离线）：把悬空 junction 的目标里旧 hash 段替换成新 hash 段，重建 junction
  （`cmd /c rmdir <link>` 只删链接，`New-Item -ItemType Junction` 重建）。
- **交给 dsh**：删掉 `<home>/profiles/node_modules`，下次 boot 由 dsh 重新链接。

> 校验要看**能否穿过链接读到文件**（`Test-Path <link>\package.json`），别只看 `Test-Path <link>`：
> 新建的 junction 目标会被存成 `\??\C:\...`，`Test-Path` 对带该前缀的字符串返回 False，但解析是正常的。

---

## 10. 本地 / monorepo 插件开发（dev link · patch 解析 · peer 解析）

开发中的插件不要走「下载 → 归档 → 装进 profile」那条拷贝链，否则改一次代码要重来一遍。
用 **开发插件（Dev plugins）**：profile 直接以 `link:<源码目录>` 解析你的包，改代码即由 dsh
的 HMR 热重载（`--expose-internals` 已常开），并且**与插件库独立管理**（不参与更新检查/版本管理，
移除注册也**不会**删你的源码）。

### 接入
`插件管理 → 开发插件 → 接入文件夹…` 选**包目录**（不是 workspace 根）→ `安装到 profile…`
选 DSH + profile + 方式：

| 方式 | profile 依赖 | 行为 |
|---|---|---|
| **链接（开发）** | `link:<dir>` | 直接解析源码，改代码即生效 |
| 复制（快照） | `file:<store>/…` | 先把当前状态归档到库再安装（冻结用） |

### 解析是「按实际 patch」做的，不是扫目录
开发包若是 bundle，`dsh.bundle.patch` 的每一行 `name:` 才是 dsh 真正加载的模块；
launcher 用 Node 的解析链（从包锚点）逐行解析并报告：

- **入口（构建产物）**：`exports`/`main` 指向的文件不存在 → `未构建`，点 `构建`
  （在 workspace 根跑 `pnpm --filter <name> build`）。
- **Patch 行**：某行 `name:` 解析不到 → 通常是 monorepo 没跑过 `pnpm install`（workspace link 缺失）。
- **宿主 peer（`@deepseek-ai/*`）**：`link:` 的 peer 是**从开发包**解析的，不是从 profile。
  - 修复 A（推荐）：`在仓库安装` —— 在 workspace 根 `pnpm install`（前提：peer 已声明）。
  - 修复 B（兜底）：`补 peer（shim）` —— 把 dsh 安装里的 `@deepseek-ai/*` 以 junction 补进
    `<包>/node_modules`（只写 `node_modules`，可一键移除）。⚠️ 在仓库里再跑 `pnpm install` 会清掉它。

### 常见症状
- `Cannot find package '@deepseek-ai/…'`：见上面 peer 一节（也是 §1 的同类问题）。
- 改了代码没生效：确认装的是**链接**模式；HMR 覆盖不到 `package.json`/patch 变更时，重启 profile。
- profile 的 `node_modules/<pkg>` 缺失但 pnpm 说 "Already up to date"：用 Bundle 层的
  **`重新链接`**（删坏 junction → 重新 `pnpm install`），与 §1 是同一个坑。

### 快照到库（毕业）会得到什么
`快照到库` 与「接入 → 复制」走同一条路径：`pnpm pack` → 归档 → 按需把 profile 从 `link:` 切到归档。

- **用 `pnpm pack` 而不是直接拷目录**：开发包在 monorepo 里，manifest 用的是 `workspace:*` /
  `workspace:^` / `catalog:`，从库那边直接加会报 `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`——那些协议只有
  那个 monorepo 能解析。`pack` 就是 `npm publish` 的同一套改写，实测：
  `workspace:* → 3.2.1`、`workspace:^ → ^3.2.1`、`catalog: → ^4.1.0`。
  它同时遵守包的 `files` 白名单，所以归档里是**发布物**，不是整棵源码树。
- **前置条件**：源码仓库要装过依赖（`pack` 从已安装的树里解析 workspace 协议）。
  没装会得到一句明确的「请先 pnpm install」，而不是 pnpm 的原始报错。
- **peer 不会被打进归档**（这是对的）：`@deepseek-ai/*` 这类宿主服务由 profile 在运行时提供，
  快照的输出里会列出「由宿主提供、不进归档」的 peer 作为说明。实测同一份带 2 个 peer 的插件：
  改动前归档里多出 49 个 `@deepseek-ai/*`（从 registry 拉来并钉死），改动后只剩 3 个真依赖。
- **同版本号会覆盖**：改了代码但没 bump `version` 时，快照会替换已有归档（文案会写明
  「已替换归档」）。想留历史就自己改版本号。
- 仍然失败的情况：某个 `workspace:` 依赖**从未发布过**，pack 改写出的版本号在 registry 上不存在
  → 归档那步 404。这时报错会直接说明「多半是只在 monorepo 内部使用的包：请先发布它，或改成
  peerDependencies」。

### 引用失效：删了归档，profile 却还"在用"
一个 `(插件, profile)` 对有三种状态，**第三种以前看不见**：

| | 解析得到 | 解析不到 |
|---|---|---|
| 没有引用 | 未使用 | — |
| `link:<源码>` / `file:<归档>` | 开发中 / 已固定 | **引用失效** |

**成因**：删除归档版本时以前不解除任何 profile 引用，于是切到那个版本的 profile 留着一条
`file:`，指向已经不存在的目录。之所以看不出来，是因为 `existsSync` 读悬空 junction 的结果
和"这个 profile 根本没装过"一模一样——而 bundle 层（开发插件基本都是 bundle）当初压根不检查。

**现在**：

- 库总览顶部列出全部失效引用，点名字进详情。
- 插件详情弹窗的「使用中」每一行都有 **`断开`**（失效的行是红色的 **`清理引用`**），
  只摘该 profile 的引用（依赖项 + bundle 层），**不删插件库、不碰源码**。
- 开发插件页新增 **`从 profile 断开…`**，与「接入 profile…」对称。
- 删除一个仍被引用的归档版本会被**拒绝**并列出是谁；确认框里可以一步
  **「断开引用并删除」**。

> `移除注册`（开发插件页）**故意**不动任何 profile 和插件库——它只改注册表。当该插件仍在使用时，
> 确认框会写明这一点并指向「从 profile 断开…」。

---

## 11. 一个 profile 改了，另一个 profile 的进程重载了（home 层是共享的）

**症状**：同时跑两个 profile，在其中一个的页面上改了点东西（或装了/卸了一个插件），
另一个进程的 dsh 立刻重新组合，日志里出现配置重载。

### dsh 只监听三个路径

每个通过 `--profile` 启动的进程都会启用 `@deepseek-ai/dsh-hmr`（base 组合里那一行的
`disabled` 是 `!!js "!ctx.get('profileContext')"`），并监听：

| 监听对象 | 作用域 | 变化后 |
|---|---|---|
| `<profile>/cordis.patch.yml` | 本 profile | 本进程重组合 |
| **`<home>/cordis.patch.yml`** | **机器级，该 home 下所有 profile 共享** | **所有在跑的 profile 立刻重组合** |
| `<profile>/package.json` | 本 profile | **仅当** `dsh.profile.bundles` 有序列表变化才重组合 |

后两者的差别是关键：patch 文件没有 bundle 门槛，manifest 有。所以「只改了 dependencies」
不会热重载，而「改了 home 层」会牵动所有 profile。

另外 `<home>/cordis.patch.yml` **不存在时也在监听范围内**（watcher 会向上找到存在的祖先
目录）。因此**第一次写入它——哪怕内容只是 `[]`——就是一次新增事件**，会让所有在跑的 profile 重载。

### 本应用里哪些操作写的是 home 层

- profile 工作区 → 层栈里 **home 层**的行（可开关）
- profile 工作区 → **Home Patch** 分节（源码编辑）
- MCP 表单把「层」选成 **home**
- 插件库条目「应用到 profile / home」选 **home**

这些操作现在都会先弹一个确认框，列出**当前正在运行的 profile**，并说明保存后它们会立刻
重新组合；不想影响就取消，或先停下相关进程。

### 不是 home 层的两种可能

1. **同一个 profile 被两个 dsh 条目同时启动**。运行互斥的键是 `(dsh 条目, profile)`，不是
   profile 名；两个条目指向同一个 `home` 时，两个进程的三个监听文件完全重合。
2. **插件库是全局共享的**，profile 用绝对 `file:` 指向 `<插件库>/archive/<name>/<version>`。
   删/换归档版本会同时影响所有引用它的 profile（见 §10「引用失效」）。

### 相关限制（上游行为，不是本应用的 bug）

- 替换**已安装的包版本**需要重启进程才能生效。
- 源码模块热替换默认关闭（base 组合是 `root: []`），已发布 profile 都不启用。
- 运行中的进程会占住已安装包里的原生模块：此时删除归档会失败。本应用现在**先把归档移出
  `archive/`（进 `.trash`）再删字节**，所以不会被删成「一半」；下次启动会自动重试清理。
- `dsh.profile.patchReload`（`live` / `startup`）在**不实现该字段的 dsh 版本上不生效**，
  这类版本一律热重载 patch 文件。

---

## 12. 日志与诊断开关（出问题先看这里）

日志在 `<数据目录>/logs/main-<日期>.log`（JSON，一行一条）。设置页的日志卡片有**打开日志目录**与
**最近的问题**（当天 `warn`/`error` 的最后 5 条），多数问题到这一步就能看清。**单文件 10 MB × 保留 7 天**，
所以不会无限长。

需要更细时用环境变量（打包版同样生效，启动前设）：

| 变量 | 作用 | 默认 |
|---|---|---|
| `DSH_LOG_CONSOLE_LEVEL` | 控制台级别（旧名 `DSH_LOG_LEVEL` 仍兼容） | `debug` |
| `DSH_LOG_FILE_LEVEL` | 文件 sink 级别 | `debug` |
| `DSH_LOG_RENDERER=debug` | 打包版也把渲染层 `console.*` 全量写进文件 | 打包版只收 `warn`/`error` |
| `DSH_IPC_AUDIT=1` | 每个 IPC 调用落一行（参数按凭据键脱敏，见 `src/main/ipc/audit.ts`） | 关 |
| `DSH_PERF_WATCH=1` | 打包版也开事件循环看门狗：漂移 > 200 ms 记 `{domain:"perf", lagMs}` | dev 打开 |
| `DSH_PNPM_TRACE=1` | 逐行流式记录 pnpm 输出（否则只留末尾摘要） | 关 |

按域名 grep 比按 level 有用：`Select-String -Path <日志> -Pattern '"domain":"pnpm"'`。现有域名
`pnpm` / `renderer` / `ipc` / `dsh-run` / `store` / `presets` / `patch` / `skills` / `mcp` / `market` / `combo` / `node` / `perf`；
其余模块写无域名行，按消息前缀（如 `settings db opened`）grep。

**日志目录建不起来时**（权限、磁盘满、数据目录被占用），启动会往 stderr 打一行
`[dsh] log file sink disabled: …`，设置页的「最近的问题」也会直接报错——不会伪装成「没有问题」。

## 快速索引
| 症状 | 章节 |
|---|---|
| 启动找不到插件包 | §1 |
| Node API 缺失 / 版本不符 | §2 |
| HMR flag 缺失 | §3 |
| 手动跑 pnpm | §4 |
| ls/路径异常 | §5 |
| 发版/Release 空正文 | §6 + RELEASE.md |
| 误删数据目录 / 破坏性命令防护 | §7 + `scripts/safe-remove.ps1` |
| 隔离测试打包产物 | §8 |
| 手动重装 / 接入 dsh | §9 |
| 本地 / monorepo 插件开发 | §10 |
| 一个 profile 改了、另一个进程重载了 | §11 |
| 想看日志 / 开诊断开关 | §12 |