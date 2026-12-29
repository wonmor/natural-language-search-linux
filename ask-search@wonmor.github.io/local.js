// Searches that stay on this computer: apps, settings, sums and the file index.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

const HOME = GLib.get_home_dir();
// Where people keep their own things. Matches here come before source code, SDKs and app files.
const PERSONAL = [HOME, `${HOME}/Dropbox`, ...Object.entries({
    DESKTOP: 'Desktop', DOCUMENTS: 'Documents', DOWNLOAD: 'Downloads', MUSIC: 'Music', PICTURES: 'Pictures', VIDEOS: 'Videos',
}).map(([key, name]) => GLib.get_user_special_dir(GLib.UserDirectory[`DIRECTORY_${key}`]) ?? `${HOME}/${name}`)]
    .filter((d, i, all) => i === 0 || (d !== HOME && all.indexOf(d) === i));
const SKIP = /\/(node_modules|__pycache__|\.[^/]+|snap)\//;

export const PANELS = {
    'wifi': ['Wi-Fi', 'network internet wireless'],
    'network': ['Network', 'vpn proxy ethernet internet'],
    'bluetooth': ['Bluetooth', 'headphones pair devices'],
    'display': ['Displays', 'screen monitor resolution scale night light brightness'],
    'sound': ['Sound', 'audio volume microphone speaker'],
    'power': ['Power', 'battery suspend sleep'],
    'multitasking': ['Multitasking', 'workspaces hot corner'],
    'background': ['Appearance', 'wallpaper background dark style theme'],
    'applications': ['Apps', 'default apps permissions'],
    'notifications': ['Notifications', 'do not disturb alerts'],
    'search': ['Search', 'index locations'],
    'online-accounts': ['Online Accounts', 'google microsoft mail calendar'],
    'sharing': ['Sharing', 'remote desktop media'],
    'mouse': ['Mouse & Touchpad', 'scroll tap click gestures'],
    'keyboard': ['Keyboard', 'shortcuts input language layout'],
    'printers': ['Printers', 'print scan'],
    'universal-access': ['Accessibility', 'zoom contrast screen reader large text'],
    'privacy': ['Privacy & Security', 'location camera screen lock'],
    'system': ['System', 'about users date time region language updates'],
};

export const KINDS = {
    photo: ['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'raw', 'arw', 'dng', 'cr2', 'nef'],
    image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'svg', 'tif', 'tiff', 'bmp', 'raw', 'arw', 'dng'],
    video: ['mp4', 'mkv', 'mov', 'webm', 'avi', 'm4v'],
    audio: ['mp3', 'flac', 'wav', 'ogg', 'm4a', 'opus', 'aac'],
    document: ['pdf', 'doc', 'docx', 'odt', 'txt', 'md', 'rtf', 'epub', 'pages', 'hwp', 'hwpx'],
    spreadsheet: ['xls', 'xlsx', 'ods', 'csv', 'numbers'],
    presentation: ['ppt', 'pptx', 'odp', 'key'],
    archive: ['zip', 'tar', 'gz', 'xz', '7z', 'rar', 'zst', 'deb'],
};

export function run(argv, input, cancellable) {
    return new Promise((resolve, reject) => {
        const launcher = new Gio.SubprocessLauncher({
            flags: Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE,
        });
        launcher.set_cwd(GLib.get_tmp_dir());
        const proc = launcher.spawnv(argv);
        const stop = cancellable?.connect(() => proc.force_exit());
        proc.communicate_utf8_async(input ?? null, cancellable, (p, res) => {
            if (stop)
                cancellable.disconnect(stop);
            try {
                const [, out] = p.communicate_utf8_finish(res);
                resolve({out: out ?? '', ok: p.get_successful()});
            } catch (e) {
                reject(e);
            }
        });
    });
}

export function searchApps(query) {
    const sys = Shell.AppSystem.get_default(), seen = new Set(), found = [];
    for (const id of Shell.AppSystem.search(query).flat()) {
        const app = sys.lookup_app(id);
        if (app && !seen.has(id) && app.get_app_info()?.should_show()) {
            seen.add(id);
            found.push(app);
        }
    }
    const q = query.toLowerCase();
    const rank = a => {
        const n = a.get_name().toLowerCase();
        return n === q ? 0 : n.startsWith(q) ? 1 : n.split(/\s+/).some(w => w.startsWith(q)) ? 2 : 3;
    };
    return found.map((a, i) => [rank(a), i, a]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([r, , app]) => ({app, strong: r < 3}));
}

export function installedApps() {
    return Shell.AppSystem.get_default().get_installed().filter(i => i.should_show())
        .map(i => ({id: i.get_id(), name: i.get_display_name()}));
}

export function searchPanels(query) {
    const q = query.toLowerCase();
    return Object.entries(PANELS)
        .filter(([, [name, words]]) => name.toLowerCase().startsWith(q) || (q.length > 2 && ` ${name} ${words}`.toLowerCase().includes(` ${q}`)))
        .map(([id]) => id);
}

/// A tiny calculator. Returns null when the text is not a sum.
export function calculate(text) {
    if (!/^[\d\s().,+\-*/x×÷^%]+$/.test(text) || !/\d\s*[+\-*/x×÷^%]/.test(text))
        return null;
    const t = text.replace(/,/g, '').replace(/[x×]/g, '*').replace(/÷/g, '/').match(/\d*\.?\d+|[()+\-*/^%]/g) ?? [];
    let i = 0;
    const atom = () => {
        if (t[i] === '-') {
            i++;
            return -power();
        }
        if (t[i] === '(') {
            i++;
            const v = sum();
            if (t[i++] !== ')')
                throw new Error('bracket');
            return v;
        }
        const v = Number(t[i++]);
        if (Number.isNaN(v))
            throw new Error('number');
        return v;
    };
    const percent = () => {
        let v = atom();
        while (t[i] === '%' && !/^[\d(.]/.test(t[i + 1] ?? '')) {
            i++;
            v /= 100;
        }
        return v;
    };
    const power = () => {
        const v = percent();
        return t[i] === '^' ? (i++, v ** power()) : v;
    };
    const product = () => {
        let v = power();
        while (['*', '/', '%'].includes(t[i])) {
            const op = t[i++], r = power();
            v = op === '*' ? v * r : op === '/' ? v / r : v % r;
        }
        return v;
    };
    const sum = () => {
        let v = product();
        while (['+', '-'].includes(t[i])) {
            const op = t[i++], r = product();
            v = op === '+' ? v + r : v - r;
        }
        return v;
    };
    try {
        const v = sum();
        return i === t.length && Number.isFinite(v) ? String(Number(v.toPrecision(12))) : null;
    } catch {
        return null;
    }
}

const quote = s => `"${String(s).replace(/[\\"]/g, '\\$&').replace(/[\u0000-\u001f]/g, ' ')}"`;

/// Search GNOME's own file index. Every value is quoted or checked, because some come from Claude.
export async function searchFiles({keywords = [], extensions = [], kind, after, before, folder, content, sort, all = true}, limit, cancellable) {
    const words = keywords.map(k => String(k).toLowerCase().trim()).filter(Boolean).slice(0, 8);
    const exts = (extensions.length ? extensions : KINDS[kind] ?? [])
        .map(e => String(e).toLowerCase().replace(/^\./, '')).filter(e => /^[a-z0-9]{1,8}$/.test(e));
    const day = d => /^\d{4}-\d\d-\d\d$/.test(d ?? '');
    const filters = [];
    if (exts.length)
        filters.push(`(${exts.map(e => `STRENDS(LCASE(?n), ".${e}")`).join(' || ')})`);
    if (day(after))
        filters.push(`?m >= "${after}T00:00:00"^^xsd:dateTime`);
    if (day(before))
        filters.push(`?m <= "${before}T23:59:59"^^xsd:dateTime`);
    if (folder) {
        const path = GLib.canonicalize_filename(String(folder).replace(/^~\/?/, ''), HOME);
        filters.push(`STRSTARTS(?u, ${quote(`${GLib.filename_to_uri(path, null)}/`)})`);
    }
    if (!words.length && !filters.length && kind !== 'folder')
        return [];
    const isFolder = kind === 'folder' ? '?d a nfo:Folder ; nie:isStoredAs ?f .' : '';
    const file = `?f nie:url ?u ; nfo:fileLastModified ?m ; nfo:fileName ?n . ${isFolder}`;
    const query = (inside, extra) => {
        const tests = [...filters, ...extra].filter(f => f);
        return `SELECT DISTINCT ?u ?m { ${inside} GRAPH tracker:FileSystem { ${file} } ${
            tests.length ? `FILTER(${tests.join(' && ')})` : ''} } ORDER BY ${sort === 'oldest' ? '?m' : 'DESC(?m)'} LIMIT 500`;
    };
    // While typing every word must be in the name. With content, each may be in the name or the text.
    const named = words.length ? `(${words.map(w => `CONTAINS(LCASE(?n), ${quote(w)})`).join(all && !content ? ' && ' : ' || ')})` : '';
    // Ask for personal folders on their own first, so thousands of newer project files cannot crowd them out
    const own = folder ? '' : `(${PERSONAL.slice(1).map(d => `STRSTARTS(?u, ${quote(`${GLib.filename_to_uri(d, null)}/`)})`).join(' || ')})`;
    const searches = [[null, query('', [named])]];
    if (own)
        searches.unshift([null, query('', [named, own])]);
    if (content) {
        for (const w of words) {
            const match = w.replace(/[^\p{L}\p{N} ]/gu, ' ').trim();
            if (match)
                searches.push([w, query(`GRAPH ?g { ?ie fts:match ${quote(match)} ; nie:isStoredAs ?f }`, [])]);
        }
    }
    const outputs = await Promise.all(searches.map(([, q]) =>
        run(['tinysparql', 'query', '--dbus-service=org.freedesktop.LocalSearch3', '-q', q], null, cancellable)));
    const found = new Map();
    for (const [k, {out}] of outputs.entries()) {
        const inText = searches[k][0];
        for (const line of out.split('\n')) {
            const m = line.match(/^\s+(file:\/\/.*), (\d{4}-\S+)$/);
            const path = m && (found.get(m[1])?.path ?? Gio.File.new_for_uri(m[1]).get_path());
            if (!path || SKIP.test(path.slice(HOME.length)))
                continue;
            if (!found.has(m[1])) {
                const name = GLib.path_get_basename(path), low = name.toLowerCase();
                found.set(m[1], {
                    uri: m[1], path, name, time: Date.parse(m[2]),
                    own: GLib.path_get_dirname(path) === HOME || PERSONAL.slice(1).some(d => path.startsWith(`${d}/`)) ? 1 : 0,
                    starts: words.some(w => low.startsWith(w)) ? 1 : 0,
                    named: new Set(words.filter(w => low.includes(w))), hits: new Set(words.filter(w => low.includes(w))),
                });
            }
            if (inText)
                found.get(m[1]).hits.add(inText);
        }
    }
    let results = [...found.values()];
    const complete = results.filter(r => r.hits.size === words.length);
    if (all && complete.length)
        results = complete;
    for (const r of results)
        r.score = r.hits.size * 10 + r.named.size * 4 + r.starts * 5 + r.own * 8 - r.path.split('/').length;
    const byTime = (a, b) => b.time - a.time;
    const order = sort === 'newest' ? (a, b) => b.own - a.own || byTime(a, b) : sort === 'oldest' ? (a, b) => b.own - a.own || -byTime(a, b) : (a, b) => b.score - a.score || byTime(a, b);
    return results.sort(order).slice(0, limit);
}
