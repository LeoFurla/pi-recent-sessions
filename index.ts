/**
 * pi-recent-sessions — M0 probe
 *
 * On a plain `pi` startup (fresh, empty session, TUI mode), list the most
 * recent sessions across all projects. Pick one in the dialog and confirm:
 * the extension stages `/recent N` into the editor; pressing Enter runs the
 * `/recent` command, which performs the actual session switch.
 *
 * Why the bridge: pi only exposes ctx.switchSession() on command contexts
 * (ExtensionCommandContext). Event handlers (session_start) and shortcuts
 * receive an ExtensionContext without session-control methods.
 *
 * Suppressed when a session was already chosen: --continue (loaded entries),
 * --resume (reason "resume"), --no-session (ephemeral), non-TUI modes.
 */

import {
	SessionManager,
	type ExtensionAPI,
	type SessionInfo,
} from "@earendil-works/pi-coding-agent";

/** How many recent sessions to show. */
const COUNT = 5;

/** Recently listed sessions, for stable `/recent N` numbering within a process. */
let cachedRecent: SessionInfo[] = [];

async function listRecent(): Promise<SessionInfo[]> {
	const sessions = await SessionManager.listAll();
	return sessions
		.sort((a, b) => b.modified.getTime() - a.modified.getTime())
		.slice(0, COUNT);
}

function formatDate(d: Date): string {
	return d.toISOString().slice(0, 10);
}

function preview(s: SessionInfo): string {
	const raw =
		s.name && s.name.trim() ? s.name.trim() : (s.firstMessage ?? "").replace(/\s+/g, " ").trim();
	if (!raw) return "(empty session)";
	return raw.length > 60 ? `${raw.slice(0, 59)}…` : raw;
}

function cwdLabel(cwd: string): string {
	if (!cwd) return "(no cwd)";
	const parts = cwd.replace(/\/+$/, "").split("/");
	return parts[parts.length - 1] || cwd;
}

function rowLabel(index: number, s: SessionInfo): string {
	return `${index + 1}. ${preview(s)} · ${s.id.slice(0, 8)} · ${formatDate(s.created)} · ${cwdLabel(s.cwd)}`;
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (event, ctx) => {
		if (event.reason !== "startup") return;
		if (ctx.mode !== "tui") return;

		// Suppression gates.
		if (ctx.sessionManager.getSessionFile() === null) return; // ephemeral run
		if (ctx.sessionManager.getEntries().length > 0) return; // --continue / --session loaded a session

		const recent = await listRecent();
		if (recent.length === 0) return;
		cachedRecent = recent;

		const rows = recent.map((s, i) => rowLabel(i, s));
		const choice = await ctx.ui.select("Recent sessions — pick to stage, Esc to skip", rows);
		if (choice === undefined) return;

		const index = rows.indexOf(choice);
		if (index < 0) return;

		// Bridge: switchSession is only available in command contexts.
		// Stage the command; the user's Enter executes it.
		ctx.ui.setEditorText(`/recent ${index + 1}`);
	});

	pi.registerCommand("recent", {
		description: "Resume a recent session (usage: /recent [1-5])",
		handler: async (args, ctx) => {
			const recent = cachedRecent.length > 0 ? cachedRecent : await listRecent();
			if (recent.length === 0) {
				ctx.ui.notify("No recent sessions found", "info");
				return;
			}

			const target = (n: number): SessionInfo | undefined =>
				n >= 1 && n <= recent.length ? recent[n - 1] : undefined;

			let session: SessionInfo | undefined;

			const n = Number.parseInt(args.trim(), 10);
			if (Number.isFinite(n)) {
				session = target(n);
				if (!session) {
					ctx.ui.notify(`No recent session #${n} (1-${recent.length})`, "warning");
					return;
				}
			} else {
				// No number given: picker inside the command context (may differ
				// from the startup panel if sessions changed since).
				const rows = recent.map((s, i) => rowLabel(i, s));
				const choice = await ctx.ui.select("Recent sessions", rows);
				if (choice === undefined) return;
				const index = rows.indexOf(choice);
				if (index >= 0) session = recent[index];
			}

			if (!session) return;

			const id = session.id.slice(0, 8);
			const cwd = cwdLabel(session.cwd);
			await ctx.switchSession(session.path, {
				withSession: async (ctx2) => {
					ctx2.ui.notify(`Resumed session ${id} (${cwd})`, "info");
				},
			});
		},
	});
}
