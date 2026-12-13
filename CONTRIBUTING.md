# 贡献指南

## 环境

- Windows x64，一个可用的 DSH 安装（桌面壳 + Harness 内核）；
- Node.js 22 及以上（只用来跑门，插件本身没有构建步骤也没有依赖）；
- 不需要 `npm install`：仓库没有 `dependencies`。

## 改动的三类与对应门

| 改动 | 必须先跑 |
| --- | --- |
| `package.json`（含 `engines.dsh`）/ `cordis.patch.yml` / `locale/` | `node tools/check-manifest.mjs` |
| `client.js` | `node tools/check-client.mjs` |
| 任何 `.md` | `node tools/check-docs.mjs` |

`npm run check` 一次跑完六套。CI 与本地跑的是同一条命令。

第四套（`check-service.mjs`）在临时 `USERPROFILE` 沙箱里跑 Host 半的配置逻辑：patch 读取、apply/effective
往返、drift 规则与六项部署前置。它**不碰网络、不碰真实 profile、不起子进程**——需要真实服务的验证
（冷启动、重试、job 生命周期）留在 `docs/testing.md` 的实机记录里。

## 风格

- 两空格缩进、LF 换行（见 [.editorconfig](.editorconfig)）；文件末尾留一个换行；
- 客户端只用宿主主题变量 `--dsw-alias-*`，不写死颜色，不 import Harness Client 私有包；
- 注释写「为什么」，不写「这一行在做什么」；
- 面向用户的文案进 locale 字典，不在组件里内联中文字符串。

## 提交与发布

- 提交信息用一句话说明**行为变化**，不写「update files」；
- 版本号、tag、Release、npm 与插件市场条目都属于对外动作，由维护者逐项批准后执行，
  见 [维护规范](MAINTAINING.md)。
