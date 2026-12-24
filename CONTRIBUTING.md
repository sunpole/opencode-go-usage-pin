# Contributing to Go Usage Pin

Спасибо за интерес! / Thank you for your interest! Contributions, bug reports, and translations are welcome.

This is an unofficial GUI + server plugin for the **OpenCode Desktop shell** and OpenCode server
(GUI plugin contract `1.22`, developed against OpenCode Desktop 2.6.6 and server 2.6.7). It is developed with AI assistance — see [CREDITS.md](CREDITS.md).

## Ways to help

- **Bug reports:** use the bug report issue template. Include the OpenCode Desktop version, OS, plugin version/commit,
  steps to reproduce, expected vs. actual behavior, and screenshots or logs if relevant.
- **Live testing:** 24–48 hours of ordinary use on the live OpenCode Go usage API, plus a check of threshold
  notifications across two simultaneous OpenCode windows.
- **Translations:** keep `gui/locales/en.json` and `gui/locales/ru.json` in sync.
- **Code and docs:** open an issue first for larger changes so the design can be discussed.

Never post API keys, tokens, private chat contents, usage data that identifies your account, or other secrets in issues
or pull requests. Redact logs.

## Development

Requirements: Node.js 18+ (for tests only) and OpenCode Desktop 2.6.6+ with an OpenCode Go account for manual checks.

```sh
git clone https://github.com/sunpole/opencode-go-usage-pin.git
cd opencode-go-usage-pin
npm test
```

There is no build step: `gui/init.js` is a plain CommonJS GUI entrypoint loaded directly by OpenCode Desktop, and `src/server.mjs` / `src/rpc.mjs` / `src/provider-limits.mjs` are plain ESM modules loaded by the OpenCode server. For the extra provider limits the server part must be loaded (package install via npm/GitHub or a folder listed in `opencode.jsonc` `plugins`); `opencode-desktop --plugin-dir ./gui` runs the GUI alone and shows OpenCode Go only.

### Try your changes locally

Copy the plugin into the OpenCode global plugins folder (the same layout the install scripts use):

```powershell
# Windows
./scripts/install.ps1
```

```sh
# macOS / Linux
sh scripts/install.sh
```

Or run a checkout for one Desktop launch without installing:

```sh
opencode-desktop --plugin-dir ./gui
```

Saving files reloads the plugin in place when Desktop runs with `--plugin-hot`.
Use **Settings → Extensions → Plugins → Reload** otherwise.

## Project layout

| Path | Purpose |
|---|---|
| `gui/plugin.toml` | Manifest: id, version, contract `1.22`, capability `server-rpc`, stores `visible`, `alertsEnabled`, `alerts`, `selectedProvider` |
| `gui/init.js` | Window half: pinned limits bar with provider switcher, details dialog, notifications, `/golimits` |
| `gui/locales/*.json` | UI strings (English and Russian) |
| `src/server.mjs` | Server part: registers the `goUsagePin` RPC (`getLimits`) |
| `src/rpc.mjs` | RPC contract and output schema |
| `src/provider-limits.mjs` | Pure provider adapters/normalizers (OpenCode Go via GUI endpoint; CommandCode and ChatGPT over active OpenCode connections) |
| `test-go-usage-pin.js` | Deterministic mock regression suite (30 scenarios, part of `npm test`) |
| `scripts/sync-version.mjs` | Version sync/check; `package.json` is the single source of truth |
| `scripts/install.ps1`, `scripts/install.sh` | Local install/uninstall helpers (not shipped in the npm tarball) |

## Guidelines

- Never edit version numbers by hand in `gui/plugin.toml` or `README.md`; use the version workflow below.
- Keep the GUI part free of extra runtime dependencies (only the GUI API provided by OpenCode Desktop); the server part uses the pinned `@opencode/plugin` dependency.
- Do not request new capabilities unless the feature truly needs them; explain why in the PR (`server-rpc` is needed to call the plugin's own server RPC).
- The GUI reads `/api/experimental/usage/limits`; the server reads active OpenCode connections and calls only official provider hosts (`api.commandcode.ai`, `chatgpt.com`) with redirects refused. Never log, return or store tokens; keep validation strict — malformed or partial responses must not overwrite the last good data.
- Providers that do not report limits (OpenAI API key, `chatgpt-token-sharing` sign-in) must be marked unavailable instead of estimating or inventing numbers; threshold alerts currently apply to OpenCode Go only.
- Preserve compatibility with existing stores (`visible`, `alertsEnabled`, `alerts`); `selectedProvider` is additive. Users must not need to reconfigure after an update.
- User-facing strings belong in both locale files; new keys must exist in both.
- Add or update a regression test for every behavior change. `npm test` must pass.
- Do not commit `node_modules/`, logs, or secrets.
- Describe the manual checks you performed (Desktop version, what you clicked, what you saw).
- Commit messages: `Go Usage Pin <version>: <short summary>` for releases, or a clear imperative subject for smaller changes.

## Versioning and release

`package.json` is the single source of truth for the version. Do not edit versions in other files by hand:

1. Add a `## X.Y.Z — YYYY-MM-DD` section at the top of `CHANGELOG.md`.
2. Set the new version in `package.json` (for example `npm version X.Y.Z --no-git-tag-version`).
3. Run `npm run version:sync`. It validates the `CHANGELOG.md` section and updates `gui/plugin.toml` and the version references in `README.md` (`package@X.Y.Z`, `#vX.Y.Z`, status lines).
4. Run `npm test`. It runs `npm run version:check` first and fails if `package.json`, `gui/plugin.toml`, `CHANGELOG.md`, and `README.md` disagree.
5. Commit, tag `vX.Y.Z`, push `main` and the tag, create a GitHub Release, then run `npm publish --access public` (the `prepublishOnly` hook runs `npm test` again; publishing needs 2FA confirmation).

`npm run version:check` is also useful in CI. Release tags must be `v<version>` and match `package.json`.

## Pull request checklist

- [ ] `npm test` passes.
- [ ] For user-visible changes: `CHANGELOG.md` section added, version bumped in `package.json`, and `npm run version:sync` run.
- [ ] Locale keys match in `en.json` and `ru.json`.
- [ ] Store and alert-state compatibility preserved.
- [ ] Manual check described (or explicitly not performed, with reason).
- [ ] No secrets, no unrelated formatting churn.

## Contacts and standard

- Questions and ideas: GitHub Issues; Telegram [@SunPole](https://t.me/SunPole).
- Security reports: follow [SECURITY.md](SECURITY.md).
- Maintainer: [@sunpole](https://github.com/sunpole).
- Presentation/release rules: [docs/PLUGIN_STANDARD.md](docs/PLUGIN_STANDARD.md).

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
