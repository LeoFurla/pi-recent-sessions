# pi-recent-sessions

Show the most recent pi sessions on startup — pick one, press Enter, and pi resumes it.

## What you see

On a plain `pi` startup (fresh, empty session), a panel appears above the editor:

```
─ Recent sessions ────────────────────────────────────────────────────
  1  Refactor auth module
      01a1ca5b · 2026-11-11 · caster-companion
> 2  fix: docker compose build fails on nginx stage
      01a15531 · 2026-10-19 · ai
  ...

 1–5 select • Enter confirm • Esc skip
──────────────────────────────────────────────────────────────────────
```

- Rows show the session **name (or first message), short id, start date, and project dir** — the 5 most recently *touched* sessions across *all* projects (`SessionManager.listAll()`). Sessions currently open in another running pi process may appear near the top because their file is being touched live; use the id/cwd columns to tell them apart.
- **`1`–`5`** select a row (arrows work too), **Enter** confirms, **Esc** or **q** skips and keeps your fresh session.
- Confirming stages the chosen session **by id** — e.g. `/recent 01a29da3` — into the editor; your Enter runs it. (pi only exposes session switching inside command contexts — the staged command is the supported bridge. The id makes the launch exact, independent of row numbering.)

The panel is **suppressed** when you already chose a session: `pi --continue`, `pi --resume`, `pi --session …`, `--no-session`.

## Command

`/recent [number | 8-char session id]` — resume a recent session. Without an argument it opens the same panel; with a number it picks that row; with an id prefix it switches that exact session.

## Install

Clone into your extensions folder:

```bash
git clone git@github.com:LeoFurla/pi-recent-sessions.git ~/.pi/agent/extensions/recent-sessions
```

TypeScript is loaded directly by pi (jiti) — no build step, no dependencies beyond pi itself. Remove the folder to uninstall.

## Configuration

- `COUNT` at the top of `index.ts` — how many sessions the panel shows (default 5).
