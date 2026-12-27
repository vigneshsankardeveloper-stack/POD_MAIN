# Shunya (POD_MAIN)

The server, the admin and the store, in one repository.

| Folder | What it is | Local address |
| --- | --- | --- |
| `POD_BACK_END` | Server and API (Express, MySQL) | http://localhost:3002 |
| `POD_FRONT_END` | Admin (Next.js) | http://localhost:3000 |
| `POD_STORE_FRONT` | Store for customers (Next.js) | http://localhost:3001 |

## First time

1. Install Node 22 or later and MySQL.
2. In each app, copy `.env.example` to `.env` (`.env.local` in the store) and fill in your own values. These files are never committed.
3. Run `npm run setup`.
4. In `POD_BACK_END`, create the database and your first admin login: `npm run seed -- <user name> <password> <email>`, then `npm run seed:pod`.

A database that already exists is brought up to date with the new files in `POD_BACK_END/sql`, in number order.

## Every day, from this folder

| Command | What it does |
| --- | --- |
| `npm run setup` | Installs the packages of all three apps |
| `npm run dev` | Starts all three; Ctrl+C stops them |
| `npm run server`, `npm run admin`, `npm run store` | Starts one |
| `npm test` | Runs the tests of every app that has them |
| `npm run typecheck` | Checks the types of all three |
| `npm run build` | Production build of all three |
| `npm run versions` | Checks that shared packages have the same version everywhere |
| `npm run check` | All the checks above, before you share your work |

Each app keeps its own `package.json` and `package-lock.json`, so each can still be deployed from its own folder.

## Working together

- This repository is the only place to work. The older separate repositories (POD_BACK_END, POD_FRONT_END, POD_STORE_FRONT) are already in here with their history.
- Start a branch from `dev`. A change that touches the server and the store goes in one commit.
- When the server and the store or admin change together, publish them together.
