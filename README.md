# pi-recent-sessions

Shows the most recent pi sessions on startup. Pick one, press Enter, resume it.

Shown on a plain `pi` startup only; suppressed for `--continue`, `--resume`, `--session`, `--no-session`.

```
─ Recent sessions ────────────────────────────────────────────────────
  1  Refactor auth module                       01a1ca5b · today · caster-companion
> 2  fix: docker compose build fails on nginx…  01a15531 · 3d ago · ai

 1-9 select • Enter confirm • Esc cancel
──────────────────────────────────────────────────────────────────────
```

Rows: name (or first message), short id, start age, project dir. Sorted by last activity, across all projects. The session you are in is never listed.

Keys: `1-9` or arrows to select, Enter to confirm (stages `/recent <id>` in the editor; Enter there launches), Esc or `q` to cancel.

Commands:

- `/recent [number | 8-char id]` resume a recent session; no argument opens the panel (selection launches directly there)
- `Ctrl+Shift+J` open the picker mid-session

Config (env vars):

| Variable | Default | Meaning |
|---|---|---|
| `PI_RECENT_SESSIONS_COUNT` | `5` | rows shown, 1-20 |
| `PI_RECENT_SESSIONS_KEY` | `ctrl+shift+j` | picker shortcut |

Install:

```bash
git clone git@github.com:LeoFurla/pi-recent-sessions.git ~/.pi/agent/extensions/recent-sessions
```

TypeScript is loaded directly by pi (jiti). No build, no dependencies. Delete the folder to uninstall.
