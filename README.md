# UNT Campus Event Finder

## Setup and run

### Windows (PowerShell)

```powershell
cd CampusEventFinder
```

```powershell
powershell -ExecutionPolicy Bypass -File .\install-dependencies.ps1
```

```powershell
npm start
```

### macOS / Linux

```bash
cd CampusEventFinder
```

```bash
chmod +x install-dependencies.sh && ./install-dependencies.sh
```

```bash
npm start
```

Open **http://localhost:4000**

---

**CSCE 3444 Software Engineering — Group 2**
Joshua Olaonipekun, Darrell Washington II, Stefani Ayiteyfio, Sagar Bhusal
Instructor: Hadiseh Gooran

Students miss campus events because the information is spread across emails, flyers, social media and department websites. Campus Event Finder puts it all in one place. Students browse, search and filter events, view details, save favorites, see them on a calendar, and get reminders. Approved organizers post and manage their own events. An administrator manages users and watches the risks from our Risk Management plan.

## Contents

1. [System requirements](#1-system-requirements)
2. [Installation](#2-installation)
3. [Running the app](#3-running-the-app)
4. [Demo accounts](#4-demo-accounts)
5. [Project requirements and where they are implemented](#5-project-requirements-and-where-they-are-implemented)
6. [Risk mitigation features](#6-risk-mitigation-features)
7. [Screens](#7-screens)
8. [Architecture](#8-architecture)
9. [Configuration](#9-configuration)
10. [API reference](#10-api-reference)
11. [Testing](#11-testing)
12. [Troubleshooting](#12-troubleshooting)
13. [Project documents](#13-project-documents)

---

## 1. System requirements

### To run the app

| Requirement | Minimum | Notes |
|---|---|---|
| **Node.js** | **22.13 or newer** (tested on 24.22) | Required. The database uses Node's built-in `node:sqlite` module, which older versions don't have. The app refuses to start on an older Node and says why. Get the LTS from <https://nodejs.org>. |
| **npm** | 10 or newer (tested on 11.19) | Comes with Node.js. |
| Operating system | Windows 10/11, macOS 13+, or Linux | Anything Node 22 supports. |
| Disk space | About 60 MB | Mostly `client/node_modules` (45 MB). The database and backups are well under 1 MB each. |
| Memory | About 100 MB while running | |
| Free network port | **4000** (app) and **5173** (only in development mode) | Use another port by setting `PORT` (see [Configuration](#9-configuration)). |
| Internet | Only for `npm run setup` | The app itself runs fully offline on your computer. |

**Nothing else is needed:** no separate database server, no Python, and no C/C++ build tools. SQLite is built into Node.js.

Check your versions:

```powershell
node -v
```

```powershell
npm -v
```

### To use the app (browsers)

| Browser | Supported |
|---|---|
| Chrome / Edge | Current and previous version |
| Firefox | Current and previous version |
| Safari (macOS / iOS) | 16.4 or newer |
| Chrome on Android | Current |

The layout adapts to phones, tablets and desktops (SRS §4.1, §6.3). JavaScript must be enabled.

### Software used

| Part | Technology | Version |
|---|---|---|
| Frontend | React | 18.3 |
| | React Router | 7.18 |
| | Vite (build tool) | 6.4 |
| Backend | Node.js | 22.13+ |
| | Express | 4.22 |
| Database | SQLite (built into Node, `node:sqlite`) | — |
| Tests | Node's built-in test runner (`node --test`) | — |

---

## 2. Installation

All dependencies are listed in **[dependencies.yml](dependencies.yml)**: the Node.js and npm minimums, every package with its exact locked version and purpose, and what is built in. Download them before running the app with the install script for your system.

### Windows (PowerShell)

Open PowerShell in the project folder:

```powershell
cd D:\Dipan\CampusEventFinder
```

```powershell
powershell -ExecutionPolicy Bypass -File .\install-dependencies.ps1
```

### macOS / Linux

```bash
chmod +x install-dependencies.sh && ./install-dependencies.sh
```

### What the scripts do

1. Read `dependencies.yml` and check that Node.js and npm meet the minimum versions.
   - **Windows:** if Node.js is missing or too old, the script offers to install the LTS with `winget` (it asks first). Add `-Yes` to skip the question. Afterwards, open a new terminal and run the script again.
   - **macOS/Linux:** the script tells you how to install Node.js (Homebrew, nodejs.org or nvm).
2. Download the **exact** package versions recorded in `server/package-lock.json` and `client/package-lock.json` (`npm ci`).
3. Check that every package listed in `dependencies.yml` is installed and print its version.

The first run downloads about 50 MB and takes a few minutes. You may see an `npm warn install-scripts … esbuild` message. It is normal and safe to ignore.

**Without the scripts:** if Node.js 22.13+ is already installed, `npm run setup` does step 2 only.

---

## 3. Running the app

### Normal mode

```powershell
npm start
```

This builds the web pages and starts the server. Open **<http://localhost:4000>**.

On the first run the app:
- creates the database at `server/data/campus-events.db`
- loads 16 sample events and 3 demo accounts
- takes the first automatic backup in `server/data/backups/`

Stop the app with **Ctrl + C**.

### Development mode (pages reload as you edit)

Run these in two separate terminals, then open <http://localhost:5173>:

```powershell
npm run dev:server
```

```powershell
npm run dev:client
```

### Reset the sample data

Stop the app first, then:

```powershell
npm run seed
```

Sample event dates are set relative to today, so there are always upcoming events to see.

### All commands

| Command | What it does |
|---|---|
| `.\install-dependencies.ps1` / `./install-dependencies.sh` | Check Node.js and download all dependencies (run once) |
| `npm run setup` | Download all dependencies (Node.js already installed) |
| `npm start` | Build the pages and start the app on port 4000 |
| `npm run dev:server` / `npm run dev:client` | Development mode with auto-reload |
| `npm test` | Run the 23 automated tests |
| `npm run seed` | Delete all data and reload the sample data (app must be stopped) |
| `npm run build` | Build the web pages only |

---

## 4. Demo accounts

The sample data includes these **local test accounts**. They are defined in `server/src/seed.js`, and their passwords are in the comment at the top of that file.

| Role | Log in with | What they can do |
|---|---|---|
| Student | `student@my.unt.edu` or EUID `abc1234` | Browse, search, filter, save events, calendar, reminders, settings |
| Organizer | `careers@unt.edu` | Everything a student can, plus create, edit and cancel their own events (**My Events**) |
| Admin | `admin@unt.edu` | Everything above for any event, plus the **Admin Risk Center** |

You can also create a new student account from the welcome screen.

---

## 5. Project requirements and where they are implemented

Requirement names follow `docs/02-requirements/SRS_Group2-3444.docx` and the UML design document (`docs/03-design/…finalsubmission.docx`). Each one is checked by an automated test. [docs/TRACEABILITY.md](docs/TRACEABILITY.md) gives the exact file and test for each.

### Functional requirements

| UML ID | SRS requirement | What the app does | Where | Status |
|---|---|---|---|---|
| FR1 | User Account (FR-02) | Create an account with name, UNT email, optional EUID and password. A duplicate email gets a prompt to log in instead. | Create Account | ✅ Done |
| FR2 | User Account (FR-02) | Log in with UNT email **or** EUID. Errors show next to the field. | Login | ✅ Done |
| FR3 | User Account (FR-02) | Log out | Settings → Log Out | ✅ Done |
| FR4 | Event Search (FR-01) | Search by keyword, event name, organization/group, subject/category or location | Dashboard, Explore | ✅ Done |
| FR5 | View Event Details (FR-04) | See matching results, then the full details: date, time, location, organizer, description, accessibility | Explore → Event Details | ✅ Done |
| FR6 | Save/Favorite Event | Save an event (with a confirmation pop-up) and see it in Saved Events | Event Details, Saved | ✅ Done |
| — | Filter Events (UC-03) | Filter by date (today, tomorrow, this week, next 30 days), category, location and event type | Explore | ✅ Done |
| — | Schedule Generation (FR-03) | Suggest events from the interests the user picks | Settings → Event Preferences; Dashboard → Recommended for You | ✅ Done |
| — | Schedule Conflicts (FR-05) | Warn when an event overlaps one the user already saved | Event Details | ✅ Done |
| — | Calendar View | Saved events on a month calendar. "Add to Calendar" downloads an `.ics` file for Google, Outlook or Apple Calendar | Saved → Calendar | ✅ Done |
| — | Event Reminders | Reminder on the Dashboard for saved events in the next 24 hours, plus a notice when a saved event is cancelled. The `.ics` file has a 1-hour alarm. Can be turned off in Settings | Dashboard, Settings | ✅ Done |
| — | Personal Event List | Add and remove events. Upcoming and past events are listed separately. "Remove Selected" asks for confirmation | Saved | ✅ Done |
| — | Create Event (UC-04) | Organizers publish new events | My Events | ✅ Done |
| — | Manage Event (UC-05) | Organizers edit or cancel only their own events. Admins can manage any event | My Events | ✅ Done |
| — | Administrator (use case diagram) | Manage users and organizers (change roles) | Admin → Users | ✅ Done |

### Non-functional requirements

| SRS ID | Requirement | How the app meets it | Status |
|---|---|---|---|
| N-FR-01 / §6.1 | Respond within 5 seconds | Indexed database queries; typical responses take milliseconds. Any request slower than 5 s is logged and shown on the Risk Monitor | ✅ Done |
| N-FR-02 / §6.2 | Encrypt passwords; protect accounts; restrict organizer/admin functions | Passwords hashed with scrypt and a per-user salt; signed tokens that expire; role checks on the server; login lockout; no SQL injection (bound parameters) | ✅ Done |
| N-FR-03 / §6.3 | Simple, clearly labeled interface on mobile and desktop | Layout from the Figma wireframes; bottom navigation bar on phones; dates, times and locations on every event card | ✅ Done |
| §6.4 | Back up data once a week | Automatic verified backup every 7 days (adjustable), plus "Back Up Now" | ✅ Done |
| §9 ADA | Accessible to students with disabilities | Large text, Reduce motion and High contrast settings; full keyboard use with visible focus; skip link; screen-reader labels; errors read aloud; meaning never shown by color alone | ✅ Done |
| §4.2 | Different access levels for students, organizers and admins | Three roles, enforced on the server | ✅ Done |

---

## 6. Risk mitigation features

Each risk in `docs/04-risk-management/CSCE3444 Risk Management.pdf` has a matching feature:

| Risk | Prevention | Emergency response | What the app watches |
|---|---|---|---|
| **R1** Security breaches | Hashed passwords, input validation, login lockout | Admin → Users: **Deactivate**, **Sign out everywhere**, **Reset password** (temporary password, user must change it). Users can **change their password**, which signs out their other devices | Lockouts, deactivated accounts, security reports. Users are told about failed sign-in attempts since their last visit and can see their **Recent activity** |
| **R2** Database failure | **Automatic, verified backups**, integrity check | **Maintenance mode** pauses changes; **Restore** from a backup (the current data is saved first, and you must confirm) | Database errors, integrity, overdue or failed backups |
| **R3** Server downtime | Health check, crash logging | Users see a "can't reach the server" banner that reconnects by itself, and they stay logged in | Server errors, slow requests |
| **R4** Login/registration errors | Validation, tests | Security Log lists every failed sign-in | Failed logins and registrations, login reports |
| **R5** Search errors | Literal matching, tests | Admin sees the **searches that found nothing** | Zero-result searches, search reports |
| **R6** Data saving errors | Saves **retry automatically** | Restore saved events from a backup | Save errors, saving reports |
| **R7–R10** Schedule, communication, scope, testing | — | Tracked by hand in the editable **risk register** | Manual |

**Admin Risk Center → Risk Monitor** shows every risk as **OK / Watch / Triggered** based on the last 24 hours, with the prevention steps and emergency steps from the plan. Anyone logged in can use **Report a problem** (page footer, Event Details, empty search results), and open reports show up on the matching risk.

---

## 7. Screens

These match the frames in the team's Figma file:

| Figma frame | Address | What's on it |
|---|---|---|
| 00 Style Guide | `client/src/styles.css` | UNT Green `#00853E`, dark text, light background, error red; Inter font |
| 01 Welcome | `/` | Log In / Create Account |
| 02 Login | `/login` | UNT email or EUID |
| — Create Account | `/register` | UML Figure 9 |
| 03 Dashboard | `/home` | Greeting, search, categories, reminders, upcoming and recommended events |
| 04 Explore Events | `/explore` | Search and filters, result count |
| 05 Event Details | `/events/:id` | Save Event, Add to Calendar, accessibility info, conflict warning, report incorrect info |
| 06 Saved Events | `/saved` | List (Remove Selected) or Calendar |
| 07 Settings | `/settings` | Preferences, notifications, accessibility, change password, recent activity, log out |
| 08 Save Confirmation | pop-up on Event Details | View Saved Events / Continue Browsing |
| — My Events | `/manage` | Organizer: create, edit, cancel |
| — Admin Risk Center | `/admin` | Risk Monitor, Users, Security Log, Backups & Maintenance, Reports |
| — Change Password | `/change-password` | Shown after an admin password reset |

On screens narrower than 720 px, the top menu becomes a bottom navigation bar, as described in the accessibility presentation.

---

## 8. Architecture

The app follows the three-part design in SRS §4.1: **user interface → application logic → database**.

```
CampusEventFinder/
├── package.json          one-word commands for the whole project (setup, start, test…)
├── dependencies.yml      every dependency and version
├── install-dependencies.ps1 / .sh   download and check dependencies
├── client/               user interface: React single-page app
│   └── src/
│       ├── pages/            one file per screen
│       ├── components/       navigation, event card, pop-ups, banners, report form…
│       ├── api.js            talks to the server (adds login token, retries, error messages)
│       └── auth.jsx          login state and accessibility settings
├── server/               application logic + database: Node.js / Express
│   ├── src/
│   │   ├── index.js          entry point (checks the Node version)
│   │   ├── main.js           starts the server, backups, shutdown
│   │   ├── app.js            security headers, login checks, error handling
│   │   ├── db.js             database tables and upgrades
│   │   ├── auth.js           password hashing, login tokens, lockout
│   │   ├── monitor.js        activity log, risk thresholds, risk register
│   │   ├── backup.js         backups and restore
│   │   ├── maintenance.js    maintenance mode
│   │   ├── routes/           auth, events, me (saved/settings/reports), admin
│   │   └── seed.js           sample events and demo accounts
│   ├── test/                 api.test.js, mitigation.test.js
│   └── data/                 database, backups, secret key (created on first run; not shared)
└── docs/                 course deliverables + TRACEABILITY.md
```

**Database tables:** `users`, `events`, `saved_events`, `preferences`, `issue_reports`, `risks`, `audit_log`, `app_settings`. Upgrades are applied automatically when the app starts, and existing data is kept.

---

## 9. Configuration

All settings are optional. Set them before `npm start`, for example in PowerShell:

```powershell
$env:PORT=4001; npm start
```

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | Port the app runs on |
| `DATA_DIR` | `server/data` | Folder for the database, backups and secret key |
| `DB_FILE` | `server/data/campus-events.db` | Database file |
| `TOKEN_SECRET` | generated once into `server/data/.secret` | Key used to sign login tokens (32+ characters) |
| `BACKUP_DIR` | `server/data/backups` | Where backups are saved |
| `BACKUP_INTERVAL_HOURS` | `168` (weekly, SRS §6.4) | How often automatic backups run |
| `BACKUP_KEEP` | `10` | How many automatic backups to keep (manual backups are never deleted) |

---

## 10. API reference

All endpoints start with `/api`. "user" means you must be logged in.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/health` | anyone | Server, database, maintenance and backup status |
| POST | `/auth/register` | anyone | Create an account |
| POST | `/auth/login` | anyone | Log in with email or EUID |
| GET | `/auth/me` | user | Current user and settings |
| GET | `/events` | anyone | Search and filter: `q, category, location, type, from, to` |
| GET | `/events/meta` | anyone | Filter options |
| GET | `/events/:id` | anyone | Details (plus `saved` and `conflicts` when logged in) |
| GET | `/events/:id/ics` | anyone | Calendar file |
| POST / PUT | `/events`, `/events/:id` | organizer, admin | Create / edit an event |
| POST | `/events/:id/cancel` | organizer, admin | Cancel an event |
| GET | `/me/saved` | user | Saved events |
| POST / DELETE | `/me/saved/:eventId` | user | Save / unsave |
| POST | `/me/saved/remove` | user | Remove several saved events |
| GET | `/me/recommendations` | user | Events matching your interests |
| GET | `/me/reminders` | user | Saved events in the next 24 h, cancelled saved events |
| GET / PUT | `/me/preferences` | user | Settings |
| POST | `/me/password` | user | Change password (signs out other devices) |
| GET | `/me/activity` | user | Your recent sign-ins and account changes |
| POST | `/me/reports` | user | Report a problem |
| GET | `/me/events` | organizer, admin | Events you manage |
| GET | `/admin/users` | admin | All users |
| PUT | `/admin/users/:id/role` | admin | Change role |
| POST | `/admin/users/:id/suspend`, `/reactivate`, `/revoke-sessions`, `/reset-password` | admin | Account security actions |
| GET | `/admin/security-log` | admin | Activity log |
| GET / PUT | `/admin/risks`, `/admin/risks/:id` | admin | Risk monitor; update the register |
| GET / POST | `/admin/reports`, `/admin/reports/:id/resolve` | admin | Problem reports |
| GET / POST | `/admin/backups` | admin | List / create backups |
| GET | `/admin/backups/:name/verify`, `/download` | admin | Check or download a backup |
| POST | `/admin/backups/:name/restore` | admin | Restore (body must contain `{"confirm": "<name>"}`) |
| GET / PUT | `/admin/maintenance` | admin | Maintenance mode |

---

## 11. Testing

```powershell
npm test
```

There are **23 automated tests**, and all pass:
- `server/test/api.test.js`: 14 tests, one or more per functional requirement
- `server/test/mitigation.test.js`: 9 tests for the risk mitigations (lockout, deactivation, password change, backup and restore, maintenance mode, monitoring, risk register)

Each test uses its own temporary database, so running the tests never changes your data.

---

## 12. Troubleshooting

| Problem | Fix |
|---|---|
| `Campus Event Finder needs Node.js 22.13 or newer` | Install the current LTS from <https://nodejs.org>, open a new terminal, then run `npm run setup` again. |
| `Port 4000 is already in use` | The app is already running in another window, so use that one or stop it. To run a second copy: `$env:PORT=4001; npm start`. |
| `The database is in use` when running `npm run seed` | Stop the app (Ctrl + C) first, then seed. |
| `npm warn install-scripts … esbuild` during setup | Harmless; ignore it. |
| Page shows "Can't reach Campus Event Finder right now" | The server is stopped. Start it with `npm start`. The page reconnects on its own. |
| Page shows "Maintenance: …" and saving doesn't work | An admin turned on maintenance mode. Log in as admin → Admin → Backups & Maintenance → Turn Off. |
| "Too many failed attempts" when logging in | Wait 15 minutes. This lockout is a security feature. |
| Account says it is "temporarily deactivated" | An admin must reactivate it in Admin → Users. |
| Forgot a demo password | See the comment at the top of `server/src/seed.js`, or run `npm run seed` to start fresh. |
| Want to start completely from scratch | Stop the app, delete the `server/data` folder, then `npm start`. |

---

## 13. Project documents

The `docs/` folder holds the course deliverables, unchanged:

| Folder | Contents |
|---|---|
| `01-proposal-and-team` | Project proposal, team expectations & agreements |
| `02-requirements` | Software Requirements Specification (SRS) |
| `03-design` | UML design document, wireframes, app concept |
| `04-risk-management` | Risk Management plan and register |
| `05-presentations` | TaskForce slides (system design, sprint plan, accessibility), concept deck |
| `06-evaluations` | Peer evaluation |
| `TRACEABILITY.md` | Every requirement and risk → code → test |
