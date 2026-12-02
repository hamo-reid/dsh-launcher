# 发版流程（Release）· DSH Launcher

分支与发版基线模型见 [BRANCHING.md](./BRANCHING.md)；本文档是对应**可执行命令**。核心要点（与 BRANCHING.md 硬性约定一致）：

- **发版 tag 一律从 `release` 分支打**，不在 `dev` 打。
- **发版完成 = `main`/`release`/`dev` 三分支对齐**（`git push origin release:main`）。
- 必须用 **annotated tag（`-a`）** 并 `-F` 携带 changelog，GitHub tag 页才显示说明。

`release.yml` 在**推送 `v*` tag** 时触发：完整检查 → electron-builder 打包 Windows
分发物（portable 单文件 + win-unpacked 目录 zip）→ 创建 GitHub Release 并上传。
tag 版本必须与 `package.json` 的 `version` 一致（workflow 会校验）。

每一次发版都有**一份中英文 changelog**（中文在前），作为**唯一来源**同时喂给：

- **annotated tag 的 message** → GitHub **tag 页面**显示版本说明；
- **GitHub Release 的正文（`body_file`）** → **Release 页面**显示同一份。

所以两处永远一致。改版说明 = `docs/releases/v0.1.x.md`（文件名即 tag 名）。

## 步骤

```bash
# 0) 确保基于最新 dev
git checkout dev && git pull origin dev

# 1) bump 版本（示例发 0.1.5）
#    手动把 package.json 的 version 改为 0.1.5

# 2) 撰写 / 更新本版 changelog（中英、中文在前，按文件顶部模板）
#    docs/releases/v0.1.5.md

# 3) 提交（版本 + changelog）
git add package.json docs/releases/v0.1.5.md
git commit -m "chore(release): bump version to 0.1.5"
git push origin dev

# 4) 把发版基线切到 release —— 发版 tag 从这里打，勿在 dev 打
git checkout release && git merge dev
#    此时放行 fast-forward（release 落后于 dev），不应产生合并冲突

# 5) 打 ANNOTATED tag，message 直接读该 changelog
#    `-a` 必须：轻量 tag 在 GitHub tag 页不显示 message；
#    `--cleanup=verbatim` 必须，见「注意事项」——少了它 tag 页会丢掉所有标题。
git tag -a v0.1.5 -F docs/releases/v0.1.5.md --cleanup=verbatim

# 6) 推送分支 + tag（推送 tag 即触发流水线）
git push origin release v0.1.5

# 7) 发版完成 = 三分支对齐（最关键，防止 main 再次落后）
git push origin release:main
```

## 注意事项

- **必须用 annotated tag（`-a`）**：轻量 tag 在 GitHub 的 tag 页面不显示 message。
  Release 正文由 workflow 读 `docs/releases/<tag>.md`，与 tag message 保持一致。
- **打 tag 必须带 `--cleanup=verbatim`**：`git tag -F` 默认按 `strip` 清理，会把
  changelog 里**所有 `#` 开头的行当注释删掉**——也就是标题与**每一个 `####` 分类标题**，
  于是 tag 页只剩一串没有归属的条目，与 Release 正文对不上。
  `v0.5.0-beta1` 起都带上了它；此前的历史 tag（`v0.1.3`–`v0.4.0-beta1`）全部漏了它，
  已于 2026-10-12 逐个重打，tag message 现在与各自的 changelog 逐字节一致
  （发布记录文件本身未改）。`v0.1.0`–`v0.1.2` 那时还没有 `docs/releases/<tag>.md`，无从重打，保持原样。
- **重打已发布的 tag 必须显式给出提交**：
  `git tag -a <tag> -F docs/releases/<tag>.md --cleanup=verbatim <commit>`。
  少了末尾那个提交，`git tag -a` 会默认把 tag 打在 **HEAD** 上——重打历史 tag 时 HEAD
  几乎不可能是那个版本，于是一排历史 tag 会被全部指到同一个提交上。提交可用
  `git cat-file --batch-all-objects --batch-check` 列 `tag` 类型的悬空对象找回。
  重打后需要 `git push --force origin <tag>`：换的是 tag 对象，**它指向的提交不变**，
  GitHub Release 与其资产不受影响（已实测）。
- **tag 一律从 `release` 打**，避免 main/release 与 tag 指向不一致。
- **每次发版后必须 `git push origin release:main`**，使 `main` 永不落后于最后发版
  （见 BRANCHING.md「硬性约定」）。
- 每次发版前确认 `docs/releases/v0.1.x.md` 存在，且 `package.json` 版本、tag、文件名三者一致。
- changelog 至少要覆盖：功能改动、Bug 修复、优化、工程/架构改动。

## 产物体积（不变量）

electron-builder 把 `package.json` 的 **`dependencies` 全量装进 `app.asar`**，而渲染层的库
（monaco-editor、antd、react…）其实已经被 Vite 打进了 `out/renderer`。所以产物里同一份代码
会出现两次，第二次还是**未构建的整包**（monaco-editor 一个包 92 MB）。

因此有一条必须守住的分界：

- **`dependencies` 只放主进程运行时真的要 `require` 的包**。唯一判据是
  `out/main/index.js` 顶部那串 `require("…")`（`pnpm build` 之后看，或
  `Select-String -Path out/main/index.js -Pattern 'require\("'`）：当前是 adm-zip /
  js-yaml / pnpm / semver / sql.js / winston / winston-daily-rotate-file。
  **主进程新增一个 `require` 就必须把那个包留在 `dependencies`**，否则打包后运行时
  `MODULE_NOT_FOUND`；反过来，只有渲染层用的库一律进 `devDependencies`。
- `preload` 只 `require("electron")`，没有额外依赖。
- `build.files` 里的 `!` 剔除的是**装了但永不加载**的文件：sql.js 的 asm / browser / debug
  变体（`initSqlJs` 只 `resolve` `dist/sql-wasm.js` + `sql-wasm.wasm`）、moment 的
  locale / min / src / dist（它只经由 winston-daily-rotate-file 的 file-stream-rotator 调
  `moment().format(…)`，不切 locale）、以及所有 `*.map`。

体积侧的另外三条约定（都不是「代码变少」，而是「别再装第二遍」）：

- **`electronLanguages: ["en-US", "zh-CN"]`**：Electron 自带 55 个 Chromium 语言包（45.4 MB），
  本应用的界面语言来自设置（`src/renderer/src/i18n`，不读 `navigator.language` / `app.getLocale()`），
  所以只留两个 → 1.05 MB。**要支持新的系统语言时，改这里而不是去改 i18n 资源。**
- **`compression: "maximum"`**：只作用于 portable/NSIS 的 7z 载荷（asar 本身不压缩）。
- **主进程 / preload 也 minify**：electron-vite 默认 `minify: false`，见 `electron.vite.config.ts`；
  外置依赖仍是字面量 `require("…")`，不影响解析。

复测（`release/` 与 `out/` 都是忽略产物，可随时重建）：

```bash
pnpm pack:dir   # 或 pnpm pack:portable
# app.asar / app.asar.unpacked / portable exe 三处体积
```

`0.6.0-beta4` 之后实测：`app.asar` + `app.asar.unpacked` 合计约 **26.2 MB**（改前 219.2 MB），
其中 `out/` 13.2 MB、pnpm 9.8 MB、其余运行时依赖约 3 MB；`win-unpacked` 约 **312 MB**
（其余是 Electron 运行时本身：exe 204 MB、dxcompiler.dll 24 MB、icudtl.dat 10 MB、
`LICENSES.chromium.html` 15 MB…，不在本仓库控制范围内，删了分别踩合规与渲染兜底）；
portable 单文件 **79 MB**（改前 204 MB）。**`dsh-launcher-<ver>-x64.nsis.7z` 是 portable exe
的载荷，不是漏下的中间产物。**

再把 `out/` 往下压只剩两条路，见 `electron.vite.config.ts` 的 `dropUnusedMonacoFeatures`：
monaco 占了 `out/` 的约 9.0 MB（编辑器 7.5 MB + 两个 worker 1.5 MB + CSS 0.2 MB +
codicon 字体 0.14 MB），要么按需裁剪 contribution（≈ −1.6 MB），要么换 CodeMirror（≈ −9 MB）。

## 发布后

- 到 GitHub Releases 页确认正文与资产齐全；tag 页确认说明正常显示。
- **确认预发布语义**：`-beta` / `-rc` 等预发布 tag 应显示为 **Pre-release** 且不占用 "Latest"
  （`release.yml` 按 tag 是否含 `-` 自动加 `--prerelease --latest=false`）。
  历史 beta 若漏标，用 `gh release edit <tag> --prerelease` 补正。
- **确认三分支对齐**：`git ls-remote --heads origin dev release main` 三者应指向同一提交。
- **用发布产物做升级实测**：下载 Release 里的便携版 exe，用旧版本的数据目录验证设置迁移与数据完整
  （`typecheck` / `test` / `build` 只证明构建通过，不覆盖真实旧数据的迁移路径）。
- 清理已并入但未删的 feature 分支（`git push origin --delete <branch>`），见 BRANCHING.md「待清理」。