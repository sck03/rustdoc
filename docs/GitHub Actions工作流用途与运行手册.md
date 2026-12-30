# GitHub Actions 工作流用途与运行手册

2026-11-29：依赖治理已移除 GLib 漏洞忽略和旧源码豁免脚本；Tauri 2.13.0 的锁图使用 GLib 0.22.11。下文涉及旧豁免的内容仅为历史故障记录。本次完整平台矩阵和手动 Firefox/WebKit 验证见[批次记录](./archive/2026-11/2026-11-29全量重构依赖升级与空间清理.md)。

核对日期：2026-11-14。当前为 Tauri + React + Rust，数据库基线为 schema 18。以下入口以本仓库 `.github/workflows` 和 `scripts/github` 为准；源码推送、平台验收和正式发布分别执行。

## 发布入口

普通门禁与发布共用前端准备 action，保留各 OS 的资源和平台步骤。`dependency-governance.yml` 除相关路径的 main 推送和手动触发外，每周一 **02:23 UTC（北京时间 10:23）** 运行完整许可/SBOM 治理；其余日期同一时间只运行漏洞审计（无需 npm 安装和 SBOM 重建）；字体许可检查随准备/治理执行。Firefox/WebKit 重型兼容验收仍只在 `browser-compatibility.yml` 手动触发，不进入每次提交的普通门禁。

| Actions 名称 / 文件 | 系统与架构 | 结果 |
| --- | --- | --- |
| [Build Windows desktop package](../.github/workflows/windows-desktop-package.yml) | x64、arm64、all | 所选版本便携 ZIP、NSIS 安装器归档 |
| [Build Linux desktop package](../.github/workflows/linux-desktop-package.yml) | x64、arm64、all | 所选版本便携 tar.gz、deb/AppImage 归档 |
| [Build macOS desktop package](../.github/workflows/macos-desktop-package.yml) | arm64（Apple Silicon） | 所选版本便携 tar.gz、app/dmg 归档 |
| [Build Web server package](../.github/workflows/rust-native-web-server-release.yml) | 选择 linux/windows/macos/all，再选择 x64/arm64/all | React + Rust HTTP + PostgreSQL 18 客户端的服务包 |
| [Build and publish Docker image](../.github/workflows/rust-native-container-release.yml) | x64（amd64）、arm64、all | 可下载镜像或 GHCR 版本索引 |

Windows 桌面两架构使用各自 MSVC runner；Linux 两架构分别使用 Ubuntu 24.04 x64/ARM64 runner；macOS 使用 Apple Silicon runner，仅构建 arm64，不提供 Intel／universal。Windows 网页服务只开放 x64，因为当前受管 PostgreSQL 客户端仅提供 Windows x64；macOS 网页服务仅 ARM64。本地构建、资源与更新入口和 Actions 发布计划共用 `scripts/native-targets.json`。选择不存在的组合在构建前报错；all 只包含已定义的目标。

桌面和 Web 共用 [native-package-reusable.yml](../.github/workflows/native-package-reusable.yml)，它仅接受内部调用，不显示另一个手工打包入口。桌面入口默认 edition=All，只生成 Document、Sales 两版，也可单选；内部省略版本时默认 Document。Web/Docker 保持 Full 完整功能，行政人事及团队协作集中于多用户部署。Document 包含 OCR 和单证模板，Sales 不附这些资源；两版均保留 PDFium、字体及许可。桌面归档在平台后追加版本名，Full/Administration 桌面构建参数拒绝，旧发布资产不自动转换。

## 版本号与下载

1. 在 Actions 选择上表工作流，点击 Run workflow，选择要构建的源码分支。
2. 填写 version，例如 `0.1.2`、`v0.1.2` 或 `0.1.2-beta.1`；选择目标系统/架构；桌面同时选择 edition。
3. 仅下载构建产物时保持发布开关关闭。运行成功后从该次 Actions 页面下载 Artifacts。
4. 桌面/Web 选择 `publish_release`，所有所选目标成功后上传至 `v<version>` 的 GitHub Release。首次创建先使用 draft，附件上传完成后公开；预发布版本标记 prerelease。此流程不更新 latest 发布指针或自动更新通道。

版本统一进入 version.json、Rust workspace、Tauri、React/npm 锁文件、独立 OCR/Excel 工具和包内标记。归档名称形如 `exportdoc-desktop-0.1.2-windows-x64-Document.zip`、`exportdoc-web-0.1.2-linux-arm64.tar.gz`，每份附 SHA-256。CI 不自动提交源码版本；本地构建入口可直接指定 `-Version`，同步修改当前工作树的版本文件，详见[构建版本参数](../scripts/README.md#构建时指定程序版本)。来源提交另写入编译期构建标识，容器工作流通过 build-arg 传入，不影响发布号与签名更新比较。

同一版本的其它系统包可随后上传，但必须选择同一源码提交。已有标签指向另一提交或同名附件内容不同会明确失败，不覆盖旧包。重复上传相同字节会复用已有附件；重新构建若产生不同字节，应使用新版本。Unix 先 tar.gz 再上传，以保留执行位及 .app 链接结构。

## Docker / GHCR

`publish=false`：构建并验证同一镜像，上传可用 `docker load -i <文件>` 导入的 tar.gz。

`publish=true`：生命周期、真实 PostgreSQL、文件任务与重启持久化通过后，将同一个本地镜像推至 GHCR 临时唯一标签。所有所选架构通过后按 digest 合并 `ghcr.io/<owner>/exportdoc-rust-native:<version>`，并保存 container-release.json。仓库 owner 自动转小写。

`publish_latest=true`：仅允许 publish=true、architecture=all 的稳定版，更新 latest。预发布或单架构运行不会截断完整的 latest；版本索引存在且内容不同时拒绝覆盖。需要从单架构增加到双架构时使用新版本。

发布使用该次工作流的 GITHUB_TOKEN 和 packages:write。需要公开下载时由包所有者在 GitHub Packages 中设置 Public。部署命令及私有配置边界见[镜像说明](./GitHub开源发布与Docker镜像说明.md)。

## 检查与失败定位

| 工作流 | 范围 |
| --- | --- |
| [Release script validation](../.github/workflows/release-script-validation.yml) | 发布相关 push/PR/手工触发；版本、架构、发布冲突回归，脚本语法与 Actionlint |
| [Rust native delivery validation](../.github/workflows/rust-native-validation.yml) | 自动按改动范围执行 Rust/前端；手动 full 完整验证平台、服务包与容器 |
| [Dependency security and SBOM governance](../.github/workflows/dependency-governance.yml) | npm/Cargo 安全、许可、notices 和 SBOM |
| [浏览器兼容](../.github/workflows/browser-compatibility.yml) | 仅手工 Firefox/WebKit，不加入普通提交检查 |

先查看第一个失败步骤及完整日志。依赖安全错误、下载故障、工具链和平台编译问题分别处理；取消、ignored、静态语法通过不计为运行验收。

2026-11-26 Docker 2.0.3 的[运行 45734274732](https://github.com/sck03/rustdoc/actions/runs/45734274732)中，amd64／arm64 均已完成镜像构建、启动和第一轮 React／API／OCR／文件验证，随后在恢复暂存断言失败。恢复接口现返回后台任务，验证脚本仍读取已退役的同步字段。共用验证模块现改为等待任务成功，保留失败／取消阻断、离线维护和恢复后数据核对；轻量回归加入发布脚本门禁。修复后须从当前 main 重新发起 Docker 工作流，旧运行的 Re-run 仍使用旧提交；沿用原版本前确认该版本没有已发布的不同镜像，不能覆盖已有版本索引。

同日[运行 45738059787](https://github.com/sck03/rustdoc/actions/runs/45738059787)的四组 Chromium 回归通过，新增恢复测试使交付脚本总行数达到 2675，超过原有 2673 行上限。测试桩改为直接返回响应，去除重复的可变响应状态，保留全部场景；本机恢复回归与源码体积门禁通过，交付脚本总行数降至 2665，门禁阈值保持不变。

修复后的 [Docker 2.0.3 运行 45738083308](https://github.com/sck03/rustdoc/actions/runs/45738083308)已成功：原生 amd64／arm64 runner 均通过 React／API／OCR／文件验证、运行中重复部署、异步恢复暂存、独立维护容器恢复、保留数据库重启和仅凭镜像安装。镜像由提交 `99ef8336` 构建，后续提交仅精简测试桩并补充文档。GHCR 实际查询确认 `ghcr.io/sck03/exportdoc-rust-native:2.0.3` 与 `latest` 指向同一双架构索引 `sha256:48656aa4f0bf125c1b2efc2704295dc8e593141e9d3eccb1fc7d645eb747c8fa`，包含 `linux/amd64`、`linux/arm64`，两份镜像的版本与提交标签核对通过。

最终测试提交 `924b16fb` 的[发布脚本验证 45739248330](https://github.com/sck03/rustdoc/actions/runs/45739248330)与[前端交付验证 45739248358](https://github.com/sck03/rustdoc/actions/runs/45739248358)通过，覆盖发布合同、脚本套件、Actionlint、前端构建、样式／源码体积、无障碍、权限、缩放、视觉基线及四组 Chromium 回归。本批只修改脚本与文档，Rust 单元／全量矩阵按范围跳过，未重新运行各桌面平台安装包验收。

2026-11-14 复核 [运行 43404507392](https://github.com/sck03/rustdoc/actions/runs/43404507392/job/131815508870)：附件异步回归没有注入 `FileUploadPolicyProvider` 及策略客户端，界面报“文件上传服务未配置”，两个容量场景超时。夹具现显式提供 20 份测试容量并等待策略加载，再检查容量边界与部分成功后的版本；未改变产品默认容量或放宽断言。本机 72 个取消/异步场景通过。Dependabot 的 GLib 兼容性阻塞另见[依赖安全记录](./依赖更新与安全检查.md)。

修复提交 `b148b778` 的[云端验证 43573103271](https://github.com/sck03/rustdoc/actions/runs/43573103271)已成功，包含此前失败的 Chromium 回归及前端构建/布局、Rust 单元/契约/桌面组合检查；[发布脚本验证 43573103248](https://github.com/sck03/rustdoc/actions/runs/43573103248)同步通过。手动 full 矩阵未触发。

文件存储改动进入 Rust 单元/契约回归；在 `validation_mode=full` 中，Windows x64 完成当前 `office_review` 构建后依次运行 `test:oa-ui` 和 `test:file-storage-ui`。后者验证存储设置、55 份人事附件分页、HTTP Range、迁移及身份标记故障。日常 quick 不执行这组真实 HTTP/React 集成；完整 S3 厂商、外置磁盘故障和百万条容量仍需专项环境，不能将该测试描述为已经覆盖。

本地复现使用[脚本说明](../scripts/README.md)中的仓库缓存与串行 Cargo 顺序，真实 PostgreSQL 18 运行 `test-native-postgres.ps1 -PostgresBin <bin目录> -Scope All`。普通 `cargo test` 中被 ignored 的实库测试不计通过。GitHub 每个作业有独立 workspace，作业内不得让共享 target 的 Cargo 编译与测试同时运行。

2026-11-11 调整日常校验范围：纯文档提交不启动 Rust 构建；React 改动执行前端构建、无障碍、缩放、视觉与编辑/取消回归。Rust quick 运行后端库单元测试和生成契约，Tauri 宿主变动另跑宿主测试，共用 Rust 变动检查桌面组合根。完整集成、doc-test、全部特性与 OA HTTP/React 集中在手工 full 验证；选择 full 时不再重复 quick core。编译缓存按工具链和锁图恢复，并以源码 SHA 保存新结果；恢复缓存不等于检查通过。打包复用同一作业已构建的前端。

从本工作流 Run workflow 选择 `validation_mode=full`，才执行完整工作区、全部特性及 [内部平台验收组合](../.github/workflows/native-full-validation.yml)中的五种桌面、四种服务包和两种容器目标。full 组合只接受 workflow_call，没有第二个用户入口；发布工作流及其实际验收保持。日常前端和 Rust 分开并行，独立脚本/依赖门禁继续保留。

调整依据为 [2026-10-29 成功运行](https://github.com/sck03/rustdoc/actions/runs/40892157181)：核心任务 36 分 41 秒，工作区测试含编译 24 分 54 秒、全部特性检查 5 分 18 秒，缩放/视觉合计约 4 分钟。此前只有 Cargo 下载缓存，没有编译产物缓存。该数字属于旧配置；新配置的实际耗时须按之后的云端回执记录，首次冷缓存或锁图变化仍可能较长。

2026-10-25 复核 [run 40121278583](https://github.com/sck03/rustdoc/actions/runs/40121278583/job/120953136194)：主锁图的 `ctutils 0.4.3` 命中新公告 `RUSTSEC-2026-0385`，涉及非常量时间掩码/比较；OCR/Excel 图未命中。独立升级到 `0.4.4` 并重生成 notices，原 MIT/Apache-2.0 许可及既有 GLib 例外保持。审计步骤保留原 JSON 报告并输出依赖、公告和修复版本摘要，不用忽略公告消除失败。主工作区库存标为 `rust-workspace`，与桌面实际运行图分别检查。

历史上 2026-10-30 的日常 Rust 验证曾运行完整非 Tauri 工作区；2026-11-11 已改为 quick 库单元测试及契约、full 完整集成，以上文当前分工为准。原生库清单、字体、模板、工具链和相关准备脚本仍参与路径判定；Firefox/WebKit 仅手工执行。

同日 [run 40167194980](https://github.com/sck03/rustdoc/actions/runs/40167194980/job/121090563126) 的新增嵌套 Git 保护回归在 Linux 清理隐藏 `.git` 夹具时失败。清理精确的自建夹具使用 `-Force`，Windows 也将该夹具标为 Hidden 以覆盖同一边界；正式包的 Git 保护规则不放宽。

2026-10-08 复核 [run 37550212861](https://github.com/sck03/rustdoc/actions/runs/37550212861)：发布合同中的清理测试在 Ubuntu 删除测试用 .git 文件时报“隐藏/只读项”。Linux 将点文件标为 Hidden，测试释放自己创建的单个文件时需要 -Force；修正测试清理，并在 Windows 显式设置同一隐藏属性复现和回归。正式清理器的 Git/数据保护保持不变，不能为让测试通过而允许删除真实仓库。

同日复核 [run 37512895890](https://github.com/sck03/rustdoc/actions/runs/37512895890) 的 rustsec-workspace.json：yoke-derive 0.8.3 被撤回，触发 --deny yanked；OCR/Excel 图没有该阻断。独立定向升级为未撤回的 0.8.4（Unicode-3.0）并同步锁文件/notices，三份锁图按原审计参数通过。GLib 既有单项例外及源码前置检查保留，不新增豁免。

2026-09-29 核对 [run 36503387531](https://github.com/sck03/rustdoc/actions/runs/36503387531)：脚本套件输出 `Success: true`，但 GitHub PowerShell 包装器仍返回 1。原因是缺少构建产物的反向测试留下预期的 `$LASTEXITCODE=1`；后续检查通过未清除它。套件改为通过共用进程执行器隔离 PowerShell 回归，检查子进程真实结果，全部通过后显式返回 0。发布合同回归使用 Actions 相同的调用及退出码传播方式，验证成功和真实语法失败；不放宽文件保护、依赖、权限或发布检查。

2026-09-25 核对 GitHub run 36044362655：`Audit Rust lock files` 被 glib 0.18.5 的 [RUSTSEC-2024-0429](https://rustsec.org/advisories/RUSTSEC-2024-0429) 阻断，SBOM 未生成是连带结果。Tauri 2.11.6 的 GTK3 图使用该版本；修复版本 glib >=0.20 与此依赖图不兼容，0.18 分支没有发布修复。受影响 API 为 VariantStrIter/array_iter_str，当前项目及其它锁定依赖源码没有引用它们。`verify-rustsec-glib-exception.mjs` 为单项风险例外准备了保守检查：固定 Tauri/glib 版本，任何其它依赖或项目出现受影响符号即失败。源码检查不等于修复或形式化不可达证明；例外是否启用必须记录本次决定，不能全局关闭 unsound/yanked 门禁。

2026-10-23 升级重新评估：Tauri `2.12.5` 的 Linux GTK3 图仍锁定 glib `0.18.5`；扫描新锁图 21,298 个 Rust 源文件，项目与其它依赖仍未引用受影响 API。继续保留同一项既有例外，没有新增豁免；主图、OCR 与 Excel 的 unsound/yanked 审计按原参数通过。这不是上游修复，也不替代 Linux 实际运行验收。

## 签名与验收边界

2026-09-25 修复 run `36081725495` 的相邻仓库链接依赖：证据链接改用本仓库保留的 C# 对照源码，干净 checkout 即可校验。修复 run `36081725496` 时启用上述单项 GLib 例外：先验证固定版本和所有锁定依赖源码，再仅对主锁图传入 `--ignore RUSTSEC-2024-0429`；OCR/Excel 审计不豁免，`unsound`/`yanked` 及其它公告继续阻断。本机扫描 22,212 个 Rust 文件通过；这不表示上游漏洞已修复，Tauri/GLib 升级时必须移除或重新评估例外。

GitHub Release 附件供人工下载安装，不启用 Tauri updater 通道。系统级 Authenticode、Developer ID 和 Apple 公证不执行；Tauri 的签名/固定公钥校验保留，正式升级须另按[更新合同](./Tauri正式更新签名与发布配置.md)验收。

只有对应 OS/架构成功运行的 GitHub 结果才作为该项证据；本机 GNU 构建不替代 Windows MSVC，编译不替代 Linux/macOS/ARM64 真机、输入法、PDF/打印与更新验收。
