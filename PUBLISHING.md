# Publication checklist — Go Usage Pin

## Current state (2026-12-24)

- Public GitHub repository: <https://github.com/sunpole/opencode-go-usage-pin> (`main`, MIT License).
- Releases/tags: `v1.0.2`, `v1.0.3`, `v1.0.4`, `v1.1.1`, `v1.1.2` (versions 1.0.0–1.0.1 are documented in `CHANGELOG.md`; they predate the Git history and are not separately tagged; 1.0.5 and 1.1.0 were not separately released, their commits are in history and their changes were published in later versions).
- npm package: [`opencode-go-usage-pin@1.1.2`](https://www.npmjs.com/package/opencode-go-usage-pin) (public, `latest` = 1.1.2, published 2026-12-24T21:24:54Z; 15 files, 52.2 kB packed / 204 394 B unpacked, shasum `d936b9df2126ab58c51422700465d800aff9f796`, integrity `sha512-hVZHA4ENglZTsYWfIzWpk5CwBJY+G9GrhIXVc+8V4EjquvNtec61PpFe6TxYLR0PtgteZ4wii8DgkFVVW8YimA==`). `1.1.1` is the previous release.
- Version `1.1.1` (commit `e265320`, then docs/publication commit `3fe80f2`): white-only release; 30/30 tests PASS; was installed in the maintainer's profile before 1.1.2. White-only hid CommandCode limits that had worked in 1.1.0, so 1.1.2 restores them.
- Version `1.1.2` (code commit `7d9657c`, tag `v1.1.2` → GitHub release 2026-12-24T21:24:01Z; docs commit `05dc98e`): GUI wrap/full-width fix for the clipped details text; CommandCode limits restored via its CLI billing API (`/alpha/whoami?limits=1`, `/alpha/billing/credits`, `/alpha/usage/summary`) with the active OpenCode `commandcode` key; ChatGPT limits via the locally installed official Codex CLI app-server (`codex app-server --listen stdio://`, JSON-RPC `account/rateLimits/read`) — no `~/.codex/auth.json` reads and no direct `chatgpt.com/backend-api/wham/usage` calls. OpenAI credentials are never resolved; tokens never logged/returned. 30/30 tests PASS; GitHub main/tag/release + npm `latest` 1.1.2 published 2026-12-24; installed in the maintainer's OpenCode profile from npm `opencode-go-usage-pin@1.1.2`.
- Live check on 2026-12-24 against an isolated OpenCode 2.6.7 server with the local checkout: `POST /api/rpc/goUsagePin/getLimits` → HTTP 200, CommandCode `ok` (5h ≈ 4.1%, weekly ≈ 8.4%, monthly ≈ 4.2%), ChatGPT `ok` from Codex CLI (5h 15%, weekly 31%); OpenCode Go endpoint still returns data via the GUI path. Live Desktop GUI acceptance of 1.1.2 is still pending (1.1.1 screenshot showed clipped details text, fixed in 1.1.2).
- Install with an `opencode` CLI 2.6.6+: `opencode plugin add opencode-go-usage-pin@1.1.2` (npm) or `opencode plugin add github:sunpole/opencode-go-usage-pin` (GitHub).
- Local install scripts: `scripts/install.ps1` (Windows) and `scripts/install.sh` (macOS/Linux) copy the whole package (`gui`, `src`, `package.json`).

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
