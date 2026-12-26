# EbolaViz2026 — 2026 年埃博拉疫情 3D 时空可视分析系统

> 数据可视化导论课程大作业 | 3 人团队 | 纯前端零构建部署（ECharts 5 + ECharts-GL + Lucide Icons）

---

## 快速开始

```bash
git clone https://github.com/youarer1ght/EbolaViz2026.git
cd EbolaViz2026
python3 -m http.server 8080 -b localhost
# 浏览器打开 http://localhost:8080
```

> 看到封面粒子背景、4 张数字滚动 KPI 卡片与顶部常驻 HUD 即启动成功。向下滚动或点击右侧章节导航点可浏览全部 8 个整屏分析章节。

### 备选启动方式（`npx serve`）

```bash
npx serve . -p 8080
```

| 方式 | 依赖 | 特点 |
|---|---|---|
| `python3 -m http.server 8080 -b localhost` | Python 3（系统自带） | 零下载、即时启动 |
| `npx serve . -p 8080` | Node.js | 自动带 CORS 头，接近 GitHub Pages 静态部署 |

---

## 系统亮点（8 屏 3D 叙事式工作台）

| 章节 | 核心视图与交互 |
|---|---|
| **00 封面总览** | Canvas 粒子连线背景（离屏自动暂停）+ 4 张动画计数 KPI + 下滑引导 |
| **01 3D 空间态势** | ECharts-GL `map3D` 地形浮雕（高度 + 对数色阶双编码）；点击省份隆起至画布中央聚焦、其余区域下沉退隐，点击空白复位；默认锁滚轮优先翻页，支持一键解锁自由旋转 |
| **02 时序演进** | 每日新增柱 + 7 日均线 + 累计确诊（右轴）+ 运行 CFR + `6/13` 实测/SEIR 分界；底部滑块刷选全局时间窗；下方 Top 6 省份堆叠面积 |
| **03 政策干预** | 全宽 5 泳道政策时间轴 + 每日病例面积背景 + 4 张「前后 7 日病例变化」效果对比卡 |
| **04 多因素关联** | 6×6 Pearson 相关系数矩阵热力图 + 点击任意单元格实时切换右侧气泡散点与 OLS 回归（`r` / `R²`） |
| **05 疫情结构** | 国家 → 省 → 卫生区三级旭日图 + 2×3 态势 KPI + Top 15 CFR 渐变排行 |
| **06 跨境传播** | 7 个乌干达-刚果(金)陆路口岸涟漪 + 疫源外溢飞线动画 + 乌干达日增/累计曲线 |
| **07 数据与方法** | 非对称 Bento 布局：CC BY 4.0 数据来源矩阵、三步建模说明与 AI 协作声明 |

- **跨屏多视图联动**：顶部常驻吸顶 HUD 实时展示全局筛选芯片（时间窗 / 已选卫生区 / 对照政策，支持逐项清除），配合 `IntersectionObserver` 懒加载与脏标记重绘。
- **快捷键**：`Space` 播放/暂停逐日演进 · `R` 全局重置 · `PageUp` / `PageDown` 切换章节。

---

## 文档导航

| 文档 | 说明 |
|---|---|
| [docs/系统文档.md](docs/系统文档.md) | **课程核心提交文档**：设计需求、8 屏架构、SEIR 外推方法、案例分析、AI 声明与维护指南 |
| [docs/重构与改良报告.md](docs/重构与改良报告.md) | 从 2D 仪表盘到 8 屏 3D 工作台的完整重构演进、统计反思与性能优化复盘 |
| [CLAUDE.md](CLAUDE.md) | 开发者与 AI 协作指南：目录职责、状态流、测试契约与答辩设计决策 |
| [docs/分工说明.md](docs/分工说明.md) | 团队 3 人分工与贡献度说明 |
| [docs/中期文档.md](docs/中期文档.md) | 中期阶段报告（历史快照） |

---

## 项目结构

```
EbolaViz2026/
├── index.html                   # 8 屏整屏滚动 SPA 入口（ECharts 5 + ECharts-GL + Lucide CDN）
├── css/
│   ├── base.css                 # 设计变量、大气战术背景层、常驻吸顶 HUD、章节导航点
│   ├── sections.css             # 8 个 100vh 吸附滚动章节与 Bento/网格布局
│   └── effects.css              # 滚动渐显、脉冲与动效
├── js/
│   ├── main.js                  # 入口：并行加载数据 → Store → HUD / 特效 / 懒加载章节
│   ├── store.js                 # 集中式可观察 Store + reducer
│   ├── actions.js               # Action creators
│   ├── core/
│   │   ├── sections.js          # IntersectionObserver 懒加载 + 脏标记重绘
│   │   ├── hud.js               # 常驻 HUD 筛选芯片、逐日播放进度条与快捷键
│   │   └── effects.js           # 封面粒子网络、数字滚动、顶部滚动进度条
│   ├── views/
│   │   ├── map3dView.js         # 01 3D 地形浮雕地图（选中隆起居中 + 点击空白复位 + 侧栏情报卡）
│   │   ├── trendView.js         # 02 时序演进（日增/MA7/累计/CFR + Top6 堆叠面积）
│   │   ├── policyView.js        # 03 5 泳道政策时间轴 + 前后 7 日效果对比卡
│   │   ├── factorsView.js       # 04 6×6 Pearson 相关矩阵 + 点击联动散点回归
│   │   ├── sunburstView.js      # 05 国家→省→卫生区三级旭日图
│   │   ├── rankingView.js       # 05 2×3 态势 KPI + Top15 CFR 排行
│   │   └── borderView.js        # 06 7 个跨境口岸涟漪 + 外溢飞线 + 乌干达曲线
│   └── utils/
│       ├── dataLoader.js        # Promise.all 并行加载 + 记忆化筛选/汇总
│       ├── analytics.js         # dailySeries / MA7 / cumulative / policyImpact / OLS / pearsonR / hierarchy
│       └── colors.js            # 深色主题 Token、对数色阶与格式化工具
├── data/                        # 病例、人口医疗、政策、口岸、GeoJSON（CC BY 4.0）
├── scripts/                     # Python 离线数据抓取、SEIR 外推与构建脚本
├── tests/                       # Node.js 原生 node:test（15 suites / 21 tests）
│   ├── helpers.js               # 共享数据夹具与 Mock DOM/ECharts
│   ├── unit.test.js             # Store / DataLoader / Analytics 纯函数单测
│   ├── data.test.js             # 全量数据完整性与跨文件一致性校验
│   └── views.test.js            # 全部视图契约、点击联动与懒加载脏标记测试
└── docs/                        # 系统文档、重构报告、中期文档、分工说明
```

---

## 命令速查

```bash
# 启动本地开发服务器
python3 -m http.server 8080 -b localhost

# 运行全部自动化测试（Node.js 18+ 原生测试运行器，零依赖）
node --test tests/*.test.js

# 从 CSV 重新构建分析用 JSON 并校验交叉一致性
conda activate EBOLAVIZ
python3 scripts/build_real_data.py
```
