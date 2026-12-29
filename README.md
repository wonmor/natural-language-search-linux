# Natural Language Search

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

Needs Ubuntu with GNOME 50, and [Claude Code](https://claude.com/claude-code), signed in, for plain-language requests.

### With apt

    sudo install -d /etc/apt/keyrings
    sudo curl -fsSLo /etc/apt/keyrings/natural-language-search.asc https://wonmor.github.io/natural-language-search-linux/key.asc
    echo "deb [signed-by=/etc/apt/keyrings/natural-language-search.asc] https://wonmor.github.io/natural-language-search-linux stable main" | sudo tee /etc/apt/sources.list.d/natural-language-search.list
    sudo apt update
    sudo apt install natural-language-search-linux
    natural-language-search on

Updates then arrive with your other Ubuntu updates. This is the project's own package source, not Ubuntu's archive.

### From source

    git clone https://github.com/wonmor/natural-language-search-linux
    cd natural-language-search-linux
    ./install.sh

Then log out and back in. To change the shortcut or Claude model (with the source version, run it as
`./natural-language-search`):

    natural-language-search shortcut '<Control>space'
    natural-language-search model sonnet

To remove it: `natural-language-search off`, then `sudo apt remove natural-language-search-linux`.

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

This is an independent project, not affiliated with Anthropic, Google or GNOME. MIT licence.
