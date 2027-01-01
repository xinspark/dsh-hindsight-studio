# 版本兼容

## 验证基线

| 项 | 值 |
| --- | --- |
| 桌面壳 | `dsh-desktop-next 2.0.32-next` |
| Harness 内核 | `@deepseek-ai/dsh 0.4.0-rc.2` |
| 平台 | Windows x64 |
| `engines.dsh` | `>=0.2.3-alpha.1 <0.5.0-0` |
| `dsh.verifiedAgainst` | `0.4.0-rc.2` |

`dsh.verifiedAgainst` 只写**实际跑过门与实机验收**的版本。尚未完成一次装机验收时该字段缺席，
而不是写一个预期值。

已实机验收过的内核（同一台 Windows x64）：

| 内核 | 验收于 | 版本 |
| --- | --- | --- |
| `0.2.3-alpha.4` + 桌面壳 `2.0.26-next` | 2026-12-13 | 0.9.0 |
| `0.3.0-rc.1` + 桌面壳 `2.0.27-next` | 2026-12-13 | 0.9.1 |
| `0.4.0-rc.2` + 桌面壳 `2.0.32-next` | 2027-01-01 | 0.9.2 |

## `engines.dsh` 规则

- 下界是首个包含本插件依赖的全部原生契约的版本（`plugins.row.config` 的 `form` 属性、
  `WebRoute` 的 `kind`、`SubprocessSpawnSpec.argv`）；0.9.0 起多一条硬理由：`WebRoute.auth`
  自 0.2.3-alpha.1 才有（0.2.2-rc.3 没有这个字段），而插件的公开描述声明「路由由宿主把关」，
  下界低于 0.2.3 会让那句声明变假——`check-manifest` 会拦；
- 上界按**次版本**封顶（`<0.5.0-0`），不要绑到下一个补丁的预发布——补丁升级不应让插件失活；
- **每次宿主升到新的次版本（含预发布）都要重审一次上界**。0.9.0 的教训：上界 `<0.3.0-0` 把
  `0.3.0-rc.1` 判为不兼容，宿主在启动时整包 `bundle.skipped`（`incompatible-version`），
  而当时六道门全绿——门读的是文件，没有一道读宿主。0.9.1 起 `check-manifest` 第 7 项会拿本机
  装好的内核来核对这条声明（找不到安装则打印跳过、不判红），所以这件事不再靠人记；
  0.9.2 是这套流程第一次自己报红：0.4.0-rc.2 落进旧上界外，第 7 项在改任何代码之前就红了，
  随后在 0.4.0-rc.2 的 `app.asar` 上逐项核对 44 处原生面全部成立，只放宽上界、不动代码；
- 引擎不匹配时 Loader 会**静默跳过**该条目：插件列表里看得到包，但没有任何功能，也没有报错。

## DSH 升级后的对账清单

1. 记下新实例的桌面壳版本与内核版本；
2. 跑 `npm run check`：`check-manifest` 第 7 项会自动核对 `engines.dsh` 是否接纳本机内核，
   红就说明上界（或下界）要跟着新宿主改；
3. 逐项核对 [原生契约](native-contracts.md) 里的符号是否仍然存在、签名是否变化：
   - `plugins.row.config` 的 owner props 是否仍含 `form`；
   - `plugins.detail.section` 的 owner props 是否仍只有 `subject`；
   - `webServer.register` 的 `WebRoute` 是否仍是 `kind` + Node handler；
   - `subprocess.spawn` 的 spec 字段名（`argv` / `cwd` / `stdio` / `graceMs`）；
   - `window.dshDesktop.browser` 的 `acquire` / `release` 与 `about:blank#<lease>` 挂载契约，
     以及租约是否仍是一次性（`lease.attached`，见 §15）；
4. 全绿后更新本文件基线表、`docs/reference/native-contracts.md` 与 `CHANGELOG.md`，
   再把 `dsh.verifiedAgainst` 抬到新版本。

## 不要做的事

- 不要为了让门变绿而放宽断言：先判断上游契约是否真的变了，再决定改断言还是改实现；
- 不要在 `engines.dsh` 上界写入具体补丁号（如 `<0.2.3-0`）——那会让每个补丁升级都要求重新发版；
- 不要用 `link:` 安装来「快速验证」Host 半边是否可用：相对解析会让缺少父目录依赖的插件静默 inactive，
  看到的是假故障。
