# 规范 · Profile 布局与所有权

> 适用范围：`src/main/core/profile/**`、`src/main/core/store/**`、`src/main/ipc/dsh/**`、profile 相关的渲染层
> 定位：**profile 落盘位置与写入契约的唯一规范**。历史取舍、实施计划、待办见 git 历史。

## 1. 位置：只有一个根

宿主 `dsh` 对 profile 只有一条约定：

```
<DSH_HOME>/profiles/<name>
```

- `$DSH_HOME` 解析顺序：configured > `$DSH_HOME` > `~/.dsh`。
- 宿主没有 profiles-dir 覆盖开关，Launcher 也不引入。

**P1** 任何 profile 路径都必须由 `DshContext.home` 派生（`profilesDir(ctx)` /
`profileDir(ctx, name)`），不得引入第二个根。

**P2** 启动命令的 `DSH_HOME` 必须等于 `entry.home`：`DSH_HOME=<home> dsh --profile
<name>` 与 Launcher 启动读到的必须是同一份 profile。

**P3** 旧设置里的 `profilesDir` 一律忽略（`profilesRootFor` / `effectiveProfileDir`
不读它）。`dsh:list` 只在它不同于 `<home>/profiles` **且该目录仍存在**时返回
`legacyProfilesDir` 供页面提示；**不做自动搬迁**，避免误合并 / 误删。

## 2. 落盘归属

| 数据 | 位置 | 谁读 |
|---|---|---|
| profile 目录 / 清单 / 用户 patch | `<home>/profiles/<name>/…` | 宿主 + Launcher（规范格式） |
| 机器级 home patch | `<home>/cordis.patch.yml` | 宿主 + Launcher |
| 启动参数（args / patches / env / port）、上次运行模式 | Launcher 设置（`launchOptions` / `runModes`） | 仅 Launcher；只在 spawn 时作为参数传入 |
| 回收站 | `<home>/profiles/.trash` | 仅 Launcher（宿主不枚举 profile） |
| 插件库 / 技能库 / dsh 版本库 | Launcher 数据根（`dataRoot`，默认 `userData`） | 仅 Launcher |
| 设置数据库 / 日志 / 导入临时目录 | Launcher `userData` | 仅 Launcher |

**P4** Launcher 专有状态（启动参数、上次运行模式、各库、设置、日志）只存自己的设置或
数据根，**不落进 profile**。

**P5** `dataRoot` 只覆盖 Launcher 私有目录（插件库 / 技能库 / dsh 版本库）；profile
位置与它无关，恒为 `<home>/profiles`。

## 3. 清单字段（严格按宿主契约）

- **bundle patch 文件名**：由 bundle 包的 `dsh.bundle.patch` 声明（宿主
  `loadProfileDirectory` 契约）。Launcher 的组合层 / 插件列表据此解析，缺失时回退历史
  默认 `cordis.patch.yml`。bundle 判定同样以该键是否存在为准（对齐宿主 `exportsPatch`）。
- **`dsh.profile.patchReload`**：宿主据此选择 patch 文件生命周期（`live` 热重载 /
  `startup` 只读一次）。创建 / 导入 profile 时显式写入（自定义 profile 默认 `live`），
  导出时经 `ProfileExport.patchReload` 携带（可选、向后兼容）。
- **保留名**：`acp` / `web` / `headless` / `sdk` / `sdk-minimal` 是宿主内置模板名
  （`PROFILE_TEMPLATES`）。Launcher 拒绝用这些名字创建 / 克隆 / 导入并给出提示，规则见
  `src/shared/profile-name.ts`。

## 4. 写入契约

- **先校验后写，写完复读验证**：manifest JSON 形状、patch 顶层数组。
- **只写宿主可识别的规范字段**（`package.json` / `cordis.patch.yml` /
  `pnpm-workspace.yaml`），保证直接启动 dsh 的行为不变。
- **机器相关的路径不进 profile 补丁**：绝对路径会随 profile 导出 / 迁移跑到别的机器上。
- **patch 行级编辑**：只改目标行的行区间，文件内注释与手写行原样保留；`insert:` 的子行
  删光时连带删掉 `- insert:` 头。
- **补丁读写容忍 CRLF**：读取时剥掉行尾 `\r`（`patch.ts` 的行构建器统一处理），写回统一为 LF。
  理由不是风格：JS 的 `.` **不匹配 `\r`** 而 `$` 只在串尾匹配，所以 `(.*)$` 这类取值在 CRLF 行上
  是**整个匹配失败**（不是多捕一个字符）—— 名册会整份消失、`disabled` / `insert:` 都读不出来，
  连 `run:start` 的重复行预检都会漏报。写入统一 LF 是刻意的：这些文件由 Launcher 维护，
  而读取保持宽容，编辑器再存回 CRLF 也不会坏。
- **JSON 读取容忍开头 UTF-8 BOM，写回一律无 BOM**：Windows 上由脚本生成的
  `package.json`（PowerShell 5.1 的 `Out-File` / `>` 默认加 BOM）开头是 `EF BB BF`，而
  `JSON.parse` 直接抛 `Unexpected token '\ufeff'`——一个不可见字节就能让启动扫描、MCP
  名册、插件库全部报 internal error。读取统一走 `core/shared/json-file.ts`：剥掉**开头一个**
  U+FEFF 再解析（值内部的同码点原样保留），写回时不带该字节。理由与 CRLF 一致：文件可能不是
  Launcher 写的，没法要求外部工具守规矩。
- **patch 行 id 走白名单**，不接受任意 id。
- **`!!js` 只读**：可解析，永不 dump 回 js-yaml。
- **跨 profile 复制 / 移动 patch**：按行 id 合并到目标 profile，写前复验；移动则清空源行。
- **依赖编辑**：改 `package.json` → `pnpm install` → `reconcileBundles`（声明
  `dsh.bundle.patch` 的依赖自动激活为层）。
- **改清单前先留原文，失败即恢复**：`installIntoProfile` 先写依赖再 `pnpm install`（bundle 层那次追加
  在其后），**清单被改写之后的任何失败**都要把原文逐字节写回，并在文案里说明「清单已恢复原样」。
  否则 profile 会留下一条指向不存在包的依赖 —— 之后每次都装不干净，再失败时也看不出原因。归档路径早有
  stash/restore，清单与它同构。只覆盖「改写之后」的失败：读不出来或 JSON 解析失败发生在改写之前，
  不在此列，也不该被说成「已恢复」。（与 `store/install.ts` 的 `restoreManifest` 对应）
- **重命名**：禁止对运行中的 profile 执行；保留名不可用。

## 5. 启动前预检（重复 insert id）

宿主按 **bundle 层 → profile → home → `--patch`** 的顺序应用各层的 `insert`，同一
loader entry id 被插入两次会以 `duplicate loader entry id` 硬失败。

- `findInsertConflicts`（`core/store/combo.ts`）在 `run:start` 前复算一次，发现重复返回
  `run.insertConflict` 并点名冲突的层；Profile 详情页展示同一告警，便于启动前发现。
- **"这个 id 是否已被占用"必须与上面这套判定同源**：走结构遍历
  （`collectInsertIds`，只认真正被 insert 的行），不得用文本包含 —— 文本包含会漏判 CRLF /
  无尾换行 / 多打一个空格这三种真实写法，也会把某个 declaration 的 `config.plugins` 名册行
  误当作占用（那一行不是 loader entry，重复它不会让宿主拒绝启动）。创建 preset 前的占用检查
  走的正是这条路径（`core/presets/index.ts`）。
- `config` / `disabled` 这类 id 覆盖型 patch 允许跨层重复，不计入。
- 典型冲突：一个 profile 同时含 `@deepseek-ai/dsh-web-app` 与某个自带官方 roster 的替代
  app bundle。

## 6. 编辑面契约

Profile 详情是**三栏工作台**，不是「只读概览 + 弹窗下钻」：

```
SectionHeading（全宽，只放全局操作）
[NavList 清单 / 依赖 / Bundle 层 / Profile Patch / Home Patch / 诊断 ●✓]
[Panel    区名 + 区级操作；源码区用 Panel fill + CodeEditor height=100%]
[Inspector 可折叠：通过 / 问题（N）、组合缩略、问题项可点击跳转]
```

- 三个栏各自滚动，无嵌套滚动条。
- 弹窗只用于：新建行、重命名、复制 / 移动 patch、创建 / 导入。
- **层详情弹窗（补丁区块点一层）是左右分栏**，两栏各自滚动（外层因此不再滚动）：
  - **左列 = 该层的行卡片**：固定头部是**行数**（筛选时显示 `显示 / 总数`）与**搜索框**（匹配 id
    或显示名、大小写不敏感；清空即恢复全部；（profile 层还有「+ 新增行」），下面才是自己滚动的卡片
    列表 —— 搜索框随列表滚走比没有搜索框更糟。卡片标题是显示名（没名字时是 id），下面是 tag ——
    `enabled`/`disabled`、带 `config`、带 `insert`、以及「被覆盖」（**只说被覆盖**：具体是哪一层在右列
    说，280px 里塞下 `被 bundle · @scope/name · file.patch.yml 覆盖` 会把同行的 tag 挤到第二行）；
    一个 bundle 组合了多个 patch 文件时按文件分组。点卡片切换右列，没有选中时右列取第一行，筛选后
    选中行被滤掉则落到第一条可见行；一行都没有说「该层无行」，全被滤掉说「没有匹配的行」。
  - **右列自上而下**：身份（名 + id + 同一套 tag）→ **该层允许的操作** → 该行的 config。
  - **编辑是渐进式的，就在这一列里**：「配置 / 插入」把右列**换成编辑器**（带「返回」），而不是在
    这一层弹窗之上再叠一个弹窗 —— 叠起来恰好会在用户最需要的时候盖住行列表（要确认是哪一行、哪个
    文件、被谁覆盖）。草稿活在编辑器里（父组件按「行 + 编辑器」做 key），因此离开即丢弃，与旧弹窗
    「取消」同义。config 编辑器把 bundle 默认留在上方（覆盖是**全量替换**，被替掉的文本必须同时可读，
    它丢掉的行使标红），insert 编辑器明说保存会**整份替换**现有列表。写入仍走同一对通道
    （`profile:setRowConfig` / `profile:addRow`），写完由属主重载层栈。
  - **操作随层给子集**，判据只有一处（`rowActionsOf`）：随包（bundle）行只能「覆盖」（复制进 profile 层
    才可编辑）、home 行只能「启用/禁用」、只有 profile 自己的行有「配置 / 插入 / 删除」；
    「+ 新增行」只出现在 profile 层的左列顶部。
  - **config 按属主分块**：`默认（bundle）` 与 `本 profile 的覆盖`，都为空时说「该行没有 config」；
    带 insert 的行给一句提示（编辑会整份替换，列表本身当前读不出来）。
  - 行的 config 文本**不进** layer 负载（那要为每一层的每一行都带上），而是选中时按需拉取
    （`profile:configInfo`）—— 与行编辑弹窗同一条路径。
- 源码面用本地 Monaco（不用 CDN），懒加载、独立 chunk，主题随 `ThemeProvider`。

## 7. 组合判定的锚：profile

**P6** 对组合、依赖或清单的判定与诊断必须带上目标 profile —— 解析链的锚是
**`(dsh, profile)`**，不是 dsh。落点：`DiagnoseOptions.profile`、`listMcpServers(ctx, profile)`、
`skillRoots(ctx, { profile })`。

脱离 profile 判定不是「少一层信息」，而是**误报**：`preSnapshotChecks` 曾在一个没有 profile 的
组合上判定，把一个在 `hamo-studio` 里跑得好好的 monorepo 聚合包报成「27 个 entry id 未知 +
3 个包无法解析」，带上该 profile 则 0 blocker（`4fe1e65`）。反向也成立：没有 profile 时该给
「这个 dsh 的机器级答案」，而不是猜某个 preset 层（`skillRoots(ctx)` 不产出 preset 根）。

## 8. 插件库：路径由谁拼、版本由谁认

**P7** 插件库里每一个**由外部字符串拼出的目录名**都必须在**拼路径处**过守卫，不能只依赖 IPC 边界：
同一个字段会在多条路径上被拼装，边界只是其中一条入口。已知的拼装点与取值来源：

| 路径 | 段 | 取值来源 | 守卫 |
|---|---|---|---|
| `archive/<name>/<version>/` | name / version | IPC 入参；任意 git 源（`github:` / `gitlab:` / `gitea:` / `gitee:` / `git+https://…`）/ 本地 zip / 文件夹包的 `package.json`；dev 包 | `pathIdentifierInvalid` / `versionInvalid`（`store/install.ts`） |
| `.trash/<name>@<version>` | name / version | 同上 | 同上（与 `dest` 同一变量、同一处校验） |
| `.pack/<name>/<version>/` | name / version | dev 包自己的 `package.json`（`packDevPackage`） | `pathIdentifierInvalid` / `versionInvalid` |
| `.import/<stem>` | stem | 用户所选 zip 的**文件名**去掉 `.zip` 后缀（`addLocalPlugin`） | `pathIdentifierInvalid` |

判据不是「含 `/` 就危险」，而是**这一段能不能让路径塌回某个已存在的祖先**：`.`、`..` 以及任意长度的
纯点号都能（`join('archive', '.', '1.0.0')` 就是 `archive/1.0.0`，`join('archive', 'pkg', '..')` 是整个
`archive/`；文件名 `...zip` 去掉后缀恰好是 `..`，于是 `.import/..` 就是 store 根）。所以
`pathIdentifierInvalid` 拒绝一切纯点号 token，`versionInvalid` 另外拒绝含 `..` 的值。这些路径随后都由
`rmSync(…, { recursive: true })` 清理过（替换归档、清 pack 目录、准备解压目录），放行一段就等于放行
一次递归删除。scoped 包名里的那**一个** `/`（`@scope/name`）是唯一合法的分隔符，它只让路径多嵌套一层。

**P8** 报告与切换所用的版本必须是**本次实际归档的那个版本**，不得用 `latestStoreVersion(…)` 反推：
它回答的是「库里最高的版本」。库中已有更高版本时（已发布的 `2.0.0` 与本地开发中的 `1.0.0` 并存），
反推会把 profile 切到**另一个构建**，并把这个号写进返回字段与提示文案，而所有消息都显示成功。
`installSource` 在成功返回里带回 `version`（`InstallResult`），`snapshotDevPlugin` 用它而不是再查一次库。

**P9** registry 侧「最新版本」以 **`dist-tags.latest`** 为准（`shared/version.ts` 的
`latestPackageVersion`），不得用版本表的下标：`versions` 是 registry 版本 map 的 `Object.keys()`，
顺序是**发布顺序（最旧在前）**，所以 `versions[0]` 是「这个包发布过的最老版本」——实测 `left-pad`
给出 `0.0.3`，而 `dist-tags.latest` 是 `1.3.0`。踩到的后果不是显示错一个号：以它为 fallback 的
更新检查会把最老版本拿去和当前版本比，于是**永远不提示更新**。显式版本（`pkg@1.2.3`）与存档版本
的选择不受此约束 —— 存档列表由 `storeVersions` 按 semver 升序给出，末位即最高。

**P10** 打包产物（`.pack/<name>/<version>/<tgz>`）按**版本**分层留存，不得按包名共用一个目录：
归档把自己对 tarball 的依赖记成 `file:<tgz>`，**修复或重建一个旧版本时要按这个路径重新解析** —— 一个
包一个目录意味着版本号一变就删掉了旧归档仍指着的 tgz，那个版本从此无法重建。**同一个版本**重复打包
仍然替换它自己那份（源码动了、号没动，留着旧的会"报成功却存着上一版"），**跨版本**各自留存。
因为版本成了路径段而该目录随后被递归删除，版本**同样**必须过 `versionInvalid`（空串会让路径塌回
"所有版本"那层，`..` 会走出去 —— 与 P7 同一条判据、同一个理由）。

**P12** **"这个路径在不在那个路径里面"必须用平台的路径语义判定，不能用字符串前缀**（`startsWith(root + sep)`）。
两侧的拼写来源不同：被比较的一方是**清单里写下的**（上一次的设置、另一台机器、手工编辑），另一方是
**当前设置**算出来的；Windows 上 `C:\Data\plugins` 与 `c:\data\plugins\x` 是同一个目录，而前缀比较说不是 ——
它把"仍然有人引用"答成"没人引用"，于是 `removeArchivedVersion` 的拒绝**静默失效**，版本被删掉，而那个
profile 的 `file:` 仍然指向它（`refstate.ts` 解析得出的悬空引用连 UI 都看不出来）。反过来，同一个前缀比较
用在**包围**守卫上时，会把根内的路径误判成根外。

唯一的判据是 `core/profile/name-guard.ts` 的 `pathWithin(root, target)`，实现走 `path.relative`：它按平台
自己比较（win32 大小写不敏感、POSIX 敏感 —— POSIX 上两种拼写**真的**是两个目录），并且不会被"名字刚好
以同一段开头"的邻居骗到（`C:\Data` vs `C:\Database`）。`pathOutsideRoot` 是它的取反，所以两个方向不可能漂移。
落点：`store/uninstall.ts` 的 `profilesPointingAt`、`profile/bundles.ts` 与 `profile/export.ts` 的 store/local
判定、`ipc/profile/transfer.ts` 的导入路径包围。

> 触发条件与数据根搬迁**无关**（已核对）：`data-root` 迁移只动 `plugins` / `skill-library` /
> `dsh/versions` 三个目录与 dsh 注册表条目，**profile 清单不在范围内**（迁移是复制，旧库原地保留，
> 所以清单里的旧路径仍然有效），也不改变任何路径的大小写。真正的触发点是**存储位置被重新拼写**
> 之后（设置里选了同一目录的另一种写法），或者清单来自另一台机器 / 手工编辑。

**P13** 从**外部字符串推出来的包名只是假设**，必须由安装结果反证，不能当成事实往下传：`installSource`
拿推出来的名字去 `node_modules/<name>` 读版本，读不到就是失败 —— 但那句失败话必须**点出真实包名**
（从 `node_modules` 里实际装到的包读出），因为用户从头到尾没输入过包名，只说「包名不匹配」等于把
猜测的锅丢给他。同一条判据管着源的类型识别：源怎么读只有一个实现（`store/git-source.ts`，纯函数、
不触网），`packageNameFromSource`、`sourceKindOf`、`repoFromSpec` 都从它取答案，渲染进程那份只用于
**输入时的即时说明**（每敲一个字走一次 IPC 不现实），两处共用同一批用例，免得「标签说 Gitee、
装的却是 npm」这种分裂。**没认出来的 git 主机仍按 git 源装**（pnpm 照单收下 URL），只是按既有的
git 归宿记账 —— 认不出来的是标签，不是可装性。

**P14** 插件磁盘占用有**两个互不可换算**的数字，谁也不能冒充谁：**插件总量**（`plugins:calcSizes`，
所有归档版本共用同一张 inode 表，共享的硬链接只算一次）与**单版本大小**（`plugins:calcVersionSizes`，
只走这一个版本）。归档版本之间通过 pnpm store 的硬链接共享文件，所以单版本之和**可以大于**总量 —— 因此：

- 不得把总量除以版本数、或用版本之和去代表总量（两种都是编造）；
- 单版本数字的语义只能是「删掉它大致能腾出多少」，界面上就这么写；
- 两者的差值只能当成**共享字节**来解释（总量 − 该版本），不能解读为「其他版本占了多少」；
- 真正无从判断时（没算总量、版本未测到）就不显示派生数字，而不是给个占位；
- 某版本**没测到**时省略该键，不要记成 0 —— 「不知道」和「空」必须能分开。

落点：`store/overview.ts` 的 `versionSizes` / `attachPluginSizes`，渲染侧换算在
`renderer/src/lib/versionSizes.ts`（纯函数、有用例，覆盖负共享、无总量、未测到三种退化）。

**P15** **「能不能启动」必须按启动真正会读的东西来判**，不能按最方便读到的那一个文件来判：
`validateComposition` 解析的是 profile 自己的 patch **加上每个 bundle 的每个 patch 文件**
（启动时会加载的那些），不是只看 profile 层。曾经只看 profile 层，于是 bundle 的
`cordis.patch.yml` 根本不是 YAML 时它照样回 `ok: true` —— 界面上写着「可以启动」，用户点了启动才炸，
这是最糟的一种回答。两条具体后果：①每个坏文件都要报，并且**带上它来自哪个 bundle**（只有一个文件时
那行话还得能读），修完一个再跑一次才知道下一个坏文件在哪，等于把修 profile 变成猜谜；②profile
**根本不存在**时报的是 manifest 错误，不是一份「空组合」的通过结论 —— 没有 manifest 从来不是干净。

界面侧同一条：诊断报告里**每一条发现都要能点到能修它的地方**，报告和「一个独立的检查器面板」
不能都声称自己说的是全部问题（两个面板说同一件事，就是一个多余的）。
**P16** **一条源必须认领作用域，不存在「兜底源」**：`@scope` 的包走认领它的那条源，其余一律走公共 npm。
曾经有过「没填作用域的源就是默认源」——这条形态有两种读法（"什么包都答" 还是 "答剩下的"），谁也说不清；
源可以有多条之后，"谁先谁后"更是没有答案。判据是：**没有归属的包不走任何私有源，直接走官方源** ——
这条路径上不存在歧义，也不需要用户去理解优先级。镜像源是**显式开关**（`catchAll`），打开时界面上写着
「所有包都从这里取，包括公共包」；它与按作用域的源**可以并存**，并存时作用域先判。
落点：`store/registry.ts` 的 `registryEntryFor` / `registryFor`（先按作用域匹配，再退到镜像源，最后才是
`PUBLIC_REGISTRY`），保存时的校验在 `ipc/app/settings.ts`（`scopeRequired` / `modeConflict` /
`duplicateMirror`）。

**P17** **同一个版本号不能同时代表两种来源**。归档里的 `name@version` 既可能来自 registry 下载，也可能
来自本地快照（`.pm-sources.json` 的 `snapshot` 标记）；后者覆盖前者，于是一句「我装的是 1.0.0」从此
无法回答是哪一个 1.0.0。判据：本地快照撞上**来自 registry** 的同名同版本时**默认拒绝**，改版本号或显式
强制才继续；撞上**上一次快照**则允许覆盖 —— 迭代同一个号是开发者的正常动作，把旧的留着只会"报成功却
存着上一版"。归档里**没有记录**（老归档）时不拦：无法证明它是发布件，就不该假借保护之名阻止。
落点：`store/install.ts` 的替换分支与 `store/sources.ts` 的 `readPluginSourceSnapshot`，快照侧在
`store/dev.ts` 的 `snapshotDevPlugin`。
