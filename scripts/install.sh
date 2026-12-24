#!/usr/bin/env sh
# Installs (or removes) the Go Usage Pin GUI plugin for OpenCode Desktop
# into the current user's OpenCode config folder:
#   ${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins/go-usage-pin
# OpenCode Desktop discovers plugins in that folder automatically.
#
# Usage:
#   sh scripts/install.sh
#   sh scripts/install.sh --uninstall
set -eu

PLUGIN_ID="go-usage-pin"
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CFG_BASE="${XDG_CONFIG_HOME:-$HOME/.config}"
DEST="$CFG_BASE/opencode/plugins/$PLUGIN_ID"

if [ "${1:-}" = "--uninstall" ]; then
    if [ -d "$DEST" ]; then
        rm -rf "$DEST"
        echo "Removed $PLUGIN_ID from $DEST"
    else
        echo "$PLUGIN_ID is not installed in $DEST"
    fi
    exit 0
fi

if [ ! -f "$ROOT/gui/plugin.toml" ] || [ ! -f "$ROOT/src/server.mjs" ]; then
    echo "gui/plugin.toml or src/server.mjs was not found next to this script. Run the script from a repository checkout." >&2
    exit 1
fi

rm -rf "$DEST"
mkdir -p "$DEST"
cp -R "$ROOT/gui" "$DEST/gui"
cp -R "$ROOT/src" "$DEST/src"
cp "$ROOT/package.json" "$DEST/package.json"
for extra in README.md CHANGELOG.md LICENSE CREDITS.md; do
    if [ -f "$ROOT/$extra" ]; then
        cp "$ROOT/$extra" "$DEST/$extra"
    fi
done

echo "Installed Go Usage Pin package to $DEST"
echo "Next: open (or reload) OpenCode Desktop, approve the updated plugin (server-rpc capability) if asked, and check Settings -> Extensions -> Plugins."
echo "If OpenCode Desktop was open while installing, it may need a restart to pick up the new folder."
echo "Keep this folder out of opencode.jsonc plugins unless you want the server part (CommandCode/ChatGPT limits) loaded explicitly."
