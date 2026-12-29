#!/bin/bash
# Add the current package to the signed apt source in dist/apt (the gh-pages branch).
# Usage: packaging/publish-apt.sh [--push]
# The signing key lives outside this repository, in ~/.local/share/apt-signing. Keep a private backup of that folder.
set -euo pipefail; umask 022
cd "$(dirname "$0")/.."
version=$(cat packaging/VERSION); name=natural-language-search-linux; site=dist/apt
export GNUPGHOME=${APT_SIGNING_HOME:-$HOME/.local/share/apt-signing}
[ -d "$GNUPGHOME" ] || { echo "No signing key in $GNUPGHOME" >&2; exit 1; }
packaging/build-deb.sh
if [ ! -e "$site/.git" ]; then
  git worktree prune
  if git fetch -q origin gh-pages 2>/dev/null; then git worktree add -q -B gh-pages "$site" origin/gh-pages; else git worktree add -q --orphan -b gh-pages "$site"; fi
fi
new=$site/pool/${name}_${version}_all.deb; mkdir -p "$site/pool"
[ ! -e "$new" ] || { echo "Version $version is already in the apt source. Raise packaging/VERSION first." >&2; exit 1; }
cp "dist/${name}_${version}_all.deb" "$new"
cd "$site"; touch .nojekyll
gpg --armor --export > key.asc
for a in amd64 arm64; do
  d=dists/stable/main/binary-$a; mkdir -p "$d"
  dpkg-scanpackages --multiversion --arch "$a" pool 2>/dev/null > "$d/Packages"; gzip -9nkf "$d/Packages"
done
{
  printf 'Origin: %s\nLabel: Natural Language Search\nSuite: stable\nCodename: stable\nArchitectures: amd64 arm64\nComponents: main\nDate: %s\nSHA256:\n' "$name" "$(LC_ALL=C date -Ru)"
  (cd dists/stable; find main -type f | sort | while read -r f; do printf ' %s %s %s\n' "$(sha256sum < "$f" | cut -d' ' -f1)" "$(stat -c %s "$f")" "$f"; done)
} > dists/stable/Release.new
mv dists/stable/Release.new dists/stable/Release
gpg --batch --yes --clearsign -o dists/stable/InRelease dists/stable/Release
gpg --batch --yes --armor --detach-sign -o dists/stable/Release.gpg dists/stable/Release
cat > index.html <<H
<!doctype html><meta charset="utf-8"><title>Natural Language Search</title>
<p>This is an apt package source. Instructions: <a href="https://github.com/wonmor/$name">github.com/wonmor/$name</a></p>
H
git add -A; git commit -qm "Publish $version

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
if [ "${1:-}" = --push ]; then git push -q origin gh-pages; echo "Published $version"; else echo "Ready in $site. To publish: git -C $site push origin gh-pages"; fi
