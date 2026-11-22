# 研究员 — run 37f299aa participant 1

## 结论摘要

验证基于 `origin/main` @ `0dad9f7` (通过 `git grep`/`git show`；本地检出位于 `fix/roles-coverage-salon-refusal`，工作树未被改动)。该计划关于*缺失*部分（manifest, SW, 安装按钮, 离线横幅, 已卸载的 outbox, 服务器 PDF）的描述是准确的，但其几个前提已过时：surface-resolution 环境变量在代码中不存在，rep-dashboard 旧版链接**已被隐藏**（MJ 2026-11-20 的裁决已应用）， plum-burgundy 调色板**已存在**于 `globals.css` 中，并且 AUTH-16 已被记录为已修复/合并。整体置信度：高 —— 每项结论均通过只读 git blob 证据进行了核对。

## 验证结论

1. **FALSE** — 无表面（surface）解析：`origin/main:apps/web/lib/env.ts:2-5` 仅读取 `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY`；`browser.ts`/`server.ts` 仅使用这两个常量（`apps/web/lib/supabase/browser.ts:3-4`, `apps/web/lib/supabase/server.ts:3-4`），`proxy.ts:3` 同理；`NEXT_PUBLIC_APP_SURFACE` 仅出现在 `.env.example:20,43` + `docs/deploy/railway-kiran-dms.md:66,94` 中，且无代码调用。
2. **PARTIAL** — 名称在 `.env.example:32-37` (`NEXT_PUBLIC_FIELD/OFFICE_SUPABASE_URL/ANON_KEY`) 和 `docs/deploy/railway-kiran-dms.md:59-62,89-90` 中存在，但在任何代码中均未引用；不存在 `PORTAL_SUPABASE_*` 变体。
3. **TRUE** — `scripts/staging-smoke.mjs`（通过 `package.json:19` 运行 `pnpm staging:smoke`）针对单个 `KIRAN_STAGING_URL` 运行 5 项只读 PostgREST 检查：`app.my_session`/`app.register_device` 可访问，`control` + `supplier_vault` 必须返回 406 PGRST106，匿名用户无法读取 `public.user_profile`；它不验证针对每个表面的端点或 B-62 架构清理（那是计划中新增的内容）。
4. **FALSE** — 无 manifest：在 `apps/web` 中执行 `git ls-tree`/grep 未发现 `manifest.ts` 或任何 manifest 文件；`apps/web/public` 为空。
5. **FALSE** — 无 service worker；"serwist" 仅在 `docs/audit-2026-10-31/security-nfr-webapp.md:99` 中提及，列出的*缺失*（Absent）工具中包含它；不存在 `navigator.serviceWorker` 的使用。
6. **FALSE** — `origin/main` 上的任何地方均无 `PWAInstallButton` 或 `beforeinstallprompt`。
7. **FALSE** — 无离线连接横幅组件；离线文案仅存在于 `/app/outbox` 页面内部（`apps/web/app/app/outbox/page.tsx:9,15`），外加 `lib/outbox/index.ts:79` 中的内部 `navigator.onLine` 检查；rep 布局没有连接指示器。
8. **TRUE** — 确认了看板行：`lib/outbox/*` 存在（11 个模块；`index.ts:197` 处的 `submit`，`:255` 处的 `startSync`），其唯一的引用者是 `app/app/layout.tsx` (`heldSession`)、`app/app/outbox/page.tsx` (`sync`/`listItems`/…)、`components/rep-sign-out.tsx` (`signOutRep`)；无页面调用 outbox `submit`，且 `startSync` 没有调用者 — `orders/[id]/deliver/page.tsx:189` 的 `void submit()` 是一个局部函数，且该页面直接调用 `rep_submit_delivery` rpc (`:99`)。
9. **FALSE** — 旧版链接已被隐藏：rep 仪表盘 (`apps/web/app/app/page.tsx` ready 状态) 仅链接 Start your day / Order Notes / My cards / Orders / My route / My commission / My salons / My account / Waiting to send，并带有明确注释 “MJ 2026-11-20: … the bag, delivery and cash-handover pages still work … but their links are hidden from the rep dashboard”；`/app/deliveries` 和 `/app/handovers` 仅从子页面链接 (`orders/[id]/deliver/page.tsx:176`, `receipts/[id]/page.tsx:21,43`) — Wave B 的 “remove” 已过时。
10. **PARTIAL** — 调色板已与计划完全一致 (`globals.css`: `--bg #faf7f5`, `--accent #7a2e4a`, dark `#171413`/`#d77a9c`/`#211d1b`, hairlines `#e6dfdb`/`#3a3330`)，但排版仅为 system-ui (`globals.css:28`) — 没有 Plus Jakarta Sans / DM Sans / JetBrains Mono，没有 `tabular-nums`，没有 Tailwind（无配置/依赖；`package.json:40` 仅在 `pnpm.onlyBuiltDependencies` 中提及 `@tailwindcss/oxide`；审计文档第 99 行确认 Tailwind 不存在），深色模式通过 `prefers-color-scheme` 而非 `@custom-variant` 实现。
11. **PARTIAL** — 容量限制说明已存在：`lib/list-cap.ts` 中的 `capNote` ("Showing the newest 50 …") + `components/list-cap-note.tsx`，在 rep cards/deliveries/orders、office orders 和 reminder-log 中使用（限制为 50；office orders 为 200）；但不存在可搜索超过 500 条的选择器 — office devices/team/territories 硬限制为 `.limit(500)` 且无搜索功能（`devices/page.tsx:42-44`, `team/page.tsx:36`, `territories/page.tsx:31,36`）。
12. **TRUE but stale** — AUTH-16 在 `docs/plans/in-progress/2026-11-05-remaining-implementation.md:98`（定义）中有引用，在 `docs/plans/README.md:72` 中记录为已完成 (PR 74–77)，修复日志位于 `docs/log/2026-11-06-claude-auth-dead-ends.md:2`，并合并为 PR #75 (`docs/integration/2026-11-20-branch-reconciliation.md:30,174`)；`docs/06-security-plan.md` 中无内容 — Wave C 中引用的已过时项已完成。
13. **PARTIAL** — `apps/web/app/office/(shell)/invoices/[id]/page.tsx` 存在，包含 `window.print()` ("Print or save as PDF", 第 91 行)，并通过 `office_signature_image` 获取签名，以及实际的打印 CSS（`globals.css:70` 处的 `@media print` 以及约 152–162 行处的 invoice-sheet 代码块，包含 `@page { size: A4; margin: 14mm }` 和页面计数器）；无服务器端 PDF — `apps/web` 中不存在 `application/pdf` 或 PDF 路由处理程序，因此 B-46 服务器 PDF 确实缺失。

## 错误 / 虚构的主张

- **Surface resolution 存在于 `env.ts`/`proxy.ts`/clients 中** (主张 1) — 代码中不存在；仅 `env` 变量名存在于 `.env.example` 和部署文档中。
- **PWA manifest 存在** (主张 4) — 什么都没有。
- **Service worker / Serwist 存在** (主张 5) — 不存在；仓库自身的审计文档将 Serwist 列为缺失。
- **`PWAInstallButton` 存在** (主张 6) — 虚构的组件名称，无匹配项。
- **Rep 应用中存在离线连接横幅** (主张 7) — 无。
- **`/app` 仍然显示 bag/delivery/cash-handover 链接** (主张 9) — 在 origin/main 上已被隐藏；MJ 2026-11-20 的裁决已在 `app/page.tsx` 中应用。

外部计划：`C:/Users/moizjmj/OneDrive/Attachments/Documents/Downloads/implementation_plan.md` (已阅读；未根据工作树进行验证 — 所有证据均来自 `origin/main` blobs)。未进行任何写入；所有 git 命令均为只读。