# 原生契约（依赖的上游符号与证据）

验证基线：桌面壳 `dsh-desktop-next 2.0.32-next`，Harness 内核 `@deepseek-ai/dsh 0.4.0-rc.2`（Windows x64）。
0.9.2 复验了这张表里的每一项在 0.4.0-rc.2 上仍然成立（槽位声明与 `plugins.row.config` 的 `view` / `form`、
`WebRoute.auth` 默认 `required`（HTTP `:495`、upgrade `:579-586`）、`pluginManager` 服务名、
`dsh.bundle.patch`、`dsh.client` 三字段校验、`__ModuleLoader__` 模块表、
`window.dshDesktop.browser` 的 `acquire(workspace)` / `release(lease)` 与一次性租约
（`lib/browser-guests-BUlJOJTr.js:69`））。
下表每一项都是在本机读过实现或经 `cordis_inspect_query` 取到的，不是推测。

## 1. 插件页三槽位

| 槽位 | 形态 | owner props | 证据 |
| --- | --- | --- | --- |
| `plugins.row.config` | keyed，key=`<包名>#<行 id>` | `{ view: 'summary' \| 'page', form?: ConfigPageForm }` | `@deepseek-ai/dsh-client-ui-plugin-manager/src/client/slot-contract.ts:26-31,160-167` |
| `plugins.detail.section` | list，`id` + `order` | `{ subject: PluginsSubject }` | 同文件 `:67-71,179-185` |
| `plugins.detail.actions` / `.badge` | list | 同上（只有 `subject`） | 同文件 `:168-178` |

`PluginsSubject` 三形态（同文件 `:33-65`）：`{kind:'bundle', pkg}` / `{kind:'row', pkg, row}` / `{kind:'item', id}`。
`item` 没有 `pkg`，读 `subject.pkg.name` 前必须先排除。

**`plugins.detail.section` 也渲染在行配置页上**：它的定义是「详情页自身内容之后的分区 —— bundle 页在源码之后，
**行页在配置之后**」。所以行配置页天然带状态卡，插件不要再把同一张卡塞进 `plugins.row.config` 的页面里，
否则会出现两份（本机踩过）。

## 2. 配置表单

```ts
interface ConfigPageForm {
  readonly state: ConfigFormSnapshot<Record<string, unknown>>
  readonly mutate: ConfigForm<Record<string, unknown>>['mutate']
}
```

`ConfigFormSnapshot`（`dsh-client-ui-settings/src/client/config-form-types.ts:8-31`）：`status: 'loading'|'ready'|'unavailable'`、
`value`、`base`、`user`、`revision`、`writable`。
`mutate(ops, expectedRevision?) → Promise<boolean>`（同文件 `:55`），ops 形如 `{ op:'set', path:[...], value }` / `{ op:'unset', path:[...] }`。

可编辑闸门只有一条：`state.status === 'ready' && state.writable !== false`（宿主的 `mode` 字段已删除）。

### 行入口与 `form` 的出现条件（实测）

- 行**没有**声明 `Config` 时，插件页「包含的组件」里的行标题是纯文本，不是控件：配置页无从进入。
- 行声明 `Config`（本次用一个 `properties: {}` 的 `~standard` 自建 schema）后，行标题变成
  `button.vf6RVq_rowOpen`（`aria-label="配置 <显示名>"`），可点开配置页。
- 但这份 schema 没有被投影成可编辑表单：页面收到的 `props.form` 仍为 `undefined`。

`form` 要出现必须同时过**三道闸**（`dsh-settings/src/index.ts:306-333`）：

```ts
const schema = this.schema(entry)      // 闸 1：'toJSON' in Config —— 只认 schemastery 形状
const form = volatileForm(schema)      // 闸 2：需要 meta.volatile（顶层或字段）—— 否则 return []
if (form === undefined) return []      //        → 不生成 namespace → props.form === undefined
ns: entry.options.id                   // 闸 3：namespace 用 patch 行的 id，行页按 rowId 查
```

配套事实：

- `schema.toJSON()` 会被调用（`index.ts:311`），**子节点也要有 `toJSON`**——
  只给顶层加会让宿主抛 `TypeError: schema.toJSON is not a function`（实测三次，日志无堆栈）；
- `ns` 取 patch 行的 `id`，行页 `formFor(openRow.rowId)` 按行的 rowId 查，两者必须相等；
- `describe()` 的 revision 由 `[fiber.uid, schema.toJSON(), options.config ?? {}]` 的序列化结果决定，
  改 schema 或改 config 都会抬 revision。


## 3. Web 载体

`webServer`（Host Service，`cordis_inspect_query` 实测）：

```ts
register(route: WebRoute | WebResourceRoute): () => void
interface WebRoute { kind: 'exact'|'prefix'; path: string; handler(req: IncomingMessage, res: ServerResponse): void | Promise<void>; auth?: WebAuthenticationRule }
type WebAuthenticationRule = 'anonymous' | 'required' | 'deny' | ((request: WebAuthRequest) => WebAuthPolicy)
interface WebResourceRoute { kind: 'exact'|'prefix'; path: string; resource(request: Request, peer?: PeerScope): Promise<Response> }
```

重复 `(kind, path)` 抛错；未匹配的请求走 fallback（SPA dist）。`getOrigin()` 给出本机客户端可达的根 URL。

**`auth` 从 0.2.3-alpha.1 起才有，且默认 `required`**（2026-12-13 取证）：

- 源码：`WebRoute.auth` 注释「Defaults to required」，`authPolicy` 里 `auth ?? 'required'`，
  `authorize()` 先过 `webserver/authorize`（Connection 回答，内部即 `connection.admit`），
  拒绝时回 **401 `unauthorized`** / **403 `forbidden`** / 503 `authentication unavailable`
  （`@deepseek-ai/dsh-host-webserver/src/index.ts:123,780-793,635-639`）；
- 实测（内核 0.2.3-alpha.4，本插件路由）：无头 `curl` → 401；带 `Origin: http://evil.example`
  与 `Sec-Fetch-Site: cross-site` → 403。两者都是承载层的纯文本，处理函数未被执行；
- 版本边界（拉 npm 上各版 tarball 逐个看）：`dsh-host-webserver` 0.2.3-alpha.1 / -2 / -3 / -4
  都有 `WebAuthPolicy`，**0.2.2-rc.3 完全没有这个字段**。所以「路由由宿主把关」这句话只在
  0.2.3+ 成立，`engines.dsh` 的下界必须≥0.2.3（`check-manifest` 已把这条写成门）。

插件自己再声明一次 `auth: 'required'` 仍然值得：默认值是上游的，改动默认值不该等于把别人
开着的门打开。

## 4. 子进程

`subprocess.spawn(spec)` **同步返回 handle**（`cordis_inspect_query` 实测）：

```ts
interface SubprocessSpawnSpec {
  argv: readonly string[]; cwd: string
  stdio: { stdin: 'ignore'|'pipe'|{data:string}; stdout: OutputMode; stderr: OutputMode; control?: 'pipe' }
  graceMs: number; env?: NodeJS.ProcessEnv; signal?: AbortSignal
}
```

- 无 `command` / `args` 字段；argv 第一项是可执行文件；
- 输出是 offset 式只读视图：`collected.stdout.readFrom(bytes) → { text, nextOffset, lossy, spillPath? }`；
- `done` / `waitForExit()` 观察退出，`terminate()` 启动终止阶梯；
- `resolveExecutable(command, env?, signal?)` 解析路径，相对路径带分隔符会被拒。

## 5. 持久状态

`storageDomain.open(spec)`（zod schema 描述表结构，`global` 存单值、`tables` 存记录），
调用方自己 `close()`。仅需「上次启动结果」这类单值时可只开一个 domain 的 `global`。

## 6. 侧边浏览器（0.8.99 起本插件不再使用，保留作对照）

`ctx.sidebarRight`（`@deepseek-ai/dsh-client-ui-sidebar-right/README.md`）：

- `openResource(address, options?)` / `openTab(kind, options?)` 是唯一入口；`browser` kind 由
  `@deepseek-ai/dsh-client-ui-sidebar-browser` 提供，`openTab('browser', { params: { url } })`；
- `mounted` 是「屏幕上的会话」的可观察量；无会话（全局面板、插件详情页）时为 `undefined`；
- **无会话时命令抛错**，不是静默落空 → 调用方必须 try/catch 并给外部窗口兜底。

## 7. 客户端模块

- `window.__ModuleLoader__.load({ id, factory })`，`id` **必须等于包名**；
- `factory(require)`：`require('react')` 可用，其余请求按 `dsh.client.external` 声明解析；
- 手写纯 JS 无需构建（本机两份插件 0.2.x 均如此）；`dsh.client.inject` 仅用于排序；
- Client 半里 `ctx.get('remote.<ns>')` 可用，但 `ctx.remote.<ns>` 的点号属性是 traced，只能在拥有该服务的上下文里读。

### 装载与取回（实测）

- 装进 profile 的 `bundles` 后**必须重启实例**：模块图在条目启动时重建；
- 首页 HTML 的 boot graph 会为每个已装载的客户端包写一行：
  `{"id":"<包名>","url":"plugins/??<包名>/client.js&rev=<rev>","rev":"<rev>","inject":[…]}`；
- 取回 bundle 走**组合 URL**：`/plugins/??<包名>/client.js&rev=<rev>`（200）。
  单文件形状 `/plugins/<包名>/client.js`（无 rev）在本机返回 404，不要用它验证装载；
- Desktop 的 Web 载体默认对浏览器关闭（403 `Browser access is disabled`），因此**跨进程用 HTTP
  探测插件是否加载会得到 403 而不是 404**，不能据此判断装载与否；判断装载要看 boot graph 或插件日志。


## 8. 宿主读包元数据

`locale/*.json` 的 `meta.title` / `meta.description` / `meta.detail` 与 `icon` 在**不激活插件**时被读取；
`package.json` 的 `dsh.bundle.patch` 决定装载哪份 patch。二者都只在条目启动（或宿主重启）时重读——
所以改 `icon.svg` 也要重启实例，改 `client.js` 只需刷新页面。

## 9. 运行位置事实（实测）

- Host 进程命令行形如
  `<exe> --expose-internals --max-http-header-size=65536 <asar>/lib/host.js <asar> <profileDir> <runtime>`：
  **当前 profile 的目录就在 `process.argv` 里**；
- `DSH_PROFILE_DIR` 是给该实例 shell 用的，可能属于启动 Host 的那个 shell 所在的实例
  （本机实测：从另一个实例的终端启动 Host，它指向调用方的 profile，于是官方插件被读成「未安装」）。
  需要当前实例的 profile 时先取 argv，再退回该变量；
- Web 端口与 token **每次启动都变**；`?token=` 是准入凭证，缺了得到 401；桌面端 Web 是否对浏览器开放
  取决于 profile 设置，关闭时未鉴权请求得到 403 `Browser access is disabled`；
- 强制结束实例会连带杀掉它名下 shell 起的子进程（本机：dsh-ops 的 `niu.exe` 及其 daemon / LLM 代理 /
  控制中心 / 控制面），独立启动的进程与 PostgreSQL 存活。

## 10. 密钥与配置层的可达性（实测）


- DSH 启动 Host 时**会把敏感环境变量从它的环境里剥掉**（`SENSITIVE_ENV_PATTERN` / `scrubbedParentEnv`）：
  本机 Host 的 `process.env` 里能看到 `HINDSIGHT_API_LLM_BASE_URL` 等地址项，但
  `HINDSIGHT_API_LLM_API_KEY`、`HINDSIGHT_API_EMBEDDINGS_OPENAI_API_KEY` 根本不存在；
- 因此 Host 侧要打真实模型接口时，密钥只能来自别处：daemon 自己的
  `~/.hindsight/profiles/<profile>.env`（它实际用的那份），或宿主的凭据服务；
- **地址与密钥必须整组同源**：把 `process.env` 里的地址与 `.env` 里的密钥拼在一起会得到真实的
  401（本机实测：代理地址 `:9020` + 百炼 key → `Invalid 'Authorization' header or token`）；
- 同一份配置里 `reasoning_effort` 的取值因上游而异（本机：`.env` 写 `none`、用户环境写 `off`），
  探测时要真的发一次带 `off` / `none` 的请求，而不是假设。
- **Host 与 daemon 同机同用户**，所以 `.env` 可读可写，这也是插件唯一能「存下来又真生效」的写入点；
  该文件里有明文密钥，因此读到的内容只允许回传「键名 + 长度」，绝不回传值。
- **继承的环境变量优先于 `.env`**（实测 2026-11-16）：Host 环境里有 `HINDSIGHT_API_LLM_BASE_URL=http://127.0.0.1:9020/v1`、
  `…_MODEL=deepseek/deepseek-v4.1-flash`、`…_REASONING_EFFORT=off`，而 `coding-agent.env` 写的是百炼直连 + `none`；
  daemon 启动日志显示它用的是**环境**那一套。所以由本插件 spawn daemon 时必须先删掉所有 `HINDSIGHT_API_*`
  再用 `.env` 重建，否则「写 `.env` 再重启」这一步是空转。
- `.env` 是**下次启动读到的值**，不是当前进程在跑的值：进程环境是启动快照。所以「已生效」的判定
  只能来自重启之后的探测（`/hindsight/status` + 四步测试），不能来自文件内容；两份值不一致时
  页面必须说出来，否则「已保存」就是一句假话。


## 11. `hindsight-embed` 的 CLI 契约（实测）

```text
uvx hindsight-embed@<version> -p <profile> <group> <verb>
groups: daemon | control | ui
verbs:  start | stop | status | logs
```

- 三个 group 都支持 `start` / `stop` / `status` / `logs`；
- CLI 自己 fork 真正的服务进程后退出，因此「启动」是一条短命命令，适合用一次 spawn 等待退出码，
  而不是由插件持有长期进程；
- `control start` 需要 `--no-open`，否则会尝试打开浏览器；
- **`control start|status` 的输出里带控制中心的访问 token**（`http://localhost:7878/?token=…`），
  任何把它回传给页面或写进日志的路径都必须先脱敏；
- `uvx` 在本机位于 `<home>\.local\bin\uvx.exe`，不在 PATH 的概率不低，先探测再回退到裸名。
- **没有 install 子命令**：`--help` 里只有 profile / daemon / ui / control 四组。PostgreSQL 与引擎由
  `daemon start` 按需拉取（PG 解包到 `~/.pg0/installation/<ver>`，本机 18.1.0 = 162 MB）。所以「部署向导」
  只能是**前置探测 + 带进度的启动**，不能自己写下载器。
- 首次 `daemon start` 的耗时是分钟级（下载 + 解包），60 秒超时必然误报；按动词分开预算（start 600s / stop 60s）。
- `daemon stop|start` 的输出里有成功框（`✓ Daemon started successfully!`）与日志/数据库路径，
  适合当「最后一行」进度播报；`control start` 的输出含 token，必须先脱敏再外传。

## 12. daemon 的运维面（实测）

状态卡的数据层不只看「有几个 bank、几条事实」，还要看队列状态。实测可用的两个端点：

```text
GET /v1/default/banks                       → {banks:[{bank_id, fact_count, last_write_at, …}]}
GET /v1/default/banks/{bank_id}/operations  → {total, limit, offset, operations:[…]}
     query: status, type, limit(默认 20), offset, exclude_parents
```

`operations[]` 的字段：`id, operation_id, operation_type, task_type, status, error_message,
retry_count, next_retry_at, progress, document_id, filename, details, created_at, updated_at`。

- `status` 实测出现 `completed` / `failed`（还有 pending / running）；
- `error_message` 是**完整 provider 堆栈**，第一行才是人能用的部分；
- 一次 batch retain 会产生 `retain` 与 `batch_retain` 两条同样错误的记录（父子），按
  `type + 错误首行` 归并才不会把同一件事报 22 遍；
- 该端点无鉴权（本地 daemon），但读取要按 bank 逐个来：多 bank 时并发查询、每个 `limit=50` 足够。
- **`exclude_parents=true` 是重试的前提**：一次 batch retain 会同时留 `retain`（子）与 `batch_retain`（父）两条
  同样的失败记录，22 条里其实是 11 件事；只重试子记录，否则同一批内容会跑两遍（实测：排除父后 10 条，
  10 次 retry 全部 200，队列 failed 归零）。
- 重试接口：`POST /v1/default/banks/{bank_id}/operations/{operation_id}/retry`，无 body，回
  `RetryOperationResponse`（实测 `{"success":true,"message":"Operation … queued for retry","operation_id":"…"}`）。
  失败的操作仍持有 payload，所以重试是真的重做，不是空壳重放。

数据层只依赖这两个端点，因此 daemon 不在时它单独变红，其余三层照常显示。

## 13. 存储位置：能搬的一半与搬不动的一半（实测）

`storage.root` 想表达「把数据放到我指定的目录」，但实测这块能力被上游切成两半：

| 半区 | 实际位置 | 能否重定向 | 证据 |
| --- | --- | --- | --- |
| PostgreSQL 数据 | `~/.pg0/instances/<profile>` | **不能（不改上游）** | `hindsight_embed` 里三处硬编码 `Path.home() / ".pg0" / "instances" / …`：`cli.py:606`、`daemon_embed_manager.py:1119`、`control_center/service.py:434`；`coding-agent.env` 模板也没有 pg0 目录键，只有 `HINDSIGHT_API_DATABASE_URL`（指向外部 PG） |
| 引擎与解释器缓存 | `UV_CACHE_DIR`（本机 `<root>\\.cache\\uv`，3.7 GB） | **能**，换 `UV_CACHE_DIR` / `UV_PYTHON_INSTALL_DIR` 即可 | 进程环境里 `UV_CACHE_DIR=<root>\.cache\uv`；未设时 uv 默认 `%LOCALAPPDATA%\uv\cache`（本机还躺着一份历史的 5.1 GB） |
| PG 二进制 | `~/.pg0/installation/<ver>`（18.1.0，162 MB） | 未验证 | 同上，由 pg0 决定 |

### pg0 的磁盘结构与停机方式（实测）

```text
~/.pg0/
  installation/18.1.0/                 PostgreSQL 二进制（162 MB）
  instances/<profile instance>/
    data/                              真正的 PGDATA（含 PG_VERSION）
    instance.json                      {pid, port, data_dir, installation_dir,
                                        username: hindsight, password: hindsight,
                                        database: hindsight, version}
```

- **`instances/<name>` 本身不是 cluster**：`pg_ctl -D instances/<name>` 会说「not a database cluster
  directory」，必须指向它下面的 `data/`。
- `daemon stop` **只停 daemon，不停 PostgreSQL**（实测：stop 后 5434 仍在监听，目录被句柄占住，
  `mv ~/.pg0` 报 `Access is denied`）。要真停库得：
  `~/.pg0/installation/<ver>/bin/pg_ctl.exe stop -D ~/.pg0/instances/<name>/data -m fast`。
- `instance.json` 里那个 `username/password/database = hindsight` 就是将来做 M4-B（自己 initdb +
  `HINDSIGHT_API_DATABASE_URL`）时该用的连接信息形状。

### 冷启动实测（2026-11-16，清空 `~/.pg0` 后）

| 观测 | 结果 |
| --- | --- |
| 前置 | `~/.pg0` 整个移到别处（PG 与数据都不在），`postgres` 变 `missing` |
| 从零到可用 | **38.1 秒**（`daemon start` 一个 job，`state=done ok=true`） |
| 期间重建 | `installation/18.1.0` 162 MB、`instances/…` 51 MB（空库） |
| 新库内容 | `banks: 0`（确实是全新的） |
| 数据恢复 | 把备份的 `instances/` 换回后启动 **18.7 秒**，`facts = 1436` 一条不少 |

两个结论：**「从零」不是几分钟，而是半分钟级**（PG 那份 162 MB 来自本地缓存/快速源，不是慢下载），
所以向导不需要为首次启动设计「断点续传」这类复杂机制；而 `daemon stop` 不停库这一条，是所有
「先停服务再动目录」的脚本都必须知道的。

结论：**`storage.root` 在 M4 之前只保存不生效**，页面必须在字段下明说，而不是让人点保存后以为搬走了。
真要让 PostgreSQL 也进自定义目录，只有换掉嵌入式：在目标目录 `initdb` 一个库，用 `HINDSIGHT_API_DATABASE_URL`
指过去（等于自己管 PG 的端口、凭据与备份）。这是另一个量级的决定，不做隐式默认。

### 组件启动链（顺带取证）

- daemon 由 `hindsight-api` 拉起：优先用与 `hindsight-embed` 一起装好的可执行，回退到 `uvx hindsight-api@<ver>`；
- `HINDSIGHT_EMBED_DAEMON_STARTUP_TIMEOUT` 默认 180 s，`HINDSIGHT_EMBED_PROFILE` 可覆盖 profile；
- 本机包位置 `<root>\\.cache\\uv\\archive-v0\\<hash>\\Lib\\site-packages\\hindsight_embed`（注意在非系统盘，因为 `UV_CACHE_DIR` 被改过）。

## 14. 为什么 Host 要去读 `cordis.patch.yml`（实测）

`plugins.detail.section` 的 props 只有 `subject`，**没有 `form`**，所以状态卡拿不到页面上的配置值。
而「保存了但没应用」正是本插件存在的理由——它必须能在**不打开配置页**的地方被发现。

因此 Host 半直接读 `<profileDir>/cordis.patch.yml`：

- `profileDir()` 从 `process.argv` 里取那个 `…/profiles/<name>` 参数（裸 node 下取不到，需要
  `DSH_PROFILE_DIR` 兜底——这一点在 probe 脚本里踩过）；
- 解析器只认**一种形状**：`- id: hindsight-studio` 起，两空格一个顶层键，四空格一个组，六空格是叶子；
- 遇到别的形状（人重新格式化了 patch）就返回 `undefined`，那一行**不显示**——宁可少一行，也不报
  一个假的「不一致」。

对照组实测（`EFFECTIVE_OF` 九项）：两侧相同 → 0 项；只改 patch 的 `reasoningEffort` → 1 项
（`model.reasoningEffort: page=low daemon=off`）；改回 → 0 项。

## 15. 桌面壳禁止一切非同源子框架导航（实测，2026-12-12）

**结论**：在桌面壳（DSH NEXT 2.0.25-next）里，`<iframe>` 指向 `http://` / `https://` 的地址**一定白屏**，
而且请求根本不会发出去。这不是页面的问题，也不是哪个版本引入的回归。

`resources/app.asar` 里主进程的原话：

```js
window.webContents.on("will-frame-navigate", (event) => {
  if (!event.isMainFrame && event.url !== "about:srcdoc" && event.url !== "about:blank"
      && !event.url.startsWith("blob:")
      && !event.url.startsWith(primary ? "dsh-app://app/" : "dsh-app://shell/index.html"))
    event.preventDefault();
});
```

白名单只有四项：`dsh-app://app/…`（或 shell 的 `dsh-app://shell/index.html`）、`about:srcdoc`、
`about:blank`、`blob:`。

### 取证方法（可复跑）

在两个端口各起一个会记请求的 HTTP 服务（19077 与 19333），把面板的 iframe 分别指向它们，看服务端日志：

- 面板每 8 秒仍在向宿主探活（`GET /dashboard ua=node`，宿主自己的 `confirmedPort`），说明面板活着；
- **两个探针都收不到任何一条来自浏览器的请求**（没有 `Mozilla` / `Electron` 的 UA 行）。

「面板活着 + 请求为零」= 拦在发出请求之前，与上面那段 `preventDefault()` 吻合。

### 由此得到的硬约束

| 想法 | 是否可行 | 原因 |
| --- | --- | --- |
| `iframe` 嵌控制台（`http://127.0.0.1:19077/dashboard`） | ❌ | 白名单外 |
| 同源反代后再嵌（`http://127.0.0.1:<dsh端口>/hindsight/console/…`） | ❌ | 仍不以 `dsh-app://app/` 开头 |
| `srcdoc` / `blob:` 塞整页 | ⚠️ 技术上不被拦，但不可用 | 页面失去自己的 origin：相对资源、RSC 载荷、cookie 全废 |
| 顶层导航（外部浏览器） | ✅ | 不是子框架 |
| 外壳自己的 guest 租约（`<webview>`） | ✅ | 独立 webContents，不走子框架那道闸，见下 |

### 唯一进得去的路：租借外壳的 guest（0.8.97 起）

外壳把右侧浏览器用的那套租约公开给渲染进程（preload 的 `createDesktopBrowserBridge()`）：

```js
const bridge = window.dshDesktop?.browser                     // 可选：浏览器标签页里没有
const { lease, partition } = await bridge.acquire(workspace)  // workspace 是会话身份，不是路径
await bridge.release(lease)                                   // 卸载时必须还
```

挂载方式（三条属性缺一不可，`app.asar/lib/browser-guests-*.js:111-136`）：

```js
<webview src={'about:blank#' + lease} name={lease} partition={partition} allowpopups="" />
```

- `src` 必须**恰好**是 `about:blank#<lease>`：主进程从 `src` 里切出租约号，再比对 owner 与
  `partition`；对不上就 `preventDefault()`，guest 根本不会出现；
- 挂上之后才 `loadURL(真实地址)`——顺序反了会被拒（先 attach，再导航）；
- 租约**一次性**：主进程批准挂载时打 `lease.attached = true`，同一个租约之后再挂一律
  `preventDefault()`（`browser-guests-*.js:114,118`）。所以面板只能**隐藏** guest，不能
  「卸载再挂」；点「刷新」要重载内容，就用 `element.reload()`，不是重新申请租约；
- guest 的主框架导航仍受 `allowedNavigation` 限制：只放行 http/https、无凭据、且不是应用自身 host
  ——`127.0.0.1:19077` 合法；
- guest 被强制加固：`contextIsolation` 与 `sandbox` 开、`nodeIntegration` 关、
  `disableDialogs: true`、下载一律取消、权限请求一律拒、`window.open` 改成
  `browserOpenRequested` 事件。页面里依赖 `alert/confirm` 的操作在壳里不会有对话框。

判定当前是否在壳里：`window.dshDesktop?.browser` 存在即可（浏览器标签页里没有这个桥），
不要用 `location.protocol` 猜。


### 一条要更正的旧推断

本文件早前与 CHANGELOG 0.8.95 的初稿里写过「框架确实拉到了文档（DSH 进程与控制台端口存在
ESTABLISHED 连接）」——**那是错的**：那条连接是宿主自己的探活（服务端日志里 UA 是 `node`），
不是框架。判断「请求有没有发生」只能看服务端日志里的 UA，不能看连接是否存在。
