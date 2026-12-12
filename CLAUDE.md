# CLAUDE.md – CC Companion

> Arbeitstitel: **CC Companion**. Eine Windows-11-Desktop-App, die den Fortschritt meiner Claude-Code-Sessions anzeigt und mir einen **privaten** Ort für Ideen und To-dos pro Projekt gibt.

## 1. Ziel & Problem

Während Claude Code (CC) arbeitet, fallen mir neue Ideen für das Projekt ein. Bisher landen die in losen `.txt`-Dateien und gehen unter. Die App soll:

1. **Ideen/To-dos schnell erfassen**, einem Projekt zuordnen und später wiederfinden.
2. **Live zeigen, was CC gerade macht** (Status, letzte Aktionen, und die CC-Task-Liste, sofern CC eine führt) – pro Projekt.
3. **Ideen bei Bedarf als fertigen Prompt** in die Zwischenablage kopieren, damit ich sie CC gezielt übergebe.

### Grundregel: Privatsphäre gegenüber Claude Code
Meine Ideen/To-dos sind **nur für mich**. CC darf sie nie automatisch in seinen Kontext bekommen. Daraus folgt verbindlich:

- Alle App-Daten liegen in `%APPDATA%\CCCompanion\` – **niemals** in einem Projektordner, nie in `~/.claude/`.
- Der Datenfluss ist **einseitig**: CC → App (über Hooks). Es gibt **keinen** Kanal App → CC (kein MCP-Server, keine Dateien im Projekt, kein Hook-Output).
- Hook-Skripte geben **nichts auf stdout aus** (bei `SessionStart`/`UserPromptSubmit` würde stdout sonst in den CC-Kontext eingefügt).
- Die Hook-Installation ergänzt optional eine Deny-Regel in `~/.claude/settings.json`, damit CC den App-Datenordner nicht lesen kann (siehe 5.4). Diese Regel ist laut CC-Doku **best effort**: Sie greift für Read/Grep/Glob und erkannte Shell-Befehle wie `cat`, aber nicht z. B. für ein Skript, das CC selbst schreibt und ausführt. Sie verhindert, dass CC die Daten nebenbei aufschnappt; ein harter Schutz ist sie nicht.
- Die App verändert CC sonst **nicht** (keine `env`-Variablen, keine Modell- oder Tool-Einstellungen). Sie trägt nur ihre Hooks und die optionale Deny-Regel ein.
- Der einzige Weg zu CC ist mein bewusstes Kopieren und Einfügen („Als Prompt kopieren“).

## 2. Tech-Stack (festgelegt)

| Bereich | Wahl |
|---|---|
| Shell | **Electron** (aktuelle stabile Version) |
| Build-Tooling | `electron-vite` + **TypeScript (strict)** |
| UI | **React 18+**, **Tailwind CSS**, Icons: `lucide-react` |
| State | `zustand` |
| Datenbank | **SQLite** via `better-sqlite3` (im Main-Prozess; ab v13 mit N-API-Prebuilds, die unverändert in Electron laufen – kein Native-Rebuild nötig) |
| Lokaler Event-Server | Node `http` im Main-Prozess, nur `127.0.0.1` |
| Packaging | `electron-builder` → NSIS-Installer für Windows x64 |
| Tests | `vitest` (Logik, Hook-Parsing, DB), Playwright für Electron optional später |

Sicherheitsvorgaben Electron: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` für Renderer, typisierte IPC-API ausschließlich über `preload` (`contextBridge`). Keine Remote-Inhalte laden.

## 3. Projektstruktur (Vorschlag)

```
cc-companion/
├─ src/
│  ├─ main/                # Electron Main
│  │  ├─ index.ts          # App-Lifecycle, Fenster, Tray
│  │  ├─ windows/          # mainWindow.ts, widgetWindow.ts, taskDialog.ts
│  │  ├─ db/               # schema.ts, migrations/, repositories/
│  │  ├─ events/           # eventServer.ts, eventQueue.ts, statusMachine.ts
│  │  ├─ hooks/            # installer.ts (settings.json mergen), hook-template.js
│  │  ├─ reminders/        # scheduler.ts
│  │  └─ ipc/              # handlers.ts (typisiert)
│  ├─ preload/             # index.ts → window.api
│  ├─ renderer/            # React-App (Hauptfenster + Widget + Dialog als Routen)
│  └─ shared/              # Typen, Zod-Schemas, Konstanten
├─ resources/              # Icons
└─ CLAUDE.md
```

## 4. Datenmodell (SQLite)

```sql
projects (
  id TEXT PRIMARY KEY,          -- uuid
  name TEXT NOT NULL,
  path TEXT UNIQUE,             -- normalisierter Ordnerpfad, NULL bei reinen Ideen-Projekten
  source TEXT NOT NULL,         -- 'auto' | 'manual'
  color TEXT,
  archived INTEGER DEFAULT 0,
  created_at TEXT, updated_at TEXT
)

tasks (                         -- MEINE privaten To-dos/Ideen
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id),
  title TEXT NOT NULL,
  idea TEXT,                    -- grobe Idee, Markdown
  priority TEXT NOT NULL DEFAULT 'medium',   -- 'low' | 'medium' | 'high'
  status TEXT NOT NULL DEFAULT 'open',       -- 'open' | 'in_progress' | 'done'
  sort_order REAL,
  created_at TEXT, updated_at TEXT, done_at TEXT
)

tags (id TEXT PRIMARY KEY, name TEXT UNIQUE, color TEXT)
task_tags (task_id TEXT, tag_id TEXT, PRIMARY KEY (task_id, tag_id))

attachments (
  id TEXT PRIMARY KEY, task_id TEXT,
  file_name TEXT, stored_path TEXT,          -- Kopie unter %APPDATA%\CCCompanion\attachments\
  mime TEXT, size INTEGER, created_at TEXT
)

reminders (
  id TEXT PRIMARY KEY, task_id TEXT,
  type TEXT NOT NULL,           -- 'datetime' | 'on_cc_waiting' | 'on_cc_stop'
  fire_at TEXT,                 -- nur bei 'datetime'
  fired_at TEXT                 -- NULL = offen
)

cc_sessions (
  session_id TEXT PRIMARY KEY, project_id TEXT,
  status TEXT,                  -- siehe Status-Maschine 5.3
  status_detail TEXT,           -- z. B. Fehlertyp bei 'error', Tool bei 'working'
  title TEXT, model TEXT,       -- aus SessionStart (session_title, model), falls vorhanden
  project_dir TEXT, last_cwd TEXT,
  last_event_at TEXT, last_tool TEXT, last_prompt TEXT,
  open_tool_since TEXT,         -- PreToolUse ohne PostToolUse: Startzeit, sonst NULL
  started_at TEXT, ended_at TEXT
)

cc_events (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, event TEXT, payload_json TEXT, received_at TEXT)
cc_todos  (session_id TEXT, task_id TEXT, subject TEXT, status TEXT, sort_order INTEGER, updated_at TEXT,
           PRIMARY KEY (session_id, task_id))   -- nur befüllt, wenn CC Task-Tools nutzt
```

- Migrationen versioniert (`PRAGMA user_version`), WAL-Modus an.
- `cc_events` regelmäßig ausdünnen (z. B. > 30 Tage oder > 5000 Einträge pro Projekt löschen).
- Strikte Trennung: Tabellen `cc_*` = Daten **von** CC; `tasks`/`attachments`/`reminders` = **meine** Daten.

## 5. Claude-Code-Anbindung über Hooks

### 5.1 Ablauf
1. CC feuert einen Hook → startet `node` mit `hook.js` als Argument (Exec-Form, siehe 5.4).
2. `hook.js` liest das JSON von stdin (`session_id`, `cwd`, `hook_event_name`, `transcript_path`, je nach Event `tool_name`, `tool_input`, `prompt`, `message` …) und ergänzt `project_dir` aus der Umgebungsvariable `CLAUDE_PROJECT_DIR` (Startordner der Session; `cwd` springt dagegen bei `cd` und Worktrees).
3. POST an `http://127.0.0.1:<PORT>/event` mit Header `X-CC-Token`.
4. Ist die App nicht erreichbar (Timeout 800 ms): Event als Zeile an `%APPDATA%\CCCompanion\queue.jsonl` anhängen. Die App liest die Queue beim Start ein und leert sie.
5. `hook.js` endet **immer** mit Exit-Code 0, **ohne stdout/stderr-Ausgabe**, und braucht unter 1 s. Er darf CC nie blockieren oder Fehler melden.

### 5.2 Abonnierte Events
`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `Notification`, `Stop`, `StopFailure`, `Interrupt`, `SubagentStart`, `SubagentStop`, `TaskCreated`, `TaskCompleted`, `SessionEnd`.

Payload-Details stehen in der offiziellen Hooks-Referenz (https://code.claude.com/docs/en/hooks). Wichtige Felder:
- `SessionStart`: `source` (`startup|resume|clear|compact|fork`), optional `model`, `session_title`.
- `Notification`: `notification_type`, `message`, optional `title`.
- `Stop`: `last_assistant_message`, `background_tasks` (laufende Hintergrundarbeit).
- `StopFailure`: `error` (`rate_limit`, `server_error`, …), optional `error_details`.
- `Interrupt`: `source` (`user|session|system`), `reason` (`stop|permission_denied|rewind|other`).
- Tool-Events aus Subagents tragen `agent_id`/`agent_type` → in der Timeline als Subagent kennzeichnen.

**CC-Task-Liste (optional, nicht garantiert):** Aktuelle CC-Versionen führen auf neueren Modellen standardmäßig **keine** sichtbare Task-Liste mehr (Task-Tools sind nur bis Opus 4.7 / Sonnet 4.6 / Haiku 4.5 Standard; `TodoWrite` ist ganz abgelöst). Die App schaltet das bewusst **nicht** ein. Fortschritt zeigt sie primär über Status + Aktivitäts-Timeline. Nur wenn Task-Daten ankommen, wird zusätzlich die Liste angezeigt:
- `TaskCreated` / `TaskCompleted` (Felder `task_id`, `task_subject`) und `PostToolUse` für `TaskCreate`/`TaskUpdate` → `cc_todos` **inkrementell** pflegen (`TaskUpdate` liefert nur Änderungen, z. B. `taskId` + `status`).
- `PostToolUse` für `TodoWrite` (ältere Versionen/Opt-in) → `tool_input.todos` ersetzt die Liste komplett.
- Mapping in `shared/ccTaskTools.ts`, Parser **tolerant**: unbekannte Tools/Felder nur loggen, nie abstürzen.

### 5.3 Status-Maschine pro Session
| Event | Status | Anzeige |
|---|---|---|
| `SessionStart` | `idle` | „Bereit“ |
| `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure` | `working` | „Arbeitet …“ (+ letztes Tool) |
| `PermissionRequest`; `Notification` mit Typ `permission_prompt`, `elicitation_dialog`, `elicitation_url_dialog`, `agent_needs_input` | `waiting` | „Wartet auf dich“ |
| `Stop` mit leerem `background_tasks` | `done` | „Fertig – wartet auf nächsten Prompt“ |
| `Stop` mit nicht-leerem `background_tasks` | `background` | „Hintergrundarbeit läuft“ |
| `Interrupt` | `interrupted` | „Abgebrochen“ |
| `StopFailure` | `error` | „Fehler: <error>“ (z. B. Rate-Limit) |
| `SessionEnd` | `ended` | ausgegraut |
| `working` und > 10 min kein Event | `stale` | „Keine Rückmeldung“ |

- `PermissionRequest` kommt sofort; `Notification/permission_prompt` erst nach ca. 6 s ohne Eingabe. Beide führen zu `waiting`, doppelte Signale sind unkritisch.
- `Interrupt` gibt es erst ab Claude Code v2.1.335. Bei älteren Versionen bleibt eine per Esc abgebrochene Session auf `working`, bis der `stale`-Fallback greift oder ein neues Event kommt.
- Andere `Notification`-Typen (`idle_prompt`, `auth_success`, `quota_*` …) ändern den Status **nicht**, nur Timeline.
- `SubagentStart`/`SubagentStop`, `TaskCreated`/`TaskCompleted` ändern den Status nicht.
- Läuft ein Tool (`PreToolUse` ohne passendes `PostToolUse`/`PostToolUseFailure`, über `tool_use_id`), zeigt die UI „<Tool> läuft seit X min“ und setzt `stale` erst nach 30 min. Lange Builds/Tests sind normal.

Projekt-Status = „lautester“ Status seiner aktiven Sessions (waiting > error > working > background > interrupted > done > idle).

### 5.4 Hook-Installer (in der App: Einstellungen → „Claude Code verbinden“)
- Kopiert `hook.js` nach `%APPDATA%\CCCompanion\hook.js` und schreibt Port + zufälliges Token in `%APPDATA%\CCCompanion\hook-config.json`.
- Mergt Einträge in `%USERPROFILE%\.claude\settings.json` (User-Ebene = gilt für alle Projekte):
  - **Vorher Backup** (`settings.json.bak-<timestamp>`).
  - Bestehende Hooks **niemals überschreiben**, nur ergänzen. Eigene Einträge erkennbar machen (ein `args`-Eintrag enthält `CCCompanion`), damit Install/Deinstall **idempotent** sind.
  - **Exec-Form** verwenden: `{"type": "command", "command": "<absoluter Pfad zu node.exe>", "args": ["C:/Users/<user>/AppData/Roaming/CCCompanion/hook.js"], "async": true, "timeout": 5}`. Exec-Form läuft ohne Shell, also unabhängig von Git Bash und ohne Quoting-Probleme bei Leerzeichen/Umlauten. Pfade mit Forward-Slashes, keine Umgebungsvariablen wie `%APPDATA%`.
  - **`"async": true`** bei allen Einträgen: CC wartet dann gar nicht auf den Hook.
  - `node.exe` beim Installieren suchen (`where node`) und absolut eintragen. Fehlt Node, Installation mit verständlicher Meldung abbrechen.
  - Optional (Checkbox, standardmäßig an): `permissions.deny` um `Read(~/AppData/Roaming/CCCompanion/**)` ergänzen.
- Button „Verbindung testen“: sendet ein Fake-Event durch `hook.js` und zeigt das Ergebnis an.
- Button „Trennen“: entfernt nur die eigenen Einträge wieder.
- Ungültiges JSON in `settings.json` → abbrechen und Fehlermeldung zeigen, nichts schreiben.

### 5.5 Event-Server
- Bindet ausschließlich an `127.0.0.1`. Fester Standard-Port (z. B. `47821`). Ist er belegt, den nächsten freien nehmen und `hook-config.json` aktualisieren.
- Token prüfen, Payload mit Zod validieren, Größe begrenzen (1 MB).
- Events an den Renderer per IPC pushen (gebündelt alle 250 ms, damit UI bei Tool-Spam flüssig bleibt).

## 6. Projekte

- **Automatisch:** Unbekannter Projektordner aus einem Hook-Event → neues Projekt mit `source='auto'` und Ordnername als Name.
- **Welcher Ordner zählt:** `project_dir` (aus `CLAUDE_PROJECT_DIR`), nur als Fallback `cwd`. Davon das Git-Root nehmen. Liegt der Ordner in einem Git-Worktree (z. B. `.claude/worktrees/...` der Desktop-App), auf das Haupt-Repo abbilden (`git rev-parse --git-common-dir`). `cwd` nur als Info in der Session speichern.
- **Pfad-Normalisierung (wichtig unter Windows):** Kleinschreibung, `\` und `/` vereinheitlichen, abschließenden Slash entfernen, Git-Bash-Form `/c/Users/...` → `c:/users/...`. Liegt der Ordner in einem Unterordner eines bekannten Projekts oder hat ein Git-Root, das Git-Root bzw. das Elternprojekt verwenden.
- **Manuell:** „Projekt anlegen“ mit Name und optionalem Ordner (Ordnerauswahl-Dialog). Ohne Ordner = reines Ideen-Projekt.
- Umbenennen, Farbe setzen, archivieren. Zwei Projekte zusammenführen (für falsch erkannte Duplikate).

## 7. UI & Fenster

### 7.1 Design: minimalistisch hell
- Viel Weißraum, ruhige Typografie: `Segoe UI Variable` (Fallback `Inter`, `system-ui`).
- Hintergrund `#FFFFFF`, Flächen `#F7F7F8`, Rahmen `#E6E6E9`, Text `#1A1A1A` / sekundär `#6B6B73`, **eine** Akzentfarbe (z. B. `#4F6BED`).
- Statusfarben dezent: Arbeitet = Blau, Wartet = Amber, Fertig = Grün, Stale = Grau.
- Radius 8–10 px, dünne 1-px-Rahmen statt Schatten, kurze Übergänge (≤ 150 ms).
- **Dunkelmodus (später, Meilenstein 9):** Umschalter Hell/Dunkel als Toggle-Switch (in Sidebar oder Einstellungen), Wahl wird gespeichert. Farben deshalb nur über die Design-Tokens setzen, nie hart codieren.
- Komplette UI auf **Deutsch**; Code, Bezeichner und Commits auf Englisch.

### 7.2 Hauptfenster
- **Sidebar links:** Projektliste mit Status-Punkt und Anzahl offener eigener Tasks; oben „Alle Projekte“, unten „+ Projekt“.
- **Inhalt rechts**, zwei Bereiche (Tabs oder zwei Spalten, umschaltbar):
  - **„Meine Ideen“** (privat): Liste/Board meiner Tasks, gruppierbar nach Status, filterbar nach Tag/Priorität, Volltextsuche, Drag & Drop zum Sortieren. Großer **„+“-Button** oben rechts.
  - **„Claude Code“** (nur lesend): aktive Sessions mit Status (inkl. „<Tool> läuft seit X min“), letzter Prompt (gekürzt), Timeline der letzten Events (Tool + Uhrzeit, Subagents gekennzeichnet). Falls CC eine Task-Liste führt, zusätzlich diese mit Fortschrittsbalken (`x/y erledigt`); sonst wird der Bereich ausgeblendet.
- Visuell klar trennen, was **meins** ist und was **von CC** kommt (z. B. kleines Schloss-Symbol bei „Meine Ideen“).
- Schließen (X) minimiert in den Infobereich, statt die App zu beenden. Ohne laufende App gibt es keine Erinnerungen und keine Live-Events. Beenden über das Tray-Menü. Option „Mit Windows starten“ (`app.setLoginItemSettings`).

### 7.3 Dialog „Neue Aufgabe“ (öffnet sich nach Klick auf „+“)
Eigenes modales Fenster. Felder:

| Feld | Details |
|---|---|
| **Titel** | Pflichtfeld, Autofokus |
| **Projekt** | Dropdown mit Suche, vorausgewählt = aktuell gewähltes Projekt; „+ Neues Projekt“ direkt im Dropdown |
| **Grobe Idee** | Mehrzeilig, wächst mit, Markdown erlaubt |
| **Priorität** | Niedrig / Mittel / Hoch (Segmented Control) |
| **Status** | Offen / In Arbeit / Erledigt |
| **Tags** | Freitext mit Autovervollständigung; Vorschläge: Bug, Feature, UI, Refactor, Idee |
| **Erinnerung** | Keine / Zeitpunkt (Datum + Uhrzeit) / „Wenn CC in diesem Projekt fertig ist“ / „Wenn CC auf mich wartet“ |
| **Anhänge** | Bild per `Strg+V` einfügen, Drag & Drop, Dateiauswahl; Vorschau-Thumbnails, entfernbar |

- `Strg+Enter` = Speichern, `Esc` = Abbrechen (Rückfrage, wenn schon etwas eingegeben wurde).
- **Entwurf automatisch sichern**, damit beim versehentlichen Schließen nichts verloren geht.
- Derselbe Dialog dient zum Bearbeiten bestehender Tasks.

### 7.4 Kompaktes Widget
- Separates, rahmenloses, kleines Fenster (ca. 280 × 140 px), optional „immer im Vordergrund“, frei verschiebbar. Position und Monitor merken. Liegt die gespeicherte Position außerhalb aller aktuellen Monitore, auf den Hauptmonitor zurücksetzen.
- Zeigt: aktive Projekte mit Status-Punkt, letzte Aktion (z. B. „Bearbeitet App.tsx“) bzw. – falls vorhanden – aktuelle CC-Task und `x/y`-Fortschritt, sowie Anzahl meiner offenen Ideen.
- Kleiner „+“-Button öffnet direkt den Dialog „Neue Aufgabe“ (vorausgewählt: das Projekt mit der zuletzt aktiven CC-Session).
- Klick auf das Widget → Hauptfenster in den Vordergrund.
- Ein-/ausblendbar über das Tray-Menü und die Einstellungen.

### 7.5 Als Prompt kopieren
- Button pro Task (auch im Kontextmenü). Kopiert z. B.:

```
Neue Aufgabe für Projekt "<Projektname>":

## <Titel>
Priorität: <Hoch>  ·  Tags: <Feature, UI>

<Grobe Idee>

Anhänge:
- C:/Users/<user>/AppData/Local/Temp/CCCompanion-export/<datei>.png
```

- **Anhänge:** Da CC den App-Datenordner nicht lesen darf (Deny-Regel), Bilder beim Kopieren nach `%TEMP%\CCCompanion-export\` duplizieren und **diese** Pfade einfügen. Exportordner beim App-Start leeren, wenn er älter als 24 h ist.
- Kurzer Toast „In Zwischenablage kopiert“. Optional nach dem Kopieren fragen: „Status auf ‚In Arbeit‘ setzen?“

## 8. Erinnerungen
- Scheduler im Main-Prozess, prüft alle 30 s fällige `datetime`-Erinnerungen.
- `on_cc_stop` / `on_cc_waiting` werden durch eingehende Events des passenden Projekts ausgelöst.
- Windows-Benachrichtigung (Electron `Notification`; `app.setAppUserModelId` setzen, sonst erscheinen unter Windows keine Toasts). Klick → öffnet die Task.
- Beim App-Start verpasste Erinnerungen gesammelt als eine Benachrichtigung anzeigen.
- Zusätzlich optional (Einstellung): allgemeine Benachrichtigung „CC wartet auf dich in <Projekt>“, auch ohne verknüpfte Task.

### 8.1 Push-Nachrichten aufs Handy (iPhone/iPad)
- Die App auf dem PC schickt bei Statuswechseln eine Push-Nachricht über **ntfy** (App „ntfy“ für iOS/Android; Server standardmäßig `https://ntfy.sh`, selbst gehosteter Server möglich).
- Auslöser (einzeln abschaltbar): „Wartet auf dich“ (erst wenn der Status ca. 20 s bestehen bleibt), „Fertig“ (nur nach echter Arbeit, nicht nach `SessionStart`), „Fehler“.
- Standardmäßig **nur, wenn ich nicht am PC bin**: Windows meldet „gesperrt“ oder seit mehr als 2 min keine Eingabe (`powerMonitor`).
- Inhalt nur Projektname und Status (z. B. „shop-app: Claude wartet auf dich – Erlaubnis für Bash“), **nie** Inhalte meiner Ideen. Das Topic ist das Geheimnis: zufällig erzeugt, lang, nur lokal gespeichert. Optional Zugangs-Token.
- Einstellungsseite: ein/aus, Server, Topic (mit „Neu erzeugen“), Token, Auslöser, „Nur wenn ich nicht am PC bin“, Button „Testnachricht senden“.
- Läuft der PC oder die App nicht, gibt es keine Nachrichten (in der UI so erklären).
- Eine vollständige iPad-App ist vorerst **nicht** geplant (Daten bleiben bewusst lokal).

## 9. Meilensteine (in dieser Reihenfolge umsetzen)

1. **Gerüst:** Electron + Vite + React + TS + Tailwind, SQLite mit Migrationen, typisierte IPC, Hauptfenster mit Sidebar.
2. **Eigene Tasks:** Projekte manuell anlegen, Dialog „Neue Aufgabe“ mit allen Feldern außer Anhängen und Erinnerungen, Liste, Filter, Suche.
3. **Hooks, Teil a – Events empfangen:** `hook.js`, Event-Server, Queue, Status-Maschine, Tab „Claude Code“ mit Status und Timeline (Task-Liste nur, falls Daten kommen). Getestet mit dem Fake-Event-Generator.
4. **Hooks, Teil b – Anbindung an echtes CC:** Installer mit Backup, Verbindungstest, Trennen, automatische Projekterkennung inkl. Worktrees.
5. **Push-Nachrichten aufs Handy** über ntfy (siehe 8.1).
6. **Widget + Tray** inklusive „Schließen = Minimieren“ und Autostart.
7. **Anhänge + Als Prompt kopieren.**
8. **Erinnerungen** (Zeitpunkt und CC-Events).
9. **Feinschliff + Packaging:** NSIS-Installer, App-Icon, Einstellungsseite, Export/Backup der DB als Datei, Umschalter Hell/Dunkel (siehe 7.1).

Nach jedem Meilenstein: App starten, kurz manuell durchklicken, `vitest` grün, dann committen.

## 10. Fehlerquellen & Edge Cases (unbedingt beachten)
- **Hook darf CC nie stören:** kein stdout, immer Exit 0, harte Timeouts, `try/catch` um alles. Im Zweifel lieber ein Event verlieren als CC verzögern.
- **Mehrere parallele CC-Sessions** im selben oder in verschiedenen Projekten → alles über `session_id` schlüsseln, nicht über das Projekt.
- **Subagents:** `SubagentStop` darf den Session-Status nicht auf „Fertig“ setzen. Tool-Events mit `agent_id` stammen aus Subagents.
- **Nur lokale Sessions:** Cloud-Sessions (claude.ai/code) lesen `~/.claude/settings.json` nicht und tauchen in der App nicht auf. In der UI/Hilfe so erklären.
- **`SessionEnd`** hat in CC nur ca. 1,5 s Budget für alle Hooks → dank `async` unkritisch, Event trotzdem klein halten.
- **`/clear` und `/resume`** beenden die alte Session (`SessionEnd`) und starten eine neue `session_id` (`SessionStart` mit `source`). Beide demselben Projekt zuordnen.
- **App läuft nicht** → Queue-Datei; beim Einlesen nach `received_at` sortieren und Duplikate verwerfen.
- **`settings.json` von CC** kann Kommentare oder fremde Hooks enthalten bzw. fehlen → robust parsen, nie Daten verlieren, immer Backup.
- **CC-Updates** können Payload-Felder ändern → Zod-Schemas mit `.passthrough()`, fehlende Felder tolerieren, Rohpayload in `cc_events` speichern.
- **Pfade:** Groß-/Kleinschreibung, Laufwerksbuchstaben, Git-Bash-Pfade, Netzlaufwerke, Umlaute in Pfaden.
- **Single Instance:** `app.requestSingleInstanceLock()`; ein zweiter Start fokussiert die laufende Instanz.
- **Große Anhänge:** Limit (z. B. 20 MB pro Datei), Bilder für Thumbnails verkleinern.
- **Port belegt / Firewall:** nur Loopback, daher keine Firewall-Abfrage. Portwechsel muss im Hook ankommen (Hook liest die Config bei jedem Aufruf).
- **Hohe DPI / mehrere Monitore:** Widget-Position in DIP speichern, beim Start validieren.

## 11. Arbeitsweise für Claude Code
- Vor größeren Änderungen kurz den Plan nennen, dann umsetzen.
- Kleine, fokussierte Commits pro Meilenstein bzw. Teilfeature.
- Keine neuen Abhängigkeiten ohne Grund; bei Alternativen kurz begründen.
- **Nichts aus `%APPDATA%\CCCompanion\` lesen oder in Tests verwenden.** Für Entwicklung eine separate Dev-DB (`%APPDATA%\CCCompanion-dev\`) und einen Fake-Event-Generator (`npm run dev:events`) bauen, der realistische Hook-Payloads abspielt.
- Bei Unklarheiten zur Hook-API die offizielle Claude-Code-Doku (Hooks-Referenz) prüfen statt zu raten.
