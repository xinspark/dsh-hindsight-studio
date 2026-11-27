# 01 · 重启实例时报「进程已退出（退出码 0）」，没有任何日志

## 症状

用桌面多开器的无界面 CLI 重启一个 DSH 实例：

```powershell
DSH-NEXT-Multi.exe --e2e-launch inst-<id>
```

返回 `E1006 启动后进程立即退出 / process exited immediately`：`phase: failed`、`hostPid: null`，
20 秒内没有出现窗口进程。同一个 CLI 时而在别的实例上成功。

直接手动启动同一个 exe 时更露骨：

```
<install>\DSH NEXT.exe: bad option: --next-de-elevated
```

去掉参数再启动，进程仍然立刻以 **退出码 0** 结束，且 `<home>\logs\desktop-next.log` 里
**一行新日志都没有**（说明它连日志初始化都没到）。

## 根因

在**同一个 shell 会话**里先做过 asar 读取，环境里留下了：

```
ELECTRON_RUN_AS_NODE=1
```

它是「把这个 Electron 可执行文件当成 Node 运行时使用」的开关。`Start-Process` 启动的
启动器、以及启动器 `Command::new` 拉起的 `DSH NEXT.exe` 都会继承它，于是 Electron 不再加载
`resources/app`，而是按 Node 解释参数与 stdin：

- 带参数 → `bad option: --…`（退出码 9）；
- 不带参数 → 等 stdin，立刻 EOF，退出码 0，无窗口、无日志。

## 证据

- `$env:ELECTRON_RUN_AS_NODE` 在同一个会话里为 `1`；
- 去掉该变量后，同一条 `--e2e-launch` 立刻返回 `ok: true, phase: running, hostPid: …`；
- 失败那次的 `desktop-next.log` 最后一行时间停留在中止前，成功那次在同一秒写出
  `dsh web: http://127.0.0.1:<port>/?token=****` 与 `[host] process.ready`。

## 结论

启动任何 Electron 应用（DSH 实例、启动器、验证脚本）之前，先清掉这个变量：

```powershell
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
```

同时记住它的正常用途：读 `app.asar` 里的文件时**才**需要它，且只应作用于那一次子进程
（`Start-Process` + `-Environment`，或进程级设置后恢复），不要留在父会话里。

## 影响范围

- `MAINTAINING.md` 的「重启目标实例的正确方式」已写入这一步；
- 本插件自身的 Host 半 import 了 `node:` 之外的东西吗？没有——它零包 import，因此与
  asar 读取工具互不影响；
- 不要把这条当成「实例坏了」去重建 profile：症状看起来像配置错误，实际是环境变量。
