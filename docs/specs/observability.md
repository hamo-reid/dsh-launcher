# 观测性（Observability）：日志 · 崩溃留痕 · 主进程不阻塞

> 管什么：主进程日志的两条硬约束、崩溃/挂起必须留痕、深遍历不得占死事件循环。
> 代码：`src/main/core/shared/logger.ts`、`log-echo.ts`、`perf.ts`、`yield.ts`、`src/main/index.ts`、
> `src/main/core/dsh/home-usage.ts`。未落地的后续项见 [`design/observability-and-blocking.md`](../design/observability-and-blocking.md)。

## 1. 日志：上限、回声、审计

- 文件 sink **单文件上限 10 MB**（`MAX_FILE_SIZE`）、保留 **7 天**（`KEEP_DAYS`）；超过 10 MB 当日继续分段（`.1`/`.2`）。
  日轮转只限制「能回溯多久」，不限制「今天能写多大」——两个数一起才是有界。
- **打包版渲染层 echo 只收 warning / error**；`DSH_LOG_RENDERER=debug` 放开；dev（非打包）全量。
  判据在 `core/shared/log-echo.ts`（`rendererEchoFloor` / `shouldEchoRendererConsole`），**不要写回 `index.ts` 内联**：那个文件是纯接线、没有测试。
- 这条只约束 **echo**：应用自身的 `logger.info/debug` 一行不少，`DSH_LOG_FILE_LEVEL` 仍是文件侧总开关。
- IPC 审计（`ipc/handle.ts` 的 `ipcAuditInvoke`）默认**关**：只认 `DSH_IPC_AUDIT=1`，或有人显式把 `DSH_LOG_*` 设成 `debug`。

### 1.1 域名表（grep 的第一把钥匙）

| 域名 | 覆盖 |
|---|---|
| `pnpm` | 每次 pnpm 运行：命令、退出码、时长、输出尾 |
| `ipc` | 每个失败/抛错的 IPC 调用（审计开启时含每次调用，参数已脱敏） |
| `renderer` | 渲染层 echo 与崩溃上报 |
| `dsh-run` | 运行中的 dsh：启动 / 退出 / **失败的输出尾** |
| `store` | 插件库读盘与安装 |
| `presets` / `patch` | 预设名册与补丁文件 |
| `skills` / `mcp` / `market` / `combo` / `node` | 对应子系统 |
| `perf` | 事件循环卡顿（看门狗） |

**其余模块写无域名行**（约 146 个调用点里的大多数），按消息前缀 grep。不强制全量打标：
为 146 处补 `child()` 只是给每条行加同一个字段，成本大于收益——**新增代码请带域名**。

## 2. 崩溃与挂起必须留痕

| 事件 | 落点 | 行为 |
|---|---|---|
| 主进程 `uncaughtException` / `unhandledRejection` | `logger.error` | 不退出 |
| 渲染进程 gone（`render-process-gone`） | `logger.error('renderer process gone')` | `crashed` / `oom` 自动 reload **一次** |
| GPU / utility 进程 gone（`child-process-gone`） | `logger.error('child process gone')` | 只记日志，注册一次 |
| 窗口 `unresponsive` | `logger.warn` | 只记日志，不自动 reload |
| 渲染层 render 期抛错（ErrorBoundary） | `logs:report` → `{domain:"renderer", kind:"boundary"}` | 显示可恢复卡片；`App.tsx` 每个 tab 一层、`main.tsx` 根一层 |
| 渲染层异步错误（`error` / `unhandledrejection`） | 同上，`kind: error \| rejection` | 只上报，不接管界面 |
| 同一条错误重复 | 同上，带 `repeat: N` | 5 秒窗口内只写一次 |

`console-message` 随渲染进程一起死，所以这四条是渲染层真死时**唯一**的记录。不要为了「少写日志」删掉它们；
reload 必须是一次性的，否则开机即崩的渲染层会把窗口变成闪烁循环。

## 3. 深遍历不得占死事件循环

- 可能遍历上万条目的同步循环（现状只有 `core/dsh/home-usage.ts` 的 home 扫描）必须 `async`，并**每 `YIELD_CADENCE`（512）条 `await yieldToLoop()`**；
  fs 调用本身可以保持同步（那份硬链接算术靠它读得通）。让出函数在 `core/shared/yield.ts`。
- 预算语义一拍不动：`spent()` 与 `MAX_ENTRIES` / `DEADLINE_MS` 不变；`DEADLINE_MS` 是**墙钟**（含让出），这正是它注释里的口径。
- 让出函数可注入（`HomeUsageOptions.yieldToLoop`）：测试用它数让出次数，不依赖真实定时器。
- 看门狗：dev 默认开，打包版 `DSH_PERF_WATCH=1`；`setInterval(50)` 漂移 > 200 ms 记 `{domain:"perf", lagMs}`。
  **说「没有卡顿」之前先看这条日志。**

## 3.1 长任务的进度必须推得出去

- `home:scan` 一类「一次请求、跑几秒」的操作要有自己的推送通道（现状 `home:scan:progress`，
  payload `{ home, visited, entries }`）。**节流在主进程的发送侧**（≥100 ms）：发送才有成本，
  把节流放 core 会让两个并发扫描共用一个窗口。
- core 只负责报数（`HomeUsageOptions.onProgress`，与 `maybeYield` 同拍），不认通道；
  页面把不确定 spinner 换成计数（「已扫描 N 项」）。计数不回退——倒退的数字比没有更糟。

## 3.2 「最近出了什么错」要能在应用里看到

- 设置页的日志卡片旁边有「最近的问题」：新 IPC `logs:recent`（当天、只取 `warn`/`error`、默认 5 条、上限 20）。
- 读的是**当天各分段文件的尾部**（每文件 256 KB，跳过被截断的首行），不整文件解析——那个动作发生在点击时。
- 这是 `logs:reveal` 的补充而不是替代：目录仍然可达，这里只省掉「翻 JSON」。

## 4. 明确不做

- 把 469 处同步 fs 全改 async：绝大多数是浅路径，收益低、回归面大，只处理深遍历。
- 日志集中上传 / 接 Sentry：产品前提是离线。
- 把扫描挪进 `utilityProcess`：触发条件是看门狗仍报 > 500 ms 的单次阻塞。
- 全局错误拦截：ErrorBoundary 只覆盖 render/lifecycle，异步错误走 `window` 监听；两者都只上报并恢复当前页，不做 `preventDefault` 式的吞并（那会掩盖真正的堆栈）。

## 5. 测试锚点

| 规则 | 测试 |
|---|---|
| 单文件上限会切段 | `core/shared/logger.test.ts`「rotates by size」 |
| echo 判据（dev / 打包 / override / 未知级别） | `core/shared/log-echo.test.ts` |
| 看门狗（禁用 / 准点 / 阻塞 / warmup / stop） | `core/shared/perf.test.ts` |
| 扫描让出 | `core/dsh/home-usage.test.ts`「hands the event loop back」 |
| 上报载荷归一与限流 | `core/shared/report.test.ts` |
| 目标文件尾部解析（含半行） | `core/shared/log-tail.test.ts` |
| 最近的问题卡片外壳 | `renderer/src/components/RecentProblems.test.tsx` |
| 扫描进度计数不回退 | `core/dsh/home-usage.test.ts`「reports progress per slice」 |
| 渲染层 payload 构造 | `renderer/src/lib/errorReport.test.ts` |
| 崩溃卡片文案与三个动作 | `renderer/src/components/ErrorFallback.test.tsx` |
