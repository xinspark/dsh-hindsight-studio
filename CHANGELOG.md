# 更新日志

本文件记录**已发布**与**已合并**的变化。版本号规则：功能或重构抬次版本号，其余只抬补丁号；
版本号绑「发布」，`package.json` 只在真正发布时改。

## 0.1.0 — 未发布（M0 骨架）

### 新增

- 包骨架：`package.json`（`dsh.bundle.patch` + `dsh.client` + `exports`/`files`）、`cordis.patch.yml`
  单行插入（行 id `hindsight-studio`，模块名 `dsh-hindsight-studio`）。
- Host 半边 `index.js`：零包 import；`webServer` 存在时注册 `/hindsight` 前缀路由，回答
  `/hindsight/health`（M1 反代的第一段）。
- Client 半边 `client.js`：纯 JS 无构建；注册 `plugins.row.config`（`summary` / `page` 两视图）与
  `plugins.detail.section`（四层状态卡，含 `subject` 包名过滤）；侧边打开带外部窗口兜底。
- 八语言 `locale/*.json`（`meta.title` / `meta.description`）与 `icon.svg`。
- 文档系统：公开 `docs/`（导航、设计、装配契约、原生契约、验收、配置、排障、经验索引）+
  私有 `docs-private/`（仅入口 README 入库）+ 维护者 `MAINTAINING.md`。
- 三套离线门：`tools/check-manifest.mjs`、`tools/check-client.mjs`、`tools/check-docs.mjs`；
  CI 在 Ubuntu 上跑这三套。

### 尚未实现

- 部署向导（M3）、存储根迁移（M4）、四步连通性测试（M2 后半）。

### 本机实测（M0，2026-11-15，`.dsh-inst-mk2xubv8`）

- 三套门全绿；
- Host 半加载并注册路由：`/hindsight/health` 返回 `{"plugin":"dsh-hindsight-studio","ok":true,"m0":"host-half-alive"}`，
  日志写有 `host half active (M0)` 与 `/hindsight route registered`（`pluginId: include:hindsight-studio`）；
- Client 半被模块图收录：boot graph 含该包与 `rev`，组合 URL 取回 11,008 B 的 bundle；
- 桌面窗口内逐项验收通过：列表条目 + 自有图标、详情页 README 与「运行中」、状态卡四层（服务层绿）、
  行配置入口可点开、无会话时「在侧边打开」退化为外部窗口并给出说明、`dsh-ops` 页不出现本卡；
- 附带实验：行声明一个空 `Config` 后行入口才出现，但宿主未把该 schema 投影成表单
  （`props.form` 仍为 `undefined`）——M2 的前置条件，见 `docs/testing.md` 的「Config 实验」。

## 0.2.0 — 未发布（M1 数据面）

### 新增

- `GET /hindsight/status`：四层快照，一次采集回答「插件装了吗 / 端口对得上吗 / 五个进程活着吗 / 记忆读得到吗」。
  - 插件层：读 profile 的 `package.json` 与 `node_modules`，判断官方插件是否声明、安装、**挂载**；
  - 契约层：读 `coding-agent.json` 的 `serverMode`/`apiPort` 与 profile `.env` 的 `HINDSIGHT_API_PORT`，不一致时降级；
  - 服务层：并发探活五个进程，各用各自真会答的路径（控制中心 `/`、控制面 `/api/health`）；
  - 数据层：`/v1/default/banks` 读 bank 数与事实总数、最后写入时间。
- `ANY /hindsight/daemon/<path>`：到本机 daemon 的同源透传（daemon 不返回 CORS 头）。
- 状态卡改为渲染真实快照：整体可用/降级/故障徽标 + 四层摘要 + 更新时间。
- 图标主体放大 1.4 倍（外接盒 20 → 28 单位），解决 20px 行尺寸下「看起来太小」。

### 修正

- profile 目录不再只信 `DSH_PROFILE_DIR`：优先取 Host 进程自身的 argv（`… host.js <asar> <profileDir> <runtime>`）。
  从其它实例的 shell 启动 Host 时，该环境变量指向**调用方**的 profile，会把官方插件误报为「未安装」。

### 本机实测（M1，2026-11-15，`.dsh-inst-mk2xubv8`）

- 三套门全绿；实例重启后日志写有 `host half active; mounting /hindsight/status and /hindsight/daemon`；
- `GET /hindsight/status` 返回 `overall: "ok"`：
  - 插件层 `{declared:true, installed:true, mounted:true, version:"0.8.7"}`
  - 契约层 `{serverMode:"daemon", jsonPort:9539, envPort:9539, mismatched:false}`
  - 服务层 `daemon:ok@9539 llm:ok@9020 rerank:ok@9019 control:ok@7878 plane:ok@19539`
  - 数据层 `{banks:1, facts:831, names:["coding-agent::DSH000"]}`
- 同一代码在服务未运行时返回 `overall: "down"`（四个 ECONNREFUSED），说明三态不是装饰：
  此前我两次强制重启实例，连带杀掉了 dsh-ops shell 里的 daemon / 代理 / 控制台，状态卡如实报红；
  用 `start-hindsight.ps1` 拉起后恢复为 `ok`。

### 新增（分组界面）

- 配置页改成**可折叠分组**，顺序即配置顺序：会话（LLM）/ 向量化（Embedding）/ 重排序（Rerank）/
  服务与目录。每组带一句说明，默认只展开第一组；密钥输入落在各自组内。
  （曾一度把 `model.preset` / `reasoningEffort` / `strictSchema` / `jsonMode` 单列成「决策模型」组——
  Hindsight 没有这个配置项，那些参数本就属于 LLM 自身的行为，已并回会话组。）
- `rerank.mode` 改成下拉（`native` / `rrf` / `off`），并落实**互斥**：
  - `native` 使用重排模型与密钥；
  - `rrf` / `off` 时模型、地址、密钥输入被禁用，并显示一行说明；保存时也不清空这些旧值
    （切回 native 仍可用）；
  - 四步测试对 `rrf` / `off` 直接判通过并说明「本地融合 / 已关闭」，不再拿旧地址去打外部模型。

## 0.7.0 — 未发布（M3 第一段：部署前置与进度）

### 新增

- `GET /hindsight/prereqs`：五项部署前置逐条判定——`uvx`（本地路径或 PATH）、PostgreSQL
  （`~/.pg0/installation/<ver>`）、密钥配置（`coding-agent.env` 里两个必需 key 是否非空，只判存在）、
  daemon 端口（有应答 = 已运行，空闲 = 可以起）、磁盘（`~/.pg0` 所在卷剩余）。每项带一句 `hint`。
- `POST /hindsight/service` 支持 `{job: true}`：立即返回 `{jobId}`，`GET /hindsight/job?id=` 轮询
  `{state, output, ok, code}`。页面把最后一行 CLI 输出显示在按钮旁，而不是让按钮冻住。
- 状态卡新增「部署前置」区块：六盏灯 + 缺失项的下一步（uvx / PostgreSQL / 密钥 / 端口 / **引擎缓存** / 磁盘）。
- **干净安装能被配置了**：`.env` 不存在时，「保存密钥」与「应用到服务」原本都返回
  `profile-env-missing`，也就是一台新机器永远无法从页面配置成功。现在两者都会创建该文件
  （骨架含 `HINDSIGHT_API_PORT`，取自 `coding-agent.json`），再照常写入。这是清理出干净环境准备
  验收时立刻撞上的第一个缺陷。
- 第四套离线门 `tools/check-service.mjs`：在临时 `USERPROFILE` 沙箱里断言 patch 读取（21 行 fixture，
  且必须不把下一行插件的 config 读进来）、apply/effective 往返、空值删行、幂等（第二次 apply 报 0 变更且
  不写盘）、drift 规则（同一侧相同不算、空意图不算）、六项前置（空家里 PostgreSQL 与密钥必须红）。
  它不碰网络也不起进程；`npm run check` 与 CI 都跑它。
- 状态卡新增**「配置生效」**一行：读 `cordis.patch.yml` 里本行的 `config` 与 daemon 的 `.env` 对照，
  不一致时列 `字段 页面=… / daemon=…`。以前「改了但没点应用」只有打开配置页才看得见。
- 配置页 `storage.root` 字段下加了一条实话：当前版本只保存不生效——PG 目录固定 `~/.pg0`（上游 CLI 硬编码三处），
  能搬的是引擎缓存（`UV_CACHE_DIR`），状态卡把它的实际路径显示出来。

### 修正

- 服务动作的超时按动词分开：`start` 10 分钟、`stop` 1 分钟。之前统一 60 秒，而**首次** `daemon start`
  要下载并解包 PostgreSQL（162 MB）与引擎，60 秒必然误报超时。
- 实测冷启动：清空 `~/.pg0` 后由一次 `daemon start` 重建，**38.1 秒**拿到可用 daemon（PG 162 MB +
  空库 51 MB），换回备份后 18.7 秒恢复 1436 条事实。同时确认 `daemon stop` **不停 PostgreSQL**，
  动数据目录前必须先 `pg_ctl -D …/data stop`（否则 `mv` 报 `Access is denied`）。
- `uvx` 的探测结果不再把 `\` 与 `/` 混着显示（`C:\Users\FXS/.local/bin/uvx.exe`），改为 `~/.local/bin/uvx.exe`。

### 为什么不是「由插件下载安装」

`hindsight-embed` 没有 install 子命令：PG 与引擎由 `daemon start` 按需拉取。所以向导的职责是
**在等待之前说清楚缺什么**，而不是自己实现一个下载器——那会和上游的缓存/版本策略打架。

实测（本机）：五项全部 `ok`（`~/.local/bin/uvx.exe`、PG `18.1.0`、`coding-agent.env`、
`9539 answering`、`109.3 GB free`）；`serviceActionJob('daemon','stop'/'start')` 两个 job 均
`state=done ok=true code=0`，输出尾部就是 CLI 自己的成功框。

## 0.6.0 — 未发布（M2.7：意图与生效）

### 新增

- `GET /hindsight/effective`：读 daemon 的 profile `.env`（`HINDSIGHT_API_LLM_PROVIDER/BASE_URL/MODEL/
  REASONING_EFFORT`、`EMBEDDINGS_*`、`RERANKER_PROVIDER/COHERE_BASE_URL`、`ENABLE_RERANKING`），
  并把 provider + enable 归约成页面同一套三档 `native|rrf|off`。
- `POST /hindsight/apply`：把页面配置写进那份 `.env`（首次写入备份 `.bak-before-apply`），
  `restart: false` 只写文件；默认写完停 daemon、等端口释放、再启动它。
- 配置页新增「daemon 的 .env」核对行：逐字段比较页面值与 `.env` 值，不一致时黄点并列出
  「字段 页面=… / daemon=…」。
- 配置页新增「应用到服务」按钮：保存之后、daemon 还在跑旧值时，用它把值写进 `.env` 并重启。
- 状态卡「最近失败」下方新增**「重试失败项」**按钮：`POST /hindsight/operations` → 逐个调用 daemon 的
  `/operations/{id}/retry`（`exclude_parents=true`，一次 batch retain 的父子两条只重试子，避免同一批跑两遍）。
  失败的 retain 仍持有 payload，所以这是真的补救而不是重放空壳。
- 状态卡「④ 数据层」新增两行：**操作队列**（完成 / 失败 / 待处理 / 共）与**最近失败**（按类型与错误首行
  归并成 `retain ×11 · 400 …`）。数据来自 daemon 的 `/v1/default/banks/{id}/operations`，最多扫 5 个
  bank、每个 50 条。理由：失败的 retain 会丢事实，而「事实数不再增长」在页面上和「一切正常」长得一模一样
  ——本机 73 个操作里有 22 个 failed，只有翻日志才能发现。
- 新增字段 `embedding.batchSize`（`.env` `HINDSIGHT_API_EMBEDDINGS_OPENAI_BATCH_SIZE`）：厂商对单次嵌入请求的
  条数上限不同（官方文档点名 DashScope 为 10，本机百炼实际为 20，OpenAI 为 100），超过就是整批 400，
  属于必填运行参数而不是调优项。0 / 留空则不写该行（保持 daemon 默认 100）。

### 修正

- **rerank 地址不再双拼**：地址本身已经是端点（以 `/rerank` 或 `/text-rerank` 结尾）时不再追加
  `/v2/rerank`。之前填厂商原生端点会得到 `…/text-rerank/text-rerank/v2/rerank` → `No static resource`。
  识别出是厂商原生端点时，失败信息直接说明「地址对、body 形状不对，用 shim 或改 rrf」。
- **模型名不在列表时给候选**：网关常把 id 命名空间化（`deepseek/deepseek-v4.1-flash-fast`），裸名
  `deepseek-v4.1-flash-fast` 会得到 `unsupported_model`；现在列出同名带前缀的那几个。
- **embeddings 404 给下一步**：说明要的是 OpenAI 兼容前缀（`…/v1`，百炼是 `…/compatible-mode/v1`），
  不是厂商 API 根。
- **`model list` 增加 `warn` 态**：端点通、但列表里没有所配模型时不再显示绿点（地址对、值错，
  与连不上是两种修法）。
- **daemon 不再继承宿主的 `HINDSIGHT_API_*`**：DSH 只 scrub `*_API_KEY`，地址类变量仍留在 Host 环境里，
  而被继承的值**优先于 `.env`**（实测：daemon 日志写 `base_url=http://127.0.0.1:9020/v1`，而 `.env` 写的是百炼）。
  现在 spawn daemon 前删掉所有 `HINDSIGHT_API_*`，再用 `.env` 重建环境——`.env` 成为唯一事实来源，
  「应用到服务」才真的有效。实测：重启后日志变为 `model=deepseek-v4.1-flash, base_url=…/compatible-mode/v1,
  reasoning_effort=none`，`/health` 报 `database: connected`。
- 保存时 trim 文本框的值：之前 `baseUrl` 尾部空格会原样进 `cordis.patch.yml`（测试时会 trim，
  所以只有配置文件里能看到）。

### 为什么需要这两个端点

`cordis.patch.yml` 是**意图**，`~/.hindsight/profiles/<profile>.env` 是**事实**：daemon 启动时读
后者，前者只被这一页读取。两边不会自动同步——保存一个模型名之后 daemon 仍在跑旧值，页面却显示
「已保存」。核对行把这件事说出来，「应用到服务」把它修掉。

已实测：`applyConfig` 对真实 `.env` 只改动预期的那几行（`LLM_BASE_URL`、`LLM_MODEL` 与三条新增），
其余 7 个键判为 unchanged。

## 0.5.0 — 未发布（M2.6：密钥）


### 新增

- 配置页加了三个密钥输入（模型 / 嵌入 / 重排，`type=password`）：输入框只显示「已配置 · 长度」或
  「未配置」，不回显明文；「保存密钥」写入 **daemon 的 profile `.env`**（首次写入前备份
  `coding-agent.env.bak-before-credential`，只替换对应那一行）。
- `GET /hindsight/credentials` 返回三个目标是否已配置（只给 key 名与长度，不给值）；
  `POST` 接收 `[{target, value}]` 批量写入。
- 四步测试现在接受草稿里的密钥（页面上刚填、还没保存的那把也参与测试）。

### 修正

- 草稿里的地址与模型名**先 trim**：末尾一个空格会让请求打到 `/v1%20/models`，上游回 404 并被
  误读成「模型不存在」。

### 为什么写 `.env` 而不是插件配置

密钥不进 `cordis.patch.yml`（profile 可见），也不回显。而 daemon 真正读的就是
`~/.hindsight/profiles/<profile>.env`，Host 进程自己的环境里根本没有任何 `*_API_KEY`
（DSH 启动时 scrub）。所以能「填了就生效」的位置只有这一个；改完需重启对应服务才生效。

## 0.4.0 — 未发布（M2.5：服务启停）


### 新增

- 状态卡把五个服务拆成独立行，每行带状态灯、端口与按钮：
  - `Hindsight daemon` / `control center` / `control plane` → **启动 / 停止**；
  - `LLM proxy` / `rerank shim` → 标「外部进程」，不给按钮（它们来自操作者自己的脚本，插件不为
    自己没启动过的进程猜命令行）。
- `POST /hindsight/service`：`{id, action}` → 经 `hindsight-embed` 的 CLI 执行
  `<daemon|control|ui> start|stop`，返回 `{ok, code, output, command}`；动作完成后页面自动重探。
- CLI 输出在返回前脱敏（`?token=***`、`api_key=***`）：控制中心启动时会打印带 token 的地址。

### 本机实测（2026-11-15）

- 离线：`control stop` → `:7878` 立刻不可达；`control start` → 200 恢复；
- 页面：点 `control center` 行「停止」→ 徽标转「故障」、该行变 `✗ :7878` 且按钮复制成「启动」，
  底部出现 `control stop: ok`；点「启动」→ 徽标回「可用」、五服务全绿、`control start: ok`；
- 脱敏：`control start` 的输出里 `token=` 显示为 `token=***`。

## 0.3.0 — 未发布（M2 第一段：配置链路打通）


### 新增

- 行配置页第一次**真的可编辑**：`存储根目录` 输入框 + 保存按钮，写回走宿主的 `props.form.mutate(ops, revision)`，
  成功后 revision 从 0 变 1、状态卡与页面同步刷新。
- 写入落在 profile 的 `cordis.patch.yml`：

  ```yaml
  - id: hindsight-studio
    name: dsh-hindsight-studio
    config:
      storageRoot: E:\FXS\Data\Hindsight
  ```

### 修正

- `Config` 必须同时过**三道闸**才会投影出 `props.form`（此前只知其一）：
  1. `'toJSON' in Config`（`dsh-settings` 只认 schemastery 形状）；
  2. `volatileForm(schema)` 非空——至少一个字段带 `meta.volatile`，否则 `describe()` 直接 `return []`；
  3. `ns` 取 patch 行的 `id`，行页按 `rowId` 查，两者必须相等。
- 每个 schema 节点（含子字段）都要有自己的 `toJSON()`：只给顶层加会让宿主抛
  `TypeError: schema.toJSON is not a function`（日志无堆栈）。

### 已知问题（M2 待办）

- 保存后插件行被**重启**（日志重新出现 `host half active`），说明 `meta.volatile` 没有被 Loader
  当成 live 字段。M2 要确认 Loader 的 volatile 判定读的是哪个结构；在那之前「改配置不重启」只到
  行重启为止，还不到「就地更新」。
- 四步测试用的是 daemon 自己的 `profile .env`（Host 环境里的密钥被 DSH 剥掉了），所以它测的是
  **当前生效配置**，不是页面草稿；把草稿喂进测试要等凭据服务接入。

### 新增（四步连通性测试）

- `GET /hindsight/test`：models → chat → embeddings → rerank 四步，每步独立执行（前一步失败不中止），
  返回 `{ok, steps:[{id,label,state,detail,ms}]}`。配置页加了「测试全部连接」按钮与四行结果。
- 两个坑已内建为判据：
  - **思考吞 token**：`200` 但 content 为空且 `reasoning_tokens` 吃满 `max_tokens` → 报降级；
  - **`reasoning_effort` 取值域**：空内容时依次用 `off` / `none` 重试，谁拿到内容就在 detail 里注明；
- 地址与密钥**整组同源**（`profile-env` 或 `env`），混用会 401——这是实测踩到的，不是推测。

### 新增（五组字段 + 草稿测试）

- 行配置页铺开 18 个字段，分五组：`storage.root` / `model.*`（7）/ `embedding.*`（2）/
  `rerank.*`（3）/ `service.*`（5）；布尔用开关、端口用 number 输入，其余文本。
- 保存改成**多字段一次提交**：只把与宿主值不同的字段组装成 `set` 操作，带同一个 revision 围栏。
- 四步测试改成接受**页面草稿**（`POST /hindsight/test`，body 是 `{llm:{base,model}, embedding:{…}, rerank:{…}}`）：
  改模型 → 直接测 → 通过再保存，顺序反过来也成立。
- 新增 Cloudflare 判据：`403` 且 body 含 `error code: 1010` 时提示「该网关按 UA 指纹封禁，需本地透传代理」，
  不再误报成鉴权失败。

### 本机实测（草稿覆盖，2026-11-15）

- 草稿传 `llm.model = no-such-model-xyz`：`models` 步标 `[draft]`，`chat` 步返回
  `[draft] HTTP 404 Model not exist` —— 证明测试用的是草稿而不是已存值；
- 草稿与 `profile .env` 同值时 detail 仍显示 `[profile-env]`（无变化就不标 draft），避免误导；
- 页面实点：把 `model.model` 改成 `deepseek-v4.1-flash-fast` 后测试 → `[draft] … configured model missing`
  + `chat 404 model_not_found`；保存 → revision `0 → 1`、提示「已保存」，profile patch 里**只**改了
  `model.model` 这一行（其余字段原样），随后该行重启（已知的 volatile 问题）。

### 本机实测（M2 第一段，2026-11-15）

- 页面：`表单状态 ready · 可写 是 · 修订号 1`，输入框值 `E:\FXS\Data\Hindsight`，提示「已保存」；
- 文件：profile patch 里出现上表的 config 段；
- 状态卡同时仍在 `可用`（五服务 ✓ · 831 事实）。

### 本机实测（四步测试，2026-11-15）

配置页点「测试全部连接」后逐行渲染，四步全部通过：

| 步骤 | detail | 耗时 |
| --- | --- | --- |
| model list | `[profile-env] 182 model(s) … · configured model present` | 102ms |
| chat completion | `[profile-env] content 35 chars · reasoning tokens 0 · reasoning_effort=none required` | 662ms |
| embeddings | `[profile-env] dimension 1024 · model qwen3.7-text-embedding-flash` | 66ms |
| rerank | `1 result(s) · top index 0 score 0.36294258686165015` | 245ms |

`reasoning_effort=none required` 是探测结果，不是配置里抄来的：该端点拒绝 `off`、`none` 才出内容。
同一天三次运行，thinking token 分别是 32 / 25 / 0 —— 「思考吞 token」是概率性的，所以探针要真重试。

## 0.8.0 — 未发布（详情页与配置页改版）

按 `docs-private/research/2026-11-16-详情页与配置页改版调研与方案.md` 实机取证后重排两个面，
对齐 `dsh-ops@0.5.5` 的页面语言：一张卡一件事、头部「标题 · 时间 · 右侧动作」、灰底正文、
`dt/dd` 事实列、一句话 lead + 一句脚注、动作只有「行内链接 / 28px 小按钮 / 实心保存」三档。

### 详情页：三张卡

- **Hindsight 运行状态**：lead 一句话（7 条优先级规则：查不到 → 上游未装 → 有服务未启动 →
  外部进程掉线 → 配置漂移 → 数据读不到 → 全好）+ 事实列（上游插件 / 契约 / 五个进程各一行 /
  数据层 / 配置生效）+ 脚注。
- **部署前置**：lead 说出哪几项未就绪，事实列六行，未就绪项的 `hint` 附在该行值后。
- **待处理操作**：只在 `failed > 0` 或 `pending + running > 0` 时出现；含最近三条失败与重试链接。
- 删除：`故障/降级/可用` 徽章、`①②③④` 层号、`✓✗!·…` 状态标记、卡片底部「重新探测」、
  五个进程各带一个描边按钮、一行塞五个进程结论。
- 新增：状态词（在跑 / 未启动 / 未安装 / 不一致 / 未检测 / 未知）、行内 `.hs-link`、
  忙时秒计时、`disabled=false` 的行整段不渲染。
- 修：`lastLine()` 的行切分正则写成 `\\r?\\n`（匹配字面反斜杠），导致进度行永远是整段；
  字段 id 的点号替换同样失效（`/\\./g`），无视觉影响但语义不对。

### 配置页：五张卡 + 动作条

- **会话（LLM）6+2 字段 / 向量化 3 / 重排序 3 / 服务与目录 6 / 密钥 3**，一组一张卡；
  卡头标题 13px/600 + hint 在**标题下方**（不再右对齐挤标题），折叠箭头换成 12px SVG。
- 字段改**一行一项**：label → 34px **全宽** input → hint；项间 `.5px` 分隔线；
  布尔项独占一行（`.hs-choice`），不再与文本输入挤两列网格。
- 动作分两层：实心「保存」（新增 `dirty` 条件，无改动时禁用）+ 文本「重置」；
  「应用到服务 / 测试全部连接 / 在侧边打开记忆控制台」降为一行文本链接。
- 删除 `表单状态 / 可写 / 修订号` 三行内部元数据；不可写时整页一句说明。
- 密钥独立成卡：只写 daemon 的 `profile .env`，保存按钮与输入框同屏；不再散在各组里。
- 「连通性测试」结果是独立卡（`lead` + `facts`），不再混在字段之间；Star 降到页脚。
- 无障碍：schema path 从 `label[title]` 移到控件 `title`，否则读屏把 `model.preset` 当字段名。

### 宿主半：前置检查中文化

`prerequisites()` 的 6 条 `detail` / `hint` 由英文改中文（`未安装（~/.pg0/installation 为空）`、
`首次启动会下载并解包 PostgreSQL 18（约 162 MB）。`、`.env` 缺失与缺 key 两种说法分开、
`:9539 空闲`、`可用 114.6 GB`）。只改字符串，字段名不变。

### 门禁变更

- `check-client.mjs`：`detail.section` 在**被禁用的行**上必须返回 `null`（原断言要求它渲染）。
  依据是 `dsh-ops` 的同一条规则（`detail.js:116-118`）：关掉的插件不该画一张灰卡让人当故障读。
- `check-service.mjs`：`config.detail` 的存在性断言从 `includes('does not exist')` 改为
  `includes('.env')`，跟随中文化。

### 本机实测（2026-11-16，`inst-x50w50zv`）

- 详情页：2 张卡（`Hindsight 运行状态` + `部署前置`），`待处理操作` 因 0 失败不出现；
  lead 为「上游记忆插件未安装，本页只检查部署前置。」；五个进程各一行，`启动` 为下划线链接；
  数据层「查询失败（fetch failed）」是页面上唯一用 error 色的文字。
- 部署前置：六行全中文，lead「PostgreSQL、密钥未就绪，起服务前先补。」，
  脚注「首次启动会下载并解包 PostgreSQL 18（约 162 MB），大约要等 40 秒。」。
- 配置页：5 张卡 + 动作条；`保存` 无改动时禁用；`与 daemon 的 .env 有 1 处不一致：提供方 页面=openai / daemon=—`；
  字段全宽 34px、项间分隔线、label 无障碍名为中文。
- 门禁：`npm run check` 四门全绿（manifest / client / service / docs）。

## 0.8.1 — 未发布（配置项标准收敛）

按维护者口径把配置页的每一项统一成 **名称 → 描述 → 配置项**：

- **窄控件放右侧**（开关 16px、数字/短枚举/协议 190px），**宽控件放名称与描述下方整行**
  （API 地址、存储根、模型 ID、密钥）。判据是「读的人要不要比对」：一眼读完的值贴名称，
  要横向读完的值占整行——半宽字段正是 base URL 被截断的地方。
- **模型卡主面只留三项**：API 地址 · API 协议 · 模型 ID。思考强度、严格 schema、JSON 模式、
  批大小、厂商预设名收进各组「高级」折叠区，默认收起。
- **API 协议锁定**：会话与向量化显示 `openai`、重排显示 `cohere`，`readOnly + disabled`。
  这是引擎契约（`applyWrites()` 里 `HINDSIGHT_API_EMBEDDINGS_PROVIDER` 本就硬编码 `openai`），
  不是可选偏好，所以不给下拉框。保存时 `model.provider` 为空仍写 `openai`，避免 daemon
  退回一个不说这条线协议的 provider。
- **空值 = 引擎默认**：API 地址与模型 ID 的 placeholder 写「留空 = 引擎默认（OpenAI 官方端点）」
  「留空 = 引擎默认模型」，不留一个看起来没填完的空框。
- **每个配置项都有描述**：`GROUPS` 里 45 个键逐个核对无缺失（此前 7 项只有名称）。
- 顺带：`label[title]` 改成控件 `title`，读屏不再把 `model.preset` 当字段名。

## 0.8.2 — 未发布（一张卡一套模型配置）

按维护者给定的清单重排配置页，取消上一版的「高级」折叠：

- **会话（LLM）7 项**：API 地址 · API 协议 · 模型 ID · 思考强度（默认 off）· API KEY · 严格 schema · JSON 模式
- **向量化（Embedding）5 项**：API 地址 · API 协议 · 模型 ID（推荐维度 1024）· API KEY · 嵌入批大小
- **重排序（Rerank）5 项**：重排模式 · API 地址 · API 协议 · 模型 ID · API KEY
- **服务与目录 6 项**：服务端口 · 启动时预热 · 启动策略 · 服务 profile · 引擎版本 · 存储根
- **API KEY 回到各自卡内**：一行输入 + 行内「保存密钥」，只写这一组（`POST /hindsight/credentials`），
  不再有独立的「密钥」卡——密钥跟着模型走，也省掉「按钮离输入框三张卡远」的老问题。
- **布尔项改为开关**：严格 schema / JSON 模式 / 启动时预热用 `.hs-switch`（32×18 滑块），
  与窄控件那一列右对齐。
- **`model.preset` 从页面移除**：厂商预设名属于引擎内部映射，不是使用者要选的东西（字段仍在 schema 里，
  不在页面改动，保存时也不写）。
- **思考强度默认 off**：空值 placeholder 显示「off（默认）」，不再是一个看不出默认值的空框。
- 移除：`.hs-advanced*` CSS、`AdvancedSection` 组件、独立密钥卡、`config.advanced` 等 3 个死键。

## 0.8.3 — 未发布（基础配置置顶，模型卡默认收起）

- 新增**基础配置**卡并置顶，不可折叠：服务端口 · 服务 profile · 启动时预热服务。
  `FormPanel` 增加 `fixed` 分支（无箭头、无 `aria-expanded`、正文恒显）。
- **三张模型卡默认收起**（此前 LLM 卡默认展开）。四张全展开的页面只看得见第一张，
  收起后一屏能看到全部卡头，直接挑要做的那张。
- 原「服务与目录」拆解：能连上 daemon 的三项进基础配置，`启动策略 · 引擎版本 · 存储根`
  进新的**其它配置**卡（同样默认收起）。
- 字典：删 `g.service` / `g.service.hint`，增 `g.base` / `g.other` 及其 hint。

## 0.8.4 — 未发布（存储根真正生效）

### 存储根从「只保存」变成真生效

`storage.root` 之前没有任何代码读它。现在它派生四个进程环境变量，由插件 spawn daemon 时注入：

| 变量 | 指向 | 谁读 |
| --- | --- | --- |
| `PG0_HOME` | `<root>/pg0` | pg0 0.16+（数据库实例本身） |
| `PG0_INSTALLATION_DIR` | `<root>/pg0-installation` | pg0 0.16+（解包后的 PostgreSQL 二进制） |
| `UV_CACHE_DIR` | `<root>/uv-cache` | uv（引擎与包缓存） |
| `UV_PYTHON_INSTALL_DIR` | `<root>/uv-python` | uv（下载的 Python） |

**默认根改为 `<文档目录>/Hindsight`**（`C:\Users\<user>\Documents\Hindsight`；OneDrive 重定向的
profile 用 `OneDrive\Documents\Hindsight`）。留空即用这个默认，不再是 `~/.pg0`。
页面 placeholder 显示实际默认值，路径分隔符统一为平台原生那一个。

`prerequisites()` 的三行跟着走：PostgreSQL 检查 `<root>/pg0-installation`，引擎缓存显示
`<root>/uv-cache`，磁盘检查 `<root>` 所在卷（目录还不存在时回落到 home 卷，不报「读不到」）。

`GET /hindsight/effective` 新增 `storage`：`{root, defaultRoot, configured, pgInstall, uvCache}`。

### 其余界面改动

- **布尔项改用宿主原生 `Switch`**（`@deepseek-ai/dsh-client-ui-primitives`，与 dsh-ops 同一控件）。
  `dsh.client.inject` 增加该包；模块不可达时回落到 `input[type=checkbox].hs-switch`，不抛错。
- **「保存密钥」按钮回到输入框右侧**：`.hs-input` 的 `width:100%` 在 flex 行里会把按钮挤到下一行
  （此前就是这个 bug），密钥行改成 `flex:1 1 auto; width:auto; min-width:0`。
- **存储根输入框加「选择...」按钮**：照 `dsh-win-pwsh7` 的做法——隐藏的 `input[webkitdirectory]` +
  宿主 `__DSH_HOST_PATHS__.pathFor(file)` 取真实路径后去掉文件名。空目录、普通浏览器（无该 API）
  各自给一句可操作的提示，不静默失败。
- 三张模型卡标题加后缀：`会话（LLM）模型配置` / `向量化（Embedding）模型配置` / `重排序（Rerank）模型配置`。

### 门禁变更

- `check-manifest`：`client.js` 允许 `require` 在 `dsh.client.inject` 里声明过的 `@deepseek-ai/*`，
  未声明的仍然失败。
- `check-client`：`require` stub 对声明过的包返回空对象（于是走回落分支），未声明的照旧失败。

### 本机实测（2026-11-16，`inst-x50w50zv`）

- `storage.root = E:\\FXS\\Data\\Hindsight`，`daemon start` 之后：`E:\FXS\Data\Hindsight\uv-cache`
  出现并涨到 **1.8 GB**（`archive-v0` / `interpreter-v4` / `wheels-v6` 等），日志里的包路径
  也变成 `E:\FXS\Data\Hindsight\uv-cache\archive-v0\…\hindsight_api\main.py`；
  `~/.pg0` **没有被创建**（没有回落到默认位置）。
- 该次启动最终失败，原因是 `ValueError: LLM API key is required`——缺密钥，与存储根无关；
  因此 `pg0/` 与 `pg0-installation/` 尚未真正出现，PG 侧的迁移等填上密钥后再验。
- 页面：`placeholder="留空 = C:\Users\FXS\Documents\Hindsight"`、`button "选择..."` 与输入框同行、
  `role=switch` 元素数为 1（原生开关）、三张模型卡标题带「模型配置」且默认收起。

## 0.8.5 — 未发布（基础配置收窄，profile 默认改为 dsh-hindsight）

- **基础配置只留两项**：存储根目录 · 启动时预热服务。服务端口、服务 profile 移到「其它配置」
  （与启动策略、引擎版本同级）——基础配置只回答「数据放哪、开机要不要预热」。
- **服务 profile 默认 `dsh-hindsight`**（原 `coding-agent`），字段 placeholder 直接显示这个默认。
- **`service.profile` 从此真的生效**：此前五处调用各自读 `coding-agent.json` 的 `daemonProfile`，
  页面上的 `service.profile` 没有任何消费方。现在统一走 `resolveProfile()`——
  patch 里的 `service.profile` → 官方插件的 `daemonProfile` → `dsh-hindsight`，
  于是页面写的 `.env` 路径与 CLI 收到的 `-p` 不可能不一致。
- 影响：profile 名一变，`~/.hindsight/profiles/dsh-hindsight.env` 是新文件，密钥要重填一次
  （旧 `coding-agent.env` 不会被读）。patch 里已有非空 `service.profile` 的实例不受影响。

## 0.8.6 — 未发布（嵌入批大小的默认值与显示）

- **默认批大小 = 20**：`applyWrites()` 在字段为空或 0 时写 `20`（此前写「不设置」，于是 daemon 用
  引擎默认 100，百炼端点直接 400）。20 是百炼上限、OpenAI 也接受，是不会错的取值。
- **数字字段不再显示 `0`**：`0` 在这套 schema 里表示「未设置」，但页面上看起来像「等于零」。
  现在空值渲染成空框，默认值写进 placeholder（批大小 `20`、profile `dsh-hindsight`）。
- 描述改为「留空用 20（最小的厂商上限，谁都不会 400）；百炼上限 20、OpenAI 100」。

## 0.8.7 — 未发布（服务端口真正生效）

`service.apiPort` 之前和 `storage.root` 是同一类毛病：页面写着 9539，`applyWrites()` 不写它，
`contractLayer()` 也不读它，于是契约层与所有探针都用了内置默认 9077——页面上的数字系统里没人用。

- `applyWrites()` 写 `HINDSIGHT_API_PORT`（值来自 `service.apiPort`）。
- `contractLayer()` 的端口来源改为 **patch → `coding-agent.json` → `.env` → 默认**，
  与页面显示的值同源；`mismatched` 改为「三个已知来源里存在两个不同值」，不再只比 json 与 env。
- 离线验证：沙箱 patch 设 9539 → `applyConfig` 写入 `HINDSIGHT_API_PORT=9539`，
  前置端口行变成 `:9539 空闲`（此前是 `:9077 空闲`）。

仍未接的同类字段：`service.startMode`（无消费方）。`service.embedVersion` 已生效（拼进
`hindsight-embed@<version>`）。

## 0.8.8 — 未发布（状态区合并为一个运维面板）

三张状态卡（运行状态 / 部署前置 / 待处理操作）合并为**一张卡、四个分区**：

| 分区 | 内容 | 规则 |
| --- | --- | --- |
| 服务 | 汇总 `2/5 在跑 · 契约 :9539`，下面只列没在跑的行 | 每行给 `启动` 与 `停止` 两个链接 |
| 组件 | 引擎（版本 + 已缓存/未缓存）、PostgreSQL（版本或未安装） | 两项全列，它们是「有没有装」而不是「好不好」 |
| 部署 | 汇总 `2/5 就绪 · 3 未启用`，只列 `missing/warn/down` | `idle`（端口空闲、缓存未建）是首次启动前的正常态，不占行 |
| 数据 | 数据层 + 配置生效 | — |

- **待处理操作**并入同一张卡的「数据」分区下方（`failed > 0` 或排队时才出现）。
- **卡底动作**：`启动全部 · 停止全部 · 打开记忆控制台`。全局启停只作用于 `managed === 'cli'` 的服务，
  **串行**执行（首次启动要下载 PG 与引擎，并行会抢同一份缓存），外部进程跳过。
- **`act()` 改为返回 Promise**，`actAll()` 按序 await，job 结束自动刷新。
- **紧凑排版**：分区头左右两端（名称 + 汇总），事实列在宽屏用
  `grid-template-columns: repeat(auto-fill, minmax(300px,1fr))` 自动两列。
- 配置页删除 `service.startMode`（无消费方）与 `service.embedVersion`（移到状态区「组件」）。

### 顺带修：默认存储根取系统的「文档」目录

`documentsDir()` 原来只看 `%USERPROFILE%\Documents`，而本机该目录是空的、真正的文档在
`D:\FXS\Home\Documents`（注册表 `User Shell Folders` 的 `Personal` 值）。改为**先读注册表**，
展开 `%VAR%` 并确认目录存在才采用；读不到才回落到 profile 相对路径。

本机验证：`effectiveConfig().storage.defaultRoot = D:\\FXS\\Home\\Documents\\Hindsight`。

`prerequisites()` 新增 `engine` 行（7 行），`check-service` 的断言同步。

## 0.8.9 — 未发布（六个服务 + 两个组件）

状态区的两类清单按维护者口径定死：

**服务（6）** —— 顺序即页面顺序：记忆控制台 · 控制中心 · 控制面 · daemon · LLM 代理 · Rerank 代理。
`ui` 组在 19539 上同时提供控制台页面与控制面 API，现在拆成两行分别探：`/dashboard` 与 `/api/health`——
404 在页面、200 在 API 是真实状态，值得看见。两行的启停走同一个 CLI 组（`ui`）。

**组件（2）** —— Hindsight 引擎、PostgreSQL。它们有版本、有安装位置，后续的安装/更新/卸载都落在这两行。

本机验证（代码层，实例未重启）：

```
services: console(down,cli) control(down,cli) plane(down,cli) daemon(down,cli) llm(ok,external) rerank(ok,external)
components: postgres=missing [未安装（D:\FXS\Home\Documents\Hindsight\pg0-installation 为空）]
            engine=idle   [默认版本（未缓存）]
deploy:     uv=ok config=missing port=idle cache=idle disk=ok
```

PostgreSQL 的路径已是 `D:\FXS\Home\Documents\…`，文档目录重定向的修复在这里也生效了。

## 0.8.10 — 未发布（组件可运维：安装 / 卸载 / 启停 / 可更新）

### 服务行：一个按钮

`启动` 与 `停止` 合并成一个：在跑显示「停止」，没跑显示「启动」。一行永远只给一个下一刻能做的动作。

### 组件：两列块，每块两行

```
Hindsight引擎：未检测到 【安装】              PostgreSQL：未检测到 【安装】
Hindsight引擎路径：                          PostgreSQL 路径：
```

装好之后：

```
Hindsight引擎：可用（1.2.1 可更新）【卸载】【启动/停止】    PostgreSQL：可用（18.1.0）【卸载】【启动/停止】
Hindsight引擎路径：…\uv-cache                              PostgreSQL 路径：…\pg0-installation
```

### 新增 `GET/POST /hindsight/components`

`componentState()` 回答四件事，全部是文件系统事实：

| 字段 | 来源 |
| --- | --- |
| `installed` | 引擎：`uv-cache/archive-v0/*/Lib/site-packages/hindsight_api/version.py`；PG：`pg0-installation/<ver>/` |
| `version` | 引擎读 `__version__`；PG 取目录名 |
| `latest` | 引擎查 `https://pypi.org/pypi/hindsight-embed/json`；查不到就是 `undefined`（页面显示「未检测到」，绝不冒充「已是最新」） |
| `path` | 存储根下 `uv-cache` / `pg0-installation` |

`POST {target, action, job}` 的四种动作：

- **install**：跑一次 `daemon start`。这一个动词就是「把引擎和 PG 都装进配置的目录」——uv 先把引擎拉进
  `<root>/uv-cache`，pg0 再把 PostgreSQL 解包到 `<root>/pg0-installation`。
- **uninstall**：只删该组件自己的目录（删 PG 不带走引擎缓存，反之亦然）。
- **start / stop**：引擎 → daemon 的启停；PostgreSQL → `pg_ctl start|stop -D <root>/pg0/instances/<profile>/data`。

作业化（`job: true`）：首次安装是两分钟级的下载，页面照常打印最新一行。

本机验证：`componentState()` 返回
`engine{installed:false, latest:"1.2.1", path:"D:\FXS\Home\Documents\Hindsight\uv-cache"}`、
`postgres{installed:false, path:"D:\FXS\Home\Documents\Hindsight\pg0-installation"}`——
`latest` 是真去 PyPI 查到的。

## 0.8.11 — 未发布（组件加「Hindsight插件」）

组件从 2 个变 3 个，顺序：**Hindsight插件 · Hindsight引擎 · PostgreSQL**。

```
Hindsight插件：未检测到 · 由「插件」页安装        Hindsight引擎：未检测到 【安装】
Hindsight插件路径：<profile>/node_modules/@vectorize-io/…    Hindsight引擎路径：…\uv-cache
```

- **Hindsight插件**的数据来自 `pluginLayer()`：`installed`（`node_modules` 里有它的 `package.json`）、
  `mounted`（profile 的 `dsh.profile.bundles` 含它）、`version`。三种状态分开说：`未检测到` /
  `可用` / `未挂载`——装了但没挂载的插件不加载任何功能，那和「没装」不是一回事。
- 这一行**不给安装/卸载按钮**：上游插件由 DSH 插件管理器安装，本插件的设计边界就是「不手写
  `package.json` 与 `dsh.profile.bundles`」。未安装时在路径后直接写「由「插件」页安装」。

### 修：detail section 整个崩掉

`ComponentGrid` 里用了 `t(...)` 却没有从 props 接收它，抛 `ReferenceError: t is not defined`，
宿主把整个 `plugins.detail.section` 判为崩溃（控制台：`slot entry crashed in 'plugins.detail.section'`）。
现在 `t` 由调用方传入，并在组件内退化为 `props.t ?? ((key) => key)`——缺翻译器时显示键名，不整段消失。

### 本机实测（`inst-x50w50zv`）

```
服务   2/6 在跑 · :9539
组件   引擎 1.2.1 · PostgreSQL 未安装
部署   3/5 就绪 · 1 未启用

Hindsight引擎：未检测到 安装
Hindsight引擎路径：D:\FXS\Home\Documents\Hindsight\uv-cache
PostgreSQL：未检测到 安装
PostgreSQL 路径：D:\FXS\Home\Documents\Hindsight\pg0-installation
两列宽度：441px 441px
```

## 0.8.12 — 未发布（Hindsight插件作为第三个组件）

组件顺序定为 **Hindsight引擎 · PostgreSQL · Hindsight插件**，插件放最后。

**插件这一行没有路径**，按维护者口径只显示版本与动作：

```
Hindsight引擎：未检测到 【安装】        PostgreSQL：未检测到 【安装】        Hindsight插件：未检测到 【安装】
Hindsight引擎路径：…\uv-cache          PostgreSQL 路径：…\pg0-installation
```

装好后：

```
Hindsight引擎：可用（1.2.1 可更新）…    PostgreSQL：可用（18.1.0）…    Hindsight插件：可用（0.8.7 可更新）【卸载】
```

- 版本取自 profile 的 `node_modules/@vectorize-io/hindsight-coding-agents/package.json`；
  `latest` 查 npm registry（`/@vectorize-io/hindsight-coding-agents/latest`）——本机实测拿到 `0.8.7`。
- **安装/卸载走宿主的插件管理器**：`ctx.get('remote.pluginManager')` 的 `installBundle(spec, {})`，
  卸载用 `removeBundle` / `uninstallBundle` / `uninstall` 中存在的那个（不同版本叫法不同）。
  本页面仍然不碰 `package.json` 与 `dsh.profile.bundles`。
- 宿主没暴露管理器时，动作按钮不渲染；点了也只会得到一句「当前宿主没有暴露插件管理器」。
- `mounted` 也报出来：装了但没挂载的插件不加载任何功能，那与「没装」是两个状态。

顺带修：`ComponentGrid` 的括号层级写错导致 `client.js` 不解析（检查器直接报 `missing )`）。

## 0.8.13 — 未发布（「可更新」可点，插件行不再占路径行）

- **「可更新」是一个真动作**：插件 → `pluginAct('install')`（走插件管理器重装到 registry 的最新版）；
  引擎 → `componentAct('engine','install')`（走 daemon start 拉取想要的版本）。此前插件的
  「可更新」调的是 `componentAction('plugin', …)`，而宿主半没有 `plugin` 分支，点了只会得到
  `unknown-component`。
- **没有路径的组件不再渲染空的路径行**：`path === undefined` 时整行不渲染（原来是渲染一个空
  `div`，白占 20px 行高）。Hindsight插件因此只有一行：状态 + 版本(可更新) + 安装/卸载。

## 0.8.14 — 未发布（插件行去路径、插件管理器接上）

- **插件行不再拼接路径**：此前 `item.path` 已是 `undefined`，页面却把它和一句提示拼在一起，
  渲染出 `Hindsight插件 路径：undefined · 由「插件」页安装`。现在插件的 `path` 直接就是
  `undefined`，`ComponentGrid` 对无路径的组件**整行不渲染**。
- **接上插件管理器**：`ctx.get('remote.pluginManager')` 是错的写法——点号属性会被 trace，只有注入
  该服务的上下文才能读。改成 dsh-ops 的同款：`inject: ['slots','locale','remote']` +
  `ctx.get('remote').pluginManager`。此前 `props.plugins` 恒为 `undefined`，插件行的安装/卸载
  按钮根本不渲染。
- `check-client` 的 inject 断言加上 `remote`，防止这个接缝被悄悄摘掉。

## 0.8.15 — 未发布（修复：整个插件卡在 loading，两个页面同时消失）

症状（控制台）：`web boot: warning: 1 entry did not activate` + `dsh-hindsight-studio: loading`，
随后二级配置页点不进去、一级详情页的状态区也不渲染。

根因：上一版为了拿插件管理器，把 `remote` 加进了 `inject`。这个 profile 的 `remote` 服务不满足
注入条件，cordis 就一直等依赖，`apply` 永远不执行 → 两个 slot 都没注册 → 两个页面同时空白。

修法：**把 `remote` 从 inject 里摘掉**，回到 `['slots','locale']`。插件的安装/卸载本来就已改成走
宿主端点（`POST /hindsight/components`），client 半不再需要那个服务；同时删掉 `pluginAct`、
`props.plugins` 传参与相关注释，`check-client` 的 inject 断言也回到两个服务。

教训（值得记住）：`inject` 里多写一个本环境不存在的服务，代价不是「那个功能不可用」，而是**整个插件
不激活**。

## 0.8.16 — 未发布（修复：服务列表少了两个，安装进度只剩一个红字前缀）

现场（两张截图，同一台机器、06:12 与 06:14）：服务区写着「2/6 在跑」，下面只列了四条，而且四条全是
「未启动」；组件区表头写「引擎 1.2.1」，下一行却写「Hindsight引擎：未检测到」；点了引擎「安装」之后，
面板底部只剩一行红字 `engine install:`，括号后面什么都没有。

三个独立的缺陷，一个共同点：面板把「已经发生的事」写成了「另一件事」。

1. **服务列表过滤掉了在跑的那两个**。`serviceRows` 原本取 `state !== 'ok'`，于是 LLM 代理与 Rerank 代理
   一旦在跑就从列表里消失——而表头的 2/6 正是它们。改成**列出宿主报告的全部六个服务**：表头与列表此后
   不可能互相矛盾，在跑的两个也能看见（外部进程那两条本来就没有按钮，收不收起都没有信息量）。
2. **组件表头用了前置检查的字段**。表头拼的是 `prerequisites()` 的 `detail`，引擎那行是
   `1.2.1（未缓存）`，去掉括号后剩 `1.2.1`，读起来像一个已装版本。改成**直接复述组件网格**（名称 + 状态词
   + 有版本才带版本），两处此后同源。
3. **安装进度是空的，还用了错误色**。两层原因：① 宿主 `spawn` 的 Python 子进程 stdout 被块缓冲，首次安装
   前一两分钟一个字都不吐，`lastLine()` 返回空串，于是只剩 `engine install:` 这个前缀；② 进度行复用了
   `.hs-error`，进行中的等待被画成故障。
   - 宿主：`serviceSpawn()` 给子进程显式加 `PYTHONUNBUFFERED=1`、`PYTHONIOENCODING=utf-8`，并且先复制
     env（此前 `daemon` 之外的组直接用 `process.env`，往里写会把这两个键漏给之后所有子进程）。
   - 客户端：进度行改成结构化 `{tone, label, detail}`；进行中用 `.hs-foot`，无输出时显示
     「`组件名 · Ns · 首次安装要下载引擎与 PostgreSQL，可能数分钟`」，有输出时显示最后一行；只有**收尾失败**
     才是 `.hs-error`。`lastLine()` 同时把 `\r` 也算换行——下载器用回车重画一行，只按 `\n` 切会把整段进度条
     粘成一条。
   - 顺带：`run()` 不再清空进度行（它会在动作结束时被自己调用，两分钟的安装结果刚出现就被自己擦掉）。
4. **数据层在 daemon 未启动时不再报「查询失败（fetch failed）」**：没有 daemon 就没有可问的对象，这是
   「未探测」，不是「失败」。新增 `st.dataOffline`，daemon 不在跑时用它。

门：四套离线门全绿；`node --check` 两半通过。教训：**面板里每一条「状态」都必须和它下面那几行同源**，
一旦表头走前置检查、行体走组件端点，同一件事就会用两种口径说话。

## 0.8.17 — 未发布（服务行的写法：状态用「已启用」，端口变成可点的网址）

服务行改成维护者给的两种形态之一：

```
记忆控制台：未启动：19539 [启动/停止]        控制中心：未启动：7878 [启动/停止]
记忆控制台：已启用（网址）：19539 [启动/停止]  控制中心：已启用：7878 [启动/停止]
```

- `word.ok` 从「在跑」改为「已启用」：这一列是服务的启用状态，不是进程在动的描述。该键只被服务行使用，
  部署区不受影响。
- 状态词与端口之间从 ` · ` 改成 `：`，与名称后的冒号同一套标点，一行读下来是「名称：状态：端口」。
- 端口在服务真的跑起来时变成可点文字，点开 `http://127.0.0.1:<port><page>` 到外部浏览器
  （`记忆控制台` 走 `/dashboard`，`控制中心` 走 `/`）；daemon / 控制面 / 两个代理只提供 API，没有可看的
  页面，端口保持纯文本。悬停提示「点击可在外部浏览器打开」，否则一行裸端口没人会去试。
- 启动/停止仍是**一个**按钮：未启动时写「启动」，已启用时写「停止」——同一行不会同时给出两个动作。

## 0.8.18 — 未发布（服务全列出来了，安装失败说人话）

现场（06:24 截图）：六个服务都在了，但底部红字只有「Hindsight引擎 · 退出码 1」；组件表头变成
「Hindsight引擎 未检测到 · PostgreSQL 未检测到 · Hindsight插件 未检测到」，比它下面那三行还长。

**退出码 1 的真相**（日志 `~/.hindsight/profiles/dsh-hindsight.log` 尾部反复刷同一段）：

```
raise ValueError("LLM API key is required. Set HINDSIGHT_API_LLM_API_KEY environment variable.")
```

引擎装好了（`uv-cache` 已 1.8 GB），PostgreSQL 一个字节都没解包——`daemon start` 在配置校验这一步就死了，
根本没走到 pg0。而面板只报了退出码，什么都没说。

四处改动：

1. **失败行带上 CLI 的最后一句话**：`退出码 1 · <最后一行>`。只报码等于让用户去翻日志。
2. **安装前先查密钥**：`componentAction('engine'|'postgres','install')` 在 `daemon start` 之前调
   `missingApiKeys()`，缺键直接返回 `{error:'missing-api-key', keys:[…]}`，客户端翻成
   「先填密钥：… 还没写进 .env，daemon 起不来 —— 去配置页填入并「应用到服务」，再回来安装。」
   装上再崩等于白花两分钟和 1.8 GB 下载。
3. **组件表头回到速记**：三项全缺时写「3 项均未安装」，否则逐项显示版本（无版本才退回状态词）。
   表头不该比它引出的小节更长。
4. **服务表头「在跑」改为「已启用」**，与行内的状态词同一套说法。

门：四套离线门全绿。教训：**兜底文案要带现场**——`退出码 N` 是给机器看的，人要看的是子进程最后说了什么。

## 0.8.19 — 未发布（修复：界面上露出 `missing-api-key` 这个码）

上一版的缺键预检生效了（宿主重启后确实拒绝了安装），但底部写的是「Hindsight引擎 · missing-api-key」——
一句机器码，等于把日志里的 `ValueError` 换成了另一个需要翻译的东西。

根因：**拒绝走的是 job 通道，不是 POST 的返回**。`POST /hindsight/components` 立刻返回 `{ok:true, jobId}`，
真正的结论在 job 记录里；客户端只在 POST 返回处做了「码→句子」的翻译，job 收尾那一支还在直接打印
`job.error`。两处都补上：

- 宿主 `componentActionJob()` 把 `result.keys` 一并写进 job 记录（拒绝时它带着缺哪几个键）。
- 客户端抽出 `outcome(t, job, tail)`：成功写「完成」，`missing-api-key` 翻成
  「先填密钥：… 还没写进 .env，daemon 起不来 ……」，其余失败写「退出码 N · 子进程最后一行」。

同时补一条门（`check-service` 第 8 步）：空 home 下调 `componentAction('engine'|'postgres','install')`，
断言 `{ok:false, error:'missing-api-key', keys:[两个键名]}`——**安装必须在 spawn 之前被拒**，而不是下载完再崩。
`check-client` 早已断言八套字典的键集完全一致，所以新增的 `st.needKeys` 不会只出现在中文里。

## 0.8.20 — 未发布（安装前检查的是「全部模型配置」，不只是密钥）

维护者要求：**装引擎之前必须先配齐所有模型配置**，缺一项就不该让他开始。上一版只查了两个 API KEY，
而 `daemon start` 实际校验的是整套模型配置——地址或模型名缺一条，照样在下载完之后崩。

- 宿主新增 `CONFIG_GATE` / `configGate()`：LLM 查 `BASE_URL` / `MODEL` / `API_KEY`，向量化查同样三项，
  rerank 在 `HINDSIGHT_API_ENABLE_RERANKING=false` 之外要求 `COHERE_BASE_URL`。返回
  `{group, key}` 列表，只读存在性，绝不回落值。
- `componentAction('engine'|'postgres','install')` 改为调它，缺项返回
  `{error:'config-incomplete', missing:[…]}`；job 记录同步带上 `missing`。
- 客户端 `incompleteSentence()` 把六七个环境变量名**按卡片归组**成
  「会话（LLM）模型配置：模型ID、API KEY · 向量化模型配置：API 地址」，再由 `st.needConfig` 拼成一句话。
  一串裸环境变量名是墙，一张卡缺哪两格才是可执行的。
- 部署区的「密钥」行改用同一个 `configGate()`，因此行里列出的缺项与安装被拒时列出的是同一份——
  两处各写一套判据，迟早又说两种话。
- 状态区提示句改为「**安装引擎前必须完成所有模型配置。**」（中英同步；八套语言共享这两本字典）。

门：`check-service` 第 8 步同步改为断言 `config-incomplete`，并要求 `missing` 覆盖三张卡
（`llm` / `embedding` / `rerank`）且列出 `BASE_URL` / `MODEL` / `API_KEY` 三类键名。四套门全绿。

## 0.8.21 — 未发布（保存后的两条假信息，和两条诊断信息）

现场（06:33 配置页）：保存后写着「已写入 daemon 的 .env 并重启 · 5 项 · 重启 daemon 失败，新值要等它重启后
才生效」，下一行「与 daemon 的 .env 有 1 处不一致：嵌入批大小 页面=— / daemon=20」。两条都是死路：
前者不说为什么失败，后者永远不会消失。

1. **`页面=— / daemon=20` 是假的不一致**：写入端把空值或 `0` 变成默认的 20，而漂移判定拿原始 intent 去比，
   `0 ≠ 20` 于是每次都报一处不一致，用户无论点什么都不会消失。改成两侧都先把 `0` 读作空（空＝「别动」），
   不一致随之归零。`check-service` 补一条断言（`batchSize: 0` vs `'20'` 不算漂移）。
2. **重启失败要说原因**：`applyAndRestart` 的 `pick()` 原来只留 `ok/code/error`，把 `output` 丢了——而
   `output` 的最后一行为才是唯一能说明失败的一句话。现在带 `tail`。
3. **首次启动不该塞进 apply 的请求里**：daemon 第一次 start 要解包 PostgreSQL（162 MB），足以让一个 HTTP
   请求挂在那里。`applyAndRestart` 先看 `pg0-installation` 有没有东西，没有就返回
   `error:'postgres-missing'`，页面写「「PostgreSQL」还没安装 —— 到状态区点它那一行的「安装」」。
   装组件是组件网格的事，那里有进度条。
4. **embeddings 的 404 要带上它真正请求的 URL**：只写「这个 base 没有 /embeddings」看不出拼接结果；
   现在写 `POST https://…/api/v1/embeddings`，一眼能看出 `/api/v1` 后面并没有这个路由。

（rerank 那条 400 的提示本来就是对的：地址是厂商原生 rerank，body 是 Cohere 形状 —— 要么在前面挂 shim，
要么把 `rerank.mode` 切 `rrf`。）

门：写漂移归一化时 `check-service` 当场抓到我第一版的错（把 `0` 当默认值去比，空虚情况下成了新的假不一致），
按「同一侧规则也要用于另一侧」改掉。四套门全绿。

## 0.8.22 — 未发布（修复：密钥根本存不进去）

现场：「保存密钥」点了没反应，几条 API KEY 一直是空的。

根因：**客户端按钮调的是 `saveSecret`，文件里定义的是 `saveSecrets`**（多一个 s）。点一下 →
`ReferenceError: saveSecret is not defined`，一个请求都没发出去，界面当然什么都不变。证据在机器上：
`~/.hindsight/profiles/dsh-hindsight.env` 里 `HINDSIGHT_API_LLM_API_KEY` /
`…EMBEDDINGS_OPENAI_API_KEY` / `…RERANKER_COHERE_API_KEY` 三条**全都不存在**——不是写失败，是从没写过。

- 把定义改名为 `saveSecret`（一个目标一个键，单数本来就对）。
- 页面上的「几处不一致」原来自己算了一遍，`0` 与写入后的 `20` 被当成不一致——宿主侧上一版修了，
  页面这半边漏了。现在页面与宿主用同一条判据（空＝别动，`0`＝默认）。

新增的门（这一类 bug 靠渲染测试看不出来：卡片默认收起，折叠里的按钮根本不渲染）：

1. **静态**：`check-client` 扫源码里 `onClick/onChange/onToggle…` 处理函数的第一句调用，要求那个标识符
   在本文件里定义（`const` / `let` / `function`，以及 `const [a, setA] = useState()` 的解构）。
2. **动态**：带一个已就绪 form 渲染配置页，把树上所有 `onClick` / `onToggle` 真的点一遍。

**第一次写这两条门时它们没抓到那个 typo**——因为折叠的卡片不渲染，点了也没内容。静态检查才是这次的
有效门；已在改名前用「把 `saveSecret` 改成 `saveSecretzz`」验证过它确实会红。

## 0.8.23 — 未发布（配置只填四格，剩下的插件解决）

维护者的设计口径：**模型配置就是地址 / 协议 / 模型 ID / 密钥**，其余的（协议形状、批大小、要不要 shim、
要不要 rrf）不该由人决定。上一版把这些变成了操作步骤，等于让用户替插件解决它自己制造的问题。

**重排：插件自带 Cohere ↔ 厂商原生 的转换端点。**
Hindsight 的 `cohere` provider 发的是 Cohere 形状（`{query, documents, top_n}`），而厂商文档给的是原生形状
（`{input:{query,documents}, parameters:{top_n}}`），两者不可能同时为真。现在 Host 在环回口的临时端口起一个
适配器，`applyWrites` 写：

```
HINDSIGHT_API_RERANKER_COHERE_BASE_URL=http://127.0.0.1:<适配器端口>
HINDSIGHT_RERANK_UPSTREAM=<页面里填的厂商地址>
```

适配器先发原生 body，上游不认就**用原来的 Cohere body 再试一次**（所以本来就说 Cohere 的上游也走同一扇门），
响应统一翻回 `{results:[{index, relevance_score}]}`。人只需要填厂商文档里那个地址。

- 地址留空 → 自动 `rrf`（本地融合，不要模型）
- 地址是本机（`127.0.0.1` / `localhost`）→ 认定已有 Cohere shim，直接用它，不再套一层
- 适配器没起来 → 退回上一版行为（把地址原样写进去）

**向量化：地址形态由插件纠正。** 厂商文档给的是 SDK 根（`…/api/v1`），而 `/embeddings` 只存在于 OpenAI
兼容前缀（`…/compatible-mode/v1`）。`applyConfig` 先用页面上的地址探一次，不通就探它自己派生出来的两个前缀，
**探到哪个通就用哪个**，并把纠正后的值返回给页面写回输入框（页面上会多一句「向量化地址已自动改成 …」），
这样页面与 `.env` 立刻一致，下次保存记住的是能用的那个。工作正常的地址永远不被覆盖。

文案同步：重排卡的说明与提示改成「插件自动适配」，不再教人去挂 shim 或切 rrf。

门：四套离线门全绿。**未做**端到端验证——适配器需要重启实例后，用「填厂商原生地址」的配置实测一次
（当前配置指向 9019 本机 shim，按设计走的是直通分支）。

**补记（同一次改动内实测）**：适配器在有厂商原生地址的配置下确实工作——`POST http://127.0.0.1:3997/v2/rerank`
（Cohere body）返回

```
200 {"results":[{"index":0,"relevance_score":0.236932473676003},{"index":1,"relevance_score":0.04008859462732878}]}
```

厂商原生 400 被吃掉了，响应翻回了 Cohere 形状。

## 0.8.24 — 未发布（测试走适配器；不一致行不再误报）

上一版把适配器接上了，但页面上还留着两个假故障：

1. **连通性测试绕过了适配器**：它拿页面上的地址直接发 Cohere body，等于测了一条 daemon 永远不会走的路，
   于是照样报那个 400。现在测试按 `applyWrites` 的同一套规则选路：远端地址 → 直接调 `forwardRerank()`
   （与适配器同一段代码，不多一跳，未应用的草稿地址也能测）；本机地址 → 直连；地址留空 → `rrf`。
   通过时行首会标 `[adapter]`，一眼看出它走的是转换而不是直连。
2. **「重排接口地址 页面=vendor / daemon=127.0.0.1:3997」被当成不一致**：这恰恰是设计——页面保留厂商地址，
   daemon 用适配器。`EFFECTIVE_KEYS` 增加 `rerank.upstream`（读 `HINDSIGHT_RERANK_UPSTREAM`），
   宿主与页面的漂移判定都以它为准：**页面地址等于记录的 upstream 就不算漂移**，无论 daemon 那边的端口是什么。

教训：**加一层转换就要同时改所有「比较两侧」的地方**——测试、漂移、状态区各有一套，漏一处就多一条假告警。

## 0.8.25 — 未发布（修复：引擎明明装好了却显示「未检测到」）

现场：PostgreSQL 显示「可用（18.1.0）」、四步连通性全绿、daemon 日志里 `hindsight_api` 已经从
`uv-cache\archive-v0\KiMh04D1JSybaAMS\Lib\site-packages` 启动过——而组件区写着「Hindsight引擎：未检测到」。

根因：检测器只读 `hindsight_api/version.py`，**而 wheel 里没有这个文件**（实测只有 `__init__.py`）。
版本真实位置是 `site-packages/hindsight_api-1.2.1.dist-info/`。

- 新增 `detectEngineVersion(cacheDir)`，按可信度取版本：`hindsight_api-<ver>.dist-info` 目录名 →
  `version.py` 的 `__version__` → `__init__.py` 的 `__version__` → 有包无元数据时返回 `unknown`
  （**装了但版本未知，绝不说成「没装」**）。
- 部署区的「引擎」行改用同一个检测器。它原先判据是「`archive-v0` 里有任意一个目录」——一个只装了
  别的工具的缓存也会被算成引擎已就绪，于是组件区和部署区对同一件事有两种说法。
- 新增门：在沙箱里造出 `archive-v0/<hash>/Lib/site-packages/hindsight_api{,-1.2.1.dist-info}`，
  断言 `unknown` → `1.2.1`，并断言不存在的缓存返回 `undefined`。

教训：**「文件不存在」不等于「东西没装」**——判据要对着真实产物的布局取证，不能照着想象中的文件名写。

## 0.8.26 — 未发布（修复：面板底部印出 `undefined · undefined`）

现场：三个组件全部认出来了（引擎 1.2.1 / PostgreSQL 18.1.0 / 插件 0.8.7），四步连通性绿，但状态卡底部
写着 `undefined · undefined`。

根因：进度行按 `note.label + ' · ' + note.detail` 直接拼接，**任何一段缺失就把它印成字面量 `undefined`**。
DSH 的翻译器对缺失的键返回 `undefined`（不是回退到键名），所以缺一个键的效果不是「显示键名」而是「显示
undefined」。

- 渲染改成逐段检查：只拼非空段，整行为空就**不画这一行**；缺 label（忙碌态）时退回标题而不是空。
- `componentAct` 的标签、`serviceLabel` 都加了回退（`?? target` / `?? 宿主给的 label`）。

新增两条门，都验证过会红：

1. **字典键必须存在**：源码里每个 `t('…')` 的字面键都必须在字典里；三个**用字符串拼出来**的键族
   （`st.f.<服务 id>`、`st.pre.<前置 id>`、`st.comp.<组件>`）按宿主真实上报的 id 列表逐个核对。
   这一类恰恰是字面量扫不到的（`t('st.comp.' + target)`）。
2. **画出来的文本里不许出现 `undefined`**：把渲染树里所有字符串取出来断言。字典 miss 或不存在的值
   都表现为这个词。

教训：**缺一个键的失败方式是「印出 undefined」，不是「报错」**——所以门要断言「画出来的文本」，而不只是
「渲染没抛异常」。

## 0.8.27 — 未发布（网址可复制；「启动全部」名不副实；PostgreSQL 要不要单独启动）

三件事，最后一件其实是前两件事同一个根因。

**① 网址显示完整、点击复制。** 行格式按维护者给的样子定死：

```
控制中心  已启用（http://127.0.0.1:7878/）：7878  ［启动/停止］
记忆控制台 未启动：19077  ［启动］
```

括号里是完整地址，**点它复制**并回一句「已复制 …」；冒号后的端口**点它在外置浏览器打开**。
两个可点元素各做各的事：地址是用来粘贴的，端口是浏览器要的东西。剪贴板走异步 API，失败退到
textarea + `execCommand`（部分 Electron 上下文里只有这条路能用）。

**② 「启动全部」并没有启动全部** —— 根因不在按钮，在**探测用错了端口**。
`collectSnapshot()` 拿 `contract.apiPort`（页面上的意图值 9539）去探，而 `.env` 里是 9077，
于是 daemon 在 9077 上真的起来了、控制台在 19077、控制面也是 19077，页面却全报「未启动」。
`控制中心` 之所以显示已启用，只是因为它的 7878 是固定端口、不派生。

- `collectSnapshot()` / 数据层 / 前置检查的端口行，全部改成**用 `.env` 里的端口探**（`contract.envPort`），
  页面值只在「应用」之后才成为那个端口。
- 前置检查的端口行会同时说清两者：`:9539 是页面上填的值，还没「应用到服务」；现在守护进程用的是 :9077`。

**实测证据**（诊断时从本机直接探的端口）：

```
9077  -> 404        守护进程在这里（/health 返回 status=healthy, database=connected）
19077 -> 200        控制台/控制面（apiPort+10000）
7878  -> 200        控制中心
9020  -> 200        LLM 代理       9019 -> 200  Rerank 代理
9539 / 19539 -> ECONNREFUSED   页面当时探的就是这两个
```

整套东西其实一直在跑，页面只是拿着错误的端口在问。

**③ PostgreSQL 要不要单独启动：不要。** daemon 启动时由 pg0 一并拉起 PG；组件区那个「启动」
只在你想单独操作 PG 时才用。这条写进了面板脚注（中英同步），省得下次再问。

教训：**「状态」必须探「真的那个」，不能探「想让它是的那个」**——一旦两者不同，页面会把一堆正常运行
的进程报成未启动，而人只会怀疑按钮坏了。

## 0.8.28 — 未发布（两个「打开」都打不开：一个是死端口，一个缺令牌）

现场：面板 6/6 已启用、5/5 就绪、复制提示正常，但点开两个服务页分别是
`127.0.0.1:19539/dashboard` 拒绝连接、`127.0.0.1:7878` 显示「No access token yet」。

1. **记忆控制台用的是硬编码常量** `http://127.0.0.1:19539/dashboard`——`19539` 是 `9539+10000`，
   而 daemon 实际在 9077，控制台在 19077。删掉常量，改由 Host 现算。
2. **控制中心需要访问令牌**，而令牌是 CLI 打在 URL 上、本插件刻意从页面与日志里抹掉的东西
   （`redact()` 里那条 `?token=` 规则）。裸地址永远只能看到那句提示。

改法：新增 `GET /hindsight/open?id=<console|control>`，Host 侧 302：

- `console` → `http://127.0.0.1:<envPort+10000>/dashboard`
- `control` → `http://127.0.0.1:<cpPort>/?token=<~/.hindsight/control.token>`

**令牌只经过 Host 与浏览器，不经过页面**——面板拿不到它，日志也不会写它，而点开的人得到的是能用的页面。
页面上所有「打开」都改走这个跳转（行里的端口、底部「打开记忆控制台」、配置页的「在侧边打开记忆控制台」）。

同轮还核对了本机事实：`~/.hindsight/control.token` 存在（43 字符），`control.pid`/`control.log` 也在，
即控制中心确实由 CLI 以令牌模式托管。

### 0.8.28 补记 —— 渲染进程的 `window.open` 被宿主丢了

维护者反馈：端口点了没反应（19077 那页是他自己粘地址打开的）。也就是说 `window.open` 在这个渲染器里
**被 shell 的 window-open 处理丢弃**，点了既不打开也没有任何提示。

- 新增 `GET /hindsight/open?id=…&launch=1`：**由 Host 自己拉起系统默认浏览器**
  （win32 `cmd /c start`、macOS `open`、其它 `xdg-open`，全部 detached 且不回收）。
  响应只有 `{ok:true}`/`{ok:false}`——URL 里可能带控制中心令牌，绝不回传给页面。
- 行里的端口、「打开记忆控制台」都改走这条路；成功/失败都会写一行「已在外部浏览器打开 / 打开失败」，
  不再有「点了没反应」这种静默失败。
- 配置页那个「在侧边打开记忆控制台」保留 `openInSidebar`（它要的就是侧边栏，不是外部浏览器）。

顺手发现的第二个隐患：该链接此前 `setNote(<字符串>)`，而进度行已经改成对象渲染——被新加的防御式渲染
吞掉了（不报错也不显示）。一并改掉。

教训：**「点了没反应」也是一种失败要报出来**——渲染器的 `window.open` 会被宿主拦，凡是「打开」都必须
有回执，否则用户只能自己去复制地址。

## 0.8.29 — 未发布（去掉两个「打开记忆控制台」入口）

维护者要求删除 `【打开记忆控制台】`（状态卡底部）与 `【在侧边打开记忆控制台】`（配置页底部）。

- 状态卡底部只剩「启动全部 · 停止全部」；配置页底部只剩「应用到服务 · 测试全部连接」。
- 两个按钮共用的一套东西随之删除：`openInSidebar()`（无调用者）、`appOrigin` / `openUrlFor()`、
  以及三条字典键（`st.console` / `config.console` / `config.consoleFallback`）。八语言键集仍然一致。
- 打开服务页的能力没有消失：行里的端口点击仍走 `GET /hindsight/open?id=…&launch=1`，由 Host 拉起
  外部浏览器（控制中心的令牌也只在这里出现）。

顺带记一笔：删分支时少写一个右括号，`node --check` 立刻报 `SyntaxError: missing ) after argument list`
——这类手改 `h(...)` 链的括号计数，永远先跑 `--check` 再谈其它。

## 0.8.30 — 未发布（三个「最新版本」口径补齐）

维护者问：引擎 / 配套 PostgreSQL / Hindsight插件的**最新版本检查**和**更新功能**都有吗？

| 组件 | 最新版本检查 | 更新动作 |
|---|---|---|
| Hindsight引擎 | ✅ PyPI `hindsight-embed` | ✅ 点「可更新」＝重跑一次安装（`daemon start`，uv 解析目标版本） |
| Hindsight插件 | ✅ npm `@vectorize-io/hindsight-coding-agents` | ✅ 点「可更新」＝`installBundle` 装线上最新 |
| PostgreSQL | ❌ 之前完全没有 → 现在有「pg0 版本」 | ❌ 有意不提供一键更新 |

**PostgreSQL 为什么不给「更新」**：服务端版本不是独立发布的，是 pg0（引擎的依赖）在安装时解包的
二进制。我们能查到的最新信息是 **pg0 包自身的版本**（PyPI `pg0-embedded`）。升 pg0 意味着重新解包
PostgreSQL —— 数据目录要重建，这不是一个应当出现在「点一下」里的动作。

所以：组件行**报告** `（18.1.0 · pg0 0.16.1）`；pg0 有新版时显示 `pg0 0.16.1 → 0.16.2`，但**不挂更新按钮**。
要升就走「卸载 → 安装」，那是明确的、会清数据的路径。

本机实测（直接调 `componentState()`）：

```
engine   { installed: true, version: "1.2.1", latest: "1.2.1" }
postgres { installed: true, version: "18.1.0", pg0: "0.16.1", pg0Latest: "0.16.1" }
plugin   { installed: true, version: "0.8.7"  }   npm latest 同为 0.8.7
```

三个都装的是最新版，所以页面上现在**不应该**出现任何「可更新」——这与事实相符。

## 0.8.31 — 未发布（删掉「控制面」这一行）

维护者：记忆控制台和控制面重复了，删掉控制面。

它们确实是**同一个进程、同一个端口**（`ui` 组，`apiPort+10000`）：一行是 `/dashboard` 页面，一行是
`/api/health` 接口。两行意味着同一个故障被数两遍，也让「6/6 已启用」这类计数虚高。

- `serviceLayer()` 去掉 `plane` 目标，服务从 6 行回到 5 行：记忆控制台 / 控制中心 / daemon /
  LLM 代理 / Rerank 代理。
- `SERVICE_IDS` 同步去掉 `plane`（`st.f.plane` 这条文案留着，键集不必为删一行而动）。
- `st.leadAllGood` 原来写死「五个进程都在跑」，行数一变就错；改成「所有进程都在跑」，不再数数。

「启动全部」现在启动的是 console / control / daemon 三个 CLI 组（plane 与 console 同组，本来就一起起来）。

## 0.8.32 — 未发布（PostgreSQL 的「绑定版本」检查与更新）

维护者的顾虑：引擎升级时，跟它绑定的 PostgreSQL 会不会被留在旧版本？上一版我说「PG 没有独立的最新
版本可查」，这话只对了一半 —— **它没有远端版本，但它有「绑定版本」，而且那个版本是可以读出来的。**

事实（实测本机 pg0 0.16.1）：

```
$ pg0 start --help
  -V, --version <VERSION>    PostgreSQL version (must match bundled version) [default: 18.1.0]
```

pg0 每个 release 只自带**一个** PostgreSQL 发行版，`[default: …]` 就是它。这就是「引擎期望的服务端版本」，
比任何远端查询都准。而 pg0 不会因为装了新版就替换旧的服务端目录 —— 它只在
`PG0_INSTALLATION_DIR` 里找不到自己要的版本时才解包。所以「引擎升了、PG 留在旧版」是真实可能发生的，
正是这一行该报出来的事。

- 新增 `parseBundledVersion()` / `detectPgBundledVersion()`：从缓存里的 pg0 二进制读 `--help`（只读，
  起不了任何进程），结果按缓存目录记忆化。
- `componentState().postgres` 增加 `wanted`；与已装版本不一致时，行里显示 `18.1.0 → 18.2.0` 并出现
  「可更新」，`onUpdate` 走新的 `update` 动词。
- `componentAction('postgres','update')`：先比对，已经一致就直接返回 `changed:false`（不白删东西）；
  不一致则删掉旧的 `pg0-installation/<ver>`，再跑一次 `daemon start` 让新 pg0 解包自带的版本。
  **大版本变化时**（`18` → `19`）旧数据目录新服务器读不了，会一并删除重建，job 结果带 `wipedData`，
  页面完成提示写「数据目录已按新版本重建（原有记忆不会迁移）」；小版本变化保留数据目录。
- 新增门：`parseBundledVersion` 对真实 `--help` 片段解析出 `18.1.0`，无 `[default:]` / `undefined` 输入
  返回 `undefined`（未知不等于某个版本）。

本机实测：`postgres { version: "18.1.0", wanted: "18.1.0", pg0: "0.16.1", pg0Latest: "0.16.1" }` ——
绑定一致，所以现在不该出现「可更新」。等引擎升到带新 pg0 的版本，这一行会自己变成
`18.1.0 → <新版>`。

## 0.8.33 — 未发布（四个动作并到一行）

维护者：把 `应用到服务 · 测试全部连接` 跟 `保存`、`重置` 放同一行。

它们本来就都是对「眼前这份配置」的操作，隔着一道分隔线放到第二行，读起来像另一个话题。现在一行：

```
［保存］ 重置 · 应用到服务 · 测试全部连接        有未保存的改动
```

- 删掉第二行的 `.hs-actions-links` 容器（那条上边框是分组线，现在没有第二个分组了）。
- `.hs-actions .hs-sep` 新增一条样式：小号、三级色、内边距 2px —— 同一行里的分组符，不是分隔线。
- 「有未保存的改动」移到行尾；`flex-wrap` 在窄宽度下仍会换行，四个动作不会被挤掉。

## 0.8.34 — 未发布（三个端口可配：默认服务端口 / 记忆控制台 / 控制中心）

维护者：`服务端口` 改名「默认服务端口」，并且这三个端口都要能配。先取证再动手 —— CLI 的 `--help` 说得很清楚：

```
daemon start                              ← 端口来自 profile .env 的 HINDSIGHT_API_PORT
ui start   [--port PORT]                  ← 默认 daemon_port + 10000
control start [--port PORT] [--no-open]   ← 默认 7878
```

**前三个真能配，后两个不行**（LLM 代理 9020 / Rerank 代理 9019 是外部进程，插件不启动它们；能配的是
「daemon 去连哪个地址」，那在模型卡的 API 地址里）。所以端口区只放三个，不做假控件。

其它配置 → 端口，三行同一套排版（名称 / 描述 / 右侧窄输入框 190px）：

```
默认服务端口       [    ]   未被占用时用这个；留空 = CLI 默认 9077
记忆控制台端口     [    ]   默认 = 服务端口 + 10000；留空即默认
控制中心端口       [    ]   默认 7878；留空即默认
```

- 新增 patch 键 `service.uiPort` / `service.controlPort`（`0` = 未设置），`cordis.patch.yml` 同步。
- `configuredPorts()` 统一解析三个端口：daemon 用 `.env` 的实值，控制台 = 配置值 ?? 服务端口+10000，
  控制中心 = 配置值 ?? `HINDSIGHT_EMBED_CP_PORT` ?? 7878。
- `serviceSpawn()` 只在**填了**的时候给 `ui` / `control` 追加 `--port`，留空就交给 CLI 自己的默认。
- `serviceLayer()` / `openTarget()` 都用 `configuredPorts()`，所以探测与「打开」跟配置走同一条口径。
- 占位符显示**真正会用的值**（服务端口 9077、控制台 = 服务端口+10000），空框也告诉人会落到哪儿。

本机实测 `collectSnapshot()`：

```
console=19077(ok)  control=7878(ok)  daemon=9077(ok)  llm=9020(ok)  rerank=9019(ok)
```

教训：**先说清「哪个能配」，再谈排版**——把不能生效的端口做成输入框，比不给这个功能更糟。

## 0.8.35 — 未发布（补上「让上游插件知道本机部署」这一步）

维护者：好像少了一步 —— 让 Hindsight 插件知道有本地部署。这一步确实存在，而且此前**两边都没做**。

上游插件的机制（读 `dist/antigravity-hook.js` 得到，不是猜）：

```
CONFIG_PATH = ~/.hindsight/coding-agent.json   (可用 HINDSIGHT_CONFIG 覆盖)
DEFAULT_DAEMON_PORT   = 9077
DEFAULT_DAEMON_PROFILE = "coding-agent"
serverMode 默认 = "cloud"  → apiUrl = https://api.hindsight.vectorize.io
self-hosted / daemon → 才用本机 apiUrl / apiPort
```

也就是说：**没有这个文件，上游插件会去连云端**，本地那一整套跑得再好也不会记下任何东西——而面板上一切
都是绿的。本机现状（实测）：

```json
{ "serverMode": "self-hosted", "apiUrl": "http://127.0.0.1:9077",
  "bankIdTemplate": "coding-agent::{gitProject}", "autoUpdate": false, "pages": { … } }
```

指向是对的（08:12 建立），但**是本插件之外写的，本插件既没检查也没提供这条路**。补上：

- 宿主 `upstreamConnection()`：读该文件（含 `HINDSIGHT_SERVER_MODE` / `HINDSIGHT_API_URL` 覆盖层），
  算出 `mode` / `url` / `port`，并判定 `attached`＝非 cloud 且端口等于 daemon 实际端口。
- `componentState().plugin.connection` 带上它；状态区「部署」新增常驻一行
  **上游连接**：`已指向 http://127.0.0.1:9077（self-hosted）` 或 `未指向本机：cloud · …`。
- 新动词 `componentAction('plugin','attach')` → `attachUpstream()`：**合并写**该文件
  （保留 `bankIdTemplate` / `pages` / `autoUpdate` 等所有既有键），写入前留一份
  `coding-agent.json.bak-before-studio-attach`，并把 `embedVersion` 钉成已装版本。
  未指向本机时，那一行直接给「指向本机」按钮。
- 用 `self-hosted` 而不是 `daemon`：守护进程的生命周期由本插件管，让上游也去 start/stop 同一个进程，
  只会变成两个管理者抢一个端口。

本机实测 `componentState().plugin.connection`：

```
{ mode: "self-hosted", url: "http://127.0.0.1:9077", port: 9077, attached: true }
```

教训：**「所有进程都健康」和「它知道该往哪儿记」是两件事**——后者不在任何进程状态里，只能显式检查。

## 0.8.36 — 未发布（上游连接什么时候触发：三个时机 + 一条护栏）

维护者问：什么时候触发上游连接？上一版只有手动按钮，答案太薄，补成三个时机，并把「自动」限定在
**我们自己动作的后果**上。

| 时机 | 方式 | 会写文件吗 |
|---|---|---|
| 点「Hindsight插件」的「安装」成功 | 自动（同一个动作里完成） | 会（文件缺失时补全） |
| 点「应用到服务」且 daemon 启动成功 | 自动 | **只在端口过期时**（我们自己改的端口） |
| 部署区「上游连接」行的「指向本机」 | 手动 | 总是（合并写，可以把 cloud 改过来） |
| 打开面板 / 点「重新检测」 | 不触发 | 只读，只显示 |

护栏（`attachUpstream({ auto: true })`）：文件已存在时，若已指向本机 → `skipped: 'already-attached'`；
若指向别处（含明确的 `cloud`，或别人家的 `apiUrl`）→ `skipped: 'foreign-target'`。
**只有「指向本机但端口过期」这一种我们自己造成的失配会被自动修。**

为什么不自动把 `cloud` 改过来：用云端可能是故意的（团队共享 bank、或本地只是临时试验）。
面板可以为此**提示**，但不能替人改这个决定。

实测（本机文件已指向 9077）：

```
auto: {"ok":true,"id":"plugin","action":"attach","skipped":"already-attached"}
```

——自动分支确实什么都没写，这正是要的行为。

## 0.8.37 — 未发布（三方代码读完后：不加自建锁，改用 CLI 已有的互斥）

维护者担心两个插件会「抢着启动引擎」。把三方代码都读了，结论是**上游早就解决了，我们不该再发明一套**。

**cli（`hindsight_embed/daemon_embed_manager.py`）**

```python
def ensure_running(...):            # daemon_client → manager
    if self.is_running(profile): return True          # 先探 /health，已活就直接返回
    return self._start_daemon(...)

def _start_daemon(...):
    """Serializes concurrent start attempts via an exclusive flock on the profile's lock file,
    so two processes calling start() at the same time cannot race into _clear_port and kill each
    other's daemons. Inside the lock we re-check is_running(); the second caller ... short-circuits."""
    with open(paths.lock, "w") as lock_fd: lock_file(lock_fd)   # Windows=msvcrt, Unix=flock
```

`stop()` 也只看端口占用与进程标记（`_owned_pid_on_port(..., DAEMON_PROCESS_MARKERS, ...)`），不靠 `/health`
——「活着但忙」不会被误判成已停。

**control center（`control_center/lifecycle.py`）**

> The control center runs as its own detached, long-lived process (separate from the daemon, **which it
> supervises via lock-files**). Stopping/restarting it never affects a running daemon.

它是个**按需**执行者（暴露 start/restart/stop），不是看门狗；`stop control` 动不了 daemon。

**上游记忆插件**：`serverMode` 默认 `cloud`，只有 `daemon` 模式才自己 spawn/托管（有 `daemonIdleTimeout`、
`embedVersion`、`embedPackagePath` 这些只有"我来管进程"才需要的键）。我们 attach 写的是 `self-hosted`，
所以它**永不 spawn**。

结论与改动：

1. **不新增任何锁**。并发启动由 CLI 的 profile flock 串行化，第二个调用者在锁内看到 daemon 已活就短路。
2. `componentAction('engine'|'postgres', 'start')` 加**探活**：已活返回 `{ok:true, skipped:'already-running'}`，
   页面写「已经在运行，没有重复启动」。这是为了**快和诚实**（省掉一次 1~2 分钟的 `uvx`），不是为了安全。
3. **修一个真 bug**：控制中心的端口环境变量名，CLI 用的是 `HINDSIGHT_EMBED_CONTROL_PORT`，我们读的是
   `HINDSIGHT_EMBED_CP_PORT`（`envPort()` 永远拿不到）。已改正。
4. 上一轮说的「R3 重复启动会白起一次 uvx」其实也不成立 —— `ensure_running()` 先探活；我们的探活只是把它
   提前到页面这一侧。

实测（daemon 正在跑时点组件「启动」）：

```
{"ok":true,"id":"engine","action":"start","skipped":"already-running"}
```

教训：**先读别人怎么做的，再决定要不要自己造**——这里 CLI 的 flock 已经是对的做法，多写一套只会多一种失效方式。

## 0.8.38 — 未发布（把「不打架」之外的自有账结清：四条）

CLI 保证的是「并发不打架」，不保证「页面不撒谎、不空转」。顺着三方分析，我们这半边还剩四条：

1. **`service.autoStart` 从空开关变成真开关。** 它一直在 schema 里、一直在页面上，而 `index.js` 里
   **没有任何代码读它**——拨了等于没拨。现在接入：Host 激活后后台执行
   `warmUpDaemon()` → 读行配置 → 未开启/配置不齐/已在跑 三种情况直接跳过 → 否则 `daemon start`。
   不阻塞激活（首次启动是分钟级），也不自建锁（CLI 的 flock 已经串行化，多实例同时预热只会有一个 daemon）。
2. **删掉另一个死键 `service.startMode`。** schema 有、字段表有、`NARROW` 有、字典有，UI 早就不渲染它，
   `applyWrites` 也从不读——四处一起清掉（含 `cordis.patch.yml` 的默认值），不留「看着能配」的假键。
3. **「启动全部」改依赖序：daemon → console → control。** 原来是列表序（console 先）。记忆控制台与控制中心
   内部都会 `ensure_daemon_running()`，先把 daemon 拉起来，后两个就是「发现它已在」而不是各自去触发一次启动。
4. **停服判定改用 `/health`（并把预算提到 30s）。** `waitPortClosed()` 原来探 `http://127.0.0.1:<port>/`，
   而「活着但忙」的 daemon 可能不回根路径——CLI 自己的 `stop()` 就是因此改用端口/进程标记而不是 HTTP 判断。
   探错路径会让「已关闭」提前成立，与紧接着的重启形成竞态。

这一轮没有新增任何互斥机制。四套门全绿。

教训：**开关画在界面上就必须有代码读它**——死键比没这个功能更糟，因为人以为自己已经配置好了。

## 0.8.39 — 未发布（插件指向成为可配置项，端口项统一命名）

四条维护者要求：

1. **「上游连接」改名「Hindsight插件指向」，并从「部署」挪进「组件」，作为 Hindsight插件 的后一行。**
   网格顺序现在是 `引擎 | PostgreSQL` / `Hindsight插件 | Hindsight插件指向`。理由：插件装着却仍指向云端时，
   一条记忆也记不下来，而「部署」是出事之后才会去看的地方。
   行格式：`Hindsight插件指向：本地部署（http://127.0.0.1:9077）`；与配置不一致时显示
   `与配置不一致（<应为> → <当前>）` 并给「应用指向」按钮。
2. **「其它配置」新增两个字段**：`Hindsight插件指向`（local / cloud / custom，默认 `local`）与
   `自定义地址`（仅 custom 使用）。`attachUpstream()` 现在按配置写，而不是永远写本机：
   `local` → `self-hosted` + 本机 daemon 地址；`custom` → 该地址；`cloud` → `serverMode: cloud` 并清掉 `apiUrl`。
   自动分支只在 `local` 下补全/纠端口，`cloud` 与 `custom` 是人的决定，自动不碰。
3. **三个端口项统一命名**：`默认服务端口（daemon）`、`默认服务端口（记忆控制台）`、
   `默认服务端口（控制中心）`；三条描述统一以「未被占用时使用」开头。
4. **部署分区现状**（回答）：摘要 `5/5 就绪`；只在异常时出现的四行前置检查（uvx / 密钥 / 端口 / 引擎缓存 /
   磁盘 —— `engine`、`postgres` 已归组件）；然后两行常驻事实：**数据层**、**配置生效**；失败操作数 > 0 时
   多一行重试。

宿主实测 `componentState().plugin.connection`：

```
{ target: "local", expected: { url: "http://127.0.0.1:9077" },
  mode: "self-hosted", url: "http://127.0.0.1:9077", matches: true, attached: true }
```

`ComponentGrid` 的版本括号现在接受「只有地址、没有版本」的行（上游指向没有版本号）。

## 0.8.40 — 未发布（选项翻译；数据层把已有的事实用起来）

1. **下拉选项没有翻译**（`local` / `cloud` / `custom` 直接显示成英文标识符）。选项值是存储用的标识符，
   不该当文案。新增 `OPTION_TEXT` 映射：`本地部署` / `云端` / `自定义地址`；未知选项仍回退显示原值，
   不会变成一个空标签。顺手把「自定义地址」在非 custom 时禁用——它那时没有任何意义。
2. **数据层只用到了两个数**。宿主其实一直回 `names`（库名）、`lastWriteAt`、`operations`，
   而页面只写 `N bank · M 事实`——「读不到」和「没有新东西进来」在界面上长得一样。现在一行里带上
   库名与最近写入时间。

本机实测（部署分区全部正常，且上游确实在写）：

```
uv       ok   ~/.local/bin/uvx.exe
postgres ok   18.1.0
config   ok   dsh-hindsight.env
port     ok   :9077 已被占用
cache    ok   D:\FXS\Home\Documents\Hindsight\uv-cache
engine   ok   v1.2.1（已缓存）
disk     ok   可用 99.6 GB

数据层 { state: ok, banks: 1, facts: 78, names: ["coding-agent::DSH-Lib"],
         lastWriteAt: "2026-11-16T00:23:39Z", operations: { completed: 3, failed: 0 } }
```

「Hindsight插件指向」这一环是通的：库 `coding-agent::DSH-Lib`、78 条事实、3 次 retain 全部完成、0 失败。

## 0.8.41 — 未发布（部署分区改成「全列」，不再只报故障）

维护者：部署分区怎么不全？——上一版沿用了「只报异常」的口径，结果健康时只剩「数据层 / 配置生效」两行，
看起来像没检查。现在**五条前置全部常驻**：

```
部署                                        5/5 就绪
  uvx         ~/.local/bin/uvx.exe
  密钥        dsh-hindsight.env
  服务端口    :9077 已被占用
  引擎缓存    D:\FXS\Home\Documents\Hindsight\uv-cache
  磁盘        可用 99.6 GB
  数据层      1 个 bank · 78 条事实 · coding-agent::DSH-Lib · 最近写入 2026/11/16 08:23:39
  配置生效    与 daemon 的 .env 一致
```

- `deployRows` 不再按状态过滤。
- **只有非 ok 的行**才在前面加状态词（`未安装 · …`）并追加 hint；健康的行只陈述事实，不加装饰。
- `idle`（从未启动过）继续算状态而非故障。

一个待定的重复：`引擎缓存` 与组件区「Hindsight引擎 路径」指向同一个目录。留着它是因为它是「前置」
（缓存目录是否存在），但如果你想让它只剩组件那一处，说一声我去掉。

## 0.8.42 — 未发布（uvx 那一行说清它是谁；顺手抓到并修了一个静默故障）

**「uvx 是什么、为什么不在存储根」**（维护者提问）：`uvx` 是 Astral 的 uv 工具链入口
（`uv tool run` 的别名）。本插件不实现 Python 运行时，而是
`uvx hindsight-embed@<ver> -p <profile> <group> <verb>` —— 借 uv 去解析并运行 `hindsight-embed`。
它属于**机器级第三方工具**（像 git/node），跨 profile 与实例共享、自带升级路径，所以留在
`~/.local/bin`（或 PATH）；而 uv 的**数据**早已改道进存储根（`UV_CACHE_DIR`、`UV_PYTHON_INSTALL_DIR`），
PG 二进制与数据也在根下。若把 exe 也搬进根，会变成「每个存储根一份 uv」，升级、签名、杀软白名单全部重做。
「部署」区那一行现在显示版本：`uvx 0.12.5 · ~/.local/bin/uvx.exe`（新增 `uvVersion()`，进程内缓存）。

**同时发现并修掉的真故障**：检查部署分区时顺手探了一下 daemon 的 rerank 指向 ——

```
HINDSIGHT_API_RERANKER_COHERE_BASE_URL=http://127.0.0.1:3997   →  ECONNREFUSED
```

适配器端口是**临时端口**，Host 一重启就变，而 `.env` 里记的是旧值：daemon 的 rerank 打到一个死 socket，
页面上每一行却都是绿的。这是「把临时产物写进持久配置」的典型后果。

- `startRerankShim(say, preferred)`：优先绑定 `daemon端口+1 … +9`（稳定，重启用同一个），都占用才退回
  临时端口。
- 新增 `selfHealRerankAdapter()`：激活时若 `.env` 记录的端口 ≠ 当前适配器端口，就改写那一行；
  若 daemon 正在跑，**重启它一次**让改动生效（否则文件改了也是白改）。
- 两者都在激活时的后台 effect 里，不阻塞、不打断。

教训：**临时端口不能进配置文件**——要么让它稳定，要么在它变化时把记录一起修好，否则「页面全绿 + 功能失效」
可以同时为真。

## 0.8.43 — 未发布（启动时预热引擎 = 启动全部；新增「一键配置」五步向导）

**① 「启动时预热服务」改名「启动时预热引擎」，并且真的按描述执行。**
改名的同时发现语义对不上：它只跑 `daemon start`。现在 `warmUpAll()` 按依赖顺序跑一次
**启动全部**（daemon → console → control，已经在答的服务跳过），配置不齐则不启动并记一条日志。
描述同步为「DSH 启动后执行一次插件的启动全部功能（配置不齐或已在运行会自动跳过）」。

**② 状态卡「停止全部」后新增【一键配置】，五步连续弹窗：**

| 步 | 内容 | 写入路径 |
|---|---|---|
| 1 | 存储根目录 | `POST /hindsight/row-config` |
| 2 | 三个模型的地址 / 模型 ID / 密钥 + 就地连接测试 | credentials + `/hindsight/apply` + `/hindsight/test` |
| 3 | Hindsight 引擎：检测 + 安装（job，带最后一行输出） | `/hindsight/components` |
| 4 | Hindsight 插件：检测 + 安装 + 指向 | 同上 + `plugin attach` |
| 5 | 启动全部 + 开关「启动时预热引擎」 | `/hindsight/service`、`/hindsight/row-config` |

每一步都用**卡片本来就在用的那几个端点**——向导不该发明第二套配置方式。每步都会写自己的结果（成功与
跳过分开说），否则「静默成功」和「什么都没做」看起来一样。

**新增 `POST /hindsight/row-config`**：状态卡没有 settings 文档（detail section 只拿到 `subject`），
向导改不了配置行。所以加了一个**最窄**的写入器：只改本插件自己那一行里的四个扁平标量
（`storage.root` / `service.autoStart` / `plugin.target` / `plugin.url`），写前留
`cordis.patch.yml.bak-before-studio-row`，写后用同一个解析器回读校验，**校验不过就还原备份并报错**。

弹窗样式沿用现有 token（`hs-modal*`），宽度 620px 上限、`max-height:86vh`、页脚放结果与上一步/下一步。

未验证项：向导在 `check-client` 里点不出来（`useState` 的 setter 是空实现），所以这段代码只过了语法与
字典键两道门，**要在真页面点一次**才算验过。

## 0.8.44 — 未发布（模型配置拆成三个弹窗；门又抓到一个缺键）

**向导从 5 步变 7 步**：存储根 → **会话（LLM）** → **向量化** → **重排序** → 引擎 → 插件 → 启动与预热。
一步一张卡，每步只做一个决定；标题直接复用配置区的卡片名（`g.llm` / `g.embedding` / `g.rerank`）。

- `modelStep()` 工厂产出这三步：地址 / 模型 ID / API KEY + 「保存并应用到服务」；
  **只有最后一张（重排序）**带「测试全部连接」，因为三项地址齐了测试才有意义。
- 保存动作仍是「一次写全三组」——`.env` 是一次文件写入，只写到一半的配置比不写更糟。
- 三步各有自己的引导句：LLM 讲抽取与合成、向量化讲「维度不可改」、重排讲「填地址即可，形状自动转换」。

**门也补强了**：原来只扫 `t('…')` 里的字面键，而这次新增的引导句是通过变量传的（`t(leadKey)`），
扫不到。现在凡是形如「本字典自己的命名空间 + 点」的字面量都当作键声明来核对（`'st.f.'` 这类拼接前缀除外）。

**它当场抓到一个真 bug**：向导里的密钥字段传的是 `'f.apiKey'`，而字典里**没有这个键** ——
`t()` 对缺键返回 `undefined`，那一格的标签会是空白。已补中英两条。

教训：**能藏的错只有一种——藏在变量里的键名**。字面量扫描加一层「命名空间前缀」判断，成本几行，
收益是这类错当场变红。

## 0.8.45 — 未发布（向导改用配置区与状态区的现成样式）

维护者：一键配置的弹窗尽量用配置区 + 状态区已有的样式。于是把向导里自造的控件全删了，改成复用：

| 原来的 | 现在 |
|---|---|
| 自造 `hs-wiz-field` 标签 + 输入框 | **`FieldRow`** —— 名称 / 描述 / 右侧窄控件的同一套几何，同一批 `hs-input` |
| 自造 `hs-wiz-sum` 文本行 | **`FactList`** —— 状态区那套 `dt/dd`，左标签右事实 |
| `hs-modal-body` 平铺 | **`hs-body hs-body-form`** —— 配置区卡片的阴影底 + 字段分隔线 + 首尾内边距 |
| 自造一堆按钮排布 | **`hs-actions hs-actions-links`** —— 页面上那三级动作（link / small / primary） |

删掉了 `hs-wiz-*` 五条 CSS 规则（`grep -c hs-wiz` 现在为 0），只保留遮罩与卡片外壳（`hs-modal*`），
因为「浮层」这件事配置区确实没有对应物。

**门又抓到一条**：`t('f.storageRootHint')` —— 字典里真实的键是 `config.storageRoot.hint`。
上一轮刚加的「命名空间前缀」检查第一次派上用场；否则存储根那一行的描述会是空白。

后果：向导看起来是同一个产品的下一页，而不是另一个产品在问同样的问题。

## 0.8.46 — 未发布（部署分区三处格式；bank 前缀跟随 profile）

1. **uvx 行**改成 `uvx（0.12.5）：~/.local/bin/uvx.exe`（版本进全角括号，路径放冒号后）。
2. **服务端口行**的冒号统一成全角：`服务端口：9077 已被占用`，与其它行的标点一致。
3. **bank 前缀**：`coding-agent::DSH-Lib` 里的 `coding-agent` 不是我们的 profile，而是上游插件的
   `bankIdTemplate` 默认值。现在 `attachUpstream()` 会把它改成 `<profile>::{gitProject}`
   （**仅当**当前值缺失或正好是上游默认值时才动；人自己设过的模板不碰）。

**一个必须说清的限制**：已经建好的 `coding-agent::DSH-Lib` 不会改名——库 id 是主键，daemon 没有
rename 接口（`/openapi.json` 里只有 `memories/{id}` 这类单条操作）。模板改完之后，**新建**的库会是
`dsh-hindsight::<项目名>`，而现有 78 条事实仍留在旧库里。要合并只有一条路：读
`/v1/default/banks/<old>/memories/list` 再逐条 retain 到新库（78 次写入 + 重新抽取与向量化），
代价是 token 与"抽取结果可能与原文不同"，所以不自动做。

因此页面上**显示的仍是真实 id**——把 `coding-agent::` 在显示层改写掉会让人以后对着 API 对不上号。

## 0.8.47 — 未发布（两处冒号去掉；bank 前缀改动撤回）

1. `uvx（0.12.5） ~/.local/bin/uvx.exe`、`9077 已被占用` —— 去掉两处「：」（端口行的「未应用」变体同样去掉）。
   实测：`uv` → `"（0.12.5） ~/.local/bin/uvx.exe"`，`port` → `"9077 已被占用"`。
2. **0.8.46 里的 `bankIdTemplate` 改写全部撤回**：维护者确认是自己看错了，库前缀不用动。
   代码里已无 `bankIdTemplate` 引用；`~/.hindsight/coding-agent.json` 从未被写过（`attach` 没跑），
   仍是 `"coding-agent::{gitProject}"`，无需清理。

自省：上一版我为了「显示成 profile 名」去改一个持久配置，还自带数据分裂的后果说明——正确做法是先问清
「你想要的是显示，还是真实命名」，因为这两件事的代价差一个数量级。

## 0.8.48 — 未发布（一键配置第 1 步改用配置区那一条）

维护者截图要求：向导里的「存储根目录」必须有配置区那一行的四个元素。改之前向导只有标签 + 一句自带的 lead +
裸路径占位符，没有选择器 —— 同一件事两个长相，而「引导」的全部意义就是重复一遍已知的正确做法。

1. 第 1 步现在与配置区那一行一致：`f.storageRoot` 标签、`config.storageRoot.hint` 说明（写明
   `PG0_HOME` / `PG0_INSTALLATION_DIR` / `UV_CACHE_DIR`）、占位符 `留空 = <文档>\Hindsight`
   （`f.storageRootPlaceholder` 套 `defaultRoot`，取不到默认值就不出占位符）、`选择...` 系统选择器
   （走 `FieldRow` 的 `picker` 通路，与配置区同一条 `hs-inline-row`）。
2. 删掉向导自带的 `wiz.s1.lead`（中英各一条）：同一段话已经由 hint 说，重复一遍只把弹窗撑高。
3. `row()` 增加可选 `extra` 参数，把 picker 三件套透给 `FieldRow`，不另造一套字段样式。
4. 新增门：`check-client` 切片 `function Wizard(props)` → `function FormPanel(props)`，要求第 1 步必须含
   `f.storageRoot` / `config.storageRoot.hint` / `f.storageRootPlaceholder` / `picker: true` / `config.pick`。
   已反证：删掉 picker 三行与占位符后门报 3 条缺失，不是空门。

门的边界（写清楚）：向导只在点按钮之后才存在，而 hook stub 的 setState 是空操作，所以这里**读源码**而不是
渲染。它保证元素在，不保证它们在 620px 的弹窗里排得好看 —— 那一段只能点开看。

## 0.8.49 — 未发布（第 6 步补上「Hindsight插件指向」与「自定义地址」）

维护者截图要求：一键配置里「Hindsight插件指向」那一步必须同时有指向下拉和自定义地址输入框。改前那一步只有
一段事实列表和三个按钮 —— 想指向云端或自定义得退出弹窗去配置区。

1. 第 6 步现在有配置区的两条字段（同一个 `FieldRow`、同一套字典、同一条锁定规则）：
   - `Hindsight插件指向`：`local / cloud / custom` 的 select，选项文字走 `OPTION_TEXT`（不接这张表就会把
     `local` / `cloud` / `custom` 直接印给读者）；
   - `自定义地址`：`仅「自定义」时使用，例如 http://127.0.0.1:9077 或远程 daemon 地址`；目标不是 custom
     时锁定，与配置区一致。
2. 指向**选完即写**（`/hindsight/row-config` 单键）：`应用指向` 读的是本插件那一行 patch，不是弹窗草稿，
   不先落盘就会点了没反应。自定义地址不逐键写，由 `应用指向` 在跑 job 之前写一次。
3. 地址框初值取 `connection.expected.url`（意图），不取 `connection.url`（实际链接）—— 后者在「本地部署」
   时就是本机 daemon 地址，塞进可编辑框等于诱导人把管道地址当自定义地址存下来。
4. 第 6 步的 lead 一并改掉：原文「要指向云端或自定义地址，去配置区的『Hindsight插件指向』」已经不成立。
5. 状态区那条事实改名为「当前指向的地址」（`st.f.pluginAt`），不再与新增字段重名。
6. **门自己也有过一次假绿**：上一版切片是 `function Wizard` → `function FormPanel`，而这两个函数之间正好夹着
   `GROUPS` / `FIELDS` / `OPTION_TEXT` 三张表，表里的键能顶替向导里的元素 —— 把字段整行删掉门照样通过（实测）。
   改成按 `key: 'sN'` 逐段切片（`s1` → `modelStep('s2'`，`s6` → `key: 's7'`）。反证：删掉 picker 两行、addr 行
   与两个 handler 后，门报 6 条缺失（改前 0 条）。

## 0.8.50 — 未发布（第 7 步换成真正的「启动时预热引擎」开关）

维护者截图要求：一键配置最后一步必须有配置区那一行的开关（标题 + 描述 + 右侧 Switch）。改前是两个链接按钮
「开启启动时预热引擎 / 关闭启动时预热引擎」—— 按钮只能说明上一次点了什么，说明不了现在的状态。

1. 第 7 步改用配置区同一个 `service.autoStart` 行：`f.serviceAutoStart` / `f.serviceAutoStartHint`
   （逐字同截图），优先用原生 `NativeSwitch`，取不到时退回 `input[role=switch]`（与配置区同一条降级路径）。
2. 开关的初始状态**必须是真的**：向导没有设置文档（detail 区只拿得到 `subject`），所以 Host 侧
   `componentState()` 新增 `flags: { autoStart }`，读的就是 Host 自己要判断预热时读的那一行 patch。
   为此把判断抽成 `autoStartEnabled()`，`warmUpAll()` 与它共用同一处 —— 否则会出现「开关显示开、实际不启动」。
3. 拨动即写（`/hindsight/row-config` 的 `service.autoStart`），并回读 `components` 让开关落在服务端的真实值上。
4. 删掉 `wiz.warmOn` / `wiz.warmOff` 两条字典项（中英各一）：它们只服务于被替换掉的那两个按钮。
5. 门加了第 7 步一段：切 `key: 's7'` → `hs-modal', role: 'dialog'`，要求含 `f.serviceAutoStart` /
   `wiz.s5.lead` / `wiz.use.7a` / `wiz.use.7b`。
   （原文这里还列了 `f.serviceAutoStartHint` / `NativeSwitch` / `saveWarmUp` / `service.autoStart` —— 2026-11-16
   自检时核对了门里的实际断言，那四个词从未出现，已按事实更正。）

本机实测（只读）：`inst-x50w50zv` 的 patch 行里 `service.autoStart: true`，所以第 7 步重启后应显示「开」。
**这一条改了 Host 半边，必须重启实例才生效**；不重启时 `flags` 缺失，开关会显示「关」。

## 0.8.51 — 未发布（第 2 步换成完整的「会话（LLM）模型」卡片）

维护者截图要求：一键配置里「会话（LLM）模型配置」那一步必须有卡片上的七行。改前只有 API 地址、模型 ID、API KEY
三个输入框 —— 没有 API 协议、没有思考强度、没有两个开关，也没有「密钥已配置」这个事实。

1. 第 2 步按配置区的卡片 1:1 重建：`g.llm.hint` 作说明句 → API 地址 → API 协议（锁定）→ 模型 ID → 思考强度 →
   API KEY（带 `已配置 · N 字符` 与「保存密钥」）→ 严格 schema → JSON 模式。新增三个向导内 helper：
   `selectRow` / `switchRow` / `secretRow`，用的都是配置区同一套键与同一套词。
2. `API 协议` 与 `思考强度` 在**两张页面**上都改成 select：它们本来就是枚举，文本框加占位符只是把枚举伪装成
   自由输入（截图里两个框都有下拉箭头）。为此 FIELDS 的 kind 改 select、`model.provider` 进 NARROW、
   `lockedByMode` 里锁住协议、`OPTION_TEXT` 给空的 effort 配「off（默认）」；协议空值时显示 `openai`，
   否则一格下拉显示空白，等于说「没选」，而引擎照样只说 openai。
3. 密钥行要说出「已配置 · 93 字符」这句事实，向导因此 GET 一次 `/hindsight/credentials`（该端点在门的探针
   白名单里本来就有），把 Host 返回的 `length` 填进占位符；「保存密钥」只保存这一条，不必重跑整份 `.env`。
4. 删掉 `wiz.llm.lead`（中英各一）：说明句改用卡片自己的 `g.llm.hint`，与配置区逐字相同。
5. 门新增第 2 步一段（`key: 's2'` → `modelStep('s3'`），要求含 `g.llm.hint` / `wiz.use.2a`–`2d` /
   `f.apiBaseUrl` / `f.secretLlm`。
   （原文写「删掉 `switchRow`／`secretRow` 后门报 3 条缺失」，但这两个词在门里从未出现 —— 2026-11-16 核对后
   按实际断言更正。）顺带修了 s1 的右边界 —— 它原来以 `modelStep('s2'` 为界，本次这行消失后 s1 切片直接失效并报错。
6. 记一笔：`npm run check | tail` 会把失败的退出码吃掉，本轮就出现过一次「打印着 problem 但退出 0」的假绿。
   以后取 `${PIPESTATUS[0]}` 判读。

## 0.8.52 — 未发布（一键配置改为「使用说明」，并新增第 8 步「记忆控制台」）

维护者要求：一键配置弹窗改为使用说明弹窗，顺序沿用原一键配置的顺序；并加第 8 步记忆控制台。

1. 弹窗本体改成只读：`Wizard` → `UsageGuide`，入口按钮与标题都叫「使用说明」。原来的输入框与
   保存／应用指向／安装／启动按钮**全部去掉** —— 一个标题写着「说明」、点一下就改配置的弹窗，正是两张页面
   一直在避免的那种意外。每一步现在由三段构成：一句说明（复用配置区／状态区原有的那几句原文）、
   编号动作（怎么做、点哪里）、以及当下的真实状态（现在）。
2. 顺序与原一键配置一致，末尾新增第 8 步：存储根目录 → 会话（LLM）模型 → 向量（Embedding）模型 →
   重排（Rerank）模型 → 引擎 → 插件指向 → 启动全部 → **记忆控制台**。
3. 第 8 步读出状态快照里的 console 行（端口 + 运行中／未运行）；`/hindsight/status` 本来就在门的探针白名单里。
4. 删掉 12 个只服务于旧向导的字典键（`wiz.savedStorage`、`wiz.saveAndNext`、`wiz.keyPlaceholder`、
   `wiz.s2` 等，中英各一条，共 24 行）—— 它们已经没有任何调用点，留着只会让下一个读者以为某个地方还在用。
5. 门重写：按 `stepBody('sN'` 逐段切片校验八步的动作文案键；另加两条只读断言 —— 弹窗内不得出现
   `method: 'POST'`，也不得画 `hs-input`。反证：删掉第 8 步一条文案 → 门报缺失；把某个探测改成 POST →
   门报「writes」。
6. 顺手修掉一处旧向导的潜在缺陷：它读的是 `readPath(live, 'model.baseUrl')`，而 `/hindsight/effective`
   的分组名是 `llm` / `embedding` / `rerank` —— 于是那三个字段以前一直渲染成空，保存时会把空值写回去。
   新的说明按真实分组读（`live.llm.baseUrl` 等），第 8 步的端口也来自快照而不是推算。


顺带：`client.js` 中途被 `node` 拼接按 LF 重写过，已统一回 CRLF，与 `index.js` / `check-client.mjs` 一致。

## 0.8.53 — 未发布（记忆控制台进侧边栏导航位）

维护者要求：入口要放在侧边栏的**导航位**（与「插件 / 自动化任务 / 上下文洞察 / Purge」并列），
而不是底部的工具位。第一版做成了 `sidebar.footer.action`（Settings 旁边），位置不对，本次改到位。

1. 导航位是 `sidebar.panellist`（root 作用域 list，现装 7 个占位者：plugins(0)、capability-console(1)、
   schedules(10)、dsh-context(20)、dsh-purge(30)、mnemon(30)、studymate(40)）。它的注册项只有
   `id` / `order` / `label`，且**每个 id 必须对应 `main` 里同键的面板体** —— README 原文：选中一个
   没有 main 条目的 id 会**抛错且不改变当前选择**。所以两半一起注册，共用一个 id
   `hindsight-console`，`order: 25`（落在上下文洞察与 Purge 之间）。
2. 面板体就是记忆控制台本身：`/hindsight/open?id=console&json=1` 拿到地址（控制中心带 token，
   那一支一律 403 `secret-target`，继续走 launch/302），`<iframe>` 铺满面板；页头三个动作 ——
   刷新 / 右侧标签打开 / 外部浏览器。实测 `http://127.0.0.1:19077/dashboard` 回 200 且**无
   X-Frame-Options、无 CSP**，所以嵌得进去。
3. 图标走 `sidebar.panellist` 的注册渲染函数（工厂 `sidebar.panel.icon` 会给 `{ size }`），
   照 `dsh-context` 的既有写法：注册项传组件而不是元素。字形是 `icon.svg` 那只标记的 16px 简化：
   软体（圆 r=3.9）+ 实心独眼（r=1.6）+ 四根分离的短触手；度量照原生
   `ICON_MEDIUM_STROKE = 1.3`、16 单位网格、round cap、`currentColor`，所以与旁边的 layers / search
   同粗细（原来那个方盒的 1.4 偏粗）。触手尖端的珠子与蓝色填充在 16px 下不可读，故舍去 —— 四轮候选
   都做过 16 / 24 / 48 三档实拍对比，定的是第四轮的 H2。
4. `label` 是 thunk（`() => translate('panel.title')`），切语言不必重新注册；`translate` 在字典
   `register` 之后再 `ctx.locale.bind(NS)` —— 先 bind 会在首帧投出空文字。
5. 修掉上一版留下的一个真缺陷：`.hs-foot` **本来就是**插件自己的状态段落样式
   （`.hs-foot{margin:12px 0 0;font-size:12px;…}`，全插件十来处 `h('p',{className:'hs-foot'})` 在用），
   底部入口的样式把它覆盖成了 flex 按钮，等于把这些状态行全改了样。现在整块删除，另起
   `.hs-page*`；门里加了一条断言：原文那句样式必须还在。
6. 门新增三条：导航位与 main 面板的 id 必须一致（行有、面板没有 = 点击抛错）、`label` 必须是 thunk、
   面板与图标都要能渲染；探针白名单补 `/hindsight/open`（按 path 比对，容忍 query），并反向断言
   客户端**不得**请求 `id=control`。
7. 四门全绿（manifest 0 / client 0，4 个槽位注册 / service 0 / docs 0），`node --check` 为 0。

已知限制：Web 载体下 `sidebarRight` 的 browser tab 类型由 `ui-sidebar-browser` 提供，本机 app 侧
patch 已 `disabled: false`，但运行中的实例尚未组合该条（插槽树里没有 `sidebar.right.tab.browser`，
client Service 目录里也没有 `sidebarRight`），因此「右侧标签打开」现在会走外部浏览器兜底，
重启实例后才会点亮。另：`openTab` 在没有会话的页面上会抛错，这是宿主既定行为，已 try/catch。

## 0.8.54 — 未发布（使用说明第 6 / 8 步改成「保存并应用」，并让 apply 真的写插件指向）

维护者要求：第 6 步第 2 句由「回状态区点『应用指向』」改成「保存并应用」，第 8 步同样改。

1. `wiz.use.6b` = 「然后保存并应用」；`wiz.use.8b` = 端口默认 daemon+10000，改完「保存并应用」；
   `wiz.s4.lead` 同步去掉「点『应用指向』」（否则同一张卡片里两句话互相矛盾）。中英各一份。
2. 文案要成立，代码得跟上：`applyAndRestart` 现在会在写 `.env` 之后**按页面保存的选择写插件指向**
   （`attachUpstream()` 的严格形态）。之前只有状态区「应用指向」和服务启动时的自动形态
   （`auto: true`，它在 `cloud` / 手改的 foreign 目标前会主动退让）会写这个文件 —— 于是「改完保存并应用」
   会出现「页面上写着本地、插件配置文件里还是云端」的静默不一致。严格形态在这里是对的：
   按下 Apply 就是那个决定；自动形态继续保留它的谨慎规则。
3. 已知缺口（本次未动，需要维护者定）：第 8 步的「保存并应用」还缺一半 —— 记忆控制台的端口存在
   patch 行里，`applyWrites` 不写它，`applyAndRestart` 也只重启 daemon，所以改端口后控制台不会自己
   换到新端口（旧文案正是这么说的）。两条路：在 apply 里补「控制台端口变了就重起控制台」
   （需要记录上次启动端口），或把这半句改回「保存后重启控制台那一行」。
4. 四门全绿，`node --check` 两半皆 0。

## 0.8.55 — 未发布（使用说明补齐「先装再指向」与侧边栏入口；控制台地址会跟随变化）

1. 第 6 步顺序改成维护者要求的「先安装，再配置指向」：`wiz.s4.lead` = 先装上 Hindsight 插件，
   再配置它指向哪里，最后保存并应用；`wiz.use.6a` = 在状态区「组件」的插件行点「安装」
   （没装之前指向只是一个没人读的设置）；`wiz.use.6b` = 装好再回配置区选「Hindsight插件指向」并保存并应用。
2. 第 8 步补上侧边栏入口：`wiz.use.8a` = 侧边栏导航里点「记忆控制台」就进这个页面；状态区「服务」
   里那一行显示端口——点端口用外部浏览器打开，点网址是复制网址。
3. 控制台的网址会变：它由 daemon 端口推导（daemon 端口 + 10000，或「默认服务端口」里填的值），
   daemon 换端口重启、或那个端口被改过，它就跟 着变。面板原来只在挂载时解析一次，于是会出现
   「别的行都说服务在跑、帧里却是连接错误」。现在加了一条只读复读：挂载后每 8 秒、以及窗口重新
   获得焦点时再问一次 `/hindsight/open?id=console&json=1`，**地址真的变了才重渲染**（`setUrl` 用
   函数式更新比较），复读失败则保留屏上已有的地址，不会把帧清空。手动「刷新」仍在。
4. 这段复读在离线门里是空转的：门的 `useEffect` 会直接执行、但沙箱里没有 `window` / `setInterval`，
   所以代码里两处都做了存在性判断（`typeof`），否则门会抛错或挂住。
5. 四门全绿，`node --check` 为 0。

## 0.8.56 — 未发布（求星行按参考插件 dsh-win-pwsh7 重构成独立 section）

维护者要求：求星行参考插件 `dsh-win-pwsh7` 的求星行实现重构。

1. 位置：原来它是配置页最后一个 `<p class="hs-foot">`，等于在一张表单里讨一个 star。现在它是
   `plugins.detail.section` 的**独立一条**，`id` `hindsight-studio.star`、`order: 80` —— 状态卡在 50、
   市场来源行在 90，所以视觉上是「状态卡 → 求星行 → 查看仓库」，与参考插件一致。
2. 组件：新增 `StarSection`，`<section class="hs-star">` + `<p class="hs-star-line">`；样式照参考插件
   那一行（`margin:8px 2px 0; padding-top:10px; border-top:.5px solid var(--dsw-alias-border-l2);
   color:label-tertiary; 12px/18px`）。`⭐` 仍在字典文案里，不引入图标。
3. 过滤：把状态卡里的 subject 判断提成共享的 `ourSubject(subject)`（`item` 先排除、包名不符排除、
   关闭的 bundle/row 排除），状态卡与求星行共用一份 —— 别人的插件页上不会出现我们的求星行。
4. 门：`plugins.detail.section` 现在有两条，查找改成按 id 找（原来按 name 找，会静默只拿到第一条）；
   新增求星行断言：id、order 80、必须排在状态卡之后、item / 外来包 / 已关闭三种 subject 都必须渲染
   `null`、本包必须渲染出东西。注册数从 4 变 5。
5. 门里踩到一个坑：`⭐` 不能靠渲染结果断言 —— 桩翻译器会把 key 原样画出来，`paintText` 里自然没有
   ⭐。改成断言**字典里的** `zh.star` 含 `⭐`，这才是这句文案的真实来源。
6. 四门全绿（client 5 个槽位注册），`node --check` 为 0。

## 0.8.57 — 未发布（全面自检第一批：七个会给出错答案或点不到按钮的缺陷）

一次通读全仓的自检（Host 3058 行、Client 2977 行、四道门、31 个文档），先把「看到错结果」与
「按钮够不着」的一类修掉。每条都是现场取证后改的，不是猜的。

1. **`postgres start|stop` 永远回 `no-instance`**：pg0 把实例目录命名为 `hindsight-embed-<profile>`
   （`docs/testing.md:172` 实测、`docs-private` 的取证记录同样），而写配置那条路用的是这个名字，
   启动/停止那条路写成了 `instances/<profile>/data` —— 少了前缀，于是对一台装好的 PostgreSQL 判
   「没有实例」。两处改为共用一个 `pgInstanceDir(layout, profile)`，从结构上不再可能分叉。
2. **选 `rrf` 会让安装闸门永久拒绝**：`applyWrites` 在 rrf 模式下只写 provider、不写
   `HINDSIGHT_API_RERANKER_COHERE_BASE_URL`（本地融合本来就没有地址可送），而 `configGate` 判
   「rerank 开着却没地址」→ engine / postgres 的安装与启动全部 `config-incomplete`，`warmUpAll`
   直接放弃，前置卡的 config 行永远黄。闸门现在把「关闭」与「provider 为 rrf」同样视为不需要地址。
3. **重启等在一个从没被监听的端口上**：`applyAndRestart` 先写 `.env`（含新的 `HINDSIGHT_API_PORT`），
   之后才 `contractLayer()` 取端口 —— 拿到的是**新**端口，`waitPortClosed` 立刻返回 true，旧 daemon
   还占着旧端口，紧接着 `start` 与它抢。现在活动端口在写文件**之前**取（`envPort` 优先进制，与全
   文件其它探测一致）；而且端口没关就不再发 `start`，改为回报 `port-busy`。
4. **使用说明弹窗把按钮挤出屏幕**：`.hs-modal-body{overflow:auto}` 早就写好了，但没有任何渲染引用它，
   步骤正文直接塞进 `max-height:86vh` 的卡片里，长步骤一溢出，「下一步 / 完成」就点不到。现在正文
   包进 `hs-modal-body`，并补 `flex:1 1 auto; min-height:0`（flex 子项默认 `min-height:auto`，不补
   这条 `overflow` 不生效），头尾两栏加 `flex:none` 不被压缩。
5. **两个轮询链在面板关掉后继续跑**：服务动作与组件动作都是递归 `setTimeout` 轮询 `/hindsight/job`，
   定时器不进 ref、没有卸载守卫，而同函数的秒表有 cleanup。加一个 `alive` ref：`run()` 入口、两个
   `done()`、两处 `setTimeout` 前都判一次；`act()` 的 promise 仍然无条件 resolve，否则 `actAll` 的
   `await` 会挂住。
6. **`outcome()` 的三元两支返回同一句**：`skipped:「already-running」` 与 `wipedData:true` 可以同时
   出现（Host 的大版本升级路径就会这样），这时「数据目录已重建」永远不显示 —— 把「升级成功、数据没了」
   说成了「本来就在跑」。真分支现在拼上 `st.comp.pgWiped`。
7. **前置句答非所问**：上游插件没装时渲染的是「安装引擎前必须完成所有模型配置」，而条件是「插件没装」。
   新增 `st.leadNoUpstream`（中英各一条），指向状态区「组件」里的安装按钮。
8. 门：桩 React 缺 `useRef`，加了 `alive` 之后 `check-client` 以 `useRef is not a function` 崩掉（这是
   桩不完整，不是代码错）。补上 `useRef` 与 `setInterval`/`clearInterval` 的哑实现 —— 真实 8 秒定时器
   会让门挂 8 秒，而门没有时间轴。
9. 四门全绿（manifest / client / service / docs），`node --check` 两处为 0，19 处替换脚本逐条断言
   「恰好命中一次」。

## 0.8.58 — 未发布（自检第二批：第五道门、两处永远清不掉的漂移、控制台三态、同源栅栏）

这一批做的是「机制」：一处会反复漏的清单，变成一道门；两处点多少次 Apply 也消不掉的假告警，
找到真因；面板终于能说清自己是哪种状态；以及给 `/hindsight/*` 补上它一直没有的请求栅栏。

1. **第五道门 `tools/check-consistency.mjs`**（已接进 `npm run check`）：跨文件一致性是原来四道门
   都够不着的一类 —— `check-manifest` 只从 patch 行里读行 id，`check-service` 不打开 patch 文件，
   `check-client` 两者都看不见。门核对三件事：`Config` 的 22 个叶子与 `cordis.patch.yml` 的出厂值
   一一对应；`ROW_WRITABLE`、`DRIFT_FIELDS` 的每条路径都在 schema 里；`DRIFT_FIELDS` 映射到的
   effective 字段真的被读得到。另有一条派生白名单：`rerank.mode` 允许不在 `EFFECTIVE_KEYS` 里，
   但必须以 `effectiveConfig` 里的 `mode: rerankModeOf(` 为证 —— 删了那段函数，门就红。
2. **补上 `embedding.batchSize` 的出厂值**：字段写在 schema 里（能出表单）、写在漂移表里（能比）、
   却不在 patch 行里（没有默认值），四道门全绿放行。这是新门抓到的第一个真缺陷，变异实验
   （删掉那行默认值）已证明它会红。
3. **`embedding.baseUrl` 的自动修正现在会回写配置区**：Apply 会把 `/api/v1` 修成
   `/compatible-mode/v1` 写进 `.env`，但配置区的值仍是原样，而漂移规则正是拿这两个值比 —— 于是
   「1 处不一致」永远消不掉。修正后同时写回 row（`embedding.baseUrl` 进 `ROW_WRITABLE`），写失败
   时在返回值里留 `intentWrite`。
4. **记忆控制台三态**：`/hindsight/open?id=console&json=1` 现在一并回答 `engine`（引擎装了没）与
   `running`（页面应答没有），面板据此分「引擎还没安装」「引擎在、控制台没起来」「运行中」。原来
   这三种情况都只给一个地址，于是没装引擎时打开的是一帧连接错误，而 `panel.noUrlHint` 那句
   「先确认引擎已安装并启动」永远不会出现。停止态还带一个「启动控制台」按钮（发 service job，
   首次下载可能几分钟，由 8 秒复读自然接管）；复读也从「只有 ready 才变」改成跟随真实状态，
   否则控制台停了以后帧会一直停在 ready。
5. **`/hindsight/*` 的同源栅栏**：框架的 Host/Origin 栅栏只装在 `/api` 前缀内部，插件路由不经过它，
   于是 `/apply`、`/credentials`、`/daemon/*` 对任何能连到本机端口的页面都是可调的。现在 handler
   入口先判 `Host` 是否本站、`Sec-Fetch-Site` 是否 cross-site、`Origin` 是否本方；绑定在通配地址
   （`0.0.0.0`/`::`）时整体放行，因为那种配置本来就是对外暴露的。**这是请求栅栏，不是会话鉴权** ——
   记忆控制台可能在没有 Session 的面板里打开，所以不复刻 `/api` 的会话要求。
6. **en 词典零中文**：16 行在英文句子里嵌「」引用中文控件名，其中 6 处连控件名都不是英文界面上
   实际显示的那个（`Re-probe` vs 真实 `Probe again`、`Start everything` vs `Start all`、
   `Other configuration` vs `Other settings`、`Apply to the service` vs `Apply to service`、
   `Where the Hindsight plugin points` vs `Hindsight plugin points at`、`Choose` vs `Choose...`）。
   现在是英文引号 + 真实标签；门新增断言：en 词典的值里出现汉字或「」即红。
7. **端点白名单从「运行快照」改成「声明即登记」**：原来它只收这次运行碰巧探过的地址，结果 5 个已
   声明的端点（`test`/`service`/`job`/`apply`/`row-config`）没有任何保护，而加一句正当的调用会把
   门判红。现在白名单补齐，并新增反向断言：`client.js` 里每个 `/hindsight/*` 端点常量都必须在白
   名单里，否则门红。两条新断言都做了变异实验（en 塞中文、新增端点），确认会精确报出病因。
8. 一条我改错又被门抓回来的：`rerank.mode` 我一开始以为它也永远漂移，在 `configDrift` 里加了派生
   分支 —— `check-service` 立刻红，因为 `effectiveConfig()`（`index.js:1972`）本来就把
   `(provider, enabled)` 折成了 `mode`，我那条分支对构造数据反而更脆。已回滚，改为在门里把它登记
   为「派生字段」并附证据文本。
9. 门自身的修补：桩 React 缺 `useRef`（批一加 `alive` 后整道门崩），补上；`vm` 上下文补
   `setInterval`/`clearInterval` 哑实现。
10. 五门全绿，`node --check` 三处为 0。

## 0.8.59 — 未发布（自检第三批：Host 只发码不发句子、端口靠发现、行写入加固、文档对齐）

这一批动的是结构：一条把用户可见文案锁死在 Host 里的老问题，一条「地址变了没人知道」的根因，
一个会写坏别人配置文件的手写 YAML 写入器，以及四个口径互相矛盾的版本号。

1. **Host 出 code，Client 组句**。`prerequisites()` 的七行原本把 `detail` / `hint` 写成中文字面量，
   Host 没有词典，于是英文界面里整列中文 —— 这是词典**永远修不到**的一类。现在每行带
   `detailCode` / `detailArgs` / `hintCode` / `hintArgs`，原文保留作兜底；Client 用 `prereqLine()`
   查词典，命中即用，未命中退回 Host 的句子（判断方式是比较返回值与键名 —— 宿主翻译器 miss 时回键名）。
   新增 23 条 `pre.*` 文案，中英各一套。版本号、路径、端口这些是值不是句子，不进词典。
2. **端口从「推导」改成「发现」**。控制台地址一直是 `daemon+10000`（或配置值）算出来的，而 CLI 只在
   那个端口**空着**时才用它，被占用就往上挪 —— 三处（状态卡、控制台面板、`open` 端点）同时指向一个
   死端口，这就是「网址变了怎么办」的根因。新增 `confirmedPort(preferred, path)`：先探首选，不服就
   向上扫 20 个，命中才算找到；都没应答则原样返回推导值（「没在跑」也要说出用户配的那个号）。
   顺带修了服务层两个外部代理行的端口来源：原来读 `process.env.HINDSIGHT_API_LLM_BASE_URL`，而
   `daemonEnv()` 恰好主动剥掉所有 `HINDSIGHT_API_*`，所以那里永远读到 `undefined` → 硬编码 9020/9019。
   现在读 daemon 自己的 `.env`，rerank 还优先用 shim 真实监听的端口（`rerankShimPort`）。
3. **行写入器加固**（`writeRowConfig`）。三个真缺陷：① 写入依赖行里**已经有** `config:` 块，没有就写
   到块的兄弟位置，读取器看不见 → 报 `verify-failed` 却不说为什么（现在会先补上 `config:`）；
   ② 值原样落盘，`E:/a#b` 会被 YAML 当注释截断、`yes` 会变布尔（现在走 `yamlScalar()`：数字与布尔
   保持裸写，其余单引号转义，读取器本来就会剥引号）；③ 备份「存在就不覆盖」，于是回滚目标永远是几周前
   的第一次状态（现在每次写前覆盖，`.env` 的备份同样处理）。
4. **第六道门 `tools/check-row-writer.mjs`**：上面三条只会在真实往返里暴露，所以这道门在临时 profile
   目录里写、再用**真的** `patchRowConfig()` 读回来，顺带断言邻行不被改动、重复写不产生重复键、
   备份是「上一次写之前」的状态。变异实验（把 `yamlScalar` 换回裸值）确认它会精确报出两条引号断言。
5. **`check-consistency` 补第 5 节**：`pre.*` 是动态取的键，四道老门都看不见 —— Host 改个码名，页面
   会永远显示码名或退回中文原文。现在双向核对：Host 发的每个码都要有文案，Client 定义的每条文案都要
   有行发它。两个方向的变异实验都确认会红。
6. **文档口径统一**：`package.json` 的 version 是 0.4.0，`CHANGELOG` 到 0.8.58，README 说 0.7.0，
   `docs/guide/configuration.md` 说 0.6.0 —— 四个数并存。现在 version 跟最新条目走；README 的「五组
   19 个字段」改成「五组 22 个字段」并写出真实组名（基础 / 会话模型 / 嵌入模型 / 重排模型 / 其它设置）；
   「部署前置六项」改成实际渲染的五行（PostgreSQL 与引擎是组件）；`docs/testing.md` 从「四套门」改成
   六套并写清各自的职责与 CI 现状；`architecture.md` 的路由表从 3 条补到 14 条（0.8.x 加了 11 条从没
   登记），并补上同源栅栏一节的说明。
7. **`README.en.md` 重写**：它停在 M0，还写着「declares no `Config`」「状态数据面未实现」—— 与代码
   完全相反。现在与中文 README 同源同事实。
8. **`package.json` 的 `files` 补上 `docs/`**：README 链了 6 个 docs 文件，而发布清单不含目录，装上
   包以后那些链接全是死的。门的 `requiredFiles` 逐字照抄了旧清单，等于把遗漏钉成了规则。
9. **两处历史记录按事实更正**：0.8.50 与 0.8.51 的条目声称门里加了 `NativeSwitch` / `saveWarmUp` /
   `switchRow` / `secretRow` 等断言，核对后那四个词在门里**从未出现**。保留原文的意图，标出「2026-11-16
   核对后更正」，而不是悄悄改写。
10. 六门全绿，`node --check` 四处为 0。

## 0.8.60 — 未发布（卸载 PostgreSQL 时删到一半报 EPERM：根因与修法）

维护者截图：「PostgreSQL」行点「卸载」后，详情页底部报
`EPERM: operation not permitted, unlink 'D:\\...\\pg0-installation\\18.1.0\\bin\\icuuc77.dll'`。

现场取证（只读）：`postgres.exe` 有 **21 个进程**在跑（07:05 启动，路径正指向被删的目录），
`pg_ctl.exe` 已被删掉，`postgres.exe` 与 `icuuc77.dll` 还在，安装目录只剩 12 文件 / 56.6 MB
（完整约 162 MB），**数据目录完好**（1474 文件 / 69.3 MB），`postmaster.pid` 的主进程是 2748。

1. **根因一：卸载不看它在不在跑**。`componentAction('postgres', 'uninstall')` 是裸的
   `rm(pgInstall, { recursive: true, force: true })` —— Windows 不允许 unlink 一个被活进程映射的 DLL，
   于是删到 `icuuc77.dll` 就停了，留下一个残缺安装。现在先读实例的 `postmaster.pid`、再用
   `process.kill(pid, 0)` 确认那个 pid 是否真的活着（崩溃会留下过期的 pid 文件），活着就拒绝并回报
   `pg-running` + `pid`。
2. **根因二：`fs.rm` 的 `force` 只忽略「不存在」**，不忽略「被占用」，而调用方没有任何 catch，
   于是 errno 原文直接进了页面。新增 `removeTree()`：EPERM / EBUSY / EACCES → `files-in-use` +
   `path` + 原文，其余 → `remove-failed`；engine 的卸载同样改走它。
3. **根因三（这条才是让人走到卸载那一步的原因）**：PostgreSQL 行的「启动 / 停止」看的是
   `daemonRunning`，不是 PostgreSQL 自己。于是服务器明明在跑、按钮却显示「启动」，页面没有任何
   「停止」可按，唯一的动词就是「卸载」。现在 `componentState().postgres` 带 `running`（来自
   `postmaster.pid`），按钮与状态词都跟它走：`可用 · 运行中`，有「停止」，且运行中时「卸载」禁用。
4. **`stop` 在 `pg_ctl.exe` 已经不在时要还能用**：这次现场正是「pg_ctl 被删、服务器还在」，旧代码
   直接回 `no-instance`，等于把用户锁死。现在 pid 活着且 `pg_ctl` 缺失时走 `taskkill /PID`（不带 `/F`
   是 console close，PostgreSQL 会 fast shutdown），失败再 `/F`，还失败才回报 `stop-failed` + pid。
5. 三条新文案（中英各一）：`st.comp.pgRunning` / `st.comp.filesInUse` / `st.comp.stopFailed`，
   并把 `pg-running` / `files-in-use` / `stop-failed` 接进 `refusal()` 与 job 路径的 `outcome()`
   —— job 记录现在转发 `pid` / `path` / `detail`，否则页面只能打印错误码。
6. 六门全绿（manifest / client / service / consistency / row-writer / docs）。

**这次也暴露了我自己流程上的两个问题，都记在这里**：

1. 第一版客户端补丁脚本设计成「全部锚点命中才写盘」——这是对的——但它对**每一处**成功都打印了 ok，
   而其中一处（`stateText` 的锚点漏了两行注释）失败后整批作废。于是日志上 5 个 ok、1 个 FAIL，
   看起来像「只有一处没改」，实际是**五处全没写**。维护者截图里的「按钮还是启动」「红字还是 `pg-running`」
   就是这个：内容没进文件，而 ok 行来自内存里的替换。教训是「ok」必须在**落盘之后**、按文件实际内容复核
   才打印（后来补跑时加的 `pg-running: 3 occurrence(s)` 计数就是在做这件事）。
2. 批量改 CRLF 文件时，只在开头归一化一次、结尾还原一次；**不要**在每一处替换后转换回 CRLF，
   否则下一处的多行锚点就匹配不到（0.8.59 之前踩过一次同样的坑）。

## 0.8.61 — 未发布（组件状态收敛为三态：可用 / 已启用 / 未检测到）

维护者要求：组件状态只保留这三个词。改前词表里有五个，而且「运行中」是上一版临时加的
（`可用 · 运行中`），读起来像两个状态粘在一起。

1. `st.comp.availableRunning`（`可用 · 运行中`）改为 `st.comp.enabled`（`已启用` / `enabled`）；
   `st.comp.unmounted`（`未挂载`）删除 —— 一个装了但没被 profile 挂载的插件，就是「可用但没启用」，
   不需要第五个词。
2. 「已启用」的判据按组件各自的事实，但只用一个 `live` 变量表达，状态词与按钮共用它 ——
   上一版正是两套判断（状态词看 `item.running`、按钮看 `daemonRunning`）才出现「显示运行中、
   按钮却是启动」：
   - 插件：`item.mounted`（profile 挂载了它）
   - 引擎：`daemonRunning`（daemon 在跑就是在用它）
   - PostgreSQL：`item.running`（它自己那个 `postmaster.pid`）
3. 「卸载」在 `live` 时禁用，现在对引擎也成立：engine 的卸载是删整个 `uvCache`，daemon 正在用它时
   删与 PostgreSQL 那次 EPERM 是同一类事故。
4. 纯 Client 侧改动：**刷新页面即可生效，不需要重启实例**（Host 侧的 `postgres.running` 上一版已经生效）。
5. 六门全绿。

## 0.8.62 — 未发布（使用说明弹窗：每一步正文开头补标题）

维护者截图反馈：弹窗正文直接开始就是一句话，感觉整页没有标题。

1. `stepBody()` 现在在正文第一行渲染本步的名字（`存储根目录：`、`会话（LLM）模型配置：`……），用
   `wiz.bodyTitle`（`{name}：` / `{name}:`）拼接，名字仍取自 `GUIDE_STEP_KEYS`，与头部那行进度
   （`3 / 8 · …`）同源 —— 两处不可能说不一致。
2. 头部那行是 12px 三级灰的进度文本，不像标题；正文标题用 13px/600 主色（`.hs-body-title`），
   并且只在这一处加粗，没有给每一段「怎么做 / 现在」都加层级。
3. 纯 Client 侧改动，刷新页面即可生效。
4. 六门全绿。

记一笔流程教训：第一版把 `stepBody` 从箭头表达式改成块体，后续行没跟着缩进；第二版用「8 空格行统一
加 2」修正，结果把嵌套层级一起抬平了（`wide: true` 与 `h(FactList, {` 变成同级）。最后整块重写才对。
没有 AST 时，局部缩进修补不可靠 —— 宁可整块替换。

## 0.8.63 — 未发布（「启动时预热引擎」不再等于「首次静默安装 1.8 GB」）

维护者问：没点安装，为什么引擎自己装上了。查实例日志（`09:00:30Z host half active` → 1 秒后 `uvx`
起 → `09:03:42Z autoStart failed at daemon: unknown`）：**改 profile patch 触发了这一行的热重载**，
插件重新 activation，`ctx.effect` 里的 `warmUpAll()` 跑起来，而出厂 `service.autoStart` 是 `true`。

1. **`warmUpAll()` 现在只预热已经在盘上的东西**：先看 `detectEngineVersion(uvCache)` 与
   `hasSubdirectory(pgInstall)`，任一缺失就 `{ ok: true, skipped: 'not-installed' }` 直接返回。
   首次安装是 204 个包、约 1.8 GB，它属于组件区那个有滚动进度的「安装」按钮，不属于一个叫
   「启动时预热引擎」、却会在每次改配置时触发的开关。
2. **配置不全从「失败」改成「跳过」**：`config-incomplete` 本来是一个状态（页面会说哪几个框空着），
   原来返回 `{ ok: false }` 而 error 为空，日志就打成 `autoStart failed at ?: unknown`。
3. **失败时带上证据**：`serviceSpawn` 在非 0 退出码时只有 `code`，没有 `error`，于是「daemon 起了、
   命令却非 0 退出」被记录成 `unknown` —— 那次正是这样（9077 已 healthy 而日志说失败）。现在回
   `error: exit <code>` 加 `tail`（子进程最后一行），日志形如
   `autoStart failed at daemon: exit 1 — <last line>`。
4. 六门全绿。纯 Host 侧改动，**要重启实例才生效**。

同轮还做了一次完整出厂化（不是代码改动，记在这里备查）：停 daemon 与 PostgreSQL、删整个存储根
（`uv-cache` + `pg0` + `pg0-installation`）、删 `~/.hindsight/profiles/dsh-hindsight.env` 与锁/日志、
并把 profile patch 的这一行重置回 `cordis.patch.yml` 的出厂值（22 个叶子，用插件自己的
`patchRowConfig()` 复核）。

## 0.8.64 — 未发布（三类地址各自的形态，以及重排适配层到底在哪一层）

维护者提了两件事：向量化与重排序用的是**模型类型专用的 API 地址**，而配置项没有区分；以及**协议**
也要说清，尤其重排有适配层。核对后两处都成立 —— 三个地址在实现里形态不同，文案却当成一种；而
「协议锁定 cohere」这句话会让人以为要填一个 Cohere 服务。

### 一、地址形态

| 字段 | 实际要的形态 | 插件怎么用它 |
| --- | --- | --- |
| 会话模型 `model.baseUrl` | 到 `/v1` 或 `/compatible-mode/v1` | 后面拼 `/chat/completions` |
| 嵌入 `embedding.baseUrl` | 嵌入接口的 base，到 `/v1` 或 `/compatible-mode/v1`，**不带** `/embeddings` | 后面拼 `/embeddings`；以 `/api/v1` 结尾时会试一次 `/compatible-mode/v1` |
| 重排 `rerank.baseUrl` | 厂商的**完整重排端点**（百炼是 `…/api/v1/services/rerank/text-rerank/text-rerank`） | `rerankEndpoint()`：以 `rerank` 结尾原样用，否则补 `/v2/rerank` |

1. `f.embeddingBaseUrlHint` 原来写「与对话模型同一家的兼容端点即可」—— 会让人直接抄对话模型那个 `/v1`
   地址，而嵌入要的是自己的 base。现在写明边界、给出百炼与 OpenAI 两个真实例子，并说明 `/api/v1` 会被
   自动换一次。
2. `f.rerankBaseUrlHint` 原来只说「仅 native 模式使用」。现在写明要填厂商完整端点、给出百炼那条长路径，
   并说明「以 `rerank` 结尾原样用，否则补 `/v2/rerank`」。
3. `f.apiBaseUrlHint` 补「不要带 `/chat/completions`」，三类地址边界一致。
4. **placeholder 也错了**：原来所有 `*.baseUrl` 共用「留空 = 引擎默认（OpenAI 官方端点）」，等于说嵌入与
   重排留空也走 OpenAI。现在三张卡各有自己的 placeholder（就是各自的真实形状）。

### 二、协议与适配层

5. `f.rerankProtocolHint` 原来只有一句「锁定 cohere：Hindsight 按 Cohere /v2/rerank 协议调用」，读起来像
   「请填一个 Cohere 服务」。真实链路是：daemon 只会说 Cohere，**远端地址由插件自带的适配层在本机翻译**
   —— `applyWrites` 把 `HINDSIGHT_API_RERANKER_COHERE_BASE_URL` 写成 `http://127.0.0.1:<shim>`，把你填的
   厂商端点记在 `HINDSIGHT_RERANK_UPSTREAM`，适配层负责 Cohere ↔ 厂商 native 的双向转换。填的是本机地址
   则直连、不经过适配层。这段现在写在协议行下面。
6. `f.rerankModeHint` 与使用说明第 4 步同步补「远端地址经本机适配层翻译」，`f.rerankModelHint` 说明
   「只在 native 且有地址时才读」。
7. `f.embeddingProtocolHint` 补上它要求的请求形状（`{model, input}`）与「厂商私有嵌入协议不能直连，要用它的
   OpenAI 兼容入口」；`f.apiProtocolHint` 补上 `/chat/completions`。
8. 「必填」本身不用改：`configGate()` 已把 `HINDSIGHT_API_EMBEDDINGS_OPENAI_BASE_URL` / `..._MODEL` /
   `..._API_KEY` 与 rerank 地址列为缺项，缺一个就 `config-incomplete`；rrf 模式在 0.8.58 起不再要求地址。
9. 纯 Client 侧改动，刷新页面即可。六门全绿。

## 0.8.65 — 未发布（服务区里的 Rerank 适配：它是本插件自己的进程，而且以前一直在「未启动」）

维护者要求：服务里加上 Rerank 适配。核对时发现两件事，第二件是真 bug。

1. **它一直在误报「未启动」**。适配层只接受 POST：
   ```js
   if ((req.method ?? 'GET').toUpperCase() !== 'POST') { reply(405, { error: 'method-not-allowed' }) }
   ```
   而服务层对每一行都探 `/health`（GET），于是拿到 405、判 `state: down`。日志里明明写着
   `rerank adapter listening on 127.0.0.1:9078`，页面上却是一个灰点 —— 这行形同不存在。现在它先答
   `GET /health` → `{ ok: true, service: 'rerank-adapter' }`，再走原来的 POST 逻辑。
2. **它被标成「外部进程」**。`serviceLayer` 里那一行写的是 `managed: 'external'`，而
   `SERVICE_GROUPS` 里根本没有 rerank 这个 CLI 组 —— 它从来不是外部脚本，是本插件在 `ctx.effect` 里
   `startRerankShim()` 起的子服务。现在 `managed: 'plugin'`，Client 侧标注「本机适配层」，只有真正的
   外部进程（LLM 代理）才写「外部进程」。
3. **端口改用唯一真相**：`rerankShimPort`（`server.address().port`）优先，其次才是配置里的地址端口；
   两者都没有时不再探端口 0，而是直接 `{ state: 'down', error: 'not-listening' }`，并把 `port` 留成
   undefined，页面显示「—」而不是一个假端口。
4. 文案：`st.f.rerank` 从「Rerank 代理」改为「Rerank 适配」；新增 `st.pluginManaged`（本机适配层 /
   local adapter）；`st.leadExternal` 从「外部进程有 N 个没在跑」改为「另有 N 个服务没在跑，本插件的
   启动/停止不覆盖它们」—— 现在这类里既有外部进程也有本机适配层，原句不再成立。
5. README 的服务层那句同步：原来写「两个适配层标注外部进程（它们来自你自己的脚本）」。
6. 六门全绿。Host 侧改了 shim 与 serviceLayer，**要重启实例**才生效。

## 0.8.66 — 未发布（Rerank 适配和其它可管理服务一样：有启动 / 停止）

维护者指出：既然它不是我以外的进程，就该和别的非外部服务一样。上一版只把它正名了，没有把启停给它。

1. **生命周期从 effect 提到模块级**：`rerankStop` / `rerankSay` 两个模块级变量，activation 时
   `rerankSay = say` 并调用 `rerankStart()`；`ctx.effect` 的 disposer 仍负责 `rerankStop()`。
2. **`serviceAction` / `serviceActionJob` 认识 `rerank`**：它不是 CLI 组（`SERVICE_GROUPS` 里没有它），
   所以两个入口都加了分支走 `rerankAction(action)`；job 形态同样把结果写回 job 记录，页面照旧轮询。
3. **停 = 关掉 listener，起 = 新建一个**：已关闭的 `http.Server` 不能再 `listen`，所以 `stop` 丢弃它、
   `start` 重建 —— 这正是 `startRerankShim` 返回 disposer 的含义。
4. **`start` 会等 listen 完成再回报**：`server.listen` 是异步的，若提前返回，页面会说「已启动」而
   `rerankShimPort` 仍是 undefined，那一行立刻又变灰。新增 `waitForShimPort()`（50ms 轮询，3s 上限），
   超时回 `listen-failed`。
5. **服务行开始发 `controllable`**，客户端四处判断从 `managed === 'cli'` 改为读这个标志：行内启停按钮、
   「启动全部 / 停止全部」的可用性、`actAll` 的筛选、状态卡顶部引导句的归类。这样「谁归我管」是 Host 说的，
   不再是页面按 owner 字符串猜 —— 上一版正是靠猜，才把适配层当成外部进程。
6. **启动顺序把它排到最前**（`rank: { rerank: -1, ... }`）：daemon 的 `.env` 里写的是适配层地址，
   它必须先监听，否则「启动全部」的第一步就让 daemon 指向一个还没起来的端口。
7. README 的「三个可以启动/停止」改为四个，并说明适配层的启停由本插件执行。
8. 六门全绿。Host 侧改动，**要重启实例**。

## 0.8.67 — 未发布（Rerank 适配改为「内部适配层」，不带启停）

维护者决定：不需要启停按钮，定性为「内部适配层」。所以 0.8.66 里为启停加的那一层全部撤回，只留定性。

1. 撤回 `rerankAction()`，以及 `serviceAction` / `serviceActionJob` 里的 `rerank` 分支 —— 它们只为
   那对按钮存在，留着就是死代码。`serviceActionJob` 的守卫与 `serviceSpawn(...).then(...)` 结构恢复原状。
2. 服务行 `controllable: false`，与 LLM 代理由此并列：两者都不参与启停。「启动全部 / 停止全部」与顶部
   引导句的归类仍读 `controllable`，所以适配层自然落回「另有 N 个服务没在跑」那一句。
3. 文案：`st.pluginManaged` 从「本机适配层」改为「内部适配层」（en: internal adapter）。
4. 启动顺序撤回 `rerank: -1` —— 只有参与 `actAll` 的行才谈得上顺序。
5. **保留** `rerankStart()` / `waitForShimPort()` / 模块级 `rerankStop` / `rerankSay`：activation 现在通过
   `rerankStart()` 启动适配层并等 listen 完成，比原来内联「起 server 然后不管」更准确，与启停无关。
   `stop` 能力也还在，只是唯一调用者是 `ctx.effect` 的 disposer。
6. README 的「四个可以启动/停止」改回三个，并写明适配层随插件启停、因此没有按钮。
7. 六门全绿。Host 侧改动，**要重启实例**。

## 0.8.68 — 未发布（「Hindsight插件指向」移入基础配置，并排在预热开关之前）

维护者要求：这一项属于基础配置项，而不是「其它配置」。

1. `plugin.target` 与 `plugin.url` 从 `other` 组移到 `base` 组。带 `plugin.url` 一起是因为它们是同一个答
   案的两半：选 `custom` 才需要地址，拆到两张卡里会让人以为地址在别处配。
2. 顺序按「先决定记到哪，再决定要不要预热」排：存储根 → 插件指向 → 指向地址 → 启动时预热引擎。
   预热开关只有在**有东西要启动**时才有意义，排在指向之后读起来是因果而不是并列。
3. 组说明同步：`g.base.hint` 从「数据放哪、开机预不预热」改为「数据放哪、开机预不预热、上游插件指向
   哪里」；`g.other.hint` 从「端口、profile 与进阶项」改为「端口与 profile」（那里现在只剩这四项）。
4. 使用说明第 6 步指的是「配置区「其它配置」」，一并改为「配置区「基础」」，否则弹窗会把人在旧的卡片
   名上找。
5. 纯 Client 侧改动，刷新页面即可。六门全绿。

## 0.8.69 — 未发布（使用说明第 8 步：记忆库由引擎自己管，不是要配的前置项）

维护者要求补一条：记忆控制台里的记忆库由 Hindsight 引擎自行管理，会自动按会话新建，不是前置配置项。

1. 第 8 步新增 `wiz.use.8d`：记忆库不用自己建 —— 引擎按会话自动新建（默认按 git 项目命名，来自
   `coding-agent.json` 的 `bankIdTemplate: coding-agent::{gitProject}`），所以建库不在部署前置里，
   第一次写入记忆时它就会出现。
2. 这句放在第 8 步末尾，紧跟「控制台只是一个页面」那条之后：两条都在回答同一个疑问 —— 看到记忆控制台
   空着，是不是还有一步没做。
3. `check-client` 的第 8 步切片加入 `wiz.use.8d` 作为 needle；变异实验（摘掉渲染调用）确认它会报
   `the console step of the usage dialog lost 'wiz.use.8d'`，不是空断言。
4. 纯 Client 侧改动，刷新页面即可。六门全绿。

## 0.8.70 — 未发布（发布前跨平台清理，以及一道一直在读真实磁盘的门）

维护者 Windows 端验收完成，要求确认是否全 PC 端可用。逐行扫了两半的平台假设，修掉六处；顺带发现
`check-service` 的「离线」沙箱其实指向真实磁盘。

### 一、平台假设（会让 macOS / Linux 功能残缺的）

1. **`pg_ctl.exe` 只有 Windows 有**：`postgres start|stop` 用 `${…}/bin/pg_ctl.exe` 探测二进制，POSIX 上
   永远 `existsSync` 为假 → 回 `no-instance`，即「装好了也起不来、停不掉」。改为两个名字都找
   （与既有的 `pg0Binary()` 双名写法一致），并把 `!existsSync(pgCtl)` 改成 `pgCtl === undefined`，
   否则 `existsSync(undefined)` 会抛。
2. **`stopByPid` 用 `taskkill`**：那是「`pg_ctl` 已被删、服务器还在跑」的兜底路径，POSIX 上没有这个命令。
   现在非 win32 走 `process.kill(pid, "SIGTERM")` —— 同一个礼貌请求，PostgreSQL 会 fast shutdown。
3. **`uvx` 探测与 `uvxPath()` 都写死 `.exe`**：`~/.local/bin/uvx.exe`。POSIX 上永远判「未安装 uvx」，
   除非 PATH 恰好有（那是有 `onPath` 兜底才没报）。两处都改成两个名字都找。
4. **`storageLayout()` 在 POSIX 上会把反斜杠改写成分隔符**：`E:/data` 与 `E:\data` 在 Windows 上同一个
   目录，所以那里归一化是对的；POSIX 上反斜杠是合法文件名字符，改写会凭空造出两层目录。现在只在
   win32 归一化。
5. 已经正确的部分（核对过，未改）：`homeDir()`（`USERPROFILE` → `HOME`）、`documentsDir()`（注册表只在
   win32 走，其余 `~/Documents`，不存在就建）、`launchExternal()`（win32 / darwin / else 三分支）、
   `pg0Binary()` 双名、`uv` 缓存目录（`AppData` / `.cache`）、`SEP`。
6. 删掉 `config.placeholder` 两个死键：它们没用，值却是本机路径 `E:\FXS\Data\Hindsight`。

### 二、`check-service` 一直在读真实磁盘

7. 这道门的沙箱 patch 里写着 `storage.root: E:\FXS\Data\Hindsight` —— **维护者机器上的真实路径**。
   所以它并不离线：本机 `pg0-installation` 存在时，`prerequisites()` 会读到真的 PostgreSQL，
   `assert.equal(byId.postgres.state, "missing")` 立刻失败。这次正是这样暴露的（出厂化时装回来的那份）。
   现在 `storage.root` 指向沙箱内的 `storage/`（正斜杠写入，读回断言也同步），门的结论不再取决于
   这台机器上装了什么。

### 三、发布元数据

8. `package.json` 加 `engines.node: ">=18.17.0"`：Host 半用到 `fs.statfsSync`（18.15+）与
   `AbortSignal.timeout`（17.3+），声明出来比让 npm 猜好。
9. README 中英各加一节「平台 / Platforms」：列出七条能力在两个平台上的实现方式，并明确写「macOS 与 Linux
   没有实机验收过 —— 表里说的是代码路径，不是实测结论」。
10. `npm pack --dry-run`：34 个文件、225 kB（解包 657 kB），`docs-private/` 与临时目录都没进去，
    `docs/` 与六个门脚本都在。
11. 六门全绿。Host 侧改动，**要重启实例**。

## 0.8.71 — 未发布（误报的 LLM 行、门在受限会话里的假红、文档版本漂移，以及 CI 分支）

真实测试实例（`x50w50zv`）上五个进程全在跑、daemon 健康、数据层可读，状态卡却给出
`overall: "down"`。顺着这条误报查出四件事。

### 一、远端 LLM 地址被当成本机代理来探

1. `serviceLayer()` 拿 `.env` 里 `LLM_BASE_URL` 的端口去探 `127.0.0.1:<port>/health`：
   `https://api.commandcode.ai/provider/v1` 的端口是 443，于是探本机 443，必然失败，而
   `collectSnapshot()` 只要有一行 `!= ok` 就把整体压成 `down`。
2. 现在只有回环（或未配置）的地址才探；远端地址返回 `state: "remote"` 与 `host`，端口留空，
   行值位置显示主机名。
3. 整体判定与客户端首句都不再把 `remote` 当故障，「N/M 已启用」的分母也排除它 —— 之前会永远
   显示 4/5，看起来永远差一个。
4. 新增词 `word.remote`（远程 / remote），两种语言各一条。

### 二、`check-manifest` 在拿不到管道的环境里崩掉

5. `spawnSync(..., { encoding: 'utf8' })` 要一条管道；DSH 工具会话不允许建管道，返回 `EPERM`、
   `status = null`、两个流都是 `undefined`，紧接着的 `.trim()` 抛 TypeError —— 门崩了，
   却看不出「是环境不允许」还是「真的语法错」。
6. 现在先看 `check.error`，再退化成 `stdio: 'ignore'` 重跑一次：环境不允许时报「跑不起来」，
   不再冒充「语法错误」；管道可用时真语法错误仍带 file:line。

### 三、文档里的版本号没人管

7. README 写 `0.8.58`、MAINTAINING 写 `0.4.0`、design 的里程碑只标到 M1，而 `package.json` 是
   `0.8.70` —— 三处全部绿着通过。
8. `check-consistency` 新增第 6 段：两个 README 的状态行与 MAINTAINING 的「当前状态」段，版本必须
   等于 `package.json`；块找不到也算失败（改一句文案不该让门失明）。

### 四、CI 与发布面

9. `.github/workflows/ci.yml` 只触发 `main`，而本地分支是 `master`、仓库还没有首个提交：首次推送
   一条门都不会跑。现在 `main` / `master` 都触发。
10. `check-consistency` 与 `check-row-writer` 接进 CI（此前只在本地 `npm run check` 里跑）。

11. 六门全绿。Host 侧改动（`index.js`），**要重启实例**；`client.js` 刷新页面即可。

## 0.8.72 — 未发布（三轮 ORC 评审：73 条发现，去重后落地 38 处）

用 open-code-review 对全仓（15 个文件、+12113 行）连跑三轮评审，按「高/中危正确性优先」修，每轮修完
跑六门（含两次变异验证：语法门与文档版本门）。

### 第一轮（29 条）

1. `.env` 的 rerank 地址与同文件注释里的契约不一致（裸 origin vs `/v2/rerank` 端点）：两处写入改用
   `rerankEndpoint()`；
2. 同源栅栏在通配地址下整体放行 —— `Sec-Fetch-Site` / `Origin` 在任何绑定下都校验；
3. `waitPortClosed` 把 5xx 当成「端口已释放」：正在排空的旧进程会被判成已退出，重启于是撞socket；
4. 「重试失败 retain」与 `/daemon` 反代用的是页面意图端口，不是 daemon 实际端口（编辑未应用时打错人）；
5. job 淘汰按插入序、连 running 一起删，页面轮询拿到 `unknown-job` 而子进程还在跑；
6. PostgreSQL 安装目录取 `readdir[0]`；`embedVersion` 直接进 argv（`hindsight-embed@<version>`），
   补齐版本形状校验、出厂值改空；
7. 控制台面板卸载后仍会 `setState`（计时器 + 延迟重载）；
8. `check-consistency` 的字面量切片改成花括号计数（原来遇到列 0 的 `}` 静默截断）；
9. CI 补 `permissions: contents: read` / `concurrency` / `timeout-minutes`。

### 第二轮（20 条）

10. **第一轮引入的缺陷**：版本目录按字符串排序（`'9.6.0' > '18.1.0'`），会把「主版本没变」判成大变，
    进而删掉 PostgreSQL 数据目录 —— 改数值比较，统一走 `newestInstalled()`；
11. 未安装任何版本时 `wipeData` 同样为真（`'' !== '18'`），首次更新会删数据目录；
12. `postgres start|stop` 也取 `readdir[0]`；
13. **同源栅栏读的是 `webServer.host`，而该服务只暴露 `register` / `getOrigin()`** —— Host 校验从未
    生效过。改用 `getOrigin()` 推导可信主机，并保留跨站与同源判定；
14. `UsageGuide` 没有卸载守卫（四个探针 + 最慢的 `/status`）；
15. 门自身：`check-service` 失败路径也清理沙箱、前置项按 id 断言而非计数；`check-manifest` 在无管道
    环境用文件重定向保留语法报错；文档版本门要求状态块里只有一个版本号；`check-row-writer` 第二次写
    改成不同值并回读；`check-client` 支持 `function` 形式 handler 与带参 `onToggle`；`check-docs` 拒绝
    `javascript:` / `vbscript:` / `data:` 链接；`package.json` 的 `files` 补上 `MAINTAINING.md`（新门读它）。

### 第三轮（24 条）

16. `getOrigin()` 不可用时栅栏回落到 `return true`（等于全放行）：改成「回环名，或 Origin 与 Host 同名」；
17. `componentState` 的 PostgreSQL 版本仍取 `versions[0]`；
18. rerank 行对「适配层没起来、`.env` 里是远端 vendor 地址」仍然探 `127.0.0.1:443`：与 llm 行同一条
    本地性规则（本地才探，远端报 `remote` + 主机名）；
19. `applyAndRestart` 在重启之前就改写 `coding-agent.json`，重启失败会把上游指到死端口；
20. 组件进度行在字典缺失时直接打印 `st.comp.<id>`（`t()` 命中失败会回键名，`?? target` 永远不触发）；
21. `check-row-writer` 的备份断言改成「与写入前快照逐字节相同」；
22. `check-manifest` 的 `name:` 扫描锚定到插入行（此前文件任何一处出现包名都算通过）；
    `engines.dsh` 的报错文案与判据对齐。

### 未修（判断与理由）

- 客户端「一键启动」的秒表按服务重置：显示问题，不影响判定；
- `check-client` / `check-consistency` 里几条「扫全文件」规则的作用域精度：注释已写明覆盖范围，改成
  作用域分析的成本高于收益；
- `engines.node` 下限：所用 API 在 18.17 都齐；
- `autoStart` 出厂默认值：`warmUpAll()` 已用 `config-incomplete` 挡住，改默认值会改变产品行为。

23. 六门全绿。`index.js` 与 `client.js` 都动了：**重启实例** + 刷新页面。

## 0.8.73 — 未发布（第四轮评审：20 条全部成立，落地 18 处改动）

第四轮走修好的插件通道（`opencode-go` 网关 + `x-opencode-session` 头），20 条：2 高 / 11 中 / 7 低。

### 高

1. **「应用到服务」的载荷缺两组字段**：`embedding.batchSize` 与 `service.apiPort`。前者让写入器把 batch
   回落成 20（`DEFAULT_BATCH_SIZE`）并覆盖页面上填的值，随后永久报「页面=100 / daemon=20」；后者让
   「默认服务端口」按 Apply 从来没写进 daemon 的 `.env`。两组一起补上。
2. **PostgreSQL `update` 直接 `rm` 安装目录**，没有 uninstall 分支的 `pgRunning` 与 `removeTree` 守卫。
   服务器在跑时 Windows 拒绝删映射中的 DLL，中途 EPERM 会留下半删状态、报的还是裸 errno。现在先判存活
   （`pg-running`），再逐目录 `removeTree`（能说出被哪个文件占住）。

### 中

3. `serviceSpawn` 的引擎版本只读 `coding-agent.json`，「引擎版本」字段是死的：页面说一个版本，uvx 跑
   另一个。改为先读本行配置，文件只作兜底。
4. 「重排模型」从未写进 `.env`（适配层与连通性测试读的是 `HINDSIGHT_QWEN_RERANK_MODEL`）：随 provider
   一起写。
5. 同源栅栏的 Origin 只认 `getOrigin()` 那一个名字：页面用 `localhost` 打开、而 origin 报 `127.0.0.1`
   时整页 403。改为与 Host 检查共用别名集合。
6. `configDrift` 缺两条豁免：`native` + 空地址会被写成 `rrf`（首次 Apply 后永久「1 处不一致」），
   `rrf` / `off` 模式下仍比较 Cohere 地址（切模式后残留的地址永远清不掉）。客户端 `SettingsPage`
   的镜像规则同步改。
7. 门自身：`check-client` 三个注册在使用前没有守卫（缺注册时 TypeError 先于报告）；`check-manifest`
   的依赖扫描漏掉多行 / 副作用 / `export … from` / 动态 `import`，同时把注释里的示例当成依赖（先剥
   注释再扫；变异验证 `import 'left-pad'` 与 `export … from 'some-pkg'` 都会红）；`check-client` 把
   正确的 `&launch=1` 也算成「页面索要了带 token 的控制中心地址」；`check-service` 的「archive 不是
   引擎」用例建了却断言在别的目录；`check-consistency` 不校验 `meta.volatile`（缺它字段就永远不可见）。

### 低

8. 删三个死物：`ROW_CONFIG`、`OFFICIAL_SPEC`、`archiveDir`。
9. 密钥里含换行会被写成多行 `.env`（等于往 daemon 环境里塞变量）：直接拒绝为 `invalid-value`。
10. `check-docs` 的 `decodeURIComponent` 遇 `100%` 抛 URIError 会带崩整道门：改成安全解码。
11. `check-consistency` 读文件用裸 `readFileSync`，文档改名会 ENOENT 崩掉而不是报「块没了」。
12. 出厂值：`model.preset: bailian` → 空（它不参与任何请求），`service.apiPort: 9539` → `9077`
    （与 `DEFAULT_API_PORT`、字段占位符、daemon 模板一致；否则全新安装一上来就是端口不一致）。

13. 六门全绿。Host 与 Client 都改了：**重启实例** + 刷新页面。

## 0.8.74 — 未发布（第五轮评审：30 条，落地 22 处改动）

30 条：2 高 / 17 中 / 11 低。两条高危都是「一个 GET 就会真的执行」：

1. **`/apply`、`/operations`、`/row-config` 不校验方法**：`GET /hindsight/apply` 会跑
   `applyAndRestart({})` —— 空载荷仍然写出非空值（provider、默认 batch、rerank 转 rrf 并清空
   upstream），于是一次预取、链接扫描或浏览器重试就能改写 daemon 的 `.env` 并重启它。三个路由改为
   非 POST 一律 405。
2. **`applyConfig` 的意图回写是死代码**：`writeRowConfig` 返回 `{ ok: false }` 而不抛异常，所以
   `try/catch` 永远走不到失败分支；而且 `changed` 为空时根本没走到那一段 —— 那恰好是「上次意图写失败
   后的第二次 Apply」。两条路径都修，并把 `intentWrite` 结果带回响应。

### 跨平台与性能

3. **uv 缓存布局**：引擎版本、pg0 版本、pg0 二进制三个读取器都硬编码 `Lib/site-packages`，POSIX 上
   uv 用 `lib/python3.x/site-packages` —— 于是 mac/Linux 上健康安装会全线显示「未检测到」、预热直接
   `not-installed`。统一走 `sitePackagesIn()`（两种布局都找）。
4. **`documentsDir()` 每次同步 `reg query`**（最长 3 s），而 `storageLayout()` 被 `/status`、
   `/prereqs`、`/components`、`/apply` 反复调用：改为进程内记忆化。
5. **组件版本查询串行**：三个 `latest*` 各带 4 s 超时，防火墙下 `/components` 要等约 12 s，期间
   「组件」轴一直是 `—`：改为 `Promise.all`。

### 客户端

6. 「应用到服务」把 `model.provider` 原样发出，而页面恒显示 `openai`；空值会被 `setEnvLines` 当成
   「删掉这一行」，于是 Apply 会把操作者设过的 provider 从 `.env` 里抹掉：载荷补 `|| 'openai'`。
7. 五个组件以**普通函数**调用渲染（`SettingsPage({...})`），hooks 被记在槽包装上：同一槽实例从
   `summary` 切到 `page` 时 hook 数量从 0 跳到 10，React 会抛「Rendered more hooks than during the
   previous render」。改为元素渲染。
8. 组件网格打印 Host 的中文 `label`（英文页里混中文），改用已有的 `compLabel()`。
9. 前置检查失败时部署轴只剩「—」，分不清「没检查」和「不用检查」：补一行
   `st.pre.leadFailed`（此前定义了却从未渲染）。
10. 拒绝码直接上屏（`no-plugin-manager`、`no-remove-entry`、`not-installed`…），有现成句子的用句子。

### 门与 CI

11. **出厂值第一次被钉住**：`check-consistency` 只收键名，所以「出厂 9539 / 代码 9077」这类漂移全绿。
    新增：`service.apiPort` 必须等于 `DEFAULT_API_PORT`，`uiPort` / `controlPort` / `batchSize` 必须是 0。
12. `sliceFrom` 先判 `undefined`（文档改名时 `readMaybe` 的结果被直接解引用，报的是 TypeError）；
    `node --check` 在 Node 18–21 不支持 ESM 解析，改为跳过并标注而不是报假语法错；
    `check-row-writer` 先清掉 `profiles/*` 形式的 argv（否则会改写真实 profile）；
    `check-client` 的 `bound` 先剥注释、并计入解构参数；求星行四处解引用加守卫。
13. CI 改为矩阵（ubuntu / windows × node 18 / 22）且只跑 `npm run check` 一个入口 —— 门列表不再抄两份。

### 未修

- `check-client` 的 `useState` 是空实现，所以状态卡的 ready 分支从未被渲染过（要重构 stub 才能覆盖，
  成本高于收益）；已在私有调研里记下。

14. 六门全绿。Host 与 Client 都改了：**重启实例** + 刷新页面。

## 0.8.75 — 未发布（第六轮评审：13 条，落地 11 处）

第六轮有 3 个文件（`check-row-writer` / `check-service` / `check-docs`）评审失败，所以这一轮的覆盖面
不含那三道门自身。

1. **高危**：配置页的「选择目录」在读取 `files[0]` **之前**就 `input.value = ''`。清空 value 会清空
   同一个活的 `FileList`，于是 `files[0]` 是 `undefined`，每次选目录都以失败文案收场——而且计数守卫
   通过了，所以无声。改成先取条目再清空。
2. **高危（门）**：`check-client` 的「已配置表单」夹具把 state 多套了一层
   （`form.state = { state: 'ready', … }`），而组件读的是 `form.state.status`。页面渲染的是只读段落，
   保存 / 应用按钮从未被点过，正是那段注释声称要覆盖的回归。夹具修正，并断言渲染结果里不出现
   `config.unavailable`。
3. 上一轮补的「部署轴失败行」没到屏幕上：行渲染只认 `state`，丢掉了 `stateText`，显示成
   `unknown ·`；汇总还显示 `0/0 就绪`。两处都改。
4. 控制台「正在启动」1.5 秒就被一次 `load()` 冲掉（那次 load 先置 `loading` 再按旧结果判 `stopped`），
   按钮重新可点、同一个启动 job 可以重复触发。启动期间不再降级，直到真的 `ready` / `absent`。
5. 连通性测试把「native + 空地址」当外部调用来探，报 `down`；而写入器把它当 `rrf`，漂移规则与两种
   语言的文案也都写着「留空即本地融合」。空地址按本地融合处理。
6. 同源栅栏：`getOrigin()` 不可用时，`Host` 与 `Origin` 同名就放行——那正是 DNS rebinding 的形状。
   改为只信回环名（代价：不暴露 origin 的宿主上的局域网绑定会被拒，已写进注释）。
7. 门：`check-manifest` 的依赖扫描只白名单 `node:`，`fs` 这类裸内建与相对导入会被误报（改用
   `isBuiltin` 并放行相对 / 绝对）；行尾 `//` 注释也会被当成真导入。
8. `check-client` 的 `called` 从原文收集、`bound` 从剥注释版本收集：注释掉的定义仍算「有」，注释里的
   名字仍算「调用」。统一用剥过注释的 `code`。
9. `check-client` 的异步 handler 抛错逃出同步 `try/catch`（unhandled rejection 会带崩整道门）：
   捕获 promise 并记成失败。
10. `check-consistency` 的花括号计数没跳过字符串与注释：值或行内注释里的 `{}` 会静默截断切片。
    先遮罩再计数。
11. 文档与清单：`docs/testing.md`、`CONTRIBUTING.md` 还写着「CI 只跑四套」；`package.json` 的
    `files` 没带 `CONTRIBUTING.md` / `SECURITY.md`，已发布的 `docs/` 里两条链接在 tarball 中断。

### 未修

- `check-client` 的 `useState` 是空实现，状态卡的 ready 分支仍未真正渲染（要重构 stub 才能覆盖）；
- `check-client` 里未使用的 `opened` 与未打桩的 `Fragment`（低危清理）。

12. 六门全绿。Host 与 Client 都改了：**重启实例** + 刷新页面。

## 0.8.76 — 未发布（第六轮定向补评：三道门自身 19 条，落地 8 处）

第六轮主评在 `check-row-writer` / `check-service` / `check-docs` 三个文件上撞到 `classification:
budget`（模型把工具轮次用光），所以单独补跑了一次只含这三个文件的评审：19 条（11 中 / 8 低）。

1. **真缺陷**：`yamlScalar()` 会按 YAML 规则把值里的 `'` 写成 `''`，而读回时 `patchRowConfig()`
   只剥外层引号、不还原双写 —— 于是含撇号的路径（`John's files`）永远写不进去：写入器自己的 verify
   失败、回滚、报 `verify-failed`。新增 `parseYamlScalar()` 还原单/双引号转义。
2. `check-row-writer` 现在真的走到三条此前没人走的分支：撇号往返（上一行那条缺陷的回归门）、
   **既有分组内新增键**（另一条 slice/bookkeeping 路径）、**回滚**（用行内换行的值触发
   `verify-failed`，并断言文件与写入前逐字节相同）。另加一道 tripwire：断言写入器报告的 `file`
   就是那个临时 profile —— 否则 `profileDir()` 的 argv 优先级会让它改写真实 profile。
3. `check-docs`：代码块只剥一次、链接扫描与锚点扫描共用同一份文本（此前 `# 注释` 落在围栏里也会被
   登记成锚点）；slug 改为「每个空格一个连字符」并对重名标题按 `-1` / `-2` 消歧（此前 `— 未发布`
   与重复的 `### 新增` 都会导致误判）；拒绝解析到仓库之外的链接。
4. `check-service`：先清掉 `profiles/*` 形式的 argv（同 `check-row-writer`），并把 patch 的恢复改到
   `finally` —— 一条断言失败会让后面所有步骤读到真实 profile 的状态。

8 条低危（三道门内部的死代码与措辞）未修，记在私有调研里。

5. 六门全绿。

## 0.8.77 — 未发布（文件选择按参考插件 dsh-win-pwsh7 重构）

1. **结构对齐**：隐藏 `<input type="file">` + 按钮 `.click()` + `__DSH_HOST_PATHS__.pathFor(file)`。
   宿主 preload 里实测只有这一个方法（`lib/preload-app.cjs`：
   `{ pathFor: (file) => electron.webUtils.getPathForFile(file) }`），没有目录选择 API —— 所以
   「隐藏 input 驱动系统对话框」是唯一可行做法，参考插件用的也是这一套。
2. **读取顺序**与参考一致：先取 `event.target.files?.[0]`，再清空 `input.value`，再判空。清空 value 会
   清空同一个活的 `FileList`，顺序反了就是「每次选目录都失败且无声」（0.8.75 修过一次，这次按参考的
   写法收进同一段）。
3. **提示语义**与参考一致：宿主没有 `pathFor` → 「请直接填」；空 / 取消 → 空目录提示；`pathFor` 抛错 →
   带原因的失败提示。
4. **修掉一个真正的取值错误**：`file.webkitRelativePath` 的第一段是**被选文件夹自己的名字**
   （`Hindsight/sub/a.txt`），所以被选目录 = 文件绝对路径的父目录、按中间段数向上爬。此前「去掉最后
   一段」在含子目录时会把字段填成恰好排在前面的那个子目录；第一版「减掉整段相对路径」又会退到父目录
   —— 四种形态（含子目录 / 文件在根 / 反斜杠 / 无相对路径）单测后定稿。
5. 目录输入去掉多余的 `multiple`：`webkitdirectory` 本身就返回整棵树。

6. 六门全绿。`client.js` 改动，**刷新页面即可**（Host 半没动）。

## 0.8.78 — 未发布（第七轮评审：32 条，落地 17 处）

两条高危都在「路径与根」上：

1. `folderOf` 假设 `webkitRelativePath` 的第一段是被选文件夹名——选盘根 / 文件系统根时不成立；文件直接在盘根时
   `parentOf` 还会留下裸 `E:`（盘相对路径）。补了盘符分隔符兜底。
2. `storageLayout()` 把 `\\server\share` 折成 `\server\share`（当前盘的根相对路径）：UNC 根一旦被选，派生的
   pg0 / uv-cache / PGDATA 全落到本机别处，daemon 静默另建一套。UNC 现在保留双前导分隔符。

中危：

3. `pgRunning()` 把 `EPERM` 当「进程不在」：别的账户起的 PostgreSQL 会被判成没在跑，POSIX 上 `rm` 会把二进制
   从运行中的服务器脚下删掉。`EPERM` 现在算活着。
4. `writeRowConfig()` 只认 base+2 的 `config:`：别的缩进被当成没有，于是插入第二个同名键，而写后自检按「最后
   一个块」比对、重复键能过。现在任何缩进的 `config:` 都算存在：正好 base+2 照用，其它深度报 `config-indent`。
5. `model.preset` 与 `service.embedVersion` 在 schema 与字段表里、却不在任何分组里——页面上根本没有这两行，
   而 Host 真的按 `embedVersion` 装引擎。补进「会话模型」与「其它设置」。
6. `folderOf` 以前把所有 `\` 改写成 `/`：POSIX 上反斜杠是合法文件名字符，会把没人选的目录写进
   `storage.root`。改为从绝对路径本身读分隔符。
7. 这两个函数原本声明在 `fieldRow` 内部（每个字段重建一次闭包、也无法单测）：搬到 `SettingsPage` 作用域。
8. `mounted` / `alive` 守卫只在 cleanup 置 false、setup 从不置 true：React 18 StrictMode 的
   mount → cleanup → mount 之后守卫永久为 false，控制台面板永远停在 loading。setup 里重新置真。
9. 端口上探从串行改并行：丢包网络下 21 次 × 1.5 s ≈ 30 s，而控制台面板每 8 秒重读一次会叠加。

门：

10. `check-consistency` 的遮罩顺序改成「先字符串、后注释」：注释先遮会把 URL 里 `//` 之后的整段吃掉，闭引号
    消失、花括号计数从错误位置开始（实测让 ROW_WRITABLE 的切片变成 1200 行）。
11. `pre.*` 双向扫描改用「剥注释、留字符串」的小状态机：注释里的码以前会变成字典必填项。
12. `check-manifest` 的临时文件回退自身没兜底（同一受限沙箱里 `openSync` 会抛）：失败记为 skipped 而不是崩。
13. `check-docs` 的围栏剥离返回 `{ text, unterminated }`：未闭合围栏以前会把文件后半段静默跳过，却报
    「全部有效」。
14. `check-client` 的端点白名单改为扫所有 `/hindsight/…` 字面量（原先只认大写 const 声明，内联与拼接都能绕过）。

配置：

15. `.gitignore` 补 `*.env` / `.env*` / `desktop.ini` / `.vscode/`（这个插件天天和密钥文件打交道）。
16. `.gitattributes` 显式声明光栅格式 `-text`（启发式判错会把图片按 LF 规范化）。
17. `.editorconfig` 把 svg 移出「去尾换行」组（SVG 是文本，`check-manifest` 也按文本读它）。

未修（判断）：

- `/components` 路径上的 `execFileSync`（15 s）与 `uvVersion()`（10 s）仍在请求线程上同步执行：异步化要改
  `runCommand` 的调用链，留给单独一轮；
- `check-client` 仍不触达文件选择（`onPick` 需要可控的 `setState` 才能观察结果），`folderOf` 目前只有手工单测。

18. 六门全绿。Host 与 Client 都改了：**重启实例** + 刷新页面。

## 0.8.79 — 未发布（第八轮评审：1 critical、1 high，落地 14 处）

### critical · PostgreSQL 大版本更新会删掉整个数据目录，而且只需一次点击

`componentAction('postgres', 'update')` 在主版本变化时 `rm -rf` 掉实例目录（含 `data/`，也就是每个 bank
与每条事实）。页面把它渲染成一个「可更新」文本链接：没有确认、没有第二次点击，POST 体里也没有任何标记；
唯一提示 `st.comp.pgWiped` 是任务**结束后**才打印的——而注释写着「the page says so before the click」。

两侧都上锁：

- Host：`wipeData` 为真且请求没带 `confirm: true` 时返回 `wipe-confirm-required`，磁盘一点不动；
- Client：只有主版本不同才进入两步确认——第一次点击把警告写进进度行（`st.comp.pgWipeConfirm`），
  第二次才发出带 `confirm` 的请求。

### high · 同源栅栏只比主机名，不比端口

可信集合里只有 `localhost` / `127.0.0.1` / `::1` / 本机名，而 `Sec-Fetch-Site` 只拒 `cross-site`。
于是**本机任何其它端口的页面**（`http://127.0.0.1:3000`）既是 `same-site`、主机名也命中，可以直接 POST
`/apply`（改 `.env` 并重启 daemon）、`/credentials`（覆盖三个密钥）、`/components` 的 uninstall
（递归删引擎缓存与 PostgreSQL 安装目录）、`/row-config`（改 `storage.root`）。

现在 Origin 必须与 `getOrigin()` 的 **host:port** 一致（回环别名之间等价），端口不同即 403。

### 中危（节选）

- 控制台「正在启动…」：`job: true` 立即返回，真正的失败只在 job 记录里；面板不跟 job，于是永远停在
  「正在启动」且按钮禁用。现在跟到任务结束，失败回落 `stopped`。
- `storage.root` 没有校验：相对路径按 Host 的 cwd 解析、`..` 能爬出所选目录，而这些路径正是 uninstall /
  update 的删除目标。`storageLayout()` 现在给出 `rootInvalid`，破坏性动作以 `invalid-root` 拒绝。
- 「打开控制中心」用推导端口，而状态行显示的是确认端口（CLI 的端口被占时会上移）：两边指向不同地址，且
  token 让这个错误看起来像权限问题。改为同一个 `confirmedPort()`。
- `/effective` 一次读取失败就让「应用到服务」永久禁用（页面存活期内没有重试）。按钮恢复可用，由 Host
  给出真正的拒绝。
- 使用说明第 8 步声称「改控制台端口后保存并应用」——控制台端口是启动参数，Apply 只改 daemon 的 `.env`。
  文案改为「先停止再启动控制台」。
- 门：`check-manifest` 的遮罩顺序（先字符串、后注释，与 `check-consistency` 上一轮的修法一致）；
  `check-docs` 现在会报「scope 里的文档不见了」，锚点保留行内代码的文本（GitHub 只去反引号）。

### 低危（节选）

- `.gitattributes` 补 `*.gif -text`；`.gitignore` 补 `!.env.example` / `!.env.sample` /
  `!.env.template`（上一轮加的 `*.env` 会把模板文件一起吞掉）。

### 未修（判断）

- `check-docs` 仍不扫引用式链接（`[label]: ./x.md`）：要复用同一套存在性/锚点逻辑，属于下一轮的门改造；
- `confirmedPort` 只向上搜 20 个端口，端口下移时可能错过；
- `LOG_FRESH_MS` 与 `SERVICE_GROUPS.plane` 是死代码，但 `plane` 仍被检查门的字典键断言引用，删除要同步改门。

六门全绿。Host 与 Client 都改了：**重启实例** + 刷新页面。

## 0.8.80 — 未发布（第九轮评审：3 条 high，全部成立；其中两条是上一轮修出来的）

第 9 轮是奔着「停止条件」去的，结果三条 high 里有两条正是上一轮的修法自己引入的。

### high 1 · 确认闸放在了删除之后（0.8.79 的产物）

`postgres update` 的顺序是：**先**删掉所有已安装的 PostgreSQL 二进制目录，**再**算 `wipeData`、**再**检查
`confirm`。于是未确认的 POST 虽然被拒，二进制已经没了；更糟的是拒绝后磁盘状态会让「确认重试」失效——
第二次运行看到「没装过」，`wipeData` 变 false，旧数据目录就再也不会被删，随后 `install` 把新服务器解到
旧 `data/` 旁边，daemon 起不来。

现在顺序是：算 `installed` / `bundled` / `wipeData` → 判 `confirm` → 才删二进制 → 才删实例目录。
拒绝时磁盘一点不动。

### high 2 · 依赖扫描被我改成了死代码（0.8.79 的产物）

上一轮「先字符串后注释」的遮罩把引号本身替换成了空格，而依赖扫描的三条正则都以引号作为匹配锚点——
`specifiers` 永远是空数组，`index.js imports no package` 这条规则再也红不了。

现在扫描用的副本只去注释（块注释 + 整行 `//`），保留字符串；字符串遮罩仍只用于别的检查。变异验证：
往 `index.js` 追加 `import 'left-pad'` → 红；删掉 → 绿。

### high 3 · `BUNDLED_PG` 把「没找到」也缓存了

缓存按 cache 目录键控且永不过期，`undefined` 也被写进去。于是全新机器上第一次 `/components` 之后就永远
认为 pg0 没有 bundled 版本：装好引擎也不更新，`postgres update` 一直回 `no-bundled-version`，直到重启
Host。现在只缓存真的解析出来的版本。

六门全绿（含依赖扫描的变异验证）。Host 与 Client 都改了：**重启实例** + 刷新页面。

## 0.8.81 — 未发布（第十轮评审：1 条 high，成立）

**确认令牌没有跟着警告一起失效。** `confirmTarget` 只在 `componentAct` 的 `done()` 里清除，而页面别处
（页头「重新检测」、服务启停、失败重试、复制/打开地址）都会 `setNote` 换掉屏幕上那条警告。于是
「点可更新 → 点重新检测 → 再点可更新」会带着 `confirm: true` 直接删掉
`pg0/instances/hindsight-embed-<profile>/data`，而屏幕上没有任何警告。

现在令牌与警告是同一个对象：`pendingWipe = { target, note }`，只有当前 `note === pendingWipe.note`
（也就是那条警告仍在屏幕上）才算确认。任何其它 `setNote` 都让身份比较失败，令牌自然过期；发送成功后清空。

六门全绿。`client.js` 改动，**刷新页面即可**（Host 半没动）。

## 0.8.82 — 未发布（第十一轮评审：1 条 high，成立）

`detectEngineVersion()` 返回的是 `archive-v0/` 里**文件系统先列出的**那个 archive 的版本，而不是最新的。
uv 每个缓存的 wheel 集保留一个 archive，升级后旧的仍留在新的旁边，于是：

1. 「引擎版本」与 `pre.engine.cached` 变成不确定值 —— 「可更新」徽标可能一直挂着，也可能一直不出现；
2. 更严重的是 `attachUpstream()` 会把这个任意值钉进 `~/.hindsight/coding-agent.json.embedVersion`，
   注释说「固定成我们真正拥有的版本，避免 uv 去拉别的」；而它可能固定的是**较旧**的那个，`serviceSpawn()`
   在行配置为空（出厂默认）时就回落到这个值，于是下一次 `daemon start` 会向 uvx 请求一个磁盘上并不存在的
   版本。

现在把所有候选版本收集起来，用 PostgreSQL 那边同一套 `compareVersion()` 取最新；「有包但没有版本元数据」
仍记为 `unknown`。单测：缓存里同时存在 1.9.0 / 2.1.0 / 1.10.0 时返回 `2.1.0`。

六门全绿。Host 半改动：**重启实例**。

## 0.8.83 — 未发布（第十二轮评审：1 critical + 4 high，全部成立，同一簇）

四高全都指向同一处：**「哪个 archive 是这个引擎」这个判断在三个地方各写了一遍，而且都取先列出的那个**；
而 PostgreSQL 的 `wipeData` 正是拿它的版本去比主版本，比错就删数据目录。

### critical · `BUNDLED_PG` 记忆化从不过期

缓存只按 `cacheDir` 键控，而引擎的安装 / 升级 / 卸载恰恰改变这个缓存的内容。升级之后进程继续答旧版本：
`postgres.wanted` 停在升级前，行一直显示「可更新」，每次点下去都按旧值比主版本 → 删一次数据目录；因为
缓存没变，下一次点还会再删。现在键里带上当前引擎版本（`cacheDir::engine`），引擎一变即重算。

### high · `pg0Binary` 取先列出的 archive

升级后旧 archive 仍在新档案旁边，于是 `bundled` 可能来自**另一个**引擎——没有任何升级也会误判「主版本
变了」。现在收集所有候选，按随包引擎版本用 `compareVersion()` 取最新那个。

### high · 同一判断的第二份实现

`detectEngineVersion()` 与 `pg0Binary()` 各写一遍「读 dist-info / 读 version.py」。合并成一个
`engineInArchive(site)`，两处共用，避免以后一处改了另一处没改。

### high · 预发布版本排到了正式版后面

`compareVersion('1.2.1rc1', '1.2.1')` 以前会把 `rc1` 判为更新（数字核相同 → 文本序 `rc1` 在后面），
于是同时缓存两者时会钉住预发布。现在数字核相同时，**没有后缀的正式版更大**，都有后缀才比文本。

### high · 配置闸要求了文档说可以留空的字段

`CONFIG_GATE` 原来要求 LLM 的 base URL 与 model id，而页面明确写着「留空 = 引擎默认」，且
`applyWrites()` 对空值的行为是**删掉那一行**。于是按页面说明配置的用户永远过不了这道闸：安装与启动
一律 `config-incomplete`，部署轴的配置行永久告警。现在只要求两个 API Key。

### 门

- `check-service` 的引擎夹具从「一个 archive」扩到升级态：旧 archive、预发布 + 正式版、POSIX 的
  `lib/python3.x/site-packages` 各一例，并断言取最新；`config-incomplete` 的断言改为「只要求 Key、
  不得要求 base/model」。

六门全绿。Host 半改动（`index.js`）与门改动：**重启实例**。

## 0.8.84 — 未发布（第十三轮评审：4 条 high，全部成立）

四条都属同一族：**「这个版本/这个路径是不是我以为的那个」**。

### high · `service.profile` 从未校验，而它是个路径组件

这个值被直接拼进 `~/.hindsight/profiles/<name>.env` 与 `<root>/pg0/instances/hindsight-embed-<name>`。
带分隔符或 `..` 的名字会让 `pgInstanceDir()` 爬出 `<root>/pg0/instances`——`componentAction('postgres',
'update')` 随后对解析出的路径调用 `removeTree()`，可以递归删掉整个存储根（含数据目录）；同一个值还会把
daemon 的 `.env` 写到 `~/.hindsight/profiles` 之外。现在 `resolveProfile()` 只接受
`^[A-Za-z0-9][A-Za-z0-9._-]*$` 且不含 `..`，否则回落默认 profile。

### high · `.postN` / `+local` 被当成了预发布

上一版把「非空后缀」一律判在正式版之前（为了修 `rc`），但 PEP 440 里 `.postN` 与 `+local` 是**之后**。
同时缓存 `1.2.1` 与 `1.2.1.post1` 时，`detectEngineVersion()` 会返回较旧的那个，`pg0Binary()` 随之选到旧
引擎的 pg0，`detectBundledVersion()` 报出旧的 PostgreSQL 版本——「可更新」于是把一次降级说成升级，而
主版本判定会删掉数据目录。现在按 PEP 440 的方向分档（`a/b/rc/dev` 在前，`.post`/`+` 在后），再比文本。

### high · `pg0Binary` 的平局退化成 readdir 顺序

`compareVersion('', x)` 把不可读的引擎排在最后，而 `sort` 是稳定的：两个 `unknown` archive、或同一个引擎
被解包两次时，`.at(-1)` 取的是目录顺序。现在两级排序——先比引擎版本，平局再比该 archive 随包的
`pg0_embedded-*` 版本，两级都显式。

### high · 端口行的「已被占用」永远不会出现

它用 `GET /health` 判断占用，而「连接被拒」与「别的程序在这端口上答了别的东西」都返回 `down`：用户被
告知端口空闲，直到 `daemon start` 失败才发现。改为真正的 TCP 连接探测（`node:net`）：只有
`ECONNREFUSED` 才算空闲；超时视为占用（防火墙可能丢包而不是拒绝）。

### 门

`check-service` 的引擎夹具再补两条：`2.0.0rc1` vs `2.0.0`（预发布在前）、`2.0.0` vs `2.0.0.post1`
（post 在后），两个方向都钉住。

六门全绿。Host 半改动：**重启实例**。

## 0.8.85 — 未发布（把前几轮「太聪明」的修法回炉：不静默、可证伪）

维护者的原话是「修法有点不够谨慎」。核对下来这是系统性的：第 9、10、12、13 轮的 high 里，有 8 条是
**上一版修法自己引入的**。这一版把其中三处改成显式行为，并且每处都配一条能先红的判据。

1. **`service.profile` 被拒时不再静默替换。** 越界的名字（含分隔符或 `..`）仍然被拦下（路径必须留在
   存储根与 profiles 目录内），但拒绝会被记住并上报：`contract.profileRejected` 随 `/hindsight/status`
   返回，状态卡的契约行于是能说出「你填的那个值被拒了、现在用的是 dsh-hindsight」。
   判据：`check-service` 新增用例——把 patch 里的 profile 改成 `../../evil`，断言 1) `applyConfig` 仍然
   成功、2) 写出的文件仍在 `profiles/` 下、3) 落到默认 profile、4) `contract.profileRejected` 就是那个
   被拒的值。**变异验证**：临时放宽守卫 → 该用例红并打印
   `…/.hindsight/profiles/../../evil.env`；恢复 → 绿。
2. **端口占用改成三态** `busy / free / unknown`。此前要么「占用」要么「空闲」，而连接超时（防火墙丢包）
   被二选一地说成占用。现在 `unknown` 是 `warn` 一行、并新增 `pre.port.unknown` 两种语言的文案；
   `check-consistency` 的 24 个 Host 码因此都要有对应文案，这条由门强制。
3. **确认令牌会自己过期。** 除了「屏幕上那条警告被替换即失效」之外，加 60 秒过期——页面挂一夜不该保持
   武装状态。
4. **记录成经验。** 新增
   [03 · 修法不谨慎：六轮里八条高危是自己引入的](docs/experience/03-修法不谨慎-六轮里八条高危是自己引入的.md)，
   写清三类根因（位置错 / 静默降级 / 机械替换）与下次动手前必须走的四步（先写能红的判据 → 变异验证 →
   改动只碰一处 → 不知道要有第三种答案）。

六门全绿（19 篇文档、24 个 Host 码）。Host 与 Client 都改了：**重启实例** + 刷新页面。

## 0.8.86 — 未发布（第十四轮：3 条 high，其中 2 条已在 0.8.85 修掉）

1. **`ui` / `control` 的启动没有净化环境。** `serviceSpawn` 只给 `daemon` 分组套 `daemonEnv()`，而
   `hindsight-embed console|control start` 内部会 `ensure_daemon_running()`：从「启动控制台」按下的那一刻
   起，daemon 继承的是 Host 的 `HINDSIGHT_API_*` 地址。继承值优先于 profile 的 `.env`，于是「应用到服务」
   写进去的一切静默不生效，而页面上每一行都显示配置值——正是 `daemonEnv()` 的注释说要防的那件事。
   现在每个分组都用 `daemonEnv()`。
   判据：`check-consistency` 新增一条源码级不变量——`spec.group === 'daemon' ?` 不得出现，且环境必须以
   `...(await daemonEnv())` 构造；**变异验证**：把分组判断塞回去，两条都会红（并各自打印原因）。
2. 另外两条 high 评的是 0.8.84 的树，0.8.85 已经修掉：profile 名被拒时会随 `contract.profileRejected`
   上报并在契约行显示；端口占用改成 `busy / free / unknown` 三态，`unknown` 走 `warn` 而不是声称「被占用」。

六门全绿（24 个 Host 码、19 篇文档）。Host 半改动：**重启实例**。

## 0.8.87 — 未发布（第十五轮：2 条 high，都是我自己上一版的产物）

1. **空 `model.baseUrl` 被当成「本机代理」。** 页面写着「留空 = 引擎默认（厂商端点）」，而
   `applyWrites()` 对空值的行为是删掉那一行；但 `serviceLayer()` 把空值算作 local，于是去探
   `127.0.0.1:9020/health`——一台**默认安装**的机器上这个探测必然被拒，`llm` 行报 `down`，
   `collectSnapshot()` 于是把整体判成 `down`，卡片上写「另有 1 个服务没在跑」。现在空值读作 `remote`，
   host 标为 `engine default`，与 rerank 行同一条本地性规则。
   判据：`check-service` 新增用例——把 `.env` 里的 `HINDSIGHT_API_LLM_BASE_URL` 删掉后 `collectSnapshot()`，
   断言 `llm.state === 'remote'` 且 `port === undefined`；**变异验证**：把 `llmLocal` 改回
   `llmBase === '' || …`，该用例立刻红。
2. **`check-docs` 的行内代码锚点修法没落地。** `stripCode()` 在不保留行内代码时会把反引号连同**内容**
   一起删掉，所以我后来加的 `.replace(/`([^`\n]*)`/g, '$1')` 永远匹配不到：含行内代码的标题
   （`## `engines.dsh` 规则`）被登记成 `规则`，而 GitHub 的锚点是 `enginesdsh-规则`——正确链接被判红、
   错误链接被判绿。现在 `stripCode(raw, keepInline)` 让锚点扫描保留行内代码（链接扫描仍然删掉），
   `slugify()` 再丢掉反引号；另加一条 slugger 自检，写错就退出码 1。
3. 顺带修掉门自己的污染：`check-service` 以前直接读调用方的 `HINDSIGHT_API_*` 环境变量（Host 是先净化再
   spawn 的），于是「离线门」的结论取决于会话里有没有配代理——这次正是它让第 1 条的新用例一开始读到了
   `ok`。现在门启动时自己清空这些变量。

六门全绿。Host 半改动：**重启实例**。

## 0.8.88 — 未发布（第十六轮：1 条 high，成立）

**「引擎可更新」永远推不动，而且会报成功。** `componentAction('engine', 'install')`（页面上的「可更新」）
最后走 `serviceSpawn('daemon', 'start')`，而它解析版本的顺序是：页面字段 → `coding-agent.json.embedVersion`。
后者由 `attachUpstream()` 写入，值是 `detectEngineVersion()` —— **磁盘上已经装着的那个**。于是
`hindsight-embed@<已装版本> daemon start` 每次重装的都是同一版本：`engine.latest !== engine.version`
永远成立、「可更新」永远不消失，而按下它返回 `{ ok: true }`、页面打印「完成」，实际什么也没变。

修法与判据：

1. 把版本解析抽成导出的 `resolveEngineVersion({ rowVersion, configVersion, preferLatest })`：
   页面字段优先；`preferLatest` 压过 pin；只接受版本形状（否则 `latest`）。
2. 引擎的 install / start 传入 `{ preferLatest: true }`——这个按钮的语义就是「去拿新的」；普通的 daemon
   启动仍然尊重 pin（那是「别让 uv 偷偷换版本」的原始意图）。
3. 判据：`check-service` 新增七条单元断言，其中一条正是
   `resolve({ configVersion: '1.2.1', preferLatest: true }) === 'latest'`。**变异验证**：删掉
   `preferLatest` 那行 → 立刻红并打印「the update verb must not be short-circuited by the pin」。

六门全绿。Host 半改动：**重启实例**。

## 0.8.89 — 未发布（第十七轮：3 条 high，全部是 0.8.88 那处修法的衍生）

0.8.88 给引擎的 install 加了 `preferLatest`，但那一处改动同时踩了三个坑：

1. **`install` 与 `start` 共用一个分支**，于是「普通启动」也会解析成 `latest` —— 一次日常启动变成未经确认的
   引擎升级，而且与 `warmUpAll` / `actAll` / `applyAndRestart` 走的版本不同（同一个动词，两个版本）。若新
   引擎带的 PostgreSQL 主版本不同，这条路径还绕过了 `postgres update` 的 `wipe-confirm-required` 守卫。
   现在拆开：`install` 才带 `preferLatest`，`start` 尊重 pin。
2. **页面上的 pin 压过 `preferLatest`**，于是对「手工指定过版本」的用户，「可更新」仍然重装同版本却报成功。
   现在引擎的组件状态多一个 `pinned`，页面在 pin 生效时不显示「可更新」——pin 是决定，不是待办。
3. **`install` 在 daemon 运行时直接短路**（`skipped: already-running`）：daemon 正常就是运行中的，
   「可更新」于是变成保证无效的按钮。现在返回 `error: 'daemon-running'`，页面给出一句「先停止再更新」，
   而不是假装完成。
4. 顺带：非法 pin（`v1.2.3` 这种自由文本字段能打出来的东西）以前静默退化成 `latest`——一次拼写错误变成
   未经请求的升级。现在 `resolveEngineVersion()` 返回 `{ version, invalid }`，`serviceSpawn` 以
   `invalid-version` 拒绝并带上那个值。

**判据**：`check-service` 的单元断言扩到 7 条（页面优先 / pin / preferLatest / 两个非法值），
**变异验证**：把「非法 pin 也当 latest」那行改回去 → 立刻红并打印「so is a bad pin」。

六门全绿（24 个 Host 码）。Host 与 Client 都改了：**重启实例** + 刷新页面。

## 0.8.90 — 未发布（第十八轮：1 critical + 3 high，全部成立）

四条都在引擎版本这一簇上，而且都是我 0.8.89 的修法带出来的。

### critical · 更新完的引擎会被下一次普通启动降级

`install` 用 `preferLatest` 拉到了新引擎，但**只有 `attachUpstream()` 会写 `coding-agent.json.embedVersion`**，
而引擎安装这条路径不经过它。于是 pin 仍指向更新前的版本，下一次普通启动（「启动」按钮、`warmUpAll`、
`applyAndRestart` 的重启）就 `uvx hindsight-embed@<旧>` 把引擎装回旧的，而 `detectEngineVersion()` 报的是
磁盘上最新的那个——页面显示「已是最新」的假绿，外加潜在的跨版本数据库风险。

修法：安装成功后立刻把实际安装的版本写回 pin（新增 `pinEngineVersion()`，只在 `started.ok` 时执行）。

### high · 解析器拒绝自己探测出来的版本形状

`resolveEngineVersion` 的形状要求「版本号 + 分隔符 + 后缀」，而 PEP 440 的预发布没有分隔符
（`2.0.0rc1`、`1.2.1a1`），而 `attachUpstream()` 正是把探测结果原样钉进去的——于是「装好的 rc 引擎」
在启动时被判 `invalid-version`。形状改为同时接受 `rc1` 这类无分隔符后缀与 `.post1` / `+cu121`。

### high · `check-client` 的「状态卡不留 undefined」断言永远不会触发

桩的 `useState` 是空实现，状态卡永远停在 loading 分支，于是那条断言（以及这一轮新增的 `pinned` 规则）
都在评一个空的树枝。现在：钩子按调用序存值并可跨「有界重渲染」复用；`renderAfterFlush()` 渲染一次、
放行微任务、再渲染一次，loaded 分支终于被真正画出来。**它一改就红了**——抓到上游链接行在缺少
`url`/`expected` 时拼出 `undefined`（这次是夹具形状不真实：宿主总会给这两个字段），于是把夹具按端点
分开（`/status`、`/components`、`/prereqs`、`/effective`、`/credentials`、`/open` 各一份真实形状）。
**变异验证**：把夹具里的 `url` 删掉 → 立刻红并打印 `（ "undefined" ）` 的邻接文本。

### 判据

`check-service` 的版本规则断言增至 12 条，其中 5 条专门钉住「探测出来的形状必须能被解析器接受」。

六门全绿（24 个 Host 码、19 篇文档）。Host 与 Client 都改了：**重启实例** + 刷新页面。
## 0.8.91 — 首发（0.8.90 + 发布材料）

0.8.90 的功能与修复原样首发，本节只记「为了发出去」做的改动。

### 文档 · 风险声明提到最前面

README 与 README.en 顶部各加一块「使用风险提示」：说明这是 vibe-coding 的产物、工程规范还没到位，
验收只覆盖了本机全流程（没有跨平台真机验收、没有长时间稳定性、没有安全审计），作者以自用为主，
并明确列出它会碰的东西（spawn/kill 子进程、改 `coding-agent.json` 与 `.env`、装卸 PostgreSQL、
引擎跨大版本升级时删数据目录）。**这是本轮唯一有意的内容改动**——把「它可能伤到你」写在装之前。

### 安装说明 · 补上 npm 与 GitHub 两条路

之前只写了本地目录安装。现在给出 `dsh plugin add github:XinSpark/dsh-hindsight-studio#v0.8.91`
与 `dsh plugin add dsh-hindsight-studio`，并写明 Host 改动要重启、`client.js` 刷新即可。

### 清单 · 补齐仓库元数据

`package.json` 增加 `repository` / `homepage` / `bugs`，指向 `github.com/xinspark/dsh-hindsight-studio`。
npm 页面的「Repository」链接与 issue 入口由此可用，否则是空白。

### 状态行 · 从「未发布」改为「首发」

README.md / README.en.md 的状态块与 MAINTAINING 的当前状态段同步改成 0.8.91 已发布。
`check-consistency` 第 6 条会比对这三处与 `package.json` 的版本号，改成一处不动另一处会直接红。

### 发布材料 · 公开文档不再暴露本机路径

发布前扫了一遍：`docs/testing.md`、`docs/reference/native-contracts.md`、`docs/experience/` 与
`MAINTAINING.md` 里散着本机盘符路径、用户名目录和实例目录名（属于维护者私有信息，硬规则第 2 条
明确它不该进公开文档）。统一换成 `<root>` / `<home>` / `<checkout>` / `<launcher>` 与
`.dsh-inst-<A>` 这类占位符，**事实与结论一个字没改**，只换标识。重扫结果：公开树里 0 处残留。

### 发布材料 · `publish.yml`

加一个 tag 触发的工作流：校验 tag 与 `package.json` 一致 → 跑 manifest / client / consistency /
docs 四道门 → `npm pack --dry-run` → `npm publish --provenance`，走 OIDC 可信发布（`id-token: write`，
不存任何 npm token）。service 与 row-writer 两道门在 CI 上不跑（首者需要真实 profile 形状，
后者写 Windows 侧 YAML），它们仍在本地 `npm run check` 里。

### 判据

六门全绿（22 schema 叶子、24 个 Host 码、19 篇文档）。本次没有改 Host / Client 逻辑，
因此**不需要重启实例**，只有 npm 与 GitHub 侧是新增的。
## 0.8.92 — 首发收尾（走通可信发布）

0.8.91 是首发，0.8.92 只做「让发版不再需要任何 token」这件事与两处文档修正。

### 发布链路 · 从长期 token 换成 OIDC

首发那一步绕不开一次凭据直发：npm 不允许给尚不存在的包配置 trusted publisher，包设置页在包不存在时
根本不存在。0.8.91 用一次性 granular token 发布后立即删除，随后在包设置页建立信任连接
（`xinspark` / `dsh-hindsight-studio` / `publish.yml`，只勾 Allow npm publish 与 Allow npm dist-tag），
本版本由 tag 触发 `publish.yml` 经 OIDC 发出，**全程零 token**。

一次实测到的坑：可信发布配置**新建后必须在 2 天内完成首次成功发布**才算绑定，否则过期作废。
页面会写明截止时间（本机为 `Nov 29, 2026, 9:56 PM UTC`）。所以配完之后要立刻切一版真实发布，
不要把「配置好了」当成「以后都能用」。

另一条：配置刚建成时状态是 `Pending validation`，首条 OIDC 发布成功后才会变 `Valid`——**Pending 不是失败**。

产物核对（不是「工作流绿了就算」）：`registry.npmjs.org/dsh-hindsight-studio/0.8.92` 的 `_npmUser`
是 `GitHub Actions`、带 `trustedPublisher.oidcConfigId`，`dist.attestations.provenance.predicateType`
为 `https://slsa.dev/provenance/v1`，`dist-tags.latest` 指向 0.8.92；下载 tarball 核过 38 个文件、
没有 `docs-private/` 与 `node_modules/`。

另一次实测到的坑：`v0.8.91` 这个 tag 指向的提交早于「已发布就跳过」的那个判断，于是它在发版阶段
直接 `npm publish` 并拿到 `ENEEDAUTH`。**tag 打在哪一个提交上是有行为的**，不只是标记。

### 文档 · 安装命令里不再写死版本号

`dsh plugin add github:XinSpark/dsh-hindsight-studio#v0.8.92` 这类写法每发一版就得改一次，
改成 `#v<version>` 占位并说明「换成要装的版本」。npm 那条命令本来就不需要版本。

### 判据

`check-consistency` 第 6 条在本轮真的红过一次：我把 MAINTAINING 的状态块写成「0.8.91 首发、0.8.92 起…」，
状态块里出现两个版本号，门直接报 `names several versions (0.8.91, 0.8.92); the gate cannot tell which
is the plugin's`。改成单版本号后转绿——这条规则不是装饰，它抓住的正是我这一轮为了写清楚而引入的歧义。

六门全绿（22 schema 叶子、24 个 Host 码、19 篇文档）。没有改 Host / Client 代码，不需要重启实例。
## 0.8.93 — 发布出去以后才发现的那类缺陷

前一版发完，我把 registry 上的 tarball 拉下来解包、在包里跑门，才看见 `docs/README.md` 里
`../docs-private/README.md` 是死链：目录在仓库里但不在 `files` 里，npm 用户点开什么都没有，
而本地门全绿。

### 为什么门没抓到

`check-docs` 只问「这个文件在当前工作树里存在吗」。对**要发出去的文档**来说这是错的问题——
它该问「这个文件会不会跟着包一起发出去」。两者在 `docs-private/` 这类只入库不发布的目录上分叉。

### 修法

1. `docs/README.md` 那两处改成行内代码（`docs-private/`），说明它只在仓库里、不随包发布；
2. `check-docs` 新增一条规则：**包内发布的文档**不得链到 `files` 之外。判据来源直接读
   `package.json` 的 `files`（含 `docs/` 这种整目录与 `locale/*.json` 这种通配），
   而只入库不发布的文档仍按旧规则（在仓库里能找到就算过）——两类文件的读者不同，判据也不同；
3. `CONTRIBUTING.md` 链了 `.editorconfig`，它是仓库约定文件、之前不在 `files` 里；这次把它加进包
   （346 字节），让贡献者拿到包也能看到缩进与换行约定。

### 变异验证（两次，第一次就打脸了）

第一版规则写完，把 `[私有](../docs-private/README.md)` 塞回 `docs/README.md` —— **门没红**。
原因是 `path.relative()` 在 Windows 上给的是 `docs\README.md`，与 `files` 里的 `/` 形状对不上，
`shipsPath()` 对一切都返回 false，规则恒真。把两侧都归一化成 `/` 之后重跑：红了，报
`docs\README.md: target is not in the published package ../docs-private/README.md`。
反向验证也做了：往 `docs-private/README.md`（不发布的文件）里链仓库内的 `roadmap.md`，仍绿。

### 判据

六门全绿（22 schema 叶子、24 个 Host 码、19 篇文档）；包内 39 个文件（新增 `.editorconfig`）。
没动 Host / Client 代码，不需要重启实例。
## 0.8.94 — 引擎行能看见更新，也真的能更新

两件事：详情页状态区的引擎行要有版本更新检测，记忆控制台黄框那句「引擎在，但控制台没起来」旁边
要能直接走到插件详情页。

### 先说一个差点做错的：只放开提示，更新是假的

引擎行早就在取 PyPI 的最新版本（`latestEngineVersion()` → `hindsight-embed`），不显示「可更新」是因为
客户端那句 `updatable: ... && item.pinned !== true`。看起来只要删掉 `pinned` 这一项就行——但点击之后
会走到 `serviceSpawn(..., { preferLatest: true })` → `resolveEngineVersion({ rowVersion: '1.2.1', ... })`，
而解析顺序是**页面字段优先于 preferLatest**：

```
index.js  if (row !== '') return { version: row }        ← 先命中
          if (preferLatest === true) return { version: 'latest' }
```

于是 uvx 收到 `hindsight-embed@1.2.1`，重装同一个版本、报告成功，界面显示「已更新」而磁盘上什么都没变。
这条顺序还被本仓库自己的门钉着（`rowVersion` beat `preferLatest`），所以不能靠改它来绕过。

第二个同源的坑：即使真装上了新版，`pinEngineVersion()` 只写 `coding-agent.json`，patch 行的
`embedVersion: 1.2.1` 不动——下一次普通「启动」又按 1.2.1 装回去，整件事白做。

### 修法（四处）

1. **判定收敛到 Host**：新增 `isOutdated(latest, version)`，用已有的 `compareVersion` 比较，返回
   **三态**——`true` / `false` / `undefined`（registry 不可达、未安装、磁盘版本读不出）。`undefined`
   不是「最新」，这一点单独用断言钉住。`componentState().engine.outdated` 由它算，客户端不再自己用
   `latest !== version` 推断（那个推断在「本地版本比 registry 新」时会误报可更新，即把降级说成更新）。
2. **更新动词单独获得越权**：`resolveEngineVersion` 新增 `ignoreRow`，只由引擎更新动词传，且**只**作用于
   它自己——`preferLatest` 的既有语义一个字没改，普通启动照旧尊重页面上那个字段。
3. **装完回写两处**：`pinEngineVersion()`（原有）之后，再 `writeRowConfig({ 'service.embedVersion': 实装版本 })`，
   `ROW_WRITABLE` 因此从 5 个键变成 6 个。两个结果都返回，写失败如实报 `unknown-engine` / 写入结果，
   不吞。
4. **客户端的提示**：`updatable: pgOutdated || item.outdated === true`；为真时版本文字显示
   `1.2.1 → 1.3.2`（与 PostgreSQL 行同一形态）；`pinned` 不再抑制提示，改为按钮的 tooltip 说明
   「更新会把页面上的「引擎版本」改成本次装上的版本」。

### 黄框里的「前往插件详情页」

用原生入口，不造路由。插件管理器的 README 写明契约：其它 Client 插件通过 `ctx.get('pluginNavigation')`
读它、调用 `openBundle(packageName)` 打开某个 bundle 的详情页；官方自己的入口行也是这么调的
（`ctx.get('pluginNavigation')?.openBundle(pkg)`，退路 `ctx.layout.selectPanel('plugins')`）。

所以：`ctx.get('pluginNavigation')?.openBundle('dsh-hindsight-studio')` → 退 `ctx.get('layout')?.selectPanel('plugins')`
→ 两者都拿不到时**不画这个按钮**（一个点了没反应的按钮比没有更差）。**必须用 `ctx.get` 可选读**，
不能写进 `inject`：写进去会让整个插件在没有插件管理器的页面上一直挂起而不加载。

### 判据（每条都做过变异验证，下面是变异后的真实失败文本）

| 变异 | 门禁报出的原文 |
| --- | --- |
| 删掉 `ignoreRow` 分支 | `engine version rule: the update verb must not be short-circuited by the page field it rewrites` · `'1.2.1' !== 'latest'` |
| `isOutdated` 改回 `!==` | `outdated rule: a version ahead of the registry is not an update` · `true !== false` |
| 把 `pinned` 加回抑制 | `the engine row hid 「可更新」 for a pinned engine that has a newer version` |
| 版本文字不再写目标版本 | `the engine row did not name the version it would move to` |
| 按钮不受服务存在性约束 | `the console panel drew a plugin-page button with no way to reach a Plugins page` |
| `openBundle` 传错包名 | `the plugin-page button opened ["wrong-package"], expected exactly ["dsh-hindsight-studio"]` |
| `service.embedVersion` 移出 `ROW_WRITABLE` | `the engine version appears 0 time(s) in the row, expected exactly 1` |

最后那条断言的第一版消息写的是「写了不止一次」，而变异实际是「一次都没写」——失败理由说错了方向。
改成打印真实次数。

六门全绿（22 schema 叶子、**6** 个可写路径、24 个 Host 码、19 篇文档）。

### 生效

Host 与 Client 都改了：**Host 要重启实例**，`client.js` 刷新页面即可。

### 顺带

这台机器的引擎是 1.2.1，PyPI 上是 1.3.2。1.2.1 起 daemon 会在启动时崩在
`TypeError: Invalid timeout ... got <class 'httpx.Timeout'>`（openai 现在基于 httpx2，而 httpx2 ≥2.17 不再
接受别的库的 Timeout 对象）；上游在 1.3.1+ 修好了，1.3.2 的 `build_sdk_timeout(self.timeout, Timeout)`
传的是 openai 自己的 `Timeout`。这个「可更新」就是修它的正规入口。
## 0.8.95 — 桌面壳里那个白框：不再假装能内嵌

记忆控制台面板在**桌面壳**里是一块白屏，在**浏览器标签页**里同一个地址却完全正常。这一节记录查到的
事实、没查到的那一条，以及为什么修法是「换一条路」而不是「修内嵌」。

### 查到的事实（都是可复跑的）

| 检查 | 结果 |
| --- | --- |
| 19077 上的服务 | `hindsight-control-plane`（node，PID 22068） |
| 路由 | `/` → 307 → `/dashboard` → **200**（155 KB HTML） |
| 数据面 | `/api/health` → `dataplane.status = connected`，指向 9077 |
| 内容 | `/api/banks` → 7 个库，365 / 723 / 394 … 条事实 |
| 浏览器里 | ✅ Edge 打开 19077 完整渲染出记忆库表格与按钮 |
| 桌面壳里是否发请求 | ✅ 有：DSH 主进程到 19077 存在 ESTABLISHED 连接 |
| 服务端是否禁止嵌入 | ❌ 无 `X-Frame-Options`、无 `frame-ancestors`；带 `Sec-Fetch-Dest: iframe` 的请求仍得 200 |
| 是否 0 高度 | ❌ `.hs-page-frame{flex:1;min-height:360px}` |

结论：**文档拉到了，框架内的应用在 Electron 渲染进程里没画出画面**。

### 那条规则找到了：桌面壳禁止一切非同源子框架导航

`resources/app.asar` 里桌面壳主进程的原话：

```js
window.webContents.on("will-frame-navigate", (event) => {
  if (!event.isMainFrame && event.url !== "about:srcdoc" && event.url !== "about:blank"
      && !event.url.startsWith("blob:")
      && !event.url.startsWith(primary ? "dsh-app://app/" : "dsh-app://shell/index.html"))
    event.preventDefault();
});
```

子框架导航只要不是 `dsh-app://app/…`（外加 about:srcdoc / about:blank / blob: 三个例外）就被
`preventDefault()`，而且发生在**发出请求之前**。所以：

- 壳里**任何** `http://` / `https://` 页面都嵌不进来——不是这个控制台的问题，也不是引擎升级引入的；
- 实测：在两个端口各起一个探针（19077 与 19333）、面板每 8 秒仍在向宿主探活的情况下，**两个探针都
  收不到一条来自浏览器的请求**——这就是「拦在请求之前」的现场证据；
- 先前那条「框架确实拉到了文档（DSH 进程与 19077 有 ESTABLISHED 连接）」的推断**是错的**：那条连接
  是宿主自己的探活（服务端日志里 `ua=node`），不是框架。更正记在这里。

由此，**「同源反代」这条路也不成立**：反代出来的地址仍是 `http://127.0.0.1:<port>/…`，不以
`dsh-app://app/` 开头，一样被拦。壳里想内嵌只剩 `blob:` / `about:srcdoc` 两个洞，而一个 Next.js
应用放进去就没有自己的 origin（资源、RSC、cookie 全废），不具备可行性。所以「不内嵌、给右侧标签打开」
不是权宜之计，是壳里唯一正确的做法。

### 修法

判据用现成的、不自造：桌面壳的页面 origin 是 `dsh-app://`（启动参数 `--standard-schemes=dsh-app`，
日志里的插件 bundle 也是 `dsh-app://app/plugins/...`），浏览器标签页是 `http://127.0.0.1:<port>`。
所以 `location.protocol === 'dsh-app:'` 时**不画 iframe**，改为一句说明 + 「右侧标签打开」（顶层导航，
不受这条限制）；`window.desktopNext` 作为第二个信号，因为它是官方桌面插件自己在读的桥，而且被沙箱化的
`location` 访问会抛异常、不能把答案当成「否」。浏览器标签页保持内嵌不变。

没选「同源反代」：那能让内嵌在两边都成立，但对象是一个 Next.js 应用，`/_next/*` 资源、RSC 载荷、
绝对 URL 全要重写，改动量与长期维护成本不成比例。代价是桌面壳里没有内嵌视图了，只能点按钮在右侧标签看。

### 判据（变异验证，下面是变异后的真实失败文本）

| 变异 | 门禁报出的原文 |
| --- | --- |
| 忽略壳判据（始终内嵌） | `the console panel still framed the console inside the desktop shell, where it paints nothing` + `the shell said nothing about why the page is not embedded` |
| 始终不内嵌 | `the console panel dropped the inline frame outside the desktop shell` |

六门全绿（22 schema 叶子、6 个可写路径、24 个 Host 码、19 篇文档）。只改了 `client.js`：
**刷新页面即可**，不用重启实例。

### 顺带记一笔

排查时用 Edge 打开过控制台，它顺带证明了另一件事：记忆库里的内容是真的（7 个库、几百到几百条事实），
所以 0.8.94 那次引擎升级没有动到数据。
## 0.8.96 — 壳里也能看记忆了：插件自带一页

0.8.95 只是「壳里不内嵌，给右侧标签」。这一版把缺的那半补上：**壳里内嵌插件自己的一页**。

### 为什么这次能成

外壳的 `will-frame-navigate` 只放行 `dsh-app://app/` 开头的子框架（外加 about:srcdoc / about:blank /
blob:）。而外壳对自己的 scheme 是这么处理的：

```js
if (url.pathname === "/" || ... || url.pathname.startsWith("/assets/") || ...)
    return serveWebDocument(request, webRoot, ...);
const auth = runtime.auth;
if (!runtime.backend.host || !auth) return new Response(null, { status: 503 });
return forwardWebRequest(request, auth.url, auth.cookie, auth.token);   // 其余路径带鉴权转发给宿主
```

也就是说 `dsh-app://app/hindsight/…` 会带鉴权转发到本插件自己注册的路由。所以「别人家的页面」搬不进来，
**「我们自己的页面」可以**。

### 做了什么

1. Host 新增 `GET /hindsight/console`：一个单文件、零外部资源、零构建的记忆浏览页（记忆库下拉 → 文档
   列表 → 关键词检索）。数据一律走已有的 `/hindsight/daemon/*` 同源反代——那条反代本来就是为「daemon
   不发 CORS 头」而写的。
2. 面板按环境分流：桌面壳（`dsh-app:` / `window.desktopNext`）内嵌 `/hindsight/console`；浏览器标签页
   仍内嵌上游控制面（那边没有闸门，界面也更全）。
3. 页头在壳里改为一句说明「内嵌的是插件自带的浏览页；要完整控制面用右侧标签打开」，不再显示一个
   与画面不符的 19077 地址。

### 判据（每条都变异验证，下面是变异后的真实失败文本）

| 变异 | 门禁报出的原文 |
| --- | --- |
| 壳里仍嵌上游控制台 | `the desktop shell framed "http://127.0.0.1:19077/dashboard", not the Host's own console page` |
| 浏览器里也嵌自建页 | `a browser tab framed "/hindsight/console", not the upstream control plane` |
| 页面用 `innerHTML` 写记忆文本 | `console page: the page must not assign innerHTML anywhere` |
| 页面直接引用 daemon 的 http 源 | `console page: the page reads data through /hindsight/daemon` |

最后两条是安全与同源的两条底线：记忆内容是任意文本，只能用 `textContent` 写；页面一旦引用外部源，
在壳里的 `connect-src 'self'` 与闸门下都会变成半渲染，不如离线就断言掉。

`check-client` 的端点白名单新增 `/hindsight/console`，并在注释里写明它是 **frame 地址**而不是请求。

六门全绿（22 schema 叶子、6 个可写路径、24 个 Host 码、19 篇文档）。

### 生效

Host 与 Client 都改了：**重启实例**。

## 0.8.97 — 只走租借 webview，壳里嵌的是完整控制台

0.8.96 在壳里嵌的是插件自建的一页。这一版按所有者要求改回单一做法：**壳里租借一个 guest，嵌完整控制台**，
自建页整条移除（路由、构建器、断言都不留）。

### 为什么这条能过壳的门槛

外壳的 `will-frame-navigate` 只放行 `dsh-app://app/` 开头的子框架；但 `<webview>` 不是子框架，它是独立的
webContents，根本不走那条闸门。而外壳把租借能力公开给了渲染进程——它的右侧浏览器就是同一个客户端模块：

```ts
export interface DesktopBrowserBridge {
  acquire(workspace: string): Promise<DesktopBrowserReservation>   // { lease, partition }
  release(lease: DesktopBrowserLeaseId): Promise<void>
  onOpenRequested(lease, listener: (url: string) => void): () => void
}
```

主进程那一侧只要求 `assertSender(event, mainWindow, APP_URL)`，而插件的客户端半正跑在那个窗口里，所以能拿到
租约；挂载时 `will-attach-webview` 要求四件事同时对得上：`src` 以 `about:blank#<lease>` 开头、租约存在、
owner 是同一个窗口、`partition` 与租约一致。满足后外壳还会强制加固这个 guest（sandbox / contextIsolation /
nodeIntegration:false / 禁用 dialog / 不转发 referrer），这些我们改不了也不需要改。

### 实现要点

1. `acquire('dsh-hindsight-studio:console')` 拿 `{ lease, partition }`；`workspace` 只是"按身份复用同一会话
   分区"的键，固定值让控制台的 cookie 在多次打开之间保持、且与主窗口隔离；
2. 渲染 `<webview name=lease partition=partition allowpopups src="about:blank#<lease>">`；
3. `dom-ready` 之后再 `loadURL(控制台地址)`——**先 attach 再导航**，顺序反了会被 `will-attach-webview` 拒；
4. 组件卸载 `release(lease)`；挂载中途被取消也要立刻释放（外壳不会再放行一个已发出的租约）；
5. **按租约去重加载**：那个 effect 没有依赖数组，而面板每 8 秒复读一次地址，不设守卫就是每 8 秒重载一次
   控制台，把读者正在看的页面冲掉。

网页端（浏览器标签页）没有这个桥，仍用 `<iframe>` 嵌同一个地址——那边本来就没有闸门。

### 判据（变异验证，下面是变异后的真实失败文本）

| 变异 | 门禁报出的原文 |
| --- | --- |
| 壳里仍画 iframe | `the desktop shell drew no webview guest for the console` |
| 非壳也去租借 | `the console panel dropped the frame outside the desktop shell` |
| attach 地址直接用真地址 | `the guest's attach URL was "http://127.0.0.1:19077/dashboard", which the shell refuses` |

另外把门禁的渲染辅助改了：`renderAfterFlush` 原来的固定"放一次微任务"只够一跳，而这个面板要两跳（取地址
→ 申请租约）。第二跳会落到最后一次渲染之后，断言就会在一个**还没决定完的树**上通过。现在用 `hops` 参数显式
声明要等几次异步落地，租借这条用 3 跳。

### 一条门禁没覆盖的（如实记）

"按租约只加载一次"这条不能被现有门禁证伪：门禁的 DOM 桩没有 ref 赋值，`guestElement.current` 拿不到元素，
那段 effect 在桩里直接返回。它由实机验证（看一眼控制台在面板里是否稳定、不被 8 秒复读打断）。

六门全绿（22 schema 叶子、6 个可写路径、24 个 Host 码、19 篇文档）。

### 生效

只改了 `client.js` 与门禁：**刷新页面即可**，不用重启实例。

## 0.8.98 — 控制台在面板里反复闪：导航循环

0.8.97 把控制台换成租借 webview 之后，面板里的内容在「空白」与「已加载」之间来回闪。原因不是渲染，
是**导航循环**：

```js
element.addEventListener('dom-ready', loadConsole)   // ← dom-ready 在每一次导航之后都会触发
loadConsole()                                        //   → loadURL → 导航完成 → dom-ready → 又 loadURL
```

`dom-ready` 不是"准备好了"一次性事件，而是每次导航结束都发。所以这段代码的含义是「加载完再加载一次，
永远加载」。外壳自己的实现只加载"待加载的目标"，所以它没这个问题——我漏了这一层。

### 修法（两道）

1. **监听改一次性**：进入 `dom-ready` 先 `removeEventListener`，再导航；
2. **导航前先问 guest 现在在哪**：`element.getURL()` 与目标同源同路径就不动。地址比较刻意只比
   `host + pathname`——控制面内部把 `/dashboard` 改写成 `/en/dashboard`，按原字符串比会读成「还没到」，
   于是又多导航一次、再一次，永远settle不下来。

### 判据（变异验证）

| 变异 | 门禁结果 |
| --- | --- |
| 删掉「导航前查 getURL」 | 红：`the guest is navigated without asking where it already is — a reload loop waits there` |
| 删掉 handler 里的 `removeEventListener` | **仍然绿** —— 见下 |

### 一条被我自己撤掉的门禁

我本来还加了一条「`dom-ready` 监听必须一次性」的字符串检查。变异测试证明它是**假规则**：把 handler 里
那行删掉，源码里还剩 effect 的清理行 `return () => element.removeEventListener(...)`，字符串照样匹配，
门禁纹丝不动。按本项目的原则（不会失败的规则比没有更糟），把它删掉，改成一句注释说明：这条只能实机看。

所以现在「一次性监听」是**未验证项**，与「按租约只加载一次」并列，都记在这里。

六门全绿（22 schema 叶子、6 个可写路径、24 个 Host 码、19 篇文档）。

### 生效

只改 `client.js` 与门禁：**刷新页面即可**。


## 0.8.99 — 控制台面板重构：租约不再是「可见性」的附属品

### 症状

0.8.98 之后面板不闪了，但页头那几个动作有一半是死的：点一次「刷新」，控制台就再也不回来；
控制台短暂不可达、或者点过「启动控制台」之后，同样空白。

### 根因（有出处）

外壳的租约是**一次性**的，`app.asar/lib/browser-guests-Bo8oFON1.js:114,118`：

```js
if (lease === void 0 || lease.owner !== owner || lease.attached || params.partition !== lease.partition) {
  event.preventDefault();
  return;
}
lease.attached = true;
```

旧面板把租约绑在「可见分支」上：`state !== 'ready'` 时整棵 `<webview>` 从渲染树里消失，而
`guestLease.current` 没有清空。于是任何一次状态翻转 → 元素卸载（租约作废）→ 状态回到 `ready`
→ 用同一个已作废的租约再挂 → `will-attach-webview` 直接拒 → **永久空白**。刷新按钮是最短的触发路径：
`setNonce` → `load()` 把 state 置回 `loading` → 卸载。

第二处同类：`guest.state !== 'idle'` 这个守卫让「再申请一次」永远不成立——释放之后没有租约回得来。

### 改法：把三个关注点拆开

| 之前 | 之后 |
| --- | --- |
| `ConsolePanel` 里约 350 行混着读地址、租约、导航、启动与渲染 | `consoleRead` / `consolePhase` / `sameAddress` 三个纯函数 + `useConsoleFeed`（地址与相位）/ `useConsoleGuest`（租约）/ `useGuestNavigation`（导航）+ `consoleHint` / `consoleSubtitle` / `followJob` 四个单职责小函数 |
| 两处各写一遍 fetch（`load` 与 `reread`），失败时的映射还不一样 | 一条 `consoleRead()`；三个触发点（首读、8 秒定时 + focus、显式刷新）共用 |
| 租约绑可见性 | 租约随面板生命周期持有，相位只控制 `hidden`（隐藏，不卸载） |
| 「刷新」= 只重读地址，页面本身不动 | 「刷新」= 重读地址 + `element.reload()` 同一页（还在原地就不再导航一次） |
| 控制台在同一端口重启（地址没变，屏上还是死页） | 相位从非 `ready` 回到 `ready` 时自动加一张导航票，重载同一页 |
| 三层嵌套的 job 轮询 | `followJob(jobId, onSettled)` |
| 「右侧标签打开」按钮 | 删除（所有者确认不再需要），i18n 键与 `ctx.sidebarRight` 读取一并消失 |

另一半顺手修掉的是**状态语义**：静默复读（定时器、focus、刷新）不再把面板降级成别的相位——旧代码里
一次「暂时读不到就 `failed`」就足以拆掉 guest，而这正是上面那条一次性租约被踩响的引信。

### 门禁（每条都做过变异验证）

| 新加的门 | 变异 | 结果 |
| --- | --- | --- |
| 刷新既不释放也不新租（点遍所有 handler 后 `released` 为空、`acquired` 仍为 1） | 让刷新先 `release(held.lease)` | 红 |
| 控制台 down 时 guest 仍挂载 | 非 `ready` 时返回 `null`（等于卸载） | 红 |
| 同上，guest 必须被隐藏 | `hidden: false` | 红 |
| 刷新要真的重载内容 | 删掉 `element.reload(...)` 调用 | 红 |

三条老断言全部保留：webview 三属性（`name` / `partition` / `src=about:blank#<lease>`）、
壳里不画 iframe、浏览器标签页仍用 iframe。

### 重构过程中自己引入的一条（已修）

拆 `loadConsole` 的时候把原来的 `try/catch` 弄丢了。Electron 在 guest 尚未 attach 时，`getURL`、
`loadURL` 是**同步抛错**的，于是第一次尝试会把异常从 effect 里抛出去、直接炸渲染树。现在改成：
失败的尝试不记账（不写 `landed`），交给 `dom-ready` 那一次；只有成功的尝试才记账。
这条门禁看不到（桩里 ref 是 null，这个函数根本进不去），属于实机项。

### 未验证项（如实记）

门禁的 DOM 桩不赋 ref、也不执行 effect 清理，所以这两条只有实机能看：

- 「`dom-ready` 监听一次性」——把自移除那行删掉，源码里还剩 effect 的清理行，字符串断言照样匹配；
- 「面板卸载时释放租约」——`useConsoleGuest` 的清理函数在桩里永远不跑。

同理，给 acquire 加的 ref 守卫（防「effect 与它排队的 state 更新之间被父组件重渲染，从而租两个」
这个窗口）也没有门禁，属于防御性代码，不宣称被覆盖。

### 顺手改正的文档谎话

- `docs/reference/native-contracts.md §15`：0.8.95 写的结论「插件不要试图在桌面壳里内嵌任何外部页面」
  已被 0.8.97 的实测推翻。现在写清「子框架一定被拦，guest 租约走得通」，并把租约的四条硬约束
  （attach 地址、先挂后导、一次性、加固清单含 `disableDialogs` 与下载全拒）记进去；
- 同文件 §6「侧边浏览器」标注为本插件已不再使用（保留作对照，不删编号，避免别的文档锚点失效）；
- `architecture.md`：软读清单从 `sidebarRight` 换成 `pluginNavigation` / `layout`；
- `design.md`：G5 与「全插件没有 iframe」那句改成现在的事实；
- `compatibility.md`：升级核对项改成租约契约；
- `troubleshooting.md`：删掉「在侧边打开」那一节，补「点『外部浏览器』没反应」与
  「面板空白 / 刷新之后空白」两条。

六门全绿（22 schema 叶子、6 个可写路径、24 个 Host 码、19 篇文档）。

### 生效

只改 `client.js`、门禁与文档：**刷新页面即可**，不用重启实例。

### 发布（2026-12-12）

- GitHub：7 个 commit 推到 `main`（`dcfdb6d..e4c4dd1`），`ci` run **48897903076** 三腿全绿
  （ubuntu-node18 / ubuntu-node22 / windows-node22）；annotated tag `v0.8.99`（`27ec9c8` → `e4c4dd1`）
  触发 `publish` run **48898378515**，日志含 `Publishing to https://registry.npmjs.org/` 与
  `Provenance statement published to transparency log … logIndex=4355808558`；
  Release 在 `releases/tag/v0.8.99`。
- npm：版本端点 200；`_npmUser` = `GitHub Actions`（`npm-oidc-no-reply@github.com`，走 OIDC 而非 token）、
  `gitHead` = `e4c4dd1`、`shasum` = `38f35cb2…`、`dist-tags.latest` = `0.8.99`、
  `dist.attestations.provenance` = SLSA v1、`fileCount` 39、`unpackedSize` 868839。
- 包内自检（**解包后跑门**，仓库里绿不算）：registry tarball 与本机 `npm pack` 的 sha1 与 registry
  `shasum` 一致（`38f35cb2c468dbc7463c9659ebac0b536ac38a1f`），`node --check` 两个半边通过，
  六道门 exit=0。包内是 18 篇文档而不是仓库里的 19 篇——`docs-private/` 不随包发，这正是 0.8.93
  那条死链教训的现役判据。
- 传播延迟实测：`/<version>` 元数据第 5 次轮询（约 1 分钟）就 200，tarball 到第 13 次（约 4 分钟）
  才 200。两个端点不同步，别拿一个判另一个。
- 市场侧：本插件不在任何「收录制」市场里——本机配置的索引 `kingcharleslzy-ai/dsh-purge` 只收其自有
  3 条（`plugin_market query=hindsight` 返回 0 条），分发靠 npm + GitHub topic `dsh-plugin` 的自动收录
  （`unStone/dsh-xray` 已生成 `docs/p/xinspark__dsh-hindsight-studio.html`）。按 MAINTAINING §4 第 6 条，
  条目只在功能描述 / 仓库地址变化时更新；`git diff v0.8.93..HEAD -- package.json` 只有 `version` 一行，
  所以这一侧是**无需提交**，不是「没做」。


## 0.9.0 — 路由交给宿主把关，下界抬到有这道门的版本

### 起因

条目被 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22501) 合入时
（`4155dc9`，2026-12-12），维护者在描述末尾加了一句公开提示：

> Its HTTP routes have no DSH access check, so a web page open in your browser could call them.
> 其 HTTP 路由未做 DSH 权限校验，浏览器中打开的任意网页都可能直接调用。

他说的是两件事：路由没进宿主准入层，`engines.dsh` 没限定到 `>=0.2.3`。第二件是事实（我们确实声称支持
0.2.2）；第一件要按版本分开看，下面是取证明细。

### 取证（2026-12-13）

| 断言 | 证据 |
| --- | --- |
| 宿主内核是 `0.2.3-alpha.4` | `getDshRuntimeVersion()` 读 `@deepseek-ai/dsh-app-boot/package.json` 的 version（`dsh-app-boot/lib/index.js:7982-7986`） |
| 载体层默认就要求准入 | `WebRoute.auth` 注释「Defaults to required」，`authPolicy` 里 `auth ?? 'required'`（`dsh-host-webserver/src/index.ts:123,780-782`） |
| 拒绝是载体层发出的 | `authorize()` → `webserver/authorize`，拒绝回 401 `unauthorized` / 403 `forbidden` 纯文本（:787-793、:635-639） |
| 实测：普通程序 | `curl http://127.0.0.1:<port>/hindsight/status` → **401 unauthorized** |
| 实测：跨站页面 | 带 `Origin: http://evil.example` + `Sec-Fetch-Site: cross-site` → **403 forbidden** |
| 两次都没进我们的 handler | 我们自己的拒绝是 JSON `{"error":"untrusted-request"}`，实测回的是纯文本 |
| 0.2.2 没有这道门 | 拉 npm tarball 逐个看 `dsh-host-webserver`：0.2.2-rc.3 **无** `WebAuthPolicy`；0.2.3-alpha.1 / -2 / -3 / -4 都有 |
| 我们的版本范围其实匹配 0.2.3 | DSH 判定用 `semver.satisfies(v, range, { includePrerelease: true })`（`dsh-app-boot/lib/index.js:7987-7989`）；带该参数 `0.2.3-alpha.4` 满足 `>=0.2.2-rc.1 <0.3.0-0`，不带则不满足 |

所以：在 0.2.3 上「任意网页都能调用」不成立（载体层先拒）；在 0.2.2 上成立一半——那代没有载体闸门，
只有我们手写的 `requestTrust`（Host + Origin + 端口 + `Sec-Fetch-Site`）。

### 改法

| 之前 | 之后 |
| --- | --- |
| `engines.dsh: >=0.2.2-rc.1 <0.3.0-0` | `>=0.2.3-alpha.1 <0.3.0-0`——0.2.3-alpha.1 是首个带 `WebRoute.auth` 的版本，声明范围里的每台宿主都会先替我们拒一次 |
| 路由描述靠载体默认值 | 新增 `hindsightRoute(handler)` 工厂，显式写 `auth: 'required'`（默认值是上游的，改默认值不该等于把开着的门打开）；`check-service` 读这个字段 |
| `requestTrust` 的注释说「webServer 不过任何连接层检查」 | 改成「第二道门」：它留着是因为闸门只在有人回答时才有效——某个 profile 的 `webserver/authorize` 放行一切，或按本页不携带的凭据准入，`/apply`、`/credentials`、`/daemon/*` 就仍然敞开 |
| `dsh.verifiedAgainst: 0.2.2-rc.3` | `0.2.3-alpha.4`（engines 是「支持范围」，verifiedAgainst 是「我们真跑过门的版本」） |

### 门（都做过变异验证）

| 新加的门 | 变异 | 结果 |
| --- | --- | --- |
| `check-service`：路由必须带 `auth: 'required'`、`kind/path/handler` 齐全 | 删掉 `auth` | 红 |
| 同上 | 改成 `auth: 'anonymous'` | 红 |
| `check-manifest`：`engines.dsh` 下界不得低于 0.2.3 | 改回 `>=0.2.2-rc.1` | 红 |

### 生效

Host 侧改动（`index.js`、`package.json`）：**重启实例**才生效；`client.js` 未动。

### 代价

还在 DSH 0.2.2 的宿主会被插件管理器的 requirements 挡下（`engines.dsh` 未满足即拒绝安装/激活），
需要 `setVersionExemption` 豁免或升内核。两个本机实例都是 0.2.3-alpha.4，不受影响。


## 0.9.1 — 宿主升到 0.3.0-rc.1：上界把插件自己挡在门外

### 起因

本机实例更新后（桌面壳 `2.0.26-next` → `2.0.27-next`，内核 `0.2.3-alpha.4` → `0.3.0-rc.1`），
插件在启动时被整包跳过：插件列表里看得到包，但没有任何功能，也没有报错。

### 取证（2026-12-13，`.dsh-inst-xcmmisop`）

| 断言 | 证据 |
| --- | --- |
| 宿主确实拒绝了 | `logs/desktop-next-2026-12-13.3.jsonl` 10:20:25.731Z：`bundle.skipped` … `Plugin dsh-hindsight-studio@0.9.0 is incompatible with dsh 0.3.0-rc.1: requirements {"engines.dsh":">=0.2.3-alpha.1 <0.3.0-0"}` |
| 判定在哪一行 | `dsh-app-boot/lib/index.js:7988` `semver.satisfies(version, range, { includePrerelease: true })`，拒绝文案在 `:8046` |
| 为什么 `0.3.0-rc.1` 落选 | `0.3.0-rc.1 > 0.3.0-0`（数字标识符恒小于字母标识符），旧上界 `<0.3.0-0` 必然排除它 |
| 副作用 | 行没插进来，`patch: entry "hindsight-studio" not found` 反复刷；配置页随之消失 |
| 不是代码坏了 | 逐个核对依赖的原生面，全部未变：`webServer.register` + `route.auth` 默认 `required`（`dsh-host-webserver/lib/index.js:378,653-655`）、`pluginManager` 服务名、`dsh.bundle.patch`（`dsh-app-boot:9096`）、`dsh.client` 三字段校验（`dsh-client-modules/lib/index.js:153-163`）、槽位声明（`plugins.row.config` keyed / `plugins.detail.section` list）、`__ModuleLoader__` 模块表、`dshDesktop.browser.acquire(workspace)`/`release(lease)` 与一次性租约（`app.asar/lib/preload-app.cjs`、`lib/browser-guests-Bo8oFON1.js:108,114,118`） |
| 六道门为什么没拦住 | 门读的是文件，没有一道读宿主；`engines.dsh` 恰恰是一条关于宿主的声明 |

### 改法

| 之前 | 之后 |
| --- | --- |
| `engines.dsh: >=0.2.3-alpha.1 <0.3.0-0` | `>=0.2.3-alpha.1 <0.4.0-0`——保留 0.2.x 的既有支持，接纳 0.3.x 及其预发布 |
| `dsh.verifiedAgainst: 0.2.3-alpha.4` | `0.3.0-rc.1`（engines 是支持范围，verifiedAgainst 是实机跑过的版本） |
| 没有任何门读宿主 | `check-manifest` 第 7 项：找得到安装就从未打包的 asar 头里读 `desktop-runtime.json` 的 `release.dshVersion`，用与宿主同规则的区间判定核对 `engines.dsh`；`verifiedAgainst` 必须落在同一区间内；找不到安装（CI、裸检出）打印一行跳过，不判红 |

### 门（都做过变异验证）

| 新加的判据 | 变异 | 结果 |
| --- | --- | --- |
| `check-manifest` 第 7 项：`engines.dsh` 必须接纳本机内核 | 上界退回 `<0.3.0-0` | 红（2 条：内核不被接纳 + `verifiedAgainst` 出界） |
| 同上 | `verifiedAgainst` 改成 `0.4.0-rc.1` | 红 |
| 同上 | 删掉 `verifiedAgainst` | 红 |
| 同上 | 区间写成不可判的形状 | 红 |
| 同上 | 搜索路径全部指向不存在的目录 | 绿 + 一行跳过（不误报） |

### 生效

`index.js` / `client.js` 都未改；变的是 `package.json` 里的声明，**重启实例**才会被重新判定。

### 代价

还在 0.3.0 之前、且不满足 `>=0.2.3-alpha.1` 的宿主照旧被拒；`0.4.0` 之后的宿主需要下一次重审上界——
这一次由第 7 项当场报红，不再靠人记。

## 0.9.2 — 宿主升到 0.4.0-rc.2：上界再放宽一次

### 起因

实例更新后（桌面壳 `2.0.29-next` → `2.0.32-next`，内核 `0.3.0-rc.3` → `0.4.0-rc.2`），0.9.1 的
`engines.dsh: >=0.2.3-alpha.1 <0.4.0-0` 把 `0.4.0-rc.2` 判在门外：启动日志 `bundle.skipped`，
插件整包跳过，`patch: entry "hindsight-studio" not found` 随之出现。

这次 0.9.1 加的 `check-manifest` 第 7 项（宿主内核对账）在改任何代码之前就当场报红，
`maintainer_compat` 也给出 `incompatible`。

### 取证（2027-01-01，`.dsh-inst-xcmmisop`）

| 断言 | 证据 |
| --- | --- |
| 宿主确实拒绝了 | `logs/desktop-next-2027-01-01.0.jsonl` 08:44:40Z：`bundle.skipped` … `Plugin dsh-hindsight-studio@0.9.1 is incompatible with dsh 0.4.0-rc.2: requirements {"engines.dsh":">=0.2.3-alpha.1 <0.4.0-0"}` |
| 为什么落选 | `0.4.0-rc.2 > 0.4.0-0`（数字标识符恒小于字母标识符），旧上界 `<0.4.0-0` 排除它 |
| 不是代码坏了 | 在 0.4.0-rc.2 的 `app.asar` 上逐项核对 44 处原生面，全部成立：`webServer.register` + `authPolicy` 默认 `required` + HTTP `authorize(request, responder.auth)`（`dsh-host-webserver/lib/index.js:495,579-586`）；`pluginManager` 服务名；`dsh.bundle.patch` 与 `semver.satisfies(..., { includePrerelease: true })`；`dsh.client` 三字段校验、`__ModuleLoader__`；`rowConfigKey` `<包名>#<行 id>`；槽位 `plugins.row.config`（keyed）/ `plugins.detail.section` / `sidebar.panellist`；`locale.register/bind`；primitives `Switch`；`dshDesktop.browser.acquire(workspace)` / `release(lease)` 与一次性租约（`lib/browser-guests-BUlJOJTr.js:69`）；`dsh-settings` 的 `volatile` |
| 运行中客户端 | `cordis_inspect` 客户端 `Slots`：`plugins.row.config` available，`kind: keyed`，ownerProps 仍为 `view` / `form` |
| 可选服务 | `pluginNavigation`、`layout` 仍在客户端包里 |

### 改法

| 之前 | 之后 |
| --- | --- |
| `engines.dsh: >=0.2.3-alpha.1 <0.4.0-0` | `>=0.2.3-alpha.1 <0.5.0-0`——保留 0.2.x 的既有支持，接纳 0.4.x 及其预发布 |
| `dsh.verifiedAgainst: 0.3.0-rc.1` | `0.4.0-rc.2` |
| — | `index.js` / `client.js` 未改；`check-manifest` 第 7 项与其余门禁未改 |

### 门（变异验证）

| 变异 | 结果 |
| --- | --- |
| 上界退回 `<0.4.0-0` | 红（2 条：内核不被接纳 + `verifiedAgainst` 出界） |
| `verifiedAgainst` 改成 `0.5.0-rc.1` | 红 |
| 删掉 `verifiedAgainst` | 红 |
| 区间写成不可判的形状 | 红 |
| 搜索路径全部指向不存在的目录 | 绿 + 一行跳过（不误报） |

### 生效

变的是 `package.json` 里的声明，**重启实例**才会被重新判定。

### 代价

`0.5.0` 之后的宿主需要下一次重审上界——由 `check-manifest` 第 7 项当场报红，不再靠人记。
