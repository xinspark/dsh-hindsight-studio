# 故障排查

按「症状 → 原因 → 处理」记录**已经发生过**的问题。

## 插件列表里没有条目

| 可能原因 | 怎么确认 | 处理 |
| --- | --- | --- |
| 包没装进 profile | `<profile>/node_modules/dsh-hindsight-studio` 不存在 | 用插件管理器的安装通道装本地目录 |
| 装了但没挂载 | `<profile>/package.json` 的 `dsh.profile.bundles` 不含 `dsh-hindsight-studio` | 让插件管理器挂载；**不要**手写这个数组 |
| `engines.dsh` 不满足 | 内核版本低于 `0.2.2-rc.1` 或达到 `0.3.0-0` | 升级内核或放宽 `engines` 后再验 |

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

## 点「在侧边打开」没反应，或页面报错

`ctx.sidebarRight` 的命令在**没有会话占用主栏**时会抛错（插件详情页就是这种状态）。
本插件的处理是 `try/catch` 后 `window.open(url, '_blank', 'noopener')`，并在卡片里说明已改用外部窗口。
如果你看到的是页面异常而不是外部窗口，说明当前版本没有走到兜底分支。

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
