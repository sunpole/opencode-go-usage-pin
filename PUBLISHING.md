# Publication checklist — Go Usage Pin

Source repository: https://github.com/sunpole/opencode-go-usage-pin (public). Nothing has been published to npm.

## Before publishing

- [ ] Complete 24–48 hours of ordinary use on the live API; record any stale/error periods and reset transitions.
- [ ] Test two OpenCode windows around one threshold crossing. Record whether toast and system notifications duplicate; do not claim cross-window deduplication unless verified.
- [ ] Run `npm test` and review `npm pack --dry-run` output.
- [ ] Select a license and confirm the maintainer/author details. Do not publish without the owner's license decision.
- [x] Create the GitHub repository and add its URL to `package.json` (`https://github.com/sunpole/opencode-go-usage-pin`).
- [ ] Recheck npm name availability and version immediately before publishing. The name `opencode-go-usage-pin` returned 404 during preparation on 2026-12-21, but availability can change.
- [ ] Confirm compatibility with the then-current OpenCode Desktop release and plugin contract.

## Suggested release flow (manual, after explicit approval)

1. Create a GitHub repository and push this reviewed folder.
2. From this folder, run `npm test` and `npm pack --dry-run`.
3. Sign in to npm using the owner's own account; never share credentials in chat.
4. After the owner explicitly approves release, publish the package. Do not run `npm publish` before that approval.
5. Verify the published version with `npm view opencode-go-usage-pin version` and test-install that exact package in a clean OpenCode profile.

## Install command after successful publication

```sh
opencode plugin add opencode-go-usage-pin@1.0.2
```