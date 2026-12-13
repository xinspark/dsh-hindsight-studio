# 维护规范（MAINTAINING）

> 维护者作业手册。规则由仓库所有者制定，维护者按此执行；公开文档只写已发生的事实。

## 1. 角色与范围

维护者负责 `dsh-hindsight-studio`（包名与仓库名相同）的四件事：

1. **GitHub 运维**：Issues / PR 分诊、复现、回复草稿，按批准执行回复/关闭/合并；
2. **跟随 DSH 版本**：实例升级后判断插件是否需要适配，按 [版本兼容](docs/reference/compatibility.md) 复核；
3. **发版与 npm**：版本号、CHANGELOG、tag、GitHub Release；
4. **文档分层**：公开文档（`docs/`）只记已发生的事实；计划、决策过程、本机信息放 `docs-private/`。

## 2. 硬规则

- **所有对外部有影响的动作先获得所有者逐项批准**，批准前只准备草稿：`git push`、打 tag、
  建 Release、改仓库设置、Issue/PR 写操作、`npm publish`、插件市场条目变更；
- **不需要批准的本地动作**：读代码/远端资料、跑门、改代码、本地 commit、本地 tag、写草稿；
- **不写密钥**：token、密码只留系统凭据；`docs-private/` 只记「用哪个键、在哪配」；
- **公开文档不写本机路径 / 用户名 / 凭据**：需要举例时用 `<home>`、`<profile>`、`<root>` 占位；
- **发布前四套门全绿**，且 `dsh.verifiedAgainst` 只写实际跑过实机验收的版本。

## 3. 验证门

```bash
node tools/check-manifest.mjs   # 清单 / patch / locale 键集 / 模块形态 / 图标
node tools/check-client.mjs     # 客户端半边渲染冒烟
node tools/check-docs.mjs       # 公开文档与私有入口 README 的链接与锚点
```

- 四套都不需要装好的 DSH（第四套连 Hindsight 都不需要），CI 在 Ubuntu 上跑同一组；
- `prepublishOnly` 跑 `npm run check`；
- 门变红时先判断是**实现错了**还是**上游契约变了**，不要只改断言让它变绿。

## 4. 发版流程

1. 改代码/文档：`CHANGELOG.md` 新开一节，README 的功能/安装说明同步；
2. `package.json` 版本号 + 本地 commit + 本地 annotated tag（如 `v0.1.0`）；
3. **请求批准**后推 `main` 与 tag；
4. tag 触发发布工作流：校验 tag 与版本一致 → 跑门 → `npm pack --dry-run` → `npm publish`；
5. 复核 `registry.npmjs.org` 的 `dist-tags.latest` 与 provenance（镜像有延迟，不用镜像 404 判失败）；
6. 建 GitHub Release（正文取 CHANGELOG 对应节）；市场条目只在功能描述/仓库地址变化时更新；
7. 本机 profile 要吃新版本：本地目录安装（`link:`）时**重启 DSH**；本轮改动若动了
   `package.json` 的 `dsh.client`，也必须重启，因为客户端模块图在条目启动时重建。

### 首发那一步为什么不能走 OIDC（已实测）

npm 的 trusted publisher 配置入口挂在**包自己的设置页**（`npmjs.com/package/<name>/access`）上，
包还不存在时那一页不存在，也就没有地方建立信任关系。用 OIDC 去发一个全新包会在 publish 那一步
失败。这是 npm 侧已知的限制，不是本仓库的配置问题。

所以首发顺序只能是这样：**先让包以任意方式存在于 registry** → 在包设置页加 trusted publisher
（Organization/user `xinspark`、Repository `dsh-hindsight-studio`、Workflow filename `publish.yml`、
勾选 Allow npm publish）→ 之后所有版本由 tag 触发 `publish.yml` 经 OIDC 发出，**不再需要任何
长期 token**。

首发那一次的具体做法与结果记在 `docs-private/`（不发包）；本节只留顺序约束与配置坐标。
注意：新建的 trusted publisher 配置**必须在 2 天内完成首次成功发布**才生效，否则会过期作废。

### 首发与可信发布的实测记录

这三条都是 2026-11-28 首发时踩出来的，不是读文档得来的：

1. **首个版本只能用凭据直发**。用了构建一次性的 granular token（read and write、All packages、
   Bypass 2FA），`npm publish` 成功后在 npm 页面上立刻删除；随后在包设置页建立信任连接：
   `xinspark` / `dsh-hindsight-studio` / `publish.yml`，Allowed actions 只勾 `Allow npm publish`
   （`Allow npm dist-tag` 不勾——本仓库不发 dist-tag）。
2. **`Status: Pending validation` 不是失败**。配置刚建成时页面显示待验证并给出截止时间
   （本次是 `Nov 29, 2026, 9:56 PM UTC`）；首条经 OIDC 发出的版本成功后，它会变成 `Valid`。
   所以「配好了」不等于「以后都能用」，配完必须立刻切一版真实发布来绑定。
3. **tag 打在哪个提交上是有行为的**。首个 tag 指向的提交早于「已发布就跳过」这一步的判断，
   于是它走到 `npm publish` 并拿到 `ENEEDAUTH`——工作流红的那一次不是配置错，是 tag 指错了提交。

注册表上另外存在一个 `0.0.0-stage`（描述是 staged publishing 的临时占位，`stub: true`，
作者 xinspark，时间戳紧挨首发）**来源未确认**；`dist-tags.latest` 指向真实版本，正常安装拿不到它。
清掉它要一次带凭据的 `npm unpublish`，目前留着。

### 本机安装方式

开发期用本地目录安装（`link:`）。本插件的 Host 半边**零包 import**，因此 `link:` 不会踩
「父目录缺依赖 → 静默 inactive」的坑；这条约束要一直保持——一旦 Host 半边需要 import 上游包，
就必须改成 tarball 安装并在本文件记录理由。

## 5. DSH 升级对账

1. 记录新实例版本（桌面壳 + Harness 内核）；
2. 跑四套门（`npm run check`）；
3. 按 [原生契约](docs/reference/native-contracts.md) 逐项核对符号是否仍然存在、签名是否变化；
4. 全绿后更新基线表、`docs/reference/native-contracts.md` 与 `CHANGELOG.md`，再抬 `dsh.verifiedAgainst`；
5. `engines.dsh` 上界按次版本（`<X.<minor+1>.0-0`），不要绑到下一个补丁的预发布。

## 6. 文档分层

| 层 | 位置 | 入库 | 规则 |
| --- | --- | --- | --- |
| 公开 | `README.md` / `README.en.md` / `docs/` | ✅ | 只写已发生的事实；相对链接必须过 `check-docs` |
| 维护者 | 本文件 | ✅ | 作业流程、发版规则、升级清单 |
| 私有 | `docs-private/` | 仅 `README.md` | 路线图、待办、ADR、调研、本机环境、发版清单；其余被 `.gitignore` 排除 |

**多语言**：`locale/*.json` 覆盖 8 种官方语言（zh / en / ja / de / es / fr / pt / ru），
`meta.title` / `meta.description` 键集一致；`client.js` 的界面字典同样注册 8 种语言，
非中文语言当前复用英文文案（待翻译），但键集必须一致。`locale/*.json` 是宿主启动时读取的
包元数据，改完要重启 DSH 验证；`client.js` 里的字典刷新页面即可。

## 7. 当前状态（事实）

- 0.9.1 **已合并、待发布**（宿主内核升级后的兼容修复）：GitHub `xinspark/dsh-hindsight-studio` 打 tag，npm 同名包由 tag 触发的
  `publish` 工作流经 OIDC 可信发布（`_npmUser` 为 `GitHub Actions`，带 SLSA v1 provenance，
  不存任何 npm token）；发一条新版本的路是：改代码 → 抬版本 → commit → 打 tag → 推送；
- 首发是怎么跨过「npm 不给不存在的包配可信发布」这道门槛的、以及三条实测约束，写在
  `## 4. 发版流程` 的末节，不在本节重复；
- 里程碑：M0–M3 已完成（骨架 / 四层数据面与反代 / 配置与四步连通性测试 / 安装向导），M4 存储根迁移未做；
- 实例分工：真实测试实例 `.dsh-inst-<B>`（本地目录安装 `link:` + `dsh.profile.bundles`），
  开发实例 `.dsh-inst-<C>`（跑开发中的 DSH，不装本插件）；
- **profile 会被出厂化清空**：`dependencies`、`dsh.profile.bundles`、`node_modules` 会一起消失，只剩
  patch 行，日志里表现为 `patch: entry "hindsight-studio" not found`。修法是把「依赖 + bundles」两条
  补回再重启，不要去重建 patch 行；
- 已知：保存配置会**重启该行**（`meta.volatile` 未生效）；打扰目标是回环地址时才真的探端口，
  远端 LLM 地址的行显示「远程」，不进「N/M 已启用」的分母，也不把整体判定压成故障；
- 六套门全绿，包括「工具会话里 `spawnSync` 拿不到管道」这种环境（门会退化成不带报错文本的判据）。


### 改动生效规则（实测）

| 改了什么 | 怎么生效 |
| --- | --- |
| `client.js` | **刷新页面即可**。宿主按 `mtimeMs`/`ctimeMs`/`size` 重算 bundle 的 `rev`，新组合 URL 自然带新代码（本次实测：改文案后刷新，新文案出现，未重启实例） |
| `index.js`（Host 半） | 重启该实例（Loader 条目重新执行 `apply`） |
| `package.json` 的 `dsh.client` / `cordis.patch.yml` | 重启该实例（模块图与行配置在条目启动时重建） |
| `locale/*.json`、`icon.svg` | 重启该实例（宿主在不激活插件时读取） |

### 重启目标实例的正确方式

本机是两个 DSH 实例并存（桌面多开器）。重启**只重启目标实例**，不要用会杀掉全部 `DSH NEXT`
进程的脚本；多开器自带无界面 CLI：

```powershell
# 环境里不能残留 ELECTRON_RUN_AS_NODE=1（DSH 的 asar 读取工具会设置它），
# 否则 DSH NEXT.exe 被当成 Node 运行、启动即退出（exit 0，无日志）。
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
$exe = '<launcher>\DSH-NEXT-Multi.exe'
Start-Process $exe -ArgumentList @('--e2e-stop','inst-<id>','--force') -Wait -WindowStyle Hidden
Start-Process $exe -ArgumentList @('--e2e-launch','inst-<id>') -Wait -WindowStyle Hidden
# 结果写在 <launcher data>\cache\last-cli.json：phase=running / hostPid / running[]
```
