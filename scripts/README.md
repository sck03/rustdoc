# 脚本使用说明

2026-12-31：`test:hs-annual-import-ui` 验证清空确认、本人预检释放、重试、离页及身份切换，已进入维护回归。`EXPORTDOC_NATIVE_HTTP_TEST=1 node scripts/test_hs_transfer_ui.mjs` 在当前 `office_review` 夹具上验证真实 React 导出、另一隔离库回导、文件名、重复导入、坏包和认证；须先按现有入口构建并使用受管独立夹具副本。`measure_native_workloads.mjs <Full包目录> --annual-only` 单独测量 12,000 行年度导入三阶段及提交中的查询；不加该参数还运行既有审计、Excel、PDF、OCR 和知识样本。字体维护工具仅在显式资源更新时使用，普通构建验证已提交子集摘要。实现与验收见[本批记录](../docs/archive/2026-12/2026-12-31导入一致性并发与资源优化.md)。

年度测量的两库共用 `lib/hs-annual-workload.mjs`，不复制解析和断言。设置 `EXPORTDOC_CAPACITY_HS_ANNUAL=1` 后执行 `test-native-postgres.ps1 -Scope Capacity -Configuration Release -HistoryRows 1000 -Rounds 50 -PostgresBin <18.x/bin>`，四连接组会在普通容量场景之后运行相同的 12,000 行年度样本，禁止对年度探测自动重试 429。两组负载分别保存结果。

2026-12-30：`audit-npm.mjs <package目录>` 审计完整 npm 锁图，包含构建依赖；Web 入口为 `npm --prefix apps/export-doc-web run audit:dependencies`，执行失败不会作为通过。私有注册工具的本地 `apps/license-keygen-tauri/audit-dependencies.mjs` 独立刷新并严格审计完整 Cargo 锁图，复用公开报告解析器，源码与 KEY 不进入 GitHub。`test:concurrency-feedback` 纳入分类候选项九种权限／失败／冲突场景；缩放脚本在中断时即时保留结果、控制台、HTML 和可用截图，只有完整完成才标记成功。当前全量验证及定向清理见[本批记录](../docs/archive/2026-12/2026-12-30全项目修复依赖升级与清理.md)。

独立单一窗口操作机：双击 `scripts/build-single-window-station.cmd`，或运行 `pwsh -NoProfile -File scripts/build-single-window-station.ps1 -NoPause`。默认生成 Windows SQLite 便携包，保留产地证外部 Excel 导入与模板下载；使用 Windows 系统界面字体，不携带界面 WOFF2、报表 OTF、PDFium 和 WebView2 离线安装器。目标电脑需安装 WebView2；离线安装包可通过 `-IncludeWebView2Installer` 显式加入。GitHub 手动入口为 `single-window-station.yml`，不进入 Document/Sales 默认发布矩阵。使用与验收边界见[单一窗口操作机](../docs/单一窗口操作机.md)。

SingleWindow 保留申报默认值、Excel 识别方案和关于，不提供“资料与工具”组、独立文件任务工作区、备份恢复、系统维护或“运行与数据库”设置（含文件存储维护）。`document.jobs` 仅支持模板下载和文件保存的内部任务，操作机原生权限目录不包含 `system.backup`；其他产品沿用原有能力。保护或迁移操作机数据前先正常退出程序，再保存整个 `App_Data`，不能仅复制活动 SQLite 数据库主文件。

2026-12-29 更新。浏览器脚本使用 Node.js 26。独立 Chromium 测试通过 `await using profile = createChromeProfile(repoRoot)` 取得本次运行专属的 `profile.path`，先关闭浏览器，再由作用域退出时回收目录。共用 React 夹具在 `Temp` 下隔离 Playwright 配置与构建文件。浏览器关闭时回收配置，脚本成功退出时删除本次生成的 JS 和 CSS。失败时可在 `Temp/build-*` 中检查构建文件。截图和报告单独保存。`test-native-postgres.ps1` 的团队流程启用 `information`。详见[回归与资源清理记录](../docs/archive/2026-12/2026-12-29全量验证与测试资源清理.md)。

2026-12-26：`test:workbench-information-ui` 增加响应丢失后续编不重复、PNG 图片上传/预览/本人下载/移除、精确日期移动、日程类型切换、子任务、订阅提交锁及 RSS 输出。仍使用同一隔离 HTTP 夹具；先以统一仓库 `CARGO_HOME` 构建当前 Web 和 `cargo build --locked -p export-doc-server --example office_review --no-default-features --features information`。`test-native-postgres.ps1 -Scope Workbench` 与 SQLite 复用私人图片、摘要查询和回执合同，只复测受影响范围。日历/Markdown 分包须核对首屏静态依赖。清理前按精确计划检查进程、链接、Git 和保留摘要，不能直接执行默认全 target 清理。

2026-12-24：`test:workbench-information-ui` 验证真实 React/HTTP 的个人事项、续编、日程、笔记与资讯转任务、只读拒绝及阅读状态隔离。先以仓库 `CARGO_HOME` 串行构建 `cargo build --locked -p export-doc-server --example office_review` 和 Web；与 Cargo 并行运行时通过 `EXPORTDOC_OFFICE_REVIEW_BINARY` 指定 `.codex-runtime` 内的独立程序副本。该专项已进入手动 native-full-validation，不扩大普通 Chromium 回归组。`test-native-postgres.ps1 -Scope Workbench -PostgresBin <PostgreSQL18/bin>` 在独立库验证同一私有工作台合同与 Storage 筛选/回收；`cargo test --locked -p export-doc-storage --test workbench_performance -- --ignored --nocapture` 单独测量 1,000/10,000/50,000 条个人事项，结果不代替功能门禁。

2026-12-17：`npm --prefix apps/export-doc-web run test:invoice-editing` 增加同名档案复制、CRM 跨页版本、撤权与筛选取消、唛头迟到响应回归，已纳入四组 Chromium 门禁。`business_service` 和真实 PostgreSQL `team_service` 共用同名资料及批量回滚合同；同批 Cargo 操作统一使用 `.codex-runtime/cargo-home` 并串行执行。完整实现、门禁与清理见[本批记录](../docs/archive/2026-12/2026-12-17档案发票一致性与重构验收.md)。

需要真实 HTTP 验收时，先以相同 CARGO_HOME 执行 `cargo build --locked -p export-doc-server --example office_review`，再设置 `EXPORTDOC_NATIVE_HTTP_TEST=1` 运行 `node scripts/test_party_invoice_consistency_ui.mjs`。该模式额外启动隔离的当前 Rust HTTP 服务，检查同名资料目录与 CRM 批量版本冲突／重新提交；默认前端回归仍使用独立 React 夹具。

2026-12-15：`node scripts/test_office_model.mjs` 检查九类申请的回执恢复、取消和草稿删除；`pwsh -NoProfile -File scripts/generate-api-client.ps1 -Check` 核对生成契约。`test-native-postgres.ps1 -Scope All` 包含跨单位审批及批量字段查询验证，需指定隔离测试用 PostgreSQL 18 的 `-PostgresBin`。工作区、独立 OCR、Excel、打包和 PostgreSQL 测试串行使用同一仓库 Cargo 缓存；只有已复制出的独立包可与编译并行。验收见[本批记录](../docs/archive/2026-12/2026-12-15回执依赖与空间治理.md)。

`test-native-postgres.ps1 -Scope All` 在独立数据库运行候选人员权限与办理交接回归。只复测这组用例时使用 `-Scope ProjectRefinement`。两个入口复用同一测试文件。

2026-12-01 全量验收：`npm --prefix apps/export-doc-web run test:regressions` 串行执行四个现行 Chromium 分组；CRM 导出和取消操作回归共用 `apps/export-doc-web/tests/fixtures/documentOutput.ts`，完整生产参数在 TypeScript 构建时检查。`test:resource-contracts-ui` 增加人员／公告票据下载、无额外刷新和切换记录取消验证；Rust `export-doc-server --test files` 验证权限、摘要／数字编号、Range、桌面保存及会话撤销。单据邮件沿用 `export-doc-mail --test policies` 和 Engine `document_package_workflow` 验证纯文本及本地 SMTP。全量结果、其他平台验收边界和定向清理见[本批记录](../docs/archive/2026-12/2026-12-01附件邮件CI修复与全量验收.md)。

2026-12-01 候选分页专项复用现有 test_supplier_lifecycle_ui.mjs、test_sales_opportunity_lifecycle_ui.mjs、test_crm_export_lifecycle_ui.mjs、test_directory_import_and_organization_ui.mjs、test_project_refinement_ui.mjs；覆盖跨页保留、超过 100 条候选、刷新后的已选值及旧页回收。HS 使用 cargo test --locked -p export-doc-engine --features excel --test tools_service；PostgreSQL feature 组合另做编译检查，不冒充实库验收。源码规模基线只在审查实际增量后更新，预算不放宽；本批验证、GitHub 根因和清理结果见[记录](../docs/archive/2026-12/2026-12-01候选选择税则预检与资源清理.md)。

2026-12-01 导入／候选专项：`npm --prefix apps/export-doc-web run test:project-refinement-ui` 验证材料字段层级、节点候选上下文、选择器页回收和 500 回执恢复；已纳入 maintenance 组。`cargo test --locked -p export-doc-engine --features postgres,excel,invoice-transfer --test invoice_transfer_consistency --test project_refinement` 验证单据包预检及 SQLite 候选／办理任务，忽略的 PostgreSQL 用例另由 `test-native-postgres.ps1 -Scope ProjectRefinement -PostgresBin <PostgreSQL18/bin>` 在隔离库执行。真实上传联调使用 `node scripts/test_invoice_transfer_http_ui.mjs`；先构建当前 Web 和 `cargo build --locked -p export-doc-server --example office_review --no-default-features --features postgres,excel,invoice-transfer`，验证认证、预检、并发冲突、重新检查与凭证单次消费。Cargo 统一使用仓库 CARGO_HOME 且串行执行；此 HTTP 脚本登记为手动专项。结果与清理见[记录](../docs/archive/2026-12/2026-12-01导入预检权限一致性与资源清理.md)。

2026-12-01 流程一致性专项：`node scripts/test_workflow_consistency_ui.mjs`（纳入 `test:settings-models`）覆盖过期草稿、资格消失、节点参数、第 101 条调度与严格日期；`node scripts/test_workflow_schedule_http_ui.mjs` 使用当前 `office_review` 夹具和 Web 构建验证真实 React 请求、401／403、分页与取消。先串行执行 `cargo build --locked -p export-doc-server --example office_review --no-default-features` 和 `npm --prefix apps/export-doc-web run build`；Cargo 使用仓库 `CARGO_HOME`。现有 `-Scope WorkflowVersions` 双库夹具新增调度分页／精确查找／失败回读，`-Scope RefactorQueries` 新增模板轻量目录投影。打印、审计和运行指标沿用既有专项脚本；必要验证与清理见[记录](../docs/archive/2026-12/2026-12-01流程一致性与资源优化清理.md)。

2026-11-29 流程版本专项：`node scripts/test_workflow_versions_ui.mjs` 验证绑定版本位于前 100 条之外、失败重试、跨页比较、按需复制与取消及诊断提示；与扩展后的 `test_permission_publication_ui.mjs` 一起纳入 `test:settings-models`。`test-native-postgres.ps1 -Scope WorkflowVersions -PostgresBin <PostgreSQL18/bin>` 只执行版本摘要的隔离实库合同，与 `cargo test --locked -p export-doc-storage --test contract sqlite_workflow_version_summaries` 共用夹具。必要验证见[记录](../docs/archive/2026-11/2026-11-29流程版本权限预览与定向清理.md)。

2026-11-29 专项入口：`node scripts/test_permission_publication_ui.mjs`（已纳入 `test:settings-models`）验证目标加载失败／重试、跨页身份与版本快照、超过 20 个发布版本的选择。`test-native-postgres.ps1 -Scope PermissionTargets -PostgresBin <PostgreSQL18/bin>` 仅运行权限目标查询的真实 PostgreSQL 合同，与 `cargo test --locked -p export-doc-storage --test contract sqlite_permission_targets` 共用夹具。发票反馈、撤销和年度复核纳入现有 `test_invoice_editing_contracts.mjs`／`test_invoice_save_workspace_ui.mjs`，不另建用户入口。GitHub 旧断言与本批必要验证见[记录](../docs/archive/2026-11/2026-11-29发票反馈权限分页与CI修复清理.md)。

2026-11-29 本批必要专项：`test_invoice_editing_contracts.mjs`、`test_invoice_save_workspace_ui.mjs`、`test_editor_recovery_ui.mjs` 验证精确计算复用及导入保护；`test_approval_account_picker_ui.mjs` 已纳入 `test:refactor-lifecycle-ui`，覆盖分页选人及查询失败。`test_oa_handling_ui.mjs` 验证真实 HTTP 用途候选与办理流程；`test-native-postgres.ps1 -Scope RefactorQueries` 验证双库候选查询。具体结果与清理边界见[本批记录](../docs/archive/2026-11/2026-11-29发票审批审计修复与定向清理.md)。

2026-11-29 生命周期与分页专项：`npm --prefix apps/export-doc-web run test:refactor-lifecycle-ui` 检查导出受理后解锁、失败回执、权限取消及账号翻页保留选择，已加入 maintenance 回归组。`test-native-postgres.ps1 -PostgresBin <PostgreSQL18/bin> -Scope RefactorQueries` 使用独立 PostgreSQL 18 库运行与 SQLite 共用的账号分页、精确时间重叠和批量关联查询回归；它是定向入口，不替代 `-Scope All`。本批必要测试及清理结果见[实施记录](../docs/archive/2026-11/2026-11-29生命周期精度分页重构与清理.md)。

2026-11-29 全量升级批次：构建基线 Rust 1.100.1、Node 26.13.1；同批 Cargo 操作统一使用仓库 `.codex-runtime/cargo-home`，共享 `target/` 串行编译。`test:resource-contracts-ui` 增加打印准备取消、付款单切换和任职状态展示回归。校验与清理证据见[实施记录](../docs/archive/2026-11/2026-11-29全量重构依赖升级与空间清理.md)。

2026-11-29 资源契约专项：`npm --prefix apps/export-doc-web run test:resource-contracts-ui` 验证任务回执与提交锁、撤权取消、跨单位交接提示、OA 下载票据及预览容量；归入统一 maintenance 回归组。`test-native-postgres.ps1 -PostgresBin <PostgreSQL18/bin> -Scope PersonnelClearance` 只运行与 SQLite 共用的交接聚合合同，使用独立库。服务器默认保留完整业务，`--no-default-features` 可检查最小适配器；单项业务 feature 显式转发到 Engine，桌面用 business 聚合且排除 PostgreSQL。验证及定向清理见[本批记录](../docs/archive/2026-11/2026-11-29资源契约重构与定向清理.md)。

2026-11-29 全量实库：`test-native-postgres.ps1 -Scope All` 包含存储、组织引用、审计统计、正式保留、OA 部署、团队流程、快照恢复及真实恢复/维护界面；新增专项使用各自隔离库，不复用故障注入数据。ExternalS3 另使用专用空桶，增加错误凭据的具体安全提示和迁移不激活验证；Capacity/QueryPerformance 为独立性能测量，不混作正确性测试。

2026-11-29 一致性回归：`test:review-consistency-ui` 运行真实 React 的 HS 查询/回填取消、提交反馈、会议室/领用历史入口、本人筛选、审批错误及重试资格检查；`test:recovery-tracking-exports-ui` 增加手工任务完成后的自动任务接续。两者纳入维护回归组。容量及恢复目录的 Rust 用例覆盖目标切换、缓存复用、读取并发上限与取消。清理器默认保留 `.codex-runtime/downloads` 原始资源归档，仅显式 `-IncludePackageCaches` 纳入；`-RustTestOutputsOnly` 通过 Cargo 指纹识别已完成测试程序并保留编译依赖缓存。实际门禁与清理见[本批记录](../docs/archive/2026-11/2026-11-29一致性性能重构与清理.md)。

2026-11-28 恢复生命周期专项：`test_recovery_tracking_exports_ui.mjs` 验证显式任务优先、取消目标、便携副本删除确认和版本绑定，已纳入 `test:storage-governance-lifecycle`；`test_recovery_pagination_ui.mjs` 增加损坏恢复点禁选与健康项翻页。Rust 的备份仓库、文件迁移、提交收尾、原生维护路由及 HTTP 认证专项覆盖对应边界。实际命令、必要测试和空间清理记录见[本批记录](../docs/archive/2026-11/2026-11-28恢复生命周期与空间清理.md)，不代表本轮执行全工作区、真机或实库完整验收。

外部 S3 兼容验收：`test_s3_storage_integration.mjs` 使用显式隔离桶，覆盖并发条件创建、图片／分段文件、迁移、加密恢复及重启。SQLite 使用已构建的 office_review；`test-native-postgres.ps1 -PostgresBin <18.x/bin> -Scope ExternalS3` 验证断开原在线附件连接后，从独立 S3 备份恢复至全新 PostgreSQL 库与 DataRoot。两种入口均需 `EXPORTDOC_S3_TEST_ISOLATED=1` 和私有 `EXPORTDOC_S3_TEST_CONFIG`。配置、实际结果和设备验收边界见[局域网附件存储选型与接入](../docs/局域网附件存储选型与接入.md)；它们是内部验收入口。

老 CPU 指令兼容性：手动运行 `browser-compatibility.yml` 并设置 `storage_cpu_only=true`，仅调用独立 `storage-cpu-compatibility.yml`。固定官方 SeaweedFS 4.55/RustFS 1.0.7 Linux 归档并核验 SHA-256，在 QEMU Conroe 指令集下验证启动、12 路条件写和 12 MiB 分段下载摘要。此项不测真实 E5200 性能，也不替代 PostgreSQL 冷恢复验收。默认浏览器验收保持原范围。

ExternalS3 的 PostgreSQL 冷恢复使用测试自建 TCP 代理，要求候选服务位于 `http://127.0.0.1`。真实 React 验证备份仓库编号、错误凭证拒绝、S3 解锁、预检和恢复，恢复后核对文件摘要、主密钥、模板、旧会话和备份后新增记录。默认构建当前服务；`-SkipBuild` 仅限 ExternalS3，可通过 `EXPORTDOC_S3_TEST_SERVER_BINARY` 使用 `.codex-runtime` 内已验证的当前服务器副本，须记录来源和摘要。跳过构建不作为新的编译证据。

每个 target 可增加 `restoreMode: "Reconnect"`，验证只停旧 A、保留原 S3 在线，再由全新数据库与 DataRoot 接回原文件库；省略时验证断开旧附件路由后的本地／新 S3 重建。两种模式均核对恢复后新附件的上传和下载。

2026-11-28 文件发布一致性：`test:storage-governance-lifecycle` 新增 `test_storage_receipts_ui.mjs`，验证保存成功但刷新失败后的版本续用、状态保留和凭据清空；原存储合同增加两库正式位置切换/批量状态、单据待办计数。归档重传、回滚、重启清理和千条日志推进由 Engine 文件存储回归覆盖。macOS 网页包的 CI 先调用内部 `prepare-postgresql-macos-client.ps1`，按原生资源清单下载并校验固定 Homebrew 配方；普通构建不自动安装系统依赖。已安装的配方名称必须与清单一致，客户端复制器继续检查精确版本。

本批按用户追加要求执行全量验证，见[实施记录](../docs/archive/2026-11/2026-11-28文件发布一致性与全量验证.md)。

2026-11-28：`test:storage-governance-lifecycle` 增加 `test_backup_selection_download_ui.mjs`，覆盖恢复列表按需读取、延迟/跨页选择、草稿、回执丢失及 API origin 下载。组织引用专项复用 `test-native-postgres.ps1 -Scope Organization`，不需为本批执行完整测试；结果和定向清理见[实施记录](../docs/archive/2026-11/2026-11-28提交回执与查询一致性修复.md)。

2026-11-28 恢复契约专项：`node scripts/test_recovery_pagination_ui.mjs` 使用真实 React 和模拟 HTTP 验证准确翻页、返回首页、空页刷新导航、选择/预检失效及唯一凭证入口，已登记到 `test:storage-governance-lifecycle`。`test_async_draft_ui.mjs` 按容量保存的独立版本回执验证续编；Rust 仅执行恢复、容量、维护执行器、审批图和契约定向测试。结果、仓库格式 2 边界与空间清理见[本批记录](../docs/archive/2026-11/2026-11-28恢复契约与资源优化.md)。

2026-11-28 异步草稿专项：`npm --prefix apps/export-doc-web run test:async-draft-ui` 使用真实邮件模板/容量界面，验证客户响应乱序、手工草稿保留、过期搜索/预览/跳转拦截、策略保存版本推进及历史告警。复用受管 Chromium 和 React fixture；相关后端定向测试、清理与边界见[本批记录](../docs/archive/2026-11/2026-11-28异步草稿与备份性能修复.md)。

2026-11-28 存储恢复专项：`npm --prefix apps/export-doc-web run test:storage-governance-lifecycle` 检查任务查询恢复、跨面板刷新、取消作用域、档案复核明细、样例去重和结构化错误。`test-native-postgres.ps1 -PostgresBin <PostgreSQL18的bin目录> -Scope StorageRecovery` 仅运行档案存储实库合同及独立维护网页的真实 Cookie/CSRF、刷新恢复和终态重开验证；需要已构建 Web。完整 workspace 与全灾难恢复验收不在该专项范围，详见[实施记录](../docs/archive/2026-11/2026-11-28存储恢复稳定性与清理.md)。

2026-11-27：schema 19、OA 批量部署与独立灾备维护已实现。本批按用户要求仅做必要专项，不执行完整 workspace 测试；证据见[本批记录](../docs/archive/2026-11/2026-11-27通用申请与存储灾备重构.md)。

2026-11-26 组织删除／账号单位菜单专项：`cargo test --locked -p export-doc-engine --test organization_deletion` 验证管理员迁出后默认组织可删除；`cargo test --locked -p export-doc-storage --test organization_references` 验证真实层级、人员历史、账号和业务引用保护。真实 PostgreSQL 使用 `test-native-postgres.ps1 -PostgresBin <PostgreSQL18的bin目录> -Scope Organization`，只执行同一引用契约。前端执行 `test_account_menu_ui.mjs`、`test_unit_identity_ui.mjs`，复用 `lib/unit-context-ui.mjs` 操作账号菜单中的单位单选项；中文草稿保护在账号菜单专项通过真实内联编辑器验证。真实 HTTP 夹具构建后复制到仓库 `.codex-runtime` 并通过 `EXPORTDOC_OFFICE_REVIEW_BINARY` 指定，避免与后续 Cargo 编译共用运行中的程序文件。验证边界见[本批记录](../docs/archive/2026-11/2026-11-26组织删除与账号单位菜单.md)。

Excel 单位默认资料专项：`cargo test --locked -p export-doc-engine --features excel --test excel_company_defaults --test excel_workflow` 验证本地／上传预览保留表格名称、缺失时补当前公司、公司更名／未分配公司、真实空白模板／订舱输出和预览不写业务库。既有 Excel 工作流按现行任务契约等待备份、恢复暂存完成，并重开服务验证恢复。`node scripts/test_excel_exporter_ui.mjs` 验证设置字段移除、发票原有名称保留和重新选择出口商后保存回读；登记在 `test:identity-ui`，复用现有真实 HTTP 夹具。

2026-11-26 授权有效期定向回归：`npm --prefix apps/export-doc-web run test:license-status-ui` 覆盖终身、一年、三年、到期当天、正式授权过期、未注册试用、试用最后一天／过期、授权无效、600px 窄屏注册刷新及读取失败，已登记到 maintenance 回归组。后端执行 `cargo test --locked -p export-doc-engine --lib engine::licensing::tests`，契约执行 `cargo test --locked -p export-doc-contracts --lib`；共用仓库 CARGO_HOME 并串行运行 Cargo。仅为专项验证，不代替完整平台／数据库门禁；结果见[记录](../docs/archive/2026-11/2026-11-26授权有效期显示与清理.md)。

2026-11-26 Docker 恢复验证：`verify-native-docker.mjs --resume --stage-restore` 按现行 HTTP 202／`BackgroundJobSnapshot` 等待恢复暂存任务成功，再保存后续离线恢复的验证状态；失败或取消直接阻断。源码 Compose 部署和镜像直装共用这条路径。`node scripts/test_native_docker_validation.mjs` 覆盖任务等待、失败／取消、无效任务编号及恢复后的数据核对，已纳入 `verify-script-suite.ps1`，无需 Docker daemon 即可执行；真实容器验收仍由 Docker 发布工作流执行。

2026-11-26 维护契约定向回归：`test-native-postgres.ps1 -PostgresBin <PostgreSQL18/bin> -Scope AuditStatistics` 只建立隔离库并验证六万条审计统计，不运行全业务套件。`test_settings_models.mjs`、`test_business_feature_models.mjs` 和四项已失败的 UI 脚本覆盖设置／预览／CI 修复；回归汇总保留失败退出码，并向 Actions 控制台输出有界错误尾部。实际运行与清理证据见[本批记录](../docs/archive/2026-11/2026-11-26维护契约修复与清理.md)。

2026-11-25 稳定性定向回归：`test_business_time_model.mjs` 已登记到 `test:business-date-refresh`；`test_office_model.mjs` 覆盖日期边界与唯一办理入口，`test_editor_recovery_ui.mjs` 核对共享确认弹窗的草稿恢复，`test_approval_permissions_ui.mjs` 使用现行 `/fulfillment`。Rust 定向执行 `clock::tests`、`pdf::merge::tests`、`controlled_process`、`downloads::tests`、`files` 和 `communication_service`，不要求为本轮运行全工作区套件。资源与清理结果见[本批记录](../docs/archive/2026-11/2026-11-25稳定性资源优化与清理.md)。

2026-11-24 OA 办理责任专项：构建当前 office_review 后运行 `node scripts/test_oa_responsibility_ui.mjs`。隔离 SQLite、真实 HTTP／React 核对全部 13 种内置定义；覆盖未关联办理账号排除、8 类办理节点的具体权限错误、补齐关联后仿真成功、无办理权限的具名审批人被拒绝，以及消耗品跳过归还。不会修改现有业务数据库，未运行 PDF 下载专项。

2026-11-24 权限摘要／财务状态：`test_account_menu_ui.mjs` 增加空限制隐藏、实际限制提示、折叠授权明细及 1440／680／390 布局；`test_finance_receipt_ui.mjs` 验证审批前无接收标签、批准后待接收、办理后已接收及单卡片紧凑宽度。真实桌面仅检查权限弹窗时使用 `node scripts/test_organization_desktop_ui.mjs <Full测试包目录> --permission-source-only`，该模式不运行组织、发票或 PDF 专项。

2026-11-24 账号／财务专项：构建当前 office_review 示例和 React 后运行 `node scripts/test_account_menu_ui.mjs`、`node scripts/test_finance_receipt_ui.mjs`。前者验证账号菜单、键盘、密码和会话；后者验证财务默认方案、部门审批组合、发布、财务接收与通知列表／未读数量。均使用隔离测试数据，不运行整轮门禁或 PDF 专项。Storage 通知查询可用 `cargo test --locked -p export-doc-storage --test contract sqlite_communication_permissions` 独立回归。

2026-11-24 组织/审批配置回归：`node scripts/test_organization_oa_quality_ui.mjs` 验证真实 HTTP/React 的内置审批方案、普通员工/负责人分流、签署、组合职责、同级直接排序与 1440/1920/600 布局。`node scripts/test_organization_desktop_ui.mjs <Full测试包目录>` 只验证本批受影响的真实 Tauri/WebView2 页面、居中操作表头、排序与分流图示；使用独立数据目录，不执行整轮桌面门禁。先以同一仓库 CARGO_HOME 串行完成构建，运行中的 HTTP 夹具须复制到独立目录后才能与 Cargo 编译并行。

2026-11-23 组织/OA 回归：先构建当前 office_review 示例和 React，再执行 `node scripts/test_organization_oa_quality_ui.mjs`。使用隔离 SQLite 和真实 React 验证负责人本人分流、人员名称、列表编辑/删除、部门排序、宽窄屏操作列、单位功能授权和平台发布版本读取。两库共用组织/身份合同，PostgreSQL 18 使用现有 `test-native-postgres.ps1 -Scope All` 入口。完整结果见[本批记录](../docs/archive/2026-11/2026-11-23组织与OA重构修复.md)。

2026-11-22 账号与下载回归：`access_service` 和 PostgreSQL `team_service` 共用账号交接、管理员保留、删除及旧会话合同；HTTP `files` 验证资料票据的 Cookie/操作绑定、分块、Range 及账号删除后拒绝下载。`test_business_features_ui.mjs` 检查原件不经 Blob 和迟到票据取消，`test_batch_file_workflows_ui.mjs` 在真实 React/HTTP 中下载并逐字节核对原件。HS 清空回归覆盖超过两批编号的完整清理与知识实例保留。执行结果与定向清理见[本批记录](../docs/archive/2026-11/2026-11-22账号生命周期与下载优化.md)。

2026-11-22 导入与资源回归：`test_catalog_history_workspaces_ui.mjs` 验证 HS 预检由服务端分页/筛选及字段前后值展示；`test_business_features_ui.mjs` 验证资料分类筛选和窄屏布局。Engine 的双库共享业务合同覆盖增量缺列保留、明确空列清空、分页和消费后拒绝访问，Storage 双库合同覆盖预检行分页、容量及事务。S3 缓存取消/超时与图片回收动作分别由 Engine 回归覆盖。本批新增 `import_preview_rows` 后须使用新测试数据库；验证与清理见[记录](../docs/archive/2026-11/2026-11-22导入预检与资源一致性修复.md)。

2026-11-22 审查回归：`test_hs_transfer_ui.mjs` 覆盖联网参考首次保存、已有记录确认更新、本地字段保留、版本冲突和身份/权限切换；`test:business-date-refresh` 同时执行模型与真实 React 时钟回归，登记在统一 `session` 组。资源终态保护及 HS 写入边界进入 Engine 双库共享合同，会议室重叠、时区、纳秒、状态和损坏时间进入 Storage 双库共享合同。实际验证与清理见[本批记录](../docs/archive/2026-11/2026-11-22项目审查修复与清理.md)。

2026-11-21 工作区同步：`npm --prefix apps/export-doc-web run test:workspace-refresh-ui` 验证两类资源详情版本推进、中文草稿保留及旧版本冲突，模板来源跨页检索/选择/取消，折叠任务零请求及办公命令换客户端取消；登记到统一 `business` 组。发票保存回归另验证商品库确认期间撤权或换客户端不得写入。CRM 授权计数、提醒空值及偏移/纳秒边界由 Storage 双库共用合同验证，真实 PostgreSQL 使用 `test-native-postgres.ps1 -Scope Workflows`。范围与实际结果见[本批记录](../docs/archive/2026-11/2026-11-21工作区同步与查询精简.md)。

`node scripts/test_credit_http.mjs <AppRoot>` 需要按当前源码构建的 `office_review` 和完整 OCR/PDFium 资源，在独立测试库验证仅发票权限的信用证上传、无权限拒绝、PDF/OCR 与登录并发、请求取消后的资源恢复。结果写入 `artifacts/credit-http`。

2026-11-20 全项目复核收尾：`test_foundation_options_ui.mjs` 随 `test:identity-ui` 验证真实 React/HTTP 的职责项目分页、搜索、保存回显；设计器契约测试拒绝字符串数字和小数整数。`test_native_pdf.mjs <executable> <pdfium> <anonymous.pdf> [AppRoot]` 使用现行 `--pdf-credit-worker` 验证混合页面、同页文字/扫描图、合并和错误分类；需当前 OCR 包。`test_native_ocr.mjs <AppRoot>` 增加任务内多帧识别。已移除独立文字/逐页 OCR 旧进程入口，不维护旧测试调用。详细证据见[复核收尾记录](../docs/archive/2026-11/2026-11-20全项目复核收尾.md)。

2026-11-20 装柜与资源优化：`test_packing_credit_workspace_ui.mjs` 验证方案生命周期、非法行不丢失、精度回读及 1024/1366/1920 宽度布局；夹具加载正式共用工具样式，独立夹具截图不代替完整桌面验收。`test_container_packing_render_blocks.mjs` 验证合批几何、数值边界和资源释放，输出的构建耗时不代表 FPS。`test_supplier_overview_ui.mjs` 纳入 `test:business-features-ui`，验证分页、全局统计与旧请求隔离。Full 桌面验收使用 `lib/native-packing-consistency.mjs` 和 `lib/native-supplier-overview.mjs` 核对真实 React/HTTP、布局、分页和 PDF；后者用隔离数据验证 31 家供应商的 30+1 分页。见[本批记录](../docs/archive/2026-11/2026-11-20装柜与资源优化.md)。

2026-11-19 精度与稳定性：`test:invoice-editing` 覆盖十进制字符串输入、保存回读、5000 行编辑及舍入临界值；`test:office-ui` 覆盖附件失败后的身份锁定与重试。Rust HS 查询回归检查第 2,001 条之后的低使用次数实例，Storage 共用合同检查反馈规范化索引随写入更新。HTTP 回归验证缓冲等待、取消、发送释放，以及业务队列和响应预算占满时的独立空正文探针。记录见[本批验收](../docs/archive/2026-11/2026-11-19精度检索与稳定性修复.md)。

`test_hs_transfer_ui.mjs` 同时验证只读查询/详情不采集、不开放保存，以及有管理权限时的采集接口。`measure_native_workloads.mjs` 增加 5,000 条匿名 HS 实例、1,000 条无关反馈和 12 次查询，记录实际税则数量、延迟分位数及进程树内存采样。测量程序默认读取宿主 Release 输出；指定架构时，编译与测量保持相同的 `CARGO_BUILD_TARGET`，或通过 `EXPORTDOC_OFFICE_REVIEW_BINARY` 指向 `.codex-runtime` 中的隔离程序副本。

2026-11-19 供应商与响应资源：`test:abortable-operations-ui` 覆盖精确供货价格、保存续编、新建后更新及客户端/权限/卸载取消；`test:supplier-assessment-analytics` 检查统计不依赖最近记录窗口。SQLite/PostgreSQL 共用业务合同核对分页和精确价格，Storage 合同核对普通用户/审批者统计可见性。`test_native_docker_lifecycle.ps1` 另核对 Rust 内嵌部署资源在 Docker context 和构建阶段均存在。当前结果和清理边界见[本批记录](../docs/archive/2026-11/2026-11-19供应商与响应资源完整重构.md)。

2026-11-19 一致性验收：`test_office_model.mjs` 验证九类 OA/办公命令回执确认、取消和错误分类；`test_oa_workspace_ui.mjs` 在真实 React/Rust HTTP 中模拟已提交但响应丢失。`test_single_window_workspace_ui.mjs` 验证 201 份回执分两包导出无遗漏/重复，商机生命周期回归核对只读候选零请求。十二个界面回归共用 `lib/react-ui-fixture.mjs` 的仓库临时目录和浏览器启动。`clean-generated-artifacts.ps1 -RustTestOutputsOnly -ListOnly` 根据 Cargo 指纹盘点测试程序，完成全部编译/测试/doc-test 后才可执行同参数清理。范围及结果见[本批记录](../docs/archive/2026-11/2026-11-19前后端一致性修复与交付.md)。

2026-11-18 业务一致性：`npm --prefix apps/export-doc-web run test:sales-opportunity-lifecycle-ui` 验证商机受限报价字段、续编、重复提交、迟到响应/确认、归档分页和资源指标按需回收，纳入 `business` 回归组。`sales_service` 与 PostgreSQL `team_service` 共用 `business_consistency_contract`，验证显式关联客户限制、归档读取、游标历史及发票/HS 反馈事务回滚。Storage 查询计划回归核对两库的商机历史索引。`cargo test --locked -p export-doc-server --lib slow_json_sockets_are_bounded_and_disconnect_releases_the_budget -- --nocapture` 使用真实 TCP 慢读连接验证 128 MiB JSON 响应预算、429 和断线释放；此计数为受管缓冲容量，不是进程 RSS。完整结果见[本批记录](../docs/archive/2026-11/2026-11-18业务一致性与响应资源治理.md)。

2026-11-18 记录与计算边界：`test:document-editor-ui` 增加发票及六类主数据在切换后加载失败、旧确认失效和新记录操作的真实 React 回归；`test:concurrency-feedback` 使用正式 `ConcurrencyConflict` 错误码并覆盖文案变化、普通冲突及无效响应。`tests/ContractFixtures/invoice-profit.json` 由 Rust 与 React 共用，验证金额舍入顺序、人民币默认汇率和缺汇率行为。HTTP 上传测试检查无效会话与无权限账号均不读取正文；两库业务合同验证错编号更新拒绝及空明细不能核对。当前错误 schema 已声明可选 `code`，本批没有增加第二套契约。

2026-11-17 客户跟进与输出：`npm --prefix apps/export-doc-web run test:crm-export-lifecycle-ui` 验证跟进保存续编、创建后版本衔接、联系人跨页选择，以及 PDF/托单/单据包在来源、客户端、权限或组件生命周期变化后的对话框/请求取消；纳入统一 `business` 组。模板契约测试继续覆盖 V3 Flow 组件的字段域及错误路径。QueryPerformance 的 `current` 模式复用一次读取内的身份查询，并断言后续事项不重复读取不变身份；逐记录权限条件保留。

2026-11-17 装柜/权限方案：`test_packing_credit_workspace_ui.mjs` 增加柜型迟到响应、命令互斥、分页/搜索、输入失效和 PDF 取消；`test_permission_template_lifecycle_ui.mjs` 纳入 `test:settings-models`，验证真实 React 的客户端/权限/卸载取消、删除缓存及迟到确认。装柜分页摘要进入两库共用工具合同，关联来源的游标投影进入 Storage 共用合同；`test-native-postgres.ps1 -Scope Workflows` 在真实 PostgreSQL 18 执行。schema 18 指纹因新增索引变化，验收使用新隔离数据根。

查询性能手动验收：分别设置 `$env:EXPORTDOC_QUERY_BENCH_MODE='baseline'` 与 `'current'`，各执行一次 `test-native-postgres.ps1 -PostgresBin <PostgreSQL18/bin> -Scope QueryPerformance`。每次创建新隔离集群，SQLite 与 PostgreSQL 各用独立测试进程，输出 `QUERY_PERFORMANCE` JSON。比较每类 3,000 条/8 KiB 载荷中清理 205 条关联记录，以及 100 次审批可见性/任务读取；记录存储适配器调用数、写协调器/连接池等待、用例响应时间、Windows 进程工作集峰值。历史算法仅在忽略的手动测试中对照；计数不是逐条 SQL 数，内存包含测试初始化，耗时不等于 HTTP 延迟或生产容量。

2026-11-17：`npm --prefix apps/export-doc-web run test:payment-query-lifecycle-ui` 使用真实 React 组件验证付款确认跨记录/客户端/权限/卸载、加载失败草稿隔离、重复提交、保存后刷新不占写锁，以及查询导出的筛选与生命周期边界；纳入统一 `editing` 回归组。权限引用统计在 Storage 共用合同中验证缺失/空授权、停用账号、不同发布版本、批量参数边界与解绑，SQLite 和 `test-native-postgres.ps1 -Scope Storage` 执行同一合同。

2026-11-16：`test:audit-log-maintenance-model` 同时运行模型检查与 `test_audit_producer_lifecycle_ui.mjs`，覆盖当前审计实体选项、重复下载不缓存 Blob、卸载/客户端变化取消、生产企业保存期间切换及迟到确认。Storage 共用维护合同覆盖脱敏日志的现存发票号关联、改号/删除、编号投影与游标；`test-native-postgres.ps1 -Scope Storage` 在 PostgreSQL 18 执行同一合同。HTTP 单元回归占满阻塞线程池后丢弃真实路由请求，检查认证和备份授权仍持有并发名额。

供应商按需查询、快照回收、下载/保存取消和联系人刷新回归由 `test_supplier_lifecycle_ui.mjs` 执行，纳入 `test:business-features-ui`。独立性能测量入口为 `measure_native_workloads.mjs` 和 `measure_report_designer.mjs`，需 Windows、Python 3、现有前端依赖与受管 Chromium；不加入普通提交门禁。原生测量先以相同仓库 `CARGO_HOME`/`CARGO_TARGET_DIR` 执行 `cargo build --locked --release -p export-doc-server --no-default-features --example office_review`，再运行 `node scripts/measure_native_workloads.mjs <含OCR资源的AppRoot>`；脚本创建独立 DataRoot，仅向本次隔离库写入匿名负载。`node scripts/measure_report_designer.mjs` 使用生产 React 构建与模拟 API。两者在其它构建/重型验收退出后分别运行，输出 `artifacts/*-measurement/<时间戳>/result.json`；RSS 是约 50 ms 间隔的进程树采样下界，浏览器另记 JS 堆、交互分位数和卸载回收。样本与实际边界见[本批记录](../docs/archive/2026-11/2026-11-16审计与编辑生命周期修复.md)。

2026-11-15：`test_review_boundaries_ui.mjs` 纳入 `test:settings-models`，验证真实 React 下的利润草稿失效/迟到结果、恢复密码无操作缓存、仅发送权限和历史游标分页。发票状态事件合同在 `business_contract` 中同时供 SQLite 与 PostgreSQL 团队测试使用；网络期限测试遍历全部最终生成元数据。当前 schema 18 模型指纹已随状态历史基线更新，旧实验库仍拒绝打开。

核对日期：2026-11-28。当前使用全新 schema 19；旧实验库须另存后显式新建 DataRoot/数据库。日常文件已独立于数据库，迁机使用自包含 .edmpoint 或直接接入恢复仓库；下文带日期的旧验收条目不替代当前参数和能力。GitHub 入口与 quick/full 差异见[工作流手册](../docs/GitHub%20Actions工作流用途与运行手册.md)，本轮 CI 修复与专项见[复核记录](../docs/archive/2026-11/2026-11-28重构复核与CI修复清理.md)。

操作与 OA 手册：`node scripts/generate-oa-manuals.mjs` 从 `docs/manuals` 的 Markdown 生成 OA 管理员、OA 用户和项目程序操作说明三份同名 PDF，复用 Playwright 和受管 Noto 字体；中间文件写入 `artifacts/oa-manuals`。先准备前端依赖与字体，匿名界面来源和日期见 `docs/manuals/images/README.md`，不能将保留截图冒充本批验收。更新后逐页检查中文、分页、表格、页码和完整性。阅读入口见[操作与 OA 手册](../docs/人员组织权限与OA操作手册.md)。

普通依赖版本检查按月；完整依赖治理在每周一及相关改动/手动触发时执行，其余日期仅漏洞审计。GLib 的动态安全更新失败不受普通版本检查计划控制，详见[安全检查](../docs/依赖更新与安全检查.md)。

2026-11-12：依赖治理增加 SPDX 语法解析与 npm 审计状态回归；Dependabot 提出更新 PR，每日安全审计固定并缓存 cargo-audit 0.23.0。许可、兼容性和 notices 处理见[更新规则](../docs/依赖更新与安全检查.md)。Excel 排版维护模块为 `scripts/lib/excel-template-layout.mjs`：在维护环境导入电子表格工具，调用 `buildExcelTemplates(toolkit, repositoryRoot, evidenceDirectory)`，不增加客户运行依赖；保持输入坐标并按[填写说明](../docs/单一窗口Excel导入说明.md)验收。

2026-11-11：`test:invoice-editing` 增加控制命令串行、确认后卸载及非阻塞刷新回归；装柜／灾备测试核对无历史 mutation 保留。HTTP 正文测试覆盖慢接收、输入预算、取消及图片通道；Storage 清理只对 Windows 临时共享／锁冲突有界重试。GitHub 故障、安全升级与本批验收见[记录](../docs/archive/2026-11/2026-11-11操作生命周期与资源预算修复记录.md)。

2026-11-10 会话与资源：`npm --prefix apps/export-doc-web run test:settings-models` 包含设置、备份和任务中心的真实 React／QueryClient 生命周期检查；`test:invoice-editing` 增加 5000 行连续保存不保留 mutation 输入／响应的回归。项目待办限制进入两库共用办理合同；HTTP 上传空间和暂存清理随工作区测试执行。实现、验收与清理边界见[本批记录](../docs/archive/2026-11/2026-11-10会话权限与上传资源优化记录.md)。

2026-11-10 稳定性与 Excel：单一窗口“申报资料 → 下载 Excel 模板”提供正式导入样式；默认智能识别，发票和申报资料均可在每次导入时选择手动方案。方案在“系统设置 → Excel 导入 → 高级导入方案”管理。完整字段与限制见[Excel 导入说明](../docs/单一窗口Excel导入说明.md)，本批门禁和清理记录见[稳定性与资源精简记录](../docs/archive/2026-11/2026-11-10稳定性与资源精简记录.md)。`test_single_window_workspace_ui.mjs` 验证分区定位、版本冲突及作用域取消；`test_native_desktop_editions.mjs` 的 Full 场景验证真实桌面模板保存、Excel 方案上传和中文输入。

2026-11-10 共享控件：`npm --prefix apps/export-doc-web run test:shared-control-layout-ui` 在真实 HTTP/React 中核对长文本、待办分页与文件按钮；需先构建 `office_review` 与前端。Full 桌面验收复用同一检查并增加操作档案对齐。`test_hs_transfer_ui.mjs` 纳入 `test:concurrency-feedback`；单一窗口工作区回归覆盖版本绑定、保存/导出互斥、卸载取消及迟到下载。见[本批记录](../docs/archive/2026-11/2026-11-10导出一致性与共享控件修复记录.md)。

2026-11-10 自定义 OA：`npm --prefix apps/export-doc-web run test:oa-ui` 包含真实 HTTP/React 新建事项、表单设计、仿真发布、员工申请、审批、办理和 PDF 下载。先运行 `cargo build --locked -p export-doc-server --example office_review` 与前端构建；两库业务合同分别随工作区测试及 `test-native-postgres.ps1 -Scope Workflows` 验证。该批使用 schema 17，见[本批记录](../docs/archive/2026-11/2026-11-10自定义OA重构与验收.md)。

> 2026-09-20：当前主线为 Tauri 2 + React + Rust。原 C# 行为和脚本从只读固定提交 `ba9dbdca72590b06c5f32740e4cd58d3027578da` 及 Git 历史对照；这里的正式构建不发布 ASP.NET sidecar，不要求 .NET SDK／Runtime，不使用 NPOI。

## 本地入口

2026-11-10 模板回归：`test:report-template-draft-ui` 同时执行 `test_report_template_commands_ui.mjs`，使用真实 React/QueryClient 检查作用域取消、迟到结果、重复提交、非阻塞刷新和大文件命令缓存释放。`test:email-template-workspace-ui` 检查目录/历史分页及详情取消，`test:review-workflows-ui` 通过真实 HTTP 验证版本读取与恢复。`test-native-postgres.ps1 -Scope All` 的团队合同启用 `mail`，与 SQLite 共用邮件重名、目录分页及历史摘要/详情场景；Storage 双库合同覆盖授权筛选和 HS 游标/时间边界。知识包损坏回滚另由 `tools_service` 验证，详见[本批记录](../docs/archive/2026-11/2026-11-10模板作用域与资源优化记录.md)。

2026-11-09 知识库与资源回归：`test:concurrency-feedback` 纳入 `test_hs_example_workspaces_ui.mjs`，覆盖中文续编、卸载取消、选择时版本删除、删除期间字段锁和候选按需共享查询。SQLite 工具合同与 PostgreSQL `-Scope All` 复用实例版本/批删回滚/历史款式聚合场景。待办第二页起必须传上一页 `nextCursor`，筛选或页容量变化重新取首页。实现、验证及定向清理见[本批记录](../docs/archive/2026-11/2026-11-09知识库并发与有界资源修复记录.md)。

2026-11-09 事务与资源收尾：`test:abortable-operations-ui` 增加发票列表的关闭、切换、卸载、迟到成功/失败与 StrictMode 回归；Storage 同一合同覆盖 SQLite/PostgreSQL 申报版本聚合。GitHub actionlint 固定版本归档缓存仍逐次校验摘要，网络 504 使用有界重试。该批数据库为 schema 16，详见[收尾记录](../docs/archive/2026-11/2026-11-09事务边界与资源收尾记录.md)。

2026-11-08 并发/性能回归：`test_party_save_workspace_ui.mjs` 使用真实 QueryClient 验证刷新错误传播，并覆盖主数据分类切换、版本删除与迟到响应；`test_invoice_editing_contracts.mjs` 核对不可变行投影与完整规范化等价，输出 5000 行文字编辑耗时。`test_native_desktop_editions.mjs <包父目录> Full --without-ocr --entry-rows-only` 还通过生成客户端与实际界面验证六类主数据版本删除，然后执行中文明细、撤销、保存回读及 PDF 场景；需先重新构建包含最新前端的对应测试包。

2026-11-08 编辑恢复回归：`test:invoice-editing` 增加 `test_editor_recovery_ui.mjs`，验证真实发票工作区的显式重载、失败保留、切换记录、5000 行表头复用与备份 404 停止轮询。`test:abortable-operations-ui` 验证当前预览取消后可重试，`test:report-designer-v3` 验证缺失必要打印字段明确拒绝。旧数据库快照 WebDAV 入口和五条 API 已移除，使用完整加密灾备的“异机副本”。本批验证与清理见[记录](../docs/archive/2026-11/2026-11-08编辑恢复与资源边界修复记录.md)。

2026-11-08 网络与会话回归：`test-native-postgres.ps1 -Scope All -PostgresBin <PostgreSQL 18 bin>` 增加握手停滞、查询取消、连接复用与网络黑洞测试，使用隔离集群和独立账号。每条 Cargo 命令的默认预算为 3600 秒（含编译），避免完整团队流程接近 30 分钟时被旧预算截断，仍可通过 `-TimeoutSeconds` 指定。`test_api_client_request_contracts.mjs` 检查超时分类及长操作预算；`test_authentication_failure_events.mjs` 和真实 `test_unit_identity_ui.mjs` 覆盖注销失败保留会话、成功撤销及身份隔离。Vite 开发代理同时覆盖 `/api`、`/downloads`、健康探针和 `/openapi`。

2026-10-29 视觉门禁保留 84 个场景及文本、几何、溢出、交互、无障碍断言。GitHub Windows runner 的 `query-mobile-390` 原生日期控件差异实测为 0.331%，默认截图像素比例阈值由 0.2% 调整为 0.5%；`FRONTEND_VISUAL_MAX_DIFF_RATIO` 可显式覆盖。没有批量更新参考图来掩盖差异，失败时仍上传截图/差异/摘要。Firefox/WebKit 重型兼容验收继续仅手动触发。

| 入口 | 用途 |
| --- | --- |
| `build-windows-desktop-run.cmd`／`.ps1` | 默认生成 Document、Sales；可用 `-Edition Full` 单独生成 Full + SQLite 测试便携包 |
| `build-windows-installers.cmd`／`.ps1` | 生成 Tauri NSIS 安装器，默认 Document，也可选择 Sales |
| `build-native.cmd`／`.ps1` | 当前平台 Rust + Tauri + React 便携包；默认 Document，目录 `artifacts/native-desktop/ExportDocManager.Tauri.Document` |
| `run-native.cmd`／`.ps1` | 默认启动 Document；`-Edition Sales` 或 `-Edition Full` 启动业务员版或 Full SQLite 测试包，`-AppRoot` 可指定包目录 |
| `package-native-web-server.ps1` | 原版 React 构建、Rust HTTP 服务、报表与可选 OCR 资源；目标数据库 PostgreSQL 18 |
| `run-native-docker.cmd`／`.ps1` | React + Rust HTTP + PostgreSQL 18 容器构建、启动和停止 |
| `uninstall-native-docker.cmd` | 复用源码部署的原 RuntimeRoot，等同 `run-native-docker.ps1 -Uninstall`；移除本部署容器/网络并保留数据 |

普通用户只运行 `scripts/` 根入口；`lib/`、`prepare-*`、`verify-*`、`assert-*` 为内部组合部件。

### 维护文件分工

| 位置/命名 | 当前用途 |
| --- | --- |
| 根部 build/run/package 入口 | 用户构建、启动与打包；cmd 复用统一 PowerShell 宿主 |
| `lib/` | 构建、受管路径、部署生命周期、浏览器会话和界面场景等共享实现，不直接运行 |
| `github/` | 变更范围判定、公开源码检查及正式发布/镜像提升，供工作流复用；旧仓库初始化入口已退役 |
| `baselines/` | 源码与样式规模门禁，属于版本控制输入，不是临时测试报告 |
| `test_*`、`verify-*` | 模型、真实界面、平台与工程验证；不是安装运行依赖 |
| `prepare-*`、`provision-*` | 从中央清单准备并校验受管资源，供构建/发布复用 |

邮件模板并发回归为 `npm --prefix apps/export-doc-web run test:email-template-workspace-ui`，用真实 React 组件和受控延迟验证保存期间继续编辑、刷新失败后版本、模板历史身份及乱序响应。`node scripts/test_review_workflows_ui.mjs` 使用已构建的 `office_review` 示例和真实 Rust HTTP，检查币种分组、桌面／窄屏布局、邮件保存／历史恢复及诊断指标；其输出为隔离的 `artifacts/review-workflows-ui/<本次编号>`。运行前先完成 React 生产构建及 `cargo build --locked -p export-doc-server --example office_review`；不要与其它使用相同 target 的 Cargo 操作同时构建。

`test:concurrency-feedback` 包含 `test_packing_credit_workspace_ui.mjs`：真实 React 组件验证装柜保存续编/切换/加载取消、刷新失败后的版本，以及信用证导入/审查在切换、修订、卸载后的迟到成功与错误。`test:abortable-operations-ui` 另验证印章选择和二进制读取的资料切换、停用与卸载边界；`test_native_desktop_editions.mjs <包父目录> Full` 在真实 WebView2 核对 ArrayBuffer 字节与格式拒绝，再执行原桌面流程。SQLite 查询中断、回滚/连接复用及备份取消在 Storage 单元测试，专用查询合同由 SQLite 与 `test-native-postgres.ps1 -Scope Workflows` 共用。

`test:input-method-ui` 验证查询、参考目录、导航、弹窗、分页和色值输入在 composition/229 事件中保留输入，同时保持普通键盘动作。它进入 Chromium 编辑回归门禁；事件回归不等同于系统输入法候选窗真机验收。

同一并发门禁包含 `test_catalog_history_workspaces_ui.mjs`，核对 HS 选择时版本、原因确认、5000 条疑似作废的跨页选择与排除、年度预检分页，以及历史容量清理和切换取消。`test_report_template_draft_ui.mjs` 覆盖画布未确认文字和属性文字／数值缓冲的后台刷新、保存／离开保护及单步撤销。HS／历史用例和存储投影共用 SQLite 与 PostgreSQL 的业务合同；HS 操作说明见[年度维护与清理](../docs/HS编码年度维护与清理.md)。

2026-10-08 移除四个旧 HTML 报表 visual/pdf/pdf-pixels/print-pixels 入口及其专用阈值和解析代码：它们将 .dtpl 当 HTML 读取，不能验证当前 Rust 输出。现用浏览器定位保留在 `lib/chromium-executable.mjs`，业务资料 PDF 查看器会话仍保留。原 HTML 对照夹具不作为运行模板。

`build-native.ps1 -PreflightOnly -NoPause` 只检查 Rust、Node、curl 等构建工具。`-Configuration Debug` 用于联调，默认 Release。`-RustTarget` 明确目标架构；`-Bundles nsis`、`-Bundles deb,appimage` 或 `-Bundles app,dmg` 生成对应平台安装／应用包。安装器需要对应平台工具链。

`-SkipBuild` 只整理已经构建好的相同 profile／target 二进制与资源；Tauri 前端内嵌在 EXE 中，前端变更必须重新 locked 构建宿主，重新整理目录不会更新内嵌界面。Document 正式包默认包含 OCR；`-WithoutOcr` 仅生成明确不提供文字识别的轻量验收包，不能用它代替完整单证版验收。网页/Docker Full 继续包含 OCR。

便携/Web 组包写入 `exportdoc-package-files.json`，登记受控程序路径和 SHA-256。同目录重打包只移除已退出新清单且归属/摘要仍匹配的程序资源，清除旧 OCR 与 Web hash 文件；`App_Data`、DataRoot 用户模板、备份及私有文件不进入此清单。已修改的程序资源或模板、损坏清单、链接、嵌套 Git 和 Windows 路径别名会在复制前报错，先另存冲突内容或选择新包目录。无清单的现存运行资源或未登记的目标文件不自动接管，必须选择新包目录；不再兼容旧包归属推断。

`npm --prefix apps/export-doc-web run test:regressions` 顺序执行全部 Chromium 回归；追加 `-- editing`、`-- maintenance`、`-- business` 或 `-- session` 只执行对应组。分组共用 `lib/frontend-regression-suites.mjs`，每个脚本保留日志与退出状态，失败仍继续本组其它脚本，取消或超时清理进程树。必须从 npm 入口运行，以保留字体构建测试所需的 npm 环境。GitHub 按这四组独立运行并上传失败证据；Firefox/WebKit 继续使用手动工作流。

直接 Cargo 命令、本地打包、实库/界面回归与 GitHub 工作流默认共用仓库 `target/`；不再分别写入 `.codex-runtime/cargo-target-native` 和 `artifacts/cargo-target-native`。`CARGO_TARGET_DIR` 可显式覆盖，相对路径按仓库根解析；公共入口同时把下载缓存和临时目录放入 `.codex-runtime`。手工运行 Cargo 时也应设置仓库内的 `CARGO_HOME`，以复用脚本的下载缓存。`-SkipBuild` 会先检查主程序及所需 OCR 程序，缺失时在创建/改动输出包之前报错；所有文件复制前统一验证来源和目标边界。

Windows 批量入口默认 `-Edition All`，仅生成 Document、Sales，共用一次 React 构建及 Cargo 输出根。默认目录为 `artifacts/native-desktop/ExportDocManager.Tauri.Document` 和 `.Sales`；显式 `-Edition Full` 只生成 `.Full` 测试目录。`-OutputDir` 指定这些子目录的父目录，单版 `build-native.ps1 -OutputRoot <目录>` 直接指定包目录。每版保留自己的 `App_Data`，不能覆盖另一版本；Administration 参数仍拒绝。

### 单独生成 Full + SQLite 测试版

在仓库根执行：

```powershell
.\scripts\build-windows-desktop-run.cmd -Edition Full -NoPause
.\scripts\run-native.cmd -Edition Full -NoPause
```

输出 `artifacts/native-desktop/ExportDocManager.Tauri.Full/ExportDocManager.exe`；可直接双击运行，无需安装 PostgreSQL。数据库位于 `App_Data/Database/exportdoc-native.db`，重新构建不会删除已有数据，但旧 schema 库不能由新程序打开。此版使用独立 `com.exportdocmanager.desktop.fulltest` 身份，显示完整界面。SQLite 与 PostgreSQL 共用人员关联、流程发布、节点任务、会签/或签及禁止自批规则；管理员可以代录本公司人员申请，须由独立责任人审批。正式团队权限、事务和并发仍用 PostgreSQL 实测。

默认 Release 并包含 OCR 资源；仅检查布局时可加 `-Configuration Debug -WithoutOcr` 生成不含 OCR 的轻量测试包。Full 只通过显式参数生成，不进入 All、正式安装器、GitHub 桌面发布矩阵或自动更新频道。跨平台本地构建可使用 `build-native.ps1 -Edition Full`，每个平台仍需单独验收。

Document 使用单证概览、Sales 使用销售概览作为固定首页；Full 优先使用单证概览，没有权限时进入已授权的岗位工作页，普通员工默认进入申请与审批。根地址只负责跳转，不作为单证页面检查权限；无任何可用页面时显示权限说明。

| 版本参数 | 功能范围 | 随包资源 |
| --- | --- | --- |
| Document（单机主力） | 单证与申报、报表和相关工具，优先完成制单与交付 | OCR、单证/Excel 模板、PDFium、字体 |
| Sales（单机） | 个人外贸工作台：客户、联系人、跟进、商机、报价、供应商、邮件及相关工具 | PDFium、字体；不附 OCR 和单证模板 |
| Full（仅多用户 Web/Docker） | 完整单证、销售、行政、人事、OA 申请审批及账号/组织/权限管理 | OCR、单证/Excel 模板、PDFium、字体、PostgreSQL 客户端 |
| Full（本地 SQLite 测试） | 完整界面、公告通知及 OA 登记流程验证 | 默认 OCR、单证/Excel 模板、PDFium、字体；不含 PostgreSQL 服务端 |

后端按统一版本资源目录限制权限，管理员也不能越过产品边界；Document/Sales 不开放 OA 或账号/组织/权限，Full 多用户及本地测试版开放完整模块并按岗位授权。共用 Rust 库保留共享实现。正式安装器使用 `build-windows-installers.ps1 -Edition <Document或Sales>`，签名更新独立验收。

`-SkipMainBuild`（单版入口为 `-SkipBuild`）只复用 `target/<profile>/editions/<版本>` 下已构建的该版 EXE，校验版本及 SHA-256 构建记录。不会将最后一次 Cargo 输出复制成另一版；缺少记录或校验失败须正常重建。Document 默认提供 OCR，只有显式 `-WithoutOcr` 才生成轻量检查包。

### 构建时指定程序版本

桌面便携包、Windows 安装器、Web 服务包和本地 Docker 源码构建均支持 `-Version`，例如：

```powershell
.\scripts\build-windows-desktop-run.cmd -Edition Document -Version 1.2.3 -NoPause
.\scripts\build-windows-installers.cmd -Edition Sales -Version 1.2.3 -NoPause
pwsh -NoProfile -File scripts/package-native-web-server.ps1 -Version 1.2.3 -NoPause
.\scripts\run-native-docker.cmd -Version 1.2.3 -NoPause
```

单版/跨平台 `build-native.ps1` 同样支持此参数。接受 `1.2.3`、`v1.2.3`、`1.2.3-beta.1`；未指定时使用 `version.json` 的仓库默认值，不自动按日期或构建次数升级发布号。指定参数会在构建前同步当前工作树中的 Rust/npm/Tauri 清单及本地包锁，版本修改可随源码审阅提交；不会升级第三方依赖。`-PreflightOnly` 只检查工具，不修改版本。Docker 仅在实际源码构建时接受该参数，此操作需要本机 Node；`-SkipBuild`、停止、准备配置和恢复不能给已有镜像改版本。

`node scripts/sync-version.mjs --check` 检查一致性且不写文件。桌面和 Web 的 `-SkipBuild` 还核对已构建二进制的版本及 SHA-256；Web 记录位于相同 profile/target 的 `server-build.json`。版本不符或记录缺失时必须重新构建，不能把旧 EXE 标记成新版本。

macOS 仅交付 arm64：`build-native.ps1`、网页打包与直接 Tauri 构建入口默认使用 `aarch64-apple-darwin`，拒绝 Intel／universal 目标；资源 RID 为 `osx-arm64`，网页包 PostgreSQL 客户端也须为 arm64。发布计划、PowerShell 资源脚本及 updater 共用 `native-targets.json` 的目标声明，更新平台为 `darwin-aarch64`。Windows／Linux 的现有目标不变。跨平台参数检查不替代 macOS runner／设备验收。

“关于与支持”的版本来自正在运行的 Rust 服务，构建标识形如 `1.2.3+git.012345abcdef`。提交号在编译时获取，只表示来源提交；本地未提交修改不会产生新的提交号。源码归档可通过 `EXPORTDOCMANAGER_BUILD_REVISION` 提供提交号，Docker 对应同名 build-arg，正式容器工作流自动传入。没有来源信息时明确显示未提供；运行程序不调用 Git。发布号仍用于 Tauri 更新比较，构建标识用于核对来源，两者分别维护。

## 桌面启动检查与资源

桌面业务库统一位于 `App_Data/Database/exportdoc-native.db`，实例锁位于 `App_Data/Locks`。旧位置出现数据库或伴随文件时拒绝启动，不自动搬迁或覆盖；Database 目录仅有 WAL/SHM 时也拒绝初始化。重建使用明确的新 DataRoot，不要手工只移动正在使用的主文件。WebView 内部数据库保留在 `WebView` profile 中。

便携包重复构建保留已有 `App_Data`。当前只接受全新 schema 19，旧库和旧 schema 备份不兼容；只有数据库不存在才初始化，空文件或损坏库不覆盖。需要重建时退出旧程序，保留需要的原目录及备份，再显式使用新 DataRoot；不要修改版本标记。初始化错误及 panic 显示错误和日志位置，日志为 `App_Data/Logs/tauri-bootstrap-error.log` 或 `tauri-errors.log`；不可写时明确提示。

Windows 在创建 Tauri 窗口前检查系统最低版本和 WebView2。Document／Sales 等默认完整 x64 便携包携带原版固定清单验证的微软离线安装器；SingleWindow 默认不携带，可用 `-IncludeWebView2Installer` 加入。携带安装器时，缺少 WebView2 会显示安装／退出选择，保留取消、繁忙、超时和需重启处理。构建时核对微软签名、版本、大小和 SHA-256。Windows GNU 构建同时携带 `WebView2Loader.dll`。

便携版在系统检查、随包资源检查、后端启动和主 WebView 窗口创建成功后，后台自动移除本包 `WebView2Runtime` 内的离线安装器、校验清单及说明，最后删除空目录；当前可回收约 203 MiB。安装取消、失败、要求重启或启动检查失败时保留安装器。清理失败写入受管日志，下次成功启动重试，不阻断使用；未知文件、子目录和链接不自动删除。系统 WebView2、`WebView2Loader.dll` 和 `App_Data/WebView` 保留。开发仓库的安装器来源与原始发布压缩包保持完整；将已清理的目录拷到另一台缺少 WebView2 的电脑时，需重新解压原始完整包或安装微软 WebView2。

程序随后读取本包资源清单，核对中文字体、PDFium 及已声明的 OCR 工具、ONNX 和模型。Windows x64/ARM64 OCR 分别携带四个和三个对应架构的 app-local CRT DLL，不安装全局 .NET 或整个 VC 运行库。Linux 使用 WebKitGTK 4.1，macOS 使用系统 WKWebView；其它平台必须在对应 runner／设备验收。OCR 选型、网页上传和各目标边界见 [OCR 评估](../docs/OCR跨平台与RapidOCR评估.md)。

`eng/native-runtime-packages.json` 固定已校验来源及签名的原生资源归档版本和 SHA-512。NuGet 在此只是原生 DLL／so／dylib 的下载载体；不复制托管程序集，也不执行 dotnet restore。不要把 NuGet lock 的“内容哈希”直接当成签名后整个归档的哈希。PowerShell 打包器和容器资源准备都读取这份清单。

共享字体、Excel 模板、原版报表模板、PDFium、notices 和 OCR 资源通过 `lib/native-package-resources.ps1` 组装，桌面与网页服务不维护重复清单。临时文件和下载缓存写仓库 `.codex-runtime/`。AppRoot 与 DataRoot 显式传入；桌面 WebView profile 写 DataRoot/WebView。

字体准备复用 `lib/verified-download.mjs`：流式下载并核对 SHA-256，单文件最多 32 MiB、总时限 120 秒，支持取消和并行独立临时文件；坏摘要、超限、超时或取消均保留原字体并清理本次临时文件。`node scripts/test_verified_download.mjs` 验证这些边界，随脚本套件执行。

提供报表的产品及前端视觉/缩放夹具使用已核验的 Noto Sans 400/500/700 完整 WOFF2，生产构建还发布 Noto Serif 400 WOFF2 供衬线选择；PDF 使用对应受管 OTF。Windows SingleWindow 根据产品资源配置使用系统 UI 字体及通用／单一窗口路由，不嵌入 WOFF2 和其他业务页面。`npm --prefix apps/export-doc-web run build` 通过 prebuild 自动准备并校验字体，首次克隆、桌面和 Docker 共用同一入口；字库缓存准备不等于全部写入操作机成品。Docker 构建前复制准备脚本、下载器与字体清单。单独首次运行视觉或缩放检查仍先执行 `node scripts/provision-report-fonts.mjs`。`test:font-build` 验证两种界面字体 profile、首次准备、缓存复用、坏摘要阻止编译和 Docker 输入契约；真实镜像构建仍须 Docker 环境。视觉检查固定 `zh-CN` 与 `Asia/Shanghai`，字体加载失败直接报错；夹具使用正式 route 样式入口，更新参考图检查布局和文字，不放宽像素阈值。

`npm --prefix apps/export-doc-web run test:filter-typography-ui` 要求先完成 React build 与 `office_review` locked 构建；复用隔离的真实 Rust HTTP/React 宿主，在 390/1024/1440 检查授权导航及流程分区的筛选同行、溢出、透明查找框和实际 Noto 字形，并按 manifest 验证四份完整 WOFF2 的唯一摘要集合。等待主体和可见加载态结束后，为每个桌面路由保存截图。输出写入 `artifacts/frontend-filter-typography-ui`；此回归不替代系统 IME/DPI 或全部业务编辑状态验收。

七份默认业务报表统一为 `.dtpl`，包含竖向 A4 双联工厂付款单。开发维护源为 `lib/default-report-designs.mjs`，通过 `node scripts/generate_default_dtpl_templates.mjs` 重建容器，再运行 `node scripts/test_report_designer_v3_contract.mjs` 校验设计器读写与尺寸保留。生成源和七份资产同时提交；旧 HTML 仅可作只读版式参考，不进入目录或发布包。

## 网页与 Docker

文件存储管理见[文件与容量](../docs/文件存储与容量管理.md)：`--file-store-root archive=<现存独立目录>` 或 `EXPORTDOCMANAGER_FILE_STORE_ROOTS` 登记扩容位置，Compose 挂载参考 `deploy/rust-native/file-storage.override.example.yml`。默认保留数据卸载使用 `scripts/uninstall-native-docker.cmd`；Linux 部署可使用服务器 `--print-uninstall` 输出对应目录的卸载脚本。默认不删数据库卷、附件、密钥、备份或共享镜像。普通数据库快照必须连同 `.objects.jsonl` 和 `Objects/` 保留。

`npm --prefix apps/export-doc-web run test:file-storage-ui` 使用已按当前源码构建的 `office_review`，验证真实 React/HTTP 存储设置、附件分页、Range、本地及 S3 协议夹具迁移、缓存复用、凭据失效/原地轮换、授权与窄屏无障碍；生成数据位于隔离的 `artifacts/file-storage-ui`。协议夹具不替代真实厂商兼容性验收。

仓库根的最小联调顺序如下。Cargo 命令串行完成；不要在测试或 doc-test 运行中启动另一项 Cargo 编译。若需边打包边跑 UI，将已完成构建的 `office_review.exe` 复制到 `.codex-runtime` 内独立目录，再用 `EXPORTDOC_OFFICE_REVIEW_BINARY` 指定该副本。

```powershell
$env:CARGO_HOME = Join-Path $PWD '.codex-runtime/cargo-home'
$env:npm_config_cache = Join-Path $PWD '.codex-runtime/npm-cache'
npm --prefix apps/export-doc-web ci
npm --prefix apps/export-doc-web run build
cargo build --locked -p export-doc-server --example office_review
npm --prefix apps/export-doc-web run test:file-storage-ui
```

源码部署卸载示例：`.\scripts\uninstall-native-docker.cmd -RuntimeRoot <原绝对目录> -NoPause`。`-Uninstall` 是 `-Stop` 的同义参数，不提供彻底删库或清除远端 S3 的开关。镜像部署使用同一镜像的 `--print-uninstall` 生成部署目录内 `uninstall.sh`，Linux 执行 `sh ./uninstall.sh`；不要用仓库源码入口卸载另一个 Compose 项目。独立文件挂载的应用和 restore 服务必须使用同一配置，具体合并命令见[Docker 指南](../docs/Docker容器部署与启动指南.md)。

普通用户从[Docker 部署指南](../docs/Docker容器部署与启动指南.md)或[独立网页版指南](../docs/网页版部署与启动指南.md)开始；备份、换机和故障恢复按[服务器恢复指南](../docs/服务器备份迁移与恢复指南.md)执行。这里集中维护脚本参数及开发验证，不重复完整操作步骤。

新版已发布镜像可直接执行 `docker run --rm <image> --print-compose > compose.yml`，再 `docker compose up -d --wait`。该入口自动准备 `config`／`data` 并完成初始化，默认发布局域网端口；不需要仓库源码或宿主脚本。网页发布包新增 `--setup-web`，后续自动读取 RuntimeConfig 和相邻 Web 目录。下面的 PowerShell Docker 参数属于已有源码部署及开发流程，不能混用新旧目录接管旧数据。

`run-native-docker.ps1 -PrepareOnly -NoPause` 只生成私有配置；普通运行构建并启动，`-Stop -NoPause` 停止并保留数据库。默认绑定 `127.0.0.1:5188`；局域网地址须显式设置。凭据保存在忽略的 `deploy/rust-native/runtime/`，不进入 Git 或镜像。始终使用同一 RuntimeRoot 和 Compose 项目维护已有部署，不能换一套随机凭据接管旧数据卷。

常驻服务为两个容器：`application` 同源提供 React 与 Rust API，`postgres` 独立运行 PostgreSQL 18。浏览器 → HTTP/HTTPS → API → 内网 `postgres:5432`；数据库不映射宿主端口。API 使用 `database` 与 `web` 网络，PostgreSQL 只使用 `internal: true` 的 `database` 网络。TLS 代理可由服务器部署环境提供，不是必须增加的应用容器。非容器网页包使用相同 Rust 后端连接独立 PostgreSQL 服务，数据库不必容器化。

### 更新程序与数据库

源码脚本的启动／更新经过：准备镜像 → 停 API → 等数据库就绪 → 独立维护容器初始化或校验当前基线 → 启 API 并检查就绪。构建及缺失镜像取得在停 API 前完成，失败不打断原应用；已有/离线镜像按 missing 策略复用。原 `compose.yml` 的维护服务仍由脚本显式运行，`-SkipBuild` 复用已有镜像。新版 `compose.image.yml` 则声明初始化完成依赖，支持直接 Compose 启动；升级时先 pull，再 down（不删卷）及 up。两种入口的恢复失败均保留 API 停止状态。

应用 schema 与 PostgreSQL 软件主版本是两件事：当前只支持全新 schema 19，不迁移旧试验库。PostgreSQL 18 的补丁镜像升级保留现有卷，但不能将镜像改成 19 后直接复用旧卷；主版本升级须另行安排 PostgreSQL 原生迁移、兼容验证与停机恢复演练。维护前保留需要的备份/完整迁移包。

首次浏览器管理员用 `admin`、自定 8—128 字符密码及该目录的 `bootstrap-token.txt` 初始化。日常服务只持有 PostgreSQL 18 业务连接，维护连接供初始化/恢复使用。桌面 SQLite 新库仍为 admin 空密码；当前仅支持全新 schema 19，不兼容此前试验库。

## 远端入口

### 连接池、运行指标与容量验证

PostgreSQL 默认 4 个业务连接，另有一个独立实例锁连接；读取并行，事务写入保持统一协调、同连接事务和当前权限复核。SQLite 使用单连接。`EXPORTDOCMANAGER_POSTGRES_POOL_SIZE` 接受 1–16，`EXPORTDOCMANAGER_POSTGRES_POOL_WAIT_MS` 接受 1–30000 毫秒，默认 5000；Docker 分别通过 `NATIVE_POSTGRES_POOL_SIZE` 和 `NATIVE_POSTGRES_POOL_WAIT_MS` 传入。参数无效时拒绝启动。连接等待超时返回繁忙，取消释放等待；观察到连接/实例锁故障后停止继续办理，修复后重启，不自动重放写入。

HTTP 保持 16 个执行名额，另有 16 个公平等待名额，最多等待 5 秒；队列满或等待超时返回 429。管理员使用正常登录取得的 Bearer 令牌访问 `/api/diagnostics/metrics`，可读取连接池、写入协调、HTTP 排队和处理耗时、失败/拒绝及任务计数。服务端分位数是固定直方图的上界，负载脚本另外统计客户端实测 P95/P99；进程计数在重启后重置，任务计数来自当前保留记录。

已声明的 API 响应带 `X-Request-Id`。`DataRoot/Logs/requests.jsonl` 记录对应操作名、时间、状态与耗时，约 8 MiB 轮转到 `requests.previous.jsonl`，保留两个文件；日志使用 256 条有界队列和批量写入，不记录令牌、密码、SQL 或请求正文。丢弃和写入失败可在指标中观察；这是运维日志，数据库中的事务审计继续独立保存。

`test-native-postgres.ps1 -PostgresBin <PostgreSQL-18-bin>` 默认执行存储、团队业务及恢复实库契约，可用 `-Scope Storage` 或 `-Scope Engine` 定向验证。`-Scope Capacity -Configuration Release -HistoryRows 10000 -Rounds 200` 使用真实 Release HTTP 服务、20 会话和隔离历史库比较 1/4 连接，包含查询、发票保存、实际人员关联的报销提交/审批及 PDF。Configuration 默认 Debug，历史/轮数可明确指定；原数据库和便携数据不参与。运行前准备前端依赖和字体，输出构建类型、样本规模、实际时长、吞吐、P50/P95/P99、状态、内存及指标到 `.codex-runtime/native-capacity`。不同类型或规模的样本不能直接比较，也不作为生产 SLA。

存储故障演练分别终止隔离库的实例锁连接和业务连接，验证已提交数据保留、未提交写入回滚及重建连接池耗时；测试维护账号的 `pg_signal_backend` 仅在临时测试集群授予，生产部署不授予。升级失败和损坏备份保持失败与回滚边界。连接重建的恢复点与从备份恢复的时间点分别记录，生产备份频率和设备故障演练由部署环境制定。

### 文件任务结果容量

`test-native-postgres.ps1` 的 All／Engine 另外创建独立发布测试库，验证报表来源快照、最终账号／权限复核，以及文件发布后的 SQL 失败补偿和重启恢复。普通 React 回归 `npm --prefix apps/export-doc-web run test:invoice-editing` 包含 200→1000→200 行的滚动／粘贴／撤销和 5000×38 大选区复制、填充、清空。

有契约正文的认证请求先核验真实会话及端点操作权限再读取；正式提交继续检查当前授权与记录范围。备份上传单次读取或写入空闲超过 60 秒结束本次上传。HTTP 与桌面宿主共用取消和关闭登记，HTTP 排空最多等待 35 秒；数据库、调度器和任务清理仍返回真实结果。

任务记录与生成文件分别保留。普通数据库文件结果默认全局 512 MiB、每用户 128 MiB；先保留较新的结果，超限回收旧 BLOB，保留成功状态和历史并提示重新生成。既有 30 天／全局 2000 条／每用户 200 条的任务历史策略继续执行。受管完整备份、服务器迁移包及业务附件不由此策略删除。

桌面任务保存实际所选文件／目录位置，副本回收及任务删除保留外部用户文件。待完成的文件发布清单位于注入缓存根的 TaskPublications，标准为 DataRoot/Cache/Native/TaskPublications；默认清理器保留该恢复目录，提交不明或未知变更须先由原程序重启核对。

重试工作簿在成功终态事务内删除，启动时也清理旧成功任务遗留的输入。失败/取消任务输入独立使用相同的全局与用户容量上限，活动输入不回收；回收后保留历史但不再提供重试。单据组合与单据邮件的重试复用原用例，邮件继续按原幂等键及投递状态拒绝自动重复发送。

`EXPORTDOCMANAGER_JOB_OUTPUT_MIB` 和 `EXPORTDOCMANAGER_JOB_USER_OUTPUT_MIB` 分别设置两项容量（64–1048576 MiB，个人不能大于全局），分别约束输出与待重试输入，无效配置拒绝启动；Docker 对应 `NATIVE_JOB_OUTPUT_MIB`／`NATIVE_JOB_USER_OUTPUT_MIB`。数据库任务下载在加载内容前共用 128 MiB 内存预算，繁忙返回 429，传输结束或失败归还。管理员指标的 `jobs.retainedInputBytes`、`jobs.retainedOutputBytes` 和 `jobs.downloadMemory` 用于观察实际容量及预留。

### 备份、迁移与恢复

- “日常灾备”默认关闭，可手工执行或按业务时区每天／每周生成完整加密包。“异机副本”选择 WebDAV／S3 并测试写入、回读和删除。新包及副本成功后执行受管保留策略，副本失败保留本地包和旧备份。内建为完整快照，增量和 WAL/PITR 由数据库运维另行配置。
- SQLite 普通备份和恢复返回后台任务；恢复校验及暂存成功后退出重开，启动前完成数据库替换。启动失败时可通过桌面程序 `--import-recovery` 或 `--restore-sqlite-pending` 离线恢复，参数与保密要求见[恢复指南](../docs/服务器备份迁移与恢复指南.md)。
- 归档使用 `ListRecoveryArchives` 分页，计划状态不携带归档数组；归档异常逐份呈现，损坏归档拒绝下载与恢复。
- 桌面完整灾备使用 `.edmpoint` 自包含便携恢复点，含 SQLite 快照、匹配主密钥、模板、配置及全部被引用文件；校验并暂存后按原有离线切换日志恢复。
- PostgreSQL API 的“物理备份”实际为 pg_dump custom-format；普通快照必须连同 `.objects.jsonl` 与邻接 Objects 目录保存。完整灾备使用加密恢复点仓库和 `.edmpoint`，不再接受旧 ZIP64/v2 完整包。独立维护网页和恢复命令见[灾备指南](../docs/服务器备份迁移与恢复指南.md)。
- 服务器在界面完成密码/确认及暂存后，停止正常 API，使用同一个 AppRoot/DataRoot 执行 `ExportDocManager.Server --app-root <AppRoot> --data-root <DataRoot> --restore-pending`。维护进程需提供 `EXPORTDOCMANAGER_POSTGRES_CONNECTION`、独立 `EXPORTDOCMANAGER_POSTGRES_MAINTENANCE_CONNECTION` 和 NOLOGIN 所有者 `EXPORTDOCMANAGER_POSTGRES_OWNER`；两种连接须指向同一数据库，均可使用对应 `_FILE`。命令完成即退出，再以业务连接启动 API。
- 新镜像部署依次执行 `docker compose stop application`、`docker compose run --rm --no-deps restore`、`docker compose up -d --no-deps --wait application`；每条成功后再执行下一条。旧源码入口继续使用 `scripts/run-native-docker.ps1 -RestorePending -NoPause` 及原 RuntimeRoot。普通 API 不持维护密钥，失败保留停止状态、待恢复标记及安全副本。
- 服务端现有完整包可在网页按编号暂存恢复；外部大包可用 `--import-migration <绝对包路径> --package-password-file <私有密码文件>`，在 API 停止后通过独立维护锁导入并恢复。命令保持原 AppRoot／DataRoot 和维护连接。
- 单独 dump 的上传／本地恢复及迁移包上传先返回校验任务，任务成功才允许执行停服务维护；受控 `pg_restore` 完整读取预检失败不发布标记。`pg_dump` 输出直接接入共享磁盘余量预算。
- 恢复先生成安全 dump，再以 `pg_restore --single-transaction --no-owner --no-privileges --role <NOLOGIN-owner>` 执行，存储层验证 schema 并重新授予业务账号必要表/序列权限。失败保留标记和安全备份；不得删除标记冒充恢复完成。
- 主密钥、暂存目录与恢复前副本使用共同的 Windows 私有 ACL／Unix 0700 目录边界。环境变量提供主密钥的部署明确拒绝独立密钥包操作，须由管理员安排密钥迁移。
- 网页包随附 `Tools/PostgreSQL` 客户端和许可；版本、来源及 Windows SHA-256 在 `eng/native-runtime-packages.json`。Linux 客户端采用官方 bookworm 资源以避免在 Ubuntu 24.04 上引入更高 glibc 要求；容器使用 trixie 资源。macOS 构建机先安装 PostgreSQL 18 Homebrew formula，版本须与中央清单一致。

`pg_dump`/`pg_restore` 从应用/维护容器通过数据库连接工作，不需要把数据库目录挂给 API，也不需要浏览器执行 `docker exec`。`postgres_data` 是数据库原始数据卷，`app_data` 含 Security、用户文件模板、任务输出和备份；换机不能只迁移数据库卷而漏掉应用数据和私有配置。正常停止不删除卷，禁止用 `down -v` 作为更新或恢复步骤。完整迁移包覆盖业务库、主密钥、用户模板和文件对象，任务临时输出不属于完整业务迁移承诺；不能直接复制正在运行的 PostgreSQL 原始数据目录作为可靠备份。

### GitHub 构建产物

| 工作流 | 用途 |
| --- | --- |
| `windows-desktop-package.yml` | Windows 桌面；选择 x64／ARM64／all，版本号及 GitHub Release 开关 |
| `linux-desktop-package.yml` | Linux 桌面；选择 x64／ARM64／all，版本号及 GitHub Release 开关 |
| `macos-desktop-package.yml` | macOS ARM64 桌面；版本号及 GitHub Release 开关 |
| `rust-native-web-server-release.yml` | React + Rust PostgreSQL 服务包；选择系统、架构、版本号及 GitHub Release 开关 |
| `rust-native-container-release.yml` | Docker 版本号与 x64／ARM64／all；验证同一镜像后按 publish 选择发布 GHCR，publish_latest 单独控制 |
| `release-script-validation.yml` | 自动检查发布参数、版本同步、发布冲突、脚本语法及 workflow 语法 |
| `rust-native-validation.yml` | 自动按改动运行 Rust 单元／契约及前端回归；手工选择 full |
| `native-full-validation.yml` | 内部 workflow_call：集成、doc-test、全部特性、Windows OA/文件存储 HTTP+React、跨平台包与容器验收，无第二个手工入口 |
| `dependency-governance.yml` | npm／Cargo／原生资源的许可与 SBOM；不调用 .NET |
| `browser-compatibility.yml` | 仅手工 Firefox／WebKit 验收 |

Tauri updater 默认没有端点或公钥，签名发布须显式配置受信公钥和私钥，私钥不写仓库。便携包不执行安装器更新。不执行 Windows Authenticode、Developer ID 或 Apple 公证。未实跑的 CI／系统／架构不写成已通过。

2026-11-11：quick 与 full 的 Rust core 不重复执行；OA HTTP／React 集成归 full Windows x64。编译缓存带源码 SHA 并按相同锁图恢复，避免一直复用不可更新的旧缓存；打包复用该作业已构建的前端。旧 smoke-web-runtime-diagnostics 及其专属场景链、旧 PDF 指标比对链和仓库初始化脚本已退役。仍使用的 Chromium／桌面公共工具、当前 UI 回归、正式 PDF 测试与 updater 发布入口保留。证据见[本批记录](../docs/archive/2026-11/2026-11-11模板预览与CI优化记录.md)。

桌面和 Web 共用 `native-package-reusable.yml`，该内部工作流不提供手工运行入口。`version` 接受 `0.1.2`、`v0.1.2`、`0.1.2-beta.1`，同时进入 Rust/npm/Tauri、包内标记和归档名称。只改 CI checkout，不自动提交版本文件。已有不同源码的 GitHub Release 标签或不同内容的同名附件拒绝覆盖。完整参数及下载步骤见[工作流手册](../docs/GitHub%20Actions工作流用途与运行手册.md)。

本地优先在构建入口传入 `-Version`；也可提前运行 `node scripts/sync-version.mjs 1.2.3`，随后使用现有入口。同步范围包含 Rust 主工作区、独立 OCR/Excel 工具及各自锁文件；版本文件只保存产品版本，不再维护已退役的 .NET 程序集版本字段。

运行已发布镜像：`./scripts/run-native-docker.ps1 -Image ghcr.io/<owner>/exportdoc-rust-native:0.1.2 -SkipBuild -NoPause`。后续启动、停止和恢复均使用同一 `-Image` 参数。`-SkipBuild` 使用已有/拉取的镜像；默认本地命令仍从源码构建。

## 验证和证据

2026-11-04：test-native-postgres.ps1 的 Configuration 用于数据库合同、容量与维护编译；Release 运行优化后的测试程序，Debug 保留原默认。维护 UI 从同次配置的 Cargo 目录读取程序，不会给旧 Debug 程序标为 Release。检索计划回归使用正式 Storage 构造器，EXPORTDOC_QUERY_PLAN_ROWS=10000 可显式运行完整本机样本；选型、读写成本、独立环境与清理回执见二期记录。

`npm --prefix apps/export-doc-web run test:invoice-editing` 读取与 Rust 共用的金额夹具，验证精确运算、TSV 和保存基线，再运行真实 React hook 的延迟、切换、卸载、刷新失败、重复提交与精确商品查询。`test:document-editor-ui` 另检查实际发票页面的新建跳转和二次保存。普通 Rust/Chromium CI 已加入这些回归及 Clippy；Firefox/WebKit 继续保留手动入口。

2026-11-15：`test:query-retry-policy` 在内存中打包真实 QueryObserver，验证临时失败恢复、业务刷新频率、终态与权限错误停止、卸载清理，不生成临时测试入口。Rust `file_store` 回归包括并发缓存、变更戳、取消与慢 S3 删除；OA 下载回归覆盖长文件名和低磁盘空间拒绝，下载入口回归覆盖分配前预算和响应释放。

实际 PDF 页图回归可设置 `EXPORTDOCMANAGER_REVIEW_APP_ROOT` 为本批组装的应用包根，直接复用包内受管 PDFium、字体和模板；`office_review` 的第二个可选参数对应此 AppRoot，第一个参数仍是独立测试 DataRoot，React 静态文件继续来自仓库构建。缺少原生库时专项明确失败。发票报表回归也使用共享宿主解析器，支持 `EXPORTDOC_OFFICE_REVIEW_BINARY` 指向已编译的隔离副本。

`test:concurrency-feedback` 另运行客户/供应商与联系人保存的真实 React 回归，覆盖保存期间继续输入、新建编号与并发版本、重复提交、切换/卸载、迟到响应和刷新失败；共用保存 hook 不通过清空草稿规避冲突。导入预检在同一业务库中保留 30 分钟，单次边界保持；待提交内容另限每账号 200 份/128 MiB、全局 2000 份/256 MiB，满额返回 429。提交成功即事务化释放正文，重复提交仍明确拒绝。

开发时通过 `generate-api-client.ps1` 调用 `cargo run --locked -p export-doc-contracts --example generate_clients`，从 `crates/export-doc-contracts/src/native_contract/` 的原生定义生成 OpenAPI、运行契约及 Rust/React 客户端；`-Check` 校验全部生成文件。冻结发布契约仅在 `tests/fixtures/native-contract-baseline.json` 作语义对照，旧 .NET 组合基线已退役。React 生成物按模型、传输、会话和业务域拆分，业务域动态加载；不能手改生成文件或另建 URL/schema。`-OpenApiPath` 仅用于明确审阅的对照输入，正式事实仍由原生定义维护。生成器回归覆盖完整生成结果、策略、上传下载、请求头、默认值和类型；真实请求由 React/Rust HTTP 场景验证，不需要 .NET SDK。

OA 真实界面回归先执行 `cargo build --locked -p export-doc-server --example office_review`，再执行 `npm --prefix apps/export-doc-web run test:oa-ui`。回环测试宿主使用独立 DataRoot，覆盖六类申请、附件、办理记录、窄屏，以及管理员规则设置、多级审批、有效代理、手动催办和财务接收；不代替 PostgreSQL 18 或 Tauri 验收。公告通知与审批界面共用测试宿主/浏览器生命周期，正式业务仍使用同一 Rust 服务。

同一宿主构建后，`node scripts/test_personnel_accounts_ui.mjs` 验证人员与账号双向入口、启停和改名同步、同名工号选择、窄屏、继承权限时模块开闭，以及人事直接办理、管理员启用离职审批、人事提交和批准后停用账号。Rust 人员契约在 SQLite 与 `test-native-postgres.ps1 -Scope All` 的真实 PostgreSQL 18 中共用审批策略、版本回滚、交接、身份隔离和权限测试。

单据邮件与输出专项：`npm --prefix apps/export-doc-web run test:document-output-ui` 验证客户切换、手动地址确认、跨日、字面模板、附件限制和版本请求；`cargo test --locked -p export-doc-engine --features mail --test document_package_workflow` 使用隔离 SQLite、实际 PDF／ZIP 和本地模拟 SMTP 验证输出、命名、限额、版本及幂等投递。它们不代表全量或生产 SMTP 验收。

发票印章与模板预览回归复用该隔离宿主：先构建 React 和 `office_review`，再运行 `node scripts/test_invoice_report_ui.mjs`，验证无出口商关联的上传按钮、图片保存回读及样例/真实单据的原生排版。该入口还使用真实 Rust 输出组合 A4、A5 与横向页面，检查 CSS/SVG 标识不重复，并核对浏览器打印 PDF 的各页尺寸。`test:abortable-operations-ui` 验证发票/单据包迟到响应、预览缓存释放和目录刷新保留选择。

实际 PDF 页图专项使用 `node scripts/test_invoice_report_ui.mjs --with-native-pdf`，验证多页翻页、修订变化、越界及未登录拒绝和真实 React 翻页。优先将 `EXPORTDOCMANAGER_REVIEW_APP_ROOT` 指向 `build-native.ps1` 组装的当前平台/架构测试包，直接读取包内 `Resources/Pdf`（Windows 为 `pdfium.dll`，Linux 为 `libpdfium.so`，macOS 为 `libpdfium.dylib`）。未设置时使用仓库 AppRoot，其资源也必须来自本项目锁定摘要的原生包；不要求复制或清理包内原生库。缺库时该专项明确失败；普通 SVG/krilla 回归不要求 PDFium。

付款模板和真实 PDF 使用 `npm --prefix apps/export-doc-web run test:payment-printing-ui`，发票使用 `test:invoice-report-ui`，多模板 ZIP 和多附件使用 `test:batch-file-ui`；均要求先完成 React build 和 `cargo build --locked -p export-doc-server --example office_review`。批量回归包含六份模板的空白组件重建、原生样例/长明细输出对照、同一发票选择超过三种模板、逐模板权限与附件字节回读。付款回归覆盖个人模板、权限、预览失效、保存/取消和下载，生成的 PDF 仍须检查真实票面。

文档整理后运行 `node scripts/verify-documentation-links.mjs`，检查 docs 及各说明入口的本地文件链接；当前入口不应引用已退役的文档或工作流。

按用户要求先集中完成一批页面、后端和操作，再统一联调与最终门禁。开发中只做必要编译和针对失败的回归。

- Rust：`cargo fmt --all --check`、`cargo test --locked --workspace`、`cargo check --locked --workspace --all-features`。
- OCR 独立工程：`cargo fmt --manifest-path apps/exportdoc-ocr-rs/Cargo.toml --check`、`cargo test --locked --manifest-path apps/exportdoc-ocr-rs/Cargo.toml`；组装资源后运行 `node scripts/test_native_ocr.mjs <AppRoot>`，验证真实模型、倾斜/旋转/手机方向和输入边界。根 workspace 不包含此工程；网页切图、上传、取消及内存回收使用 `test:smart-ocr-ui`。
- PDFium 升级：`node scripts/test_native_pdf.mjs <AppRoot>` 使用内置匿名夹具，完整原生工作流在上传 Document 包前执行。也可用 `node scripts/test_native_pdf.mjs <包内EXE> <包内PDFium库> <匿名生成PDF> [AppRoot]` 对照实际报表。真实调用包内 worker 验证文字、预览、OCR 页图、合并后重开，以及损坏输入、缺库、页码与流边界。输出仅写 `.codex-runtime/native-pdf-validation`；不使用业务文件。
- 实库：`test-native-postgres.ps1 -PostgresBin <PostgreSQL-18-bin>` 创建并停止隔离集群；忽略的实库测试不计通过。
- 团队备份界面：先完成 React build，再运行同一实库脚本的 `-Scope Maintenance`。使用真实 Rust CLI、文件连接配置、浏览器首次登录、dump 下载/上传、完整迁移、错误/既有密码、停机恢复、主密钥/模板保留和重试幂等；不接受生产端点。该专项不加入普通浏览器重型门禁。
- Docker：`test_native_docker_lifecycle.ps1` 在无 daemon 环境验证停机顺序与失败中止；真实两架构 CI 另核对内部网络、端口、凭据/卷隔离、运行中重复部署、custom-format dump 恢复及重启持久化。脚本和 Compose 配置通过不等于容器实跑通过。
- React：项目 `build`、API／登录／权限／草稿／无障碍及相应页面回归；真正的 Tauri 窗口和输出仍需实跑。
- 异步生命周期：`npm --prefix apps/export-doc-web run test:abortable-operations-ui` 验证资料切换、卸载后的迟到成功/失败、保存后刷新期间离开页面、商机/供货产品连续查询，以及附件容量刷新和部分失败重试的版本选择；`test:business-features-ui` 另验证真实资料页面不会显示旧预览及旧错误。`test:oa-ui` 的人员详情实跑满额上传、删除后释放容量及继续上传，保留真实 HTTP 版本校验。
- 供应商评价与下载：异步回归另覆盖连续提交、切换供应商/离开页面及保存成功后刷新失败的记录保留；`test:background-job-polling` 验证取消后的迟到下载凭据不会触发下载，失败的临时链接会清理。
- 模板／压缩包导入：domain 的 `template_container` 与 engine 的 `archive`、`report_template_files` 回归覆盖伪造展开长度、容量、CRC、逐块取消、冲突路径及正常包回读；`test:api-client-contracts` 核对原始 File 的二进制上传。Office 附件不缓存无需解析的图片条目，模板包上传不额外落盘再读回。
- 装柜三维：`test:container-packing-model` 检查同色材质复用、层线几何与资源只释放一次；`node scripts/test_container_packing_scene_ui.mjs` 使用真实 WebGL 检查俯视/柜门方向、切换框线和父级重绘时保留视角、右键、暂停及退出清理。该浏览器回归不替代各 OS 的 GPU 驱动验收。
- 依赖：`generate-dependency-governance.mjs artifacts/dependency-governance --release --verify-repository`，要求 `unresolved=0 / disallowed=0`。
- 平台：`verify-native-desktop.mjs` 验证 Tauri／SQLite，排除 Slint／egui／PostgreSQL 桌面依赖；`assert-tauri-command-permissions.ps1` 校验 command 与能力白名单。
- Windows 桌面：`node scripts/test_native_desktop_editions.mjs [包父目录] Full --without-ocr` 验证独立 Full 测试包的 About、设计器、托单、业务资料及完整灾备保存。灾备场景只在原生对话框边界提供测试保存路径，实际执行 React、带桌面认证的 HTTP 请求、后台任务和文件发布，并核对大小及 SHA-256。可设置 `EXPORTDOCMANAGER_DESKTOP_VALIDATION_OUTPUT_ROOT` 指定隔离验收输出父目录；默认是仓库 `artifacts/edition-validation`，不会使用程序包的 App_Data。
- Windows 退出：`node scripts/test_native_desktop_shutdown.mjs [便携包目录] [EXE路径]` 使用隔离 DataRoot 验证真实 React/WebView2、重复退出、宿主异常终止、独立窗口不受影响及 HTTP 端口释放。调试端口仅注入测试子进程，不修改正式配置；其它 OS 需独立验收。
- 脚本：`verify-script-suite.ps1`、`verify-github-workflow-actions.mjs`、`test_tauri_updater_release_contract.mjs`、`github/verify-public-source.ps1`、`git diff --check`。
- 人员与审批职责：`node scripts/test_approval_permissions_ui.mjs` 在隔离 Rust `office_review` 宿主上验证常用/自定义职位、从普通员工建立公司审批方案、跨部门行政和人事审批，以及私密档案、财务办理、模块限制和会话撤销边界。
- 任职与流程闭环：`node scripts/test_organization_workflow_ui.mjs` 复用上述隔离宿主，验证真实兼职/矩阵负责人选择、公司领导审批负责人/职位目录、会签和金额条件设置、未完成审批移交、仅分派可见及窄屏无障碍；先生成客户端、构建 React 和 `cargo build --locked -p export-doc-server --example office_review`。
- OA 融合与资源档案：`node scripts/test_oa_integration_completion_ui.mjs` 在同一真实宿主验证五种窗口宽度的权限方案内部文字、单位调岗制度、身份缓存、本人范围明确审批、一次聚合查询、草稿附件/正式提交、资源任务移交、PDF 与窄屏无障碍。字段和接口共用生成客户端；原创建 API 默认直接提交，React 显式选择草稿后上传并提交。对应任职及原件/PDF合同同时进入 SQLite 与真实 PostgreSQL 团队回归。
- PostgreSQL 权限/组织定向回归：`pwsh -NoProfile -File scripts/test-native-postgres.ps1 -PostgresBin <PostgreSQL18/bin> -Scope Workflows` 复用隔离集群与独立账号，串行运行存储合同和完整团队业务合同；`All` 额外运行 PostgreSQL 恢复和输出发布合同；独立的大容量文件流测试不随数据库验收执行。
- 单位身份与权限方案：`node scripts/test_unit_identity_ui.mjs` 使用同一隔离宿主，验证本单位方案维护、权限来源、跨单位身份切换、授权到期与注销；中文草稿保护由 `test_account_menu_ui.mjs` 验证。须先完成当前 React 与 `office_review` 构建。

本分支已删除旧 C# 源码/测试/工程与 `deploy/container`；`verify-dependency-policy.mjs` 拒绝重新引入托管工程或将其依赖列入 Rust notices。原生 NuGet 归档仍按中央资源清单校验。手动跨浏览器验收使用锁定的 npm Playwright 和隔离 Rust `office_review` 宿主，不读取旧 .NET DLL；Firefox/WebKit 仍只在手动工作流执行。

浏览器仅用于开发验收，正式 Rust PDF 和 Tauri 系统 WebView 不依赖根 `Browsers` 目录。旧副本清理后，前端回归统一从既有 `artifacts/playwright-browsers` 缓存定位 Chromium，不再搜索旧 .NET 输出或调用已删除的浏览器准备脚本。需要重建测试缓存时，在仓库根设置 `$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $PWD 'artifacts/playwright-browsers'`，再执行 `node apps/export-doc-web/node_modules/playwright/cli.js install chromium`；普通界面回归可加 `--only-shell` 只下载无界面浏览器，PDF 查看器回归需要完整 Chromium。这不影响用户正常运行程序，默认清理继续保留该可复用缓存。

报表原版 React 设计器可复用，但 Rust 渲染仍有明确未完成项；当前事实见 `docs/Rust原生功能迁移核对表.md`。旧 Slint 的 `--validation --ui-smoke` 入口已退役。

模板预览新增“实际 PDF 页图”，复用已有预览 API 的可选 `previewFormat=PdfPage`、零起始 `pageIndex` 与翻页修订号；未提供参数仍使用矢量预览。`test_invoice_report_ui.mjs` 同时验证多页 PDFium 真正渲染、翻页、修订变化 409、非法页码 400、匿名拒绝与真实 React 页图。运行前准备受管 PDFium 及本批 `office_review`，完整桌面包另行验收。

- OA 审批单：`node scripts/test_oa_approval_documents_ui.mjs`（也纳入 `test:oa-ui`）复用 `office_review`，验证两级默认、共用设计器、名称/颜色保存及 Rust 样例预览。`export-doc-report --test approval` 验证单页、长内容、会签和多阶段完整续页；`oa_service` 与真实 PostgreSQL `team_service` 共用提交版本/原件/PDF/材料包/作废权限合同。`test_oa_material_documents_ui.mjs` 验证有限审批员的受限实际 PDF、完整 ZIP 拒绝及有完整权限人员的重新生成/原件下载；输出须另做 PDF 逐页渲染核对。资源加减签、岗位入口及后续批准由 `test_oa_integration_completion_ui.mjs` 覆盖，流程变更刷新期间禁止继续使用旧版本操作。

## 工作区清理

### 目录职责

| 目录 | 内容 | 清理规则 |
| --- | --- | --- |
| `target/` | Cargo 编译缓存、依赖构建、测试程序、Debug/Release 二进制及按版本缓存的 EXE；直接 Cargo、本地脚本和 CI 共用 | 可重建；清理后须重新编译，`-SkipBuild` 需先正常构建 |
| `artifacts/` | 已组装的桌面/网页程序包、发布归档、验证报告和截图 | 普通验证产物可重建；程序包及包内 `App_Data` 不能整体当作缓存删除 |
| `.codex-runtime/` | 仓库内 Cargo/npm/原生资源下载缓存、受控工具、临时工作区及本地日志 | 默认保留；`-IncludeCodexRuntimeWorkspaces` 清理不含受保护内容的一次性目录及根部开发/测试 `.log` 文件 |
| `apps/export-doc-web/dist/` | Vite 生成的前端静态资源，供桌面和网页打包 | 可重建，源码仍在 React 项目中 |

`target` 中的 EXE 是编译结果，`artifacts/native-desktop` 中的 EXE 是附带字体、OCR、运行配置等资源的可运行包，两者存在必要的复制，并非两套源码或两套默认编译缓存。Tauri 原始安装器可能先生成在 `target/<target>/<profile>/bundle`，清理器默认保留含此目录的构建树。不要为整理目录移动已有程序包及其数据根。

新增 Rust 构建继续使用 `target/`，不再新增 `artifacts/cargo-target-*` 或 `.codex-runtime/cargo-target-*`；不同 profile、目标架构和产品版本由同一构建根的子目录区分。现有 `artifacts/playwright-browsers`、`artifacts/tool-downloads` 是验证工具缓存的明确例外，保留路径以复用下载，不属于待删除报告。上述生成目录均不提交 Git；业务源码、冻结契约、模板和测试夹具仍在各自受版本控制的目录。

### 执行清理

保留依赖及增量缓存、只删除已结束的 Rust 测试 EXE 与对应 `.pdb`/`.d` 时，先运行 `pwsh -NoProfile -File scripts/clean-generated-artifacts.ps1 -RustTestOutputsOnly -ListOnly` 取得精确清单，再使用同一参数去掉 `-ListOnly`。入口按 Cargo `test-*.json` 指纹识别，要求有效 Cargo 目录标签，拒绝 Cargo/测试进程仍占用的目标；不依据文件名前缀猜测，不删除实际应用、示例程序和可复用库。`-RustTestOutputsOnly` 不与全量清理选项混用。测试 profile 使用 `line-tables-only` 调试信息，保留回溯行号并降低测试 EXE 体积。

桌面专项 `node scripts/test_native_desktop_editions.mjs <测试包父目录> Full --entry-rows-only` 使用隔离数据验证自由文字/空白行、空品名数量行、撤销/重做、保存回读、真实发票/装箱单 PDF，以及管理员删除误录档案与关联账号保护提示；同一场景也纳入 Full 完整验收。必须先用本批源码构建独立 Full 测试包。

只需释放 Rust 构建空间时，可在确认编译/测试进程已结束、可运行文件及验证记录已另存后，定向执行 `cargo clean --target-dir target`。旧的仓库内独立 Cargo 输出也可用 `--target-dir` 指定其已盘点路径。不要把 Cargo 下载缓存或业务目录作为目标；清理后须重新编译，但保留的 Cargo/npm 下载缓存可继续复用。

需要保留当前编译缓存时，使用 `-RustTestOutputsOnly` 按 Cargo `test-*` 指纹识别测试程序及其 `.d`／`.pdb` 附属文件；依赖库、普通可执行文件和增量编译缓存保留。先保存所需验收记录，并确认全部 Cargo 构建、测试、doc-test 及 `target` 内的程序已退出：

```powershell
pwsh -NoProfile -File scripts/clean-generated-artifacts.ps1 -RustTestOutputsOnly -ListOnly
pwsh -NoProfile -File scripts/clean-generated-artifacts.ps1 -RustTestOutputsOnly
```

该选项不能与扩大清理范围的开关组合。测试程序不一定以 `export_doc` 开头，不能按文件名猜测；普通清理器的保护边界不变。旧增量目录仍须另行证明已有可复用替代品，再按精确清单回收。历史定向清理和空间实测见[实施进度](../docs/程序改进重构进度文档.md)。

先 `clean-generated-artifacts.ps1 -ListOnly` 盘点，再按根 AGENTS 中已授权的范围清理。保留业务数据、模板、模型、已需资源、交付输出和可复用依赖缓存；依赖缓存、node_modules、整个运行缓存及发布输出只有用户明确同意后才能删除。

```powershell
pwsh -NoProfile -File scripts/clean-generated-artifacts.ps1 -ListOnly -IncludeCodexRuntimeWorkspaces
pwsh -NoProfile -File scripts/clean-generated-artifacts.ps1 -IncludeCodexRuntimeWorkspaces
```

扫描源码树时直接跳过依赖、受保护数据/资源、私有 `KEY`、链接、本地运行目录和嵌套 Git 仓库，生成目录只作为整体候选，不继续扫描其内部。`.git` 目录与 worktree/submodule 的 `.git` 文件都受保护，其内部构建目录不能作为独立目标绕过保护。任何候选含业务库、备份、私有材料或链接都保留；`private-backups`、`continuation-user-backup` 和任意位置的 `.patch`/`.diff` 同样保护，避免把未提交源码快照误当测试产物。即使显式清理发布输出，也不放行业务数据、Git 工作树或私有目录；RustSec 下载缓存继续保留。

清理前结束构建、测试及写日志的进程，并把需要保留的验收结论写入进度文档。根部开发/测试日志与一次性目录使用同一盘点、路径保护和 `-WhatIf` 流程；不会顺带清除包内 `App_Data/Logs`、缓存目录内的日志或根部其它文件。Git worktree 仍须检查提交状态后通过 Git 命令单独移除。

混有数据库或程序包的历史测试目录会整体保留，这不表示目录内每张截图、诊断日志和独立 Chrome 临时配置都仍有用途。用户要求进一步清理时，应单独列出这些可重建文件，核对进程占用、完整路径及链接后定向删除，并校验保留数据；不能删除父目录来绕过保护。需要记录清理过程时，将执行输出写入 `.txt`，避免根部 `.log` 清理规则选中正在写入的执行日志。

用户明确授权清理过期测试程序包及隔离测试数据时，可在确认来源、用途、无运行进程和无需保留后，按已盘点的绝对路径单独回收。此授权不扩大默认清理器的保护边界；正在使用的程序及业务库、用户备份/原件、私有补丁和可复用缓存继续保留。测试目录名或较早修改时间本身不能证明其中全部内容都已无用。

带有效 `CACHEDIR.TAG` 的 Cargo 输出中，`debug/release/build/<package>/<hash>/out` 下的生成资源可随构建目录清理；这不会放行业务数据库、备份、链接或其它位置的 `Resources/Templates`。PostgreSQL 的 `PG_VERSION`、SQLite 伴随文件同样受到保护。`-IncludeCodexRuntimeWorkspaces` 清理旧构建/一次性工作区时，仍保留原生归档、PostgreSQL 客户端、审计工具和包下载缓存；`artifacts/releases`、其它目录的 `exportdoc-desktop/web/container` 发布归档及 Cargo 安装器 `bundle` 默认按发布输出保护。清理后的下一次构建需要重新编译，但无需重复下载保留的依赖。

## 2026-11-09 单一窗口验证补充

独立申报补充：`test_single_window_workspace_ui.mjs` 同时验证手工建档、失败 Excel 不静默建空档、切换客户端后取消旧预览。真实桌面脚本追加从“申报资料”手工创建、独立收货人保存和客户 XLS 预览/建档；SQLite/PostgreSQL 共用 `single_window_sources_contract`。匿名 XML 生成与 XSD 校验命令、ACD 参考文件重复 Curr 差异及真实发送边界见[联调记录](../docs/archive/2026-11/2026-11-09独立申报与联调记录.md)。

`npm --prefix apps/export-doc-web run test:concurrency-feedback` 包含 `test_single_window_workspace_ui.mjs`，覆盖两类单据保存续编、重复提交、切换/卸载/撤权/客户端变化、保存成功后锁定字段读取失败，以及参考目录 Excel 迟到响应与缓存释放。`test_native_desktop_editions.mjs <packagesRoot> Full --without-ocr --entry-rows-only` 在实际 Tauri/WebView2 中追加版本冲突、保存响应暂停期间续编、中文输入和保存回读，沿用原有表格/设计器/PDF 验证；必须先用当前前端重建桌面宿主。
2026-11-16 会话/恢复收口：`test:settings-models` 的真实 React 回归覆盖账号保存、密码缓存、URL 选择、新建、卸载及客户端更换，另验证单据邮件重试键和草稿取消；`test:background-job-polling` 覆盖网络/503 重试与 403 停止。Rust 回归覆盖生成下载预算、流式 Excel、恢复取消/权限/提交日志、快照对象清单和磁盘不足回滚；同批 PostgreSQL 使用 `test-native-postgres.ps1 -Scope All`。完整记录见[本批验收](../docs/archive/2026-11/2026-11-16会话下载与恢复完整修复.md)。

### 审查修复专项回归（2026-11-20）

`npm --prefix apps/export-doc-web run test:review-lifecycle-ui` 验证公告迟到详情、HS 查询/客户端/权限切换与卸载取消，以及资源提交历史的按需加载、分页和身份/记录隔离；它也纳入 `test:settings-models`。

`npm --prefix apps/export-doc-web run test:oa-review-lifecycle-ui` 验证普通审批节点删除与依赖衔接／撤销重做、临时刷新错误保留草稿、原始版本提交、七类移交资格、历史快照单次查询及释放、设置校验文案、许可证与模板诊断取消。`test:smart-ocr-ui` 另覆盖 TIFF 转换预览与原文件识别、取消和 Blob URL 回收。2026-11-26 本批仅执行受影响的定向回归；命令、数量、实际后端证据与清理范围见[本批记录](../docs/archive/2026-11/2026-11-26审批一致性与资源优化.md)。

`cargo test --locked -p export-doc-engine --test account_scopes` 覆盖公司内自然键与跨公司单证权限，`--test document_files_service` 覆盖单据包名称/强标识冲突，`cargo test --locked -p export-doc-storage --test contract` 覆盖有界工作台扫描。共享契约同时由 `test-native-postgres.ps1 -Scope All` 在隔离 PostgreSQL 18 执行。所有手工 Cargo 命令使用仓库 CARGO_HOME 并串行执行；旧 schema 18 实验数据库不自动升级或删除。

### 指定单位集合的前后端一致性验收

`node scripts/test_company_scope_ui.mjs` 使用 `office_review` 隔离 HTTP 夹具与真实 React 页面：在账号权限界面保存并回显查看/操作的单位集合，验证发票和付款的“查看 A/B、仅编辑 A”按钮及实际写入，再收窄查看范围，检查列表、直接详情地址、越权保存与会话撤销。运行前按上述夹具流程构建当前契约与前端；不会修改真实业务库。
