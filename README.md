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
```

Im Entwicklungsmodus liegen die Daten in `%APPDATA%\CCCompanion-dev\`, nie im echten App-Ordner.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/main` | Electron-Main: Lifecycle, Fenster, SQLite (`db/`), IPC-Handler (`ipc/`) |
| `src/preload` | `window.api`, typisiert über `src/shared/ipc.ts` |
| `src/renderer` | React-UI (Tailwind, zustand) |
| `src/shared` | Typen, Zod-Schemas, IPC-Vertrag, Konstanten |
| `tests` | vitest |

Neuer IPC-Kanal: in `src/shared/ipc.ts` eintragen, in `src/main/ipc/handlers.ts` mit `handle()` registrieren
und in `src/preload/index.ts` sowie `src/shared/api.ts` ergänzen. Der Typchecker meldet jede fehlende Stelle.

Schemaänderungen: neue Migration in `src/main/db/migrations.ts` anhängen (nie eine bestehende ändern).
