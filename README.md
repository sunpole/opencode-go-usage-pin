# Go Usage Pin

A small OpenCode Desktop GUI plugin that keeps OpenCode Go usage limits visible in a pinned top bar.

**Current package state: prepared for review; not published.** Version 1.0.2 has 14 passing mock tests. Real-world stability observation (24–48 hours) and duplicate-notification behavior across two simultaneous windows have not yet been confirmed.

## Features

- Pinned rolling 5-hour, weekly, and monthly usage meters, plus the selected OpenCode Console budget.
- Refresh, details, hide/restore, and the `/golimits` command.
- Toast and system notifications at each 10% threshold, plus a single notification when the server reports `limited: true`.
- Russian and English UI strings.
- Adaptive polling and stale-data/error handling.
- No new settings format: existing `visible`, `alertsEnabled`, and `alerts` stores are retained.

## Requirements

- OpenCode Desktop with GUI plugin contract `1.22` (developed against Desktop 2.6.6).
- An OpenCode Go account and an active connection to the OpenCode server.
- The plugin reads `/api/experimental/usage/limits`; this endpoint is experimental and may change.

## Install after publication

Once this package is published to npm, install it with:

```sh
opencode plugin add opencode-go-usage-pin@1.0.2
```

OpenCode Desktop may ask you to approve the plugin. Review the requested capabilities before enabling it. The plugin does not declare privileged capabilities in its manifest. You can manage or reload it under **Settings → Extensions → Plugins**.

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

The 14 tests cover parsing and validation, threshold notifications, reset behavior, changing `resetsAt`, `limited: true`, single-flight requests, disposal, adaptive polling, workspace changes, restart-state compatibility, and presentation data. They do not replace testing against the live API.

## Known validation limits

- The real API has only been sampled during development; 24–48 hours of ordinary use is still needed before calling this stable.
- Notification deduplication between two OpenCode windows is not guaranteed by the current shared Store and has not been verified under a simultaneous race.
- The usage endpoint is experimental.

## License and maintainer

No license or maintainer identity has been selected yet. Until a license is added, do not assume others have permission to reuse or redistribute this package. Choose a license before publishing.

---

# Go Usage Pin (русский)

Небольшой GUI-плагин OpenCode Desktop: закреплённая верхняя панель лимитов OpenCode Go.

**Состояние пакета: подготовлен к проверке, не опубликован.** Для версии 1.0.2 проходят 14 мок-тестов. Перед заявлением о стабильности ещё нужны 24–48 часов обычной эксплуатации и проверка уведомлений в двух одновременно открытых окнах.

## Возможности

- Скользящий лимит за 5 часов, недельный и месячный лимиты, выбранный бюджет OpenCode Console.
- Обновление, окно подробностей, скрытие/возврат панели и команда `/golimits`.
- Уведомления на порогах 10% и одно уведомление при `limited: true`.
- Интерфейс на русском и английском.
- Адаптивный опрос и сохранение последних корректных данных при ошибках.
- Совместимость с существующими хранилищами `visible`, `alertsEnabled` и `alerts`.

## Требования и установка

Нужны OpenCode Desktop с GUI-контрактом плагинов `1.22`, подключение к серверу OpenCode и активный аккаунт OpenCode Go. Плагин запрашивает `/api/experimental/usage/limits`; API помечен как экспериментальный.

После публикации npm-пакета установка будет выполняться так:

```sh
opencode plugin add opencode-go-usage-pin@1.0.2
```

Плагин может запросить подтверждение в OpenCode. Проверяйте разрешения перед включением. Перезагрузить или отключить его можно в **Settings → Extensions → Plugins**.

## Тесты и ограничения

`npm test` запускает 14 детерминированных мок-тестов. Они не заменяют проверку на реальных ответах API. Долгая эксплуатация и отсутствие гонки уведомлений между двумя окнами пока не подтверждены.

Лицензия и имя сопровождающего ещё не выбраны; до публикации это нужно решить. Пока лицензия не указана, права повторного использования не предоставлены.