# Publication checklist — Go Usage Pin

## Current state (2026-12-22)

- Public GitHub repository: <https://github.com/sunpole/opencode-go-usage-pin> (`main`, MIT License).
- Release/tag: `v1.0.2` (earlier versions 1.0.0–1.0.1 are documented in `CHANGELOG.md`; they predate the Git history
  and are not separately tagged).
- npm package published: [`opencode-go-usage-pin@1.0.2`](https://www.npmjs.com/package/opencode-go-usage-pin) (public, `latest`).
- GitHub install works with the desktop-bundled CLI 2.6.6+: `opencode plugin add github:sunpole/opencode-go-usage-pin`.
- npm install works with an `opencode` CLI 2.6.6+: `opencode plugin add opencode-go-usage-pin@1.0.2`.
- Local install scripts: `scripts/install.ps1` (Windows) and `scripts/install.sh` (macOS/Linux).
- The npm 1.0.2 package was installed and loaded in a clean isolated profile via the bundled CLI 2.6.6.

## Notes on npm publishing

- Publishing requires 2FA / one-time password confirmation in the browser; the account owner runs `npm publish --access public` interactively.
- For a brand-new package name npm may briefly show a `0.0.0-stage` placeholder ("Temporary package placeholder for staged publishing") while the real version is being processed. Wait for `npm view <name> version` to return the real version; do not unpublish the placeholder.
- The README inside an already published version cannot be changed without publishing a new version; update README/PUBLISHING on `main` and include the corrections in the next patch release.

## Open checks (still relevant for stability claims)

- [ ] Complete 24–48 hours of ordinary use on the live API; record any stale/error periods and reset transitions.
- [ ] Test two OpenCode windows around one threshold crossing. Record whether toast and system notifications duplicate; do not claim cross-window deduplication unless verified.
- [ ] Confirm compatibility with the then-current OpenCode Desktop release and plugin contract on each release.

## Checklist for the next version

- [ ] Run `npm test` and review `npm pack --dry-run` output.
- [ ] Update versions in `package.json`, `gui/plugin.toml`, and `CHANGELOG.md` together.
- [ ] Commit, push `main`, tag `vX.Y.Z`, create a GitHub Release, and edit `#vX.Y.Z` in README install instructions.
- [ ] Recheck the npm name/version availability if needed, then from a 2FA-authenticated terminal: `npm publish --access public`.
- [ ] Verify `npm view opencode-go-usage-pin version` and `npm dist-tag ls opencode-go-usage-pin`.
- [ ] Install the exact npm version in a clean OpenCode profile and verify `Settings → Extensions → Plugins`.
