# Rust 桌面平台适配与验收

> 2026-09-20：桌面已改为 Tauri 2 + React + Rust。旧 Slint 编译、截图或测试仅是历史，不作为当前交付证据。

## 稳定版本

2026-12-30：Tauri `2.13.1`、构建库 `2.8.1`、npm CLI `2.13.1`、前端 API `2.13.0`、single-instance `2.5.5`、updater `2.14.1`。Rust `1.100.1`、构建用 Node `26.13.1`；Node 不进入运行包。锁图使用 GLib `0.22.11`，无旧漏洞豁免。受管插件在 Windows 使用上游仅消息窗口，不再创建辅助顶层窗口；Linux 适配 zbus `6.11.1`，需独立 D-Bus 会话验收。见[源码记录](../third_party/README.md)和[本批验收](./archive/2026-12/2026-12-30全项目修复依赖升级与清理.md)。

## 平台边界

2026-12-30：当前前端和依赖的 Windows x64 GNU / locked Debug / Full SQLite / 含 OCR 包完成实际 PDF、OCR、完整桌面及退出回归，原包 44 文件摘要复核无差异。仅覆盖此版别与构建配置；不替代 Document／Sales、MSVC Release 或其它 OS／架构验收，证据见[本批记录](./archive/2026-12/2026-12-30全项目修复依赖升级与清理.md)。

2026-12-03：Windows x64 GNU locked Debug Full 测试包完成实际 WebView2、空白报表设计、表格编辑、CDP 中文输入、PDF/ZIP、OCR、OA、组织与关闭清理验证。菜单焦点修复包 0.1.2+git.ee44a823ec74 的完整流程及关闭清理复测通过；追加本人反审核后，源码 9d17f6cb 的 0.1.2 包位于 artifacts/native-desktop/full-test-20261203-invoice/ExportDocManager.Tauri.Full，实际 WebView2 的三种状态反审核、修改保存、越权／版本冲突拒绝及正常退出通过，已替代前一测试包。ee44a823 全平台 CI 和 9d17f6cb 前端／四组 Chromium／发布脚本门禁均通过；不把 GNU 本机或 runner 构建结果视为其它设备的原生窗口／输入法验收。完整记录见[本批验收](./archive/2026-12/2026-12-03手动批量发布与输出一致性修复.md)。

2026-11-07 本批 Windows x64 GNU / locked Release 的 Document、Sales、Full 包为 `artifacts/refactor-desktop/ExportDocManager.Tauri.{Document,Sales,Full}`，运行标识均为 `0.1.2+git.abd46f540947`。三版实际 WebView2、版别权限和退出检查通过；Full 完整业务/OCR/设计器及 16 页 PDF 渲染检查通过，正常/重复/宿主异常退出与独立窗口回归中每实例六个 WebView2 进程归零。普通字段真实拼音提交与汇率、表格数量逐键小数输入通过；表格中文/全角数字另经 WebView 组合输入验证。Windows 原生捕获仍报 `0x80004002`，表格系统候选提交时的自动化失焦待复验，不将 CDP 组合或中文粘贴等同完整系统 IME 验收。具体证据见[本次台账](./archive/2026-11/2026-11-06重构实施与验收记录.md)。

| 平台 | Rust target | 显示组件 | 验收边界 |
| --- | --- | --- | --- |
| Windows x64 | x86_64-pc-windows-msvc | WebView2 | 当前宿主另有 GNU 工具链；其结果不能替代 MSVC 发布 |
| Windows ARM64 | aarch64-pc-windows-msvc | WebView2 | runner 编译与设备运行分别验收 |
| Linux x64 | x86_64-unknown-linux-gnu | WebKitGTK 4.1 | 需 GTK、WebKitGTK、AppIndicator、X11／Wayland 环境 |
| Linux ARM64 | aarch64-unknown-linux-gnu | WebKitGTK 4.1 | 需对应 runner／设备验收 |
| macOS ARM64 | aarch64-apple-darwin | 系统 WKWebView | 需 AppKit、Retina、输入法、文件对话框与 .app 验收 |

2026-12-30：macOS 本地默认目标固定为 `aarch64-apple-darwin`，资源 RID 为 `osx-arm64`；构建、资源与更新入口共用 `scripts/native-targets.json`，拒绝 Intel／universal。Windows 上的参数和发布合同专项不作为 macOS 实机构建或功能验收证据。

窗口、路径、文件对话框、系统打开、安装器和更新进入 Tauri 平台模块；业务和 SQL 不进入界面。WebView profile 必须在受管 DataRoot 中。桌面直接连接进程内 Rust API，随机回环端口由操作系统绑定，令牌通过主窗口 IPC 读取。

`scripts/verify-native-desktop.mjs` 检查真实 Cargo 运行依赖图：包含 Tauri 和 SQLite，排除 Slint／egui、PostgreSQL 服务端适配器；Domain 保持纯业务。桌面与服务端分别构建，避免 workspace feature 合并被误认为桌面交付图。

Windows 桌面入口在 Debug 和 Release 均使用 GUI 子系统，Full 本地测试包也不创建常驻控制台；启动错误继续使用弹窗及受管日志。`scripts/test_native_desktop_shutdown.mjs` 在启动前检查实际 EXE 的 PE 子系统，避免自动化的隐藏窗口选项掩盖控制台构建。

## 数据目录迁移与软件更新

安装版的数据目录迁移在源、目标业务实例锁内办理，目标维护清单绑定本次迁移身份及逐文件摘要。锁文件及目录保持原位，源清理只删除再次核验的已复制文件，保留旧根、实例锁和封存标记；普通打开拒绝未完成目标和封存源。迁移提交后主、备配置均指向新根，已配置根缺失时停止初始化。中断复制、配置切换和源清理通过原程序重启恢复，已提交目标的新增数据不会按旧清单重写；具体文件与边界见[路径清单](./运行目录与路径存储审查清单.md)。

桌面更新的清单检查与下载共用单个任务名额，可在安装阶段开始前取消。连接时限 10 秒、读取空闲时限 30 秒，检查总时限 30 秒、下载总时限 15 分钟；完成、错误、取消或调用结束均释放名额及对应请求。界面显示取消或失败终态，失败后可重试。安装前仍复核管理员会话，签名与公钥信任合同、便携版不执行安装器更新的边界保持，操作入口见[系统设置](./系统设置分组与维护.md#运行数据目录与桌面更新)。

迁移与更新的故障、取消及资源释放回归位于 Tauri 测试模块，普通打开的维护标记检查另有真实 `Store::open` 回归。各批次的实际执行结果统一记录在[实施进度](./程序改进重构进度文档.md)，本节实现边界不替代其它 OS、安装器签名更新或实体设备验收。

## PDFium 动态库与 ABI 边界

OCR 同样按目标 OS/架构组装 Rust worker、ONNX 和模型。2026-10-15 补齐 Windows ARM64 app-local CRT，与 x64 共用显式初始化和受控管道；各目标打包后新增实际模型回归。签名/摘要和源码检查不代替各设备运行，详见 [OCR 跨平台评估](./OCR跨平台与RapidOCR评估.md)。

2026-10-15 在[原生交付工作流](https://github.com/sck03/rustdoc/actions/runs/38694473894)完成上表全部五种 target 的独立桌面构建、运行依赖检查、Document 包组装及七份真实 OCR 模型夹具。Windows ARM64 实际加载 ARM64 ONNX 和三个 ARM64 CRT；x64 MSVC 与本机 GNU 分别记录。Linux/macOS runner 未在本批执行完整窗口、系统输入法及打印操作。当批 Full SQLite / 含 OCR 测试包另通过 Tauri 页面、空白设计、保存回读、十份 PDF、员工权限及退出清理，构建与路径见本日进度。

2026-10-23 升级及审查优化后的 Windows x64 GNU / Debug / Full SQLite / 含 OCR 测试包位于 `artifacts/review-hardening-desktop/ExportDocManager.Tauri.Full`，完整 Tauri 回归覆盖人员组织编辑、确认框真实鼠标交互、中文字段、表格编辑、报表、OCR 与正常退出。16 份 PDF 共 16 页经 Poppler 渲染检查；自定义小纸张样例只验证尺寸保存和输出，内容裁切不计为重新排版通过。独立 React／Rust HTTP 回归另核对 CNY／USD 出口额、窄屏及邮件模板保存／历史恢复。ONNX Runtime `1.31.0` 的七组真实样例及异常边界为本日升级批次证据；审查批次未升级原生库。旧 `personnel-stability-desktop` 程序及资源副本已清理，App_Data 保留。实际构建标识和证据目录见[当日进度](./程序改进重构进度文档.md)。

报表维持 krilla 生成 PDF、PDFium worker 处理已有 PDF。`pdfium-render 0.9.8`（`pdfium_7881 + image_025 + thread_safe`）配合原生包 `162.0.8244`。完整原生工作流在上传 Document 包前执行包内预览、文字提取、OCR 和合并重开回归；不同目标须分别验收。

2026-10-24 模板与查询完善后的 Windows x64 GNU / Debug / Full SQLite / 含 OCR 包位于 `artifacts/project-hardening-desktop/ExportDocManager.Tauri.Full`，最终完整 Tauri 回归为 `artifacts/project-hardening-desktop-evidence/desktop-1792849624279`。16 份 PDF 共 16 页已渲染检查，包内 PDFium 的加载、页图/文字/OCR 页图、合并及错误边界通过；同一 React/Rust HTTP 的 7 页实际 PDF 翻页另有独立证据。服务端原生预览保留取消、30 秒子进程时限和 504 分类。该结果仍不替代 MSVC、其它 OS/架构 GUI、系统 IME 或实体打印，详细范围与清理记录见当日进度。

2026-10-25 发票与资源优化后的同类 GNU / Debug / Full SQLite / 含 OCR 包为 `artifacts/correctness-performance-desktop/ExportDocManager.Tauri.Full`。完整 Tauri 回归 `artifacts/correctness-performance-desktop-evidence/desktop-1792866424633`、七组包内 OCR 样例和 PDFium worker 边界均通过；16 页 PDF 全部渲染检查，15 份与上批逐字节相同，另一份仅业务日期变化。HTTP 7 页实际 PDF 的翻页、修订和授权专项另行通过；不增加其它平台、系统 IME、实体打印或 MSVC 发布验收声明，完整证据见当日进度。

同日后续完整修复包为 `artifacts/complete-hardening-desktop/ExportDocManager.Tauri.Full`，来源 `ee89fa4433c6`，仍为 GNU/Debug/Full SQLite/含 OCR。完整窗口、中文字段、表格、设计器、权限、附件、OCR 与退出回归通过；同目录 WithoutOcr 资源退出和恢复完整包均有实际验证。16 页 PDF 全部与上一同日输出逐字节一致并完成渲染查看；新 worker 的 PDFium 调用与七页实际 HTTP 页图通过。上述范围不扩大为 MSVC、其它 OS、系统输入法候选窗或实体打印支持，详细回执见进度。

2026-09-20 本地 Windows x64 DLL 与 Linux x64 ELF 静态导出检查均包含当前 19/19 个所需符号；本轮没有执行 Linux/macOS/ARM64 加载或功能调用，不据此宣称跨平台运行通过。详细平台矩阵、符号/加载/回调/资源限制检查见[《PDFium 跨平台绑定与验收方案》](./PDFium跨平台绑定与验收方案.md)。

本批实际验证统一记入进度文档。平台完整验收包括原版导航和页签、表格滚动／编辑、中文 IME、撤销与粘贴、缩放、保存取消、路径与链接拒绝、登录授权、后台任务、真实 PDF／打印、备份恢复和退出清理。未经实跑不声明通过，不执行 Windows Authenticode、Developer ID 或 Apple 公证。

2026-09-30 本地 `-Edition Full` 支持 SQLite 单机测试便携包。Windows GNU Debug `-WithoutOcr` 实際包已启动 Tauri/WebView2，核对完整导航、默认首页、人员/OA/账号/公告/通知及单证/销售 API、公告页面截图和正常退出/端口关闭；实际记录见进度文档。Full 测试包不加入正式 All、安装器和更新发布矩阵；其它平台和 OCR/打印等能力不由这次布局验证代替。

2026-10-25 后续修复的 GNU/Debug/Full SQLite/含 OCR 包为 `artifacts/project-completion-desktop/ExportDocManager.Tauri.Full`，来源 `117e2873e543`。完整窗口回归、33 张截图、16 页渲染 PDF、七组 OCR 与 PDFium worker 通过；新退出专项覆盖正常/重复/宿主异常退出及独立窗口。原始截图和测试数据按用户追加授权可在总结后清理，实施数字和清理回执见当日进度，不扩大其它平台验收声明。

2026-10-28 完整审查修复后的 GNU/Debug/Full SQLite/含 OCR 包为 `artifacts/project-audit-completion-desktop/ExportDocManager.Tauri.Full`，来源 `2c6e184808ef`，运行标识 `0.1.2+git.2c6e184808ef`。完整 Tauri、自选文件任务路径及终态、36 张界面截图、16 页实际 PDF、七组 OCR、PDFium worker 和正常／重复／异常／独立窗口退出均通过；每个测试实例六个 WebView2 进程归零、HTTP 关闭，运行依赖图 433 项通过。首次成功启动按既有规则回收包内 WebView 安装器的三项受控文件，新程序及其余资源保留。小纸张样例仍只验尺寸和既有裁切，MSVC、其它 OS/架构 GUI、系统 IME 候选窗、实体打印及 Docker daemon 不计新增通过；原始临时输出已总结后定向清理，详细计数、缓存保护和待手动删除目录见[本日进度](./程序改进重构进度文档.md)。

2026-10-28 OA 档案及审批单续办后的 GNU/Debug/Full SQLite/含 OCR 包为 `artifacts/oa-approval-desktop/ExportDocManager.Tauri.Full`，运行标识 `0.1.2+git.789c87c51878`。完整 Tauri、36 张界面截图、16 页实际 PDF、七组 OCR、PDFium worker 和各退出场景通过；每实例六个 WebView2 进程归零、HTTP 关闭，运行依赖图 433 项通过。OA 的常规一页、180 行五页审批单与可编辑模板另有真实 React/Rust HTTP 和输出回归；用户原件保留，临时截图、PDF 和隔离测试数据在总结后清理。小纸张既有裁切与其它平台／系统 IME／实体打印边界保持，详见本日进度。

2026-10-29 OA 节点决策及黑白模板重构后的 GNU/Debug/Full SQLite/含 OCR 包为 `artifacts/oa-workflow-desktop/ExportDocManager.Tauri.Full`，实现来源 `c06ad645a85d`。完整 Tauri、36 张截图、16 页 PDF、七组 OCR、PDFium 和退出回收验收通过，运行依赖 433 项。另验 OA 单页/五页/六页节点审批单、真实网页模板恢复及财务核对。前一日的 OA 测试包已核验清理，实际程序/业务资料保留；边界与清理回执见[当日进度](./程序改进重构进度文档.md)。

2026-10-29 发布定义/节点图/schema 9 重构续办后的新包为 `artifacts/oa-rebuild-desktop/ExportDocManager.Tauri.Full`，来源 `6402f9ba`，仍为 GNU/Debug/Full SQLite/含 OCR。完整 Tauri、36 张界面截图、16 页实际 PDF、七组 OCR、PDFium 与各退出场景通过，运行依赖 433 项；六类申请、资源分工、窄屏提交历史另经真实 React/Rust HTTP 回归。旧 `oa-workflow-desktop` 测试包由新包替代，原程序和业务资料继续保留。小纸张裁切、其它平台、系统 IME 候选窗和实体打印的验收边界保持，见本日进度。

2026-10-29 组织任职/schema 10/单位授权集成包位于 `artifacts/oa-integration-desktop/ExportDocManager.Tauri.Full`，使用本批工作树构建，版本标识为 `0.1.2+git.e3ca1e0d1a43`（提交前父版本，不是已提交的新代码标识）。Full/SQLite/Debug/含 OCR 的真实 WebView2 回归通过：中文字段、表格编辑、私有模板、付款与报销输出、人员删除限制、账号权限变更重新登录、OCR 和正常退出/HTTP 关闭。原始桌面结果在 `artifacts/edition-validation/desktop-1793278928317`，精选截图和 PDF 在 `artifacts/oa-integration-evidence`。付款、报销、金额调整 PDF 已抽查渲染。浏览器另验单位方案、跨单位流程、身份切换草稿保护与自然到期。computer-use 的 `@oai/sky` 运行组件缺失，系统 IME 候选窗未验收；本批不扩大 MSVC 发布、其他 OS/架构、实体打印或 Docker daemon 的验收声明。

2026-10-31 schema 11 完整重构的三个 Windows x64 GNU / Debug 包位于 `artifacts/oa-completion-desktop/ExportDocManager.Tauri.Document`、`ExportDocManager.Tauri.Sales` 和 `ExportDocManager.Tauri.Full`。三版分别通过真实 Tauri/React 窗口回归；Document/Full 包含 OCR，Sales 按产品清单裁剪。Full 覆盖中文字段输入、表格编辑、空白 V3 设计、人员账号关联及删除保护、权限变更重新登录、附件、维护和实际输出。16 份/16 页 PDF 全部渲染查看；窄自定义纸张只验证尺寸保存及既有裁切，不计自动重排。运行依赖图 434 项通过，包含 Tauri/SQLite，不包含 PostgreSQL 服务端适配器或退役 GUI。正常/重复/异常/独立窗口退出全部通过，每实例 6 个 WebView2 进程归零、HTTP 关闭。

上述包由提交前的工作树构建，运行标识中的 `e9c1aa8a` 是父提交，不能当作本批源码提交号。原始日志及精选证据在 `.codex-runtime/oa-completion-20261031/`。文本经真实 WebView2 注入并验证，不等于 Windows 系统 IME 候选窗实测；computer-use 的 `@oai/sky` 缺失，此项明确保留为待验。MSVC 发布、其他 OS/架构 GUI、实体打印和 Docker daemon 生命周期未新增验收。当前精确通过范围见[本轮台账](./archive/2026-11/OA重构验收与功能保留台账.md)。

2026-11-01 审查整改后的三版 Windows x64 GNU / Release / SQLite 包为 `artifacts/oa-review-desktop/ExportDocManager.Tauri.{Document,Sales,Full}`，标识 `0.1.2+git.89f66742bc4b` 为构建时父提交，包含本批工作树实现。三版 WebView2、Full 包内七组 OCR、PDFium 与正常/重复/异常/独立窗口退出通过；各实例六个 WebView2 进程归零、HTTP 关闭。依赖图 434 项，Tauri 2.12.5/SQLite。16 页桌面 PDF 已渲染检查，窄纸张沿用既有裁切边界；主程序各 33.1 MiB，三包共约 386 MiB。过期 Debug 程序/资源按摘要清理，旧 App_Data 保留，详细清单及回执见本日[进度](./程序改进重构进度文档.md)。

本日 `@oai/sky` 导入与原生窗口清单恢复，可访问性测试参数能够读取控件；原生捕获接口持续返回 `0x80004002`，点击缺少坐标几何，系统 IME 候选窗仍待验。此次真实 WebView2 中文文本检查不替代原生拼音组合验证，也不扩大 MSVC、其他 OS/架构 GUI、实体打印或 Docker daemon 验收声明。

## 2026-11-05 二期界面最终程序包

三版当前程序位于 `artifacts/native-desktop/ExportDocManager.Tauri.{Document,Sales,Full}`，均为 Windows x64 GNU / locked Release / SQLite。Document、Sales、Full 的最终真实 WebView2 回执分别为 `desktop-1793871230932`、`desktop-1793871240228`、`desktop-1793871769529`。Document/Sales 运行标识为 `0.1.2+git.543c0b3255f9`，Full 为 `0.1.2+git.c873f16e78a8`，以实际包的标识区分构建批次。Document/Full 含 OCR，Sales 按版别清单裁剪；Full 仍仅为单机测试包。

Full 的流程分区、保存/载入操作区与模板对齐另经实际桌面布局回归，退出后 HTTP 关闭。16 份 PDF/16 页全部渲染查看，正常票面及内容已约束在纸内的小纸张样例无裁切。账号撤权重新登录、制单回读和模板回读的测试刷新改用 CDP `Page.reload`，避免执行上下文销毁导致的脚本超时；业务断言和时限保持。最终摘要及临时输出清理回执见[二期记录](./archive/2026-11/二期重构验收与清理记录.md)。本批不增加 MSVC 发布、其它 OS/架构 GUI、系统 IME、多显示器 DPI、实体打印或正式安装器升级的通过声明。

## 2026-09-28 Windows 退出清理

2026-10-27 的新 GNU/Debug/Full SQLite/含 OCR 包为 `artifacts/review-completion-desktop/ExportDocManager.Tauri.Full`，来源 `a1814e57e871`。完整 Tauri、HS／历史维护和未确认文字保存、37 张截图、16 页渲染 PDF、七组 OCR、PDFium worker 及正常／重复／异常／独立窗口退出通过；各实例 WebView2 归零、HTTP 关闭。`@oai/sky` 包缺失，系统 IME 候选窗未由 computer-use 检查，仍不扩大 MSVC／其它 OS/架构／实体打印验收。详细范围、小纸张裁切限制和清理回执见本日进度。

`desktop_runtime` 区分运行、正在清理和清理完成；并发退出只启动一个清理线程，其余请求继续等待。后端关闭在工作线程执行，当前外层最多等待 55 秒，覆盖 HTTP 35 秒、服务清理 10 秒和运行时关闭 5 秒并保留错误日志；退出前显式销毁 WebView 窗口，让 wry 关闭平台控制器，不依赖 `App::run` 直接退出进程后的 Rust 析构。

`scripts/test_native_desktop_shutdown.mjs` 在隔离 DataRoot 启动实际 GNU Release EXE，通过 WebView2 CDP 检查 React 登录页和退出事件，记录对应进程及 HTTP 端口。两次正常退出、一次连续 12 次退出 IPC、一次只终止宿主的异常退出均观察到本实例 6 个 WebView2 进程归零、HTTP 监听关闭；期间独立测试窗口持续响应，最后也正常清空。该结果证明本机测试场景，不能推导为所有崩溃条件或 Linux/macOS/ARM64 已验收。
