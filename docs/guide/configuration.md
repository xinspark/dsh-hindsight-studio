# 配置项

配置分成两组：**这份插件读的**（`cordis.patch.yml` 的 `config` 段）与
**daemon 读的**（`~/.hindsight/profiles/<profile>.env`）。第 1 节是字段清单，第 2 节说明两者为什么
是两份值，第 3 节说明改完怎么生效。

## 1. 字段

| 组 | 键 | 写入哪里 | 说明 |
| --- | --- | --- | --- |
| 会话（LLM） | `model.preset` | 仅 patch | 自由文本标签，便于人读；不参与任何请求 |
| | `model.provider` | `.env` `HINDSIGHT_API_LLM_PROVIDER` | 目前只提供 `openai` 一种形状 |
| | `model.baseUrl` | `.env` `HINDSIGHT_API_LLM_BASE_URL` | **必须是 OpenAI 兼容前缀**（`…/v1`） |
| | `model.model` | `.env` `HINDSIGHT_API_LLM_MODEL` | 网关若命名空间化，写完整 id（如 `deepseek/deepseek-v4.1-flash`） |
| | `model.reasoningEffort` | `.env` `HINDSIGHT_API_LLM_REASONING_EFFORT` | 空 = 不发送该参数；思考模型常需要 `none` |
| | `model.strictSchema` | `.env` `HINDSIGHT_API_LLM_STRICT_SCHEMA` | grammar 强制结构化输出 |
| | `model.jsonMode` | `.env` `HINDSIGHT_API_LLM_OPENAI_COMPATIBLE_JSON_MODE` | 端点是否支持 `response_format` |
| 向量化 | `embedding.baseUrl` / `model` | `.env` `HINDSIGHT_API_EMBEDDINGS_OPENAI_*` | 同时固定 `EMBEDDINGS_PROVIDER=openai` |
| | `embedding.batchSize` | `.env` `HINDSIGHT_API_EMBEDDINGS_OPENAI_BATCH_SIZE` | 单次请求的输入条数上限；按厂商上限填（百炼 20、OpenAI 100），超限整批 400 |
| 重排序 | `rerank.mode` | `.env` `ENABLE_RERANKING` + `RERANKER_PROVIDER` | `native` → `cohere`；`rrf` → `rrf`；`off` → 关掉该阶段 |
| | `rerank.baseUrl` | `.env` `HINDSIGHT_API_RERANKER_COHERE_BASE_URL` | **Cohere `/v2/rerank` 形状**的地址（本地 shim 或官方端点） |
| | `rerank.model` | 仅 patch | shim 忽略模型名，故不写入 `.env` |
| 服务与目录 | `storage.root` / `service.*` | 仅 patch | 存储根与 spawn 参数，M3/M4 消费 |

密钥不进 patch：写的是 daemon 的 `.env` 里那三行（`HINDSIGHT_API_LLM_API_KEY`、
`HINDSIGHT_API_EMBEDDINGS_OPENAI_API_KEY`、`HINDSIGHT_API_RERANKER_COHERE_API_KEY`），页面只显示
「已配置 · 长度」。

## 2. 意图与生效：为什么是两份值

| 文件 | 角色 | 谁读 | 什么时候变 |
| --- | --- | --- | --- |
| `cordis.patch.yml` 的 `config` | **意图** | 只有这一页 | 点「保存」 |
| `~/.hindsight/profiles/<profile>.env` | **事实** | daemon 进程 | 点「应用到服务」 |

保存不会改 `.env`，`.env` 变了也不会动 patch。这个分离是必要的（daemon 的 keys 只在那份文件里，
而 patch 是 DSH 的配置载体），代价是**两边会静默漂移**：保存一个模型名之后 daemon 仍在跑旧值，
页面却显示「已保存」。

所以配置页有一条常驻核对行（`daemon 的 .env`）：逐字段比较页面值与文件值，不一致时黄点并列出
`字段 页面=… / daemon=…`。「应用到服务」把页面值写进 `.env`，然后停 daemon、等端口释放、再启动，
让它读到新值。

写入是行级替换：第一次写入前备份 `.bak-before-apply`，只改涉及的那几行，空值表示**删掉该行**
（让它回落到 Hindsight 自己的默认），并回报哪些键 changed、哪些 unchanged。

## 3. 生效方式

| 层 | 什么时候读 | 改完怎么生效 |
| --- | --- | --- |
| `locale/*.json` 的 `meta.*`、`icon` | 宿主导入条目时 | 重启 DSH |
| `cordis.patch.yml` 的 `config` 段 | 条目激活时 | 行重启（保存表单即触发） |
| `client.js` | 页面加载 | 刷新页面 |
| daemon 的 `.env` | **daemon 进程启动时** | 「应用到服务」（写文件 + 重启 daemon） |

最后一行的意思是：手改 `.env` 之后不重启，daemon 仍跑旧值 —— 这是环境变量的本质，不是插件的选择。

## 4. 不归本插件管

`~/.hindsight/coding-agent.json` 的 bank 行为段（`pages` / `gitIngest` / `autoInject` /
`bankIdTemplate` / `observationScopes`）由官方记忆插件管理并有自己的 re-sync 逻辑；本插件只读它。
`daemonProfile` / `embedVersion` 两个字段本插件读（决定读哪份 `.env`、用哪个 CLI 版本）。
