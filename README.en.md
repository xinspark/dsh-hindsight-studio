# Hindsight studio (dsh-hindsight-studio)

> ## ⚠️ Read this before installing: risk notice
>
> **This is a vibe-coded product, and its engineering discipline has not caught up.** The code grew by
> running it and fixing what broke: layering, error handling and test coverage have not converged to
> anything you would call disciplined. The six offline gates prove that a known pit cannot come back;
> they do not prove the whole thing is right.
>
> - **Acceptance covered the happy path only, end to end**: install, configure, start, observe and stop
>   were verified on the author's own Windows machine, with records. There is no cross-platform
>   acceptance on real hardware, no soak test, no security audit, and thin coverage of cold branches.
> - **Mostly for the author's own use**: it is published so that people with the same problem can skip
>   the detours, not as a general component with an SLA or a compatibility promise. APIs, config fields
>   and UI wording can change inside a patch release.
> - **What it touches**: it spawns and kills child processes, writes the profile's `coding-agent.json`
>   and the daemon's `.env`, installs and uninstalls PostgreSQL, and deletes an instance's data directory
>   when an engine upgrade crosses a PostgreSQL major (behind a confirmation gate). **Back up your memory
>   data first**, and try it on a separate profile or a separate instance before pointing it at your
>   main profile.
> - **What comes next**: a normalization pass (split the layers, add tests, converge error handling and
>   naming) when there is time for it. Until then, treat it as experimental software: read the logs and
>   roll back, rather than expecting it to explain itself.
>
> This notice does not change between releases; the accurate description of features and boundaries is
> the body below.

A console for the local [Hindsight](https://hindsight.vectorize.io/) memory service inside DeepSeek
Harness: **configure it, bring it up, and see which layer is actually broken** — without restarting
DSH for a configuration change.

> Status: M0–M3 are done; 0.9.1 is merged and not yet released (npm still carries the previous one).
> 0.9.1 is the compatibility fix for the kernel upgrade: a wider `engines.dsh` cap, and a
> `check-manifest` step that holds that cap to the kernel installed on the machine. Shipped: the plugin row, the four-layer status
> card (plugin / contract / service / data, plus prerequisites, the operation queue and recent
> failures), a 22-field configuration page, the four-step connection test, Apply-to-service (writes the
> daemon's `.env` and restarts it), secret management, service start/stop with progress and retry, the
> sidebar's "Memory console" page (three states: engine missing, console stopped, running — its address
> is re-read every 8 s and follows the port the CLI actually used), and a star line lifted from the
> reference plugin. Still missing: storage-root migration (M4). See
> [design](docs/design.md) for the exact boundary.

## What it owns

The official Hindsight plugin owns *how memory is organized* (retain / reflect / ingest, bank
configuration, page seeding). This plugin owns *how the service runs and how it is observed*:

| This plugin | The official plugin |
| --- | --- |
| Process lifecycle (daemon, two adapters, control center, control plane) | the bank sections of `coding-agent.json` |
| Model and directory env, injected at spawn time | memory reads/writes and page seeding |
| PostgreSQL install and data directory | — |

It never writes the bank sections of `coding-agent.json`, and never hand-writes the profile's
`dsh.profile.bundles`.

## Install

A DSH installation is required (kernel 0.2.3-alpha.1 up to, but excluding, 0.4.0; the measured
baseline is desktop shell 2.0.27-next with kernel 0.3.0-rc.1).

```powershell
# From GitHub (pin a tag; replace <version> with the release you want)
dsh plugin --profile desktop add github:XinSpark/dsh-hindsight-studio#v<version>
# Or npm
dsh plugin --profile desktop add dsh-hindsight-studio

# From a local checkout (development)
# DSH → Settings → Plugins → Add plugin → pick this repository's main/ directory
```

After installation **Settings → Plugins** lists "Hindsight studio": the detail page carries the status
card and the star line, and the row title opens its configuration page. Host-half changes need a DSH
restart; `client.js` changes need only a page refresh. The sidebar navigation gains a
**Memory console** row that opens the console page in the main column.

## Platforms

**Fully accepted on Windows** (see [acceptance](docs/testing.md)). macOS and Linux run the same code; the
platform differences all sit in named branches:

| Capability | Windows | macOS / Linux |
| --- | --- | --- |
| Plugin load, status card, config page, guide | ✓ | ✓ (browser half, no platform checks) |
| Start/stop daemon, console, control center | ✓ | ✓ (both are `uvx hindsight-embed`) |
| Start/stop PostgreSQL | ✓ `pg_ctl.exe` | ✓ `pg_ctl` (one lookup, both names tried) |
| Stop a leftover server by pid | ✓ `taskkill` | ✓ `SIGTERM` |
| Open an external browser | ✓ `cmd /c start` | ✓ `open` / `xdg-open` |
| Documents folder | ✓ registry Personal value (OneDrive redirect included) | ✓ `~/Documents`, created if absent |
| Row write-back, `.env`, drift check, rerank adapter | ✓ | ✓ (no platform checks) |

macOS and Linux have **not** been accepted on real machines — the table describes code paths, not
measurements. Run the acceptance table in `docs/testing.md` there before claiming support.

## What you can see today

- **Status card** (plugin detail page): four layers — plugin, contract, service, data. The service layer
  splits the five processes into their own rows, each with a state and a port; the three Hindsight owns
  (daemon, control center, control plane) can be **started and stopped**, and the two adapters are
  labelled "external process" because they come from your own scripts — with one distinction: when the
  LLM address points at a vendor, the row names that host and reads "remote", stays out of the
  "N/M enabled" fraction, and no longer turns a healthy card into a fault. Only a loopback address is
  actually probed. The data layer adds the bank
  count and fact count, the **prerequisites** (uvx / secrets / port / engine cache / disk — five rows
  that each say what is missing; PostgreSQL and the engine are *components*, with versions and
  install/update/uninstall buttons), the **operation queue** and **recent failures** — a failed retain
  drops its facts, and this is the only place that becomes visible. "Retry failed" re-queues those
  retains (a failed operation still holds its payload, so it really is redone). Every start/stop is a
  background job: the first start unpacks PostgreSQL and the engine, and the button prints the CLI's
  last line while it happens.
- **Row configuration page**: five groups, 22 fields (basics / conversation model / embedding / rerank /
  other). "Test all connections" walks models → chat → embeddings → rerank against the **page draft**
  (edit the model → test it → then save), and encodes two traps this engine has: a reasoning model
  swallowing tokens, and the `reasoning_effort` value range.
- **Effective check and Apply-to-service**: saving only changes the page; the daemon reads its own
  profile `.env`. When the two disagree the comparison row says so (`field page=… / daemon=…`), and
  pressing Apply writes the `.env` and restarts the daemon without restarting DSH.

## Documentation

Chinese is the primary language: [docs/README.md](docs/README.md), [design](docs/design.md),
[architecture](docs/reference/architecture.md), [native contracts](docs/reference/native-contracts.md),
[acceptance](docs/testing.md), [troubleshooting](docs/guide/troubleshooting.md).

## License

[MIT](LICENSE)
