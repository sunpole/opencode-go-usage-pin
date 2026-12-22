# Go Usage Pin

[![npm](https://img.shields.io/npm/v/opencode-go-usage-pin.svg)](https://www.npmjs.com/package/opencode-go-usage-pin) [![license: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE) [![tests](https://img.shields.io/badge/tests-20%2F20-brightgreen)](PUBLISHING.md) [![Telegram](https://img.shields.io/badge/Telegram-@uNewsLog-26A5E4?logo=telegram&logoColor=white)](https://t.me/uNewsLog)

**An unofficial GUI plugin for the OpenCode Desktop shell** — keeps OpenCode Go usage limits visible in a pinned top bar (GUI plugin contract `1.22`, developed against OpenCode Desktop 2.6.6). OpenCode Desktop itself is developed by the OpenCode team ([opencode.ai](https://opencode.ai)); this plugin is not affiliated with or endorsed by it.

**Status:** public repository, version 1.0.4, MIT License. npm publication: 1.0.4 is the current published release (`latest`). Automated tests: 20/20 pass (`npm test`). The plugin is installed in the maintainer's OpenCode profile; real-world stability observation (24–48 hours) and duplicate-notification behavior across two simultaneous windows have not yet been confirmed.

## Why use it

- Keep 5-hour, weekly and monthly OpenCode Go usage limits visible in a pinned bar — no dashboard switching.
- Get accurate 10% threshold alerts without false reset/jitter duplicates; history is tracked per workspace (A→B→A keeps A's state).
- Safe Console button: only `https://` links on `opencode.ai` (including subdomains) are opened.

![Go Usage Pin pinned usage limits bar in OpenCode Desktop 2.6.6](https://raw.githubusercontent.com/sunpole/opencode-go-usage-pin/main/docs/assets/go-usage-pin-dark.png)

*Go Usage Pin in OpenCode Desktop 2.6.6 (dark theme).*

## Quick start

### 1. Install from npm or GitHub

Requires OpenCode Desktop 2.6.6+ and its bundled CLI (`opencode` 2.6.6+), an OpenCode Go account, and an active connection to the OpenCode server:

```sh
opencode plugin add opencode-go-usage-pin@1.0.4     # from npm (current release)
opencode plugin add github:sunpole/opencode-go-usage-pin   # or directly from GitHub
```

Pin a GitHub release: `opencode plugin add github:sunpole/opencode-go-usage-pin#v1.0.4`.

OpenCode Desktop may ask you to approve the plugin. Review the requested capabilities before enabling it; the plugin does not declare privileged capabilities in its manifest. Manage or reload it under **Settings → Extensions → Plugins**.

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

The script copies the plugin to `~/.config/opencode/plugins/go-usage-pin` (`%USERPROFILE%\.config\opencode\plugins\go-usage-pin` on Windows), where OpenCode Desktop discovers it automatically. Remove it with `-Uninstall` (PowerShell) or `--uninstall` (sh).

### 3. Try without installing

```sh
opencode-desktop --plugin-dir ./gui
```

## Features

- Pinned rolling 5-hour, weekly, and monthly usage meters, plus the selected OpenCode Console budget.
- Refresh, details, hide/restore, and the `/golimits` command.
- Toast and system notifications at each 10% threshold, plus a single notification when the server reports `limited: true` (including the first launch if the limit is already exhausted).
- Per-workspace notification history (A → B → A keeps the alert state of A); weekly/monthly period resets rebaseline silently.
- The Open Console button opens only `https` links on `opencode.ai` (including subdomains).
- Russian and English UI strings.
- Adaptive polling and stale-data/error handling.
- No new settings format: existing `visible`, `alertsEnabled`, and `alerts` stores are retained (legacy single-workspace `alerts` state is migrated automatically).

## Requirements

- OpenCode Desktop with GUI plugin contract `1.22` (developed against Desktop 2.6.6).
- An OpenCode Go account and an active connection to the OpenCode server.
- The plugin reads `/api/experimental/usage/limits`; this endpoint is experimental and may change.

## Use

- The limits bar appears at the top of the OpenCode Desktop window.
- Use `/golimits` to hide or restore the bar.
- Click a meter or the bar to open details; use the refresh button for an immediate update.
- Alerts are enabled by default. The existing `alertsEnabled` store remains compatible; this release does not add a settings page.

## Development and tests

The package keeps the plugin as a plain CommonJS GUI entrypoint. To run the deterministic mock suite:

```sh
npm test
```

The 20 tests cover parsing and validation, threshold notifications, reset behavior, changing `resetsAt`, weekly/monthly period resets, `limited: true` including the first run, single-flight requests, disposal, adaptive polling, workspace history (A → B → A), restart-state compatibility, the Console URL allowlist, percent rounding, SDK pinning, and presentation data. They do not replace testing against the live API.

Versioning: `package.json` is the single source of truth. After adding a `CHANGELOG.md` section and changing `version`, run `npm run version:sync` — it updates `gui/plugin.toml` and the version references in this README. `npm test` runs `npm run version:check` first and fails if `package.json`, `gui/plugin.toml`, `CHANGELOG.md`, and `README.md` disagree; `prepublishOnly` runs `npm test` before `npm publish`.

## Known validation limits

- The real API has only been sampled during development; 24–48 hours of ordinary use is still needed before calling this stable.
- Notification deduplication between two OpenCode windows is not guaranteed by the current shared Store and has not been verified under a simultaneous race.
- Semantics of a zero-limit budget (`limit: 0` with positive `spent`) have not been confirmed against the live API; the UI currently shows the raw amounts and 0%.
- The usage endpoint is experimental.

## Contributing, credits, license

- **Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md); bug reports and feature ideas are welcome via GitHub Issues. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- **AI-assisted development:** this plugin was developed with the help of **DeepSeek V4.1 Flash 1214 (Max)** (`deepseek-v4.1-flash`, reasoning effort `max`). See [CREDITS.md](CREDITS.md).
- **License:** [MIT](LICENSE). Maintainer: [@sunpole](https://github.com/sunpole).
- **Security:** see [SECURITY.md](SECURITY.md). Release checklist: [PUBLISHING.md](PUBLISHING.md).

---

# Go Usage Pin (русский)

Небольшой GUI-плагин для оболочки **OpenCode Desktop**: закреплённая верхняя панель лимитов OpenCode Go. OpenCode Desktop развивает команда OpenCode ([opencode.ai](https://opencode.ai)); это неофициальный общественный плагин, не связанный с командой OpenCode и не одобренный ею.

**Состояние:** публичный репозиторий, версия 1.0.4, лицензия MIT. В npm опубликована версия 1.0.4 (`latest`). Автотесты: 20/20 проходят (`npm test`). Плагин установлен в профиль сопровождающего; ещё не подтверждены 24–48 часов обычной эксплуатации и поведение уведомлений в двух одновременно открытых окнах.

## Быстрая установка

**Из npm (рекомендуется, нужен CLI OpenCode 2.6.6+):**

```sh
opencode plugin add opencode-go-usage-pin@1.0.4
```

> 1.0.4 опубликована в npm и является текущим `latest`.

**Из GitHub (нужен CLI OpenCode 2.6.6+):**

```sh
opencode plugin add github:sunpole/opencode-go-usage-pin
```

Закрепить версию: `opencode plugin add github:sunpole/opencode-go-usage-pin#v1.0.4`.

**Локально (любой OpenCode Desktop 2.6.x):** склонируйте репозиторий и запустите `./scripts/install.ps1` (Windows) или `sh scripts/install.sh` (macOS/Linux). Скрипт копирует плагин в `~/.config/opencode/plugins/go-usage-pin`, откуда OpenCode Desktop подхватывает его автоматически. Удаление: `-Uninstall` / `--uninstall`.

**Разовый запуск без установки:** `opencode-desktop --plugin-dir ./gui`.

Если `opencode plugin add` пишет «Plugin package has no server, GUI, or TUI entrypoint», значит CLI старее 2.6.6 — используйте CLI из комплекта OpenCode Desktop 2.6.6+ (в Windows: `%LOCALAPPDATA%\Programs\ai.opencode.desktop\opencode-cli.exe`) или локальный скрипт. Плагин может запросить подтверждение в OpenCode. Проверяйте разрешения перед включением. Перезагрузить или отключить его можно в **Settings → Extensions → Plugins**.

## Возможности

- Скользящий лимит за 5 часов, недельный и месячный лимиты, выбранный бюджет OpenCode Console.
- Обновление, окно подробностей, скрытие/возврат панели и команда `/golimits`.
- Уведомления на порогах 10% и одно уведомление при `limited: true` (в том числе при первом запуске, если лимит уже исчерпан).
- История уведомлений отдельно по каждому workspace (A → B → A сохраняет состояние A); новый период недельного/месячного лимита тихо перебазирует порог.
- Кнопка «Открыть Console» открывает только `https`-ссылки домена `opencode.ai` (включая поддомены).
- Интерфейс на русском и английском.
- Адаптивный опрос и сохранение последних корректных данных при ошибках.
- Совместимость с существующими хранилищами `visible`, `alertsEnabled` и `alerts` (старый одиночный формат `alerts` мигрирует автоматически).

## Требования

Нужны OpenCode Desktop с GUI-контрактом плагинов `1.22` (разработано на Desktop 2.6.6), подключение к серверу OpenCode и активный аккаунт OpenCode Go. Плагин запрашивает `/api/experimental/usage/limits`; API помечен как экспериментальный.

## Тесты и ограничения

`npm test` запускает 20 детерминированных мок-тестов. Они не заменяют проверку на реальных ответах API. Долгая эксплуатация и отсутствие гонки уведомлений между двумя окнами пока не подтверждены; семантика нулевого бюджета (`limit: 0` при положительном `spent`) не подтверждена — интерфейс показывает исходные суммы и 0%.

## Участие, лицензия, благодарности

- Как помочь проекту и что нужно для PR — [CONTRIBUTING.md](CONTRIBUTING.md); [Code of Conduct](CODE_OF_CONDUCT.md); [SECURITY.md](SECURITY.md); чек-лист релиза — [PUBLISHING.md](PUBLISHING.md).
- Разработка велась с помощью ИИ: **DeepSeek V4.1 Flash 1214 (Max)** (`deepseek-v4.1-flash`, reasoning effort `max`) — см. [CREDITS.md](CREDITS.md).
- Лицензия: [MIT](LICENSE). Сопровождающий: [@sunpole](https://github.com/sunpole).
- В npm опубликована версия 1.0.4 (`latest`).
- Версии: единственный источник — `package.json`; `npm run version:sync` обновляет `gui/plugin.toml` и ссылки в README, `npm test` проверяет согласованность (подробнее — в [CONTRIBUTING.md](CONTRIBUTING.md)).

---

## OpenCode plugins by sunpole

| Plugin | What it does |
|---|---|
| [Model Health](https://github.com/sunpole/opencode-model-health) | Live model health, prices and availability in an OpenCode Desktop side panel |
| [Go Usage Pin](https://github.com/sunpole/opencode-go-usage-pin) | Pinned OpenCode Go limits (5h / weekly / monthly) with accurate alerts |
| [AB Lab](https://github.com/sunpole/opencode-ab-lab) | A/B test OpenCode optimization plugins on your real projects |
| [Prompt Fixer](https://github.com/sunpole/opencode-prompt-fixer) | Proofreads Russian prompts — typos, keyboard layout, punctuation — before sending |

**Contacts:** GitHub Issues in this repository · Telegram [@uNewsLog](https://t.me/uNewsLog) · Maintainer [@sunpole](https://github.com/sunpole) · [Plugin standard](docs/PLUGIN_STANDARD.md)
