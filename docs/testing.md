# 验收记录

## 六套离线门

```bash
npm run check                     # 六套一起跑
node tools/check-manifest.mjs     # 清单、patch、locale 键集、模块形态、宿主内核对账（本机装有 DSH 时）
node tools/check-client.mjs       # 客户端半边渲染冒烟（把 client.js 当模块求值）
node tools/check-service.mjs      # Host 配置逻辑：patch 读取 / apply 往返 / drift / 七行前置
node tools/check-consistency.mjs  # 跨文件：schema ↔ patch 出厂值 ↔ 三张路径表 ↔ Host 码 ↔ 文案
node tools/check-row-writer.mjs   # 行写入器真往返（临时 profile 里写，再用真读取器读回来）
node tools/check-docs.mjs         # 公开文档与私有入口 README 的相对链接与锚点
```

六套门都不要求装好的 DSH，也不需要 Hindsight：`check-manifest` 只在本机找得到 DSH 安装时
（`DSH_INSTALL_DIR`，或 `%LOCALAPPDATA%\Programs\DSH NEXT`）顺手核对 `engines.dsh` 是否接纳它正在跑的内核，
找不到就打印一行跳过、不判红（所以 CI 上这条不生效也不误红）；`check-service` 在临时 `USERPROFILE` 沙箱里跑，
`check-row-writer` 在临时 profile 目录里写后再读回，两者都不碰网络、不起子进程。
CI（`.github/workflows/ci.yml`）跑的就是 `npm run check` 这一个入口（ubuntu / windows × node 18 / 22），
所以六套门都在矩阵里，门列表也不用抄第二份。

后两套是 2026-11-16 自检时补的，各自补的是一类此前**根本没人管**的回归：`check-consistency` 管
「同一件事写在五个地方」的漂移（它抓到的第一个真缺陷就是 `embedding.batchSize` 在 schema 里有、
在出厂 patch 行里没有），`check-row-writer` 管「我们真的能写对别人的 profile 文件」——
缺 `config:` 块、值里的 `#` 被当注释、重复键，这三种都只在真实往返里才暴露。
需要真实服务才能看的项目——冷启动、重试、job 生命周期——列在下面的实机验收表里，那是
**记录下来的实测**，不是门。

## M0 的三个证伪点

M0 同时验证三件此前不确定的事，任一条不成立都说明架构要调整。三条都在 2026-11-15 的实测里
成立（`.dsh-inst-<A>``，桌面窗口内操作）：

| # | 证伪点 | 通过判据 | 现场结果 |
| --- | --- | --- | --- |
| 1 | 槽位能否挂载 | 插件列表出现条目；行标题可点开配置页；状态卡出现在本插件详情页 | ✅ 三件都成立。详情页标题「Hindsight 工作台」+ v0.1.0 + README 渲染 + 组件「运行中」；状态卡四层可见；`Config` 声明后组件行出现 `button[aria-label="配置 Hindsight 工作台"]`（`class="vf6RVq_rowOpen"`），点开即配置页 |
| 2 | 包名隔离 | 打开**别人**的插件详情页时没有本插件的卡片 | ✅ 打开 `dsh-ops` 详情页，`.hs-card` 命中数 = 0 |
| 3 | 无会话时打开侧边 | 详情页点按钮时给出外部窗口，不抛到页面 | ✅ 配置页点「在侧边打开记忆控制台」，页面无异常，Agent Window 新增 tab `http://127.0.0.1:19539/dashboard`，卡片内追加说明「当前没有会话占用主栏，已在浏览器窗口打开。」 |

## 实机验收表

2026-11-15 装机（`.dsh-inst-<A>``，桌面窗口 + Web 带 token 地址）的实测结果：

| 项 | 期望 | 记录 |
| --- | --- | --- |
| 门禁 | `npm run check` 全绿 | ✅ manifest / client / docs 三套 exit 0 |
| 条目 | 插件列表出现「Hindsight 工作台」+ 自有图标 | ✅ 列表项 `li[data-plugin-package="dsh-hindsight-studio"]`，图标是包的 `icon.svg`（`img` 的 data URI，36×36），描述为中文 `meta.description` |
| 行配置页 | 可进入，显示表单状态/可写/修订号 | ✅ 入口出现、页面可进；显示「表单状态 未提供 / 可写 是 / 修订号 未提供」+「宿主没有提供可编辑表单」 |
| 状态卡 | 四层结构可见，服务层显示「Host 半边可达」 | ✅ 四层齐全；服务层为绿（同源 `fetch('/hindsight/health')` 通过） |
| 同源探活 | 页面内请求返回 200 JSON | ✅ 直接请求返回 `{"plugin":"dsh-hindsight-studio","ok":true,"m0":"host-half-alive"}` |
| 客户端模块 | 模块图收录并可取回 bundle | ✅ boot graph 含 `rev`；组合 URL 取回 11,008 B，含 `__ModuleLoader__`、两个槽位名、主题 token |
| 侧边打开 | 有会话进侧边；无会话开外部窗口并说明 | ✅（本场景为无会话占位，走外部窗口分支） |
| 控制台无异常 | 无 `slot entry crashed in '…'` | ✅ 目视与 DOM 检查均未见崩溃；页面交互正常 |
| Host 日志自证 | 插件在日志里可见 | ✅ `dsh-hindsight-studio: host half active (M0); probing /hindsight/health` 与 `… /hindsight route registered`（`pluginId: include:hindsight-studio`） |

## M1 验收（2026-11-15，`.dsh-inst-<A>``）

数据面由 `GET /hindsight/status` 一次采集，字段与判据见
[装配契约](reference/architecture.md)。实测：三套门全绿，实例重启后请求返回

```json
{ "overall": "ok",
  "plugin":   { "state": "ok", "declared": true, "installed": true, "mounted": true, "version": "0.8.7" },
  "contract": { "state": "ok", "serverMode": "daemon", "jsonPort": 9539, "envPort": 9539, "mismatched": false },
  "services": ["daemon:ok@9539", "llm:ok@9020", "rerank:ok@9019", "control:ok@7878", "plane:ok@19539"],
  "data":     { "state": "ok", "banks": 1, "facts": 831, "names": ["coding-agent::DSH000"] } }
```

| 检查 | 结果 |
| --- | --- |
| 五端口各用各自的探活路径 | ✅ 控制中心用 `/`（`/health` 是 404）、控制面用 `/api/health` |
| 端口真源对账 | ✅ `coding-agent.json` 的 `apiPort` 与 profile `.env` 的 `HINDSIGHT_API_PORT` 都是 9539，`mismatched: false` |
| 三态是否真的会红 | ✅ 服务被我强制重启实例连带杀掉时，同一代码返回 `overall: "down"`（四个 `ECONNREFUSED`）；用 `start-hindsight.ps1` 拉起后回到 `ok` |
| 陷阱：profile 目录来源 | ✅ 改前把官方插件误报为「未安装」——`DSH_PROFILE_DIR` 指向调用方实例；改后从 Host argv 取，报 `installed: true` |
| 状态卡目视 | ✅ 「Hindsight 状态 · 可用」徽标 + 四层：`已安装 v0.8.7 · 已挂载` / `daemon · 端口 9539` / `daemon ✓ llm ✓ rerank ✓ control ✓ plane ✓` / `1 个 bank · 831 条事实` + 更新时间 |
| 行配置入口仍在 | ✅ 详情页仍有 `配置 Hindsight 工作台` 按钮（Config 声明后的入口没有回归） |
| 图标尺寸 | ✅ 列表行里 `img` 计算样式 36×36 px、容器 49×49；主体占画布 78%（放大前 56%），深色主题下四珠仍可辨 |

> 经验：**强制重启实例会杀掉它名下 dsh-ops shell 起的子进程**（daemon / LLM 代理 / 控制中心 / 控制面），
> PG 与独立跑的 rerank shim 存活。重启后若状态卡报红，先按上文把服务拉起来再判断插件。

## 分组界面与 rerank 互斥（2026-11-15）

| 检查 | 结果 |
| --- | --- |
| 分组 | ✅ 四组：会话（LLM）/ 向量化（Embedding）/ 重排序（Rerank）/ 服务与目录；每组一句说明，默认只展开第一组 |
| 会话组归属 | ✅ `preset` / `provider` / `baseUrl` / `model` / `reasoningEffort` / `strictSchema` / `jsonMode` 与模型密钥同组（Hindsight 没有独立的「决策模型」，这些是 LLM 自身的行为参数） |
| rerank 互斥 | ✅ `mode` 是下拉（native / rrf / off）；选 `rrf` 后 `baseUrl`、`model`、`API Key` 三个输入 `disabled=true`，并显示「两条路互斥…」说明；切回 `native` 恢复 |
| 保存语义 | ✅ `rrf` / `off` 下保存**不清空**重排地址与模型（切回 native 仍可用） |
| 四步测试 | ✅ `rrf` → `ok`「local fusion, no external rerank model involved」；`off` → `ok`「no external call」；`native` → 真打重排 |
| 禁用态可辨 | ✅ 禁用的输入降到 50% 不透明度（此前与可编辑态几乎无差别） |

## M2.7 意图与生效（2026-11-16）

> 字段数从 18 变 19（当时；`Config` 现在声明 22 个叶子）：新增 `embedding.batchSize`（见下「顺带修掉的运行期故障」）。下文 M2 验收表里的
> 「18 个字段」是当时的记录，保留原样。

目标不是再加一个字段，而是把「保存了但没生效」这件事**证伪**。

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| `GET /hindsight/effective` 读到 daemon 侧真值 | 通过 | 返回 `llm.model=deepseek-v4.1-flash`、`baseUrl=…/compatible-mode/v1`、`reasoningEffort=none`、`rerank={provider:cohere, baseUrl:http://127.0.0.1:9019, mode:native}` |
| 页面能说出两份值不一致 | 通过 | 配置页「生效核对」黄点：`接口地址 页面=https://api.commandcode.ai/provider/v1 / daemon=https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1 · 模型名称 页面=deepseek/deepseek-v4.1-flash / daemon=deepseek-v4.1-flash · 思考强度 页面=— / daemon=none` |
| 「应用到服务」写 `.env` 并重启 | 通过 | 按钮回报「已写入 daemon 的 .env 并重启 · 6」；`.env` 里 `LLM_MODEL`/`LLM_BASE_URL` 改写、`LLM_REASONING_EFFORT` 因空值被删行、新增 `STRICT_SCHEMA=false` / `JSON_MODE=true` / `ENABLE_RERANKING=true` |
| 重启后 daemon 真用新值 | 通过 | 日志 `01:22:58 … model=deepseek/deepseek-v4.1-flash, base_url=https://api.commandcode.ai/provider/v1, reasoning_effort=not sent`；`/health` 报 `database: connected` |
| 不重启 DSH 即生效 | 通过 | 全程只重启 daemon 子进程，Web 会话未断 |
| 核对行随应用变绿 | 通过 | 应用后同一行变为「与 daemon 的 profile .env 一致」 |
| 四步测试改用 `.env` 一组值 | 通过 | 四步全 `[profile-env]`：98 models（configured model present）· chat 4 chars / `reasoning_effort=off required` · embedding dim 1024 · rerank score 0.363 |

### 同时确认的两条机制（upstream 行为，不是本插件选择）

1. **继承的环境变量优先于 `.env`。** Host 环境里留着 `HINDSIGHT_API_LLM_BASE_URL=http://127.0.0.1:9020/v1`、
   `…_MODEL=deepseek/deepseek-v4.1-flash`、`…_REASONING_EFFORT=off`（DSH 只 scrub `*_API_KEY`），
   而 `.env` 写的是百炼直连 + `none`；重启后的 daemon 日志显示它用的是**环境**那一套。
   所以插件 spawn daemon 前必须删掉所有 `HINDSIGHT_API_*` 再用 `.env` 重建，否则「写 `.env` 再重启」是空转。
2. **空值 = 删行。** 页面把「思考强度」清空后，`.env` 里那一行被移除，daemon 日志写 `reasoning_effort=not sent`。
   在这台机器的 commandcode 端点上，这会让 chat 返回空内容（四步测试如实回报 `reasoning_effort=off required`），
   即「清空」不是无操作，而是一次真实的行为改变。

### M3 第一段：部署前置与进度（2026-11-16）

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| 六项前置可判 | 通过 | 实测 `prerequisites()`：`uv=~/.local/bin/uvx.exe`、`postgres=18.1.0`、`config=coding-agent.env`、`port=9539 answering`、`cache=<root>\\.cache\\uv`、`disk=109.3 GB free`，`ok: true` |
| 缺失项能被判出来 | 通过（空 HOME 沙箱） | 临时 `USERPROFILE` 下实测：`postgres=missing`（`…/.pg0/installation is empty`）、`config=missing`（`coding-agent.env does not exist`）、`port=idle 9077 free`，`ok:false`；同一沙箱里 `applyConfig` 返回 `profile-env-missing` 而不是凭空造文件，`effectiveConfig` 返回四个空串而不抛错 |
| 端口空闲与已运行不混 | 通过 | `port` 的状态取 `ok`（有应答）/`idle`（空闲），`overall` 只在 `missing` 时判红 |
| 服务动作带进度 | 通过 | `serviceActionJob('daemon','stop')` → jobId，轮询到 `state=done ok=true code=0`，输出尾部 `✓ Daemon stopped successfully`；`start` 同理，尾部是 `✓ Daemon started successfully!` + 日志与数据库路径 |
| 首次启动不会误判超时 | 通过（预算改动的判据） | `start` 预算 600s、`stop` 60s；此前统一 60s，而首次启动要拉 PG(162 MB)+引擎 |
| 轮询失败不冻住按钮 | 通过（HTTP 层） | `GET /hindsight/job?id=nope` → `{"ok":false,"error":"unknown-job"}`；Client 在该分支把 error 写进按钮旁并清 busy |

### 干净环境验收前的自我测试（2026-11-16）

按维护者要求清空运行时（`~/.pg0`、uv 缓存、`profiles/*.env` 与日志，共约 9.1 GB）后，先跑了一遍
「新机器能不能从页面配置成功」，撞出第一个缺陷：

| 项 | 旧行为 | 现行为 |
| --- | --- | --- |
| `.env` 不存在时「保存密钥」 | `profile-env-missing` | 创建目录与文件（骨架含 `HINDSIGHT_API_PORT`），写入 key |
| `.env` 不存在时「应用到服务」 | 同上 | 同上，再写入全部映射键 |
| 前置行 `config` | — | 文件不存在 → `missing`（detail `does not exist`）；有文件无 key → `warn` |

判据已进 `check-service`（第 8 组）：空 HOME 下 `applyConfig` 与 `saveSecret` 都必须成功，且骨架里能读到
`HINDSIGHT_API_PORT`、写入的值能读到。

### 状态卡的「配置生效」（2026-11-16）

三段式验证：基线 → 只改 patch → 恢复。

| 步骤 | 结果 |
| --- | --- |
| 基线（patch 与 `.env` 都是 `reasoningEffort: off`） | `drift count: 0` |
| 只把 patch 改成 `reasoningEffort: low`（不动 `.env`、不重启） | `drift count: 1` → `model.reasoningEffort: page=low daemon=off` |
| 恢复 patch | `drift count: 0` |

Host 侧数据来源：`collectSnapshot()` 新增 `intent`（`patchRowConfig()` 解析 `cordis.patch.yml`）与
`effective`（`effectiveConfig()` 读 `.env`）。客户端比较规则与上表一致（`EFFECTIVE_OF` 逐项；intent 为空
视为「不改」）。空意图不报警，避免「页面没填」被误报成「不一致」。

### M3 冷启动（2026-11-16，真清空 pg0）

用户授权后做的真实测试：停 daemon → `pg_ctl stop` → 移走 `~/.pg0` → 用插件自己的 job 路径启动。

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| 缺 PG 时前置变红 | 通过 | `postgres missing · …/.pg0/installation is empty`，`ok:false` |
| 一次启动就把 PG 装回来 | 通过 | job `state=done ok=true code=0`，耗时 **38.1 秒**；随后 `installation/18.1.0` 162 MB、`instances/…` 51 MB 出现 |
| 新库确实是空的 | 通过 | `/v1/default/banks` → `banks: 0` |
| 数据能完整恢复 | 通过 | 换回备份的 `instances/` 后启动 18.7 秒，`facts = 1436`（与清理前一致） |
| `daemon stop` 不停 PG | 确认（重要坑） | stop 后 5434 仍在监听，`mv ~/.pg0` 报 `Access is denied`；必须 `pg_ctl -D …/data -m fast` |

备份位置：`<root>\\Hindsight-backup-20261116-020815`（177 MB，恢复后保留）。

### M4 取证：存储根为什么搬不动（2026-11-16）

结论写在 [原生契约第 13 节](reference/native-contracts.md)：PG 目录被上游硬编码在 `~/.pg0`，
能搬的只有引擎缓存（`UV_CACHE_DIR`）。因此本轮**没有**做迁移，而是：

- 状态卡多一行「引擎缓存」，显示它到底在哪（本机 `<root>\\.cache\\uv`，3.7 GB；
  另外 C 盘还有一份历史的 5.1 GB 未清理，属于可回收空间）；
- 配置页 `storage.root` 下明写「当前版本只保存不生效」。

判据：`storage.root` 在任何代码路径里都没有消费方（`grep -n storage index.js` 只命中 schema 声明），
而 PG 实例目录实测在 `~/.pg0/instances/hindsight-embed-coding-agent`。

### M2.8 失败可恢复（2026-11-16）

「看得见」之后要「能补救」，验收就是让 22 条失败真的回到 completed。

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| 单条重试能救回 | 通过 | `POST …/operations/a8cea671-…/retry` → `{"success":true,"message":"queued for retry"}`；45s 后该操作 `status: completed`、`error_message` 空 |
| 批量重试只跑工作单元 | 通过 | `exclude_parents=true` 的 failed 列表是 10 条（全是 `retain`），不带该参数是 22 条（`retain` + `batch_retain` 父子成对）；`retryFailedOperations()` 的返回 `attempted: 10, queued: 10`，10 个 200 |
| 重试后队列清空 | 通过 | `status=failed&exclude_parents=true` 的 `total` 从 22 → **0** |
| 丢的事实回来了 | 通过 | bank 的 `fact_count` 831 → **1232**（+401，重试的 retain 陆续落库），`last_write_at` 到 17:45Z |
| 清空后按钮自动禁用 | 通过 | 队列变成 `48 完成 · 0 失败 · 1 待处理`、最近失败「无」后，「重试失败项」显示「没有失败项」且不可点 |
| 期间没有新的批超限 | 通过 | 01:45 之后 `batch size is invalid` 计数 **0**，同期 embeddings 调用 23+ 次全 200 |

这一组同时是 `embedding.batchSize=20` 的强证据：上一次同样的 10 个 retain 全部因 400 失败，这次同样 10 个全部 completed。

### 数据层的「失败可见」（2026-11-16）

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| 读到队列状态 | 通过 | `data.operations = {completed:28, failed:22, pending:0, running:0, total:50, scanned:1}`（1 个 bank，limit 50） |
| 失败按类型+错误归并 | 通过 | 22 条 failed 归成两组各 11 条：`retain ×11`、`batch_retain ×11`，错误首行同为 embedding 的 400 |
| 无失败时不误报 | 待验（需一个干净的 bank） | 代码路径：`recent` 为空 → 渲染 `无`，行色 `hs-ok` |
| daemon 不在时不影响其他层 | 通过 | `dataLayer` 的 `state !== 'ok'` 分支不触碰 `operations`，服务层/插件层照常 |



重启 worker 后日志里出现过 `400 batch size is invalid, it should not be larger than 20: input.contents`
（最后一条 `2026-11-15 22:35:12`，之后 0 条）。根因不是代码而是缺一个参数：官方配置文档的
`HINDSIGHT_API_EMBEDDINGS_OPENAI_BATCH_SIZE` 一栏明确写着「lower this when the upstream endpoint enforces
stricter limits (e.g. DashScope caps at 10)」，默认 100。本机百炼端点上限为 20。

于是新增字段 `embedding.batchSize` → `.env` `HINDSIGHT_API_EMBEDDINGS_OPENAI_BATCH_SIZE`，
本次应用写入 20（`changed` 里与 `HINDSIGHT_API_LLM_REASONING_EFFORT` 一起出现）。

证据强度说明：`/v1/default/banks/{id}/config` 里的 `batch_size` 是 `retain_chunk_batch_size` 与
`consolidation_llm_batch_size`，嵌入批大小是**静态 server-level** 设置，接口读不到。已证的链条是
「写 `.env` → 同一 spawn 路径注入 → daemon 日志出现同批写入的 `reasoning_effort=off`」，同一条路径上的
`…BATCH_SIZE=20` 随行生效；判据是下一次 consolidation 不再出现该 400。

## M2.6 密钥（2026-11-15）

| 检查 | 结果 |
| --- | --- |
| 状态读取 | ✅ `GET /hindsight/credentials` → `{llm:{configured:true,length:117}, embedding:{…117}, rerank:{…10}}`（只给长度） |
| 写入路径 | ✅ `saveSecret('rerank','local-shim')`（同值写入，不改操作者的 key）→ `ok:true`；`.env` 行原样；备份 `coding-agent.env.bak-before-credential` 已生成 |
| 草稿密钥 | ✅ 测试接受 `{llm:{base,model,key}}`，页面刚填的 key 参与测试 |
| trim | ✅ 带前后空格的 base 也能测通（此前会打到 `/v1%20/models` 得到 404） |

> 密钥写在 `~/.hindsight/profiles/<profile>.env`：daemon 读它，Host 环境里没有 `*_API_KEY`。

## 界面细节修正（2026-11-15）

| 现象 | 处理 |
| --- | --- |
| 配置页字段标签显示成 `storage.root` / `model.preset` 这类键名 | 这是把 schema 路径当标签用的取舍失误；18 个字段全部换成真实语言（`f.*` 键，中文 18 条），键名降级为 `title` 提示 |
| 状态区在配置页出现两份 | `plugins.detail.section` 本来就渲染在行页「配置之后」；先前手动插进 `plugins.row.config` 的那一份已回退，现在正好一份（DOM 实测 2 个 `.hs-card`：配置卡 + 状态卡） |

## M2.5 服务启停（2026-11-15）

| 检查 | 结果 |
| --- | --- |
| 服务行 | ✅ 五个服务各一行：`Hindsight daemon ✓ :9539 [停止]`、`LLM proxy ✓ :9020 外部进程`、`rerank shim ✓ :9019 外部进程`、`control center ✓ :7878 [停止]`、`control plane ✓ :19539 [停止]` |
| 停止 | ✅ 点 `control center` 的「停止」：徽标转「故障」，汇总变 `control ✗`，该行变 `✗ :7878` + 按钮变「启动」，底部 `control stop: ok`；端口实测不可达 |
| 启动 | ✅ 点「启动」：徽标回「可用」，五服务全绿，底部 `control start: ok`；端口恢复 200 |
| 外部进程不出按钮 | ✅ LLM 代理与 rerank shim 标注「外部进程」——插件不为没启动过的进程猜命令行 |
| 输出脱敏 | ✅ `control start` 会打印控制中心带 token 的地址，返回前已变成 `token=***` |

## M2 第三段：五组字段与草稿测试（2026-11-15）

| 检查 | 结果 |
| --- | --- |
| schema 形状 | ✅ `Config.dict` 五组（storage / model / embedding / rerank / service），18 个字段全部 `meta.volatile` |
| 页面字段 | ✅ 18 个字段两列网格渲染：文本/开关/number 三类都在，值来自宿主解析结果 |
| 草稿测试 | ✅ 只改 `model.model` 后点测试：`model list` 标 `[draft] … · configured model missing`、`chat` 返回 `[draft] HTTP 404 model_not_found`；未改的 embedding/rerank 仍 `[profile-env]` |
| 多字段保存 | ✅ 只有 `model.model` 一个字段不同 → patch 里只改了这一行，其余保持原值；revision `0 → 1`，提示「已保存」 |
| 同值不误标 | ✅ 草稿与已存值相同时 detail 仍是 `[profile-env]` |
| Cloudflare 判据 | 代码内建（`403` + `error code: 1010` → 提示本地透传代理）；本机当前链路不触发，未实测 |
| 副作用（已知） | ⚠️ 保存后插件行重启（`host half active` 再次出现）——`meta.volatile` 未让 Loader 就地更新 |

> profile 的 `config` 段已从旧的 `storageRoot: …` 迁移成五组结构（备份 `cordis.patch.yml.bak-before-5groups`）；
> 旧键名不在新 schema 里，不迁移会被宿主当成未知键。

## M2 第二段：四步连通性测试（2026-11-15）

`GET /hindsight/test` 在真实实例（`.dsh-inst-<A>``，端口 1338）返回 `ok: true`：

| 步骤 | 实测 detail |
| --- | --- |
| models | `[profile-env] 182 model(s): kimi-k3.1-pro, … · configured model present` · 184ms |
| chat | `[profile-env] content 7 chars · reasoning tokens 25`（首次）／`content 35 chars · reasoning tokens 0 · reasoning_effort=none required`（探测后） |
| embeddings | `[profile-env] dimension 1024 · model qwen3.7-text-embedding-flash` |
| rerank | `1 result(s) · top index 0 score 0.36294258686165015` |

页面上这四行由「测试全部连接」按钮直接渲染：标题行显示「四步全部通过 / 有步骤未通过」，
每行是 `label · detail · 耗时`。**`reasoning_effort=none required` 是被探测出来的**：
该端点不接受 `off`、`none` 才拿到内容——同一天同一模型，三次运行的 thinking token 分别是 32 / 25 / 0，
说明「吞 token」是概率性的，探针必须真的重试一次才能判准。

三次运行里踩到的两件事，都变成了判据而不是注释：

| 现象 | 根因 | 现在的处理 |
| --- | --- | --- |
| `chat` 第一次 `200` 但 content 空、`reasoning_tokens 32`（正好吃满 `max_tokens`） | 思考模型默认把预算花在 reasoning 上 | 该步降到「降级/未通过」，并自动用 `reasoning_effort=off`、`none` 重试，成功则注明哪个取值生效 |
| `chat` 直接 401 `Invalid 'Authorization' header or token` | 地址取自 `process.env`（`:9020` 代理）、密钥取自 `.env`（百炼），**不同源** | 目标改成整组同源（`profile-env` 或 `env`），detail 里标注用了哪一层 |

> 另证：Host 的 `process.env` 里根本没有 `HINDSIGHT_API_LLM_API_KEY` 这类变量（DSH 启动时 scrub），
> 所以密钥只能来自 daemon 的 `profile .env` 或宿主凭据服务。

## M2 第一段：配置链路（2026-11-15）

三道闸 → 字段 → 写回，全部实测通过：

| 检查 | 结果 |
| --- | --- |
| 表单状态 | ✅ `ready`、可写 `是`、修订号 `0`（首次声明后） |
| 字段渲染 | ✅ 「存储根目录」输入框 + 提示 + 保存按钮；值是 `form.state.value.storageRoot` |
| 写回 | ✅ 填 `<root>\\Hindsight` 后保存：提示「已保存」，修订号 `0 → 1`，输入框保持该值 |
| 落盘 | ✅ profile 的 `cordis.patch.yml` 出现 `- id: hindsight-studio / name: dsh-hindsight-studio / config: { storageRoot: … }` |
| 冲突语义 | 写入带 `state.revision` 作围栏；宿主拒绝时 `mutate` 返回 `false` 或抛 revision 错误，页面分别给「宿主拒绝了这次写入」/「修订号已变化」 |
| 副作用 | ⚠️ 保存后插件行**被重启**（日志重新出现 `host half active`）——`meta.volatile` 没被 Loader 当成 live 字段，待查 |

> 字段的唯一来源是 `props.form.state.value`；页面不自己存配置，也不读 `cordis.patch.yml`。

## Config 实验（M0 附带，结果影响 M2）


为把「行配置页可进入」变成事实，M0 末尾给行加了一个**空的** `Config`（`~standard` 自建 schema，
`properties: {}`）。结论：

| 观测 | 结果 |
| --- | --- |
| 未声明 `Config` 时 | 组件行标题**不是控件**（纯文本 + `code`），配置页无从进入 |
| 声明空 `Config` 后 | 行变成 `button[aria-label="配置 …"]`（`vf6RVq_rowOpen`），配置页可进入 |
| 但页面收到的 `props.form` | **仍为 `undefined`** → 宿主没有把这份 schema 投影成可编辑表单 |
| 加 `toJSON()` 后 | 仍无 form：第二道闸 `volatileForm(schema)` 要求 `meta.volatile`，否则 `describe()` 直接 `return []` |
| 子节点缺 `toJSON` | 宿主抛 `TypeError: schema.toJSON is not a function`（日志三次，无堆栈）→ 每个节点都要有 |
| 顶层与字段都补 `volatile` + 每个节点带 `toJSON` | 无报错、插件正常激活（UI 侧 form 待确认） |

因此 M2 的第一件事不是写字段，而是让 Config 过完这三道闸（`toJSON` 形状 → `meta.volatile` →
`ns` 等于 patch 行 id）。判据与代码位置见 [原生契约](reference/native-contracts.md) 第 2 节。


> 装机记录：profile 依赖写成 `link:<checkout>/current`
> 并加入 `dsh.profile.bundles`（`pnpm install --offline` 生成 link）；改完**必须重启该实例**
> 才装载新 bundle。安装前的 profile `package.json` 备份为 `package.json.bak-before-hindsight-studio`。
> 该实例每次启动的 Web 端口与 token 都会变，桌面窗口内的地址才是当前有效地址。



## 0.8.71 三条修正的验收（2026-11-16）

### 误报的 LLM 行（真实测试实例 `<B>`）

现场：五个进程都在跑、daemon `/health` 返回 `database: connected`、数据层可读，状态卡却是
`overall: "down"`。唯一红的是 `llm|port=443|down`。

| 观测 | 值 |
| --- | --- |
| `.env` 的 `HINDSIGHT_API_LLM_BASE_URL` | `https://api.commandcode.ai/provider/v1`（远端厂商） |
| 旧代码 | 取该 URL 的端口 443，探 `127.0.0.1:443/health` → 必失败 → 整体 `down` |
| 改后（直接调用 `collectSnapshot()`，同一份 `~/.hindsight`） | `llm  remote  port=-  host=api.commandcode.ai`，`overall: degraded`（降级来自契约端口，不是这条） |

判据：只有回环（或未配置）的地址才探；`remote` 不进「N/M 已启用」的分母，也不参与整体判定。

### 六套门在受限会话里全绿

`spawnSync` 需要管道，DSH 工具会话拒绝建管道（`EPERM`，`status=null`，两个流都是 `undefined`），
旧代码在 `.trim()` 处抛 TypeError —— 门崩了却看不出原因。改后六门 `exit 0`；两条变异验证失败路径：

| 变异 | 期望 | 实测 |
| --- | --- | --- |
| `client.js` 末尾加 `const =` | 报「不解析」而不是崩 | `client.js does not parse: node --check exited 1` |
| README 版本改回 `0.8.58` | 文档版本门红 | `README.md: says 0.8.58, package.json says 0.8.71` |
| MAINTAINING 版本改回 `0.4.0` | 同一条门红 | `MAINTAINING.md: says 0.4.0, package.json says 0.8.71` |

两次变异后都用备份还原并核对 sha256 一致。

### 没做完的一步

运行中的实例仍跑旧 Host 半边（`index.js` 改完要重启该实例）。本轮想用启动器 CLI 只重启
`<B>`，但 `DSH-NEXT-Multi.exe --e2e-stop inst-<B>` 返回
`E1009 实例不存在 — instances\inst-<B>.json`：该启动器数据目录
（`<home>/AppData/Local/DSH-NEXT-Multi/instances`）里只有 `default` / `inst-2o434n2w` /
`inst-3nbc1yx1` 三个旧 id，较新的四个实例没有注册记录。所以这一步仍然要在多开器界面里重启。

## 待验证（真机才能确认）

- 20px 行尺寸下图标四珠是否仍可辨；
- 深色主题下图标下缘对比度；
- 浅色主题下白色眼球与浅色行背景是否融合（若融合，眼球改 `#F2FAFF` 或加 0.4 单位描边）。
