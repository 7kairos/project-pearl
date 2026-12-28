# Pearl

Pearl is a personal assistant for university coursework, scheduling, and internship applications. It keeps each class in its own workspace and gives career chats a shared set of files.

[**Try the public showcase**](https://pearl-showcase.7kairos.workers.dev/) to watch short walkthroughs. The videos use fictional files and tracker rows, with scripted chat replies.

[![Pearl’s landing page with animated prompts and a cursor-reactive wordmark](media/pearl-landing.gif)](media/pearl-landing.mp4)

## Features

- **Coursework.** Group classes into folders, upload syllabi and lecture notes, and ask questions in chats scoped to a single class.
- **Scheduling.** Turn a plain-language request into a calendar event, set a reminder, and optionally connect Google Calendar.
- **Career.** Keep a shared résumé library, draft tailored application materials, prepare for interviews, and update a connected Google Sheets tracker.
- **Memory.** Review suggested details from a chat and choose what Pearl should keep for later.

## Run locally

Requires Node.js 24 or later.

```sh
npm ci
npm run dev
```

Open [the local preview](http://127.0.0.1:8787). It stores demo data in SQLite and simulates chat replies. Google and cloud services are optional for local development.

To preview just the public showcase, run `npx vite --config showcase/vite.config.js --host 127.0.0.1` and open the URL printed by Vite.

## Architecture

| Path                     | Purpose                                                              |
| ------------------------ | -------------------------------------------------------------------- |
| `ui/`                    | React interface for the private app                                  |
| `src/`                   | Worker routes, workspace storage, AI prompts, and provider adapters  |
| `showcase/`              | Static portfolio site, interactive wordmark, and sample walkthroughs |
| `migrations/`            | Shared D1 and SQLite schema                                          |
| `modules/` and `config/` | Assistant workflows, permissions, and project instructions           |

Vite builds the two sites separately. The hosted app verifies Cloudflare Access before serving the interface or API. D1 stores the private records, and Workers AI runs GPT-OSS 120B. The public site serves static assets, with no database or AI binding. See the [architecture notes](docs/architecture.md) for how Pearl scopes files and chat context.

## Checks and deployment

```sh
npm test
python -m unittest discover -s tests
npm run build:showcase
npm run check:worker
```

The [Cloudflare guide](docs/cloudflare.md) covers private hosting and showcase deployment. The [provider guide](docs/provider-authorization.md) covers Google Calendar and Sheets permissions. Deployment IDs stay in Git-ignored configuration. Credentials belong in Cloudflare secrets, and personal records belong in the private app or the ignored `private/` folder.
