/**
 * pi-recent-sessions
 *
 * On a plain `pi` startup (fresh, empty session, TUI mode), shows a panel of
 * the most recent sessions across all projects: name/first message, short id,
 * start date and cwd. Digits 1-5 select a row, Enter confirms, Esc skips.
 *
 * Confirmation is bridged: pi exposes ctx.switchSession() only on command
 * contexts, so confirming stages `/recent <session id>` into the editor; the
 * user's Enter runs the `/recent` command, which performs the actual session
 * switch. `/recent` with a number or id prefix switches directly; bare
 * `/recent` opens the panel inside the command context.
 * Ctrl+Shift+J (override via PI_RECENT_SESSIONS_KEY) opens the panel and
 * stages the pick mid-session.
 *
 * Suppressed when a session was already chosen: --continue, --resume,
 * --session, --no-session (ephemeral), non-TUI modes.
 *
 * Config: PI_RECENT_SESSIONS_COUNT (1-20, default 5),
 *         PI_RECENT_SESSIONS_KEY (shortcut, default ctrl+shift+j).
 */

import {
	SessionManager,
	type ExtensionAPI,
	type ExtensionContext,
	type ExtensionUIContext,
	type SessionInfo,
} from "@earendil-works/pi-coding-agent";
import { Key, matchesKey } from "@earendil-works/pi-tui";

/** How many recent sessions to show. Env override: PI_RECENT_SESSIONS_COUNT (1-20). */
const COUNT = (() => {
	const raw = Number.parseInt(process.env.PI_RECENT_SESSIONS_COUNT ?? "", 10);
	return Number.isFinite(raw) ? Math.min(20, Math.max(1, raw)) : 5;
})();

/** Shortcut that opens the picker mid-session. Env override: PI_RECENT_SESSIONS_KEY. */
const SHORTCUT = process.env.PI_RECENT_SESSIONS_KEY?.trim() || "ctrl+shift+j";

/** Recently listed sessions, reused by the staged `/recent` command. */
let cachedRecent: SessionInfo[] = [];

async function listRecent(excludeSessionId?: string): Promise<SessionInfo[]> {
	const sessions = await SessionManager.listAll();
	return sessions
		.filter((s) => s.messageCount > 0) // hide freshly created/aborted empty sessions
		.filter((s) => !excludeSessionId || s.id !== excludeSessionId) // never offer the current session
		.sort((a, b) => b.modified.getTime() - a.modified.getTime())
		.slice(0, COUNT);
}

function formatDate(d: Date): string {
	return d.toISOString().slice(0, 10);
}

/** "today" / "yesterday" / "3d ago" for the recent past, plain date beyond a week. */
function formatAge(d: Date): string {
	const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
	if (days <= 0) return "today";
	if (days === 1) return "yesterday";
	if (days <= 7) return `${days}d ago`;
	return formatDate(d);
}

function preview(s: SessionInfo): string {
	const raw =
		s.name && s.name.trim() ? s.name.trim() : (s.firstMessage ?? "").replace(/\s+/g, " ").trim();
	if (!raw) return "(empty session)";
	return raw.length > 72 ? `${raw.slice(0, 71)}…` : raw;
}

function cwdLabel(cwd: string): string {
	if (!cwd) return "(no cwd)";
	const parts = cwd.replace(/\/+$/, "").split("/");
	return parts[parts.length - 1] || cwd;
}

/** Truncate plain text to `max` visible chars, adding an ellipsis. */
function clip(text: string, max: number): string {
	if (max <= 0) return "";
	return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
}

type PanelResult = { sessionId?: string; cancelled?: boolean };

/**
 * Render the recent-sessions panel as a focused custom component.
 * Digits 1-5 select, Enter confirms the selection, Esc/q cancels.
 * With no selection yet, Enter cancels (a stray Enter must not launch).
 */
async function showRecentPanel(
	ui: ExtensionUIContext,
	sessions: SessionInfo[],
): Promise<PanelResult | undefined> {
	return await ui.custom<PanelResult | undefined>((tui, theme, _keybindings, done) => {
		let selected = -1;
		let cachedLines: string[] | undefined;
		let finished = false;

		const refresh = () => {
			cachedLines = undefined;
			tui.requestRender();
		};

		const submit = (index: number | undefined) => {
			if (finished) return;
			finished = true;
			done(index === undefined ? { cancelled: true } : { sessionId: sessions[index].id });
		};

		function handleInput(data: string): void {
			// Digit select: 1..N (plain keys, no modifiers)
			if (/^[1-9]$/.test(data)) {
				const n = Number.parseInt(data, 10);
				if (n >= 1 && n <= sessions.length) {
					selected = n - 1;
					refresh();
				}
				return;
			}
			if (matchesKey(data, Key.up)) {
				selected = Math.max(0, selected - 1);
				refresh();
				return;
			}
			if (matchesKey(data, Key.down)) {
				selected = Math.min(sessions.length - 1, selected + 1);
				refresh();
				return;
			}
			if (matchesKey(data, Key.enter) || matchesKey(data, Key.return)) {
				submit(selected >= 0 ? selected : undefined);
				return;
			}
			if (matchesKey(data, Key.escape) || matchesKey(data, Key.esc) || data === "q") {
				submit(undefined);
				return;
			}
		}

		function render(width: number): string[] {
			if (cachedLines) return cachedLines;

			const w = Math.max(20, width);
			const lines: string[] = [];
			lines.push(theme.fg("accent", `─ Recent sessions ${"─".repeat(Math.max(0, w - 16))}`));

			for (let i = 0; i < sessions.length; i++) {
				const s = sessions[i];
				const isSelected = i === selected;
				const prefix = isSelected ? "> " : "  ";
				// One row: `N  preview …` padded, then a dim ` id · date · cwd` tail.
				const meta = clip(`${s.id.slice(0, 8)} · ${formatAge(s.created)} · ${cwdLabel(s.cwd)}`, Math.max(12, Math.floor(w * 0.38)));
				const budget = w - prefix.length - 3 - meta.length - 1;
				const mainRaw = `${i + 1}  ${clip(preview(s), budget)}`;
				const main = mainRaw.padEnd(Math.max(mainRaw.length, w - prefix.length - 1 - meta.length));
				if (isSelected) {
					lines.push(`${theme.fg("accent", `${prefix}${main}`)} ${theme.fg("muted", meta)}`);
				} else {
					lines.push(`${prefix}${theme.fg("text", main)} ${theme.fg("muted", meta)}`);
				}
			}

			lines.push("");
			lines.push(
				theme.fg(
					"dim",
					` ${selected >= 0 ? `selected ${selected + 1}: Enter launches, 1-${sessions.length} reselect, Esc cancel` : `1-${sessions.length} select, Enter confirm, Esc cancel`}`,
				),
			);
			lines.push(theme.fg("accent", "─".repeat(w)));

			cachedLines = lines;
			return lines;
		}

		return {
			render,
			invalidate: () => {
				cachedLines = undefined;
			},
			handleInput,
		};
	});
}

export default function (pi: ExtensionAPI) {
	let startupScheduled = false;
	let startupTimer: ReturnType<typeof setTimeout> | undefined;

	// The panel must not be opened synchronously from session_start: the TUI
	// editor is not ready yet at that point. Show it after a short delay.
	function scheduleStartupPanel(ctx: ExtensionContext, recent: SessionInfo[]): void {
		if (startupScheduled) return;
		startupScheduled = true;
		startupTimer = setTimeout(() => {
			void (async () => {
				try {
					const result = await showRecentPanel(ctx.ui, recent);
					const sessionId = result?.sessionId;
					if (sessionId === undefined) return;
					// Bridge: switchSession is only available in command contexts.
					// Stage the command with the exact session id, not a row number,
					// so the staged launch can never point at a different row.
					ctx.ui.setEditorText(`/recent ${sessionId.slice(0, 8)}`);
				} catch (error) {
					const msg = error instanceof Error ? error.message : String(error);
					try {
						ctx.ui.notify(`recent-sessions: panel failed: ${msg}`, "warning");
					} catch {
						/* session already gone */
					}
				}
			})();
		}, 400);
	}

	pi.on("session_shutdown", () => {
		if (startupTimer) clearTimeout(startupTimer);
		// Drop the cached listing: the next listing should reflect reality
		// (also clears any id staged by a panel that never launched).
		cachedRecent = [];
	});

	pi.on("session_start", async (event, ctx) => {
		if (event.reason !== "startup") return;
		if (ctx.mode !== "tui") return;

		// Suppression gates. Only offer the panel when the session has no
		// conversation yet: pi itself writes model/thinking setup entries at
		// session creation, so counting raw entries races with startup.
		if (ctx.sessionManager.getSessionFile() === null) return; // ephemeral run
		const hasConversation = ctx.sessionManager
			.getEntries()
			.some((e) => e.type === "message" && (e.message.role === "user" || e.message.role === "assistant"));
		if (hasConversation) return; // --continue / --resume / --session loaded a session

		const recent = await listRecent(ctx.sessionManager.getSessionId());
		if (recent.length === 0) return;
		cachedRecent = recent;

		scheduleStartupPanel(ctx, recent);
	});

	const openPickAndStage = async (ctx: ExtensionContext): Promise<void> => {
		if (ctx.mode !== "tui") return;
		const recent = await listRecent(ctx.sessionManager.getSessionId());
		if (recent.length === 0) {
			ctx.ui.notify("No recent sessions found", "info");
			return;
		}
		cachedRecent = recent;
		try {
			const result = await showRecentPanel(ctx.ui, recent);
			const sessionId = result?.sessionId;
			if (sessionId === undefined) return;
			ctx.ui.setEditorText(`/recent ${sessionId.slice(0, 8)}`);
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			ctx.ui.notify(`recent-sessions: panel failed: ${msg}`, "warning");
		}
	};

	pi.registerShortcut(SHORTCUT, {
		description: "Pick a recent session (stages /recent <id> in the editor)",
		handler: async (ctx) => {
			await openPickAndStage(ctx);
		},
	});

	pi.registerCommand("recent", {
		description: "Resume a recent session (usage: /recent [number | 8-char session id])",
		handler: async (args, ctx) => {
			// The current session must never appear in the list: it is the
			// most recently touched file and would sit at row 1.
			const currentId = ctx.sessionManager.getSessionId();
			const recent =
				cachedRecent.length > 0
					? cachedRecent.filter((s) => s.id !== currentId)
					: await listRecent(currentId);
			if (recent.length === 0) {
				ctx.ui.notify("No recent sessions found", "info");
				return;
			}

			const arg = args.trim();
			let session: SessionInfo | undefined;

			const n = Number.parseInt(arg, 10);
			if (Number.isFinite(n) && String(n) === arg) {
				if (n >= 1 && n <= recent.length) session = recent[n - 1];
				if (!session) {
					ctx.ui.notify(`No recent session #${n} (1-${recent.length})`, "warning");
					return;
				}
			} else if (arg.length >= 4) {
				// Resolve by session id (full or prefix); the panel stages this form.
				const matches = recent.filter((s) => s.id.startsWith(arg));
				if (matches.length === 1) {
					session = matches[0];
				} else if (matches.length > 1) {
					ctx.ui.notify(`Ambiguous session id '${arg}': be more specific`, "warning");
					return;
				} else {
					ctx.ui.notify(`No recent session matching '${arg}': run /recent to pick`, "warning");
					return;
				}
			} else if (ctx.mode === "tui") {
				const result = await showRecentPanel(ctx.ui, recent);
				if (result && !result.cancelled && result.sessionId !== undefined) {
					session = recent.find((s) => s.id === result.sessionId);
				}
			} else {
				const rows = recent.map((s, i) => `${i + 1}. ${preview(s)} · ${s.id.slice(0, 8)}`);
				const choice = await ctx.ui.select("Recent sessions", rows);
				if (choice !== undefined) {
					const index = rows.indexOf(choice);
					if (index >= 0) session = recent[index];
				}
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
