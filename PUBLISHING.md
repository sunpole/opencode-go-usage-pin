# Publication checklist — Go Usage Pin

## Current state (2026-12-24)

- Public GitHub repository: <https://github.com/sunpole/opencode-go-usage-pin> (`main`, MIT License).
- Releases/tags: `v1.0.2`, `v1.0.3`, `v1.0.4`, `v1.1.1` (versions 1.0.0–1.0.1 are documented in `CHANGELOG.md`; they predate the Git history and are not separately tagged; 1.0.5 and 1.1.0 were local-only and were published as 1.1.1).
- npm package: [`opencode-go-usage-pin@1.1.1`](https://www.npmjs.com/package/opencode-go-usage-pin) (public, `latest` = 1.1.1, published 2026-12-24; `1.0.2` was the first published version, `1.0.4` is the previous release; 1.1.1: 15 files, 45.4 kB packed / 178,821 B unpacked, shasum `73f91b6a0cdb4de4353f9cd0a26af15a4639689b`).
- Version `1.0.4` (commit `48d6f39`) was published on 2026-12-22: audit fixes (`GU-001`, `GU-002`, `GU-004`, `GU-005`, `GU-006`, `GU-008`), 20/20 tests, installed in the maintainer's OpenCode 2.6.6 profile (`opencode plugin list`: 1.0.4). 24–48 h ordinary-use observation and live two-window behavior are still pending.
- Version `1.1.1` (commit `e265320`, branch `feat/go-usage-pin-provider-switcher` from audit branch `fix/go-usage-pin-audit-20261223` commit `13e37bc`): **white-only** GUI + server part with RPC `goUsagePin.getLimits`; automatic numbers only for OpenCode Go via `/api/experimental/usage/limits`; CommandCode/ChatGPT shown honestly as unavailable because they have no official limits API, with exact official links opened by the user. No provider requests, no `connection.resolve`, no token-file reads (`~/.codex/auth.json`), no internal endpoints (`/alpha/...`, `wham/usage`); 30/30 tests PASS. GitHub `main` fast-forwarded to `e265320`, annotated tag/release `v1.1.1` published 2026-12-24; npm `opencode-go-usage-pin@1.1.1` published 2026-12-24, `latest` = 1.1.1 (registry metadata verified; briefly reported as processing before becoming available). (Previous local 1.1.0 commit `e621b32` used undocumented provider endpoints and is superseded in HEAD by 1.1.1; never pushed/published; 1.0.5 was local-only and is included in 1.1.1.)
- Live check on 2026-12-24 against the shared OpenCode service 2.6.7: `opencode api post /api/rpc/goUsagePin/getLimits` → HTTP 200, CommandCode and ChatGPT reported `unavailable` locally without provider requests; OpenCode Go endpoint returns data. Live Desktop GUI acceptance of the switcher (tabs, capability prompt, reload) is still pending.
- Install with an `opencode` CLI 2.6.6+: `opencode plugin add opencode-go-usage-pin@1.1.1` (npm) or `opencode plugin add github:sunpole/opencode-go-usage-pin` (GitHub).
- Local install scripts: `scripts/install.ps1` (Windows) and `scripts/install.sh` (macOS/Linux) for any OpenCode Desktop 2.6.x; they copy the whole package (`gui`, `src`, `package.json`).
- The npm 1.0.2 package was installed and loaded in a clean isolated profile via the bundled CLI 2.6.6.

## Version source of truth

`package.json` `version` is the single source of truth. `scripts/sync-version.mjs`:

- `npm run version:sync` — validates the top `CHANGELOG.md` section and writes the version to `gui/plugin.toml` and the version references in `README.md` (`package@X.Y.Z`, `#vX.Y.Z`, status lines);
- `npm run version:check` — read-only check; runs first in `npm test` and in `prepublishOnly`, so `npm publish` is blocked if `package.json`, `gui/plugin.toml`, `CHANGELOG.md`, and `README.md` disagree.

Release tags must be `v<version>` and match `package.json` (`version`).

## Notes on npm publishing

- Publishing requires 2FA / one-time password confirmation in the browser; the account owner runs `npm publish --access public` interactively.
- For a brand-new package name npm may briefly show a `0.0.0-stage` placeholder ("Temporary package placeholder for staged publishing") while the real version is being processed. Wait for `npm view <name> version` to return the real version; do not unpublish the placeholder.
- The README inside an already published version cannot be changed without publishing a new version; update README/PUBLISHING on `main` and include the corrections in the next patch release (`1.0.3` exists because the `1.0.2` tarball had a stale README).

## Open checks (still relevant for stability claims)

- [ ] Complete 24–48 hours of ordinary use on the live API; record any stale/error periods and reset transitions.
- [ ] Test two OpenCode windows around one threshold crossing. Record whether toast and system notifications duplicate; do not claim cross-window deduplication unless verified.
- [ ] Confirm compatibility with the then-current OpenCode Desktop release and plugin contract on each release.

## Release steps

1. Add a `## X.Y.Z — YYYY-MM-DD` section at the top of `CHANGELOG.md`.
2. Bump `version` in `package.json` (`npm version X.Y.Z --no-git-tag-version`).
3. Run `npm run version:sync`.
4. Run `npm test` and `npm pack --dry-run`.
5. Commit, push `main`, create an annotated tag `vX.Y.Z`, push the tag, and create a GitHub Release with `-R sunpole/opencode-go-usage-pin --verify-tag` (`gh release create ... -F notes.md`).
6. From a 2FA-authenticated terminal in the repository folder: `npm publish --access public` (`prepublishOnly` runs `npm test`).
7. Verify `npm view opencode-go-usage-pin version`, `npm dist-tag ls opencode-go-usage-pin`, and install the exact version in a clean OpenCode profile.
8. Update the "Current state" section of this file.
