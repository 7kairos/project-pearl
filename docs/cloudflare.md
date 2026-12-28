# Host Pearl on Cloudflare

Pearl runs as a Worker with Static Assets, Workers AI, D1, and Cloudflare Access. Use a hostname you own and an Access policy limited to your identity. Verify the configuration with synthetic data first.

## Local preview

With Node.js 24 or later, run `npm ci` and `npm run dev`. Open [the local preview](http://127.0.0.1:8787). Vite builds the React interface into `dist/`, and the preview serves that build from loopback using the ignored `private/pearl-preview.sqlite` database. Run `npm run build` again after UI edits and refresh the preview. Its chat response is simulated. Wrangler also builds the interface as part of the Worker build.

Coursework links use the class title with a numeric suffix for duplicate URLs. Links with the original subject ID still resolve to the same subject. Bookmarked title links can change if the class is renamed.

The browser extracts PDF text in a background web worker before uploading it. Pearl stores the extracted text under the original filename. The browser accepts searchable PDFs up to 25 MB and 300 pages. Extracted text is limited to 400,000 characters and 900,000 UTF-8 bytes per file. Image-only scans need OCR or a text export before uploading.

Within a workspace, an upload with the same filename and identical extracted text uses the existing file record. Filename matching ignores capitalization. A revised file with the same name is saved separately.

## Local ChatGPT plan

Run `npm run local` and open [Pearl on this computer](http://127.0.0.1:8788). Select **Continue with ChatGPT** and complete OpenAI’s sign-in and plan-usage consent for Pearl. Eligible chat and scheduling requests use the authorized plan. Pearl displays the active connection in its header, where you can sign out or open your ChatGPT usage settings. [OpenAI’s local sign-in flow](https://developers.openai.com/siwc/token-sharing-open-source)

This mode listens only on IPv4 loopback and uses `private/pearl-local.sqlite` for its own chats, files, and calendar. It starts without hosted data or Google connectors. The authorization record is saved locally under `private/chatgpt-local/`, encrypted with Windows DPAPI under the current user on Windows or protected with owner-only permissions on Unix. The Cloudflare Worker uses a separate build entry point and its own AI binding.

## Deploy the private site

1. Run `npm ci` and sign in to Cloudflare under a dedicated Wrangler profile. Copy `wrangler.jsonc` to `wrangler.local.jsonc`. Create a private D1 database and set `account_id`, `database_name`, and `database_id` in that local file. The checked-in file uses a placeholder database ID for dry runs. [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) · [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
2. Apply the pending D1 migrations and deploy once with `workers_dev` and `preview_urls` disabled and no route. In Cloudflare One, set up Zero Trust and require Access on the intended hostname or on the Worker. Limit the Allow policy to the owner's exact email. Find the application's AUD and the Zero Trust team slug. Pearl uses them to verify the signed Access assertion on the site and API. [Worker Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [JWT validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
3. On the Worker, set `ACCESS_TEAM`, `ACCESS_AUD`, and `ACCESS_OWNER_EMAIL` as secrets using `npx wrangler secret put <NAME> --config wrangler.local.jsonc --profile pearl` for each. Enter the team slug without `.cloudflareaccess.com`. Set `workers_dev: true` in the local config to enable the Access-protected hostname, or add a protected custom domain on a zone you manage. Keep `preview_urls: false` and deploy. [Workers hostnames](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) · [Custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
4. Visit the protected hostname while signed out and confirm it requires sign-in. Sign in as the owner and ask a synthetic question that returns a code block. Verify the response is live, the code copy excludes surrounding text, and the chat survives reload. Rename it, pin and unpin it, then delete the test chat and confirm it disappears. [Workers AI model](https://developers.cloudflare.com/workers-ai/models/gpt-oss-120b/)

## Share a public showcase

The [public Pearl showcase](https://pearl-showcase.7kairos.workers.dev/) is a React site that builds to `showcase/dist` and deploys as the assets-only `pearl-showcase` Worker. It shares the Pearl logo and landing-page motion components. Vite gives the videos and posters in `showcase/media` content-based filenames so repeat visitors see updated recordings. The separate Wrangler configuration has no Worker script, API routes, database, AI, service bindings, or secrets. [Cloudflare Static Assets](https://developers.cloudflare.com/workers/static-assets/)

Copy `showcase/wrangler.jsonc` to `showcase/wrangler.local.jsonc` and set `account_id` for the deployment. To add the optional **sign-in** link, copy `showcase/.env.example` to `showcase/.env.local` and set `VITE_PEARL_OWNER_URL` to the HTTPS address of the protected app. Vite puts that link in the public page bundle. Keep credentials and tokens out of all `VITE_` settings. [Vite environment variables](https://vite.dev/guide/env-and-mode.html)

```sh
npm run build:showcase
npx wrangler deploy --dry-run --config showcase/wrangler.jsonc
npx wrangler deploy --config showcase/wrangler.local.jsonc --profile pearl
```

At sign-in, select the configured identity provider and use the account allowed by the private app's Access policy. [Cloudflare identity providers](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/)

Before sharing, open the showcase signed out and verify all three videos. Check that its API paths return 404 and that your private hostname still requires sign-in for both the site and data endpoints.

To re-record the demos on Windows, install the isolated recording tools below with Chrome available, then rebuild the showcase. The recorder starts the private UI on loopback with a fresh SQLite database. It creates sample PDFs and classes, and uses scripted chat responses, company research, and tracker rows for the recordings. Only the videos and posters go into the public assets folder. Pass `coursework`, `scheduling`, or `career` to the recorder to replace just those demos.

```powershell
npm.cmd run build
npm.cmd install --prefix private/showcase-tools --no-save playwright @ffmpeg-installer/win32-x64
$env:PLAYWRIGHT_BROWSERS_PATH = (Join-Path (Get-Location) 'private/showcase-tools/browsers')
node private/showcase-tools/node_modules/playwright/cli.js install ffmpeg
node showcase/record-demos.mjs
```

## Deploy updates

Use the local configuration for production updates. To authorize the `pearl` profile, run `npx wrangler auth create pearl --scopes account:read user:read workers:write workers_scripts:write d1:write ai:write` and complete the browser prompt. Substitute an existing profile name when one is already authorized. [Wrangler authentication profiles](https://developers.cloudflare.com/workers/wrangler/profiles/)

```sh
npm ci
npm test
npm run check:worker
npx wrangler auth activate pearl
npx wrangler whoami
npx wrangler d1 migrations list DB --remote --config wrangler.local.jsonc --profile pearl
npx wrangler d1 migrations apply DB --remote --config wrangler.local.jsonc --profile pearl
npx wrangler deploy --config wrangler.local.jsonc --profile pearl
```

Stop if a command fails or `whoami` shows a different account. Apply migrations before deploying code that depends on them. Wrangler tracks the applied filenames. After deployment, refresh the protected site and repeat the synthetic chat check. If the build reports `Cannot read directory` inside a restricted automation shell, retry the dry run from a regular PowerShell session with access to the workspace and its parent directories. [D1 migration commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/#migrations) · [Worker deploy](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy)

## Research and daily briefings

- **Employer research.** To use Brave Search, configure the server-side key with `npx wrangler secret put BRAVE_SEARCH_KEY`. Opt into research in the cover-letter form and enter the public company name, role title, and official domain. Only those fields enter the search query. Pearl filters results to the company domain and sends the retrieved excerpts and your selected context to Workers AI. If search is unavailable, paste the listing and relevant official excerpts. [Brave LLM Context](https://api-dashboard.search.brave.com/documentation/services/llm-context)
- **Daily briefings.** To activate the scheduler, set `BRIEFING_CRON_ENABLED` to `"true"` and `"triggers": { "crons": ["0 * * * *"] }`, then deploy and enable delivery in Pearl's Briefings settings. Confirm your timezone and local hour. The hourly UTC trigger delivers at the first successful run at or after that hour. The private site inbox is the destination. To pause, turn off daily delivery and save. Verify one live delivery with synthetic records after activation. [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

## Calendar reminders

Pearl shows due reminders in the site and shows a temporary notice while the page is open. To receive reminders while Pearl is closed, onboard a sending domain in [Cloudflare Email Service](https://developers.cloudflare.com/email-service/get-started/send-emails/) and verify your destination address. In Wrangler, configure `send_email` with a binding named `EMAIL` and `destination_address` set to the same address as `ACCESS_OWNER_EMAIL`. Store the sending address as `EMAIL_FROM`. Set `REMINDER_EMAIL_ENABLED` to `"true"` and use `"triggers": { "crons": ["*/5 * * * *"] }`. This single trigger also serves any enabled briefings. After deploying, explicitly enable email on the event's reminder form. Test with a synthetic event. The app can dispatch on the next successful five-minute tick. If an attempted email fails, the event shows that status; Pearl avoids automatically replaying an uncertain send. [Email bindings](https://developers.cloudflare.com/email-service/configuration/send-bindings/)

Weather is optional per event. Enter a city, qualified by state or country if ambiguous. The app checks Open-Meteo for the event hour when it is within the next seven days, and shows temperature and relevant weather advice when the forecast is available. It sends no event title or notes to the weather service. [Open-Meteo forecast](https://open-meteo.com/en/docs)

## Records and verification

Records accepts filled-in task or opportunity template JSON and batches of up to 50 records. Imports with a duplicate ID roll back. The app uses explicit record selection for chat context and keeps chat history in the tab. The hosted app stores records and briefing snapshots in D1. Removing a record excludes it from future briefs. Existing snapshots and database recovery history have their own lifetimes.

ChatGPT and the site have separate data stores. Each coursework subject keeps its own uploaded documents and chat threads. The career lanes share selected excerpts from the common file and chat library. Files are stored as extracted text; supported formats are text-based PDF, TXT, Markdown and CSV. A scan without a text layer requires an OCR text export. See [provider authorization](provider-authorization.md) for Google and LMS setup boundaries.

The landing page saves new conversations under chat history in the site's private database. Coursework, career, and landing-page chats can be renamed, pinned within their list, or deleted with their messages. Deleting a career chat removes its messages from future career context. Apply migration `0006_chat_management.sql` before deploying these controls to an existing D1 database. Restart the local preview to apply the migration to SQLite.

Coursework folder support requires `0007_coursework_folders.sql`. Moving or renaming a subject keeps the same subject ID and preserves its materials. Deleting a subject removes its own files, chats, and messages after confirmation in the app.

Run `npm test` for storage, briefing, API, and research-adapter checks, `npm run check:worker` for a bundle dry run, and `python -m unittest discover -s tests -v` for repository validation. Hosted sign-in, live model calls, search, D1 migration and scheduled delivery require appropriate account configuration.
