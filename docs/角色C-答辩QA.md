# 角色 C 答辩模拟问答（前端 + 部署 + 视图②④）

> 基于 `/home/yin/EbolaViz2026` 源码，逐题附代码出处。

---

## 一、页面架构与布局

### Q1: 为什么选择 CSS Grid 而不是 Flexbox 做整体布局？

CSS Grid 适合二维布局（行 × 列），Flexbox 适合一维排列。整体页面是 4 行 × 2 列的网格结构，Grid 天然契合。

具体策略（[css/style.css:11-23](css/style.css#L11-L23)）：
- 模板列 `55fr 45fr`：热力图比时序图宽 10%，因为它承载 GeoJSON 地图需要更多水平空间
- 模板行分别为 `auto / 500px / 420px / 450px`，给每行设最小高度防止图表挤压
- `grid-template-areas` 直接对应语义化的视图排布，可读性强

```css
grid-template-areas:
  "titlebar  titlebar"    /* 标题栏跨两列 */
  "heatmap   timeline"    /* 时空配对：地图 + 时序 */
  "parallel  parallel"    /* 平行坐标独占整行（5 轴需要宽度） */
  "policy    detail";     /* 政策 + 统计面板 */
```

热力图内部的分栏（左 overview + 右 detail）改用 Flexbox——这是一维横向排列。

**延伸点**：如果用全部 Flexbox 嵌套实现同样布局，需要 3 层 wrapper div，DOM 层级深且不直观。

---

### Q2: 不同视图的 z-index 和 overflow 是怎么处理的？

ECharts tooltip 默认会被父容器的 `overflow: hidden` 裁剪。项目中三个视图需要 tooltip 溢出容器边界（[css/style.css:59-63](css/style.css#L59-L63)）：

| 视图 | overflow | z-index | 原因 |
|------|----------|---------|------|
| parallelView | `visible !important` | 2 | tooltip + brush 选择框不能裁剪 |
| policyView | `visible !important` | **3** | markLine 标签需要显示在平行坐标上方 |
| heatmapView | `hidden` | 1 | 地图 roam 拖拽不能溢出容器 |
| timelineView | `visible` | 1 | dataZoom tooltip 需要可见 |

关键点：`#view-policy { z-index: 3 }` 必须高于 `#view-parallel { z-index: 2 }`，否则政策事件的 markLine 竖线标签会被平行坐标遮挡——这是调试中发现的真实问题。

---

### Q3: 响应式布局怎么处理的？

使用 CSS `@media (max-width: 900px)` 断点（[css/style.css:97-106](css/style.css#L97-L106)）。

屏幕宽度 < 900px 时：
1. Grid 从 2 列切换为 1 列——所有视图垂直堆叠
2. grid-template-areas 全部改为单列
3. 热力图分栏从横向 flex 转为纵向——overview 地图在上，detail 面板在下

这不是「移动端优先」设计——本项目是桌面端可视化分析工具。900px 断点只是为了兼容笔记本小屏幕，没有做触屏适配。

---

## 二、视图 ② 时序趋势图

### Q4: 为什么 dataZoom 是唯一的时间过滤器？

这是项目早期的一个重要设计决策。最初有一个 titlebar 时间滑块 + dataZoom 双重控件，但两者存在同步问题——滑块拖动 → dispatch → 所有视图 render → dataZoom 也被重置，形成反馈循环。

最终方案：**dataZoom 是时间的唯一真相源**（single source of truth for time）。用户拖拽 dataZoom → `store.dispatch(setTimeRange([start, end]))` → 所有视图跟随。

关键实现细节（[timelineView.js:117-129](js/views/timelineView.js#L117-L129)）：
- **不在 dataZoom 配置中写 `start/end`**——让 ECharts 自己管理滑块位置。如果在每次 render 时注入 `{start: 0, end: 100}`，会造成「拖动 → dispatch → render → 滑块弹回」的死循环
- **仅 RESET_ALL 时显式设置** `{start: 0, end: 100}`（[timelineView.js:125-129](js/views/timelineView.js#L125-L129)），通过 `needsReset` 标志位控制

**250ms 防抖**（[timelineView.js:171-181](js/views/timelineView.js#L171-L181)）：ECharts dataZoom 在拖拽时以 ~60fps 触发事件，如果每次触发都 dispatch，会导致 5 个视图全部每秒重绘 60 次。250ms 延迟意味着用户停止拖拽后才触发全局更新。

---

### Q5: 概览模式和细则模式的设计思路？

两种模式解决不同的分析需求（[timelineView.js:53-107](js/views/timelineView.js#L53-L107)）：

**细则模式（默认）**：每个卫生区一条折线，用 Tableau 10 色板区分。适用场景是「追踪特定卫生区的疫情发展」。图例 `type: 'scroll'` 支持大量区域时滚动浏览。

**概览模式**：
1. 计算所有可见卫生区的每日合计（聚合线，红色 `#d32f2f`，线宽 2.5px，`z: 10` 置顶）
2. 各分量曲线以细线（0.8px）叠加在背景中，`silent: true` 不响应 tooltip/emphasis——避免 30+ 条分量线淹没交互
3. Y 轴标签动态切换为「合计病例数」
4. tooltip 专门查找聚合线（按 `seriesName === '全部区域合计'` 定位），不取 `params[0]`（可能是分量线）

**实现难点**：从「细则」切换到「概览」时，series 数量和 Y 轴 scale 完全改变。如果用 `replaceMerge`，旧 series 会残留、Y 轴不会自动重缩放。因此本视图始终使用 `notMerge: true` 全量替换（[timelineView.js:209](js/views/timelineView.js#L209)）。

**设计模式**：概览模式对应 Ben Shneiderman 的「Overview first, zoom and filter, then details on demand」——用户先看总体趋势，再切回细则深入研究个别区域。

---

### Q6: `stateKeysEqual` 是什么？为什么 timelineView 关注 `highlightedRegions`？

这是性能优化。Store 每次 dispatch 都通知所有 5 个视图。但不是所有 state 变化都影响每个视图——例如 `SET_SELECTED_POLICY_IDS`（点击政策标记）不应触发 timelineView 重绘。

`stateKeysEqual(prev, next, keys)` 只比较该视图关心的 key，相同则跳过 render（[dataLoader.js:178-194](js/utils/dataLoader.js#L178-L194)）。比 `JSON.stringify` 快得多——它是 O(k) 的浅比较，k 为该视图关心的 key 数。

timelineView 关心的 key（[timelineView.js:186](js/views/timelineView.js#L186)）：
```
['timeRange', 'animatingDate', 'selectedRegions', 'highlightedRegions', '_resetId']
```
包含 `highlightedRegions` 是因为细则模式下悬浮高亮需要加粗对应折线（`width: 3.5` vs 默认 `1.5`，[timelineView.js:101-103](js/views/timelineView.js#L101-L103)）。

`_resetId` 是 Store 中的一个递增计数器，每次 RESET_ALL 都 +1，确保即使 state 值不变（如全空→全空），reset 也能被检测到。

---

### Q7: 为什么 timelineView 模式切换不用 store 管理？

概览模式 `overviewMode` 是 timelineView 内部的局部状态（闭包变量），不写入 store。

原因：概览模式切换是**视图级显示偏好**，不是数据筛选条件。它不影响其他 4 个视图——热力图不关心时序图是「概览」还是「细则」。如果把 `overviewMode` 放入 store：
1. 其他视图需要忽略它（增加 `stateKeysEqual` 的维护负担）
2. store 的职责边界模糊——store 应该只存「哪些数据被选中」，不存「数据怎么展示」

---

## 三、视图 ④ 防控政策时间轴

### Q8: 政策事件的可视化编码是什么？

双图层设计（[policyView.js:124-142](js/views/policyView.js#L124-L142)）：

**底层**：每日病例趋势线（`#ddd` 灰色，`symbol: 'none'`，`silent: true`）——提供疫情发展的时间上下文。关键设计：趋势线使用 `{ animatingDate: null, selectedRegions: [] }` 过滤状态——在动画播放时保持稳定，不会随逐日切换跳动（[policyView.js:25](js/views/policyView.js#L25)）。

**顶层**：政策事件散点（`symbolSize: 16`），5 种类型配色（[colors.js:13-19](js/utils/colors.js#L13-L19)）：

| 类型 | 颜色 | 含义 |
|------|------|------|
| `lockdown` | `#d32f2f` 红 | 边境封锁、旅行限制 |
| `vaccination` | `#2e7d32` 绿 | 疫苗研发/接种 |
| `aid` | `#1565c0` 蓝 | 资金援助 |
| `health_response` | `#7b1fa2` 紫 | 医疗部署、战略计划 |
| `surveillance` | `#f57c00` 橙 | 监测、病例更新 |

选中态：黑色边框 2px（vs 默认白色 0.5px），同时触发 markLine 竖虚线标注。

---

### Q9: markLine 标签的错开排列是怎么做的？

这是解决密集标签重叠的关键设计（[policyView.js:48-73](js/views/policyView.js#L48-L73)）。

问题：6 月 5 日同时有 P023/P024/P025 三条事件，markLine 标签如果全在 `end` 位置会完全重叠。

解决方案——**基于日期聚类的三位置循环**：
1. 将选中事件按日期排序
2. 如果相邻事件日期差 > 2 天，cluster 重置
3. 同一 cluster 内的事件按 `['end', 'middle', 'start']` 循环分配位置（对应 top/center/bottom）
4. 标签 `width: 64` + `overflow: 'break'`：长标题自动折行，避免横向重叠

```javascript
const POSITIONS = ['end', 'middle', 'start'];  // top, center, bottom
if (prevDate && (new Date(curDate) - new Date(prevDate)) / 864e5 > 2) {
  clusterIdx = 0;  // new cluster → reset position cycle
}
posMap[pid] = POSITIONS[clusterIdx % POSITIONS.length];
```

另外，markLine 的 `data` 来自**未过滤的** `data.policies`（[policyView.js:51](js/views/policyView.js#L51)），而不是已过滤的 `policies`。这是因为：用户 dataZoom 缩到一个不包含该政策日期的时间段后，如果使用已过滤的数据源，已选中的 markLine 标签会消失——这会让用户困惑「我选中的标签去哪了」。

---

### Q10: 为什么 policyView 需要自己的 z-index 最高？

在 [css/style.css:61](css/style.css#L61) 中：

```css
#view-policy { overflow: visible !important; z-index: 3; }
```

z-index 3 > parallelView 的 z-index 2。原因是 markLine 的竖线标签（`position: 'end'` 时显示在图表顶部边缘以上）需要渲染在相邻视图（平行坐标图）上方。如果不设更高层级，平行坐标的 DOM 元素会遮挡政策事件标签。

---

## 四、应用入口与全局控制

### Q11: 为什么选 vanilla JS + ES modules 而不是 React/Vue？

这不是技术选型偏好，而是**课程约束驱动的最优解**：

1. **零构建工具**：不需要 webpack/Vite/Babel。助教只需 `python3 -m http.server` 就能跑
2. **代码量可控**：项目总共 ~2,150 行 JS，引入框架的样板代码可能比业务逻辑还多
3. **答辩可解释**：每个模块（store、action、view、utils）的职责和依赖关系一目了然，不需要解释框架生命周期（hooks、虚拟 DOM、依赖追踪）
4. **GitHub Pages 友好**：静态 HTML + CDN 依赖，零部署配置，`git push` 即上线

唯一外部依赖是 ECharts 5.5.0（CDN），因为手写 D3 实现平行坐标 + 地图 + 时序图的工程量超出课程范围——我们是**可视化课程**，不是 D3 课程。

---

### Q12: 播放动画是怎么实现的？为什么是 800ms？

[main.js:72-92](js/main.js#L72-L92)：

```javascript
animTimer = setInterval(() => {
  if (idx >= dates.length) { stopAnimation(); return; }
  store.dispatch(setAnimatingDate(dates[idx]));
  idx++;
}, 800);
```

**原理**：不是真正的动画引擎——是简单的 `setInterval` 逐日推进。每次 dispatch `SET_ANIMATING_DATE` → `filterCases` 精确过滤到当日 → 5 视图全部重绘。

**800ms 的选择**：项目有 92 天数据，800ms × 92 ≈ 74 秒看完完整疫情发展。低于 500ms 时地图渲染跟不上（GeoJSON 1.3MB + 10k 数据行的 filter 计算），高于 1s 时播放太慢。

**可恢复暂停**：播放按钮点击时，如果当前已有 `animatingDate`，会从中断处继续（[main.js:76-80](js/main.js#L76-L80)），而不是总是从头开始。

**与 dataZoom 的关系**：播放时 `filterCases` 中动画日期覆盖时间范围（[dataLoader.js:74](js/utils/dataLoader.js#L74)）——`animatingDate` 存在时忽略 `timeRange`。这确保动画播放期间不会被 dataZoom 的状态干扰。

---

### Q13: 键盘快捷键的设计考虑？

[main.js:123-134](js/main.js#L123-L134)：

| 键 | 功能 | 设计原因 |
|----|------|---------|
| 空格 | 播放/暂停切换 | 视频播放器通用习惯，无需鼠标 |
| R | 重置所有筛选 | Reset 的首字母，直觉映射 |

**防误触**：R 键加了 `!e.ctrlKey && !e.metaKey` 守卫，防止 Ctrl+R（浏览器刷新）或 Cmd+R 被拦截。

**为什么没有更多快捷键？** 核心交互（刷选时间段、选中区域）依赖精确的鼠标操作，键盘无法替代。两个快捷键覆盖最频繁的操作（播放/重置），其他保持简单。实际演示中，R 键是最常用的——一键清空所有筛选回到初始状态。

---

### Q14: `window.__store` 和 `window.__data` 是干什么的？

[main.js:42-43](js/main.js#L42-L43)：

```javascript
window.__store = store;
window.__data = data;
```

这是**开发调试接口**，不是正式功能。答辩/演示时可以在浏览器 Console 中直接：
```javascript
__store.getState()                    // 查看当前筛选状态
__store.dispatch(setSelectedRegions(['Bunia', 'Mongbalu']))  // 手动筛选
__data.cases.filter(c => c.region === 'Bunia')  // 查看特定区域原始数据
```

生产环境应该删除这两行。保留是因为项目定位是课程作业，可复现性和调试便利性优先于安全性。

---

## 五、部署与工程化

### Q15: GitHub Pages 部署流程？

零配置静态部署：
1. 仓库设置 → Pages → Source: `Deploy from a branch` → Branch: `main` → `/ (root)`
2. Push 到 `main` 后自动部署，URL: `https://youarer1ght.github.io/EbolaViz2026/`
3. 没有 build step——index.html 就是入口，所有 JS 是浏览器原生 ES modules

**唯一注意事项**：`<script type="module">` 要求文件通过 HTTP(S) 加载（不支持 `file://` 协议）。所以必须 `python3 -m http.server` 或部署到 Pages，不能直接双击 index.html 打开。

---

### Q16: Git 分支策略和提交规范？

- **分支命名**：`feat/<描述>` 或 `fix/<描述>`（如 `feat/data-update-june2026`、`fix/heatmap-selection-sync`）
- **提交规范**：Conventional Commits——`feat:` / `fix:` / `docs:` / `refactor:`
- **合并方式**：直接 `git merge`（fast-forward 保留线性历史），不使用 squash merge——保留每个 commit 的独立历史便于回溯问题
- **推送**：课程项目可直接 push 到 main（无需 PR review）

开发流程：
```bash
git checkout -b feat/xxx
# ... 开发 + 多次 commit ...
git checkout main && git merge feat/xxx && git push origin main
git branch -d feat/xxx
```

---

### Q17: 作为角色 C，遇到的最大技术挑战是什么？

**timelineView 概览模式 + dataZoom 同步问题**，经历了三次迭代才稳定：

1. **第一版**：概览模式用 `replaceMerge: ['series']`——切换模式时旧 series 残留，Y 轴不缩放
2. **第二版**：加了 `'yAxis-tl'` 到 replaceMerge，导致曲线直接消失
3. **第三版（当前）**：全部改用 `notMerge: true`，永远全量替换

根本原因：ECharts 的 `replaceMerge` 机制在 series 数量和 yAxis 配置同时变化时行为不可预测。最终方案「全量替换 + 250ms 防抖 dispatcher」牺牲了一点理论性能（每次都重建 option 对象），换来了绝对可靠的行为。

这也解释了为什么现在项目中**全部 5 个视图统一使用 `notMerge: true`**——这条原则是从反复调试中总结出来的，已写入 [CLAUDE.md](CLAUDE.md) 设计决策 #2。

---

### Q18: 五个视图如何协同工作？从用户操作到视图更新的完整链路？

所有联动遵循同一模式（[CLAUDE.md 协调表](CLAUDE.md#L141-L150)）：

```
用户操作 → chart.on('click'/'datazoom'...) → store.dispatch(action)
→ reducer 产生新 state → store.subscribe 通知所有视图
→ 每个视图 render(newState)
```

以「用户在时序图上刷选 dataZoom」为例：
1. dataZoom 事件触发（~60fps）
2. 250ms 防抖 → `store.dispatch(setTimeRange([2026-06-01, 2026-06-15]))`
3. reducer：`{ ...state, timeRange: ['2026-06-01', '2026-06-15'] }`
4. 5 个视图的 render 被依次调用：
   - **heatmapView**：`filterCases` 过滤到 6/1-6/15 → 重算省级汇总 → 更新地图颜色
   - **timelineView**：dataZoom 滑块不动（我们没在 option 里注入 start/end）
   - **parallelView**：过滤病例到 6/1-6/15 → 重新计算 5 轴数据范围
   - **policyView**：过滤政策事件到 6/1-6/15 → 部分标记可能消失
   - **detailView**：重新计算统计卡片 → 更新排名条形图
5. `stateKeysEqual` 在不需要更新的视图上跳过 render

关键架构原则：**视图之间不直接通信**——所有协调通过 Store 中转。这确保了任意两个视图都可以独立开发和测试。
