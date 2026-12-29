// Turns a plain-language request into a search plan with Claude Code.
// Claude gets no tools, so it cannot read files or run anything. It only fills in this form.
import GLib from 'gi://GLib';
import {KINDS, PANELS, run} from './local.js';

export const ACTIONS = {
    'dark-on': 'Turn on dark style',
    'dark-off': 'Turn off dark style',
    'night-light-on': 'Turn on Night Light',
    'night-light-off': 'Turn off Night Light',
    'dnd-on': 'Turn on Do Not Disturb',
    'dnd-off': 'Turn off Do Not Disturb',
    'lock': 'Lock the screen',
    'suspend': 'Suspend',
    'log-out': 'Log out…',
    'power-off': 'Power off or restart…',
};

const strings = {type: 'array', items: {type: 'string'}};
const SCHEMA = JSON.stringify({
    type: 'object',
    properties: {
        answer: {type: 'string'},
        apps: strings,
        settings: {type: 'array', items: {type: 'string', enum: Object.keys(PANELS)}},
        actions: {type: 'array', items: {type: 'string', enum: Object.keys(ACTIONS)}},
        web: {type: 'string'},
        files: {
            type: 'object',
            properties: {
                keywords: strings,
                all: {type: 'boolean'},
                extensions: strings,
                kind: {type: 'string', enum: [...Object.keys(KINDS), 'folder']},
                after: {type: 'string'},
                before: {type: 'string'},
                folder: {type: 'string'},
                content: {type: 'boolean'},
                sort: {type: 'string', enum: ['relevance', 'newest', 'oldest']},
            },
        },
    },
});

const PROMPT = `You power a desktop search bar on GNOME Linux. Turn the request into a plan by filling in only the fields that help. The user sees the results and picks one; nothing runs by itself.
- files: whenever they could mean something saved on this computer (a file, photo, note, readme, document, folder, download). Prefer this over web. keywords are short single words likely to be in the file name; leave out filler, dates, and words for the type. Leave keywords empty when only type, date or place matters. Set content to true when they describe what it is about, not its name. Set all to false when keywords are alternatives, such as synonyms. kind photo is for pictures taken or saved; image also covers icons and drawings. after and before are YYYY-MM-DD. folder is relative to the home folder, such as Downloads, only if they name a place. Screenshots are in Pictures/Screenshots. sort newest when they say recent, last or latest.
- actions: whenever one of them does what they want, even if they describe it indirectly.
- settings: panels, for changing something no action covers, or as a second choice.
- apps: ids from the list, best first, to open something or do a task.
- web: a search query, only for things outside this computer.
- answer: one short sentence in the user's language, only for a general question you can answer from knowledge. You cannot see files or the system, so never claim to.
Examples:
"notes about the budget from march" -> files {keywords:["budget"], content:true, kind:"document", after:"2026-03-01", before:"2026-03-31"}
"readme for the weather app" -> files {keywords:["readme","weather"], content:true, all:true}
"my eyes hurt, it's late" -> actions ["night-light-on","dark-on"], settings ["display"]
"stop the popups" -> actions ["dnd-on"], settings ["notifications"]`;

export function claudePath() {
    return [GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'claude']), GLib.find_program_in_path('claude')]
        .find(p => p && GLib.file_test(p, GLib.FileTest.IS_EXECUTABLE)) ?? null;
}

export async function ask(text, apps, model, cancellable) {
    const claude = claudePath();
    if (!claude)
        throw new Error('Claude Code is not installed');
    const today = GLib.DateTime.new_now_local().format('%A %Y-%m-%d');
    const input = `Today: ${today}\nApps:\n${apps.map(a => `${a.id} = ${a.name}`).join('\n')}\n\nRequest: ${text}`;
    const {out} = await run([claude, '-p', '--safe-mode', '--restricted', '--tools', '', '--strict-mcp-config',
        '--no-session-persistence', '--model', model, '--effort', 'low', '--output-format', 'json',
        '--json-schema', SCHEMA, '--system-prompt', PROMPT], input, cancellable);
    let reply;
    try {
        reply = JSON.parse(out);
    } catch {
        throw new Error('Claude Code did not answer');
    }
    if (reply.is_error || !reply.structured_output)
        throw new Error(/log ?in|auth|api key/i.test(reply.result ?? '') ? 'Sign in first: run “claude” in a terminal' : 'Claude Code could not answer');
    return reply.structured_output;
}
