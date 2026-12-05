# Family Tree

A private family tree styled like an old family library: parchment, ink and gold leaf.
Everyone has their own account, can belong to several family trees and maintains them together with the family, on phones and computers alike. See [docs/accounts.md](docs/accounts.md).

The interface speaks German, English, French and Spanish; see [docs/i18n.md](docs/i18n.md).
It comes in two designs, classic (parchment) and modern, each light, dark or automatic; see [docs/themes.md](docs/themes.md).

## Features

- **Clear tree without connector nodes.** [ELK](https://eclipse.dev/elk/) computes the layout in a web worker: generations in rows, couples side by side, siblings and their families ordered by age. The order follows a pedigree chart: the husband's family on the left, the wife's on the right, side branches on the outside (`app/src/family/layout/order.ts`).
- **Gold line:** tapping a person highlights their ancestors and descendants.
- **Views:** the whole family, "my line", or the line of any person. The reach of a line is adjustable: generations up and down, plus siblings, cousins or all blood relatives.
- **Relation:** pick two people and the tree shows only the path between them, with the kinship term in both directions and their common ancestors.
- **"How are we related?"** After choosing "that's me", every person shows who they are to you, e.g. "your great-grandfather" or "your second cousin". For members whose invitation named their person (or whose "that's me" was confirmed) it is set on every device; otherwise it is remembered on the device only. Kinship is computed live, never stored with the data.
- **Search** that jumps straight to the person.
- **Guided tour on the first visit:** "who are you?", then step by step on your own entry: complete details, add a photo, add a child, your own line, the relation view. Every step can be tried or skipped; restart it from the menu.
- **Add relatives** right from the info sheet: child, spouse, parent.
- **Photos and documents** per person; photos are scaled down before upload.
- **Daylight and candlelight** (light and dark theme).
- **Four languages:** German, English, French and Spanish, including kinship terms, dates and the calendar subscription. Chosen on the sign-in page or in the menu, otherwise taken from the browser.
- **Upcoming birthdays** in the menu: all living people with a complete date of birth, grouped by month, with their age and, after "that's me", the kinship; a tap jumps to the person.
- **Birthdays as a calendar subscription** (calendar button under "upcoming birthdays" and at the end of the tour): for iPhone/Mac, Google Calendar, or as a link for Outlook and others. All-day events "🎂 Name (age)" with a reminder at 9 a.m.; new entries appear automatically. Either the whole family or only your own line; person and scope are part of the link:

  ```
  /api/kalender/<token>.ics?linie=<id>&vorfahren=alle&nachkommen=2&seiten=cousins
  ```

  `vorfahren`/`nachkommen` (ancestors/descendants): number of generations or `alle` (all); `seiten` (collateral lines): `keine` (none), `geschwister` (siblings), `cousins` or `alle`. Without `linie` the whole family. `lang` (`en`, `fr`, `es`) sets the language of the event texts; without it they are German. The route and parameter names stay German so existing subscriptions keep working.

- **Deceased, date unknown:** an "is deceased" switch when editing ("already deceased" when adding); the date of death becomes optional. The card shows e.g. "1888–†" and the person drops out of birthdays and the calendar.
- **Export as PDF** from the menu: your line, a relation or the whole family, portrait or landscape, A4 to A1 or as a 40 × 50 cm poster. Either the tree itself or, for the wall, a directory: the oldest generations as a small tree and everyone below by generation and family with dates, places, job and home, the font as large as the sheet allows, three levels of detail. Also saves the sheet as a JPG at print resolution for photo services that do not take PDFs. Moderators and admins can turn it into a QR poster: the image is stored and the QR code printed on it leads to this image only, without signing in and never to the tree; admins find every QR poster on the admin page, with its code, the JPG and its settings to open as a template. A print-ready sheet with gold frame, your own title and date, saved through the print dialog ("Save as PDF") so everything stays vector-sharp.
- **Country flag** for every person with a country of origin.
- **Download** the tree with all photos as a ZIP file from the menu. Admins import such files (or older JSON backups) as new trees, moderators can replace their tree with one.
- **Undo** right after every change, and a **history** for moderators and admins: every earlier version with what changed and who changed it, to restore or download.

## Security and data

- Personal accounts with email and password; admins, and moderators, editors and viewers per tree; invitation links from admins and moderators, each for a person in the tree; optional email verification and mail over SMTP ([docs/accounts.md](docs/accounts.md)).
- Access by **blood line**: members can be limited to one or more blood lines; three levels per person (edit, details only, view only; details only where further family lines hang on), with a preview tree, help with examples, "view as" and requests for more access ([docs/accounts.md](docs/accounts.md)).
- Signed session cookies (HMAC) that can be ended everywhere at once, and throttling against password guessing.
- The server validates every tree before saving, and only saves if nobody changed the tree on another device in the meantime.
- Automatic backups: before **every** change (with a note about what changed, e.g. "edited: Karl Niehren") and daily, by the app itself on an own server or by GitHub Actions on Vercel (see [Deployment](#deployment)). Pre-change backups are kept for 90 days, daily ones for a year, manual ones forever.
- Emergency tools in the Supabase SQL editor (schema `admin`, not reachable through the API):

  ```sql
  select * from admin.backups limit 20;              -- latest backups
  select admin.restore(NUMBER);                      -- preview only: what would happen?
  select admin.restore(NUMBER, true);                -- actually restore (the current version is backed up first)
  select admin.backup('before the family reunion');  -- manual backup of every tree
  select admin.invite_admin('you@example.org');      -- one-time link for another admin
  ```

  Replace `NUMBER` with the `id` from the list. The placeholder is there on purpose so the lines cannot be run unchanged by accident. Without `true` the function only shows a preview and changes nothing.

- Photos and documents are not deleted right away when someone removes them: the daily job only deletes a file once neither the current tree nor any backup refers to it (and it is older than a week), so restored versions keep their images. If a file is missing anyway, the app shows initials or "Bild fehlt" (image missing).

- Calendar apps cannot sign in, so the subscription is protected only by a secret token in the link (`trees.calendar_token`). Anyone with the link sees names and birthdays; "create new link" invalidates the old one. Members who see only their part of a tree get a link of their own instead (`memberships.calendar_token`): its feed holds just the people they see at the time it is fetched, and only they can renew it.

- Every endpoint and who may use it: [docs/security.md](docs/security.md).
- The database (Supabase) is only accessed server side with the service role key; the public roles have no rights.
- Photos and documents lie in a private storage bucket. The app serves them at `/api/media/…` only to people who may see the tree, so Supabase does not need to be reachable from the internet ([docs/supabase.md](docs/supabase.md)).

## Development

```bash
cd app
npm ci
npm run dev        # http://localhost:3000
npm test           # tests (kinship, layout, session, data validation)
npm run typecheck
npm run lint       # ESLint 9 (eslint.config.mjs)
npm run format     # Prettier
```

The same checks run in CI on every merge request and before every deploy (job `test`).

Environment variables (locally in `app/.env.local`, on the server in `prod.env`, template: `example.env`):

```
SUPABASE_URL=…
SUPABASE_SERVICE_ROLE_KEY=…
# optional, derived from the service role key otherwise:
SESSION_SECRET=…
# optional: let anyone sign up with a tree of their own (default: off, people join by invitation)
ALLOW_REGISTRATION=true
# optional: outgoing mail for invitations, password resets and verification (see docs/accounts.md)
MAIL_ENABLED=true
SMTP_HOST=…  SMTP_PORT=587  SMTP_USER=…  SMTP_PASSWORD=…  MAIL_FROM=…
APP_URL=https://tree.example.org
REQUIRE_EMAIL_VERIFICATION=true
# optional: number of own reverse proxies in front of the app (default 1 = one nginx; 0 = none)
TRUSTED_PROXIES=1
```

Code comments, test names and documentation are in English. User-facing texts live in `app/src/i18n/messages/` ([docs/i18n.md](docs/i18n.md)).

## Deployment

### Vercel with Supabase cloud

- Vercel project settings: **Root Directory** `app` (framework Next.js, build command from `package.json`, Node 24).
- Environment variables in Vercel: `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`) and `SUPABASE_SERVICE_ROLE_KEY`, plus `APP_URL` with the public address and the optional ones listed under [Development](#development). `TRUSTED_PROXIES` stays at its default of 1: Vercel itself puts the visitor IP into `X-Forwarded-For`.
- Keep-alive and daily backup run in GitHub Actions (`.github/workflows/keep-alive.yml`) with the repository secrets `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Serverless functions cannot keep a timer, so on Vercel the app does not run the daily job itself; `scripts/daily-backup.mjs` does the same work (keep it in step with `app/src/lib/dailyJob.ts`).
- The admin link of a fresh installation (see [Database](#database)) appears in the Vercel runtime logs (filter for `[setup]`).
- Vercel limits a request body to about 4.5 MB, so importing a large ZIP with photos only works on an own server.

### Own server

Through GitLab CI (`.gitlab-ci.yml`):

1. Merge request or push to `main` → job `test` (typecheck, lint, formatting, tests) and job `audit` (`npm audit`, warning only).
2. Push to `main` once `test` passes → BuildKit (rootless) builds `app/Dockerfile` and pushes the image to `registry.lptzocker.com/lptzocker/family-tree/family-tree:latest`.
3. The `deploy` job then copies `docker-compose.yml` and `deploy_tools/deploy_prod.sh` to the server and restarts the container (`prod.env` lives in `~/family-tree/` there).

CI/CD variables of the project: `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_PRIVATE_KEY` (base64) and `SSH_KNOWN_HOSTS`, the server's host keys. Without `SSH_KNOWN_HOSTS` the job fetches the keys on every run and trusts whichever server answers. To set it, run `ssh-keyscan -p <port> <host>` and compare the fingerprints (`ssh-keygen -lf <file>`) with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the server itself; then store the output as the variable (not masked, it is public).

The image contains only the standalone Next server (`output: 'standalone'`), runs as user `node` and reports its state to Docker through `/api/health` (`docker ps` shows `healthy`).

Optionally add a weekly schedule for `main` in GitLab under _Build → Pipeline schedules_: scheduled pipelines only run `audit` and warn about new critical vulnerabilities. No build, no deploy.

### Database

The app needs a Supabase instance (self-hosted or cloud); it only talks to it through
`SUPABASE_URL` and the service role key and never needs database admin rights.
Scripts are run by hand in the Supabase SQL editor (or with `psql`). Each one runs in
a single transaction, so a failure changes nothing.

- **New installation:** run [`supabase/setup.sql`](supabase/setup.sql), then start the
  app. Nobody can sign in yet, so the app writes a one-time link for the first admin
  to its log:

  ```bash
  docker logs family-tree-app | grep setup
  ```

  Open the link (valid for 7 days) and create your account; create or import a tree on
  `/admin` and invite people under "Manage <tree>" in the menu.

- **Installations from before `setup.sql`** (the original version with one shared
  password per family, and every later state up to personal accounts): back up the
  database, then run [`supabase/migrations/v1_from_legacy.sql`](supabase/migrations/v1_from_legacy.sql)
  once and deploy the new app. Trees, backups, accounts and open invitations are taken
  over; the result is identical to a new installation. Older app versions do not work
  with it any more. Without accounts yet, the admin link appears in the log as above.
- **Updates:** when a new version needs database changes, it comes with a script
  `supabase/migrations/vN_….sql`, and the log, the admin page and the sign-in page say
  which version is missing. Run the missing scripts in order. `setup.sql` always
  creates the current version directly.

Every migration checks the version it starts from and refuses to run on any
other database. `supabase/check.sh` verifies that `setup.sql` and the migrations lead to exactly the
same schema (CI runs it whenever something under `supabase/` changes).

**Notes:**

- Optionally set `SESSION_SECRET` (at least 32 characters) in `prod.env`. Without it the key is derived from the service role key. Changing it signs everyone out once.
- The app must be served over HTTPS because the session cookie is `Secure` in production.
- nginx has to append the visitor IP to `X-Forwarded-For` (`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`, already part of `proxy_params`). The app only trusts the last entry; the visitor can forge the beginning.
- With HTTP basic auth in front of the app, `location /api/kalender/` needs `auth_basic off;`. Calendar apps cannot sign in; the link is protected by its secret token.
- The same goes for QR posters: `location /p/` and `location /api/poster/` need `auth_basic off;`, or the printed codes ask for a password. Their images lie in the storage bucket under `posters/`; when moving to another host, take that folder (and the `posters` table) along, and keep the domain, and every printed code keeps working.

**Daily job:** the app server runs it itself every night at 03:00 UTC (`app/src/lib/dailyJob.ts`), so no cron is needed. It adds a daily version of every changed tree, prunes old versions, empties the trash after 30 days and removes files nothing refers to any more. It only uses the Supabase API with the app's key and reports one line to the log (`docker logs family-tree-app | grep daily`). A cron line for `scripts/daily-backup.mjs` can go; the script stays for Vercel (see above).

`app/scripts/keep-alive.mjs` is only needed for free Supabase cloud projects, which are paused after 7 days without activity. Self-hosted instances do not need it.

## Project structure

| Folder                         | Contents                                                              |
| ------------------------------ | --------------------------------------------------------------------- |
| `app/src/family/`              | Tree logic without UI: relations, kinship terms, editing, layout      |
| `app/src/components/tree/`     | Tree view: cards, lines, zoom                                         |
| `app/src/components/person/`   | Info sheet, editing, adding relatives                                 |
| `app/src/components/print/`    | PDF export (print sheet)                                              |
| `app/src/components/relation/` | Relation view: pick two people, kinship term                          |
| `app/src/components/app/`      | Data state, header, search                                            |
| `app/src/components/ui/`       | Design-system building blocks                                         |
| `app/src/i18n/`                | Languages: detection, texts, provider                                 |
| `app/src/styles/themes/`       | Designs (themes): colours, fonts and styled parts, see docs/themes.md |
| `app/src/themes/`              | Theme choice: list of themes, cookies, provider                       |
| `app/src/pages/api/`           | Accounts, trees, uploads, calendar, administration                    |
| `app/src/lib/`                 | Server side: database, accounts, sessions, mail, throttling           |
| `app/scripts/`                 | Maintenance scripts (keep-alive, daily backup on Vercel)              |
| `supabase/`                    | `setup.sql` for new databases, `migrations/` for existing ones        |

## Roadmap

1. ~~English codebase (comments, tests, documentation).~~
2. ~~Multilingual interface: German, English, French, Spanish.~~
3. ~~Personal accounts: sign-in with email, admins, invitation links, several trees per user, optional email verification and outgoing mail via SMTP.~~
