# TelaCanvas 设计系统

版本：1.0
状态：正式设计方向，分阶段落地

## 1. 视觉方向

关键词：

温润、克制、专业、通透、平衡、精致。

界面应在第一眼具有明确的视觉秩序，
在连续使用数小时后仍保持舒适。

画布是主要工作空间。
用户正在创作的内容拥有最高视觉优先级。

工具栏、节点、面板和弹窗服务于创作内容。

避免：

- 多层高饱和渐变。
- 过强的外发光。
- 大面积纯黑和纯白形成的刺眼对比。
- 缺少功能价值的装饰。
- 过度胶囊化。
- 每个区域都使用独立卡片。
- 无规律的圆角、边框和间距。
- 为视觉效果牺牲可读性。

## 2. 主题策略

默认视觉方向保留现有 Apple Blue 的清爽感，
使用略带温度的中性色和清晰的蓝色操作强调。

保留蓝图 21、活版手记、录音棚及已有经典主题。

保留用户自定义主题及原有 ID。

现有主题的默认配色不得在未经视觉验收时批量替换。

下列颜色作为设计目标参考，
落地前需要结合现有主题做对比度检查。

浅色参考：

canvas           #F3F4F6
surface          #FCFCFD
surface-raised   #FFFFFF
surface-muted    #ECEFF3
text-primary     #20242B
text-secondary   #596273
text-muted       #667085
accent           #0066CC
accent-hover     #0058B5
accent-active    #004B99
accent-soft      #E5F0FF
border           #DDE2E9
border-strong    #B9C2CF
success          #16734A
warning          #975500
danger           #B42332

深色参考：

canvas           #17191D
surface          #202329
surface-raised   #292D34
surface-muted    #252930
text-primary     #F0F2F5
text-secondary   #B2BAC6
text-muted       #98A3B3
accent           #69ACFF
accent-hover     #88BCFF
accent-active    #529BFA
accent-soft      #203A59
border           #353B45
border-strong    #596372
success          #62D9A2
warning          #F3B85C
danger           #FF8190

深色模式的亮蓝按钮优先使用深色文字，
可参考 #101923。

不得默认使用白色文字搭配亮蓝按钮，
必须先检查实际对比度。

所有颜色通过语义变量使用。

优先兼容已有：

--canvas
--sheet
--input
--ink
--action
--actionText
--key
--wire
--port

建立新变量时先检查现有变量能否复用。

## 3. 间距体系

基础间距单位 4px。

建议 token：

space-1    4px
space-2    8px
space-3    12px
space-4    16px
space-5    20px
space-6    24px
space-8    32px
space-10   40px
space-12   48px
space-16   64px

同组元素使用较小间距。
不同功能组使用较大间距。

普通表单组间距建议 16～24px。
节点内部主要区域建议 12～16px。
弹窗内容边距建议 20～24px。

禁止随意使用 7px、13px、19px 等布局值。

允许 1px 边框及必要的几何计算例外。

## 4. 字体与排版

优先使用系统字体。

Windows 优先兼容：

Segoe UI
Microsoft YaHei UI

其他系统使用对应系统字体回退。

正文建议 14px。
辅助说明建议 12～13px。
控件文字建议 13～14px。
节点标题建议 14～15px，字重 600。
面板标题建议 16～18px。
页面标题建议 20～24px。

正文行高建议 1.5～1.7。
标题行高建议 1.25～1.4。

中文长文本必须具有合理换行规则。

不可使用过小字号掩盖布局问题。

画布缩放允许视觉尺寸随缩放变化，
但应提供恢复可读比例的操作。

## 5. 圆角与层次

radius-xs     4px
radius-sm     6px
radius-md     8px
radius-lg     12px
radius-xl     16px
radius-full   999px

普通输入控件 6～8px。
节点 12px 左右。
浮动面板 12～16px。
弹窗 16px 左右。

圆角完整胶囊仅用于确有意义的状态标签等组件。

层级原则：

基础画布
节点
选中节点
固定工具栏
浮动面板
弹窗遮罩
模态弹窗
全局通知与工具提示

统一管理 z-index。

阴影采用弱对比、多层轻阴影。

Liquid Glass 用于浮动工具栏、设置控件、关闭按钮和短提示。面板保留稳定底色，缺少 WebGL2 时使用 CSS 外观。

禁止对大量画布节点同时使用高成本模糊效果。

## 6. 动效

duration-fast       120ms
duration-normal     180ms
duration-slow       240ms

ease-standard       cubic-bezier(0.2,0,0,1)
ease-out            cubic-bezier(0.16,1,0.3,1)

hover 反馈 120ms 左右。
按钮按压 80～120ms。
浮层进入 180～240ms。

优先使用 opacity 与 transform。

拖拽和画布平移保持直接跟手。

支持 prefers-reduced-motion。

避免无意义循环动画和影响操作的长过渡。

## 7. 组件状态

所有交互组件按实际适用范围覆盖：

default
hover
focus-visible
active
disabled
loading
empty
error

任务组件额外覆盖：

queued
running
completed
failed
cancelled
unknown
recovering

任务状态至少使用两种信息表达方式，
如图标加文字。

不得仅靠颜色区分失败、运行和排队。

## 8. 页面布局

每个界面保持一个主要视觉焦点。

主要操作保持清晰。
高级设置默认折叠或渐进展开。
避免在多个位置重复显示相同警告。

常用操作应可快速发现。

底部工具栏、缩放条、快捷提示之间
必须具有明确的空间分配规则。

当可用空间不足时，
优先隐藏低优先级说明，
再折叠次要命令。

禁止使用遮挡作为响应式处理方式。

## 9. 画布与节点

节点头部负责识别类型、名称与状态。
节点主体承载创作内容。
节点底部放置主要操作或必要反馈。

统一端口位置、尺寸和连接反馈。

长内容优先采用可扩展编辑器或独立面板。
避免将复杂创作表单压缩成极窄的长条节点。

选中状态必须在深色与浅色中清晰可见。

拖动、连接、框选和缩放期间，
避免破坏用户正在编辑的文本与焦点。

## 10. 响应式与无障碍

重点验收：

2560×1600
1920×1080
1536×864
1440×900
1366×768
1280×720
1024×768

Windows 缩放：

100%
125%
150%

普通文字对比度目标至少 4.5:1。
大号文字至少 3:1。
关键非文本控件与背景至少 3:1。

支持：

Tab 导航
Shift+Tab
Enter
Space
Escape
清晰焦点环
模态焦点管理
减少动效设置

窄窗口不得导致主要按钮无法操作。

## 11. 视觉验收

所有界面任务必须交付：

修改前截图。
修改后截图。
浅色截图。
深色截图。
窄窗口截图。
主要交互状态截图。
异常状态截图。

截图使用真实运行结果，
禁止只提供设计稿或代码片段。

## 12. 仓库落地与验证（TC-M1-001 补充）

本章只补充仓库实际路径、已验证命令与审计证据，
不改变第 1–11 章的视觉方向、主题策略或验收标准。

### 12.1 设计落地的实际文件

| 内容 | 实际路径 |
| --- | --- |
| 全局语义变量、经典配色、布局与响应式 | `style.css` |
| 主题皮肤（蓝图 21、活版手记、录音棚）与 `data-swatch` | `skins.css` |
| 节点头部、主体、端口、状态行、剪辑片段行 | `nodes.css` |
| 顶栏、四边浮动工具栏、缩放条与窄屏避让 | `shell-ui.css` |
| 生成属性、版本缩略图、参数展开与视口适配 | `inspector.css`、`js/inspector.js`、`js/app.js` |
| 外观设置、环境安装与模型面板 | `setup-ui.css` |
| 节点渲染、状态文案、参数面板、主题切换 | `js/app.js` |
| 主题 ID、`PALETTES`、节点尺寸与像素推导 | `js/board-graph.js` |
| 页面骨架与顶栏、底栏 | `index.html` |

现有主题 ID 与用户自定义颜色的兼容要求以
`js/board-graph.js` 的 `PALETTES` 与 `style.css` 的变量为准，
不得在未验收时批量替换。

### 当前画布布局

主视图采用浮动工具栏和按需打开的右侧属性栏。默认保留完整画布，选择生成节点后点「细节」显示参数。工具栏四边均可停靠，窄屏优先保证参数、素材、缩放和恢复操作可达。画布节点用 CSS 底色、轮廓和阴影，连线与端口保持原有坐标。用户指定的工具栏和节点颜色优先。

节点标题显示用途，技术类型保留在悬停提示和辅助文本中。只突出当前生成节点的主操作。画布上只有一个生成节点且没有其他选择时也突出该操作。多选时取消主操作高亮。版本栏每次最多加载两个相邻预览，切换目标时同步文件地址和操作对象。

桌面节点采用 A+B 方案。参考图、图片和视频预览占满卡片可用宽度，保留素材比例。已出图的图片和视频节点让摘要与编辑控件共用空间，鼠标移入参数行、选中节点或键盘聚焦后直接编辑。未出图的节点直接展示控件。用户的输入框底色优先于默认配色，编辑时不得重建播放器或改变连线端点。参数同步与几何稳定性由 `canvas-ui.spec.mjs` 和 `rendering.spec.mjs` 覆盖。

桌面打开侧栏时，优先让目标卡片的操作保持可见。如果平移会裁掉上游卡片，且原本横向完整显示的画布在缩小 10% 以内即可放下，允许临时缩放。通过关闭按钮或键盘收起时，未手动调整的视图回到原位。节点坐标不随视口适配改变。使用 `shell-ui`、`dock`、`inspector`、`canvas-ui`、`rendering` 和 `preferences` 浏览器用例验收。

桌面端以连续操作为准。工具栏的添加菜单优先在入口旁展开，不能替换右侧属性栏。键盘方向键按两列移动，Esc 只退当前层。素材库从左侧打开并聚焦搜索，生成历史按触发入口选择位置，关闭后回到该入口。项目菜单、生成历史和素材库之间切换时避免重叠。

工具栏添加与素材库点击添加应保持用户缩放，在空位放置卡片。自动接线保留下游方向，空间不够时允许平移视图。拖放和画布右键仍以实际落点为准。通过 `dock.spec.mjs` 验证入口距离、键盘、自动连线及撤销，通过 `import-retry.spec.mjs` 验证素材遮挡、焦点和迟到响应。

### 12.2 审计已复核的界面事实

以下数值来自基线 `5d43e7f` 的真实运行与截图，
作为后续 M3 修复的对照，不构成新的设计决策。

| 项 | 实测结果 | 证据 |
| --- | --- | --- |
| 底部提示与工具栏重叠 | 1536×864 下重叠 18.85px，重叠处顶层为按钮 | `05-design/screenshots/R03`、`D03`；`05-design/REPORT.md` |
| AI 创作节点宽度 | 324×1410～1517px（视口/内容不同），`#cards article{width:324px}` 覆盖 `.workNode.story` | `05-design/screenshots/D04`；`nodes.css:251`、`style.css:2232` |
| 深色主按钮对比度 | `#ffffff` on `rgb(10,132,255)` = 3.65:1，低于 AA 4.5:1 | `05-design/screenshots/T08`；`style.css:1961-1964` |
| 设置弹窗宽度跳变 | 4 个页签实测 495/495/810/810px | `05-design/screenshots/D05` |
| 经典配色缩略图 | 石墨/界标黄/雾蓝/陶土共用同一渐变 | `05-design/screenshots/D07`；`style.css:3278-3285` |
| 整理画布缩放 | 20 节点整理后 z=0.12（触底） | `05-design/screenshots/X01` |
| 剪辑片段行错位 | 324px 卡片内第 2、3 行 `×` 独占一行 | `05-design/screenshots/D01`；`nodes.css:218-224` |
| 任务状态不可区分 | 五种状态同色 11px、无图标、无 `data-state` | `05-design/screenshots/S17`；`nodes.css:491` |

### 12.3 视觉验收命令

以下命令需要先启动画布（`http://127.0.0.1:17888`），
并安装 `playwright-core` 与 Chrome。
脚本会改写当前浏览器画布/主题，必须在独立浏览器配置或临时目录执行。

```bash
npm install --no-save playwright-core
node appearance-test.cjs
node controls-test.cjs
TEMP=/tmp/tela-visual node resize-test.cjs
```

以上为 Linux 审计环境写法；Windows 请在 PowerShell 中设置
`$env:TEMP` 后执行同名脚本。

| 脚本 | 基线 5d43e7f 结果 | 说明 |
| --- | --- | --- |
| `appearance-test.cjs` | PASS | 主题/皮肤/调色/动效与选中撤销断言 |
| `controls-test.cjs` | PASS | 首次因宿主被回收连接失败，重跑通过 |
| `resize-test.cjs` | 9/10 通过 | `story` 节点宽高不变，与 `TC-DSN-UI-004` 同源 |

截图与对比数据位置：
`05-design/screenshots/`、`05-design/contrast.csv`、`05-design/tokens.csv`。
证据根目录：
`/trae/shared/agv2_0b57eda826c08071a3366f1b0f91ed20816ecd2b/audit-tc-p0-001/TelaCanvas-Audit-5d43e7f/`。

### 12.4 交付边界

- 所有界面任务仍需按第 11 章交付修改前/后、浅色/深色、窄窗口、
  交互态与异常态截图。
- 审计环境为 Linux + headless Chrome，Windows 100%/125%/150%
  与高 DPI 仍需目标机复验。
- 不得以本文 12.2 的实测值替代修改后的重新测量。
