import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {ACTIONS, ask} from './ask.js';
import {PANELS, calculate, installedApps, searchApps, searchFiles, searchPanels} from './local.js';

const WIDTH = 640;
const TYPING_DELAY = 120;
// What a request in plain language looks like, as opposed to a name
const PLAIN = /\?$|^(what|where|who|when|why|how|which|show|find|open|turn|set|switch|change|get|look|search|go|make|enable|disable|play|start|launch)\s+\S+/i;

export default class AskSearch extends Extension {
    enable() {
        this._settings = this.getSettings();
        Main.wm.addKeybinding('shortcut', this._settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.SYSTEM_MODAL,
            () => this.toggle());
    }

    disable() {
        Main.wm.removeKeybinding('shortcut');
        this.close();
        this._settings = null;
    }

    toggle() {
        if (this._overlay)
            this.close();
        else
            this.open();
    }

    open() {
        const monitor = Main.layoutManager.currentMonitor;
        this._overlay = new St.Widget({reactive: true, x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height});
        const width = Math.min(WIDTH, monitor.width - 32);
        this._box = new St.BoxLayout({
            style_class: 'ask-search', orientation: Clutter.Orientation.VERTICAL, reactive: true,
            width, x: Math.round((monitor.width - width) / 2), y: Math.round(monitor.height * 0.18),
        });
        this._entry = new St.Entry({
            style_class: 'ask-search-entry', hint_text: 'Search or ask for anything', can_focus: true, x_expand: true,
            primary_icon: new St.Icon({icon_name: 'edit-find-symbolic', style_class: 'ask-search-entry-icon'}),
        });
        this._list = new St.BoxLayout({style_class: 'ask-search-list', orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        this._scroll = new St.ScrollView({
            child: this._list, visible: false, style: `max-height: ${Math.round(monitor.height * 0.55)}px;`,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
        this._box.add_child(this._entry);
        this._box.add_child(this._scroll);
        this._overlay.add_child(this._box);
        Main.layoutManager.addTopChrome(this._overlay);

        const outside = event => {
            const [x, y] = event.get_coords(), [bx, by] = this._box.get_transformed_position();
            if (x >= bx && y >= by && x <= bx + this._box.width && y <= by + this._box.height)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        };
        this._overlay.connect('button-press-event', (_, event) => outside(event));
        this._overlay.connect('touch-event', (_, event) =>
            event.type() === Clutter.EventType.TOUCH_BEGIN ? outside(event) : Clutter.EVENT_PROPAGATE);

        const text = this._entry.clutter_text;
        text.connect('text-changed', () => this._onTyping());
        text.connect('activate', () => this._activate(this._rows[this._selected]));
        text.connect('key-press-event', (_, event) => this._onKey(event));
        this._overlay.connect('key-press-event', (_, event) => this._onKey(event));

        this._rows = [];
        this._selected = 0;
        this._grab = Main.pushModal(this._overlay, {actionMode: Shell.ActionMode.SYSTEM_MODAL});
        this._entry.grab_key_focus();
        this._box.opacity = 0;
        this._box.set_pivot_point(0.5, 0);
        this._box.set_scale(0.97, 0.97);
        this._box.ease({opacity: 255, scale_x: 1, scale_y: 1, duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    close() {
        if (!this._overlay)
            return;
        this._cancel();
        Main.popModal(this._grab);
        const overlay = this._overlay;
        this._overlay = this._grab = null;
        this._box = this._entry = this._list = this._scroll = null;
        this._rows = [];
        Main.layoutManager.removeChrome(overlay);
        overlay.destroy();
    }

    /// Stop waiting for anything asked about the previous text.
    _cancel() {
        this._cancellable?.cancel();
        this._cancellable = null;
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }

    _onKey(event) {
        const key = event.get_key_symbol();
        const control = event.get_state() & Clutter.ModifierType.CONTROL_MASK;
        if (key === Clutter.KEY_Escape) {
            if (this._entry.text)
                this._entry.text = '';
            else
                this.close();
        } else if (key === Clutter.KEY_Down) {
            this._select(this._selected + 1);
        } else if (key === Clutter.KEY_Up) {
            this._select(this._selected - 1);
        } else if (key === Clutter.KEY_Tab) {
            this._ask();
        } else if ((key === Clutter.KEY_Return || key === Clutter.KEY_KP_Enter) && control) {
            this._reveal(this._rows[this._selected]);
        } else {
            return Clutter.EVENT_PROPAGATE;
        }
        return Clutter.EVENT_STOP;
    }

    _onTyping() {
        this._cancel();
        const text = this._entry.text.trim();
        if (!text) {
            this._show([]);
            return;
        }
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TYPING_DELAY, () => {
            this._timer = 0;
            this._searchLocal(text).catch(e => this._failed(e));
            return GLib.SOURCE_REMOVE;
        });
    }

    async _searchLocal(text) {
        const cancellable = this._cancellable = new Gio.Cancellable();
        const sum = calculate(text);
        const apps = searchApps(text).slice(0, 5);
        const top = [], rest = [];
        if (sum !== null)
            top.push(this._sumRow(text, sum));
        for (const {app, strong} of apps)
            (strong ? top : rest).push(this._appRow(app));
        rest.push(...searchPanels(text).slice(0, 3).map(id => this._panelRow(id)));
        const askRow = this._askRow(text);
        const plain = PLAIN.test(text) || text.split(/\s+/).length > 3;
        const layout = files => plain && !top.length
            ? [askRow, ...rest, ...files]
            : [...top, ...rest, ...files, askRow];
        this._show(layout([]));
        if (text.length < 2)
            return;
        const files = await searchFiles({keywords: text.split(/\s+/)}, 8, cancellable);
        if (!cancellable.is_cancelled())
            this._show(layout(files.map(f => this._fileRow(f))), true);
    }

    async _ask() {
        const text = this._entry.text.trim();
        if (!text)
            return;
        this._cancel();
        const cancellable = this._cancellable = new Gio.Cancellable();
        this._show([{icon: 'content-loading-symbolic', title: 'Thinking…', note: text}]);
        try {
            const apps = installedApps();
            const plan = await ask(text, apps, this._settings.get_string('model'), cancellable);
            if (cancellable.is_cancelled())
                return;
            const files = plan.files ? await searchFiles(plan.files, 20, cancellable) : [];
            if (cancellable.is_cancelled())
                return;
            const sys = Shell.AppSystem.get_default();
            const rows = [
                ...plan.answer ? [{icon: 'dialog-information-symbolic', title: plan.answer, wrap: true, note: 'Answer from Claude · Enter to copy', run: () => this._copy(plan.answer)}] : [],
                ...(plan.actions ?? []).filter(a => ACTIONS[a]).map(a => ({icon: 'system-run-symbolic', title: ACTIONS[a], note: 'Action', run: () => this._act(a)})),
                ...(plan.settings ?? []).filter(p => PANELS[p]).map(p => this._panelRow(p)),
                ...(plan.apps ?? []).map(id => sys.lookup_app(id)).filter(a => a).slice(0, 5).map(a => this._appRow(a)),
                ...files.map(f => this._fileRow(f)),
                ...plan.web ? [this._webRow(plan.web)] : [],
            ];
            this._show(rows.length ? rows : [{icon: 'edit-find-symbolic', title: 'Nothing found', note: 'Try other words'}, this._webRow(text)]);
        } catch (e) {
            if (!cancellable.is_cancelled())
                this._failed(e);
        }
    }

    _failed(e) {
        if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED) || !this._overlay)
            return;
        console.warn(`[Natural Language Search] ${e.message}`);
        this._show([{icon: 'dialog-warning-symbolic', title: e.message, note: 'Something went wrong'}]);
    }

    _askRow(text) {
        return {icon: 'starred-symbolic', accent: true, title: `Ask: ${text}`, note: 'Search in plain language · Tab', stay: true, run: () => this._ask()};
    }

    _sumRow(text, result) {
        return {icon: 'accessories-calculator-symbolic', title: result, note: `${text} · Enter to copy`, run: () => this._copy(result)};
    }

    _appRow(app) {
        return {gicon: app.get_icon(), title: app.get_name(), note: 'App', run: () => app.activate()};
    }

    _panelRow(id) {
        return {icon: 'preferences-system-symbolic', title: PANELS[id][0], note: 'Settings', run: () => this._spawn(['gnome-control-center', id])};
    }

    _webRow(query) {
        return {icon: 'web-browser-symbolic', title: query, note: 'Search the web', run: () => this._openUri(`https://www.google.com/search?q=${encodeURIComponent(query)}`)};
    }

    _fileRow({uri, path, name}) {
        const folder = GLib.path_get_dirname(path).replace(GLib.get_home_dir(), '~');
        const isFolder = GLib.file_test(path, GLib.FileTest.IS_DIR);
        const type = isFolder ? 'inode/directory' : Gio.content_type_guess(name, null)[0];
        return {gicon: Gio.content_type_get_icon(type), title: name, note: folder, uri, run: () => this._openUri(uri)};
    }

    _show(rows, keepSelection = false) {
        const selected = keepSelection ? this._selected : 0;
        this._list.destroy_all_children();
        this._rows = rows;
        for (const row of rows) {
            const labels = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
            const title = new St.Label({text: row.title, style_class: 'ask-search-title'});
            title.clutter_text.set({ellipsize: row.wrap ? Pango.EllipsizeMode.NONE : Pango.EllipsizeMode.MIDDLE, line_wrap: !!row.wrap});
            labels.add_child(title);
            labels.add_child(new St.Label({text: row.note ?? '', style_class: 'ask-search-note'}));
            const line = new St.BoxLayout({x_expand: true});
            line.add_child(new St.Icon({
                ...row.gicon ? {gicon: row.gicon} : {icon_name: row.icon},
                style_class: `ask-search-icon${row.gicon ? '' : ' ask-search-symbol'}${row.accent ? ' ask-search-accent' : ''}`,
            }));
            line.add_child(labels);
            row.actor = new St.Button({child: line, style_class: 'ask-search-row', x_expand: true, reactive: !!row.run, accessible_name: `${row.title}, ${row.note ?? ''}`});
            row.actor.connect('clicked', () => this._activate(row));
            this._list.add_child(row.actor);
        }
        this._scroll.visible = rows.length > 0;
        this._select(Math.min(selected, rows.length - 1));
    }

    _select(index) {
        this._rows[this._selected]?.actor.remove_style_pseudo_class('selected');
        this._selected = Math.max(0, Math.min(index, this._rows.length - 1));
        const actor = this._rows[this._selected]?.actor;
        if (!actor)
            return;
        actor.add_style_pseudo_class('selected');
        if (this._selected > 0)
            ensureActorVisibleInScrollView(this._scroll, actor);
    }

    _activate(row) {
        if (!row?.run)
            return;
        if (!row.stay)
            this.close();
        row.run();
    }

    _reveal(row) {
        if (!row?.uri)
            return;
        this.close();
        Gio.DBus.session.call('org.freedesktop.FileManager1', '/org/freedesktop/FileManager1', 'org.freedesktop.FileManager1',
            'ShowItems', new GLib.Variant('(ass)', [[row.uri], '']), null, Gio.DBusCallFlags.NONE, -1, null, null);
    }

    _copy(text) {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
    }

    _openUri(uri) {
        try {
            Gio.AppInfo.launch_default_for_uri(uri, global.create_app_launch_context(0, -1));
        } catch (e) {
            Main.notifyError('Could not open this', e.message);
        }
    }

    _spawn(argv) {
        try {
            Gio.Subprocess.new(argv, Gio.SubprocessFlags.NONE);
        } catch (e) {
            Main.notifyError('Could not open this', e.message);
        }
    }

    _act(id) {
        const set = (schema, key, value) => new Gio.Settings({schema_id: schema}).set_value(key, value);
        const system = SystemActions.getDefault();
        const on = id.endsWith('-on');
        switch (id) {
        case 'dark-on':
        case 'dark-off':
            set('org.gnome.desktop.interface', 'color-scheme', new GLib.Variant('s', on ? 'prefer-dark' : 'default'));
            break;
        case 'night-light-on':
        case 'night-light-off':
            set('org.gnome.settings-daemon.plugins.color', 'night-light-enabled', new GLib.Variant('b', on));
            break;
        case 'dnd-on':
        case 'dnd-off':
            set('org.gnome.desktop.notifications', 'show-banners', new GLib.Variant('b', !on));
            break;
        case 'lock':
            system.activateLockScreen();
            break;
        case 'suspend':
            system.activateSuspend();
            break;
        case 'log-out':
            system.activateLogout();
            break;
        case 'power-off':
            system.activatePowerOff();
            break;
        }
    }
}
