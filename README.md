# Tela Canvas

在 Windows 本地用节点连接提示词、参考素材、Tela 生成任务和后续视频超分。前端使用浏览器，Python 服务只监听本机。项目不包含模型权重、Tela 引擎、ComfyUI 工作台、私人素材或生成记录。

## 首次启动

1. 在 Windows x64 上把压缩包完整解压到可写、路径较短的目录，建议使用容量充足的 SSD。双击「启动画布.cmd」。
2. 选择国内镜像或官方直连。启动脚本下载并核验 uv，优先使用可用的 Python 3.13，也可按需下载 Python，随后安装独立画布环境。首次启动需要联网。出错请查看 bootstrap.log，切换源重试。
3. 浏览器打开 http://127.0.0.1:17888 。首次未检测到 Studio 时，画布右上角会显示可关闭的提示，点「去配置」进入「全局设置 → 环境安装」；提示不阻塞画布编辑。核对 GPU、驱动、系统内存、磁盘、服务与缺项。没有兼容的生成后端仍可编辑画布。
4. Tela Studio 不需要另找安装包：在「全局设置 → 环境安装」点击 01 Tela Studio 的「下载并安装」（内置 Studio 0.4.15 与 Tela 0.5.20），或先启动已有的 Studio。待服务就绪后到「全局设置 → Tela Studio」选择工作流或展开单项列表。确认下载量、模型盘和下载源后点击「下载所选」。模型盘可在完整原生设置中修改。不要在下载过程中更换模型目录。
5. 需要抽卡和高清重建时再安装 Mie 二阶段。安装前先确定 Studio 模型目录，安装器会把这个目录写入 MieTela/extra_model_paths.yaml。然后在模型页选择 Mie 二阶段，补齐权重。以后更改 Studio 模型根目录需同步修改该映射并重启 Mie。
6. 安装时保持服务运行。再次启动继续使用同一目录和浏览器。不要移动已创建的 Python 虚拟环境。已有同名目录受保护，安装器仅继续自己标记的未完成安装。

## 检查版本、修复与回退

- 顶栏「服务」显示画布版本、生成服务状态和环境诊断。文件更新后先保存画布并等待生成和安装任务结束。关闭浏览器不会停止服务。无法确认旧服务归属时请保留现场，避免结束其他程序。
- 在画布目录运行 `.\.venv\Scripts\python.exe launch.py --version` 查看本地版本和构建号。用 `.\.venv\Scripts\python.exe launch.py --check` 核实运行中的 17888 和 17891 是否属于同一目录、构建和进程。两条命令都不会启动服务。启动失败时查看 `17888.log`，环境问题查看 `bootstrap.log`。
- Windows 首装使用带哈希的 `requirements-win.lock`。原环境损坏时先退出该目录的画布服务，把 `.venv` 改成未使用的名称，再双击启动。脚本会保留旧环境，在 `.packages` 内暂存新环境，依赖检查成功后才启用。
- 更新前用「本机备份与恢复」保存，再从画布菜单导出 JSON。新版解压到相邻空目录，保留原目录。两边服务都已退出后才能复制 `.canvas-backups`、`.job-receipts.sqlite3` 和 `libraries.json` 到新目录。数据库若有同名日志文件或任务仍待核对，先回到原版完成恢复。确认素材路径、画布和任务历史后再继续创作。
- 回退前另存新作品和媒体，再关闭新版服务并从原目录启动。两个版本使用同一浏览器地址，切换目录不会自动回退浏览器工作副本。需要恢复时选择对应日期的备份，恢复结果会追加为新画布。
- 本开发包采用目录安装。停用或卸载前保留以上文件、`场景`、`回收区`、外部素材及成片，核对备份可读后再单独处理程序目录。相邻的生成服务和模型目录可能被其他项目共用。

## 项目、素材和成片

- 点击顶栏的画布名，新建空白项目或选择视频、二阶段、图片模板。最近打开的画布会排在前面，原始存档顺序不变。
- 导入部分失败时可在原画布点击「重试导入」，只重试失败的文件。刷新或关闭页面后需重新选择。参考素材无法预览时可刷新，或将素材库里的文件拖到原节点重新关联。
- 在生成卡上点击「版本」对照画面和参数。「使用此版」切换输出，「复用参数」只更新有记录的设置，不会提交任务。旧档缺少的随机种子和会话不能还原。Mie 高清重建需要原预览会话。
- 在「历史」查看各画布正在执行的任务。部分服务断线时仍显示可读取的记录，连接恢复后点击「重试」。
- 剪辑台可为片段单独指定版本。点「导出检查」核对素材能否读取、入出点、预计时长与磁盘空间。仅支持宿主允许的生成目录内的视频。检查不生成成片，「导出 MP4」会按最新时间线重新核实。

## 剧本与分镜

- 打开「全局设置 → 提示词模型」，选择「DeepSeek 官方」，填写自己的 [API Key](https://platform.deepseek.com/api_keys)，点击「保存并测试」。默认用 Flash，可切换到 V4 Pro。配置由本机 Tela Studio 保存，切换服务前请妥善保管原密钥。测试和云端创作可能计费。
- 在「AI 创作」里写剧本，点「拆为镜头」。如果只有故事大纲或剧本，确认后由当前模型生成分镜并拆成节点，最多 8 镜。这个操作不会启动视频生成。
- 已有分镜可以直接粘贴到「分镜」页，每镜另起一行，例如「镜头 1：列车进站」和「镜头 2：车门打开」。也支持在标题下一行写正文。手动拆分最多 32 镜，无需调用模型。分镜页有内容时优先使用它。
- 每镜都会从创作节点连到提示词，再连到视频生成节点。重新拆分保留旧节点，托管列表使用最新一组。

## 下载与兼容性

- 后端直连使用 GitHub、PyPI、PyTorch，镜像使用 gh-proxy.com、阿里云 PyPI 和南京大学 PyTorch 镜像。组件压缩包按固定版本和 SHA-256 验证。镜像由第三方运营，可能有同步延迟。校验失败请切换渠道，勿跳过校验。
- 固定组件来自 [Tela Studio 0.4.15](https://github.com/panxxpan/Tela-H3-Studio)、[Tela 0.5.20](https://github.com/sfumato-ai/tela)、[ComfyUI 0.43](https://github.com/Comfy-Org/ComfyUI) 和 [ComfyUI-Mie-Tela](https://github.com/MieMieeeee/ComfyUI-Mie-Tela)。各组件和模型的许可证以原项目为准。工作台辅助节点内的 H3 放大代码及许可证见 mie-template/custom_nodes/MieTela-H3Upscale。
- 画布调用本地 Studio 的模型下载器。可选官方 Hugging Face、HF-Mirror、ModelScope 或自动选源。个别模型仅提供部分来源。下载完会重扫目录、更新工作流选项并复检，保留用户已明确选择的参数。Studio 还可能安装下载 SDK、CUDA 运行库和 FFmpeg。
- 预留 4 GB 给 Studio、12 GB 给可选的 Mie 环境，模型权重、下载缓存和输出另计。内存和显存需求取决于工作流。Mie 使用 CUDA 13 版 PyTorch 和 INT8 文本编码器，低内存设备优先尝试 Studio INT4 短视频。无 NVIDIA GPU 或驱动不兼容时，安装模型本身不能解决硬件限制。
- 运行日志位于画布目录。安装错误看 install.log，服务错误看 17860.log、17870.log、8191.log 等。安装过程中失败可以重新打开「环境安装」继续。未能识别 GPU 时先确认 NVIDIA 驱动及 nvidia-smi，端口冲突时请检查已有服务。

## 生成环境

推荐把各个已配置的项目放在同一个父目录下。使用以下目录名以便启动器定位服务。

```text
workspace/
  TelaCanvas/
  Tela/            # 含 studio/、outputs/ 和已配置的模型
  MieTela/         # 可选，含 app/server.py 与 ComfyUI 或外部启动脚本
  SeedVR2/         # 可选，含 Start-SeedVR2.ps1、input/、output/
```

- **Tela Studio** 使用 17860 端口。启动器会尝试调用相邻的 `Tela/studio/.venv/Scripts/python.exe`。如使用独立启动器，请先打开 Studio。外部素材使用 FFprobe 检查，请将 FFmpeg 和 FFprobe 加入 PATH。建议使用纯英文的工作目录。内置安装器使用 Studio 0.4.15。
- **Mie 两阶段** 依赖兼容的 MieTela 工作台（17870）和专用 ComfyUI（8191），需要支持会话、预览、高清重建与节点图查询 API。已有旧版 `MieTela` 如需在画布查看节点图，请同步本仓库新版 `mie-template/app/server.py` 并重启 Mie 服务。仅安装 ComfyUI 节点不会提供工作台 API。可用环境变量 `MIE_PYTHON` 指定工作台 Python。
- **SeedVR2** 使用 8192 端口。节点、模型名称和分块参数见 `seed.json`。请先配置模型和原生节点。独立版需单独配置。节点显示按输入宽高比与长边限制换算的预计尺寸，未接素材时显示 16:9 示例。
- **硬件读数** 需要 NVIDIA 驱动提供的 nvidia-smi。CPU 温度脚本只适用于支持 Lenovo GameZone WMI 的机型，需单独授权。图表仅用于观察，不会自动停机。
- **提示词** 可使用本地六段模板。AI 扩写需在 Studio 配置可用模型。云端扩写会把草稿及选中的参考图发给所选服务商。

## 画布操作

左键双击或右键单击空白处添加节点，拖动空白处平移，滚轮缩放。拖出节点端口可以选择上游或下游。所有节点右下角可调整宽高，双击手柄重置。单张参考图可以点缩略图定位原素材，多张参考图可在缩略图下重新排序。新式下拉菜单依赖浏览器的可自定义 select 支持，旧浏览器使用系统菜单。

默认工具栏浮在画布底部，可用最右侧的「换边」按钮换边。小窗口打开侧栏时，如果空间不足，纵向工具栏会临时横放。点右下角的缩放百分比回到 100%。

桌面上点「添加节点」，菜单就在工具栏旁边。方向键选类型，回车添加，Esc 收起。先选提示词再添加视频节点会自动连线。添加时保留当前缩放，想看整个项目可以点右下角的「适应画布」。

素材库入口在顶栏左侧。打开后可直接输入关键词，按 Esc 先清空关键词，再按一次关闭。工具栏的「生成结果」和顶栏的「历史」打开同一批记录，关闭时焦点回到原入口。

桌面上已有结果的图片、视频节点会在预览下显示参数摘要。将鼠标移到摘要上、选中节点或用 Tab 进入就能原地修改。视频节点底部的「超分」可接入 SeedVR2，外链图标用于查看结果。

点生成节点上的「细节」打开右侧属性栏。选择另一个生成节点，面板会随之切换。多选、选中文本节点或单击空白处会收起面板。拖空白处平移时保留面板。点「全部参数」可展开查看各组设置。搜索框支持中英文，按 Esc 清掉搜索词，再按 Esc 关闭面板。

有多次生成结果时，可用侧栏缩略图切换当前版本，点「比较版本」后可选「仅看差异」或复用参数。复用参数不会启动生成。切换版本支持撤销，剪辑台中没指定版本的片段会跟随切换。任务运行中不能切换版本或复用参数。

画布工作副本保存在当前浏览器，清理网站数据会清除工作副本。目录树中移动文件会改变磁盘上的真实位置，请留意外部项目的路径引用。运行时仅接入可信素材目录，不要将本地服务端口 17888 或 17891 暴露到公网。关闭浏览器不会结束后台推理。

### 保存、备份与任务恢复

- 画布上按 Ctrl+Z 撤销，Ctrl+Y 或 Ctrl+Shift+Z 重做。每张画布独立保留最近 40 步，刷新页面后清空。编辑文本时使用输入框自己的撤销。任务执行期间暂停画布撤销，以免恢复旧的任务状态。

- 同一浏览器打开多个标签页时，只有最先打开的页面能保存和管理生成任务。看到「本页未保存」时可继续临时编辑。先导出本页，再关闭原页面并重新载入，避免丢失改动。
- 点画布名打开「本机备份与恢复」。每天首次保存后约 2 秒写入一份自动备份，也能点「立即备份」。同一安装目录共用每日备份。备份保存在画布目录的 `.canvas-backups/`，按日期追加，不自动清理。迁移或卸载前请复制该目录，并另存媒体文件。备份包含脚本、提示词、素材路径和任务标记，分享前请核对内容。
- 选择「恢复副本」或导入画布 JSON 会追加画布，保留现有画布。旧任务可继续查询，恢复时不会自动启动下游。损坏存档的保护模式下只能在本页打开副本，请先导出原始数据，在新浏览器配置中恢复。
- 生成前先保存提交编号，宿主将编号和任务回执保存在画布目录的 `.job-receipts.sqlite3`。刷新或响应丢失后自动查询。看到「提交结果待确认」时，请核对后端队列和历史。停止追踪不会取消后端任务，重新生成可能重复计算。

### 存档读取异常时的恢复

如果本地画布数据损坏、无法解析、内容为空画布列表，或浏览器拒绝访问本地存储，画布会进入保护模式：顶栏显示「保护模式 · 未写入」，自动保存全部暂停，**原始存档一个字节都不会被覆盖**。恢复面板提供三个入口：

- **导出原始数据**：把存档原始字符串按原样下载为 JSON，便于自行排查或留存。
- **打开临时画布**：在独立的新画布上继续工作；临时画布不会写入原存档，刷新后消失。
- **重新读取**：清理浏览器站点数据或换一个浏览器后重试读取；读到可用存档或空存档才解除保护，有未写入改动时会先二次确认。

正常保存失败（例如存储配额已满）时顶栏显示「未保存 · 重试」，点击即可重试写入；成功后在顶栏显示最近保存时间。

## 开发

画布节点、连线和平移缩放由原生 ES 模块（`js/*.js`）处理。浮动工具和弹窗控件使用 React 19 与 [Liquid Glass](https://liquidglass.onemorethink.dev/)。画布服务由单一 Python 宿主进程（`server.py`）同进程承载主接口（17888）与 Studio 原生设置 iframe 代理（17891）。已包含 Lucide 图标及其授权声明，见 [LUCIDE-LICENSE.txt](LUCIDE-LICENSE.txt)。

本地可离线运行 Python 与 Node.js 自动化测试套件：

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests/py -v
node --test tests/js/*.test.mjs
```

### 修改 Liquid Glass 界面

直接启动画布或使用便携包无需 Node.js。开发时运行 `npm ci`，修改 `ui/main.tsx` 或 `ui/glass.css` 后执行 `npm run build`，刷新画布即可查看。构建使用 Vite 和 Tailwind CSS v4。分发时随源码保留生成的 `liquid.js`、`liquid.css`、`UI-LICENSES.txt` 及上游授权 `LIQUID-GLASS-LICENSE.txt`。打包脚本读取指定 Git 版本里的文件。

`ui/components/liquid-glass/` 原样来自 [上游 ce60ac1](https://github.com/bilalgursen/liquid-glass/tree/ce60ac1563d41a28db965233eeb793e6608b7774/src/components/liquid-glass)。集成逻辑放在目录外，两个 `@ui-sdk` 包均锁定 `0.1.0-beta.13`。设置页保留原生下拉框与键盘操作，选中页签使用 GlassLayer 绘制。浏览器缺少 WebGL2 时保留 CSS 外观。

完整门禁使用 Node.js 22.14 及以上版本、Chrome 和已安装 requirements.txt 的 Python 环境。在仓库根目录执行 `npm ci` 和 `npm run check`。默认使用本地 .venv，也可用 TELA_PYTHON 指定解释器。门禁检查前端构建、lint、React 类型、JS 存量类型问题、玻璃绘制与无 WebGL 回退、单测与覆盖率、Python 编译、真实宿主隔离恢复、模拟生成和节点缩放。浏览器记录按次保存在 tests/e2e/artifacts/。历史对照需要 Git 对象 5d43e7f，浅克隆可以设置 TELA_E2E_BASELINE_ROOT 指向该版本。

性能和媒体专项在独立浏览器或临时目录执行。可用 `node tests/e2e/creation-chain.mjs` 检查从 Mie 预览到高清重建、SeedVR2、刷新、剪辑与导出。该检查使用模拟服务和 FFmpeg 测试视频，不调用模型。测量画布性能时先将 M1 版本检出到独立目录，以下用 `$base` 表示该目录。画布测量分开串行运行，保留两份原始数据。媒体专项需要本机 FFmpeg 和 FFprobe。

```powershell
node scripts/bench-canvas.mjs $base
node scripts/bench-canvas.mjs
node scripts/bench-navigation.mjs $base
node scripts/bench-memory.mjs
node scripts/bench-jobs.mjs 1b4aa67
.\.venv\Scripts\python.exe -X utf8 tests/perf/media_cache.py
.\.venv\Scripts\python.exe -X utf8 tests/e2e/media_smoke.py
```

运行画布后，也可使用 Node.js 和已安装的 Chrome 做交互测试：

```powershell
npm ci
node controls-test.cjs
```

测试使用独立的浏览器上下文，不提交渲染任务。

### 组装和验证开发包

Windows 首装使用 `requirements-win.lock`，生成命令在锁文件开头。开发包从 Git 提交读取运行文件，未提交的文件、环境、模型、密钥、日志与本地作品均不随包复制。先用 [发布前检查](docs/RELEASE_CHECKLIST.md) 验证完整链路。单独检查包时可在仓库根目录执行以下命令，`$zip` 为本地开发包完整路径，`$newFolder` 为尚不存在的安装目录。

```powershell
.\.venv\Scripts\python.exe scripts/portable.py verify $zip
.\.venv\Scripts\python.exe scripts/portable.py unpack $zip $newFolder
```

只接受本地 Git 历史可核实的开发包。版本不一致时保留原目录和原包，重新核对文件来源。

## 创作与画布

- Ctrl 加左键拖框多选，拖动节点顶部可整组移动。外观设置提供蓝图 21、活版手记和录音棚三套皮肤、四套经典配色、单项调色和动效设置。
- 导演台支持图片、视频抽帧和文本参考，音频只读取备注。需要支持视觉的模型。云端调用会先确认。托管时请保持页面打开，参阅[托管手册](托管工作手册.md)。
- 导演、素材库与剪辑接口均托管在画布主服务（17888）同源路径下。视频处理需要 PATH 中的 FFmpeg 和 FFprobe，导出场景需要 Blender。历史删除会移动真实文件到项目回收区。
- 原生放大预设依赖兼容的 Tela Studio、引擎和模型。部分 Studio 版本会拒绝 Turbo 3+1 的步数配置。本仓库不包含外部后端补丁。

## 主题配色协作

打开「全局设置 → 外观」，先选主题和明暗模式。展开「自定义配色与动效」即可实时预览和导出 JSON。明暗模式分别保存，分享时请各导出一份。要更改所有人首次使用的默认颜色，请直接改 CSS。

| 位置 | 修改内容 |
| --- | --- |
| [skins.css](skins.css) | 在 `:root[data-palette="frontier"]`、`press`、`studio` 中分别调整蓝图 21、活版手记、录音棚。文件开头的 `data-swatch` 控制设置里的缩略图 |
| [style.css](style.css) | 搜索 `Shared canvas surfaces` 查看经典配色和继承关系 |
| [js/board-graph.js](js/board-graph.js) | `PALETTES` 控制主题名和顺序。前四项是经典色，新皮肤加到末尾。保留旧 ID，避免用户自定义颜色失效 |
| [shell-ui.css](shell-ui.css) 与 [inspector.css](inspector.css) | 顶栏、浮动工具、缩放条、参数面板与版本缩略图 |
| [nodes.css](nodes.css) 与 [setup-ui.css](setup-ui.css) | 节点尺寸、按钮换行、模型与安装面板。优先复用主题变量 |

`light-dark(浅色值, 深色值)` 的第一项用于白天。先调 `--canvas`、`--sheet`、`--input` 与 `--ink`，再配对检查 `--action` 和 `--actionText`。强调色用 `--key`，连线和端口用 `--wire`、`--port`。完整变量名见 `PAINT_GROUPS`。

本机自定义色会覆盖 CSS 默认值。验收时用新浏览器配置或恢复当前主题默认色，检查明暗两版、选中节点、连线、下载按钮和风险提示。安装 playwright-core 后运行 `node appearance-test.cjs` 检查主题切换。
