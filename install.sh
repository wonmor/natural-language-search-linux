#!/bin/bash
# Install Natural Language Spotlight Search for the current user. Log out and back in afterwards.
set -euo pipefail
id=ask-search@wonmor.github.io; here=$(cd "$(dirname "$0")" && pwd)
dest=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$id
for c in glib-compile-schemas gsettings tinysparql; do command -v $c >/dev/null || { echo "Missing: $c (on Ubuntu: sudo apt install libglib2.0-bin libglib2.0-dev-bin tinysparql localsearch)" >&2; exit 1; }; done
command -v claude >/dev/null || [ -x ~/.local/bin/claude ] || echo "Note: Claude Code is not installed, so plain-language search will not work yet. See https://claude.com/claude-code"
mkdir -p "$dest"; cp -r "$here/$id/." "$dest/"; glib-compile-schemas --strict "$dest/schemas"
on=$(gsettings get org.gnome.shell enabled-extensions)
case $on in
  *"'$id'"*) ;;
  *"[]") gsettings set org.gnome.shell enabled-extensions "['$id']";;
  *) gsettings set org.gnome.shell enabled-extensions "${on%]}, '$id']";;
esac
echo "Installed. Log out and back in, then press Super+/"
