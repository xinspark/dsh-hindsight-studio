// Client half of dsh-hindsight-studio — plain JavaScript, no build step.
//
// Shape required by the module table: a lazy factory whose id equals the package name. A
// wrong id registers silently and never renders, so `id` and `PKG` below must stay equal.
window.__ModuleLoader__.load({
  id: 'dsh-hindsight-studio',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React
    // The Host's own switch, so a boolean reads like every other boolean in DSH. A host that does not
    // expose the primitives module leaves this undefined and the page falls back to the plain
    // checkbox it used before — a missing module must degrade, not throw.
    let NativeSwitch
    try {
      NativeSwitch = require('@deepseek-ai/dsh-client-ui-primitives').Switch
    } catch {
      NativeSwitch = undefined
    }

    /** Package name: the module id and the `plugins.row.config` key prefix. */
    const PKG = 'dsh-hindsight-studio'
    /** Row id as `cordis.patch.yml` declares it. */
    const ROW_ID = 'hindsight-studio'
    /** `<package name>#<row id>` — a row is only enterable when this exact key is present. */
    const ROW_KEY = PKG + '#' + ROW_ID
    /** Detail-section id: decoupled from the package name so a rename stays local. */
    const STATUS_ID = 'hindsight-studio.status'
    /**
     * The star line's own detail-section id.
     *
     * One section per concern: the status card answers "is the stack up", the star line asks for a
     * star, and mixing them put a request for a favour inside a diagnostic card.
     */
    const STAR_ID = 'hindsight-studio.star'
    /** Panel id: one id for both halves — the navigation row and the `main` panel it selects. */
    const PANEL_ID = 'hindsight-console'
    const NS = 'hindsightStudio'
    /** The Host half's four-layer snapshot (M1). */
    const STATUS = '/hindsight/status'
    /** The Host half's four-step connectivity test (M2). */
    const TEST = '/hindsight/test'
    /** Start / stop one managed service (M2.5). */
    const SERVICE = '/hindsight/service'
    /** Read / write the daemon's API keys (M2.6). */
    const CREDENTIALS = '/hindsight/credentials'
    /** What the daemon actually loads from its profile `.env` (M2.7 — the intent/live split). */
    const EFFECTIVE = '/hindsight/effective'
    /** Write the page's configuration into that `.env` and restart the daemon (M2.7). */
    const APPLY = '/hindsight/apply'
    /** Re-queue failed retain operations (M2.8). */
    const OPERATIONS = '/hindsight/operations'
    /** Long-running CLI work, polled by job id (M3). */
    const JOB = '/hindsight/job'
    /** Deploy-time checks: uvx, PostgreSQL, secrets, port, disk (M3). */
    const PREREQS = '/hindsight/prereqs'
    /** The two managed components: install state, versions, paths, and their verbs. */
    const COMPONENTS = '/hindsight/components'
    /** Eight official locales; the client dictionary must carry the same keys in each. */
    const LANGS = ['zh', 'en', 'ja', 'de', 'es', 'fr', 'pt', 'ru']
    /**
     * Where a service's page can be opened.
     *
     * The route is answered by this plugin's Host half, which computes the live port and attaches the
     * control center's access token — so the token never enters this page or its logs, and the click
     * still lands on a page that works. `&launch=1` makes the Host start the OS browser itself,
     * because a renderer popup is dropped by the shell.
     */
    const OPEN = '/hindsight/open?id='

    // ---------------------------------------------------------------------------------------
    // Page text. Two dictionaries with identical keys: the whole page is written once and read
    // in the operator's language. Status is always a word, never a coloured glyph — the only
    // colour on this page is a real error message.
    // ---------------------------------------------------------------------------------------
    const ZH = {
      summary: '部署与配置本地 Hindsight 记忆服务，并展示它的运行状态。',
      title: 'Hindsight 工作台',

      // --- words -------------------------------------------------------------------------
      'word.ok': '已启用',
      'word.down': '未启动',
      'word.missing': '未安装',
      'word.warn': '不一致',
      'word.idle': '未检测',
      // A vendor address has nothing on this machine to probe: say where it points, do not call it
      // stopped. This is the one word that keeps a healthy stack from reading as a fault.
      'word.remote': '远程',
      'word.unknown': '未知',

      // --- running-status card -----------------------------------------------------------
      'st.title': 'Hindsight 运行状态',
      'st.comp.missing': '未检测到',
      'st.comp.available': '可用',
      'st.comp.install': '安装',
      'st.comp.installing': '正在安装…',
      'st.comp.alreadyRunning': '已经在运行，没有重复启动',
      // The progress line names the component the same way the grid does.
      'st.comp.engine': 'Hindsight引擎',
      'st.comp.postgres': 'PostgreSQL',
      'st.comp.plugin': 'Hindsight插件',
      'st.comp.pgWiped': 'PostgreSQL 大版本变了，数据目录已按新版本重建（原有记忆不会迁移）',
      'st.comp.pgWipeConfirm': '这一步会重建 PostgreSQL 数据目录（主版本变了），现有记忆不会迁移。确认的话，再点一次「可更新」。',
      'st.comp.enabled': '已启用',
      'st.comp.pgRunning': 'PostgreSQL 还在跑（PID {pid}），先点「停止」再卸载；运行中的服务器不会交出它自己的文件。',
      'st.comp.filesInUse': '有进程正占用 {path}，删不掉。先停止用到它的服务，再试一次。',
      'st.comp.stopFailed': '停不掉 PID {pid}：它可能属于别的账户，或者进程已退出、pid 文件还留着。',
      'st.comp.uninstall': '卸载',
      'st.comp.updatable': '可更新',
      'st.comp.pinnedUpdate': '更新会把页面上的「引擎版本」改成本次装上的版本',
      'st.comp.pathSuffix': ' 路径：',
      'st.comp.byPluginPage': '由「插件」页安装',
      'st.comp.noManager': '当前宿主没有暴露插件管理器，无法在本页安装或卸载。',
      'st.comp.noRemover': '这个宿主没有提供卸载接口。',
      'st.comp.daemonRunning': 'daemon 还在跑：先点同一行的「停止」，再点「可更新」——运行中的进程不会交出它正在用的引擎。',
      'st.comp.invalidVersion': '「引擎版本」不是一个版本号：{value}（留空表示 latest）',
      'st.axis.services': '服务',
      'st.axis.components': '组件',
      'st.axis.deploy': '部署',
      'st.sum.running': '{ok}/{all} 已启用',
      'st.sum.ready': '{ok}/{all} 就绪',
      'st.sum.idle': '{n} 未启用',
      // Three components and none of them there: one clause instead of the same word three times.
      'st.sum.compsMissing': '{n} 项均未安装',
      'st.startAll': '启动全部',
      'st.stopAll': '停止全部',
      'st.ops.f.queuedN': '排队 {n}',
      'st.pre.engine': '引擎',
      'st.at': '刷新于',
      'st.reprobe': '重新检测',
      'st.loading': '正在探测五个进程…',
      'st.failed': '状态查询失败',
      'st.failedWith': '状态查询失败：',
      'st.f.upstream': '上游插件',
      'st.f.contract': '契约',
      'st.f.data': '数据层',
      'st.f.drift': '配置生效',
      // The upstream plugin starts in cloud mode; without pointing it here a healthy local stack
      // records nothing at all, which is invisible unless the page says so.
      // The upstream link is a component row, right after the plugin it belongs to.
      'st.f.pluginLink': 'Hindsight插件指向',
      'st.f.pluginAt': '当前指向的地址',
      'st.link.local': '本地部署',
      'st.link.cloud': '云端',
      'st.link.custom': '自定义地址',
      'st.link.mismatch': '与配置不一致',
      'st.attach': '应用指向',
      // --- guided setup ---------------------------------------------------------------
      'wiz.title': '使用说明',
      'wiz.s6': '记忆控制台',
      'wiz.s6.lead': '记忆控制台是一个网页，用来翻记忆库、条目和写入记录；它不负责启停 daemon，所以先把服务起来再打开它。',
      'wiz.use.howto': '怎么做',
      'wiz.bodyTitle': '{name}：',
      'wiz.use.now': '现在',
      'wiz.use.defaultRoot': '默认目录（留空时）',
      'wiz.use.on': '开',
      'wiz.use.off': '关',
      'wiz.use.1a': '在配置区「基础配置」的「存储根目录」里填路径，或点右边的「选择...」挑一个目录',
      'wiz.use.1b': '留空就是「文档目录下的 Hindsight」，占位符里写着具体是哪一条',
      'wiz.use.1c': '改完点「保存」；存储根只在有东西启动时才被读取，所以回状态区把 daemon「停止」再「启动」——「应用到服务」既不写存储根，也不会因此重启 daemon。daemon 重启后才在新位置建库，旧数据不自动搬',
      'wiz.use.2a': '在配置区「会话（LLM）模型配置」里填 API 地址：OpenAI 兼容端点',
      'wiz.use.2b': 'API 协议固定 openai，不用改；模型 ID 填厂商文档里的那一个',
      'wiz.use.2c': '思考强度默认 off；要更慢更准再选 low / medium / high',
      'wiz.use.2d': '填 API KEY 后点「保存密钥」：只写进 daemon 的 profile .env，页面不回显',
      'wiz.use.3a': '在「向量（Embedding）模型配置」里填嵌入接口的 base：到 /compatible-mode/v1 或 /v1 为止，不要带 /embeddings；百炼用 https://<host>/compatible-mode/v1',
      'wiz.use.3b': '填嵌入模型 ID；维度必须与已写入的索引一致，推荐 1024',
      'wiz.use.3c': '填密钥后点「保存密钥」',
      'wiz.use.4a': '在「重排（Rerank）模型配置」里选重排模式：默认 native，有地址就走厂商接口 —— 远端地址由插件自带的适配层在本机翻译成厂商协议，你不必自己转换',
      'wiz.use.4b': 'native 下填厂商的完整重排端点（如 https://<host>/api/v1/services/rerank/text-rerank/text-rerank）与重排模型；选 rrf 就不用填',
      'wiz.use.4c': '需要时填密钥后点「保存密钥」',
      'wiz.use.5a': '三个模型都填完再装引擎：配置不齐会被拒绝，省得下载完才在密钥上失败',
      'wiz.use.5b': '在状态区「组件」的 Hindsight 引擎那一行点「安装」，装完点「重新探测」核对版本',
      'wiz.use.6a': '在状态区「组件」的 Hindsight 插件那一行点「安装」：没装之前，指向只是一个设置，谁也不会读它',
      'wiz.use.6b': '装好再回配置区「基础」选「Hindsight插件指向」：默认本地部署，云端与自定义按你选的走；保存并应用',
      'wiz.use.7a': '点状态区「启动全部」：按 daemon → 记忆控制台 → 控制中心 的顺序启动，已在跑的会跳过',
      'wiz.use.7b': '要每次 DSH 启动都自动跑一遍，把「启动时预热引擎」打开',
      'wiz.use.running': '运行中',
      'wiz.use.stopped': '未运行',
      'wiz.use.8a': '侧边栏导航里点「记忆控制台」就进这个页面；状态区「服务」里那一行显示端口——点端口用外部浏览器打开，点网址是复制网址',
      'wiz.use.8b': '它的端口默认是 daemon 端口 + 10000；改「默认服务端口（记忆控制台）」后要先停止再启动控制台（「应用到服务」只改 daemon 的 .env，控制台端口是启动参数）',
      'wiz.use.8c': '控制台里能翻记忆库、条目和写入记录；它只是一个页面，启动和停止 daemon 仍在状态区的按钮上',
      'wiz.use.8d': '记忆库不用自己建：它由 Hindsight 引擎自行管理，会按会话自动新建（默认按 git 项目命名），所以建库不是前置配置项 —— 第一次写入记忆时它就会出现',
      'wiz.oneClick': '使用说明',
      'wiz.close': '关闭',
      'wiz.back': '上一步',
      'wiz.next': '下一步',
      'wiz.finish': '完成',
      'wiz.s1': '存储根目录',
      'wiz.s3': 'Hindsight引擎',
      'wiz.s4': 'Hindsight插件',
      'wiz.s5': '启动与预热',
      'wiz.s3.lead': '安装引擎会跑一次 daemon start：uv 下载引擎、pg0 解包 PostgreSQL，首次约 1.8 GB。',
      'wiz.s4.lead': '先装上 Hindsight 插件，再配置它指向哪里，最后保存并应用。',
      'wiz.s5.lead': '按依赖顺序启动 daemon、记忆控制台、控制中心。预热开关打开后，DSH 每次启动都会执行一次这套动作。',
      'st.f.console': '记忆控制台',
      'st.f.control': '控制中心',
      'st.f.plane': '控制面',
      'st.f.daemon': 'daemon',
      'st.f.llm': 'LLM 代理',
      'st.f.rerank': 'Rerank 适配',
      'st.external': '外部进程',
      'st.pluginManaged': '内部适配层',
      // A running service with a page gets its address in the row; the hint explains what a click
      // does, because a bare port number invites nobody to try it.
      'st.f.url': '网址',
      'st.f.urlHint': '点击复制这个网址',
      'st.f.openHint': '点击在外部浏览器打开',
      'st.opened': '已在外部浏览器打开',
      'st.openFailed': '打开失败',
      // The navigation row and the console page it selects.
      'panel.title': '记忆控制台',
      'panel.loading': '正在读取地址…',
      'panel.noUrl': '读不到地址',
      'panel.noUrlHint': 'Host 没有回答记忆控制台的地址，先点「刷新」再试一次。',
      'panel.absent': '引擎还没安装',
      'panel.absentHint': '到插件详情页的「组件」里点引擎那一行「安装」，装好再回这里。',
      'panel.stopped': '记忆控制台没在运行',
      'panel.stoppedHint': '引擎在，但控制台没起来。首次启动要下载并解包引擎，可能几分钟。',
      'panel.start': '启动控制台',
      'panel.starting': '正在启动…',
      'panel.openDetail': '前往插件详情页',
      'panel.guestLeasing': '正在向桌面壳申请内嵌…',
      'panel.guestFailed': '内嵌失败（可以先用上方「外部浏览器」）',
      'panel.reload': '刷新',
      'panel.external': '外部浏览器',
      'st.copied': '已复制 {url}',
      'st.upstreamUnknown': '读不到',
      'st.upstreamMounted': '已挂载',
      'st.upstreamNotMounted': '未挂载',
      'st.contractNone': '读不到',
      'st.contractMismatch': '与 .env 不一致（json {json} / env {env}）',
      'st.contractProfileRejected': 'profile 名「{name}」不被接受（会越出存储根），已按默认 dsh-hindsight 处理',
      'st.dataNone': '读不到',
      'st.dataCount': '{banks} 个 bank · {facts} 条事实',
      'st.dataLastWrite': '最近写入 {at}',
      'st.dataFailed': '查询失败（{error}）',
      'st.dataFailedPlain': '查询失败',
      // A daemon that was never started cannot be asked for its data: that is an unanswered question,
      // not a failure, and the panel already says the daemon is down two partitions above.
      'st.dataOffline': 'daemon 未启动，未探测',
      'st.driftNone': '与 daemon 的 .env 一致',
      'st.driftSome': '{n} 处不一致：{list}',
      'st.leadFailed': '状态查询失败，下面保留上一次的结果。',
      // The lead sentence earns its place by stating the precondition the install button enforces.
      'st.leadNoPlugin': '安装引擎前必须完成所有模型配置。',
      'st.leadNoUpstream': 'Hindsight 插件还没装上：到状态区「组件」里它那一行点「安装」。',
      'st.leadStopped': '{name} 未启动；{running} 个进程在跑。',
      'st.leadExternal': '另有 {n} 个服务没在跑，本插件的启动/停止不覆盖它们。',
      'st.leadDrift': '服务在跑，但有 {n} 处配置没生效。',
      'st.leadDataDown': '进程都在跑，但数据层读不到。',
      'st.leadAllGood': '所有进程都在跑，数据层读到 {facts} 条事实。',
      'st.foot': '启动由本插件 spawn 子进程并显式传 env：写进 .env 的值在服务重启时生效，不必重启 DSH；「启动时预热引擎」只在 DSH 启动那一刻读一次，改了要重启 DSH 才有下次动作。PostgreSQL 由 daemon 启动时一并拉起，平时不需要单独启动它。',
      'st.busySeconds': '正在执行… {seconds}s',
      // A first install downloads the engine and unpacks PostgreSQL, and the CLI is silent for the
      // first minute of that: the line has to say what is being waited on instead of printing a bare
      // prefix with nothing after it.
      'st.busyStep': '{label} · {seconds}s · 首次安装要下载引擎与 PostgreSQL，可能数分钟',
      'st.done': '完成',
      // The Host refuses a doomed install before it downloads anything; the page has to say which
      // boxes on which card are still empty, because 「装上也用不了」is not actionable by itself.
      'st.needConfig': '先完成模型配置：{list} —— 缺一项 daemon 就起不来，装上也用不了；去配置页补齐并「应用到服务」，再回来安装。',
      'st.fieldsSep': '、',
      'st.start': '启动',
      'st.stop': '停止',
      'st.actionFailed': '动作失败',
      'st.exit': '退出码 {code}',

      // --- prerequisites card ------------------------------------------------------------
      'st.pre.title': '部署前置',
      'st.pre.uv': 'uvx',
      'st.pre.postgres': 'PostgreSQL',
      'st.pre.config': '密钥',
      'st.pre.port': '服务端口',
      'st.pre.cache': '引擎缓存',
      'st.pre.disk': '磁盘',
      'st.pre.leadReady': '部署所需都在位；首次启动会下载 PostgreSQL 与引擎。',
      'st.pre.leadMissing': '{list}未就绪，起服务前先补。',
      'st.pre.leadFailed': '前置检查失败。',
      'st.pre.foot': '首次启动会下载并解包 PostgreSQL 18（约 162 MB），大约要等 40 秒。',

      // --- the prerequisite rows, phrased here because the Host has no dictionary -------------
      'pre.uv.missing': '未安装 uvx',
      'pre.uv.hint': '先安装 uv（https://docs.astral.sh/uv/），再刷新本页。',
      'pre.pg.missing': '未安装（{path} 为空）',
      'pre.pg.hint': '首次启动会下载并解包 PostgreSQL 18（约 162 MB）到上面这个目录。',
      'pre.config.noFile': '没有 {profile}.env',
      'pre.config.missingKeys': '{profile}.env 缺 {keys}',
      'pre.config.hint': '把三张模型卡的 API 地址、模型 ID、API KEY 填齐（保存密钥），再点「应用到服务」。',
      'pre.port.busy': '{port} 已被占用',
      'pre.port.free': '{port} 空闲',
      'pre.port.unknown': '{port} 无法确认（连接超时；可能是防火墙丢包）',
      'pre.port.hint': '端口被别的程序占用时，换一个「默认服务端口」。',
      'pre.port.intent': '{intent} 是页面上填的值，还没「应用到服务」；现在守护进程用的是 {live}。',
      'pre.cache.hint.root': '存储根下的引擎缓存；首个 daemon start 会在这里建出来。',
      'pre.cache.hint.home': '引擎与解释器缓存在这里；填了存储根就改到根下。',
      'pre.engine.cached': '{version}（已缓存）',
      'pre.engine.cachedUnknown': '已安装（已缓存）',
      'pre.engine.uncached': '{version}（未缓存）',
      'pre.engine.uncachedDefault': '默认版本（未缓存）',
      'pre.engine.hint.cached': '引擎包已在缓存里，启动 daemon 不再下载。',
      'pre.engine.hint.uncached': '首次启动会下载引擎（204 个包，约 1.8 GB 缓存）。',
      'pre.disk.unreadable': '读不到',
      'pre.disk.free': '可用 {gb} GB',
      'pre.disk.hint.root': '存储根所在卷（{root}）至少要留 1 GB。',
      'pre.disk.hint': '至少留 1 GB 给数据库与预写日志（WAL）。',

      // --- pending-operations card -------------------------------------------------------
      'st.ops.title': '待处理操作',
      'st.ops.lead': '{failed} 条 retain 失败，{queued} 条排队中。',
      'st.ops.leadFailed': '{failed} 条 retain 失败。',
      'st.ops.leadQueued': '{queued} 条 retain 排队中。',
      'st.ops.retry': '重试失败项',
      'st.ops.retryNone': '没有失败项',
      'st.ops.foot': '失败的 retain 会丢事实：这些内容没有进记忆库。',
      'st.ops.f.completed': '已完成',
      'st.ops.f.failed': '失败',
      'st.ops.f.queued': '排队中',
      'st.retry.queued': '已重新排队，等 worker 跑完再看',
      'st.retry.failed': '重试未成功',

      // --- configuration page ------------------------------------------------------------
      'config.loading': '正在读取配置…',
      'config.unavailable': '当前配置只读（正被另一个编辑器持有），这一页先不改。',
      'config.noForm': '宿主没有提供可编辑表单，这一页只报告状态。',
      'config.save': '保存',
      'config.reset': '重置',
      'config.saved': '已保存',
      'config.rejected': '宿主拒绝了这次写入',
      'config.conflict': '修订号已变化，请重读后再保存',
      'config.dirty': '有未保存的改动',
      'config.verdictOk': '与 daemon 的 .env 一致',
      'config.verdictDrift': '与 daemon 的 .env 有 {n} 处不一致：{list}',
      'config.verdictUnknown': '读不到 daemon 的 .env',
      'config.page': '页面',
      'config.daemon': 'daemon',
      'config.apply': '应用到服务',
      'config.applying': '正在写入并重启…',
      'config.applied': '已写入 daemon 的 .env 并重启 · {n} 项',
      'config.applyNoChange': 'daemon 的 .env 已是这套值',
      'config.applyFailed': '应用失败',
      'config.restartFailed': '重启 daemon 失败，新值要等它重启后才生效',
      // A start unpacks PostgreSQL on its first run, which is why an apply cannot do it: the row in
      // the component grid is where installing belongs.
      'config.restartNoPg': '「PostgreSQL」还没安装 —— 到状态区点它那一行的「安装」',
      // The plugin repairs the one address mistake it can detect; say so, or the box changes under
      // the reader's hands with no explanation.
      'config.embeddingCorrected': '向量化地址已自动改成 {base}（原来的根地址下没有 /embeddings）；点「保存」记住它',
      'config.test': '测试全部连接',
      'config.test.title': '连通性测试',
      'config.test.running': '正在测试四步…',
      'config.test.failed': '测试请求失败',
      'config.test.ok': '四步全部通过',
      'config.test.partial': '有步骤未通过',
      'config.test.ms': '{ms}ms',
      'config.secretConfigured': '已配置 · {n} 字符',
      'config.secretMissing': '未配置',
      'config.secretSaved': '密钥已写入 profile .env（重启对应服务后生效）',
      'config.secretRejected': '密钥写入失败',
      'config.secretEmpty': '没有填写新的密钥',
      'config.saveSecret': '保存密钥',
      'f.storageRootPlaceholder': '留空 = {path}',
      'config.pick': '选择...',
      'config.pickerUnavailable': '这个宿主没有可用的文件选择器，请直接填写路径。',
      'config.pickerEmpty': '选中的目录里没有文件：浏览器的目录选择器看不到空目录，可以直接填写路径。',
      'config.pickerFailed': '选择失败：',
      'config.storageRoot.hint': '数据、PostgreSQL 二进制与引擎缓存都放在这里（PG0_HOME / PG0_INSTALLATION_DIR / UV_CACHE_DIR）。留空就用文档目录下的 Hindsight。改动后重启 daemon 在新位置建库，旧数据不自动搬。',
      'config.rerank.exclusive': '填了地址就走厂商接口：协议形状由插件自动转换（厂商原生 / Cohere 两种都认），不需要你去挂 shim。地址留空则本地融合（rrf），同样不需要模型。',
      'config.optional': '可留空',

      'f.apiKey': 'API KEY',
      'f.apiBaseUrl': 'API 地址',
      'f.apiBaseUrlHint': 'OpenAI 兼容端点，到 /v1 或 /compatible-mode/v1 为止（不要带 /chat/completions）',
      'f.apiProtocol': 'API 协议',
      'f.apiProtocolHint': '锁定 openai：Hindsight 只走 OpenAI 兼容通道（/chat/completions）',
      'f.embeddingProtocolHint': '锁定 openai：嵌入只走 OpenAI 兼容的 /embeddings（请求形如 {model, input}）。厂商私有的嵌入协议不能直连，要用它提供的 OpenAI 兼容入口',
      'f.rerankProtocolHint': '锁定 cohere：Hindsight 只会说 Cohere 的 /v2/rerank，这一项不可选。但上面的地址仍填厂商的 native 端点 —— 远端地址由插件自带的适配层在本机翻译（daemon 连回环端口，适配层把 Cohere 请求转成厂商形状、再把结果转回来）；填本机地址则直连，不经过适配层',
      'f.modelId': '模型 ID',
      'f.modelIdHint': '厂商文档里的模型 ID；端点的模型列表里必须有它',
      'f.apiBaseUrlPlaceholder': '留空 = 引擎默认（OpenAI 官方端点）',
      'f.embeddingBaseUrlPlaceholder': 'https://<host>/compatible-mode/v1',
      'f.rerankBaseUrlPlaceholder': 'https://<host>/api/v1/services/rerank/text-rerank/text-rerank',
      'f.modelIdPlaceholder': '留空 = 引擎默认模型',

      'f.storageRoot': '存储根目录',
      'f.modelPreset': '模型预设',
      'f.modelProvider': '提供方',
      'f.modelProviderHint': '写进 daemon 的 .env；与下面的接口地址来自同一家',
      'f.modelBaseUrl': '接口地址',
      'f.modelBaseUrlHint': 'OpenAI 兼容端点，一般以 /compatible-mode/v1 或 /v1 结尾',
      'f.modelModel': '模型名称',
      'f.modelModelHint': '厂商文档里的模型 ID；端点的模型列表里必须有它',
      'f.modelPresetHint': '百炼填 bailian，DeepSeek 填 deepseek；留空走服务端默认',
      'f.modelReasoningEffort': '思考强度',
      'f.modelReasoningEffortHint': '默认 off；可选 low / medium / high，off 最快也最省 token',
      'f.reasoningEffortPlaceholder': 'off（默认）',
      'f.modelStrictSchema': '严格 schema',
      'f.modelJsonSchemaHint': '模型必须按 JSON Schema 返回结构化结果',
      'f.modelJsonMode': 'JSON 模式',
      'f.modelJsonModeHint': '要求端点支持 response_format',
      'f.embeddingBaseUrl': '嵌入接口地址',
      'f.embeddingBaseUrlHint': '嵌入接口的 base —— 到 /v1 或 /compatible-mode/v1 为止，不要带 /embeddings。百炼用 https://<host>/compatible-mode/v1，OpenAI 用 https://api.openai.com/v1；填成 /api/v1 结尾时插件会自己试一次 /compatible-mode/v1',
      'f.embeddingModel': '嵌入模型',
      'f.embeddingModelHint': '向量模型 ID；维度需与已写入的索引一致，推荐 1024',
      'f.embeddingBatchSize': '嵌入批大小',
      'f.embeddingBatchSizeHint': '留空用 20（最小的厂商上限，谁都不会 400）；百炼上限 20、OpenAI 100',
      'f.rerankMode': '重排模式',
      'f.rerankModeHint': '插件自动适配：有地址走厂商接口（远端地址经本机适配层翻译），无地址走本地融合；只有想彻底关掉重排时才需要选 off',
      'f.rerankBaseUrl': '重排接口地址',
      'f.rerankBaseUrlHint': 'native 模式填厂商给的完整重排端点，不是 /v1：百炼是 https://<host>/api/v1/services/rerank/text-rerank/text-rerank。以 rerank 结尾就原样使用，否则插件补 /v2/rerank；rrf 模式留空',
      'f.rerankModel': '重排模型',
      'f.rerankModelHint': 'native 且有地址时才读它；地址留空或选 rrf 就空着',
      'f.serviceAutoStart': '启动时预热引擎',
      'f.serviceAutoStartHint': 'DSH 启动后执行一次插件的启动全部功能（配置不齐或已在运行会自动跳过）',
      'f.serviceProfile': '服务 profile',
      'f.serviceProfileHint': '本插件的 profile 名，默认 dsh-hindsight；.env 与日志都以它命名',
      'f.serviceApiPort': '默认服务端口（daemon）',
      'f.serviceApiPortHint': '未被占用时使用；留空即 CLI 默认 9077',
      'f.serviceUiPort': '默认服务端口（记忆控制台）',
      'f.serviceUiPortHint': '未被占用时使用；默认 = 服务端口 + 10000，留空即用这个默认',
      'f.serviceControlPort': '默认服务端口（控制中心）',
      'f.serviceControlPortHint': '未被占用时使用；默认 7878，留空即用这个默认',
      'f.pluginTarget': 'Hindsight插件指向',
      'f.pluginTargetHint': '默认指向本地部署（这台机器上的 daemon）；云端与自定义地址按你选的走',
      'f.pluginUrl': '自定义地址',
      'f.pluginUrlHint': '仅「自定义」时使用，例如 http://127.0.0.1:9077 或远程 daemon 地址',
      'opt.target.local': '本地部署',
      'opt.target.cloud': '云端',
      'opt.target.custom': '自定义地址',
      'f.serviceEmbedVersion': '引擎版本',
      'f.serviceEmbedVersionHint': 'hindsight-embed 的版本；留空用默认',
      'f.secretLlm': 'API KEY',
      'f.secretLlmHint': '对话模型的密钥；只写入 daemon 的 profile .env，不回显',
      'f.secretEmbedding': 'API KEY',
      'f.secretEmbeddingHint': '向量模型的密钥；只写入 daemon 的 profile .env，不回显',
      'f.secretRerank': 'API KEY',
      'f.secretRerankHint': '仅 native 模式需要；只写入 daemon 的 profile .env，不回显',

      'g.base': '基础配置',
      'g.base.hint': '连上本机 daemon 的最小一组：数据放哪、开机预不预热、上游插件指向哪里。',
      'g.other': '其它配置',
      'g.other.hint': '端口与 profile',
      'g.llm': '会话（LLM）模型配置',
      'g.llm.hint': '记忆抽取与合成所用的对话模型，以及它如何思考与输出结构化结果',
      'g.embedding': '向量化（Embedding）模型配置',
      'g.embedding.hint': '记忆写入与检索的向量模型；维度一经写入不可更改。批大小按厂商上限填（百炼 20、OpenAI 100），超限整批 400',
      'g.rerank': '重排序（Rerank）模型配置',
      'g.rerank.hint': '检索结果的重排；native 走本地适配层，rrf 零额外进程',

      star: '⭐ 用着顺手？给个 Star 支持一下',
    }

    const EN = {
      summary: 'Deploys and configures the local Hindsight memory service and shows its runtime state.',
      title: 'Hindsight studio',

      'word.ok': 'enabled',
      'word.down': 'stopped',
      'word.missing': 'not installed',
      'word.warn': 'mismatch',
      'word.idle': 'not probed',
      'word.remote': 'remote',
      'word.unknown': 'unknown',

      'st.title': 'Hindsight runtime',
      'st.comp.missing': 'not detected',
      'st.comp.available': 'available',
      'st.comp.install': 'Install',
      'st.comp.installing': 'installing…',
      'st.comp.alreadyRunning': 'already running, nothing was started',
      'st.comp.engine': 'Hindsight engine',
      'st.comp.postgres': 'PostgreSQL',
      'st.comp.plugin': 'Hindsight plugin',
      'st.comp.pgWiped': 'the PostgreSQL major version changed, so the data directory was rebuilt (existing memories are not migrated)',
      'st.comp.pgWipeConfirm': 'This rebuilds the PostgreSQL data directory (the major version changed); existing memories are not migrated. Click update again to confirm.',
      'st.comp.enabled': 'enabled',
      'st.comp.pgRunning': 'PostgreSQL is still running (PID {pid}); press Stop before uninstalling — a live server will not give up its own files.',
      'st.comp.filesInUse': 'A process still holds {path}, so it cannot be removed; stop the service that uses it and try again.',
      'st.comp.stopFailed': 'PID {pid} could not be stopped: it may belong to another account, or the pid file outlived the process.',
      'st.comp.uninstall': 'Uninstall',
      'st.comp.updatable': 'update',
      'st.comp.pinnedUpdate': 'Updating rewrites the page’s engine-version field to the version it installs',
      'st.comp.pathSuffix': ' path:',
      'st.comp.byPluginPage': 'install it from the Plugins page',
      'st.comp.noManager': 'This host exposes no plugin manager, so this page cannot install or remove it.',
      'st.comp.noRemover': 'This host provides no remove entry point.',
      'st.comp.daemonRunning': 'the daemon is still running: press Stop on the same row, then update — a live process will not give up the engine it is using',
      'st.comp.invalidVersion': '"engine version" is not a version: {value} (leave it empty for latest)',
      'st.axis.services': 'Services',
      'st.axis.components': 'Components',
      'st.axis.deploy': 'Deploy',
      'st.sum.running': '{ok}/{all} enabled',
      'st.sum.ready': '{ok}/{all} ready',
      'st.sum.idle': '{n} idle',
      'st.sum.compsMissing': '{n} items, none installed',
      'st.startAll': 'Start all',
      'st.stopAll': 'Stop all',
      'st.ops.f.queuedN': '{n} queued',
      'st.pre.engine': 'Engine',
      'st.at': 'refreshed',
      'st.reprobe': 'Probe again',
      'st.loading': 'probing five processes…',
      'st.failed': 'the status query failed',
      'st.failedWith': 'The status query failed: ',
      'st.f.upstream': 'Upstream plugin',
      'st.f.contract': 'Contract',
      'st.f.data': 'Data layer',
      'st.f.drift': 'Config in effect',
      'st.f.pluginLink': 'Hindsight plugin points at',
      'st.f.pluginAt': 'Currently points at',
      'st.link.local': 'this deployment',
      'st.link.cloud': 'the cloud',
      'st.link.custom': 'a custom address',
      'st.link.mismatch': 'differs from the configuration',
      'st.attach': 'Apply the target',
      'wiz.title': 'Usage guide',
      'wiz.s6': 'Memory console',
      'wiz.s6.lead': 'The memory console is a web page for reading banks, entries and what was written; it does not start or stop the daemon, so start the services first and open it after.',
      'wiz.use.howto': 'How',
      'wiz.bodyTitle': '{name}:',
      'wiz.use.now': 'Now',
      'wiz.use.defaultRoot': 'Default folder (when empty)',
      'wiz.use.on': 'on',
      'wiz.use.off': 'off',
      'wiz.use.1a': 'Type a path into "Storage root" on the configuration page, or press "Choose..." and pick a folder',
      'wiz.use.1b': 'Empty means Hindsight under your Documents folder; the placeholder names that folder',
      'wiz.use.1c': 'Press "Save"; the root is read only when something starts, so stop and start the daemon in the status area — "Apply to service" neither writes the root nor restarts the daemon because of it. The new location gets its database after that restart, and existing data is not moved',
      'wiz.use.2a': 'Fill "API address" in the conversation-model card: an OpenAI-compatible endpoint',
      'wiz.use.2b': 'The protocol is locked to openai; put the model id from the vendor documentation in "Model ID"',
      'wiz.use.2c': 'Effort defaults to off; pick low / medium / high when slower and more careful is worth it',
      'wiz.use.2d': 'Type the API key and press "Save keys": it is written to the daemon profile .env and never echoed back',
      'wiz.use.3a': 'Fill the embedding base in the embedding card: stop at /compatible-mode/v1 or /v1 and do not append /embeddings; Bailian uses https://<host>/compatible-mode/v1',
      'wiz.use.3b': 'Fill the embedding model id; its dimensions must match the index already written, 1024 is recommended',
      'wiz.use.3c': 'Type the key and press "Save keys"',
      'wiz.use.4a': 'Pick the rerank mode in the rerank card: native by default, which calls the vendor endpoint when an address is set — a remote one is translated by the plugin adapter on this machine, so you never convert by hand',
      'wiz.use.4b': 'Under native, fill the full rerank endpoint the vendor documents (for example https://<host>/api/v1/services/rerank/text-rerank/text-rerank) and the rerank model; rrf needs neither',
      'wiz.use.4c': 'Type the key when one is needed and press "Save keys"',
      'wiz.use.5a': 'Install the engine only after all three models are set: an incomplete config is refused, which saves downloading and then failing on the key',
      'wiz.use.5b': 'Press "Install" on the engine row under "Components" in the status area, then "Probe again" to check the version',
      'wiz.use.6a': 'Press "Install" on the Hindsight plugin row under "Components" in the status area: before that, the pointing is only a setting nobody reads',
      'wiz.use.6b': 'Then return to "Hindsight plugin points at" under "Basics": local by default, cloud and custom follow your choice — then save and apply',
      'wiz.use.7a': 'Press "Start all" in the status area: daemon → memory console → control center, skipping whatever is already running',
      'wiz.use.7b': 'Turn on "Warm up the engine on start" to run that same sequence on every DSH start',
      'wiz.use.running': 'running',
      'wiz.use.stopped': 'not running',
      'wiz.use.8a': 'Press "Memory console" in the sidebar navigation to open this page; the row under "Services" in the status area shows the port — pressing the port opens the external browser, pressing the address copies it',
      'wiz.use.8b': 'Its port defaults to the daemon port + 10000; after changing "Default service port (memory console)" stop and start the console — Apply only rewrites the daemon .env, and the console port is a start flag',
      'wiz.use.8c': 'The console lists banks, entries and what was written; it is only a page, so starting and stopping the daemon stays on the status area buttons',
      'wiz.use.8d': 'You do not create banks yourself: the Hindsight engine owns them and opens one per session (named by the git project by default), so this is not a prerequisite — the first written memory brings it into being',
      'wiz.oneClick': 'Usage guide',
      'wiz.close': 'Close',
      'wiz.back': 'Back',
      'wiz.next': 'Next',
      'wiz.finish': 'Done',
      'wiz.s1': 'Storage root',
      'wiz.s3': 'Hindsight engine',
      'wiz.s4': 'Hindsight plugin',
      'wiz.s5': 'Start and warm-up',
      'wiz.s3.lead': 'Installing the engine runs one daemon start: uv fetches the engine and pg0 unpacks PostgreSQL, about 1.8 GB the first time.',
      'wiz.s4.lead': 'Install the Hindsight plugin first, then choose where it points, then save and apply.',
      'wiz.s5.lead': 'Starts the daemon, the memory console and the control center in dependency order. With the warm-up switch on, DSH runs this same sequence on every start.',
      'st.f.console': 'Memory console',
      'st.f.control': 'Control center',
      'st.f.plane': 'Control plane',
      'st.f.daemon': 'daemon',
      'st.f.llm': 'LLM proxy',
      'f.apiKey': 'API key',
      'st.f.rerank': 'Rerank adapter',
      'st.external': 'external process',
      'st.pluginManaged': 'internal adapter',
      'st.f.url': 'address',
      'st.f.urlHint': 'click to copy this address',
      'st.f.openHint': 'click to open in an external browser',
      'st.opened': 'opened in the external browser',
      'st.openFailed': 'could not open',
      'panel.title': 'Memory console',
      'panel.loading': 'reading the address…',
      'panel.noUrl': 'no address',
      'panel.noUrlHint': 'The Host did not answer with the console address; try Refresh once more.',
      'panel.absent': 'Engine not installed',
      'panel.absentHint': 'Open the plugin detail page, find the engine row under Components and press Install, then come back.',
      'panel.stopped': 'Memory console is not running',
      'panel.stoppedHint': 'The engine is there but the console is not up. A first start downloads and unpacks the engine, which can take minutes.',
      'panel.start': 'Start console',
      'panel.starting': 'Starting…',
      'panel.openDetail': 'Open the plugin page',
      'panel.guestLeasing': 'Asking the desktop shell for an embedded view…',
      'panel.guestFailed': 'Embedding failed (use External browser above)',
      'panel.reload': 'Reload',
      'panel.external': 'External browser',
      'st.copied': 'copied {url}',
      'st.upstreamUnknown': 'unreadable',
      'st.upstreamMounted': 'mounted',
      'st.upstreamNotMounted': 'not mounted',
      'st.contractNone': 'unreadable',
      'st.contractMismatch': 'differs from .env (json {json} / env {env})',
      'st.contractProfileRejected': 'profile name "{name}" was refused (it would leave the storage root), so the default dsh-hindsight is in use',
      'st.dataNone': 'unreadable',
      'st.dataCount': '{banks} bank(s) · {facts} fact(s)',
      'st.dataLastWrite': 'last write {at}',
      'st.dataFailed': 'query failed ({error})',
      'st.dataFailedPlain': 'query failed',
      'st.dataOffline': 'daemon is not running, not probed',
      'st.driftNone': 'matches the daemon .env',
      'st.driftSome': '{n} value(s) not in effect: {list}',
      'st.leadFailed': 'The status query failed; the last result stays below.',
      'st.leadNoPlugin': 'All model config must be complete before installing the engine.',
      'st.leadNoUpstream': 'The Hindsight plugin is not installed yet: press Install on its row in the status area.',
      'st.leadStopped': '{name} is not running; {running} process(es) are.',
      'st.leadExternal': '{n} more service(s) are down; this plugin does not start or stop them.',
      'st.leadDrift': 'The services run, but {n} configuration value(s) are not in effect.',
      'st.leadDataDown': 'Every process runs, but the data layer cannot be read.',
      'st.leadAllGood': 'Every service is up; the data layer reads {facts} fact(s).',
      'st.foot': 'This plugin spawns the child process and passes its env: values written to the .env take effect when the service restarts, with no DSH restart. "Warm up the engine on start" is read once at DSH startup, so changing it needs a DSH restart before it can act. PostgreSQL is started together with the daemon, so it never needs starting on its own.',
      'st.busySeconds': 'working… {seconds}s',
      'st.busyStep': '{label} · {seconds}s · a first install downloads the engine and unpacks PostgreSQL, which can take minutes',
      'st.done': 'done',
      'st.needConfig': 'Finish the model config first: {list} — the daemon cannot start without it, so an install would be wasted; fill it on the config page, press "Apply to service", then install again.',
      'st.fieldsSep': ', ',
      'st.start': 'start',
      'st.stop': 'stop',
      'st.actionFailed': 'the action failed',
      'st.exit': 'exit code {code}',

      'st.pre.title': 'Prerequisites',
      'st.pre.uv': 'uvx',
      'st.pre.postgres': 'PostgreSQL',
      'st.pre.config': 'Secrets',
      'st.pre.port': 'Service port',
      'st.pre.cache': 'Engine cache',
      'st.pre.disk': 'Disk',
      'st.pre.leadReady': 'Everything needed is present; the first start downloads PostgreSQL and the engine.',
      'st.pre.leadMissing': '{list} not ready — fix before starting the service.',
      'st.pre.leadFailed': 'The prerequisite check failed.',
      'st.pre.foot': 'The first start downloads and unpacks PostgreSQL 18 (about 162 MB) — expect roughly 40 seconds.',

      // --- the prerequisite rows, phrased here because the Host has no dictionary -------------
      'pre.uv.missing': 'uvx is not installed',
      'pre.uv.hint': 'Install uv first (https://docs.astral.sh/uv/), then refresh this page.',
      'pre.pg.missing': 'not installed ({path} is empty)',
      'pre.pg.hint': 'The first start downloads and unpacks PostgreSQL 18 (about 162 MB) into the directory above.',
      'pre.config.noFile': 'no {profile}.env',
      'pre.config.missingKeys': '{profile}.env is missing {keys}',
      'pre.config.hint': 'Fill in the API address, model id and API key of all three model cards (save the keys), then press Apply to service.',
      'pre.port.busy': '{port} is taken',
      'pre.port.free': '{port} is free',
      'pre.port.unknown': '{port} could not be confirmed (connection timed out; a firewall may be dropping it)',
      'pre.port.hint': 'When another program holds the port, pick a different default service port.',
      'pre.port.intent': '{intent} is the value on the page and has not been applied yet; the daemon is using {live}.',
      'pre.cache.hint.root': 'The engine cache under the storage root; the first daemon start creates it here.',
      'pre.cache.hint.home': 'The engine and interpreter cache lives here; set a storage root to move it under that.',
      'pre.engine.cached': '{version} (cached)',
      'pre.engine.cachedUnknown': 'installed (cached)',
      'pre.engine.uncached': '{version} (not cached)',
      'pre.engine.uncachedDefault': 'default version (not cached)',
      'pre.engine.hint.cached': 'The engine package is cached, so starting the daemon downloads nothing.',
      'pre.engine.hint.uncached': 'The first start downloads the engine (204 packages, about 1.8 GB of cache).',
      'pre.disk.unreadable': 'unreadable',
      'pre.disk.free': '{gb} GB free',
      'pre.disk.hint.root': 'The volume holding the storage root ({root}) needs at least 1 GB free.',
      'pre.disk.hint': 'Keep at least 1 GB free for the database and its write-ahead log.',

      'st.ops.title': 'Pending operations',
      'st.ops.lead': '{failed} retain(s) failed, {queued} queued.',
      'st.ops.leadFailed': '{failed} retain(s) failed.',
      'st.ops.leadQueued': '{queued} retain(s) queued.',
      'st.ops.retry': 'Retry failed',
      'st.ops.retryNone': 'nothing failed',
      'st.ops.foot': 'A failed retain drops its facts: that content never entered the bank.',
      'st.ops.f.completed': 'completed',
      'st.ops.f.failed': 'failed',
      'st.ops.f.queued': 'queued',
      'st.retry.queued': 're-queued; the worker picks them up from here',
      'st.retry.failed': 'retry did not succeed',

      'config.loading': 'reading the configuration…',
      'config.unavailable': 'This configuration is read-only (another editor holds it), so this page will not write.',
      'config.noForm': 'The host supplied no editable form, so this page reports status only.',
      'config.save': 'Save',
      'config.reset': 'Reset',
      'config.saved': 'saved',
      'config.rejected': 'the host refused this write',
      'config.conflict': 'the revision moved, read again before saving',
      'config.dirty': 'unsaved changes',
      'config.verdictOk': 'matches the daemon .env',
      'config.verdictDrift': '{n} value(s) differ from the daemon .env: {list}',
      'config.verdictUnknown': 'the daemon .env cannot be read',
      'config.page': 'page',
      'config.daemon': 'daemon',
      'config.apply': 'Apply to service',
      'config.applying': 'writing and restarting…',
      'config.applied': 'written to the daemon .env and restarted · {n}',
      'config.applyNoChange': 'the daemon .env already holds these values',
      'config.applyFailed': 'apply failed',
      'config.restartFailed': 'the daemon restart failed; the new values take effect when it starts',
      'config.restartNoPg': 'PostgreSQL is not installed — press "Install" on its row in the status area',
      'config.embeddingCorrected': 'the embedding address was corrected to {base} (the old root has no /embeddings); press Save to keep it',
      'config.test': 'Test all connections',
      'config.test.title': 'Connectivity test',
      'config.test.running': 'running the four steps…',
      'config.test.failed': 'the test request failed',
      'config.test.ok': 'all four steps passed',
      'config.test.partial': 'some steps failed',
      'config.test.ms': '{ms}ms',
      'config.secretConfigured': 'configured · {n} chars',
      'config.secretMissing': 'not configured',
      'config.secretSaved': 'keys written to the profile .env (restart the service to apply)',
      'config.secretRejected': 'the key write failed',
      'config.secretEmpty': 'no new key entered',
      'config.saveSecret': 'Save keys',
      'config.pick': 'Choose...',
      'config.pickerUnavailable': 'This host has no file picker available; type the path instead.',
      'config.pickerEmpty': 'That folder holds no files: the browser picker cannot see an empty folder, so type the path instead.',
      'config.pickerFailed': 'Picking failed: ',
      'f.storageRootPlaceholder': 'empty = {path}',
      'config.storageRoot.hint': 'The database, the PostgreSQL binaries and the engine cache all live here (PG0_HOME / PG0_INSTALLATION_DIR / UV_CACHE_DIR). Empty uses Hindsight under your Documents folder. After a change a daemon restart creates the state here; existing data is not moved.',
      'config.rerank.exclusive': 'An address means the vendor endpoint is used: the plugin translates the call shape itself (native and Cohere both work), so no shim of your own is needed. No address means local fusion (rrf), which needs no model either.',
      'config.optional': 'optional',

      'f.apiBaseUrl': 'API address',
      'f.apiBaseUrlHint': 'An OpenAI-compatible endpoint up to /v1 or /compatible-mode/v1 — do not include /chat/completions',
      'f.apiProtocol': 'API protocol',
      'f.apiProtocolHint': 'Locked to openai: Hindsight only speaks the OpenAI-compatible wire (/chat/completions)',
      'f.embeddingProtocolHint': 'Locked to openai: embedding only speaks the OpenAI /embeddings shape ({model, input}). A vendor private embedding protocol cannot be called directly — use its OpenAI-compatible entry point',
      'f.rerankProtocolHint': 'Locked to cohere: Hindsight only speaks Cohere /v2/rerank, so this cannot be changed. The address above is still the vendor native endpoint — a remote one is translated by the plugin adapter running on this machine (the daemon talks to a loopback port, which converts the Cohere request to the vendor shape and the answer back). A loopback address is called directly',
      'f.modelId': 'Model ID',
      'f.modelIdHint': 'The model id from the vendor docs; the endpoint model list must contain it',
      'f.apiBaseUrlPlaceholder': 'empty = engine default (the OpenAI endpoint)',
      'f.embeddingBaseUrlPlaceholder': 'https://<host>/compatible-mode/v1',
      'f.rerankBaseUrlPlaceholder': 'https://<host>/api/v1/services/rerank/text-rerank/text-rerank',
      'f.modelIdPlaceholder': 'empty = engine default model',

      'f.storageRoot': 'Storage root',
      'f.modelPreset': 'Model preset',
      'f.modelProvider': 'Provider',
      'f.modelProviderHint': 'Written to the daemon .env; the same vendor as the base URL below',
      'f.modelBaseUrl': 'Base URL',
      'f.modelBaseUrlHint': 'An OpenAI-compatible endpoint, usually ending in /compatible-mode/v1 or /v1',
      'f.modelModel': 'Model',
      'f.modelModelHint': 'The model id from the vendor docs; the endpoint model list must contain it',
      'f.modelPresetHint': 'Bailian uses bailian, DeepSeek uses deepseek; leave empty for the server default',
      'f.modelReasoningEffort': 'Reasoning effort',
      'f.modelReasoningEffortHint': 'Defaults to off; low / medium / high trade speed for depth',
      'f.reasoningEffortPlaceholder': 'off (default)',
      'f.modelStrictSchema': 'Strict schema',
      'f.modelJsonSchemaHint': 'The model must answer with schema-valid structured output',
      'f.modelJsonMode': 'JSON mode',
      'f.modelJsonModeHint': 'Requires the endpoint to support response_format',
      'f.embeddingBaseUrl': 'Embedding base URL',
      'f.embeddingBaseUrlHint': 'The embedding base — stop at /v1 or /compatible-mode/v1, do not append /embeddings. Bailian uses https://<host>/compatible-mode/v1, OpenAI https://api.openai.com/v1; a root ending in /api/v1 is retried once as /compatible-mode/v1',
      'f.embeddingModel': 'Embedding model',
      'f.embeddingModelHint': 'The vector model id; its dimension must match the existing index — 1024 is the usual choice',
      'f.embeddingBatchSize': 'Embedding batch size',
      'f.embeddingBatchSizeHint': 'Empty uses 20 — the smallest vendor ceiling, so nothing fails; Bailian caps at 20, OpenAI at 100',
      'f.rerankMode': 'Rerank mode',
      'f.rerankModeHint': 'The plugin adapts: an address uses the vendor endpoint (a remote one through the local adapter), no address fuses locally; pick off only to disable reranking outright',
      'f.rerankBaseUrl': 'Rerank base URL',
      'f.rerankBaseUrlHint': 'Under native, paste the full rerank endpoint the vendor documents, not a /v1 root: Bailian is https://<host>/api/v1/services/rerank/text-rerank/text-rerank. An address ending in rerank is used as-is, otherwise /v2/rerank is appended; leave empty under rrf',
      'f.rerankModel': 'Rerank model',
      'f.rerankModelHint': 'Read only under native with an address; leave empty when the address is empty or the mode is rrf',
      'f.serviceAutoStart': 'Warm up the engine on start',
      'f.serviceAutoStartHint': 'Runs this plugin\'s start-all once after DSH starts; skipped when the config is incomplete or everything is already running',
      'f.serviceProfile': 'Service profile',
      'f.serviceProfileHint': 'This plugin\'s profile name, dsh-hindsight by default; the .env and the log are named after it',
      'f.serviceApiPort': 'Default service port (daemon)',
      'f.serviceApiPortHint': 'Used when it is free; empty means the CLI default, 9077',
      'f.serviceUiPort': 'Default service port (memory console)',
      'f.serviceUiPortHint': 'Used when it is free; defaults to the service port + 10000, empty means that default',
      'f.serviceControlPort': 'Default service port (control center)',
      'f.serviceControlPortHint': 'Used when it is free; defaults to 7878, empty means that default',
      'f.pluginTarget': 'Hindsight plugin points at',
      'f.pluginTargetHint': 'This deployment by default (the daemon on this machine); the cloud and a custom address follow your choice',
      'f.pluginUrl': 'Custom address',
      'f.pluginUrlHint': 'Used only when the target is custom, e.g. http://127.0.0.1:9077 or a remote daemon',
      'opt.target.local': 'This deployment',
      'opt.target.cloud': 'The cloud',
      'opt.target.custom': 'A custom address',
      'f.serviceEmbedVersion': 'Engine version',
      'f.serviceEmbedVersionHint': 'The hindsight-embed version; empty uses the default',
      'f.secretLlm': 'API key',
      'f.secretLlmHint': 'The chat model key; written only to the daemon profile .env and never echoed back',
      'f.secretEmbedding': 'API key',
      'f.secretEmbeddingHint': 'The vector model key; written only to the daemon profile .env and never echoed back',
      'f.secretRerank': 'API key',
      'f.secretRerankHint': 'Needed by native only; written only to the daemon profile .env and never echoed back',

      'g.base': 'Basics',
      'g.base.hint': 'The smallest set that reaches the local daemon: where the data lives, whether to warm it up, and where the upstream plugin points.',
      'g.other': 'Other settings',
      'g.other.hint': 'Ports and profile',
      'g.llm': 'Conversation (LLM) model config',
      'g.llm.hint': 'The chat model memory extraction and synthesis run on, and how it thinks and emits structured output',
      'g.embedding': 'Embedding model config',
      'g.embedding.hint': 'The vector model for writes and retrieval; its dimension is fixed once written. Set the batch size to the vendor ceiling (Bailian 20, OpenAI 100); an oversized batch fails with 400',
      'g.rerank': 'Rerank model config',
      'g.rerank.hint': 'Reorders retrieval hits; native uses the local adapter, rrf needs no extra process',

      star: '⭐ Finding it useful? Star it on GitHub',
    }

    // ---------------------------------------------------------------------------------------
    // Page chrome. Every value is a host theme token — no hex fallbacks on purpose: a token that
    // disappears must fail loudly in review instead of painting a colour from no theme. The 32px
    // rhythm between sections belongs to the Host, so no rule here sets an outer margin.
    // ---------------------------------------------------------------------------------------
    const CSS = `
.hs-panel{display:flex;flex-direction:column;gap:10px;min-width:0;padding:14px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg)}
.hs-headbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.hs-title{margin:0;flex:none;font-size:13px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary)}
.hs-metric{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.hs-headbar-action{margin-left:auto;flex:none}
.hs-body{padding:12px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);min-width:0}
.hs-body-title{margin:0 0 8px;font-size:13px;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-primary)}
.hs-lead{margin:0 0 12px;font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.hs-foot{margin:12px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-tertiary)}
.hs-body > .hs-foot:first-child{margin-top:0}
.hs-error{margin:12px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary)}
    /* Two components side by side, each on two lines: state + actions, then the install path. */
.hs-comps{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px 24px;margin-top:2px}
.hs-comp{display:flex;flex-direction:column;gap:2px;min-width:0}
.hs-comp-line{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;min-width:0;font-size:13px;line-height:1.6}
.hs-comp-name{color:var(--dsw-alias-label-tertiary)}
.hs-comp-state{color:var(--dsw-alias-label-primary)}
.hs-comp-version{color:var(--dsw-alias-label-tertiary);font-size:12px}
.hs-comp-update{margin-left:2px;font-size:12px}
.hs-empty-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.hs-comp-path .hs-comp-name,.hs-comp-pathvalue{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}
.hs-axis{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:14px 0 6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.hs-axis:first-of-type{margin-top:0}
.hs-axis-name{flex:none;font-weight:600;color:var(--dsw-alias-label-secondary)}
.hs-axis-sum{flex:1 1 auto;min-width:0;text-align:right;overflow-wrap:anywhere}
.hs-facts-wide{grid-template-columns:repeat(auto-fill,minmax(300px,1fr));column-gap:24px}
.hs-actions-links{margin-top:14px;padding-top:10px}
.hs-facts{display:grid;gap:6px;margin:0}
.hs-facts > div{display:grid;grid-template-columns:max-content minmax(0,1fr);align-items:baseline;column-gap:14px}
.hs-facts dt{color:var(--dsw-alias-label-tertiary);font-size:13px}
.hs-facts dd{margin:0;overflow-wrap:anywhere;font-size:13px;color:var(--dsw-alias-label-primary)}
.hs-link{border:none;background:none;padding:0;margin-left:10px;font:inherit;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.hs-link:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.hs-link:disabled{opacity:.4;cursor:default}
/* A service's address reads as the value it is, not as an action: underlined because it opens, but
   in the label colour, with none of the link margin that would indent it inside its own fact. */
.hs-port{border:none;background:none;padding:0;margin:0;max-width:100%;font:inherit;font-size:13px;text-align:left;color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere;cursor:pointer}
.hs-port:hover{color:var(--dsw-alias-state-business-primary)}
.hs-port:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);outline-offset:1px}
.hs-small{box-sizing:border-box;height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm);background:transparent;font:inherit;font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);cursor:pointer}
.hs-small:disabled{opacity:.4;cursor:not-allowed}
.hs-settings{display:flex;flex-direction:column;gap:12px;min-width:0}
.hs-panel-head{display:flex;flex-direction:column;gap:4px;min-width:0}
.hs-panel-toggle{display:flex;align-items:flex-start;gap:8px;margin:0;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;min-width:0}
.hs-panel-text{display:flex;flex-direction:column;gap:2px;min-width:0}
.hs-panel-title{margin:0;font-size:13px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-secondary)}
.hs-panel-toggle:hover .hs-panel-title{color:var(--dsw-alias-label-primary)}
.hs-panel-hint{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.hs-chev{flex:none;width:12px;height:12px;margin-top:4px;color:var(--dsw-alias-label-tertiary);transition:transform .12s ease}
.hs-body-form{padding:12px;display:flex;flex-direction:column;min-width:0}
.hs-field{display:flex;flex-direction:column;gap:6px;padding:12px 0;min-width:0}
.hs-body-form > .hs-field:first-child{padding-top:0}
.hs-body-form > .hs-field:last-child{padding-bottom:0}
.hs-body-form > .hs-field + .hs-field{border-top:.5px solid var(--dsw-alias-border-l2)}
.hs-field-head{display:flex;align-items:flex-start;gap:16px;min-width:0}
.hs-field-text{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}
.hs-field-control{flex:none;padding-top:1px}
.hs-item-label{font-size:13px;font-weight:500;line-height:1.5;color:var(--dsw-alias-label-primary)}
.hs-item-hint{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.hs-input{box-sizing:border-box;width:100%;height:34px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.5}
.hs-input:focus-visible{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.hs-input:disabled{color:var(--dsw-alias-label-tertiary);cursor:default}
.hs-input[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}
/* A narrow control sits on the name's line, right-aligned; its intrinsic width is the field's. */
.hs-input-narrow{width:190px}
/* A boolean is a switch, not a checkbox: it reads as a state you flip, and it lines up with the
   right column the numeric fields already use. */
.hs-switch{appearance:none;-webkit-appearance:none;position:relative;width:32px;height:18px;margin:2px 0 0;flex:none;border-radius:999px;background:var(--dsw-alias-border-l4);cursor:pointer;transition:background .12s ease}
.hs-switch::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-bg-layer-3);transition:transform .12s ease}
.hs-switch:checked{background:var(--dsw-alias-state-business-primary)}
.hs-switch:checked::after{transform:translateX(14px)}
.hs-switch:disabled{opacity:.4;cursor:not-allowed}
/* A key row owns its save action: the input takes the width, the link sits at its end. The width:auto
   matters — the bare .hs-input rule is 100% wide, which in a flex row pushes the link to a second
   line instead of keeping it beside the box. */
.hs-key-row,.hs-inline-row{display:flex;align-items:center;gap:10px;min-width:0}
.hs-key-row .hs-input,.hs-inline-row .hs-input{flex:1 1 auto;width:auto;min-width:0}
.hs-key-save{flex:none;margin-left:0;white-space:nowrap}
/* The system picker: same box metrics as the input it sits beside (dsh-win-pwsh7's Choose button). */
.hs-pick{flex:none;height:34px;padding:0 14px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.5;cursor:pointer}
.hs-pick:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.hs-pick:disabled{opacity:.4;cursor:default}
.hs-file{display:none}
/* A checkbox is the narrowest control there is: it reads as a state, not an entry. */
.hs-save{appearance:none;border:1px solid transparent;border-radius:var(--dsw-radius-md);padding:5px 14px;font:inherit;font-size:13px;line-height:1.5;cursor:pointer;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-3)}
.hs-save:disabled{opacity:.4;cursor:default}
.hs-reset{appearance:none;border:none;background:none;padding:0;font:inherit;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);cursor:pointer}
.hs-reset:disabled{opacity:.4;cursor:default}
.hs-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.hs-actionbar{display:flex;flex-direction:column;gap:8px;padding:2px 2px 0;min-width:0}
.hs-actions-links{gap:0;padding-top:8px;border-top:.5px solid var(--dsw-alias-border-l2)}
/* A separator between two groups of the same row: small, tertiary, and not a divider. */
.hs-actions .hs-sep{color:var(--dsw-alias-label-tertiary);padding:0 2px;font-size:12px}
.hs-actions-links .hs-link{margin:0}
.hs-actions-links .hs-sep{color:var(--dsw-alias-label-tertiary);padding:0 10px;font-size:12px}
.hs-verdict{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-tertiary)}
.hs-link:focus-visible,.hs-small:focus-visible,.hs-save:focus-visible,.hs-reset:focus-visible,.hs-panel-toggle:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);outline-offset:1px}
/* Guided setup: one overlay, one column, five steps. The panel is a fixed card so the page behind it
   cannot be scrolled by accident while a step is half-filled. */
.hs-modal{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--dsw-alias-bg-mask,rgba(0,0,0,.45))}
.hs-modal-card{box-sizing:border-box;width:100%;max-width:620px;max-height:86vh;display:flex;flex-direction:column;gap:0;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-layer-2);box-shadow:0 18px 48px rgba(0,0,0,.45)}
.hs-modal-head{display:flex;align-items:baseline;gap:10px;padding:14px 16px;border-bottom:.5px solid var(--dsw-alias-border-l2);min-width:0;flex:none}
.hs-modal-title{margin:0;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.hs-modal-step{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.hs-modal-close{margin-left:auto;border:none;background:none;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.hs-modal-body{flex:1 1 auto;min-height:0;padding:14px 16px;overflow:auto;display:flex;flex-direction:column;gap:12px;min-width:0}
.hs-modal-body .hs-body{padding:0;background:none}
.hs-modal-lead{margin:0;font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.hs-modal-foot{display:flex;align-items:center;gap:8px;padding:12px 16px;border-top:.5px solid var(--dsw-alias-border-l2);min-width:0;flex:none}
.hs-modal-foot .hs-verdict{flex:1 1 auto;min-width:0}
/* The star line: one quiet paragraph under a hairline, so it reads as a footnote to the detail page
   rather than as another control. Geometry and colour follow the reference plugin's row. */
.hs-star{display:flex;flex-direction:column;min-width:0}
.hs-star-line{margin:8px 2px 0;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
/* The console page: a navigation row selects it, so it fills the main column and the frame takes
   the height the header leaves. A min-height keeps it usable in a main column without a definite
   height instead of collapsing the frame to nothing. */
.hs-page{box-sizing:border-box;display:flex;flex-direction:column;gap:10px;height:100%;min-height:0;padding:14px 16px}
.hs-page-head{display:flex;align-items:baseline;gap:10px;min-width:0}
.hs-page-title{margin:0;font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.hs-page-sub{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.hs-page-actions{display:flex;align-items:center;gap:14px;margin-left:auto}
.hs-page-frame{flex:1;min-height:360px;width:100%;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-2)}
.hs-page-frame.hs-guest{display:flex}
.hs-page-stage{flex:1;display:flex;min-height:0}
.hs-page-stage[hidden]{display:none}
.hs-empty{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:18px 2px;min-width:0}
@media(max-width:440px){.hs-facts > div{grid-template-columns:1fr;gap:2px}}
`

    /**
     * Substitute `{name}` placeholders; a missing value reads as an em dash, never "undefined".
     *
     * (The renderer used to open pages itself through the sidebar service; every "open" now goes
     * through the Host, because a renderer popup is dropped by the shell and the control center's
     * token must never reach this half.)
     */
    function fill(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (whole, name) => {
        const value = values[name]
        return value === undefined || value === null || value === '' ? '—' : String(value)
      })
    }

    const Chevron = (props) =>
      h('svg', {
        className: 'hs-chev',
        width: '12',
        height: '12',
        viewBox: '0 0 16 16',
        fill: 'none',
        strokeWidth: '1',
        'aria-hidden': 'true',
        style: { transform: props.open ? 'none' : 'rotate(-90deg)' },
      }, h('path', {
        d: 'M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6',
        stroke: 'currentColor',
      }))

    /**
     * One `dt/dd` fact list.
     *
     * The label column is `max-content`, so it never truncates a label to fit a fixed width, and
     * the value column wraps anywhere — a Windows path or an upstream error has to stay readable
     * rather than push the card sideways.
     */
    function FactList(props) {
      return h('dl', { className: 'hs-facts' + (props.wide ? ' hs-facts-wide' : '') },
        props.items.filter(Boolean).map((item) => {
          const actions = item.actions ?? (item.action === undefined ? [] : [item.action])
          return h('div', { key: item.key },
            h('dt', null, item.label),
            h('dd', null, item.value,
              actions.filter(Boolean).map((action, index) => h('button', {
                key: item.key + '-a' + index,
                type: 'button',
                className: 'hs-link',
                disabled: action.disabled,
                onClick: action.onClick,
              }, action.label))))
        }))
    }

    /** A read-only status card: title, refresh time, one action on the right, one shaded body. */
    /**
     * 「使用说明」: the order a first install follows, one step per dialog.
     *
     * It only reads. Every control it names lives on the two pages, and a dialog titled 「说明」 that
     * quietly rewrote configuration would be exactly the surprise those pages were built to avoid — so
     * each step says where the control is, what pressing it does, and what the machine reports now,
     * from the same probes the status card uses. Nothing here writes, starts or installs.
     */
    // The order of use is the order of these eight steps.
    const GUIDE_STEP_KEYS = ['wiz.s1', 'g.llm', 'g.embedding', 'g.rerank', 'wiz.s3', 'wiz.s4', 'wiz.s5', 'wiz.s6']

    function UsageGuide(props) {
      const t = props.t
      const onClose = props.onClose
      const [step, setStep] = useState(0)
      const [comps, setComps] = useState({ state: 'loading' })
      const [eff, setEff] = useState({ state: 'loading' })
      const [secrets, setSecrets] = useState({ state: 'loading' })
      const [status, setStatus] = useState({ state: 'loading' })

      // Closing the guide while a probe is in flight used to end in four `setState` calls on a
      // component that was gone — and the status probe is the slowest one on the page.
      const alive = useRef(true)
      useEffect(() => {
  alive.current = true
  return () => { alive.current = false }
}, [])
      const probe = (url, settle) => fetch(url, { headers: { accept: 'application/json' } })
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
        .then((json) => { if (alive.current) settle({ state: 'ready', json }) })
        .catch((error) => {
          if (alive.current) settle({ state: 'failed', error: String(error && error.message ? error.message : error) })
        })

      const loadComps = () => probe(COMPONENTS, setComps)
      const loadEff = () => probe(EFFECTIVE, setEff)
      const loadSecrets = () => probe(CREDENTIALS, setSecrets)
      // The console's port and state only exist in the status snapshot; the guide has to read the same
      // numbers the status card shows, or step 8 would be telling people a port nobody configured.
      const loadStatus = () => probe(STATUS, setStatus)
      useEffect(() => { loadComps(); loadEff(); loadSecrets(); loadStatus() }, [])

      const live = eff.state === 'ready' ? eff.json : {}
      /** A value the daemon really holds; a dash is an answer, an empty box is not. */
      const shown = (group, field) => {
        const text = String((live[group] ?? {})[field] ?? '').trim()
        return text === '' ? '—' : text
      }
      const configured = (target) => {
        const info = secrets.state === 'ready' && secrets.json.targets ? secrets.json.targets[target] : undefined
        return info?.configured === true ? fill(t('config.secretConfigured'), { n: info.length }) : t('config.secretMissing')
      }
      const consoleService = (status.json?.services ?? []).find((service) => service.id === 'console')
      /** Port and state in words: what the service row says, minus the buttons the row carries. */
      const servicePortLine = (service) => String(service.port ?? '—') + ' · '
        + (service.state === 'ok' ? t('wiz.use.running') : t('wiz.use.stopped'))

      /**
       * One step: its name, the sentence, the numbered actions, then what the machine says right now.
       *
       * The numbers are the order inside the step, not a second numbering of the steps themselves.
       * The heading repeats the name the head shows as progress (`3 / 8 · …`) — that line is 12px
       * tertiary text, and without a heading in the body a reader lands on a sentence with no idea
       * which topic it belongs to.
       */
      const stepBody = (key, lead, how, now) => {
        const index = Number(String(key).replace(/^s/, '')) - 1
        const nameKey = GUIDE_STEP_KEYS[index]
        const title = nameKey === undefined ? '' : fill(t('wiz.bodyTitle'), { name: t(nameKey) })
        return h('div', { key, className: 'hs-body' },
          title === '' ? null : h('p', { className: 'hs-body-title' }, title),
          lead === undefined ? null : h('p', { className: 'hs-lead' }, lead),
          h('p', { className: 'hs-item-hint' }, t('wiz.use.howto')),
          h(FactList, {
            wide: true,
            items: how.map((line, index) => ({ key: key + '-how' + index, label: String(index + 1) + '.', value: line })),
          }),
          now.length === 0 ? null : h('p', { className: 'hs-item-hint' }, t('wiz.use.now')),
          now.length === 0 ? null : h(FactList, {
            wide: true,
            items: now.map((line, index) => ({ key: key + '-now' + index, label: line[0], value: line[1] })),
          }),
        )
      }

      const bodies = [
        // 1 — where the data lives
        stepBody('s1', t('config.storageRoot.hint'), [
          t('wiz.use.1a'), t('wiz.use.1b'), t('wiz.use.1c'),
        ], [
          [t('f.storageRoot'), shown('storage', 'root')],
          [t('wiz.use.defaultRoot'), String(live.storage?.defaultRoot ?? '—')],
        ]),
        // 2 — the conversation model
        stepBody('s2', t('g.llm.hint'), [
          t('wiz.use.2a'), t('wiz.use.2b'), t('wiz.use.2c'), t('wiz.use.2d'),
        ], [
          [t('f.apiBaseUrl'), shown('llm', 'baseUrl')],
          [t('f.modelId'), shown('llm', 'model')],
          [t('f.modelReasoningEffort'), shown('llm', 'reasoningEffort')],
          [t('f.secretLlm'), configured('llm')],
        ]),
        // 3 — the embedding model
        stepBody('s3', t('g.embedding.hint'), [
          t('wiz.use.3a'), t('wiz.use.3b'), t('wiz.use.3c'),
        ], [
          [t('f.apiBaseUrl'), shown('embedding', 'baseUrl')],
          [t('f.modelId'), shown('embedding', 'model')],
          [t('f.secretEmbedding'), configured('embedding')],
        ]),
        // 4 — the rerank model
        stepBody('s4', t('g.rerank.hint'), [
          t('wiz.use.4a'), t('wiz.use.4b'), t('wiz.use.4c'),
        ], [
          [t('f.rerankMode'), shown('rerank', 'mode')],
          [t('f.rerankBaseUrl'), shown('rerank', 'baseUrl')],
          [t('f.secretRerank'), configured('rerank')],
        ]),
        // 5 — the engine
        stepBody('s5', t('wiz.s3.lead'), [
          t('wiz.use.5a'), t('wiz.use.5b'),
        ], (compLine(t, comps.json?.engine) ?? []).map((line) => [line[0], line[1]])),
        // 6 — the upstream plugin and where it points
        stepBody('s6', t('wiz.s4.lead'), [
          t('wiz.use.6a'), t('wiz.use.6b'),
        ], [
          ...(compLine(t, comps.json?.plugin) ?? []),
          [t('st.f.pluginAt'), String(comps.json?.plugin?.connection?.url ?? '—')],
        ]),
        // 7 — start everything, and the warm-up switch
        stepBody('s7', t('wiz.s5.lead'), [
          t('wiz.use.7a'), t('wiz.use.7b'),
        ], [
          [t('f.serviceAutoStart'), comps.json?.flags === undefined
            ? '—'
            : (comps.json.flags.autoStart === true ? t('wiz.use.on') : t('wiz.use.off'))],
        ]),
        // 8 — the memory console, which is what a person actually opens after the stack is up
        stepBody('s8', t('wiz.s6.lead'), [
          t('wiz.use.8a'), t('wiz.use.8b'), t('wiz.use.8c'), t('wiz.use.8d'),
        ], [
          [t('st.f.console'), consoleService === undefined
            ? '—'
            : servicePortLine(consoleService)],
        ]),
      ]

      return h('div', { className: 'hs-modal', role: 'dialog', 'aria-modal': 'true' },
        h('div', { className: 'hs-modal-card' },
          h('div', { className: 'hs-modal-head' },
            h('h4', { className: 'hs-modal-title' }, t('wiz.title')),
            h('span', { className: 'hs-modal-step' }, (step + 1) + ' / ' + bodies.length + ' · ' + t(GUIDE_STEP_KEYS[step])),
            h('button', { type: 'button', className: 'hs-modal-close', onClick: onClose }, t('wiz.close'))),
          h('div', { className: 'hs-modal-body' }, bodies[step]),
          h('div', { className: 'hs-modal-foot' },
            h('span', { className: 'hs-verdict' }, ''),
            h('button', {
              type: 'button',
              className: 'hs-reset',
              disabled: step === 0,
              onClick: () => setStep(step - 1),
            }, t('wiz.back')),
            h('button', {
              type: 'button',
              className: 'hs-save',
              onClick: () => {
                if (step + 1 >= bodies.length) { onClose(); return }
                setStep(step + 1)
              },
            }, step + 1 >= bodies.length ? t('wiz.finish') : t('wiz.next')))))
    }

    /** One component as fact rows, for the wizard steps that only need to state what is there. */
    /** The label for one component: the dictionary's word when the id is known, the Host's own otherwise. */
    const compLabel = (t, item) =>
      (COMP_LABEL_IDS.includes(item.id) ? t('st.comp.' + item.id) : undefined)
      ?? String(item.label ?? item.id)

    function compLine(t, item) {
      if (item === undefined) return []
      const version = item.version ?? item.wanted
      const rows = [[compLabel(t, item), (item.installed === true ? t('st.comp.available') : t('st.comp.missing'))
        + (version === undefined || version === '' ? '' : ' · v' + version)]]
      if (item.path !== undefined) rows.push([t('st.comp.pathSuffix').replace(/^\s+/, ''), String(item.path)])
      return rows
    }

    /** The last non-empty line of a job's output, for a sentence that has to say why. */
    function lastOutputLine(text) {
      const lines = String(text ?? '').split(/\r\n|\r|\n/).map((line) => line.trim()).filter((line) => line !== '')
      return lines.length === 0 ? '' : lines[lines.length - 1].slice(0, 160)
    }

    function StatusPanel(props) {
      return h('section', { className: 'hs-panel', 'aria-label': props.title },
        h('div', { className: 'hs-headbar' },
          h('h3', { className: 'hs-title' }, props.title),
          props.metric ? h('span', { className: 'hs-metric' }, props.metric) : null,
          props.action
            ? h('button', {
                type: 'button',
                className: 'hs-small hs-headbar-action',
                disabled: props.action.disabled,
                onClick: props.action.onClick,
              }, props.action.label)
            : null),
        h('div', { className: 'hs-body' }, props.children))
    }

    /** `view: 'summary'` renders once per list row: no data fetching here. */
    function Summary(props) {
      return h('span', { className: 'hs-summary' }, props.t('summary'))
    }

    // ---------------------------------------------------------------------------------------
    // Configuration page
    // ---------------------------------------------------------------------------------------

    /** The configuration fields, as `<group>.<key>` paths. */
    const FIELDS = [
      ['storage.root', 'text', 'f.storageRoot'],
      ['model.preset', 'text', 'f.modelPreset'],
      ['model.provider', 'select', 'f.modelProvider', ['openai']],
      ['model.baseUrl', 'text', 'f.modelBaseUrl'],
      ['model.model', 'text', 'f.modelModel'],
      ['model.reasoningEffort', 'select', 'f.modelReasoningEffort', ['', 'low', 'medium', 'high']],
      ['model.strictSchema', 'boolean', 'f.modelStrictSchema'],
      ['model.jsonMode', 'boolean', 'f.modelJsonMode'],
      ['embedding.baseUrl', 'text', 'f.embeddingBaseUrl'],
      ['embedding.model', 'text', 'f.embeddingModel'],
      ['embedding.batchSize', 'number', 'f.embeddingBatchSize'],
      ['rerank.mode', 'select', 'f.rerankMode', ['native', 'rrf', 'off']],
      ['rerank.baseUrl', 'text', 'f.rerankBaseUrl'],
      ['rerank.model', 'text', 'f.rerankModel'],
      ['service.autoStart', 'boolean', 'f.serviceAutoStart'],
      ['service.profile', 'text', 'f.serviceProfile'],
      ['service.apiPort', 'number', 'f.serviceApiPort'],
      ['plugin.target', 'select', 'f.pluginTarget', ['local', 'cloud', 'custom']],
      ['plugin.url', 'text', 'f.pluginUrl'],
      ['service.uiPort', 'number', 'f.serviceUiPort'],
      ['service.controlPort', 'number', 'f.serviceControlPort'],
      ['service.embedVersion', 'text', 'f.serviceEmbedVersion'],
    ]

    /** The three secrets, one per service group; they live in the daemon's `.env`, never in the patch. */
    const SECRETS = [
      ['llm', 'f.secretLlm'],
      ['embedding', 'f.secretEmbedding'],
      ['rerank', 'f.secretRerank'],
    ]

    /**
     * The page: one fixed card that says how to reach the daemon, then one card per model, then
     * everything else behind one more card.
     *
     * The model cards start collapsed. A page that opens four expanded cards shows one of them and
     * hides the others below the fold; collapsed heads let a person pick the card they came for.
     * The basic card never collapses — it is the smallest set of facts that has to be right before
     * any model matters.
     *
     * The protocol is not a choice: Hindsight reaches chat and embedding models over the
     * OpenAI-compatible wire and the reranker over a Cohere shim, so the row reports the protocol.
     */
    const GROUPS = [
      {
        id: 'base',
        labelKey: 'g.base',
        hintKey: 'g.base.hint',
        fixed: true,
        fields: [
          ['storage.root', 'f.storageRoot', 'config.storageRoot.hint'],
          // Where the upstream plugin records to is a basic answer, not an advanced one: it decides
          // whether the memory this page runs is the memory that gets used at all. It reads before the
          // warm-up switch, which only matters once something is going to be started.
          ['plugin.target', 'f.pluginTarget', 'f.pluginTargetHint'],
          ['plugin.url', 'f.pluginUrl', 'f.pluginUrlHint'],
          ['service.autoStart', 'f.serviceAutoStart', 'f.serviceAutoStartHint'],
        ],
      },
      {
        id: 'llm',
        labelKey: 'g.llm',
        hintKey: 'g.llm.hint',
        fields: [
          ['model.baseUrl', 'f.apiBaseUrl', 'f.apiBaseUrlHint'],
          // A free-text label the daemon never receives, but it is what the page shows as "this is the
          // provider I chose" — it existed in the schema with no group to render it in.
          ['model.preset', 'f.modelPreset', 'f.modelPresetHint'],
          ['model.provider', 'f.apiProtocol', 'f.apiProtocolHint'],
          ['model.model', 'f.modelId', 'f.modelIdHint'],
          ['model.reasoningEffort', 'f.modelReasoningEffort', 'f.modelReasoningEffortHint'],
          ['secret.llm', 'f.secretLlm', 'f.secretLlmHint'],
          ['model.strictSchema', 'f.modelStrictSchema', 'f.modelJsonSchemaHint'],
          ['model.jsonMode', 'f.modelJsonMode', 'f.modelJsonModeHint'],
        ],
      },
      {
        id: 'embedding',
        labelKey: 'g.embedding',
        hintKey: 'g.embedding.hint',
        fields: [
          ['embedding.baseUrl', 'f.apiBaseUrl', 'f.apiBaseUrlHint'],
          ['protocol.embedding', 'f.apiProtocol', 'f.embeddingProtocolHint', 'const-openai'],
          ['embedding.model', 'f.modelId', 'f.embeddingModelHint'],
          ['secret.embedding', 'f.secretEmbedding', 'f.secretEmbeddingHint'],
          ['embedding.batchSize', 'f.embeddingBatchSize', 'f.embeddingBatchSizeHint'],
        ],
      },
      {
        id: 'rerank',
        labelKey: 'g.rerank',
        hintKey: 'g.rerank.hint',
        fields: [
          ['rerank.mode', 'f.rerankMode', 'f.rerankModeHint'],
          ['rerank.baseUrl', 'f.apiBaseUrl', 'f.rerankBaseUrlHint'],
          ['protocol.rerank', 'f.apiProtocol', 'f.rerankProtocolHint', 'const-cohere'],
          ['rerank.model', 'f.modelId', 'f.rerankModelHint'],
          ['secret.rerank', 'f.secretRerank', 'f.secretRerankHint'],
        ],
        note: 'config.rerank.exclusive',
      },
      {
        id: 'other',
        labelKey: 'g.other',
        hintKey: 'g.other.hint',
        fields: [
          // The three ports this plugin can actually set. Empty means the CLI's own default, and the
          // placeholder names it, so a blank box is a decision rather than a gap.
          ['service.apiPort', 'f.serviceApiPort', 'f.serviceApiPortHint'],
          ['service.uiPort', 'f.serviceUiPort', 'f.serviceUiPortHint'],
          ['service.controlPort', 'f.serviceControlPort', 'f.serviceControlPortHint'],
          // The Host builds `hindsight-embed@<version>` from this value, so a field nobody could reach
          // meant the page offered no way to set a version the Host acts on.
          ['service.embedVersion', 'f.serviceEmbedVersion', 'f.serviceEmbedVersionHint'],
          ['service.profile', 'f.serviceProfile', 'f.serviceProfileHint'],
        ],
      },
    ]

    /** Select options are stored as identifiers; these are the words a reader sees. */
    const OPTION_TEXT = {
      // An empty effort is the engine default `off`; the option has to say so, because a blank
      // dropdown entry reads as "unset" rather than as the cheapest choice.
      'model.reasoningEffort': {
        '': 'f.reasoningEffortPlaceholder',
      },
      'plugin.target': {
        local: 'opt.target.local',
        cloud: 'opt.target.cloud',
        custom: 'opt.target.custom',
      },
    }

    const FIELD_SPEC = Object.fromEntries(FIELDS.map(([path, kind, labelKey, options]) => [path, { kind, labelKey, options }]))

    /**
     * Controls that belong on the name's line.
     *
     * The split is by what the reader has to compare: a state, a count or a short enum is read in one
     * glance and belongs beside its name; a URL, a path, a model id or a free-form sentence needs the
     * full width, because a half-width field is exactly where a base URL gets truncated.
     */
    const NARROW = new Set([
      'model.reasoningEffort',
      'model.provider',
      'model.strictSchema',
      'model.jsonMode',
      'embedding.batchSize',
      'rerank.mode',
      'service.autoStart',
      'service.profile',
      'service.apiPort',
      'service.uiPort',
      'service.controlPort',
      'plugin.target',
      'service.embedVersion',
    ])

    /**
     * Which daemon-side value each page field stands for.
     *
     * The page holds the intent (a patch row); the daemon holds what it was started with (its
     * profile `.env`). They drift silently — that is exactly how a saved model name ends up never
     * being used — so every field that has a daemon counterpart is compared here.
     */
    const EFFECTIVE_OF = {
      'model.provider': ['llm', 'provider'],
      'model.baseUrl': ['llm', 'baseUrl'],
      'model.model': ['llm', 'model'],
      'model.reasoningEffort': ['llm', 'reasoningEffort'],
      'embedding.baseUrl': ['embedding', 'baseUrl'],
      'embedding.model': ['embedding', 'model'],
      'embedding.batchSize': ['embedding', 'batchSize'],
      'rerank.mode': ['rerank', 'mode'],
      'rerank.baseUrl': ['rerank', 'baseUrl'],
    }

    const readPath = (value, path) =>
      path.split('.').reduce((node, key) => (node !== null && typeof node === 'object' ? node[key] : undefined), value)

    const asKind = (raw, kind) => {
      if (kind === 'boolean') return raw === true || raw === 'true'
      if (kind === 'number') {
        const value = Number(raw)
        return Number.isFinite(value) ? value : 0
      }
      // Trimmed on the way in and out: a trailing space in a base URL becomes `/v1%20/models`
      // upstream and reads as a 404 from the provider, so it must never reach the patch file.
      return raw === null || raw === undefined ? '' : String(raw).trim()
    }

    /**
     * One configuration item, always laid out as **name / description / control**.
     *
     * A control narrow enough to read at a glance — a switch, a number, a short enum — sits on the
     * name's line, right-aligned, so a column of states can be scanned top to bottom. A control that
     * carries a URL or a path takes the full width underneath, because a half-width field is where a
     * base URL gets truncated and the operator learns the wrong value.
     */
    function FieldRow(props) {
      const id = 'hs-' + props.path.split('.').join('-')
      const fileInput = useRef(null)
      const text = h('span', { className: 'hs-field-text' },
        h('label', { className: 'hs-item-label', htmlFor: id }, props.label),
        props.hint ? h('p', { className: 'hs-item-hint' }, props.hint) : null)
      if (props.narrow) {
        return h('div', { className: 'hs-field' },
          h('div', { className: 'hs-field-head' }, text, h('div', { className: 'hs-field-control' }, props.children)))
      }
      // A wide row can offer a system picker: the button sits at the end of the box, and the real
      // file dialog is a hidden directory input the Host resolves back into an absolute path.
      if (props.picker === true) {
        return h('div', { className: 'hs-field' },
          h('div', { className: 'hs-field-head' }, text),
          h('div', { className: 'hs-inline-row' },
            props.children,
            h('button', {
              type: 'button',
              className: 'hs-pick',
              disabled: props.disabled,
              onClick: () => fileInput.current?.click(),
            }, props.pickerLabel),
            h('input', {
              ref: fileInput,
              className: 'hs-file',
              type: 'file',
              // The reference plugin's picker (`dsh-win-pwsh7`) is a file dialog with an `accept` hint;
              // a storage root is a folder, so this one keeps `webkitdirectory` and drops `multiple` —
              // Chromium already returns the whole tree for a directory input.
              webkitdirectory: '',
              directory: '',
              tabIndex: -1,
              'aria-hidden': 'true',
              onChange: props.onPick,
            })))
      }
      // The schema path is a tooltip on the control, never a `title` on the label: a title there
      // becomes the field's accessible name and a screen reader would read `model.preset`.
      return h('div', { className: 'hs-field' },
        h('div', { className: 'hs-field-head' }, text),
        props.children)
    }

    /**
     * One configuration card.
     *
     * `fixed` cards carry no disclosure at all: the basic card states how to reach the daemon, and
     * folding it would let its content disappear behind a title that claims to say the same thing.
     */
    function FormPanel(props) {
      const head = h('h4', { className: 'hs-panel-title' }, props.title)
      return h('section', { className: 'hs-panel', 'aria-label': props.title },
        h('div', { className: 'hs-panel-head' },
          props.fixed
            ? h('div', { className: 'hs-panel-text' },
                head,
                props.hint ? h('p', { className: 'hs-panel-hint' }, props.hint) : null)
            : h('button', {
                type: 'button',
                className: 'hs-panel-toggle',
                'aria-expanded': props.open ? 'true' : 'false',
                onClick: props.onToggle,
              },
                h(Chevron, { open: props.open }),
                h('span', { className: 'hs-panel-text' },
                  head,
                  props.hint ? h('p', { className: 'hs-panel-hint' }, props.hint) : null))),
        props.fixed || props.open ? h('div', { className: 'hs-body hs-body-form' }, props.children) : null)
    }

    /**
     * The two components, laid out as the maintainer asked: name, state and actions on one line, the
     * install path on the next, two components side by side. A path is what a person needs when they
     * want to look at the thing themselves, so it is not hidden behind a disclosure.
     */
    function ComponentGrid(props) {
      // Degrade instead of throwing: a component rendered without a translator shows its keys, which
      // is ugly but keeps the whole detail section alive.
      const t = props.t ?? ((key) => key)
      return h('div', { className: 'hs-comps' },
        props.items.map((item) => h('div', { className: 'hs-comp', key: item.id },
          h('div', { className: 'hs-comp-line' },
            h('span', { className: 'hs-comp-name' }, item.label + '：'),
            h('span', { className: 'hs-comp-state' }, item.stateText),
            item.version === undefined && item.extra === undefined
              ? null
              : h('span', { className: 'hs-comp-version' },
                  '（',
                  // A row can carry a version, an address, or both — the upstream link has no version
                  // but its whole point is which address it points at.
                  [item.version, item.extra].filter((part) => part !== undefined).join(' · '),
                  item.updatable
                    ? h(React.Fragment, null,
                        ' ',
                        h('button', {
                          type: 'button',
                          className: 'hs-link hs-comp-update',
                          disabled: item.busy,
                          title: item.updateHint,
                          onClick: item.onUpdate,
                        }, t('st.comp.updatable')))
                    : null,
                  '）'),
            item.actions.map((action) => h('button', {
              key: item.id + '-' + action.label,
              type: 'button',
              className: 'hs-link',
              disabled: action.disabled,
              onClick: action.onClick,
            }, action.label))),
          item.path === undefined
            ? null
            : h('div', { className: 'hs-comp-line hs-comp-path' },
                h('span', { className: 'hs-comp-name' }, item.label + t('st.comp.pathSuffix')),
                h('span', { className: 'hs-comp-pathvalue' }, item.path)))))
    }

    /** `view: 'page'`: the row's own configuration page. */
    function SettingsPage(props) {
      const t = props.t
      const form = props.form
      const state = form && form.state
      const [note, setNote] = useState('')
      const [draft, setDraft] = useState(undefined)
      const [busy, setBusy] = useState(false)
      const [test, setTest] = useState({ state: 'idle' })
      const [secrets, setSecrets] = useState({ state: 'loading' })
      const [secretDraft, setSecretDraft] = useState({})
      const [secretNote, setSecretNote] = useState({})
      // Every model card starts collapsed: the page opens on the basic card, and the person picks the
      // card they came for instead of scrolling past three expanded ones.
      const [open, setOpen] = useState({})
      const [effective, setEffective] = useState({ state: 'loading' })

      const loadSecrets = () => {
        fetch(CREDENTIALS, { headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
          .then((json) => setSecrets({ state: 'ready', json }))
          .catch((error) => setSecrets({ state: 'failed', error: String(error && error.message ? error.message : error) }))
      }

      useEffect(loadSecrets, [])

      const loadEffective = () => {
        fetch(EFFECTIVE, { headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
          .then((json) => setEffective({ state: 'ready', json }))
          .catch((error) => setEffective({ state: 'failed', error: String(error && error.message ? error.message : error) }))
      }

      useEffect(loadEffective, [])

      /**
       * Write one group's key.
       *
       * One at a time, from the card that owns it: a person filling in the chat model should not have
       * to find a separate "save keys" button that also writes the other two.
       */
      const saveSecret = (target) => {
        const value = String(secretDraft[target] ?? '').trim()
        if (value === '') {
          setSecretNote({ ...secretNote, [target]: t('config.secretEmpty') })
          return
        }
        setBusy(true)
        fetch(CREDENTIALS, {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify([{ target, value }]),
        })
          .then((response) => response.json())
          .then((result) => {
            setSecretNote({ ...secretNote, [target]: result.ok ? t('config.secretSaved') : t('config.secretRejected') })
            if (result.status !== undefined) setSecrets({ state: 'ready', json: result.status })
            setSecretDraft({ ...secretDraft, [target]: '' })
          })
          .catch((error) => setSecretNote({
            ...secretNote,
            [target]: String(error && error.message ? error.message : error),
          }))
          .finally(() => setBusy(false))
      }

      const value = state && state.value !== null && typeof state.value === 'object' ? state.value : {}
      const flat = draft !== undefined && typeof draft === 'object' ? draft : {}
      // The Host owns the default storage root (Documents/Hindsight); the page only repeats it.
      const defaultRoot = effective.state === 'ready' && effective.json.storage !== undefined
        ? String(effective.json.storage.defaultRoot ?? '')
        : ''
      const currentOf = (path, kind) => asKind(flat[path] !== undefined ? flat[path] : readPath(value, path), kind)
      const ready = Boolean(state && state.status === 'ready' && state.writable !== false)
      const dirty = draft !== undefined

      const save = () => {
        if (!form || !ready || busy) return
        const ops = []
        for (const [path, kind] of FIELDS) {
          // rrf / off do not use an external rerank model: keep the stored value instead of clearing
          // it, so switching back to native still finds it.
          if ((path === 'rerank.baseUrl' || path === 'rerank.model') && currentOf('rerank.mode', 'text') !== 'native') continue
          // The protocol row is locked to `openai`: an empty value must still be written, or the
          // daemon falls back to a provider that does not speak the wire this page documents.
          const next = path === 'model.provider'
            ? (currentOf(path, kind) || 'openai')
            : currentOf(path, kind)
          const before = asKind(readPath(value, path), kind)
          if (next === before) continue
          ops.push({ op: 'set', path: path.split('.'), value: next })
        }
        setNote('')
        if (ops.length === 0) {
          setNote(t('config.saved'))
          return
        }
        setBusy(true)
        // `state.revision` is the fence the editor read; a write that loses the race is refused
        // instead of overwriting whatever changed meanwhile.
        Promise.resolve(form.mutate(ops, state.revision))
          .then((accepted) => {
            setNote(accepted === false ? t('config.rejected') : t('config.saved'))
            if (accepted !== false) setDraft(undefined)
          })
          .catch((error) => {
            const text = String(error && error.message ? error.message : error)
            setNote(/revision/i.test(text) ? t('config.conflict') : text)
          })
          .finally(() => setBusy(false))
      }

      const reset = () => {
        if (busy) return
        setDraft(undefined)
        setNote('')
      }

      const runTest = () => {
        if (test.state === 'running') return
        setTest({ state: 'running' })
        // The draft (not the saved value) is what gets tested, so "edit the model, test it, save it"
        // works in that order.
        const body = JSON.stringify({
          llm: {
            base: currentOf('model.baseUrl', 'text'),
            model: currentOf('model.model', 'text'),
            key: String(secretDraft.llm ?? '').trim(),
          },
          embedding: {
            base: currentOf('embedding.baseUrl', 'text'),
            model: currentOf('embedding.model', 'text'),
            key: String(secretDraft.embedding ?? '').trim(),
          },
          rerank: {
            base: currentOf('rerank.baseUrl', 'text'),
            model: currentOf('rerank.model', 'text'),
            key: String(secretDraft.rerank ?? '').trim(),
            mode: currentOf('rerank.mode', 'text'),
          },
        })
        fetch(TEST, {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body,
        })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
          .then((json) => setTest({ state: 'ready', json }))
          .catch((error) => setTest({ state: 'failed', error: String(error && error.message ? error.message : error) }))
      }

      /**
       * Write the page's values into the daemon's profile `.env` and restart it.
       *
       * Saving only edits the patch row: the daemon keeps running on the file it read at start, so a
       * model the page shows as saved can be one the daemon never loaded. This closes that gap, which
       * is why it reports what it wrote instead of a bare `ok`.
       */
      const applyToService = () => {
        if (!form || busy) return
        setNote('')
        setBusy(true)
        const body = JSON.stringify({
          restart: true,
          model: {
            // The page always shows a provider, and an empty value deletes the line from the daemon's
            // `.env` (Apply pushes verbatim) — so the default has to travel with the payload too.
            provider: currentOf('model.provider', 'text') || 'openai',
            baseUrl: currentOf('model.baseUrl', 'text'),
            model: currentOf('model.model', 'text'),
            reasoningEffort: currentOf('model.reasoningEffort', 'text'),
            strictSchema: currentOf('model.strictSchema', 'boolean'),
            jsonMode: currentOf('model.jsonMode', 'boolean'),
          },
          embedding: {
            baseUrl: currentOf('embedding.baseUrl', 'text'),
            model: currentOf('embedding.model', 'text'),
            // Without this the writer sees `undefined`, falls back to the vendor-safe batch size and
            // overwrites what the operator configured — then reports the result as drift forever.
            batchSize: currentOf('embedding.batchSize', 'number'),
          },
          rerank: {
            mode: currentOf('rerank.mode', 'text'),
            baseUrl: currentOf('rerank.baseUrl', 'text'),
            model: currentOf('rerank.model', 'text'),
          },
          // The daemon binds its port from `.env`; omitting this group made 「默认服务端口」 a field that
          // Apply never pushed.
          service: {
            apiPort: currentOf('service.apiPort', 'number'),
          },
        })
        fetch(APPLY, {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body,
        })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
          .then((result) => {
            if (result.ok !== true) {
              setNote(t('config.applyFailed') + ' · ' + String(result.error ?? ''))
              return
            }
            const changed = Array.isArray(result.changed) ? result.changed : []
            const restart = result.restart !== null && typeof result.restart === 'object' ? result.restart : undefined
            const restartFailed = Boolean(restart && restart.start && restart.start.ok === false)
            const base = changed.length === 0
              ? t('config.applyNoChange')
              : fill(t('config.applied'), { n: changed.length })
            // A failed restart is two different facts: a component that was never installed (an
            // actionable step of its own) or a start that ran and died (whose own last line is the
            // only thing worth printing).
            const why = restartFailed
              ? restart.start.error === 'postgres-missing'
                ? t('config.restartNoPg')
                : (restart.start.tail ?? restart.start.error)
              : undefined
            setNote([
              base,
              restartFailed ? t('config.restartFailed') : '',
              why === undefined ? '' : String(why),
            ].filter((part) => part !== '').join(' · '))
            // A repaired address is shown in the box it belongs to, so the page and the `.env` agree
            // and the next save keeps the working value instead of the one that 404s.
            const correctedBase = result.corrected?.embedding?.baseUrl
            if (typeof correctedBase === 'string' && correctedBase !== '') {
              setDraft({ ...flat, 'embedding.baseUrl': correctedBase })
              setNote((current) => String(current) + ' · ' + fill(t('config.embeddingCorrected'), { base: correctedBase }))
            }
            if (result.effective !== null && typeof result.effective === 'object') {
              setEffective({ state: 'ready', json: result.effective })
            }
          })
          .catch((error) => setNote(t('config.applyFailed') + ' · ' + String(error && error.message ? error.message : error)))
          .finally(() => setBusy(false))
      }

      // The page is unusable before the Host hands it a writable document; say which of the two
      // it is instead of drawing an empty form somebody will try to type into.
      if (!form) return h('p', { className: 'hs-foot', role: 'status' }, t('config.noForm'))
      if (!ready) {
        return h('p', {
          className: 'hs-foot',
          role: 'status',
        }, t(state && state.status === 'loading' ? 'config.loading' : 'config.unavailable'))
      }

      // Intent vs live: only the fields the daemon also reads, and only once its side is known.
      // An empty page value means "leave it alone", and `0` means the same for a count field (the
      // writer turns it into the default), so both sides are read the way the writer reads them —
      // otherwise `页面=— / daemon=20` sits there forever and no action can clear it.
      const sameAsLive = (page, live) => {
        const clean = (value) => {
          const text = String(value ?? '').trim()
          return text === '0' ? '' : text
        }
        const mine = clean(page)
        return mine === '' || mine === clean(live)
      }
      const drifts = effective.state === 'ready'
        ? Object.entries(EFFECTIVE_OF)
          .map(([path, [group, field]]) => {
            const page = currentOf(path, 'text')
            const live = String((effective.json[group] ?? {})[field] ?? '')
            // The plugin's own adapter sits between the page's vendor address and the daemon's base,
            // so the typed address is compared against the recorded upstream instead of the port.
            const carried = path === 'rerank.baseUrl'
              ? String(effective.json?.rerank?.upstream ?? '')
              : ''
            if (carried !== '' && page.trim() === carried.trim()) return undefined
            // The same two exemptions the Host applies: `rrf`/`off` never write the Cohere base, and
            // `native` with no address is written as `rrf`, so neither is a disagreement.
            const rerankMode = String(currentOf('rerank.mode', 'text')).trim()
              || String(effective.json?.rerank?.mode ?? '').trim()
            if (path === 'rerank.baseUrl' && rerankMode !== '' && rerankMode !== 'native') return undefined
            if (path === 'rerank.mode' && page.trim() === 'native'
              && String(effective.json?.rerank?.mode ?? '').trim() === 'rrf'
              && String(currentOf('rerank.baseUrl', 'text')).trim() === '') return undefined
            return sameAsLive(page, live) ? undefined : { path, label: t(FIELD_SPEC[path].labelKey), page, live }
          })
          .filter(Boolean)
        : []
      const verdict = effective.state === 'failed'
        ? t('config.verdictUnknown')
        : drifts.length === 0
          ? t('config.verdictOk')
          : fill(t('config.verdictDrift'), {
              n: drifts.length,
              list: drifts
                .map((item) => item.label + ' ' + t('config.page') + '=' + (item.page || '—') + ' / ' + t('config.daemon') + '=' + (item.live || '—'))
                .join('；'),
            })

      /**
       * One row. `mode` marks the two special shapes:
       *
       * - `locked` / `const-*` — a protocol row: not editable, because the protocol is a property of
       *   the engine rather than a preference;
       * - `default-off` — empty means the engine default `off`, so the box says so instead of looking
       *   untouched.
       *
       * A `secret.*` path is a key row: it is written through the credentials endpoint, so it carries
       * its own inline save instead of a button three cards away.
       */
      /**
       * The folder a directory pick started from.
       *
       * `file.webkitRelativePath` begins with the selected folder's **own name** (`Hindsight/sub/a.txt`),
       * so the picked folder is the file's absolute parent climbed by the segments below that name.
       * Subtracting the whole relative path instead landed on its parent, and dropping only the basename
       * landed on whichever subfolder sorted first — both filled the field with a folder nobody chose.
       *
       * The separator is read from the value rather than assumed: the relative path always uses `/`, the
       * absolute one uses the platform's. Rewriting every `\` would corrupt a POSIX name that legally
       * contains one (the Host's `storageLayout()` guards the same thing).
       */
      const folderOf = (full, relative) => {
        const absolute = String(full).replace(/[\\/]+$/, '')
        const sep = absolute.includes('\\') && !absolute.includes('/') ? '\\' : '/'
        const parentOf = (value) => {
          const cut = value.replace(sep === '\\' ? /\\[^\\]+$/ : /\/[^/]+$/, '')
          return cut === value ? value : cut
        }
        const parts = String(relative ?? '').replace(/\\/g, '/').split('/').filter((part) => part !== '')
        let dir = parentOf(absolute)
        // parts[0] is the picked folder itself, the last part is the file: climb over the middle ones.
        for (let index = 1; index < parts.length - 1; index += 1) dir = parentOf(dir)
        // A file directly under a drive root leaves a bare `E:` — drive-relative, not the root.
        if (/^[A-Za-z]:$/.test(dir)) dir += sep
        return dir === '' ? '' : dir
      }

      /**
       * Fill a path from the system picker.
       *
       * Same shape as the reference plugin `dsh-win-pwsh7`: a hidden `<input type="file">` is the only way
       * to open the OS dialog, and the desktop preload resolves the chosen entry back to a real path via
       * `__DSH_HOST_PATHS__.pathFor(file)` (`electron.webUtils.getPathForFile`). An ordinary browser has no
       * such API and gets a "type it instead" note rather than a wrong relative path.
       */
      const pickedPath = (event, path) => {
        // Read first, clear second: `value = ''` empties the same live `FileList`, so clearing before the
        // read left `files[0]` undefined and every pick ended in a failure note.
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file === undefined) {
          // Chromium does not fire `change` on Cancel, so an empty list here is a folder with nothing in
          // it — the one case worth naming (the reference plugin's file dialog cannot be empty).
          setNote(t('config.pickerEmpty'))
          return
        }
        const pathFor = globalThis.__DSH_HOST_PATHS__?.pathFor
        if (typeof pathFor !== 'function') {
          setNote(t('config.pickerUnavailable'))
          return
        }
        try {
          const full = String(pathFor(file) ?? '').trim()
          const relative = typeof file.webkitRelativePath === 'string' ? file.webkitRelativePath.trim() : ''
          const dir = folderOf(full, relative)
          if (dir === '') {
            setNote(t('config.pickerUnavailable'))
            return
          }
          setDraft({ ...flat, [path]: dir })
          setNote('')
        } catch (error) {
          setNote(t('config.pickerFailed') + ' ' + String(error && error.message ? error.message : error))
        }
      }

      const fieldRow = (path, labelKey, hintKey, mode) => {
        const hint = hintKey ? t(hintKey) : undefined
        const id = 'hs-' + path.split('.').join('-')

        if (path.startsWith('secret.')) {
          const target = path.slice('secret.'.length)
          const info = secrets.state === 'ready' && secrets.json.targets ? secrets.json.targets[target] : undefined
          const typed = String(secretDraft[target] ?? '').trim()
          const offByMode = target === 'rerank' && currentOf('rerank.mode', 'text') !== 'native'
          return h(FieldRow, { key: path, path, label: t(labelKey), hint },
            h('div', { className: 'hs-key-row' },
              h('input', {
                id,
                className: 'hs-input',
                type: 'password',
                autoComplete: 'off',
                title: info ? info.key : '',
                value: String(secretDraft[target] ?? ''),
                placeholder: info && info.configured
                  ? fill(t('config.secretConfigured'), { n: info.length })
                  : t('config.secretMissing'),
                disabled: busy || offByMode,
                onChange: (event) => setSecretDraft({ ...secretDraft, [target]: event.target.value }),
              }),
              h('button', {
                type: 'button',
                className: 'hs-link hs-key-save',
                disabled: busy || offByMode || typed === '',
                onClick: () => saveSecret(target),
              }, t('config.saveSecret'))),
            secretNote[target] ? h('p', { className: 'hs-item-hint', role: 'status' }, secretNote[target]) : null)
        }

        const protocol = mode === 'locked'
          ? (currentOf(path, 'text') || 'openai')
          : mode === 'const-openai' ? 'openai'
            : mode === 'const-cohere' ? 'cohere'
              : undefined
        if (protocol !== undefined) {
          return h(FieldRow, { key: path, path, label: t(labelKey), hint, narrow: true },
            h('input', {
              id,
              className: 'hs-input hs-input-narrow',
              type: 'text',
              title: path,
              value: protocol,
              readOnly: true,
              disabled: true,
            }))
        }

        const spec = FIELD_SPEC[path]
        const narrow = NARROW.has(path)
        // native and rrf are exclusive: with rrf the model and key below are not used.
        const lockedByMode = ((path === 'rerank.baseUrl' || path === 'rerank.model') && currentOf('rerank.mode', 'text') !== 'native')
          // The custom address only means anything when the target is custom.
          || (path === 'plugin.url' && currentOf('plugin.target', 'text') !== 'custom')
          // The protocol is a property of the engine, not a preference: it is shown, and it is not
          // editable. A disabled select says that better than a disabled text box ever could.
          || path === 'model.provider'
        if (spec.kind === 'boolean') {
          // The Host's switch when the primitives module is reachable, otherwise the plain checkbox:
          // same value, same label association, one of them just looks like the rest of DSH.
          const common = {
            id,
            checked: currentOf(path, spec.kind),
            disabled: !ready || busy,
            label: t(labelKey),
          }
          return h(FieldRow, { key: path, path, label: t(labelKey), hint, narrow: true },
            NativeSwitch === undefined
              ? h('input', {
                  ...common,
                  type: 'checkbox',
                  role: 'switch',
                  className: 'hs-switch',
                  title: path,
                  onChange: (event) => setDraft({ ...flat, [path]: event.target.checked }),
                })
              : h(NativeSwitch, {
                  ...common,
                  onChange: (checked) => setDraft({ ...flat, [path]: checked === true }),
                }))
        }
        const common = {
          id,
          className: narrow ? 'hs-input hs-input-narrow' : 'hs-input',
          title: path,
          disabled: !ready || busy || lockedByMode,
          onChange: (event) => setDraft({ ...flat, [path]: event.target.value }),
        }
        // `0` on a number field means "unset" everywhere else in this schema; showing the digit makes
        // it look like a value somebody chose. An empty box with the default in the placeholder is the
        // honest rendering.
        // Only the storage root has a system picker: it is a directory a person should not have to
        // type, and the Host can resolve the real path from the chosen folder.
        const picker = path === 'storage.root'
        const raw = currentOf(path, spec.kind)
        // A locked protocol still shows what it is locked to: an empty entry in a one-option dropdown
        // reads as 「没选」 while the engine speaks openai regardless.
        const shown = path === 'model.provider' && (raw === '' || raw === undefined || raw === null) ? 'openai'
          : spec.kind === 'number' && raw === 0 ? '' : raw
        // An empty address, model or effort is not a missing value: it is a default, and the
        // placeholder names which default rather than leaving a blank box that looks unfinished.
        const placeholder = path === 'storage.root'
          ? (defaultRoot === '' ? undefined : fill(t('f.storageRootPlaceholder'), { path: defaultRoot }))
          : path === 'service.profile' ? 'dsh-hindsight'
            // The three ports: the placeholder is the value that will really be used, so an empty box
            // still tells the reader where it will land.
            : path === 'service.apiPort' ? '9077'
              : path === 'service.uiPort' ? String((Number(currentOf('service.apiPort', 'number')) > 0
                ? Math.trunc(Number(currentOf('service.apiPort', 'number')))
                : 9077) + 10000)
                : path === 'service.controlPort' ? '7878'
                  : path === 'embedding.batchSize' ? '20'
                    // Each address has its own shape; one shared placeholder claimed that an empty
                    // embedding or rerank address means "the OpenAI endpoint", which is not a thing.
                    : path === 'embedding.baseUrl' ? t('f.embeddingBaseUrlPlaceholder')
                      : path === 'rerank.baseUrl' ? t('f.rerankBaseUrlPlaceholder')
                        : path.endsWith('.baseUrl') ? t('f.apiBaseUrlPlaceholder')
                          : path.endsWith('.model') ? t('f.modelIdPlaceholder')
                        : mode === 'default-off' ? t('f.reasoningEffortPlaceholder')
                          : undefined
        return h(FieldRow, {
          key: path,
          path,
          label: t(labelKey),
          hint,
          narrow,
          picker,
          pickerLabel: picker ? t('config.pick') : undefined,
          disabled: !ready || busy || lockedByMode,
          onPick: picker ? (event) => pickedPath(event, path) : undefined,
        },
          spec.kind === 'select'
            ? h('select', { ...common, value: shown },
                // A raw option value is an identifier, not a word: `local` / `cloud` / `custom` are read
                // by English-speakers by accident, and by nobody else. Each known option is translated,
                // and an unknown one still shows its value rather than disappearing.
                (spec.options ?? []).map((option) => {
                  const key = OPTION_TEXT[path] === undefined ? undefined : OPTION_TEXT[path][option]
                  return h('option', { value: option, key: option }, key === undefined ? option : t(key))
                }))
            : h('input', {
                ...common,
                type: spec.kind === 'number' ? 'number' : 'text',
                value: shown,
                placeholder,
              }))
      }

      const testPanel = test.state === 'idle' ? null : h(StatusPanel, {
        title: t('config.test.title'),
      },
        test.state === 'running'
          ? h('p', { className: 'hs-foot', role: 'status' }, t('config.test.running'))
          : test.state === 'failed'
            ? h('p', { className: 'hs-error', role: 'status' }, t('config.test.failed') + '（' + test.error + '）')
            : h(React.Fragment, null,
                h('p', { className: 'hs-lead' }, test.json.ok ? t('config.test.ok') : t('config.test.partial')),
                h(FactList, {
                  items: (test.json.steps ?? []).map((step) => ({
                    key: step.id,
                    label: step.label,
                    value: step.state === 'ok'
                      ? step.detail
                      : step.state === 'warn'
                        ? step.detail
                        : step.detail + '（' + (step.state === 'down' ? t('word.down') : step.state) + '）',
                    action: step.ms === undefined ? undefined : { label: fill(t('config.test.ms'), { ms: step.ms }), disabled: true },
                  })),
                })))

      return h('div', { className: 'hs-settings' },
        GROUPS.map((group) =>
          h(FormPanel, {
            key: group.id,
            title: t(group.labelKey),
            hint: t(group.hintKey),
            fixed: group.fixed === true,
            open: group.fixed === true || open[group.id] === true,
            onToggle: () => setOpen({ ...open, [group.id]: open[group.id] !== true }),
          },
            group.fields.map((item) => fieldRow(item[0], item[1], item[2], item[3])),
            group.note ? h('p', { className: 'hs-item-hint', key: group.id + '-note' }, t(group.note)) : null)),

        h('div', { className: 'hs-actionbar', key: 'actionbar' },
          h('div', { className: 'hs-actions' },
            h('button', { type: 'button', className: 'hs-save', disabled: busy || !dirty, onClick: save }, t('config.save')),
            h('button', { type: 'button', className: 'hs-reset', disabled: busy || !dirty, onClick: reset }, t('config.reset')),
            h('span', { className: 'hs-sep', key: 'sep0' }, '·'),
            // Dwelling on the same row as Save/Reset: all four act on the configuration in front of
            // the reader, so a second row below a divider only made them look like a different topic.
            // A failed `/effective` read used to disable the primary write path for the life of the page.
            // The Host decides anyway, so the button stays live; the Host answers with the real refusal.
            h('button', { type: 'button', className: 'hs-link', disabled: busy, onClick: applyToService },
              busy ? t('config.applying') : t('config.apply')),
            h('span', { className: 'hs-sep', key: 'sep1' }, '·'),
            h('button', { type: 'button', className: 'hs-link', disabled: test.state === 'running', onClick: runTest }, t('config.test')),
            dirty ? h('span', { className: 'hs-verdict', key: 'dirty' }, t('config.dirty')) : null),
          note ? h('p', { className: 'hs-verdict', role: 'status' }, note) : null,
          h('p', { className: 'hs-verdict' }, verdict)),

        testPanel,
      )
    }

    // ---------------------------------------------------------------------------------------
    // Detail page
    // ---------------------------------------------------------------------------------------

    function normalize(raw) {
      const value = raw !== null && typeof raw === 'object' ? raw : {}
      return {
        at: typeof value.at === 'string' ? value.at : new Date().toISOString(),
        overall: value.overall,
        plugin: value.plugin !== null && typeof value.plugin === 'object' ? value.plugin : { state: 'unknown' },
        contract: value.contract !== null && typeof value.contract === 'object' ? value.contract : {},
        services: Array.isArray(value.services) ? value.services : [],
        data: value.data !== null && typeof value.data === 'object' ? value.data : { state: 'down' },
        drift: Array.isArray(value.drift) ? value.drift : undefined,
      }
    }

    /**
     * Service ids the Host reports; anything else falls back to the label it sent.
     *
     * `plane` is deliberately absent: the console and the control-plane API are one process on one
     * port, and two rows for one process only said the same thing twice.
     */
    /** Component ids whose label the dictionary owns; anything else keeps the Host's own word. */
    const COMP_LABEL_IDS = ['plugin', 'engine', 'postgres']
    const SERVICE_IDS = ['console', 'control', 'daemon', 'llm', 'rerank']
    /** Prerequisite ids `prerequisites()` reports. */
    const PREREQ_IDS = ['uv', 'postgres', 'config', 'port', 'cache', 'disk', 'engine']

    /** The label for one service: the dictionary's word when the id is known, the Host's otherwise. */
    const serviceLabel = (t, service) =>
      (SERVICE_IDS.includes(service.id) ? t('st.f.' + service.id) : undefined)
      ?? String(service.label ?? service.id)

    /** The label for one prerequisite row. */
    const prereqLabel = (t, item) =>
      PREREQ_IDS.includes(item.id) ? t('st.pre.' + item.id) : String(item.label ?? item.id)

    /**
     * One prerequisite line, preferring the Host's code over its ready-made sentence.
     *
     * The Host has no dictionary, so every sentence it built came out Chinese whatever language the
     * page was in. Each row now carries a code and its arguments; the sentence stays as the fallback
     * for a build with no key for it, and comparing the answer with the code is how a miss is told
     * apart from a hit — the host translator answers a miss with the key itself.
     */
    function prereqLine(t, item, slot) {
      const code = item[slot + 'Code']
      const fallback = item[slot]
      const text = typeof code === 'string' && code !== '' ? fill(t(code), item[slot + 'Args'] ?? {}) : ''
      if (text !== '' && text !== code) return text
      return fallback === undefined || fallback === null ? '' : String(fallback)
    }

    /** A state as a word. No glyphs, no colour: a reader should not have to decode a legend. */
    const word = (t, state) =>
      state === 'ok' ? t('word.ok')
        : state === 'down' ? t('word.down')
          : state === 'missing' ? t('word.missing')
            : state === 'warn' ? t('word.warn')
              : state === 'idle' ? t('word.idle')
                : state === 'remote' ? t('word.remote')
                  : t('word.unknown')

    /** The one sentence that says where the stack stands. Ordered: the first match wins. */
    function leadFor(t, view) {
      const { plugin, services, drift, data } = view
      if (plugin.state === 'unknown' && services.length === 0) return t('st.leadNoPlugin')
      if (plugin.state !== 'unknown' && plugin.installed !== true) return t('st.leadNoUpstream')
      // `remote` is neither up nor down here: it is an address elsewhere, and the sentence below is
      // about what can be started on this machine.
      const down = services.filter((service) => service.state !== 'ok' && service.state !== 'remote')
      const managed = down.filter((service) => service.controllable === true)
      const running = services.filter((service) => service.state === 'ok').length
      if (managed.length > 0) {
        return fill(t('st.leadStopped'), {
          name: serviceLabel(t, managed[0]),
          running,
        })
      }
      if (down.length > 0) return fill(t('st.leadExternal'), { n: down.length })
      if (Array.isArray(drift) && drift.length > 0) return fill(t('st.leadDrift'), { n: drift.length })
      if (data.state !== 'ok') return t('st.leadDataDown')
      return fill(t('st.leadAllGood'), { facts: data.facts })
    }

    /** The upstream-plugin fact: version when installed, `not installed` otherwise. */
    function upstreamValue(t, plugin) {
      if (plugin.state === 'unknown') return t('st.upstreamUnknown')
      if (plugin.installed !== true) return t('word.missing')
      const version = plugin.version ? ' v' + plugin.version : ''
      const mounted = plugin.mounted === true ? t('st.upstreamMounted') : t('st.upstreamNotMounted')
      return version + ' · ' + mounted
    }

    /** The contract fact: server mode, port, and a mismatch when the two sources disagree. */
    function contractValue(t, contract) {
      if (typeof contract.apiPort !== 'number') return t('st.contractNone')
      const parts = []
      if (contract.serverMode) parts.push(String(contract.serverMode))
      parts.push(':' + contract.apiPort)
      if (contract.mismatched) {
        parts.push(fill(t('st.contractMismatch'), { json: contract.jsonPort, env: contract.envPort }))
      }
      // A refused profile name is a fact about this page's own input, so it belongs on the same line as the
      // rest of the contract — silently using another profile would leave the reader debugging the wrong one.
      if (typeof contract.profileRejected === 'string' && contract.profileRejected !== '') {
        parts.push(fill(t('st.contractProfileRejected'), { name: contract.profileRejected }))
      }
      return parts.join(' · ')
    }

    /** The data fact: counts when readable, the upstream error when not. */
    function dataValue(t, data, daemonUp) {
      if (data.state !== 'ok') {
        // With no daemon there is nothing to ask, so `fetch failed` would report a fault the page
        // already explained one partition higher.
        if (daemonUp === false) return t('st.dataOffline')
        return data.error ? fill(t('st.dataFailed'), { error: data.error }) : t('st.dataFailedPlain')
      }
      // The Host already reports which banks exist and when the last write landed; showing only two
      // numbers threw that away and left 「数据层读不到」 looking identical to 「没有新东西进来」.
      const parts = [fill(t('st.dataCount'), { banks: data.banks, facts: data.facts })]
      if (Array.isArray(data.names) && data.names.length > 0) parts.push(data.names.slice(0, 3).join('、'))
      if (typeof data.lastWriteAt === 'string' && data.lastWriteAt !== '') {
        parts.push(fill(t('st.dataLastWrite'), { at: new Date(data.lastWriteAt).toLocaleString() }))
      }
      return parts.join(' · ')
    }

    /** `HINDSIGHT_API_LLM_MODEL` → the label the config page uses for that row. */
    const FIELD_OF_ENV = (key) =>
      key.endsWith('BASE_URL') ? 'f.apiBaseUrl'
        : key.endsWith('MODEL') ? 'f.modelId'
          : key.endsWith('API_KEY') ? 'f.apiKey'
            : undefined

    /**
     * The config items still empty, grouped by the card that owns them.
     *
     * Grouping matters: a flat list of six env names reads as a wall, while 「会话（LLM）缺 模型ID、API KEY」
     * tells the reader which two boxes on which card to fill.
     */
    function incompleteSentence(t, missing) {
      const rows = Array.isArray(missing) ? missing : []
      const groups = []
      for (const item of rows) {
        const group = item?.group === 'llm' ? t('g.llm')
          : item?.group === 'embedding' ? t('g.embedding')
            : t('g.rerank')
        const field = FIELD_OF_ENV(String(item?.key ?? ''))
        const name = field === undefined ? String(item?.key ?? '') : t(field)
        const held = groups.find((entry) => entry.group === group)
        if (held === undefined) groups.push({ group, fields: [name] })
        else if (!held.fields.includes(name)) held.fields.push(name)
      }
      return fill(t('st.needConfig'), {
        list: groups.map((entry) => entry.group + '：' + entry.fields.join(t('st.fieldsSep'))).join(' · '),
      })
    }

    /** A refusal the Host already explained: the sentence beats the code on screen. */
    function refusal(t, result) {
      if (result.error === 'config-incomplete') return incompleteSentence(t, result.missing)
      // A verb that could not finish because something still holds a file has to say which thing, or the
      // answer is a code with nothing to act on. Measured: a half-deleted PostgreSQL install printed
      // 「PostgreSQL · pg-running」 at the maintainer.
      if (result.error === 'pg-running') return fill(t('st.comp.pgRunning'), { pid: String(result.pid ?? '?') })
      if (result.error === 'files-in-use') return fill(t('st.comp.filesInUse'), { path: String(result.path ?? '') })
      if (result.error === 'stop-failed') return fill(t('st.comp.stopFailed'), { pid: String(result.pid ?? '?') })
      // Every refusal that already has a sentence uses it: a raw identifier on screen is a bug report the
      // reader cannot act on (measured: a host without a plugin manager printed `no-plugin-manager`).
      if (result.error === 'no-plugin-manager') return t('st.comp.noManager')
      if (result.error === 'no-remove-entry') return t('st.comp.noRemover')
      if (result.error === 'not-installed' || result.error === 'no-instance') return t('word.missing')
      if (result.error === 'daemon-running') return t('st.comp.daemonRunning')
      if (result.error === 'invalid-version') return fill(t('st.comp.invalidVersion'), { value: String(result.value ?? '') })
      return result.error ?? t('st.actionFailed')
    }

    /**
     * A settled job as one line.
     *
     * Three shapes reach here and only one of them is a fault to be read literally: success has no
     * words of its own, a refusal already wrote a sentence (the code alone would print
     * `config-incomplete` at a person), and a crashed verb is only diagnosable through the last line
     * its child printed — `退出码 1` by itself sends the reader to the log file.
     */
    function outcome(t, job, tail) {
      if (job.ok === true) {
        // A verb that found the work already done must say that; reporting 「完成」 for a no-op reads
        // as if something was restarted behind the reader's back.
        if (job.skipped === 'already-running') {
          // "Already up" and "its data directory was rebuilt" are two different facts. Collapsing them
          // into one sentence told someone their memories survived an update that replaced the database.
          return job.wipedData === true
            ? t('st.comp.alreadyRunning') + ' · ' + t('st.comp.pgWiped')
            : t('st.comp.alreadyRunning')
        }
        // A PostgreSQL major bump cannot read the old data directory, so the new server starts on an
        // empty one. Saying so is the difference between "updated" and "my memories vanished".
        return job.wipedData === true ? t('st.done') + ' · ' + t('st.comp.pgWiped') : t('st.done')
      }
      if (job.error === 'config-incomplete' || job.error === 'missing-api-key'
        || job.error === 'pg-running' || job.error === 'files-in-use' || job.error === 'stop-failed'
        || job.error === 'daemon-running' || job.error === 'invalid-version') {
        return refusal(t, job)
      }
      return [job.error ?? fill(t('st.exit'), { code: job.code }), tail]
        .filter((part) => part !== undefined && part !== '')
        .join(' · ')
    }

    /** The pages a service actually serves; anything else has an API and nothing to look at. */
    const SERVICE_PAGE = { console: '/dashboard', control: '/' }

    /** Where a running service can be looked at, or undefined when it serves no page. */
    function serviceUrl(service) {
      const path = SERVICE_PAGE[service.id]
      if (path === undefined || service.state !== 'ok' || typeof service.port !== 'number') return undefined
      return 'http://127.0.0.1:' + service.port + path
    }

    /**
     * One service as one fact: `控制中心 已启用（http://127.0.0.1:7878/）：7878`.
     *
     * The parenthetical carries the whole address and copies it on click — an address is something a
     * person pastes into a browser, a probe or a config file, and the value beside it stays the port so
     * the row still reads as one fact. A stopped service has no page to point at and keeps the bare
     * port; the owner of an unmanaged service is a trailing parenthetical explaining its missing button.
     */
    function serviceValue(t, service, onCopy, onOpen) {
      const open = serviceUrl(service)
      // A row without a port still has something to name: a remote vendor's host. The port slot is
      // the row's one value, so it carries "what this points at" either way.
      const port = typeof service.port === 'number'
        ? String(service.port)
        : (typeof service.host === 'string' && service.host !== '' ? service.host : '—')
      const parts = [word(t, service.state)]
      if (open !== undefined) {
        // Two affordances on one fact, each doing the thing it looks like: the address copies (a
        // URL is pasted), the port opens (a port is what a browser needs). Neither is a decoration.
        parts.push(
          '（',
          h('button', {
            key: 'copy',
            type: 'button',
            className: 'hs-port',
            title: t('st.f.urlHint'),
            onClick: () => {
              if (typeof onCopy === 'function') onCopy(open)
            },
          }, open),
          '）：',
          h('button', {
            key: 'open',
            type: 'button',
            className: 'hs-port',
            title: t('st.f.openHint'),
            // The same door the console link uses: it knows how to reach the sidebar, and the Host
            // resolves the live port and attaches the control center's token. Opening through
            // `window.open` from here did nothing at all in this renderer.
            onClick: () => {
              if (typeof onOpen === 'function') onOpen(service.id)
            },
          }, port),
        )
      } else {
        parts.push('：', port)
      }
      // Only a foreign process is called foreign: the rerank adapter is this plugin’s own child and
      // saying 「外部进程」 about it sent people looking for a script they never wrote.
      if (service.managed === 'external') parts.push('（' + t('st.external') + '）')
      else if (service.managed === 'plugin') parts.push('（' + t('st.pluginManaged') + '）')
      return parts
    }

    /**
     * The status section: three cards, each answering one question.
     *
     * 1. running — is the stack up, and which layer breaks first
     * 2. prerequisites — what has to exist before a daemon can even start
     * 3. pending operations — what is silently losing facts right now (rendered only when it matters)
     *
     * A card is only drawn when it has something the Host actually answered; a missing answer is one
     * line of text, never an empty list of green rows.
     */
    function StatusSection(props) {
      const t = props.t

      const [snap, setSnap] = useState({ state: 'loading' })
      const [pre, setPre] = useState({ state: 'loading' })
      const [comps, setComps] = useState({ state: 'loading' })
      const [busyComponent, setBusyComponent] = useState(undefined)
      // The destructive action the page has already explained once, together with **the note object that
      // carried the warning**. Comparing the note by identity is what expires the token: any other
      // `setNote` replaces it, so a later click cannot arrive as "confirmed" by a warning the reader can
      // no longer see (press update → press re-check → press update used to wipe the database silently).
      const [pendingWipe, setPendingWipe] = useState(undefined)
      const [busyService, setBusyService] = useState(undefined)
      const [busyOps, setBusyOps] = useState(false)
      // A progress line carries its own tone: work in flight is not an error, and the red style it
      // used to borrow made a two-minute install look like a crash.
      const [note, setNote] = useState(undefined)
      const [guide, setGuide] = useState(false)
      const [opsNote, setOpsNote] = useState('')
      const [seconds, setSeconds] = useState(0)
      // The two poll chains below outlive a closed panel: a verb can run for minutes and every tick
      // re-arms its own timer, so nothing tells them to stop. Without this flag a finished install
      // writes into an unmounted tree — and closing the detail page is exactly what happens while a
      // first start downloads PostgreSQL.
      const alive = useRef(true)
      useEffect(() => {
  alive.current = true
  return () => { alive.current = false }
}, [])

      // The confirmation is "the warning the reader is looking at", not a mode: besides expiring when any
      // other note replaces it, it expires on its own — a page left open overnight must not stay armed.
      useEffect(() => {
        if (pendingWipe === undefined) return
        const timer = setTimeout(() => setPendingWipe(undefined), 60_000)
        return () => clearTimeout(timer)
      }, [pendingWipe])

      // A ticking line is the only honest progress signal a page has; it also proves the action is
      // not frozen while a first `daemon start` downloads PostgreSQL. Both verbs tick: a component
      // install is the same wait as a service start.
      useEffect(() => {
        if (busyService === undefined && busyComponent === undefined) return
        setSeconds(0)
        const timer = setInterval(() => setSeconds((value) => value + 1), 1000)
        return () => clearInterval(timer)
      }, [busyService, busyComponent])

      /** The last non-empty line of CLI output — enough to show that something is happening. */
      const lastLine = (text) => {
        // `\r` counts as a break: a downloader redraws one line with it, and joining on `\n` alone
        // would glue every progress bar of the run into one unreadable string.
        const lines = String(text ?? '').split(/\r\n|\r|\n/).map((line) => line.trim()).filter((line) => line !== '')
        return lines.length === 0 ? '' : lines[lines.length - 1].replace(/[│┌┐└┘─]+/g, '').trim().slice(0, 90)
      }

      /**
       * Start or stop one managed service and follow it.
       *
       * A first `daemon start` unpacks PostgreSQL and downloads the engine, so the page polls a job and
       * prints the latest line instead of freezing on a button for two minutes with no evidence.
       * Resolves when the job settles, so a caller can run several in sequence ("start everything").
       */
      /** One service's human name, for a progress line that outlives the render it started in. */
      const labelOf = (id) => {
        const found = json === undefined ? undefined : json.services.find((service) => service.id === id)
        return found === undefined ? id : serviceLabel(t, found)
      }

      /**
       * Open a service page in the OS browser, through the Host.
       *
       * A renderer popup is dropped by the shell, so the click asks the Host to launch instead; the
       * answer is `{ok}` only, because the URL may carry the control center's access token.
       */
      const openService = (id) => {
        fetch(OPEN + encodeURIComponent(id) + '&launch=1', {
          method: 'POST',
          headers: { accept: 'application/json' },
        })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
          .then((result) => setNote({
            tone: result.ok === true ? 'ok' : 'error',
            label: t('st.f.url'),
            detail: (result.ok === true ? t('st.opened') : t('st.openFailed')) + (result.ok === true ? ' ' + id : ''),
          }))
          .catch((error) => setNote({
            tone: 'error',
            label: t('st.f.url'),
            detail: t('st.openFailed') + ' · ' + String(error && error.message ? error.message : error),
          }))
      }

      /**
       * Put a service address on the clipboard.
       *
       * Copying is the useful action for an address: it is pasted into a browser, a probe or a config
       * file. The async Clipboard API needs a secure context, so the deprecated path stays as a
       * fallback rather than leaving a click that silently does nothing.
       */
      const copyUrl = (url) => {
        const announce = () => setNote({ tone: 'ok', label: t('st.f.url'), detail: fill(t('st.copied'), { url }) })
        try {
          if (navigator !== undefined && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(url).then(announce, () => legacyCopy(url) && announce())
            return
          }
        } catch {
          // Fall through to the textarea path.
        }
        if (legacyCopy(url)) announce()
      }

      /** The pre-Clipboard-API copy: still the only thing that works in some Electron contexts. */
      const legacyCopy = (text) => {
        try {
          const area = document.createElement('textarea')
          area.value = text
          area.setAttribute('readonly', '')
          area.style.position = 'fixed'
          area.style.opacity = '0'
          document.body.append(area)
          area.select()
          const ok = document.execCommand !== undefined && document.execCommand('copy')
          area.remove()
          return ok === true
        } catch {
          return false
        }
      }

      const act = (id, action) => new Promise((resolve) => {
        setBusyService(id)
        setNote({ tone: 'busy', label: labelOf(id), detail: '' })
        const done = (text, tone) => {
          if (alive.current) {
            if (text !== undefined) setNote({ tone: tone ?? 'error', label: labelOf(id), detail: text })
            setBusyService(undefined)
          }
          // The promise settles either way: `actAll` awaits it and would hang on a closed panel.
          resolve()
        }
        fetch(SERVICE, {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({ id, action, job: true }),
        })
          .then((response) => response.json())
          .then((result) => {
            if (result.ok !== true || typeof result.jobId !== 'string') {
              done(refusal(t, result))
              return
            }
            const tick = () => {
              fetch(JOB + '?id=' + encodeURIComponent(result.jobId), { headers: { accept: 'application/json' } })
                .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
                .then((state) => {
                  const job = state.ok === true ? state.job : undefined
                  if (job === undefined) {
                    done(state.error ?? t('st.actionFailed'))
                    return
                  }
                  if (job.state === 'running') {
                    if (!alive.current) return
                    setNote({ tone: 'busy', label: labelOf(id), detail: lastLine(job.output) })
                    setTimeout(tick, 1000)
                    return
                  }
                  // A failed verb is only diagnosable if its own words survive: `退出码 1` on its own
                  // says nothing, and the line the CLI printed just before exiting says everything.
                  done(outcome(t, job, lastLine(job.output)), job.ok === true ? 'ok' : 'error')
                  run()
                })
                .catch((error) => done(String(error && error.message ? error.message : error)))
            }
            setTimeout(tick, 500)
          })
          .catch((error) => done(String(error && error.message ? error.message : error)))
      })

      /**
       * The same verb across every service this plugin owns, one at a time.
       *
       * Sequentially on purpose: a first start downloads PostgreSQL and the engine, and three parallel
       * downloads of the same cache would fight over it. Services the plugin does not manage are
       * skipped — it cannot stop a process it did not start.
       */
      const actAll = async (action) => {
        if (json === undefined) return
        // Dependency order, not list order: the console and the control center both call
        // `ensure_daemon_running()` internally, and the daemon is the thing they ensure. Starting it
        // first means the other two find it up instead of racing the same start.
        const rank = { daemon: 0, console: 1, control: 2 }
        const targets = json.services
          .filter((service) => service.controllable === true
            && (action === 'start' ? service.state !== 'ok' : service.state === 'ok'))
          .sort((a, b) => (rank[a.id] ?? 9) - (rank[b.id] ?? 9))
        for (const service of targets) await act(service.id, action)
      }

      const loadPre = () => {
        fetch(PREREQS, { headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
          .then((json) => setPre({ state: 'ready', json }))
          .catch((error) => setPre({ state: 'failed', error: String(error && error.message ? error.message : error) }))
      }

      const loadComps = () => {
        fetch(COMPONENTS, { headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
          .then((json) => setComps({ state: 'ready', json }))
          .catch((error) => setComps({ state: 'failed', error: String(error && error.message ? error.message : error) }))
      }

      /**
       * Install, uninstall, start or stop one component.
       *
       * An install is a `daemon start` under the hood — that single verb is what pulls both halves
       * into the storage root — so it is a job like any other long start, and the page prints the
       * latest line instead of freezing on a button.
       */
      const componentAct = (target, action, options = {}) => {
        if (busyComponent !== undefined) return
        // `t()` answers a miss with the key itself, so `?? target` never fired: an unknown component id
        // printed `st.comp.<id>` in the progress line.
        const label = COMP_LABEL_IDS.includes(target) ? t('st.comp.' + target) : target
        // The Host refuses these without `confirm`, so a link scanner or an old tab can never take the
        // memories with it. The page asks first: one click explains, and only a click made while that
        // very warning is on screen counts as the confirmation.
        const wipeConfirmed = options.wipe === true
          && pendingWipe !== undefined
          && pendingWipe.target === target
          && pendingWipe.note === note
        if (options.wipe === true && !wipeConfirmed) {
          const warning = { tone: 'error', label, detail: t('st.comp.pgWipeConfirm') }
          setPendingWipe({ target, note: warning })
          setNote(warning)
          return
        }
        setBusyComponent(target)
        setNote({ tone: 'busy', label, detail: '' })
        const done = (text, tone) => {
          if (!alive.current) return
          if (text !== undefined) setNote({ tone: tone ?? 'error', label, detail: text })
          setBusyComponent(undefined)
          setPendingWipe(undefined)
          loadComps()
          run()
        }
        fetch(COMPONENTS, {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({
            target,
            action,
            job: true,
            confirm: wipeConfirmed,
          }),
        })
          .then((response) => response.json())
          .then((result) => {
            if (result.ok !== true || typeof result.jobId !== 'string') {
              done(refusal(t, result))
              return
            }
            const tick = () => {
              fetch(JOB + '?id=' + encodeURIComponent(result.jobId), { headers: { accept: 'application/json' } })
                .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
                .then((state) => {
                  const job = state.ok === true ? state.job : undefined
                  if (job === undefined) {
                    done(state.error ?? t('st.actionFailed'))
                    return
                  }
                  if (job.state === 'running') {
                    if (!alive.current) return
                    setNote({ tone: 'busy', label, detail: lastLine(job.output) })
                    setTimeout(tick, 1000)
                    return
                  }
                  done(outcome(t, job, lastLine(job.output)), job.ok === true ? 'ok' : 'error')
                })
                .catch((error) => done(String(error && error.message ? error.message : error)))
            }
            setTimeout(tick, 500)
          })
          .catch((error) => done(String(error && error.message ? error.message : error)))
      }

      /**
       * Re-queue every failed operation. A failed retain still holds its payload, so this is how a
       * dropped document gets a second chance without hand-calling the daemon's API.
       */
      const retryOps = () => {
        setBusyOps(true)
        setOpsNote('')
        fetch(OPERATIONS, {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'retry-failed' }),
        })
          .then((response) => response.json())
          .then((result) => {
            setOpsNote(result.ok === true
              ? t('st.retry.queued') + ' · ' + (result.queued ?? 0)
              : t('st.retry.failed') + (result.error === undefined ? '' : ' · ' + String(result.error)))
            run()
          })
          .catch((error) => setOpsNote(t('st.retry.failed') + ' · ' + String(error && error.message ? error.message : error)))
          .finally(() => setBusyOps(false))
      }

      const run = () => {
        if (!alive.current) return
        setSnap({ state: 'loading' })
        loadPre()
        loadComps()
        fetch(STATUS, { headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
          .then((json) => setSnap({ state: 'ready', json }))
          .catch((error) => setSnap({ state: 'failed', error: String(error && error.message ? error.message : error) }))
      }

      useEffect(run, [])

      const json = snap.state === 'ready' ? normalize(snap.json) : undefined
      const metric = json ? t('st.at') + ' ' + new Date(json.at).toLocaleTimeString() : undefined
      const busy = busyService !== undefined || busyComponent !== undefined
      const head = {
        label: busy ? fill(t('st.busySeconds'), { seconds }) : t('st.reprobe'),
        disabled: busy || snap.state === 'loading',
        onClick: () => {
          if (busy) return
          // A manual re-probe clears the last outcome; an action's own refresh must not, or the
          // result of a two-minute install disappears the moment it lands.
          setNote(undefined)
          run()
        },
      }

      // --- one panel: services / components / deploy / data -------------------------------
      const panel = (() => {
        if (snap.state === 'loading') {
          return h(StatusPanel, { title: t('st.title'), action: head },
            h('p', { className: 'hs-foot', role: 'status' }, t('st.loading')))
        }
        if (snap.state === 'failed') {
          return h(StatusPanel, { title: t('st.title'), action: head },
            h('p', { className: 'hs-error', role: 'status' }, t('st.failedWith') + snap.error))
        }
        // A failed probe is its own row: collapsing `deploy` to `[]` made the axis read as "nothing to
        // check" when the truth was "we could not check".
        const preFailed = pre.state === 'failed'
        const items = pre.state === 'ready' && Array.isArray(pre.json.items) ? pre.json.items : []
        // PostgreSQL and the engine are components, not prerequisites: they have versions, and a
        // later round gives them install/update/uninstall. Everything else stays a precondition.
        const deploy = items.filter((item) => item.id !== 'engine' && item.id !== 'postgres')

        const services = json.services
        // `remote` cannot be up or down here, so it stays out of the fraction: counting it made the
        // summary read 「4/5 已启用」 forever, on a stack where nothing was wrong.
        const probeable = services.filter((service) => service.state !== 'remote')
        const runningCount = probeable.filter((service) => service.state === 'ok').length
        // Every service the Host reports, running or not. Filtering to the stopped ones made the
        // summary say "2/6 running" over a list of six-into-four rows that were all stopped, and the
        // two that were up — the LLM and rerank proxies — could not be seen or stopped at all.
        const serviceRows = services
        const serviceSum = [
          fill(t('st.sum.running'), { ok: runningCount, all: probeable.length }),
          contractValue(t, json.contract),
        ].join(' · ')

        const readyCount = deploy.filter((item) => item.state === 'ok').length
        const idleCount = deploy.filter((item) => item.state === 'idle').length
        // Only a real fault earns a row. `idle` means "never started yet" — an idle port and an
        // unbuilt cache are the normal state before the first start, not something to fix.
        // Every precondition, not only the broken ones. Hiding the healthy rows made 「部署」 look
        // like it had two lines in total, and left no way to answer 「这些东西到底检查过了吗」 without
        // breaking something on purpose first.
        const deployRows = preFailed
          ? [{ id: 'prereqs', label: t('st.axis.deploy'), stateText: t('st.pre.leadFailed'), tone: 'error' }]
          : deploy
        const deploySum = preFailed
          ? t('st.pre.leadFailed')
          : deployRows.length === 0
          ? '—'
          : fill(t('st.sum.ready'), { ok: readyCount, all: deploy.length })
            + (idleCount > 0 ? ' · ' + fill(t('st.sum.idle'), { n: idleCount }) : '')

        // The component rows come from the components endpoint (versions, paths, verbs), not from the
        // prerequisite check — a component has a path and an owner, a precondition does not.
        const daemonService = services.find((service) => service.id === 'daemon')
        const daemonRunning = daemonService !== undefined && daemonService.state === 'ok'
        const componentItems = comps.state === 'ready'
          ? [comps.json.engine, comps.json.postgres, comps.json.plugin].filter(Boolean).map((item) => {
            // PostgreSQL's «is there something newer» cannot come from a package registry: its server
            // version is whatever the installed engine's pg0 ships. So the comparison is against that
            // bundled version, and it is the case the row exists for — engine updated, server did not.
            const pgOutdated = item.id === 'postgres'
              && item.installed === true
              && typeof item.wanted === 'string'
              && item.version !== undefined
              && item.wanted !== item.version
            // The Host answers "is a newer one published" as a boolean and returns `undefined` when it could
            // not tell (registry offline, engine not installed). Inferring it here from `latest !== version`
            // was both a downgrade prompt (a local build ahead of the registry) and an "offline means
            // current" claim; the version comparison belongs where `compareVersion` lives.
            const engineOutdated = item.id === 'engine' && item.outdated === true
            const version = item.installed ? (item.version ?? item.wanted) : undefined
            // "Enabled" has to mean one thing per row, and the row has to agree with its own buttons:
            // the plugin is enabled when the profile mounts it, the engine when the daemon is running it,
            // PostgreSQL when its own server is up. Three words cover every case — 可用 / 已启用 /
            // 未检测到 — and 「未挂载」was folded into 可用, which is what an installed-but-idle row is.
            const live = item.id === 'plugin'
              ? item.mounted === true
              : item.id === 'postgres' ? item.running !== undefined : daemonRunning
            return {
              id: item.id,
              label: compLabel(t, item),
              stateText: item.installed
                ? (live ? t('st.comp.enabled') : t('st.comp.available'))
                : t('st.comp.missing'),
              version: pgOutdated
                ? `${item.version} → ${item.wanted}`
                : engineOutdated ? `${item.version} → ${item.latest}` : version,
              // The unpacker's own version, because it is what decides which server comes next time.
              extra: item.pg0 === undefined
                ? undefined
                : (item.pg0Latest !== undefined && item.pg0Latest !== item.pg0
                  ? `pg0 ${item.pg0} → ${item.pg0Latest}`
                  : `pg0 ${item.pg0}`),
              // The badge says one thing: a newer version exists. `pinned` no longer hides it — a pin used to
              // suppress the only notice that says so, which is how an engine with a known bug stays
              // installed. The update verb now rewrites the pin, so following the badge is consistent.
              updatable: pgOutdated || engineOutdated,
              // …but the pin still has a consequence worth stating before the click: the field the operator
              // typed will be rewritten to whatever gets installed. A tooltip says it without growing the row.
              updateHint: engineOutdated && item.pinned === true ? t('st.comp.pinnedUpdate') : undefined,
              path: item.id === 'plugin' ? undefined : item.path,
              busy: busyComponent !== undefined,
              // 「可更新」is a real action, not a label: for the plugin it re-installs through the
              // plugin manager (which pulls the published latest), for the engine it runs the same
              // install verb that fetches the wanted version, and for PostgreSQL it swaps the server
              // binaries for the ones this engine ships.
              onUpdate: () => componentAct(item.id, item.id === 'postgres' ? 'update' : 'install', {
                // Only a major-version gap rebuilds the data directory; a same-major update keeps it.
                wipe: item.id === 'postgres'
                  && item.version !== undefined && item.wanted !== undefined
                  && String(item.version).split('.')[0] !== String(item.wanted).split('.')[0],
              }),
              // The upstream plugin goes through the Host's plugin manager (resolved at activation).
              // The plugin verbs travel through the component endpoint: the Host resolves the
              // plugin manager at activation, so the browser half never has to.
              actions: item.id === 'plugin'
                ? (item.installed
                    ? [{
                        label: t('st.comp.uninstall'),
                        disabled: busyComponent !== undefined,
                        onClick: () => componentAct('plugin', 'uninstall'),
                      }]
                    : [{
                        label: busyComponent === 'plugin' ? t('st.comp.installing') : t('st.comp.install'),
                        disabled: busyComponent !== undefined,
                        onClick: () => componentAct('plugin', 'install'),
                      }])
                : item.installed
                  ? [
                      {
                        label: t('st.comp.uninstall'),
                        // Deleting a live one is what produced EPERM on PostgreSQL’s own DLLs, and the
                        // engine cache is equally busy while the daemon runs it.
                        disabled: busyComponent !== undefined || live,
                        onClick: () => componentAct(item.id, 'uninstall'),
                      },
                      {
                        label: live ? t('st.stop') : t('st.start'),
                        disabled: busyComponent !== undefined,
                        onClick: () => componentAct(item.id, live ? 'stop' : 'start'),
                      },
                    ]
                  : [{
                      label: busyComponent === item.id ? t('st.comp.installing') : t('st.comp.install'),
                      disabled: busyComponent !== undefined,
                      onClick: () => componentAct(item.id, 'install'),
                    }],
            }
          })
          : []

        // The upstream link rides in the component grid, right after the plugin it belongs to: an
        // installed plugin that still points at the cloud records nothing, and 「部署」 is where somebody
        // looks only when something is already wrong.
        if (comps.state === 'ready' && comps.json.plugin?.connection !== undefined) {
          const link = comps.json.plugin.connection
          const words = { local: t('st.link.local'), cloud: t('st.link.cloud'), custom: t('st.link.custom') }
          componentItems.push({
            id: 'upstream',
            label: t('st.f.pluginLink'),
            stateText: link.matches === true ? (words[link.target] ?? link.target) : t('st.link.mismatch'),
            version: undefined,
            extra: (link.expected?.url ?? link.url) + (link.matches === true ? '' : ` → ${link.url}`),
            updatable: false,
            path: undefined,
            busy: busyComponent !== undefined,
            actions: link.matches === true || comps.json.plugin.installed !== true
              ? []
              : [{
                  label: t('st.attach'),
                  disabled: busyComponent !== undefined,
                  onClick: () => componentAct('plugin', 'attach'),
                }],
          })
        }

        // The summary is a shorthand, not a second copy of the grid: with nothing installed one
        // clause says it, and otherwise each component contributes its version (or the word for its
        // state when it has none). Listing 「未检测到」 three times only made the head longer than the
        // rows it introduces.
        const componentSum = componentItems.length === 0
          ? '—'
          : componentItems.every((item) => item.version === undefined)
            ? fill(t('st.sum.compsMissing'), { n: componentItems.length })
            : componentItems
              .map((item) => item.label + ' ' + (item.version === undefined ? item.stateText : item.version))
              .join(' · ')

        const infoRows = [{ key: 'data', label: t('st.f.data'), value: dataValue(t, json.data, daemonRunning) }]
        if (Array.isArray(json.drift)) {
          infoRows.push({
            key: 'drift',
            label: t('st.f.drift'),
            value: json.drift.length === 0
              ? t('st.driftNone')
              : fill(t('st.driftSome'), {
                  n: json.drift.length,
                  list: json.drift.map((item) => {
                    const spec = FIELD_SPEC[item.path]
                    return (spec === undefined ? item.path : t(spec.labelKey)) + ' ' + t('config.page') + '=' + (item.want || '—') + ' / ' + t('config.daemon') + '=' + (item.have || '—')
                  }).join('；'),
                }),
          })
        }

        // Pending retains are a partition of the same panel: when they exist it is a signal, and a
        // second card for one line was more chrome than information.
        const operations = json.data && json.data.state === 'ok' ? json.data.operations : undefined
        const failed = operations === undefined || operations === null ? 0 : Number(operations.failed ?? 0)
        const queued = operations === undefined || operations === null
          ? 0
          : Number(operations.pending ?? 0) + Number(operations.running ?? 0)
        const opsRows = []
        if (operations !== undefined && operations !== null && (failed > 0 || queued > 0)) {
          opsRows.push({
            key: 'retry',
            label: t('st.ops.f.failed'),
            value: String(failed) + (queued > 0 ? ' · ' + fill(t('st.ops.f.queuedN'), { n: queued }) : ''),
            actions: [{
              label: busyOps ? fill(t('st.busySeconds'), { seconds }) : t('st.ops.retry'),
              disabled: busyOps || failed === 0,
              onClick: retryOps,
            }],
          })
          for (const item of (Array.isArray(operations.recent) ? operations.recent : []).slice(0, 2)) {
            opsRows.push({
              key: 'fail-' + item.type + '-' + item.count,
              label: String(item.type ?? '—'),
              value: '×' + (item.count ?? 1) + ' · ' + String(item.error ?? '').slice(0, 60),
            })
          }
        }

        const manage = services.filter((service) => service.controllable === true)
        const canStart = manage.some((service) => service.state !== 'ok')
        const canStop = manage.some((service) => service.state === 'ok')

        return h(StatusPanel, { title: t('st.title'), metric, action: head },
          h('p', { className: 'hs-lead' }, leadFor(t, json)),
          h('div', { className: 'hs-axis' },
            h('span', { className: 'hs-axis-name' }, t('st.axis.services')),
            h('span', { className: 'hs-axis-sum' }, serviceSum)),
          serviceRows.length === 0
            ? null
            : h(FactList, {
                wide: true,
                items: serviceRows.map((service) => ({
                  key: 'svc-' + service.id,
                  label: serviceLabel(t, service),
                  value: serviceValue(t, service, copyUrl, openService),
                  // `controllable` is the Host saying this plugin owns the verb. The rerank adapter is
                  // ours even though it is not a CLI group, so the owner string cannot decide this.
                  actions: service.controllable === true
                    ? [{
                        // One button that flips: what it will do is the label, so a row never offers
                        // two actions where only one can apply.
                        label: service.state === 'ok' ? t('st.stop') : t('st.start'),
                        disabled: busyService !== undefined,
                        onClick: () => act(service.id, service.state === 'ok' ? 'stop' : 'start'),
                      }]
                    : undefined,
                })),
              }),
          h('div', { className: 'hs-axis' },
            h('span', { className: 'hs-axis-name' }, t('st.axis.components')),
            h('span', { className: 'hs-axis-sum' }, componentSum)),
          componentItems.length === 0
            ? null
            : h(ComponentGrid, { items: componentItems, t }),
          h('div', { className: 'hs-axis' },
            h('span', { className: 'hs-axis-name' }, t('st.axis.deploy')),
            h('span', { className: 'hs-axis-sum' }, deploySum)),
          deployRows.length === 0
            ? null
            : h(FactList, {
                wide: true,
                items: deployRows.map((item) => {
                  // A healthy row states the fact; a broken one says what is wrong with it. Idle is
                  // "never started yet", which is a state, not a fault.
                  const detail = prereqLine(t, item, 'detail')
                  const hint = prereqLine(t, item, 'hint')
                  return {
                    key: item.id,
                    label: prereqLabel(t, item),
                    // A row that carries its own sentence (the failed-probe row) says that, not `unknown`.
                    value: (item.state === 'ok' ? '' : (item.stateText ?? word(t, item.state)) + ' · ')
                      + detail
                      + (item.state === 'ok' || hint === '' ? '' : ' · ' + hint),
                  }
                }),
              }),
          h(FactList, { wide: true, items: infoRows }),
          opsRows.length === 0
            ? null
            : h(FactList, { wide: true, items: opsRows }),
          h('div', { className: 'hs-actions hs-actions-links' },
            h('button', {
              type: 'button',
              className: 'hs-link',
              disabled: busyService !== undefined || !canStart,
              onClick: () => { void actAll('start') },
            }, t('st.startAll')),
            h('span', { className: 'hs-sep' }, '·'),
            h('button', {
              type: 'button',
              className: 'hs-link',
              disabled: busyService !== undefined || !canStop,
              onClick: () => { void actAll('stop') },
            }, t('st.stopAll')),
            h('span', { className: 'hs-sep' }, '·'),
            // The five steps a first install needs, in the order they need to happen. It sits beside
            // start/stop because that is what a person reaches for when nothing works yet.
            h('button', {
              type: 'button',
              className: 'hs-link',
              disabled: busyService !== undefined,
              onClick: () => setGuide(true),
            }, t('wiz.oneClick'))),
          h('p', { className: 'hs-foot' }, t('st.foot')),
          note === undefined
            ? null
            : (() => {
                // Any part can be missing (a translator without the key, a job that settled with no
                // words of its own). Joining blindly printed `undefined · undefined` into the panel,
                // so every part is checked and an empty line is not drawn at all.
                const label = typeof note.label === 'string' && note.label !== '' ? note.label : ''
                const detail = typeof note.detail === 'string' ? note.detail : ''
                const line = note.tone === 'busy' && detail === ''
                  ? fill(t('st.busyStep'), { label: label === '' ? t('st.title') : label, seconds })
                  : [label, detail].filter((part) => part !== '').join(' · ')
                return line === ''
                  ? null
                  : h('p', {
                      // Work in flight is a footnote, not a fault; only a settled failure earns the red.
                      className: note.tone === 'error' ? 'hs-error' : 'hs-foot',
                      role: 'status',
                    }, line)
              })())
      })()

      return guide ? h(React.Fragment, null, panel, h(UsageGuide, { t, onClose: () => setGuide(false) })) : panel
    }

    /**
     * The navigation row's glyph: the plugin's own mark, reduced to what survives at 16px.
     *
     * The brand icon in `icon.svg` is a soft blue body with one eye and four antennae tipped with
     * beads. At 16px the beads and the body's fill stop reading, so the glyph keeps the three shapes
     * that do: a round body, one filled eye, and four separated arms. Metrics follow the host's own
     * artwork (`ICON_MEDIUM_STROKE = 1.3`, 16-unit grid, round caps, `currentColor`), so the row sits
     * at the same weight as the icons beside it. The factory passes the square edge it wants.
     */
    function ConsoleIcon(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.3',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
      },
        h('circle', { cx: 8, cy: 8, r: 3.9 }),
        h('path', { d: 'M4.46 4.46 3.33 3.33' }),
        h('path', { d: 'M11.54 4.46 12.67 3.33' }),
        h('path', { d: 'M4.46 11.54 3.33 12.67' }),
        h('path', { d: 'M11.54 11.54 12.67 12.67' }),
        h('circle', { cx: 8, cy: 8, r: 1.6, fill: 'currentColor', stroke: 'none' }),
      )
    }

    // --- the memory console: address, lease, page -------------------------------
    //
    // Three concerns used to be interleaved in one 350-line component: reading the console's address,
    // holding a shell guest lease, and painting the phases. They are separated because the lease carries
    // a rule the panel used to break — the shell stamps a lease `attached` when it approves the first
    // attach and refuses every later attach of it (`app.asar/lib/browser-guests-*.js:114,118`). Holding a
    // lease inside a *visible* branch destroyed it on the first state change: one press of 刷新, or one
    // re-read that briefly saw the console down, and the panel was blank for the rest of its life.

    /** The storage identity the shell keeps one session partition for. A name, never a path. */
    const GUEST_WORKSPACE = 'dsh-hindsight-studio:console'

    /**
     * The desktop shell's guest-browser bridge, when this page runs inside it.
     *
     * An `<iframe>` to the console cannot work there: the shell's `will-frame-navigate` cancels every
     * subframe navigation outside `dsh-app://app/` before a request is made (measured;
     * docs/reference/native-contracts.md §15). What does work is the shell's own guest lease — the
     * mechanism its right-side browser is built on, exposed to this renderer as
     * `window.dshDesktop.browser`. A leased guest is a separate webContents rather than a subframe, so
     * that gate is not in its path. Optional in both directions: no bridge simply means "not the shell".
     */
    function desktopBridge() {
      const host = typeof window === 'object' && window !== null ? window : undefined
      const bridge = host === undefined ? undefined : host.dshDesktop?.browser
      if (bridge === undefined || bridge === null) return undefined
      return typeof bridge.acquire === 'function' && typeof bridge.release === 'function' ? bridge : undefined
    }

    /**
     * What the Host's answer means to this panel.
     *
     * The address alone used to collapse three different situations into one blank frame: a console that
     * is not running and an engine that is not installed both arrived as a URL, so the panel showed a
     * page that could not connect while every other row on screen said the stack was fine.
     */
    function consolePhase(answer) {
      if (answer === null || typeof answer !== 'object') return 'unreachable'
      if (typeof answer.url !== 'string' || answer.url === '') return 'unreachable'
      if (answer.engine === false) return 'absent'
      if (answer.running === false) return 'stopped'
      return 'ready'
    }

    /** One read of the console's address: the only place that answer is interpreted. Never rejects. */
    function consoleRead() {
      return fetch(OPEN + 'console&json=1', { headers: { accept: 'application/json' } })
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
        .then((answer) => ({ phase: consolePhase(answer), url: typeof answer?.url === 'string' ? answer.url : '' }))
        .catch(() => ({ phase: 'unreachable', url: '' }))
    }

    /**
     * Two addresses that differ only by the locale prefix the control plane rewrites in are one page.
     *
     * Comparing the raw strings made `/dashboard` (which the control plane serves as `/en/dashboard`) read
     * as "not there yet": one more navigation, then one more, and the content never settled.
     */
    function sameAddress(left, right) {
      try {
        const a = new URL(left)
        const b = new URL(right)
        return a.host === b.host && a.pathname === b.pathname
      } catch {
        return false
      }
    }

    /**
     * The console's address, plus the phase the panel paints.
     *
     * One reader, three triggers: the first paint, a slow timer with window focus (the address is derived
     * from the daemon's port, so it moves when the daemon restarts somewhere else), and an explicit
     * re-read. Only the first read may paint 「正在读取地址…」: a re-read that repeats what is already on
     * screen must not put a progress line over a live console — and the phase it used to set is what tore
     * the guest off the screen.
     */
    function useConsoleFeed() {
      const [url, setUrl] = useState('')
      const [phase, setPhase] = useState('probing')
      const [ticket, setTicket] = useState(0)
      const live = useRef(true)
      // The phase the last answer produced, kept beside the state rather than inside a state updater
      // (updaters must stay pure). One transition needs a side effect: becoming reachable again has
      // to reload the page, even when the address did not move — a daemon restarting on the same port.
      const wasPhase = useRef('probing')

      // A closed panel must stop answering: the timer, the focus listener and a pending read all outlive
      // the component otherwise, and each one ends in a setter on something that is gone.
      useEffect(() => {
        live.current = true
        return () => { live.current = false }
      }, [])

      const adopt = (answer, silent) => {
        if (live.current === false) return
        if (answer.url !== '') setUrl((previous) => (previous === answer.url ? previous : answer.url))
        const previous = wasPhase.current
        let next = answer.phase
        // A start is a long job and this panel asked for it: a re-read that still says "stopped" is not
        // the end of that job, and flipping back re-enabled the button that requests it again.
        if (previous === 'starting' && next !== 'absent' && next !== 'ready') next = 'starting'
        // A silent re-read that cannot reach the Host is not news: keep what is on screen.
        if (silent === true && next === 'unreachable') next = previous
        wasPhase.current = next
        // Reachable again: same address or not, the page on screen was loaded against a dead port.
        if (previous !== 'ready' && next === 'ready') setTicket((value) => value + 1)
        setPhase(next)
      }

      const quietRead = () => {
        consoleRead().then((answer) => adopt(answer, true))
      }

      // The first read, and every explicit re-read (刷新, and the read after a start finished).
      useEffect(() => {
        let ignore = false
        consoleRead().then((answer) => {
          if (!ignore) adopt(answer, ticket > 0)
        })
        return () => { ignore = true }
      }, [ticket])

      useEffect(() => {
        const timer = typeof setInterval === 'function' ? setInterval(quietRead, 8000) : undefined
        const host = typeof window === 'object' && window !== null ? window : undefined
        if (host !== undefined && typeof host.addEventListener === 'function') host.addEventListener('focus', quietRead)
        return () => {
          if (timer !== undefined) clearInterval(timer)
          if (host !== undefined && typeof host.removeEventListener === 'function') host.removeEventListener('focus', quietRead)
        }
      }, [])

      return { url, phase, ticket, setPhase, refresh: () => setTicket((value) => value + 1) }
    }

    /**
     * One shell lease, held for as long as the panel is open.
     *
     * Single use on the shell's side, so it is taken once per opening and kept: hiding the guest is the
     * only way to stop showing it. The state machine is the guard — `idle` is what makes the acquire run
     * exactly once — which is also why the effect carries no dependency list: whether a second lease is
     * needed is a question about this panel, not about the shell.
     */
    function useConsoleGuest() {
      const bridge = desktopBridge()
      const [guest, setGuest] = useState({ state: bridge === undefined ? 'outside' : 'idle' })
      const held = useRef(undefined)
      // The state guard is what the renderer sees; this one closes the window between the effect and the
      // state update it queues, where a parent re-render would otherwise lease a second guest whose lease
      // nobody releases.
      const asked = useRef(false)

      useEffect(() => {
        if (bridge === undefined || asked.current === true || guest.state !== 'idle') return
        asked.current = true
        setGuest({ state: 'asking' })
        bridge.acquire(GUEST_WORKSPACE)
          .then((reservation) => {
            held.current = reservation.lease
            setGuest({ state: 'ready', lease: reservation.lease, partition: reservation.partition })
          })
          .catch((error) => {
            const message = error !== null && typeof error === 'object' && 'message' in error ? String(error.message) : String(error)
            setGuest({ state: 'failed', error: message })
          })
      })

      // One release per lease, on unmount: the shell keeps the guest and its session until then.
      useEffect(() => () => {
        const lease = held.current
        held.current = undefined
        if (lease === undefined || bridge === undefined) return
        Promise.resolve(bridge.release(lease)).catch(() => undefined)
      }, [])

      return { bridge, guest }
    }

    /**
     * Point the attached guest at the console.
     *
     * The element must attach with `src="about:blank#<lease>"` — that is what the shell's
     * `will-attach-webview` matches on — so the real address is loaded afterwards. `dom-ready` fires after
     * EVERY navigation, so the listener removes itself before navigating: an always-on listener ran
     * load → dom-ready → load forever and the panel's content pulsed instead of settling (measured).
     *
     * The address is part of the key because the console moves when the daemon restarts on another port;
     * `ticket` is part of it because 刷新 means "same address, load it again".
     */
    function useGuestNavigation(elementRef, lease, url, ticket) {
      const [landed, setLanded] = useState('')
      useEffect(() => {
        const element = elementRef.current
        if (element === null || element === undefined || typeof element.addEventListener !== 'function') return
        if (lease === undefined || url === '') return
        const key = lease + '|' + ticket + '|' + url
        if (landed === key) return
        // Electron throws from `getURL` / `loadURL` until the guest is attached and `dom-ready` has fired,
        // so the first attempt is allowed to fail and a failed attempt must not record the key: the
        // recorded key would block the second chance below and the panel would stay on about:blank.
        const go = () => {
          let done = false
          try {
            const current = typeof element.getURL === 'function' ? String(element.getURL() ?? '') : ''
            if (current !== '' && sameAddress(current, url)) {
              // Already showing that page: 刷新 asks for the content again, not for a new document tree.
              if (typeof element.reload === 'function') element.reload()
              done = true
            } else if (typeof element.loadURL === 'function') {
              Promise.resolve(element.loadURL(url)).catch(() => undefined)
              done = true
            }
          } catch {
            // Not attached yet; `dom-ready` below is the second chance.
          }
          if (done === true) setLanded(key)
        }
        // Two attempts on purpose: on this commit the element is in the DOM but the shell has not attached
        // it yet, so the immediate call usually throws and the attach navigation lands on `dom-ready`.
        const onReady = () => {
          element.removeEventListener('dom-ready', onReady)
          go()
        }
        element.addEventListener('dom-ready', onReady)
        go()
        return () => element.removeEventListener('dom-ready', onReady)
      })
    }

    /**
     * What to say above the console when it is not on screen.
     *
     * `roadblock` is the guest, when this page is inside the shell: the console being up and the guest
     * being settled are two different answers, and reporting the first over an empty rectangle is the
     * defect this line exists for.
     */
    function consoleHint(t, phase, guest) {
      if (phase === 'ready') {
        if (guest === undefined) return t('panel.loading')
        if (guest.state !== 'failed') return t('panel.guestLeasing')
        const detail = typeof guest.error === 'string' && guest.error !== '' ? ' · ' + guest.error : ''
        return t('panel.guestFailed') + detail
      }
      if (phase === 'absent') return t('panel.absentHint')
      if (phase === 'stopped' || phase === 'starting') return t('panel.stoppedHint')
      if (phase === 'unreachable') return t('panel.noUrlHint')
      return t('panel.loading')
    }

    /** The one-line status beside the title. */
    function consoleSubtitle(t, phase, url) {
      if (phase === 'ready') return url
      if (phase === 'absent') return t('panel.absent')
      if (phase === 'stopped' || phase === 'starting') return t('panel.stopped')
      if (phase === 'unreachable') return t('panel.noUrl')
      return t('panel.loading')
    }

    /**
     * Follow a Host job to its end.
     *
     * `job: true` answers at once, so a refusal or a crash only exists in the job record: without
     * following it the panel sat on 「正在启动…」 with its button disabled until someone reloaded.
     */
    function followJob(jobId, onSettled) {
      const tick = () => fetch(JOB + '?id=' + encodeURIComponent(jobId), { headers: { accept: 'application/json' } })
        .then((response) => response.json())
        .then((state) => {
          const job = state.ok === true ? state.job : undefined
          if (job === undefined) { onSettled(false); return }
          if (job.state === 'running') { setTimeout(tick, 1500); return }
          onSettled(job.ok === true)
        })
        .catch(() => onSettled(false))
      tick()
    }

    /**
     * The console page, reached from a navigation row.
     *
     * A row in `sidebar.panellist` is a selection, not an action: the list id addresses the `main` panel
     * registered under the same id, and selecting a row whose panel is missing throws without changing
     * the selection. This plugin therefore owns both halves, and the page is the console itself — the
     * Host answers with its address (the one target whose URL carries no token) and the page shows it.
     *
     * The phase decides whether the console is *visible*, never whether it is *mounted*: a guest that
     * leaves the tree has spent its lease.
     */
    function ConsolePanel(props) {
      const t = props.t
      const ctx = props.ctx
      const feed = useConsoleFeed()
      const { bridge, guest } = useConsoleGuest()
      const element = useRef(null)
      useGuestNavigation(element, guest.state === 'ready' ? guest.lease : undefined, feed.url, feed.ticket)

      const openExternal = () => {
        fetch(OPEN + 'console&launch=1', { method: 'POST', headers: { accept: 'application/json' } }).catch(() => undefined)
      }

      /**
       * Start the console from here.
       *
       * The address cannot become reachable without this, and sending the reader to another page to press
       * the button they were just told about reads as a broken panel. A first start downloads the engine
       * and takes minutes, so this asks and then follows the job.
       */
      const startConsole = () => {
        feed.setPhase('starting')
        fetch(SERVICE, {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({ id: 'console', action: 'start', job: true }),
        })
          .then((response) => response.json())
          .then((result) => {
            if (result.ok !== true || typeof result.jobId !== 'string') {
              feed.setPhase('stopped')
              return
            }
            followJob(result.jobId, (ok) => {
              if (ok !== true) { feed.setPhase('stopped'); return }
              // The port needs a moment to answer after the job reports success.
              setTimeout(feed.refresh, 500)
            })
          })
          .catch(() => feed.setPhase('stopped'))
      }

      // Any optional Client service, read the way the host documents it: through `ctx.get`, never by
      // listing it in `inject` — a service named there makes the whole plugin wait for it.
      const serviceOf = (name) => (ctx !== undefined && ctx !== null && typeof ctx.get === 'function' ? ctx.get(name) : undefined)
      const navigation = serviceOf('pluginNavigation')
      const layout = serviceOf('layout')
      // Two ways to reach the Plugins page, in the order the plugin manager itself uses: open this
      // bundle's detail page, else select the panel. Neither present means there is no page to go to, and
      // a button that cannot do anything is worse than no button.
      const canOpenDetail = (navigation !== undefined && navigation !== null && typeof navigation.openBundle === 'function')
        || (layout !== undefined && layout !== null && typeof layout.selectPanel === 'function')
      const openDetail = () => {
        if (navigation !== undefined && navigation !== null && typeof navigation.openBundle === 'function') {
          try {
            navigation.openBundle(PKG)
            return
          } catch {
            // Fall through: a navigation service that throws is still worth the plain panel below.
          }
        }
        if (layout !== undefined && layout !== null && typeof layout.selectPanel === 'function') {
          try {
            layout.selectPanel('plugins')
          } catch {
            // Nothing left to try; the button is only drawn when one of these exists.
          }
        }
      }

      const shell = bridge !== undefined
      const held = shell ? (guest.state === 'ready' ? guest : undefined) : undefined
      // Inside the shell nothing can be shown until the guest exists; in a browser tab the address is
      // enough, because a cross-origin frame is not blocked there.
      const stage = shell
        ? (held === undefined ? null : h('div', { className: 'hs-page-stage', hidden: feed.phase !== 'ready' },
            h('webview', {
              className: 'hs-page-frame hs-guest',
              // eslint-disable-next-line react/no-unknown-property -- a shell-provided custom element
              name: held.lease,
              partition: held.partition,
              allowpopups: '',
              src: 'about:blank#' + held.lease,
              ref: element,
            })))
        : (feed.url === '' ? null : h('div', { className: 'hs-page-stage', hidden: feed.phase !== 'ready' },
            h('iframe', {
              className: 'hs-page-frame',
              src: feed.url,
              title: t('panel.title'),
              referrerPolicy: 'no-referrer',
            })))
      const shown = feed.phase === 'ready' && (shell === false || held !== undefined)

      return h('div', { className: 'hs-page' },
        h('div', { className: 'hs-page-head' },
          h('h2', { className: 'hs-page-title' }, t('panel.title')),
          h('span', { className: 'hs-page-sub' }, consoleSubtitle(t, feed.phase, feed.url)),
          h('span', { className: 'hs-page-actions' },
            h('button', { type: 'button', className: 'hs-small', onClick: feed.refresh }, t('panel.reload')),
            h('button', { type: 'button', className: 'hs-small', onClick: openExternal }, t('panel.external')),
          ),
        ),
        stage,
        shown === true
          ? null
          : h('div', { className: 'hs-empty' },
            h('p', { className: 'hs-verdict' }, consoleHint(t, feed.phase, shell ? guest : undefined)),
            feed.phase === 'stopped' || feed.phase === 'starting'
              ? h('div', { className: 'hs-empty-actions' },
                h('button', {
                  type: 'button',
                  className: 'hs-save',
                  disabled: feed.phase === 'starting',
                  onClick: startConsole,
                }, t(feed.phase === 'starting' ? 'panel.starting' : 'panel.start')),
                // The panel already says the engine is there and the console is not; the next thing a
                // reader needs is the Components row that starts it, and making them hunt for that page
                // by hand was the gap. Placed second so the primary action keeps the leading position.
                canOpenDetail
                  ? h('button', { type: 'button', className: 'hs-small', onClick: openDetail }, t('panel.openDetail'))
                  : null)
              : null),
      )
    }

    /**
     * Whether a detail page belongs to this plugin, and is switched on.
     *
     * `item` subjects carry no package at all, so they are excluded first; a disabled bundle or row
     * asks for nothing, and a greyed-out card on a switched-off plugin would only invite someone to
     * read it as a fault.
     */
    function ourSubject(subject) {
      if (!subject || subject.kind === 'item') return false
      if (!subject.pkg || subject.pkg.name !== PKG) return false
      const enabled = subject.kind === 'bundle'
        ? subject.pkg.enabled
        : subject.kind === 'row' ? subject.row && subject.row.enabled : false
      return enabled !== false
    }

    /** The detail-section entry: filter by subject, then render the section. */
    function StatusCard(props) {
      if (!ourSubject(props.subject)) return null
      // A detail section is given the subject and a translator; `ctx` arrives when the host passes it,
      // and the console action degrades to a browser window when it does not.
      return h(StatusSection, { t: props.t, ctx: props.ctx })
    }

    /**
     * The star line, as a detail section of its own.
     *
     * It used to be the last paragraph of the settings page, which put a request for a favour inside a
     * form. As a section it sits below the status card and above any market-source row — the placement
     * the reference plugin `dsh-win-pwsh7` uses (section 80, source row 90) — and the ⭐ is a character
     * in the dictionary rather than an icon, so it follows the active locale like the rest of the line.
     * Foreign pages and switched-off rows get null, exactly like the status card.
     */
    function StarSection(props) {
      if (!ourSubject(props.subject)) return null
      const translate = typeof props.t === 'function' ? props.t : (key) => key
      return h('section', { className: 'hs-star' },
        h('p', { className: 'hs-star-line' }, translate('star')))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const languages = {}
          for (const language of LANGS) languages[language] = language === 'zh' ? ZH : EN
          return ctx.locale.register(NS, languages)
        }, 'hindsight-studio: dictionaries')
        // Bound after the dictionaries land: the navigation row's label is a thunk, and a translator
        // taken before registration would project empty text on the first render.
        const translate = ctx.locale.bind(NS)

        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.hindsightStudio = 'true'
          style.textContent = CSS
          document.head.append(style)
          return () => style.remove()
        }, 'hindsight-studio: styles')

        ctx.slots.inject('plugins.row.config', function* () {
          yield ctx.slots.register(
            { name: 'plugins.row.config', key: ROW_KEY, locale: NS },
            (props) => (props.view === 'summary'
              ? h(Summary, props)
              // As an element, not a call: this component owns hooks, and calling it inline attributed
              // them to the slot wrapper — a `summary → page` switch then changed the hook count and
              // React threw "Rendered more hooks than during the previous render".
              : h(SettingsPage, { ...props, ctx })),
          )
        })

        ctx.slots.inject('plugins.detail.section', function* () {
          yield ctx.slots.register(
            { name: 'plugins.detail.section', id: STATUS_ID, order: 50, locale: NS },
            (props) => h(StatusCard, props),
          )
        })

        // Its own section, at 80: below the status card (50) and above a market-source row (90), which
        // draws the page footer's "view repository". Optional chrome, so it registers separately — a
        // host that drops the extra section still keeps the status card.
        ctx.slots.inject('plugins.detail.section', function* () {
          yield ctx.slots.register(
            { name: 'plugins.detail.section', id: STAR_ID, order: 80, locale: NS },
            (props) => h(StarSection, { ...props, t: props.t ?? translate }),
          )
        })

        // A navigation row is a selection, not an action: the list id addresses the `main` panel, and
        // a row whose panel is missing throws without changing the selection. Both halves go in
        // together under one id, and the page fetches the console's address itself.
        ctx.slots.inject('main', function* () {
          yield ctx.slots.register(
            { name: 'main', key: PANEL_ID, locale: NS },
            (props) => h(ConsolePanel, { ...props, ctx, t: props.t ?? translate }),
          )
        })

        ctx.slots.inject('sidebar.panellist', function* () {
          yield ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 25, label: () => translate('panel.title'), locale: NS },
            (props) => h(ConsoleIcon, { size: props && typeof props.size === 'number' ? props.size : undefined }),
          )
        })
      },
    }
  },
})
