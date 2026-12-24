# Go Usage Pin

[![npm](https://img.shields.io/npm/v/opencode-go-usage-pin.svg)](https://www.npmjs.com/package/opencode-go-usage-pin) [![license: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE) [![tests](https://img.shields.io/badge/tests-30%2F30-brightgreen)](PUBLISHING.md) [![Telegram](https://img.shields.io/badge/Telegram-@SunPole-26A5E4?logo=telegram&logoColor=white)](https://t.me/SunPole)

**An unofficial GUI + server plugin for the OpenCode Desktop shell** — keeps OpenCode Go usage limits visible in a pinned top bar and adds an honest provider switcher for connected providers. It follows a **white-only** policy: automatic numeric limits come only from OpenCode Go through OpenCode's own server endpoint; CommandCode and ChatGPT are shown as connected but marked unavailable because they have no official limits API (with links to the official ChatGPT Usage page / CommandCode docs). GUI plugin contract `1.22`, developed against OpenCode Desktop 2.6.6 and OpenCode server 2.6.7. OpenCode Desktop itself is developed by the OpenCode team ([opencode.ai](https://opencode.ai)); this plugin is not affiliated with or endorsed by it.

**Status:** public repository, version 1.1.1, MIT License. npm publication: 1.0.4 is the current published release (`latest`); 1.1.1 is prepared and pending publication. Automated tests: 30/30 pass (`npm test`). The plugin is installed in the maintainer's OpenCode profile; real-world stability observation (24–48 hours), live two-window Desktop race and live Desktop GUI acceptance of the provider switcher are still pending, while cross-window duplicate alerts are guarded by a shared Store claim ledger and a mock test. The plugin makes no direct provider requests, reads no token files and resolves no credentials.

## Why use it

- Keep 5-hour, weekly and monthly OpenCode Go usage limits visible in a pinned bar — no dashboard switching.
- See every connected provider in one switcher: OpenCode Go with real meters; CommandCode and ChatGPT honestly marked as having no official limits API (with a button to open the official ChatGPT Settings → Usage page or CommandCode docs) — no hidden endpoints, no scraped data, no guessed numbers.
- Get accurate 10% threshold alerts for OpenCode Go without false reset/jitter duplicates; history is tracked per workspace (A→B→A keeps A's state).
- Safe external buttons: Console opens only `https://` links on `opencode.ai`; provider buttons open only exact hardcoded official URLs.

![Go Usage Pin pinned usage limits bar in OpenCode Desktop 2.6.6](https://raw.githubusercontent.com/sunpole/opencode-go-usage-pin/main/docs/assets/go-usage-pin-dark.png)

*Go Usage Pin in OpenCode Desktop 2.6.6 (dark theme).*

## Quick start

### 1. Install from npm or GitHub

Requires OpenCode Desktop 2.6.6+ and its bundled CLI (`opencode` 2.6.6+), an OpenCode Go account, and an active connection to the OpenCode server:

```sh
opencode plugin add opencode-go-usage-pin@1.1.1     # from npm (pending 1.1.1 publication; npm latest is 1.0.4)
opencode plugin add github:sunpole/opencode-go-usage-pin   # or directly from GitHub
```

Pin a GitHub release: `opencode plugin add github:sunpole/opencode-go-usage-pin#v1.1.1`.

OpenCode Desktop may ask you to approve the plugin. Review the requested capabilities before enabling it; the GUI part declares `server-rpc` to call its own server part, which only checks locally which providers are connected (no network, no tokens). Manage or reload it under **Settings → Extensions → Plugins**.

> If `opencode plugin add` says “Plugin package has no server, GUI, or TUI entrypoint”, your `opencode` CLI is older than 2.6.6. Use the CLI bundled with OpenCode Desktop 2.6.6+ (on Windows: `%LOCALAPPDATA%\Programs\ai.opencode.desktop\opencode-cli.exe`) or option 2.

### 2. Local install (any OpenCode Desktop 2.6.x)

```powershell
git clone https://github.com/sunpole/opencode-go-usage-pin.git
cd opencode-go-usage-pin
./scripts/install.ps1        # Windows
```

```sh
git clone https://github.com/sunpole/opencode-go-usage-pin.git
cd opencode-go-usage-pin
sh scripts/install.sh        # macOS / Linux
```

The script copies the plugin package (GUI + server/RPC parts) to `~/.config/opencode/plugins/go-usage-pin` (`%USERPROFILE%\.config\opencode\plugins\go-usage-pin` on Windows), where OpenCode Desktop discovers it automatically. Remove it with `-Uninstall` (PowerShell) or `--uninstall` (sh). For the provider switcher the server part must be loaded: install through npm/GitHub, or add the installed folder path to `plugins` in `opencode.jsonc`.

### 3. Try without installing

```sh
opencode-desktop --plugin-dir ./gui
```

## Features

- Pinned rolling 5-hour, weekly, and monthly usage meters, plus the selected OpenCode Console budget.
- Provider switcher (tabs in the bar and details dialog) for connected providers. OpenCode Go shows real meters; CommandCode and ChatGPT are shown honestly as **«Нет официального API лимитов»** (no official limits API) with explanations and buttons to open the official ChatGPT Settings → Usage page or CommandCode usage-limits documentation. The selection is saved in the global `selectedProvider` store and falls back when a provider is removed. No numeric limits are fabricated.
- White-only server part: it only inspects locally active OpenCode connections (`ctx.integration.connection.active`) — no provider HTTP requests, no `connection.resolve`, no token reads, no reading `~/.codex/auth.json`, no undocumented endpoints (`/alpha/...`, `chatgpt.com/backend-api/wham/usage`). GUI capability `server-rpc` is used for this local check.
- Refresh, details, hide/restore, and the `/golimits` command.
- Toast and system notifications at each 10% threshold, plus a single notification when the server reports `limited: true` (including the first launch if the limit is already exhausted). Threshold notifications currently apply to OpenCode Go only.
- Per-workspace notification history (A → B → A keeps the alert state of A); weekly/monthly period resets rebaseline silently.
- The Open Console button opens only `https` links on `opencode.ai` (including subdomains); provider link buttons open only exact official URLs hardcoded in the plugin.
- Russian and English UI strings.
- Adaptive polling and stale-data/error handling; provider data keeps the last good values on refresh errors.
- No new settings format: existing `visible`, `alertsEnabled`, and `alerts` stores are retained (legacy single-workspace `alerts` state is migrated automatically); `selectedProvider` is added.

## Requirements

- OpenCode Desktop with GUI plugin contract `1.22` (developed against Desktop 2.6.6) and its server part (RPC contract on OpenCode 2.6.7; GUI capability `server-rpc`).
- An OpenCode Go account and an active connection to the OpenCode server for the Go meters; the plugin reads `/api/experimental/usage/limits`; this endpoint is experimental and may change.
- Optional connections for `commandcode` and/or `openai` (ChatGPT): they are detected locally and shown in the switcher with the honest unavailable status. The plugin does not call their internal APIs: CommandCode has no official limits API (its docs show `/usage` in the CLI), and personal OpenAI ChatGPT plan usage has no official API (the official page is Settings → Usage, opened by the user in the browser). OpenAI API keys, `chatgpt-token-sharing` and legacy Codex OAuth are never queried, and `~/.codex/auth.json` is never read.

## Use

- The limits bar appears at the top of the OpenCode Desktop window. When more than one provider is connected, a tab switcher appears in the bar; click a provider tab to switch. When only one provider is available, the bar keeps the single compact label.
- Click a meter or the label to open details; use the tabs in details to switch provider as well, and the refresh button for an immediate update. For providers without an official limits API, details explains why and offers a button to open the official page.
- Alerts are enabled by default. The existing `alertsEnabled` store remains compatible; this release does not add a settings page.

## Development and tests

The package keeps the GUI part as a plain CommonJS window entrypoint (`gui/init.js`) and adds an ESM server part (`src/server.mjs`) with RPC contract (`src/rpc.mjs`) and a pure local-availability module (`src/provider-limits.mjs`). To run the deterministic mock suite:

```sh
npm test
```

The 30 tests cover parsing and validation, threshold notifications, reset behavior, changing `resetsAt`, weekly/monthly period resets, `limited: true` including the first run, single-flight requests, disposal, adaptive polling, workspace history (A → B → A), restart-state compatibility, the Console URL allowlist, percent rounding, SDK pinning, presentation data, the static GUI `pad` guard, zero-limit budget presentation, shared alert claims across two windows, the white-only local service (no credential resolution, no network, cache/refresh), the honest GUI unavailable-provider tabs with exact official links, static source guards (no undocumented provider endpoints, token files or authorization headers), the generic GUI provider switcher with Store persistence and official-provider rendering, stale data/RPC-failure isolation, and package exports/`server-rpc`/module syntax. They do not replace testing against the live API or a live Desktop window.

Versioning: `package.json` is the single source of truth. After adding a `CHANGELOG.md` section and changing `version`, run `npm run version:sync` — it updates `gui/plugin.toml` and the version references in this README. `npm test` runs `npm run version:check` first and fails if `package.json`, `gui/plugin.toml`, `CHANGELOG.md`, and `README.md` disagree; `prepublishOnly` runs `npm test` before `npm publish`.

## Known validation limits

- The real OpenCode Go API has only been sampled during development; 24–48 hours of ordinary use is still needed before calling this stable.
- Automatic numeric limits for CommandCode and ChatGPT are intentionally not shown: there is no official API for them (ChatGPT personal plan: official page Settings → Usage; CommandCode: `/usage` in the CLI). Links open official pages in the browser; this is not automatic monitoring and no numbers are estimated.
- Toast and system notifications are guarded by a shared Store claim ledger (`alertClaims`) and a two-window mock test; a live simultaneous race in OpenCode Desktop has not been verified yet. Threshold alerts only support OpenCode Go in 1.1.1.
- Semantics of a zero-limit budget (`limit: 0` with positive `spent`) have not been confirmed against the live API; the UI shows the raw amounts and an unknown percentage (`—`) instead of 0%.
- The OpenCode usage endpoint is experimental and may change.

## Contributing, credits, license

- **Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md); bug reports and feature ideas are welcome via GitHub Issues. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- **AI-assisted development:** this plugin was developed with the help of **DeepSeek V4.1 Flash 1214 (Max)** (`deepseek-v4.1-flash`, reasoning effort `max`). See [CREDITS.md](CREDITS.md).
- **License:** [MIT](LICENSE). Maintainer: [@sunpole](https://github.com/sunpole).
- **Security:** see [SECURITY.md](SECURITY.md). Release checklist: [PUBLISHING.md](PUBLISHING.md).

---

# Go Usage Pin (русский)

Небольшой GUI + серверный плагин для оболочки **OpenCode Desktop**: закреплённая верхняя панель лимитов OpenCode Go с честным переключателем подключённых провайдеров. Плагин следует политике **white-only**: автоматически числовые лимиты берутся только у OpenCode Go через собственный серверный эндпоинт OpenCode; CommandCode и ChatGPT показываются как подключённые, но помечаются «Нет официального API лимитов» (с кнопками открытия официальной страницы ChatGPT → Настройки → Использование и документации CommandCode). OpenCode Desktop развивает команда OpenCode ([opencode.ai](https://opencode.ai)); это неофициальный общественный плагин, не связанный с командой OpenCode и не одобренный ею.

**Состояние:** публичный репозиторий, версия 1.1.1, лицензия MIT. В npm опубликована версия 1.0.4 (`latest`); 1.1.1 готовится к публикации. Автотесты: 30/30 проходят (`npm test`). Плагин установлен в профиль сопровождающего; ещё не подтверждены 24–48 часов обычной эксплуатации, живая гонка двух окон и живая приёмка GUI в Desktop. Плагин не делает прямых запросов к API провайдеров, не читает файлы токенов и не резолвит учётные данные.

## Быстрая установка

**Из npm (рекомендуется, нужен CLI OpenCode 2.6.6+):**

```sh
opencode plugin add opencode-go-usage-pin@1.1.1
```

> 1.1.1 готовится к публикации; в npm `latest` пока 1.0.4.

**Из GitHub (нужен CLI OpenCode 2.6.6+):**

```sh
opencode plugin add github:sunpole/opencode-go-usage-pin
```

Закрепить версию: `opencode plugin add github:sunpole/opencode-go-usage-pin#v1.1.1`.

**Локально (любой OpenCode Desktop 2.6.x):** склонируйте репозиторий и запустите `./scripts/install.ps1` (Windows) или `sh scripts/install.sh` (macOS/Linux). Скрипт копирует пакет плагина (GUI + серверная/RPC часть) в `~/.config/opencode/plugins/go-usage-pin`, откуда OpenCode Desktop подхватывает его автоматически. Удаление: `-Uninstall` / `--uninstall`. Для переключателя провайдеров серверная часть должна быть загружена: ставьте плагин из npm/GitHub или добавьте путь установленной папки в `plugins` в `opencode.jsonc`.

**Разовый запуск без установки:** `opencode-desktop --plugin-dir ./gui` (работают только лимиты OpenCode Go; для переключателя нужна серверная часть пакета).

Если `opencode plugin add` пишет «Plugin package has no server, GUI, or TUI entrypoint», значит CLI старее 2.6.6 — используйте CLI из комплекта OpenCode Desktop 2.6.6+ (в Windows: `%LOCALAPPDATA%\Programs\ai.opencode.desktop\opencode-cli.exe`) или локальный скрипт. Плагин может запросить подтверждение в OpenCode. Проверяйте разрешения перед включением. Перезагрузить или отключить его можно в **Settings → Extensions → Plugins**.

## Возможности

- Скользящий лимит за 5 часов, недельный и месячный лимиты, выбранный бюджет OpenCode Console.
- Переключатель провайдеров (вкладки в панели и окне подробностей) для подключённых провайдеров. OpenCode Go показывает реальные метры; CommandCode и ChatGPT честно показываются как **«Нет официального API лимитов»** с пояснениями и кнопками открытия официальной страницы ChatGPT → Настройки → Использование или документации CommandCode по лимитам. Числа не выдумываются. Выбор хранится в глобальном Store `selectedProvider` и автоматически откатывается, если провайдер пропал.
- Серверная часть работает по принципу white-only: только локально проверяет наличие активных подключений OpenCode (`ctx.integration.connection.active`) — никаких HTTP-запросов к провайдерам, никакого `connection.resolve`, чтения токенов или `~/.codex/auth.json`, никаких недокументированных эндпоинтов (`/alpha/...`, `chatgpt.com/backend-api/wham/usage`). Для этого GUI запрашивает разрешение `server-rpc`.
- Обновление, окно подробностей, скрытие/возврат панели и команда `/golimits`.
- Уведомления на порогах 10% и одно уведомление при `limited: true` (в том числе при первом запуске, если лимит уже исчерпан). Пороговые уведомления пока поддерживаются только для OpenCode Go — в подробностях других провайдеров это явно указано.
- История уведомлений отдельно по каждому workspace (A → B → A сохраняет состояние A); новый период недельного/месячного лимита тихо перебазирует порог.
- Кнопка «Открыть Console» открывает только `https`-ссылки домена `opencode.ai` (включая поддомены); кнопки провайдеров открывают только точные официальные URL, жёстко заданные в коде.
- Интерфейс на русском и английском.
- Адаптивный опрос и сохранение последних корректных данных при ошибках.
- Совместимость с существующими хранилищами `visible`, `alertsEnabled` и `alerts` (старый одиночный формат `alerts` мигрирует автоматически); добавлено хранилище `selectedProvider`.

## Требования

Нужны OpenCode Desktop с GUI-контрактом плагинов `1.22` (разработано на Desktop 2.6.6) и серверная часть OpenCode (RPC проверен на 2.6.7; GUI использует разрешение `server-rpc`), подключение к серверу OpenCode и активный аккаунт OpenCode Go. Плагин запрашивает `/api/experimental/usage/limits`; API помечен как экспериментальный. Необязательные подключения `commandcode` и/или `openai` (ChatGPT) определяются локально и показываются в переключателе с честным статусом недоступности: у CommandCode нет официального API лимитов (в документации — команда `/usage` в CLI), у личного плана ChatGPT тоже нет официального API (официальная страница Settings → Usage открывается пользователем в браузере). Плагин не опрашивает API-ключи OpenAI, `chatgpt-token-sharing` и legacy Codex OAuth и не читает `~/.codex/auth.json`.

## Тесты и ограничения

`npm test` запускает 30 детерминированных мок-тестов (включая white-only локальный сервис без резолва токенов и сети, честные вкладки недоступных провайдеров с точными официальными ссылками, статические guard-проверки на отсутствие серых эндпоинтов/файлов токенов/заголовков авторизации, переключатель и сохранение выбора, устаревшие данные и изоляцию сбоя RPC). Они не заменяют проверку на реальном API OpenCode Go и в живом окне Desktop. Долгая эксплуатация и живая гонка уведомлений между двумя окнами пока не подтверждены; дубли уведомлений между окнами защищены общим журналом `alertClaims` в Store и мок-тестом. Семантика нулевого бюджета (`limit: 0` при положительном `spent`) не подтверждена — интерфейс показывает исходные суммы и `—` / «процент не определяется» вместо 0%. Пороговые уведомления работают только для OpenCode Go; автоматические лимиты CommandCode/ChatGPT намеренно не показываются, потому что официального API для них нет.

## Участие, лицензия, благодарности

- Как помочь проекту и что нужно для PR — [CONTRIBUTING.md](CONTRIBUTING.md); [Code of Conduct](CODE_OF_CONDUCT.md); [SECURITY.md](SECURITY.md); чек-лист релиза — [PUBLISHING.md](PUBLISHING.md).
- Разработка велась с помощью ИИ: **DeepSeek V4.1 Flash 1214 (Max)** (`deepseek-v4.1-flash`, reasoning effort `max`) — см. [CREDITS.md](CREDITS.md).
- Лицензия: [MIT](LICENSE). Сопровождающий: [@sunpole](https://github.com/sunpole).
- В npm опубликована версия 1.0.4 (`latest`); 1.1.1 готовится к публикации.
- Версии: единственный источник — `package.json`; `npm run version:sync` обновляет `gui/plugin.toml` и ссылки в README, `npm test` проверяет согласованность (подробнее — в [CONTRIBUTING.md](CONTRIBUTING.md)).

---

## OpenCode plugins by sunpole

| Plugin | What it does |
|---|---|
| [Model Health](https://github.com/sunpole/opencode-model-health) | Live model health, prices and availability in an OpenCode Desktop side panel |
| [Go Usage Pin](https://github.com/sunpole/opencode-go-usage-pin) | Pinned OpenCode Go limits bar with honest connected-provider switcher and accurate alerts |
| [AB Lab](https://github.com/sunpole/opencode-ab-lab) | A/B test OpenCode optimization plugins on your real projects |
| [Prompt Fixer](https://github.com/sunpole/opencode-prompt-fixer) | Proofreads Russian prompts — typos, keyboard layout, punctuation — before sending |

**Contacts:** GitHub Issues in this repository · Telegram [@SunPole](https://t.me/SunPole) · Maintainer [@sunpole](https://github.com/sunpole) · [Plugin standard](docs/PLUGIN_STANDARD.md)
