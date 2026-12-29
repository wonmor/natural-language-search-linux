# Natural Language Spotlight Search

A pop-up search bar for GNOME that finds apps, files, settings and sums as you type, and understands
plain language through [Claude Code](https://claude.com/claude-code).

![Asking "my eyes hurt at night" offers Night Light and dark style](screenshot.png)

- **Type a name** for instant results from your own computer: apps, files and folders, settings, sums.
- **Or just say it:** "photos I took last week", "readme about the camera sensor", "stop the popups".
  Requests like these go to Claude when you press Enter. For anything else, press Tab to ask.
- Works in other languages too. Results come back in about 2 to 5 seconds.

| Key | Does |
|---|---|
| Super + / | Open or close |
| ↑ ↓, Enter | Choose and open |
| Tab | Ask Claude |
| Ctrl + Enter | Show the file in its folder |
| Esc | Clear, then close |

## Install

Needs GNOME 50, the GNOME file index (`localsearch` and `tinysparql`) and Claude Code, signed in.

    git clone https://github.com/wonmor/natural-language-spotlight-search
    cd natural-language-spotlight-search
    ./install.sh

Then log out and back in. To use another shortcut or Claude model:

    S="gsettings --schemadir $HOME/.local/share/gnome-shell/extensions/ask-search@wonmor.github.io/schemas"
    $S set org.gnome.shell.extensions.ask-search shortcut "['<Control>space']"
    $S set org.gnome.shell.extensions.ask-search model sonnet

## Privacy and safety

- Typing searches only your computer. Nothing is sent until you press Enter on "Ask" or press Tab.
- Then Claude gets your request, today's date and the names of your installed apps. It does **not** get
  file names, file contents or results.
- Claude runs with no tools. It fills in a form (words, dates, file type and so on) and the extension
  does the search itself. Actions come from a short fixed list and only run when you pick one.
- Requests count towards your Claude usage.

## Limits

Tested on Ubuntu 26.04 with GNOME 50 only. It finds what GNOME has indexed, which is normally your home
folder, without hidden folders.

This is an independent project, not affiliated with Anthropic, Apple, Google or GNOME.
Spotlight is a trademark of Apple Inc. MIT licence.
