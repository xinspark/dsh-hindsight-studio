# 安全策略

## 这个插件会碰到什么

| 动作 | 范围 | 说明 |
| --- | --- | --- |
| 注册 HTTP 路由 | 本机 Web 载体上的 `/hindsight/*` 前缀 | M0 只回答探活；M1 起反代到本机 daemon |
| 起子进程（M3 起） | `uvx` / `python` / `pg_ctl` | 显式传 env，不使用 `setx` |
| 读配置文件 | `~/.hindsight/coding-agent.json` | 只读，用于状态展示 |

它不写 `coding-agent.json` 的 bank 段，不删除记忆库，不读取系统凭据以外的密钥，
也不把任何 token 写进 patch 或日志。

## 凭据

API key 走宿主的凭据服务，不落 `cordis.patch.yml`、不落仓库、不落日志。
本仓库的 `docs-private/`（除入口 README 外不入库）也不允许写密钥原文。

## 报告问题

请通过仓库 Issues 报告，附：DSH 版本（桌面壳 + 内核）、插件版本、复现步骤、
以及 `/hindsight/health` 的返回。请勿在 Issue 里粘贴 API key、`coding-agent.json` 全文或
profile 的 `.env`。
