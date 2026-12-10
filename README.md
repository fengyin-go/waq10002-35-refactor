# 管线巡检台

巡检班组沿管线路线记录隐患点，按区段核对巡检完成状态。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue   全部模块共享工作台（通用台账/状态流转）
│   ├── src/views/TurnoverView.vue    班组交接：交接单 + 回执 + 对账入口（懒加载）
│   ├── src/views/PressureView.vue    压力记录：通用台账 + 当班报表（懒加载）
│   ├── src/views/ReconciliationPanel.vue  对账专用面板（点开对账时才下载的分块）
│   ├── src/domain/shift-caliber.ts   压力/交接共用记录口径：UTC+8 班次窗口、原班次、对账四元组
│   ├── src/domain/turnover-report.ts 交接当班报表、迟到对账、回执生成与补录规则（懒加载）
│   ├── src/domain/pressure-report.ts 压力当班报表读取器（懒加载）
│   ├── src/api/local-service.ts      通用列表、筛选、动作流转、导出（不含对账逻辑）
│   ├── src/api/turnover-service.ts   压力/交接对账与回执能力（仅被懒加载页面引用）
│   ├── src/data/local-store.ts       模块数据 localStorage（seed 按需分块、异步播种）
│   ├── src/data/receipt-store.ts     交接回执独立台账（单独 localStorage 键）
│   ├── src/data/modules.ts           由各 domain 派生的模块元数据
│   ├── src/data/seed.ts              K08 试办档（JJ-P-1208/1209 + 四条压力记录）
│   └── vite.config.ts                分包：vendor-vue / seed-data / 各视图与对账面板
├── e2e/                      独立的 Playwright(playwright-core) 端到端脚本（不进应用构建）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 管线区段 | `segment` | 管线区段 | 区段编号、起点桩号、终点桩号 |
| 巡检路线 | `patrol` | 巡检路线 | 路线名称、覆盖区段、巡检频次 |
| 隐患记录 | `finding` | 隐患记录 | 隐患类型、发现时刻、所在桩号 |
| 泄漏检测 | `leak` | 泄漏检测 | 检测方式、浓度读数、检测时刻 |
| 压力记录 | `pressure` | 压力记录 | 压力数值、记录桩号、记录时刻 |
| 腐蚀评估 | `corrosion` | 腐蚀评估 | 评估位置、腐蚀等级、检测方法 |
| 维修登记 | `repair` | 维修登记 | 维修编号、维修内容、下达时刻 |
| 阴极保护 | `cathodic` | 阴极保护 | 保护点位、电位读数、测量时刻 |
| 阀门台账 | `valve` | 阀门台账 | 阀门编号、开关状态、所在桩号 |
| 标志桩 | `marker` | 标志桩 | 桩号名称、桩体类型、埋设位置 |
| 穿越记录 | `crossing` | 穿越记录 | 穿越类型、穿越位置、防护措施 |
| 廊道巡查 | `rightofway` | 廊道巡查 | 巡查段落、侵占类型、发现时刻 |
| 涂层检测 | `coating` | 涂层检测 | 检测段落、涂层类型、破损程度 |
| 清管记录 | `pigging` | 清管记录 | 清管器编号、收发站名称、运行时刻 |
| 应急演练 | `drill` | 应急演练 | 演练主题、参与班组、演练日期 |
| 作业许可 | `permit` | 作业许可 | 许可编号、作业内容、有效期至 |
| 承包商日志 | `contractor` | 承包商日志 | 承包商名称、工作内容、施工日期 |
| 班组交接 | `turnover` | 班组交接 | 交班人员、接班人员、交接地点、班次、交接区段、交接开始/结束 |

## 压力记录与班组交接的统一记录口径

- 两处报表（压力当班报表、交接当班/迟到对账）都只读 `src/domain/shift-caliber.ts` 这一份口径：
  - 时刻按 UTC+08:00 解释，班次窗口是半开区间 `[开始, 结束)`，所以 06:00 整的读数归 06:00 开班的日班；
  - 对账统一按四元组「登记编号、记录时刻、压力数值、原班次」核对，并按记录桩号限定站点，隔壁 K80 的读数不会进 K08 回执。
- 压力记录的「确认记录」只改压力台账状态（草稿/待确认口径不变），**不**直接产生交接数据。
- 只有接班员在班组交接实际办理（确认记录）后，签收的压力记录才写入**独立回执台账**
  `src/data/receipt-store.ts`（localStorage 键 `pipeline-patrol:turnover-receipts`）。
  因此运营概览的登记总量、待处理、异常合计完全不被回执影响。
- 迟到确认的读数：原班次回执办成后才确认的记录进入迟到对账；可由原班次「补签」，
  也可随下一班「补收」并在四元组里标明原属班次。追加只落在某一份已办成的回执上，可追溯原班次，
  已进回执的记录不再显示为待办；重复确认已办成的交接单是幂等的，不会重复生成回执。
- 班组交接原单的编号与状态仍在通用工作台照常查询，回执是另一份台账，不改写原单。

## 资源加载与体积

- 压力记录、班组交接页面以及 `ReconciliationPanel` 对账面板均为路由/组件级动态分块；
  对账专用资源只有值班员点开「展开对账」时才下载。
- `vendor-vue`、`seed-data` 各自独立成块；seed 仅在首次播种/重置时按需加载。
- 生产构建下，从空缓存直达班组交接、展开对账前的同源 JavaScript 解码体积控制在 150000 字节以内。

## 约定

- 通用模块共享 `frontend/src/views/WorkbenchView.vue`，读写统一走
  `frontend/src/api/local-service.ts`；压力/交接的对账与回执能力走懒加载的
  `frontend/src/api/turnover-service.ts`。
- 字段、状态、动作与流转目标由 `frontend/src/data/modules.ts` 从各 domain 模块派生；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `pipeline-patrol:entries`（回执另存于
  `pipeline-patrol:turnover-receipts`，一并清除即可回到完全初始状态）。
