# Algo Vault

Desktop app (Tauri 2 + React) that imports MetaTrader 5 Strategy Tester Excel reports (.xlsx),
saves them as plain JSON files on disk and builds the report views.

## Run

`yarn install` once, then `yarn dev`: this opens the desktop app window (Tauri). Vite starts by itself in the
background as the app's frontend, so there is no separate web step. `start.bat` (Windows) and `./start.sh`
(macOS / Linux) do both commands for you.
Requirements: Node 20+, Yarn, Rust (https://rustup.rs) and the Tauri prerequisites for your OS
(https://tauri.app/start/prerequisites/). The first run compiles the Rust side and takes a few minutes.

Installer build: `yarn build` (runs `tauri build`; the installer lands in `src-tauri/target/release/bundle`).
`yarn web:dev` / `yarn web:build` are only the frontend half and are used internally by those two commands.

## Where the data is saved

No database is used. Each report is one JSON file in the app data folder of the OS
(`index.json` for the library list, `reports/<id>.json` for the trades). The sidebar shows the
exact folder and has a "Show folder" button. Back up or move reports by copying that folder.

## Bulk upload

"Add Excel reports" accepts many .xlsx files at once (or drop them on the window). Each file shows
its progress, a failing file does not stop the others, and files already in the library
(same name, trade count and net profit) are skipped.

## Tests

`yarn selftest path/to/report.xlsx` checks parsing and file storage in Node.
