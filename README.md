# CC Companion

Windows-Desktop-App für private Ideen/To-dos pro Projekt und den Live-Status von Claude-Code-Sessions.
Die vollständige Spezifikation steht in [CLAUDE.md](CLAUDE.md).

## Entwicklung

Voraussetzung: Node.js 22.12+ (empfohlen 24).

```bash
npm install
npm run dev        # App mit Hot Reload starten
npm test           # vitest
npm run typecheck
npm run build      # Typecheck + Produktions-Build nach out/
npm run dev:events # spielt realistische Claude-Code-Events in die Dev-App (-- --fast für ~7 s)
```

### Claude-Code-Events

`src/main/hooks/hook.cjs` ist das Hook-Skript, das Claude Code aufruft. Es schickt jedes Event an den
lokalen Event-Server der App (`127.0.0.1`, ab Port 47821, Token aus `hook-config.json`) und legt es in
`queue.jsonl` ab, wenn die App nicht läuft. Beim Start liest die App die Queue ein.
Mit `npm run dev:events` lässt sich das ohne echtes Claude Code testen.

Mit echtem Claude Code verbindet die Seite **Einstellungen → Claude Code verbinden**: Sie kopiert das Hook-Skript
als `hook.js` in den Datenordner und trägt es in `~/.claude/settings.json` ein (Backup vorher, nur eigene Einträge,
„Trennen“ entfernt sie wieder). Achtung: Auch die Dev-App trägt sich dort ein, dann mit Pfad auf `CCCompanion-dev`.

Im Entwicklungsmodus liegen die Daten in `%APPDATA%\CCCompanion-dev\`, nie im echten App-Ordner.

## Push-Nachrichten aufs Handy

Einstellungen → „Benachrichtigungen aufs Handy“: App **ntfy** auf dem iPhone installieren, das angezeigte Topic abonnieren, „Aktiv“ anhaken, speichern, Testnachricht senden. Gesendet werden nur Projektname und Status (wartet ≥ 20 s / fertig / Fehler), standardmäßig nur, wenn du nicht am PC bist.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/main` | Electron-Main: Lifecycle, Fenster, SQLite (`db/`), IPC-Handler (`ipc/`), Event-Server und Queue (`events/`), Hook-Skript (`hooks/`) |
| `src/preload` | `window.api`, typisiert über `src/shared/ipc.ts` |
| `src/renderer` | React-UI (Tailwind, zustand) |
| `src/shared` | Typen, Zod-Schemas, IPC-Vertrag, Konstanten |
| `tests` | vitest |

Neuer IPC-Kanal: in `src/shared/ipc.ts` eintragen, in `src/main/ipc/handlers.ts` mit `handle()` registrieren
und in `src/preload/index.ts` sowie `src/shared/api.ts` ergänzen. Der Typchecker meldet jede fehlende Stelle.

Schemaänderungen: neue Migration in `src/main/db/migrations.ts` anhängen (nie eine bestehende ändern).
