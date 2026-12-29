#!/bin/bash
# Build the Ubuntu package into dist/. Usage: packaging/build-deb.sh
set -euo pipefail; umask 022
cd "$(dirname "$0")/.."
version=$(cat packaging/VERSION); id=ask-search@wonmor.github.io; name=natural-language-search-linux
root=$(mktemp -d); trap 'rm -rf "$root"' EXIT; chmod 755 "$root"
e=$root/usr/share/gnome-shell/extensions/$id
install -d "$e/schemas" "$root/usr/bin" "$root/usr/share/doc/$name" "$root/DEBIAN" dist
install -m644 "$id"/*.js "$id"/*.css "$id"/metadata.json "$e/"
install -m644 "$id"/schemas/*.xml "$e/schemas/"; glib-compile-schemas --strict "$e/schemas"; chmod 644 "$e"/schemas/*
install -m755 natural-language-search "$root/usr/bin/"
{ printf 'Source: https://github.com/wonmor/%s\n\n' "$name"; cat LICENSE; } > "$root/usr/share/doc/$name/copyright"; chmod 644 "$root/usr/share/doc/$name/copyright"
cat > "$root/DEBIAN/control" <<C
Package: $name
Version: $version
Architecture: all
Maintainer: John Seong <35755386+wonmor@users.noreply.github.com>
Section: gnome
Priority: optional
Installed-Size: $(du -sk "$root/usr" | cut -f1)
Depends: gnome-shell (>= 50~), gnome-shell (<< 51~), libglib2.0-bin, tinysparql, localsearch, python3
Homepage: https://github.com/wonmor/$name
Description: pop-up search for GNOME that understands plain language
 Finds apps, files, settings and sums as you type. Requests in plain
 language are understood through Claude Code, which is installed separately.
 .
 After installing, run: natural-language-search on
C
cat > "$root/DEBIAN/postinst" <<'C'
#!/bin/sh
set -e
if [ "$1" = configure ] && [ -z "$2" ]; then echo "To turn it on, run this without sudo: natural-language-search on"; fi
C
chmod 755 "$root/DEBIAN/postinst"
dpkg-deb --root-owner-group --build "$root" "dist/${name}_${version}_all.deb"
