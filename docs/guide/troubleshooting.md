# 故障排查

按「症状 → 原因 → 处理」记录**已经发生过**的问题。

## 插件列表里没有条目

| 可能原因 | 怎么确认 | 处理 |
| --- | --- | --- |
| 包没装进 profile | `<profile>/node_modules/dsh-hindsight-studio` 不存在 | 用插件管理器的安装通道装本地目录 |
| 装了但没挂载 | `<profile>/package.json` 的 `dsh.profile.bundles` 不含 `dsh-hindsight-studio` | 让插件管理器挂载；**不要**手写这个数组 |
| `engines.dsh` 不满足 | 启动日志里出现 `bundle.skipped` + `incompatible-version`，并写明内核版本与声明的范围；内核低于 `0.2.3-alpha.1` 或达到 `0.4.0-0` | 升级内核，或放宽 `engines.dsh` 上界并在 [版本兼容](../reference/compatibility.md) 记一笔；改完先跑 `npm run check`（`check-manifest` 第 7 项会用本机内核核对这条声明） |

## 行标题点不开、没有配置页

`plugins.row.config` 的 key 必须逐字是 `<包名>#<行 id>`。本插件是
`dsh-hindsight-studio#hindsight-studio`。key 写错时不会报错，只是行标题不可点。

## 卡片出现在别人的插件详情页

`plugins.detail.section` 对**每一个**详情页挂载。只按 `subject.kind` 判断就会画到别人页上；
必须先排除 `kind === 'item'`（该形态没有 `pkg`），再比对 `subject.pkg.name`。

## 控制台出现 `slot entry crashed in '…'`

客户端组件渲染抛错会让整个槽位条目消失。两个已知来源：

1. 渲染回调里懒读 `ctx.remote.<ns>`（traced 属性，只能在拥有该服务的上下文里读）；
2. 用到的服务没写进模块的 `inject`（cordis 抛 `cannot get property X without inject`）。

## 点「外部浏览器」没反应

那个按钮走 Host 的 `POST /hindsight/open?id=console&launch=1`，由 Host 拉起系统浏览器。
没反应就按顺序看：Host 是否回了 `ok`、控制台端口是否在听（状态卡的 `console` 行）、
以及系统默认浏览器是否被策略拦住。面板本身不直接 `window.open`，所以浏览器弹窗拦截不背这个锅。

## 记忆控制台面板里是一片空白，或者点过「刷新」之后变成空白

桌面壳里的控制台是一个**租借来的 guest**，而租约是一次性的：外壳批准第一次挂载时就打上
`lease.attached`，之后同一个租约再挂一律 `preventDefault()`（`app.asar/lib/browser-guests-*.js:114,118`）。
所以面板只能**隐藏**那个 `<webview>`，不能「卸载再挂」。0.8.98 及更早的版本把租约绑在「可见」
这个分支上，任何一次状态翻转（刷新、一次失败的复读、控制台短暂 down）都会让面板永久空白。
0.8.99 起租约随面板生命周期持有，状态只控制显示与隐藏；点「刷新」只是重新读取地址并
`reload()` 同一页。若仍空白，看页头那一行状态：`读不到地址` 是 Host 没答，`引擎还没安装` /
`控制台没在运行` 是服务侧的事，与内嵌无关。

## 同源探活失败

`/hindsight/health` 由 Host 半边注册，只在 `webServer` 服务存在时挂载。若状态卡显示
「Host 半边不可达」，先确认 profile 里 Web 载体在运行，再看 `/hindsight/health` 是否被
更早注册的同前缀路由占用（重复 `(kind, path)` 会被宿主拒绝）。

## 配置改了没生效

| 改的是 | 生效条件 |
| --- | --- |
| `locale/*.json` | 重启 DSH（宿主导入条目时才读） |
| 行配置 | 行重启（保存表单即触发） |
| 派生 env（M2 起） | 重启本插件拉起的子进程 |

`HINDSIGHT_API_*` 这类环境变量若由用户自己在系统里设置，则只影响**之后新启动**的进程；
本插件的设计目标就是不再依赖这条路径。
