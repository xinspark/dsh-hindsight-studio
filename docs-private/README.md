# 私有文档（不入库）

这里放**不公开**的材料：路线图、待办、决策记录、调研/实验、发版草稿、本机环境记录。

- 公开文档在 [docs/](../docs/README.md)，维护者作业规则在 [MAINTAINING.md](../MAINTAINING.md)；
- 本目录**除本 README 外全部被 `.gitignore` 排除**（`docs-private/*` + `!docs-private/README.md`），
  不会进入 git 仓库，也不会随 npm 包发布（`docs-private/` 不在 `files` 里）；
- **不放密钥 / token / 密码** —— 凭据用系统凭据管理，这里只记「用哪个键、在哪配」；
- 本机绝对路径、实例名、端口可以写，但不要复制到公开 Issue / PR / 文档；
- 结论一旦稳定，就**升级为公开文档**（见下表），私有件只保留过程与草稿。

## 目录与命名

```
docs-private/
├── README.md                        ← 唯一入库文件（本文件）
├── roadmap.md                       ← 方向、优先级、明确不做的
├── todo.md                          ← 可勾选待办（短周期，做完就删/归档）
├── decisions/NNNN-短标题.md          ← 决策记录（ADR），四位编号
├── research/YYYY-MM-DD-主题.md       ← 调研 / 实验 / 现场取证
├── env/machine.md                   ← 本机环境快照（版本、路径、安装方式）
├── release/X.Y.Z-checklist.md       ← 发版前私有检查清单
└── release/X.Y.Z-notes.md           ← Release / 市场文案草稿
```

- 与时间相关的文档带日期（`YYYY-MM-DD`），与顺序相关的带编号（`NNNN` / `X.Y.Z`）；
- 过期材料不删，移入 `archive/` 并在顶部标「历史存档 · 已被 X 取代」。

## 升级路径（私有 → 公开）

| 私有材料 | 升级成 |
| --- | --- |
| 决策记录（已定） | `docs/design.md` 或 `docs/reference/*`（只留结论与理由，过程留在私有） |
| 调研 / 实验 / 现场取证 | `docs/experience/NN-*.md` 或 `docs/reference/native-contracts.md` |
| 发版检查清单 | 脱敏后合并进 `docs/testing.md` 的实机验收表 |
| 发版说明草稿 | `CHANGELOG.md` 定版段 + GitHub Release 正文 |
| 本机环境记录 | `docs/testing.md` 的验收表（只留版本与结果，路径留在私有） |
| 路线图 / 待办 | 一般不公开；变成用户可见能力时写进 README / design |

## 当前内容（本机）

> 这些文件**被 `.gitignore` 排除**，只存在于维护者本机；新克隆的仓库里只有本 README。

| 文件 | 内容 |
| --- | --- |
| `roadmap.md` | 方向、优先级、明确不做 |
| `todo.md` | M0 收尾 / M1 / M2 三组待办 |
| `decisions/0001-文档分层与零配置骨架.md` | 为什么照参考插件分层、为什么 M0 不声明 Config、为什么 Host 半边零 import |
| `research/2026-11-15-现场取证与原生契约核对.md` | 设计文档 v1.0 与现网的 9 处冲突、五进程实测、目录体积 |
| `research/2026-11-16-详情页与配置页改版调研与方案.md` | dsh-ops 的 12 条设计规则、我方详情页 11 条 + 配置页 10 条实拍诊断、两页的分卡新方案（待拍板） |
| `env/machine.md` | 本机 DSH / profile / 安装方式与端口快照 |

**规则**：入库的本 README **不链接**上面这些未入库文件（否则克隆后是死链），只以行内代码列出名字。

## 模板

### 决策记录（ADR）

```md
# NNNN · 一句话标题

- 日期：YYYY-MM-DD
- 状态：提案 / 已定 / 已废弃（被 NNNN 取代）

## 背景
为什么现在要做这个决定；约束是什么。

## 选项

| 选项 | 优点 | 代价 |
| --- | --- | --- |
| A |  |  |
| B |  |  |

## 决定
选哪个，为什么；明确不做什么。

## 后果
行为变化、兼容性、需要同步更新的公开文档 / 测试。

## 证据
命令、日志、源码位置、实机结果（可复跑）。
```

### 调研 / 实验

```md
# YYYY-MM-DD · 主题

## 问题
## 方法（版本、命令、样本、口径）
## 数据 / 输出（原始结果，脱敏）
## 结论
## 对公开文档 / 代码的影响
```

### 本机环境快照

```md
# 本机环境（YYYY-MM-DD）

| 项 | 值 |
| --- | --- |
| DSH NEXT | 版本 / 安装目录 |
| Harness 内核 | 版本 / app.asar 路径 |
| 本机 home / profile | 路径 / profile 名 |
| 插件安装方式 | junction / npm / 本地目录，解析到的真实路径 |
| Node / 运行时 | 版本与解释器路径 |
```
