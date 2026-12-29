# Releasing

1. Raise the version in `packaging/VERSION` and `snap/snapcraft.yaml`.
2. **apt:** `packaging/publish-apt.sh --push` builds the package, signs the source and pushes it to the `gh-pages` branch.
   The signing key is in `~/.local/share/apt-signing`, outside this repository. Back it up privately: without it,
   people who already installed the package would have to add a new key to get updates.
3. **snap:** `snapcraft pack`, then `snapcraft upload --release=stable *.snap`.

The snap uses `personal-files` to put the extension in the home folder, for this one folder only. The Snap Store must
approve that by hand before the first release. Ask in the
[store requests forum](https://forum.snapcraft.io/c/store-requests), and also ask for automatic connection, so people
do not need to run `snap connect` themselves.
