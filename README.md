# Go Usage Pin

[![npm](https://img.shields.io/npm/v/opencode-go-usage-pin.svg)](https://www.npmjs.com/package/opencode-go-usage-pin) [![license: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE) [![tests](https://img.shields.io/badge/tests-30%2F30-brightgreen)](PUBLISHING.md) [![Telegram](https://img.shields.io/badge/Telegram-@SunPole-26A5E4?logo=telegram&logoColor=white)](https://t.me/SunPole)

**An unofficial GUI + server plugin for the OpenCode Desktop shell** — keeps OpenCode Go usage limits visible in a pinned top bar and adds a provider switcher: **OpenCode Go** (5-hour / weekly / monthly), **CommandCode** (5-hour / weekly / monthly) and **ChatGPT** (5-hour / weekly). GUI plugin contract `1.22`, developed against OpenCode Desktop 2.6.6 and OpenCode server 2.6.7. OpenCode Desktop itself is developed by the OpenCode team ([opencode.ai](https://opencode.ai)); this plugin is not affiliated with or endorsed by it.

**Status:** public repository, version 1.1.2, MIT License. npm publication: 1.1.1 is the current published release (`latest`, published 2026-12-24); 1.1.2 is prepared and pending publication. Automated tests: 30/30 pass (`npm test`). The plugin is installed in the maintainer's OpenCode profile; real-world stability observation (24–48 hours), a live two-window Desktop race and live Desktop GUI acceptance of 1.1.2 are still pending, while cross-window duplicate alerts are guarded by a shared Store claim ledger and a mock test.

## Why use it

- Keep OpenCode Go 5-hour, weekly and monthly usage limits visible in a pinned bar — no dashboard switching.
- Switch the bar between three providers: OpenCode Go (OpenCode server endpoint), CommandCode (its CLI billing API with your active CommandCode key) and ChatGPT (through the locally installed official Codex CLI app-server). The choice is remembered per profile in `selectedProvider`.
- Honest failure states: if a provider is unavailable, the plugin says so instead of guessing numbers, and offers the official ChatGPT → Settings → Usage page or CommandCode docs.
- Accurate 10% threshold alerts for OpenCode Go without false reset/jitter duplicates; history is tracked per workspace (A→B→A keeps A's state). Safe Console button opens only `https://` links on `opencode.ai`.

![Go Usage Pin pinned usage limits bar in OpenCode Desktop 2.6.6](https://raw.githubusercontent.com/sunpole/opencode-go-usage-pin/main/docs/assets/go-usage-pin-dark.png)

*Go Usage Pin in OpenCode Desktop 2.6.6 (dark theme).*

## Quick start

### 1. Install from npm or GitHub

Requires OpenCode Desktop 2.6.6+ and its bundled CLI (`opencode` 2.6.6+), an OpenCode Go account, and an active connection to the OpenCode server:

```sh
opencode plugin add opencode-go-usage-pin@1.1.2     # 1.1.2 pending publication; npm latest is 1.1.1
opencode plugin add github:sunpole/opencode-go-usage-pin   # or directly from GitHub
```

Pin a GitHub release: `opencode plugin add github:sunpole/opencode-go-usage-pin#v1.1.2`.

OpenCode Desktop may ask you to approve the plugin. Review the requested capabilities before enabling it; the GUI part declares `server-rpc` to call its own server part for provider limits. Manage or reload it under **Settings → Extensions → Plugins**.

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

The script copies the plugin package (GUI + server/RPC parts) to `~/.config/opencode/plugins/go-usage-pin` (`%USERPROFILE%\.config\opencode\plugins\go-usage-pin` on Windows), where OpenCode Desktop discovers it automatically. Remove it with `-Uninstall` (PowerShell) or `--uninstall` (sh). For the server part (provider switcher), install through npm/GitHub or add the installed folder path to `plugins` in `opencode.jsonc`.

### 3. Try without installing

```sh
opencode-desktop --plugin-dir ./gui
```

## Features

- Pinned rolling 5-hour, weekly and monthly OpenCode Go usage meters, plus the selected OpenCode Console budget.
- Provider switcher (tabs in the bar and details dialog):
  - **OpenCode Go** — from OpenCode's own `/api/experimental/usage/limits`.
  - **CommandCode** — 5-hour and weekly windows from `/alpha/billing/credits` (plus the monthly window derived from credits and `/alpha/usage/summary`), using the active OpenCode `commandcode` key; organization accounts are scoped via `/alpha/whoami?limits=1`.
  - **ChatGPT** — 5-hour and weekly windows read from the locally installed official **Codex CLI app-server** (`codex app-server --listen stdio://`, JSON-RPC `account/rateLimits/read`). The plugin does not read `~/.codex/auth.json` and does not call ChatGPT backend URLs directly; the official CLI handles its own login/refresh. It works even when the OpenCode OpenAI connection is `Sign in with ChatGPT` (`chatgpt-token-sharing`). Optional override: `GO_USAGE_PIN_CODEX_BIN`.
  - The selection is saved in `selectedProvider` and falls back when a provider disappears. A provider without usable data shows an honest “limits unavailable right now” status with buttons to the official ChatGPT Settings → Usage page (`https://chatgpt.com/settings/usage`) or CommandCode docs; no numeric limits are fabricated.
- Server part (`src/provider-limits.mjs`): resolves only the CommandCode key through OpenCode's `ctx.integration.connection.resolve` and sends it only to `https://api.commandcode.ai/alpha/...` with redirects refused; OpenAI credentials are never resolved or read by the plugin. Tokens are never logged, returned to the GUI or stored. Errors map to short safe strings.
- Refresh, details, hide/restore, and the `/golimits` command.
- Toast and system notifications at each 10% threshold, plus one notification when the server reports `limited: true` (including first launch if already exhausted). Threshold notifications currently apply to OpenCode Go only.
- Per-workspace notification history (A → B → A keeps A's state); weekly/monthly period resets rebaseline silently.
- The Console button opens only `https` links on `opencode.ai` (including subdomains); official provider buttons open only exact hardcoded URLs.
- Russian and English UI strings; long explanations wrap inside the details dialog.
- Adaptive polling and stale-data/error handling; the last good data of a provider stays visible if a refresh fails.
- Existing stores `visible`, `alertsEnabled`, `alerts` stay compatible (legacy single-workspace `alerts` state migrates automatically); `selectedProvider` is added.

## Requirements

- OpenCode Desktop with GUI plugin contract `1.22` (developed against Desktop 2.6.6) and its server part (RPC contract on OpenCode 2.6.7; GUI capability `server-rpc`).
- An OpenCode Go account and an active connection to the OpenCode server for the Go meters; the plugin reads `/api/experimental/usage/limits`; this endpoint is experimental and may change.
- CommandCode: an active OpenCode `commandcode` connection with an API key. The `/alpha/whoami`, `/alpha/billing/credits` and `/alpha/usage/summary` endpoints are the CLI billing API (not the documented public Provider API; the official docs show limits via `/usage` in the CLI). They are internal/unofficial and may change; requests use your own key.
- ChatGPT: `@openai/codex` installed and logged in (`codex login`; verified with 0.175.0). The plugin spawns the official CLI's app-server and asks it for `account/rateLimits/read`; it never reads Codex token files and never touches `chatgpt-token-sharing` tokens. The displayed limits correspond to the account signed into Codex CLI (make sure it is the same ChatGPT account you expect).
- No official API exists for personal ChatGPT plan limits or CommandCode billing; these adapters rely on the providers' CLI contracts and should be treated as best-effort.

## Use

- The limits bar appears at the top of the OpenCode Desktop window. With more than one provider it shows a tab switcher (OpenCode Go / CommandCode / ChatGPT); click a tab to switch. With a single provider the bar keeps the compact label.
- Click a meter or label to open details; tabs in details switch provider too; Refresh requests fresh limits from all providers. For unavailable providers details explains why and offers the official page button.
- Alerts are enabled by default; no settings page is added.

## Development and tests

The package keeps the GUI part as a plain CommonJS window entrypoint (`gui/init.js`) and adds an ESM server part (`src/server.mjs`), RPC contract (`src/rpc.mjs`) and provider adapters (`src/provider-limits.mjs`). To run the deterministic mock suite:

```sh
npm test
```

The 30 tests cover parsing and validation, threshold notifications, reset behavior, changing `resetsAt`, weekly/monthly period resets, `limited: true` including the first run, single-flight requests, disposal, adaptive polling, workspace history (A → B → A), restart-state compatibility, the Console URL allowlist, percent rounding, SDK pinning, presentation data, static GUI `pad` guard, zero-limit budget presentation, shared alert claims across two windows, Codex CLI rate-limit payload parsing, the combined CommandCode CLI API + mocked Codex CLI service (cache, redirect refusal, secret safety, no OpenAI credential resolution), honest unavailable-provider tabs with wrap/full-width assertions and exact official links, provider-source guards (no ChatGPT backend URLs/token-file reads in plugin code), the GUI provider switcher with Store persistence/stale data/RPC-failure isolation, and package exports/`server-rpc`/module syntax. They do not replace live API or Desktop checks.

Versioning: `package.json` is the single source of truth. After adding a `CHANGELOG.md` section and changing `version`, run `npm run version:sync` — it updates `gui/plugin.toml` and the version references in this README. `npm test` runs `npm run version:check` first and fails if `package.json`, `gui/plugin.toml`, `CHANGELOG.md`, and `README.md` disagree; `prepublishOnly` runs `npm test` before `npm publish`.

## Known validation limits

- The real OpenCode Go API has only been sampled during development; 24–48 hours of ordinary use are still needed before calling this stable.
- CommandCode limits use its internal CLI billing API (`/alpha/...`), which is undocumented and may change; the official docs expose only `/usage` in the CLI. ChatGPT limits use the official Codex CLI app-server (experimental in Codex CLI 0.175.0); no `~/.codex/auth.json` is read and no direct ChatGPT usage endpoint is called. If Codex CLI is missing/logged out, ChatGPT shows the honest unavailable state with the official Settings → Usage link.
- Live check on 2026-12-24 against an isolated OpenCode 2.6.7 server: CommandCode returned `ok` (5h/weekly/monthly), ChatGPT returned `ok` from Codex CLI (5h/weekly); OpenCode Go endpoint returns data through the existing GUI path. Live Desktop GUI acceptance of 1.1.2 is still pending.
- Toast and system notifications are guarded by a shared Store claim ledger (`alertClaims`) and a two-window mock test; a live simultaneous race in OpenCode Desktop has not been verified yet. Threshold alerts only support OpenCode Go in 1.1.2.
- Semantics of a zero-limit budget (`limit: 0` with positive `spent`) have not been confirmed against the live API; the UI shows raw amounts and an unknown percentage (`—`) instead of 0%.
- The OpenCode usage endpoint is experimental and may change.

## Contributing, credits, license

- **Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md); bug reports and feature ideas are welcome via GitHub Issues. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- **AI-assisted development:** this plugin was developed with the help of **DeepSeek V4.1 Flash 1214 (Max)** (`deepseek-v4.1-flash`, reasoning effort `max`). See [CREDITS.md](CREDITS.md).
- **License:** [MIT](LICENSE). Maintainer: [@sunpole](https://github.com/sunpole).
- **Security:** see [SECURITY.md](SECURITY.md). Release checklist: [PUBLISHING.md](PUBLISHING.md).

---

# Go Usage Pin (русский)

Небольшой GUI + серверный плагин для оболочки **OpenCode Desktop**: закреплённая верхняя панель лимитов OpenCode Go с переключателем провайдеров: **OpenCode Go** (5 ч / неделя / месяц), **CommandCode** (5 ч / неделя / месяц) и **ChatGPT** (5 ч / неделя). GUI-контракт `1.22`, разработано на OpenCode Desktop 2.6.6 и сервере OpenCode 2.6.7. OpenCode Desktop развивает команда OpenCode ([opencode.ai](https://opencode.ai)); это неофициальный общественный плагин, не связанный с командой OpenCode и не одобренный ею.

**Состояние:** публичный репозиторий, версия 1.1.2, лицензия MIT. В npm опубликована версия 1.1.1 (`latest`, 24.12.2026); 1.1.2 готовится к публикации. Автотесты: 30/30 проходят (`npm test`). Плагин установлен в профиль сопровождающего; ещё не подтверждены 24–48 часов обычной эксплуатации, живая гонка двух окон и живая приёмка GUI 1.1.2 в Desktop.

## Быстрая установка

**Из npm (рекомендуется, нужен CLI OpenCode 2.6.6+):**

```sh
opencode plugin add opencode-go-usage-pin@1.1.2
```

> 1.1.2 готовится к публикации; в npm `latest` пока 1.1.1.

**Из GitHub (нужен CLI OpenCode 2.6.6+):**

```sh
opencode plugin add github:sunpole/opencode-go-usage-pin
```

Закрепить версию: `opencode plugin add github:sunpole/opencode-go-usage-pin#v1.1.2`.

**Локально (любой OpenCode Desktop 2.6.x):** склонируйте репозиторий и запустите `./scripts/install.ps1` (Windows) или `sh scripts/install.sh` (macOS/Linux). Скрипт копирует пакет плагина (GUI + серверная/RPC часть) в `~/.config/opencode/plugins/go-usage-pin`, откуда OpenCode Desktop подхватывает его автоматически. Удаление: `-Uninstall` / `--uninstall`. Для серверной части (переключателя) ставьте пакет из npm/GitHub или добавьте путь установленной папки в `plugins` в `opencode.jsonc`.

**Разовый запуск без установки:** `opencode-desktop --plugin-dir ./gui` (работают только лимиты OpenCode Go; для переключателя нужна серверная часть пакета).

Если `opencode plugin add` пишет «Plugin package has no server, GUI, or TUI entrypoint», значит CLI старее 2.6.6 — используйте CLI из комплекта OpenCode Desktop 2.6.6+ (в Windows: `%LOCALAPPDATA%\Programs\ai.opencode.desktop\opencode-cli.exe`) или локальный скрипт. Плагин может запросить подтверждение в OpenCode. Проверяйте разрешения перед включением. Перезагрузить или отключить его можно в **Settings → Extensions → Plugins**.

## Возможности

- Скользящий лимит за 5 часов, недельный и месячный лимиты OpenCode Go и выбранный бюджет OpenCode Console.
- Переключатель провайдеров (вкладки в панели и окне подробностей):
  - **OpenCode Go** — через собственный серверный эндпоинт OpenCode `/api/experimental/usage/limits`.
  - **CommandCode** — 5-часовое и недельное окна из `/alpha/billing/credits`, месячное — из кредитов и `/alpha/usage/summary`, с активным ключом CommandCode из OpenCode; организации учитываются через `/alpha/whoami?limits=1`.
  - **ChatGPT** — 5-часовое и недельное окна через локально установленный официальный **Codex CLI app-server** (`codex app-server --listen stdio://`, JSON-RPC `account/rateLimits/read`). Плагин не читает `~/.codex/auth.json` и не обращается к ChatGPT backend URL напрямую; входом/обновлением токена занимается сам Codex CLI. Работает даже при входе OpenCode `Sign in with ChatGPT` (`chatgpt-token-sharing`). Необязательный override: `GO_USAGE_PIN_CODEX_BIN`.
  - Выбор хранится в `selectedProvider` и откатывается при исчезновении провайдера. Если у провайдера нет данных, показывается честный статус «Лимиты сейчас недоступны» и кнопки официальной страницы ChatGPT Settings → Usage (`https://chatgpt.com/settings/usage`) или документации CommandCode; числа не выдумываются.
- Серверная часть резолвит только ключ CommandCode через `ctx.integration.connection.resolve` и отправляет его только на `https://api.commandcode.ai/alpha/...` с запретом редиректов; учётные данные OpenAI плагин не резолвит и не читает. Токены не логируются, не возвращаются в GUI и не сохраняются.
- Обновление, окно подробностей, скрытие/возврат панели и команда `/golimits`; длинные пояснения переносятся по строкам.
- Уведомления на порогах 10% и одно уведомление при `limited: true` (включая первый запуск, если лимит уже исчерпан). Пороговые уведомления пока только для OpenCode Go.
- История уведомлений отдельно по каждому workspace (A → B → A сохраняет состояние A); новый период недельного/месячного лимита тихо перебазирует порог.
- Кнопка «Открыть Console» — только `https`-ссылки домена `opencode.ai`; кнопки провайдеров — только точные официальные URL.
- Интерфейс на русском и английском; адаптивный опрос и сохранение последних корректных данных при ошибках.
- Совместимость с хранилищами `visible`, `alertsEnabled` и `alerts`; добавлено `selectedProvider`.

## Требования

OpenCode Desktop с GUI-контрактом `1.22` (Desktop 2.6.6) и серверная часть OpenCode (RPC проверен на 2.6.7; разрешение `server-rpc`). Для OpenCode Go — активный аккаунт и `/api/experimental/usage/limits` (экспериментальный). Для CommandCode — активное подключение OpenCode `commandcode` с API-ключом; `/alpha/...` — внутренний CLI-API (официальный публичный Provider API не содержит биллинга; в документации лимиты показываются командой `/usage` в CLI), поэтому он может измениться. Для ChatGPT — установленный и авторизованный `@openai/codex` (`codex login`, проверено на 0.175.0); плагин запускает официальный app-server и запрашивает `account/rateLimits/read`, лимиты относятся к аккаунту, в который выполнен вход в Codex CLI. Официального API лимитов личного плана ChatGPT и биллинга CommandCode нет — это best-effort адаптеры.

## Тесты и ограничения

`npm test` запускает 30 детерминированных мок-тестов (разбор ответа Codex CLI, CommandCode CLI-API + мок Codex CLI, кэш/безопасность/отсутствие резолва OpenAI, недоступные вкладки с переносом строк и точными официальными ссылками, guard исходников на отсутствие ChatGPT backend URL/чтения файлов токенов, переключатель и сохранение выбора, устаревшие данные и изоляция сбоя RPC). Они не заменяют живую проверку. 24.12.2026 на изолированном сервере OpenCode 2.6.7: CommandCode `ok` (5ч/неделя/месяц), ChatGPT `ok` через Codex CLI (5ч/неделя), OpenCode Go работает через существующий путь GUI. Живая приёмка GUI 1.1.2 в Desktop — UNKNOWN. Долгая эксплуатация и живая гонка окон не подтверждены; дубли уведомлений защищены журналом `alertClaims` и мок-тестом. Нулевой бюджет (`limit: 0` при положительном `spent`) — показывает суммы и `—` вместо 0%.

## Участие, лицензия, благодарности

- Как помочь проекту и что нужно для PR — [CONTRIBUTING.md](CONTRIBUTING.md); [Code of Conduct](CODE_OF_CONDUCT.md); [SECURITY.md](SECURITY.md); чек-лист релиза — [PUBLISHING.md](PUBLISHING.md).
- Разработка велась с помощью ИИ: **DeepSeek V4.1 Flash 1214 (Max)** (`deepseek-v4.1-flash`, reasoning effort `max`) — см. [CREDITS.md](CREDITS.md).
- Лицензия: [MIT](LICENSE). Сопровождающий: [@sunpole](https://github.com/sunpole).
- В npm опубликована версия 1.1.1 (`latest`, 24.12.2026); 1.1.2 готовится к публикации.
- Версии: единственный источник — `package.json`; `npm run version:sync` обновляет `gui/plugin.toml` и ссылки в README, `npm test` проверяет согласованность (подробнее — в [CONTRIBUTING.md](CONTRIBUTING.md)).

---

## OpenCode plugins by sunpole

| Plugin | What it does |
|---|---|
| [Model Health](https://github.com/sunpole/opencode-model-health) | Live model health, prices and availability in an OpenCode Desktop side panel |
| [Go Usage Pin](https://github.com/sunpole/opencode-go-usage-pin) | Pinned usage limits bar (OpenCode Go / CommandCode / ChatGPT) with accurate alerts |
| [AB Lab](https://github.com/sunpole/opencode-ab-lab) | A/B test OpenCode optimization plugins on your real projects |
| [Prompt Fixer](https://github.com/sunpole/opencode-prompt-fixer) | Proofreads Russian prompts — typos, keyboard layout, punctuation — before sending |

**Contacts:** GitHub Issues in this repository · Telegram [@SunPole](https://t.me/SunPole) · Maintainer [@sunpole](https://github.com/sunpole) · [Plugin standard](docs/PLUGIN_STANDARD.md)
