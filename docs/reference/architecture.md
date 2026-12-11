# 装配契约

## 两半结构

```
浏览器
  client.js        纯 JS，无构建：window.__ModuleLoader__.load({ id: 包名, factory })
   ├─ plugins.row.config        → 行配置页（summary / page 两种视图）
   ├─ plugins.detail.section    → 四层状态卡（50）
   ├─ plugins.detail.section    → 求星行（80，独立 section，不混进状态卡）
   ├─ sidebar.panellist + main  → 侧边栏导航位入口 + 记忆控制台面板（两半同一个 id）
   └─ 面板内：右侧原生浏览器 tab → 兜底 Host 拉起系统浏览器

DSH Host
  index.js         零包 import，一切从 ctx 取
   ├─ webServer.register({ kind:'prefix', path:'/hindsight', handler(req,res) })
   ├─ 进程编排（start / stop / install，长任务 job 化）
   ├─ 写回：daemon 的 `.env` 与本行在 profile patch 里的四个标量
   ├─ 常驻 rerank 适配层（vendor ↔ native 翻译）+ daemon 反代
   └─ 同源栅栏：`Host` / `Origin` / `Sec-Fetch-Site` 三判，绑通配地址时整体放行
```

## 行与槽位

| 项 | 值 | 约束 |
| --- | --- | --- |
| 行 `id` | `hindsight-studio` | 可自定义 |
| 行 `name` | `dsh-hindsight-studio` | **必须等于包名**：客户端模块按「specifier == 包名」的那一行挂载 |
| `plugins.row.config` key | `dsh-hindsight-studio#hindsight-studio` | `<包名>#<行 id>`；key 缺失则行标题不可点开 |
| `plugins.detail.section` id | `hindsight-studio.status` | list 型，`order: 50`，与包名解耦 |
| 求星行 section id | `hindsight-studio.star` | 同槽第二位，`order: 80`（状态卡之下、市场来源行 90 之上）；`null` 过滤同状态卡 |
| `sidebar.panellist` id | `hindsight-console` | root list 导航位，`order: 25`，`label` 用 thunk；**必须**有同键 `main` 面板，否则点击抛错 |
| locale 命名空间 | `hindsightStudio` | 客户端 UI 字典用；`locale/*.json` 只供宿主读 `meta.*` |
| 模块 id | `dsh-hindsight-studio` | 填行 id 会静默失效 |

状态卡必须先过滤 subject：

```js
if (!subject || subject.kind === 'item') return null   // item 形态没有 pkg
if (!subject.pkg || subject.pkg.name !== PKG) return null
```

这两个槽位对**每一个**插件详情页挂载；只按 kind 判断会把卡片画到别人的插件页上。

> 行配置页上也有一份 `plugins.detail.section` 的渲染（定义是「配置之后」），所以状态区不需要再写进
> `plugins.row.config` 的页面里——重复写会得到两份卡片。

## 同源路由

`/hindsight` 前缀路由由 Host 半边注册，只在 `webServer` 服务存在时挂载（`ctx.inject(['webServer'], …)`）：

所有端点都先过同源栅栏：`Host` 不是本站、`Sec-Fetch-Site: cross-site`、或 `Origin` 指向别处，一律 403
`untrusted-request`。这是请求栅栏而不是会话鉴权 —— 记忆控制台可能在没有 Session 的面板里打开。

| 路径 | 回答 |
| --- | --- |
| `/hindsight`、`/hindsight/health` | 存活探针，`{plugin, ok, route, at}` |
| `/hindsight/status` | 四层快照（插件 / 契约 / 服务 / 数据 / 意图 / 生效 / 漂移），状态卡的数据面 |
| `/hindsight/prereqs` | 七行前置（uvx / PostgreSQL / 密钥 / 端口 / 缓存 / 引擎 / 磁盘） |
| `/hindsight/components` | 三个组件（插件 / 引擎 / PostgreSQL）的安装与版本；`POST` 执行动作 |
| `/hindsight/service` | 五个服务行的启停；`POST { id, action, job }` |
| `/hindsight/credentials` | 密钥是否已配置（只回 `configured` 与长度）；`POST` 保存 |
| `/hindsight/effective` | daemon 的 `.env` 实际值（生效侧） |
| `/hindsight/row-config` | `POST` 写回本行在 profile patch 里的四个标量 |
| `/hindsight/apply` | 把页面配置写进 `.env` 并重启 daemon；`POST { restart:false }` 只写 |
| `/hindsight/test` | 四步连通性测试；`POST` 用页面草稿试 |
| `/hindsight/operations` | `POST` 重新排队失败的 retain |
| `/hindsight/job?id=` | 长任务进度（`output` 尾部、`state`、`ok`、`code`） |
| `/hindsight/open?id=` | `console` / `control` 的地址；`json=1` 才会把地址交给页面（控制中心的 token 不外流），`launch=1` 由 Host 拉起系统浏览器 |
| `/hindsight/daemon/<path>` | 到 `http://127.0.0.1:<apiPort>/<path>` 的透传（任何方法，只转发 `authorization` / `content-type` / `accept`） |

- 重复的 `(kind, path)` 会被宿主拒绝，因此前缀必须唯一；
- handler 是 Node 形态 `(IncomingMessage, ServerResponse)`，不是 `fetch`；
  要 `Request → Response` 语义时改用 `WebResourceRoute`（`{ kind, path, resource }`）。

### 快照的取数来源

| 层 | 来源 | 判据 |
| --- | --- | --- |
| 插件层 | `<profile>/package.json`、`<profile>/node_modules/@vectorize-io/hindsight-coding-agents/package.json` | 声明 + 安装 + `dsh.profile.bundles` 含包名 = ok |
| 契约层 | `~/.hindsight/coding-agent.json`、`~/.hindsight/profiles/<profile>.env` | `apiPort` 与 `HINDSIGHT_API_PORT` 不一致 = 降级 |
| 服务层 | 五个端口的 `/health`、`/`、`/api/health` | 任一不通 = 故障 |
| 数据层 | `:apiPort/v1/default/banks` | 读不到 = 故障；读得到给 bank 数与事实数 |

profile 目录来自 **Host 进程的 argv**，不是 `DSH_PROFILE_DIR`（后者可能属于调用方的 profile）。


## 客户端模块形态

- 手写纯 JS，不需要构建：`factory(require)` 里 `const React = require('react')`；
- `dsh.client.inject` 只用于**排序**，不得 import 这些包；
- 样式随 `ctx.effect` 注入、随卸载摘除（`<style data-hindsight-studio>`），只用 `--dsw-alias-*` 主题变量；
- `ctx.remote.<ns>` 是 traced 属性：必须在 `apply` 里解析一次再闭包传下去，渲染回调里懒读会抛；
- 用到的服务必须写进模块的 `inject`（缺了 cordis 直接抛 `cannot get property X without inject`）；
  `pluginNavigation` / `layout` 故意软读（`ctx.get`）：没有插件管理器时页面仍要能开，只是少一个
  跳转按钮。`inject` 里写它们会让整个客户端半边等它们。

## 生命周期

| 资源 | 归属 | 回收 |
| --- | --- | --- |
| locale 字典 | `ctx.effect` | 卸载即注销 |
| `<style>` 标签 | `ctx.effect` | 返回 `style.remove()` |
| 槽位注册 | `ctx.slots.inject(...)` 的回调 | 宿主声明塌缩时自动撤销 |
| 同源路由 | `ctx.inject(['webServer'])` + `ctx.effect` | 返回 `webServer.register` 的 disposer |
