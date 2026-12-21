# Publication checklist — Go Usage Pin

## Current state (2026-12-22)

- Public GitHub repository: <https://github.com/sunpole/opencode-go-usage-pin> (`main`, MIT License).
- Release/tag: `v1.0.2` (earlier versions 1.0.0–1.0.1 are documented in `CHANGELOG.md`; they predate the Git history
  and are not separately tagged).
- GitHub install works with the desktop-bundled CLI 2.6.6+: `opencode plugin add github:sunpole/opencode-go-usage-pin`.
- Local install scripts: `scripts/install.ps1` (Windows) and `scripts/install.sh` (macOS/Linux).
- npm package is **not published yet**.

## Before npm publication

- [ ] Complete 24–48 hours of ordinary use on the live API; record any stale/error periods and reset transitions.
- [ ] Test two OpenCode windows around one threshold crossing. Record whether toast and system notifications duplicate; do not claim cross-window deduplication unless verified.
- [ ] Run `npm test` and review `npm pack --dry-run` output.
- [x] Select a license and confirm the maintainer/author details (MIT; Anton Mahomedov / sunpole).
- [x] Create the GitHub repository and add its URL to `package.json` (`https://github.com/sunpole/opencode-go-usage-pin`).
- [ ] Recheck npm name availability and version immediately before publishing. The name `opencode-go-usage-pin` returned 404 during preparation on 2026-12-21; availability can change.
- [ ] Confirm compatibility with the then-current OpenCode Desktop release and plugin contract.

## Release flow

1. Update `package.json`, `gui/plugin.toml`, and `CHANGELOG.md` versions together; run `npm test`.
2. Commit and push `main`.
3. Tag the release (`vX.Y.Z`) and create a GitHub Release with notes from `CHANGELOG.md`.
4. Update the GitHub install instructions (`#vX.Y.Z`) and README status if needed.
5. For npm: `npm login`, then `npm publish --access public`, then verify `npm view opencode-go-usage-pin version` and test-install that exact version in a clean OpenCode profile.
