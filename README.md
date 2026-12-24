# Go Usage Pin

[![npm](https://img.shields.io/npm/v/opencode-go-usage-pin.svg)](https://www.npmjs.com/package/opencode-go-usage-pin) [![license: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE) [![tests](https://img.shields.io/badge/tests-30%2F30-brightgreen)](PUBLISHING.md) [![Telegram](https://img.shields.io/badge/Telegram-@SunPole-26A5E4?logo=telegram&logoColor=white)](https://t.me/SunPole)

**An unofficial GUI + server plugin for the OpenCode Desktop shell** — keeps OpenCode Go usage limits visible in a pinned top bar and adds a switcher for other connected providers that report limits (CommandCode, ChatGPT via legacy Codex OAuth). GUI plugin contract `1.22`, developed against OpenCode Desktop 2.6.6 and OpenCode server 2.6.7. OpenCode Desktop itself is developed by the OpenCode team ([opencode.ai](https://opencode.ai)); this plugin is not affiliated with or endorsed by it.

**Status:** public repository, version 1.1.0, MIT License. npm publication: 1.0.4 is the current published release (`latest`); 1.1.0 is prepared and pending publication. Automated tests: 30/30 pass (`npm test`). The plugin is installed in the maintainer's OpenCode profile; real-world stability observation (24–48 hours) and a live two-window Desktop race are still pending, while cross-window duplicate alerts are guarded by a shared Store claim ledger and a mock test. Provider switcher endpoints for CommandCode and ChatGPT are unofficial and covered by deterministic network mocks; live verification in a real Desktop window is still pending. OpenAI's current **Sign in with ChatGPT** method (`chatgpt-token-sharing`) does not expose usage limits — OpenAI rejects the usage endpoint for that token, so the plugin hides the ChatGPT tab and shows meters only for legacy Codex OAuth sign-ins that report limits.

## Why use it

- Keep 5-hour, weekly and monthly OpenCode Go usage limits visible in a pinned bar — no dashboard switching.
- Switch the bar between connected providers that expose their own limits: OpenCode Go, CommandCode and ChatGPT (legacy Codex OAuth) — one compact switcher, the choice is remembered; providers that do not report limits are not shown.
- Get accurate 10% threshold alerts for OpenCode Go without false reset/jitter duplicates; history is tracked per workspace (A→B→A keeps A's state).
- Safe Console button: only `https://` links on `opencode.ai` (including subdomains) are opened.

![Go Usage Pin pinned usage limits bar in OpenCode Desktop 2.6.6](https://raw.githubusercontent.com/sunpole/opencode-go-usage-pin/main/docs/assets/go-usage-pin-dark.png)

*Go Usage Pin in OpenCode Desktop 2.6.6 (dark theme).*

## Quick start

### 1. Install from npm or GitHub

Requires OpenCode Desktop 2.6.6+ and its bundled CLI (`opencode` 2.6.6+), an OpenCode Go account, and an active connection to the OpenCode server:

```sh
opencode plugin add opencode-go-usage-pin@1.1.0     # from npm (pending 1.1.0 publication; npm latest is 1.0.4)
opencode plugin add github:sunpole/opencode-go-usage-pin   # or directly from GitHub
```

Pin a GitHub release: `opencode plugin add github:sunpole/opencode-go-usage-pin#v1.1.0`.

OpenCode Desktop may ask you to approve the plugin. Review the requested capabilities before enabling it; the GUI part declares `server-rpc` to call its own server part for provider limits (no privileged manifest capabilities). Manage or reload it under **Settings → Extensions → Plugins**.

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

The script copies the plugin package (GUI + server/RPC parts) to `~/.config/opencode/plugins/go-usage-pin` (`%USERPROFILE%\.config\opencode\plugins\go-usage-pin` on Windows), where OpenCode Desktop discovers it automatically. Remove it with `-Uninstall` (PowerShell) or `--uninstall` (sh). For the extra CommandCode/ChatGPT limits the server part must be loaded: install through npm/GitHub, or add the installed folder path to `plugins` in `opencode.jsonc`.

### 3. Try without installing

```sh
opencode-desktop --plugin-dir ./gui
```

## Features

- Pinned rolling 5-hour, weekly, and monthly usage meters, plus the selected OpenCode Console budget.
- Provider switcher (tabs in the bar and details dialog) for connected providers that report limits: OpenCode Go, CommandCode (5-hour / weekly / derived monthly) and ChatGPT via legacy Codex OAuth (5-hour / weekly). The selection is saved in the global `selectedProvider` store and falls back when a provider is removed or has no data. OpenAI API keys do not report subscription limits and are skipped; the current **Sign in with ChatGPT** method (`chatgpt-token-sharing`) is also marked unavailable by OpenAI's usage endpoint and is not shown (see Requirements).
- The server part reads active OpenCode connections (`ctx.integration.connection.active/resolve`) and sends tokens only to the official provider hosts with redirects refused; tokens are never logged, returned to the GUI or put into stored data. Errors are mapped to short safe strings.
- Refresh, details, hide/restore, and the `/golimits` command.
- Toast and system notifications at each 10% threshold, plus a single notification when the server reports `limited: true` (including the first launch if the limit is already exhausted). Threshold notifications currently apply to OpenCode Go only; the details dialog states this for other providers.
- Per-workspace notification history (A → B → A keeps the alert state of A); weekly/monthly period resets rebaseline silently.
- The Open Console button opens only `https` links on `opencode.ai` (including subdomains).
- Russian and English UI strings.
- Adaptive polling and stale-data/error handling; provider data keeps the last good values on refresh errors.
- No new settings format: existing `visible`, `alertsEnabled`, and `alerts` stores are retained (legacy single-workspace `alerts` state is migrated automatically); `selectedProvider` is added.

## Requirements

- OpenCode Desktop with GUI plugin contract `1.22` (developed against Desktop 2.6.6) and its server part (RPC contract on OpenCode 2.6.7; GUI capability `server-rpc`).
- An OpenCode Go account and an active connection to the OpenCode server for the Go meters; the plugin reads `/api/experimental/usage/limits`; this endpoint is experimental and may change.
- For the extra providers: an active OpenCode connection for `commandcode` (API key, optionally organization-scoped) and/or `openai` (ChatGPT). CommandCode endpoints (`/alpha/whoami`, `/alpha/billing/credits`, `/alpha/usage/summary`) and the ChatGPT usage endpoint (`https://chatgpt.com/backend-api/wham/usage`) are unofficial and may change without notice.
- ChatGPT limits are read only for legacy Codex OAuth sign-ins (`chatgpt-browser` / `chatgpt-headless`) whose credential carries a ChatGPT account id. The current **Sign in with ChatGPT** (`chatgpt-token-sharing`) token is admitted only on the Responses route: OpenAI answers `401 rejected_by_access_enforcement / no_matching_rule` on `wham/usage` and publishes no usage endpoint for that sign-in, so the plugin marks it `unavailable` without sending a request and hides the ChatGPT tab. OpenAI API keys likewise have no subscription quota; reconnect with a legacy Codex OAuth method if you need ChatGPT limits shown.

## Use

- The limits bar appears at the top of the OpenCode Desktop window. When more than one provider reports limits, a tab switcher appears in the bar; click a provider tab to switch. When only one provider is available, the bar keeps the single compact label.
- Click a meter or the label to open details; use the tabs in details to switch provider as well, and the refresh button for an immediate update of all providers.
- Alerts are enabled by default. The existing `alertsEnabled` store remains compatible; this release does not add a settings page.

## Development and tests

The package keeps the GUI part as a plain CommonJS window entrypoint (`gui/init.js`) and adds an ESM server part (`src/server.mjs`), RPC contract (`src/rpc.mjs`) and pure provider adapters (`src/provider-limits.mjs`). To run the deterministic mock suite:

```sh
npm test
```

The 30 tests cover parsing and validation, threshold notifications, reset behavior, changing `resetsAt`, weekly/monthly period resets, `limited: true` including the first run, single-flight requests, disposal, adaptive polling, workspace history (A → B → A), restart-state compatibility, the Console URL allowlist, percent rounding, SDK pinning, presentation data, the static GUI `pad` guard, zero-limit budget presentation, shared alert claims across two windows, OpenAI/ChatGPT window classification and credential helpers, CommandCode org scoping and derived monthly window, server service caching/secret safety/error mapping (including `chatgpt-token-sharing` refusal without a request and access-enforcement 401), the GUI provider switcher with Store persistence and fallback, stale provider data and RPC-failure isolation, and package exports/`server-rpc`/module syntax. They do not replace testing against the live APIs or a live Desktop window.

Versioning: `package.json` is the single source of truth. After adding a `CHANGELOG.md` section and changing `version`, run `npm run version:sync` — it updates `gui/plugin.toml` and the version references in this README. `npm test` runs `npm run version:check` first and fails if `package.json`, `gui/plugin.toml`, `CHANGELOG.md`, and `README.md` disagree; `prepublishOnly` runs `npm test` before `npm publish`.

## Known validation limits

- The real OpenCode Go API has only been sampled during development; 24–48 hours of ordinary use is still needed before calling this stable.
- Provider adapters for CommandCode and ChatGPT are based on documented-by-community unofficial endpoints and deterministic mocks; live verification in a Desktop window is still pending (do not treat provider totals as guaranteed). In this maintainer's profile, CommandCode returns live data (5h/weekly/monthly), while ChatGPT connected via **Sign in with ChatGPT** (`chatgpt-token-sharing`) returns `unavailable` — that sign-in has no usage endpoint OpenAI accepts, so only legacy Codex OAuth sign-ins can show ChatGPT meters.
- Toast and system notifications are guarded by a shared Store claim ledger (`alertClaims`) and a two-window mock test; a live simultaneous race in OpenCode Desktop has not been verified yet. Threshold alerts only support OpenCode Go in 1.1.0.
- Semantics of a zero-limit budget (`limit: 0` with positive `spent`) have not been confirmed against the live API; the UI shows the raw amounts and an unknown percentage (`—`) instead of 0%.
- The OpenCode usage endpoint and the provider-specific CommandCode/ChatGPT endpoints are experimental/undocumented and may change.

## Contributing, credits, license

- **Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md); bug reports and feature ideas are welcome via GitHub Issues. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- **AI-assisted development:** this plugin was developed with the help of **DeepSeek V4.1 Flash 1214 (Max)** (`deepseek-v4.1-flash`, reasoning effort `max`). See [CREDITS.md](CREDITS.md).
- **License:** [MIT](LICENSE). Maintainer: [@sunpole](https://github.com/sunpole).
- **Security:** see [SECURITY.md](SECURITY.md). Release checklist: [PUBLISHING.md](PUBLISHING.md).

---

# Go Usage Pin (русский)

Небольшой GUI + серверный плагин для оболочки **OpenCode Desktop**: закреплённая верхняя панель лимитов OpenCode Go с переключателем подключённых провайдеров, которые отдают лимиты (CommandCode, ChatGPT по legacy Codex OAuth). OpenCode Desktop развивает команда OpenCode ([opencode.ai](https://opencode.ai)); это неофициальный общественный плагин, не связанный с командой OpenCode и не одобренный ею.

**Состояние:** публичный репозиторий, версия 1.1.0, лицензия MIT. В npm опубликована версия 1.0.4 (`latest`); 1.1.0 готовится к публикации. Автотесты: 30/30 проходят (`npm test`). Плагин установлен в профиль сопровождающего; ещё не подтверждены 24–48 часов обычной эксплуатации и живая гонка двух окон OpenCode Desktop, при этом дубли уведомлений между окнами защищены общим журналом claim-меток в Store и мок-тестом. Адаптеры CommandCode и ChatGPT основаны на неофициальных API и проверены детерминированными моками; живая проверка в окне Desktop ещё впереди. Текущий вход **Sign in with ChatGPT** (`chatgpt-token-sharing`) не отдаёт лимиты: OpenAI отклоняет запрос к usage-эндпоинту для такого токена, поэтому вкладка ChatGPT скрывается; лимиты ChatGPT показываются только для legacy Codex OAuth.

## Быстрая установка

**Из npm (рекомендуется, нужен CLI OpenCode 2.6.6+):**

```sh
opencode plugin add opencode-go-usage-pin@1.1.0
```

> 1.1.0 готовится к публикации; в npm `latest` пока 1.0.4.

**Из GitHub (нужен CLI OpenCode 2.6.6+):**

```sh
opencode plugin add github:sunpole/opencode-go-usage-pin
```

Закрепить версию: `opencode plugin add github:sunpole/opencode-go-usage-pin#v1.1.0`.

**Локально (любой OpenCode Desktop 2.6.x):** склонируйте репозиторий и запустите `./scripts/install.ps1` (Windows) или `sh scripts/install.sh` (macOS/Linux). Скрипт копирует пакет плагина (GUI + серверная/RPC часть) в `~/.config/opencode/plugins/go-usage-pin`, откуда OpenCode Desktop подхватывает его автоматически. Удаление: `-Uninstall` / `--uninstall`. Для лимитов CommandCode/ChatGPT серверная часть должна быть загружена: ставьте плагин из npm/GitHub или добавьте путь установленной папки в `plugins` в `opencode.jsonc`.

**Разовый запуск без установки:** `opencode-desktop --plugin-dir ./gui` (работают только лимиты OpenCode Go; для переключателя нужна серверная часть пакета).

Если `opencode plugin add` пишет «Plugin package has no server, GUI, or TUI entrypoint», значит CLI старее 2.6.6 — используйте CLI из комплекта OpenCode Desktop 2.6.6+ (в Windows: `%LOCALAPPDATA%\Programs\ai.opencode.desktop\opencode-cli.exe`) или локальный скрипт. Плагин может запросить подтверждение в OpenCode. Проверяйте разрешения перед включением. Перезагрузить или отключить его можно в **Settings → Extensions → Plugins**.

## Возможности

- Скользящий лимит за 5 часов, недельный и месячный лимиты, выбранный бюджет OpenCode Console.
- Переключатель провайдеров (вкладки в панели и окне подробностей) для подключённых провайдеров, которые отдают лимиты: OpenCode Go, CommandCode (5 ч / неделя / производное месячное окно) и ChatGPT по legacy Codex OAuth (5 ч / неделя). Выбор хранится в глобальном Store `selectedProvider` и автоматически откатывается, если провайдер пропал. Провайдеры без лимитов скрываются: OpenAI API-ключ и текущий вход **Sign in with ChatGPT** (`chatgpt-token-sharing`) не показываются, потому что OpenAI не отдаёт для них лимиты.
- Серверная часть читает активные подключения OpenCode (`ctx.integration.connection.active/resolve`) и отправляет токены только на официальные хосты с запретом редиректов; токены не пишутся в логи, не возвращаются в GUI и не сохраняются. GUI запрашивает разрешение `server-rpc`.
- Обновление, окно подробностей, скрытие/возврат панели и команда `/golimits`.
- Уведомления на порогах 10% и одно уведомление при `limited: true` (в том числе при первом запуске, если лимит уже исчерпан). Пороговые уведомления пока поддерживаются только для OpenCode Go — в подробностях других провайдеров это явно указано.
- История уведомлений отдельно по каждому workspace (A → B → A сохраняет состояние A); новый период недельного/месячного лимита тихо перебазирует порог.
- Кнопка «Открыть Console» открывает только `https`-ссылки домена `opencode.ai` (включая поддомены); она показывается только для OpenCode Go.
- Интерфейс на русском и английском.
- Адаптивный опрос и сохранение последних корректных данных при ошибках (в том числе по каждому провайдеру отдельно).
- Совместимость с существующими хранилищами `visible`, `alertsEnabled` и `alerts` (старый одиночный формат `alerts` мигрирует автоматически); добавлено хранилище `selectedProvider`.

## Требования

Нужны OpenCode Desktop с GUI-контрактом плагинов `1.22` (разработано на Desktop 2.6.6) и серверная часть OpenCode (RPC проверен на 2.6.7; GUI использует разрешение `server-rpc`), подключение к серверу OpenCode и активный аккаунт OpenCode Go. Плагин запрашивает `/api/experimental/usage/limits`; API помечен как экспериментальный. Для дополнительных провайдеров нужно активное подключение OpenCode `commandcode` (API-ключ, при необходимости с организацией) и/или `openai` (ChatGPT). Эндпоинты CommandCode (`/alpha/whoami`, `/alpha/billing/credits`, `/alpha/usage/summary`) и ChatGPT (`chatgpt.com/backend-api/wham/usage`) неофициальные и могут измениться. Лимиты ChatGPT читаются только для legacy Codex OAuth (`chatgpt-browser` / `chatgpt-headless`) с идентификатором аккаунта; вход `chatgpt-token-sharing` получает от usage-эндпоинта `401 rejected_by_access_enforcement / no_matching_rule`, помечается `unavailable` без запроса и не показывается (для лимитов ChatGPT переподключитесь legacy-методом Codex OAuth).

## Тесты и ограничения

`npm test` запускает 30 детерминированных мок-тестов (включая разбор ответов OpenAI/ChatGPT и CommandCode, сервис лимитов с моками подключений и HTTP, переключатель и сохранение выбора, устаревшие данные и изоляцию сбоя RPC). Они не заменяют проверку на реальных ответах API и в живом окне Desktop. Долгая эксплуатация и живая гонка уведомлений между двумя окнами пока не подтверждены; дубли уведомлений между окнами защищены общим журналом `alertClaims` в Store и мок-тестом. Семантика нулевого бюджета (`limit: 0` при положительном `spent`) не подтверждена — интерфейс показывает исходные суммы и `—` / «процент не определяется» вместо 0%. Пороговые уведомления работают только для OpenCode Go; лимиты CommandCode/ChatGPT — по неофициальным эндпоинтам.

## Участие, лицензия, благодарности

- Как помочь проекту и что нужно для PR — [CONTRIBUTING.md](CONTRIBUTING.md); [Code of Conduct](CODE_OF_CONDUCT.md); [SECURITY.md](SECURITY.md); чек-лист релиза — [PUBLISHING.md](PUBLISHING.md).
- Разработка велась с помощью ИИ: **DeepSeek V4.1 Flash 1214 (Max)** (`deepseek-v4.1-flash`, reasoning effort `max`) — см. [CREDITS.md](CREDITS.md).
- Лицензия: [MIT](LICENSE). Сопровождающий: [@sunpole](https://github.com/sunpole).
- В npm опубликована версия 1.0.4 (`latest`); 1.1.0 готовится к публикации.
- Версии: единственный источник — `package.json`; `npm run version:sync` обновляет `gui/plugin.toml` и ссылки в README, `npm test` проверяет согласованность (подробнее — в [CONTRIBUTING.md](CONTRIBUTING.md)).

---

## OpenCode plugins by sunpole

| Plugin | What it does |
|---|---|
| [Model Health](https://github.com/sunpole/opencode-model-health) | Live model health, prices and availability in an OpenCode Desktop side panel |
| [Go Usage Pin](https://github.com/sunpole/opencode-go-usage-pin) | Pinned provider limits bar (OpenCode Go / CommandCode / ChatGPT) with accurate alerts |
| [AB Lab](https://github.com/sunpole/opencode-ab-lab) | A/B test OpenCode optimization plugins on your real projects |
| [Prompt Fixer](https://github.com/sunpole/opencode-prompt-fixer) | Proofreads Russian prompts — typos, keyboard layout, punctuation — before sending |

**Contacts:** GitHub Issues in this repository · Telegram [@SunPole](https://t.me/SunPole) · Maintainer [@sunpole](https://github.com/sunpole) · [Plugin standard](docs/PLUGIN_STANDARD.md)
