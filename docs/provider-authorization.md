# authorize pearl's providers

The Cloudflare site and the ChatGPT Project have separate permissions. The live site connects to one shared Google Calendar and one shared Google Sheet through a dedicated Google service account. Google authorizes each resource through its sharing settings. Pearl keeps the credentials in Cloudflare Worker secrets and uses write scopes for calendar saves and explicit tracker changes. [Google service account permissions](https://developers.google.com/workspace/guides/create-credentials#service-account)

## connect your calendar and tracker

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project for Pearl. Enable the **Google Calendar API** and **Google Sheets API**. Under **IAM & Admin → Service Accounts**, create a dedicated service account for Pearl. Leave project roles and domain-wide delegation unset. Copy the service account's email. [Create a service account](https://developers.google.com/workspace/guides/create-credentials#service-account)
2. In Google Calendar, open **Settings and sharing** for the calendar you want. Add the service account email under **Share with specific people or groups**. Choose **See event details** for a read-only installation, or **Make changes (see private events as free/busy)** for event editing. Copy **Calendar ID** from **Integrate calendar**. [Share a Google calendar](https://support.google.com/calendar/answer/37082)
3. Open the internship tracker in Google Sheets, click **Share**, and add that same address as **Editor** to enable **add listing** and **update status**. Use **Viewer** for a read-only connection. Use the ID between `/d/` and `/edit` in the sheet's URL. Pearl recognizes the company, role, and status headers within the first 2,001 rows and uses the first tab unless `GOOGLE_TRACKER_TAB` specifies one. [Share a Google file](https://support.google.com/drive/answer/2494822)
4. In Google Cloud, open the service account's **Keys** tab and create a JSON key. Keep the download outside the repository and upload it directly to Cloudflare as shown below. Remove the download after upload and verification. If Google blocks external sharing or key creation, ask the Google Workspace administrator whether the specific access is allowed. [Create and manage service account keys](https://cloud.google.com/iam/docs/keys-create-delete)

From the Pearl repository in PowerShell, with the production configuration in `wrangler.local.jsonc` and the `pearl` profile authorized:

```powershell
$pearlGoogleKeyPath = Read-Host 'Local path to the downloaded service account JSON'
Get-Content -Raw -LiteralPath $pearlGoogleKeyPath | npx.cmd wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON --config wrangler.local.jsonc --profile pearl
npx.cmd wrangler secret put GOOGLE_CALENDAR_ID --config wrangler.local.jsonc --profile pearl
npx.cmd wrangler secret put GOOGLE_TRACKER_ID --config wrangler.local.jsonc --profile pearl
```

Paste the calendar and tracker IDs at their respective prompts. To specify a sheet tab, set the `GOOGLE_TRACKER_TAB` secret with the same configuration and profile. Refresh the site. Google events appear under **scheduling** alongside Pearl events. Open **career → internship tracker** to check the sheet. To let a career chat use relevant tracker rows, select the checkbox in that chat before sending the message.

With `GOOGLE_CALENDAR_WRITE_ENABLED` set to `"true"` and Google event editing granted, **tell pearl what to plan → add to calendar** saves clearly dated and timed new events directly to Google. Requests with missing details, recurring requests, and proposed changes to existing events stay in review. Open a Google event to edit it or confirm **delete event** to remove it from the connected Google calendar. Pearl refreshes Google's events when Scheduling opens or regains focus, and every minute while it's open. A timed Google event without an end time is saved for one hour. Google Calendar handles reminders for its events.

Set `GOOGLE_OVERLAY_CALENDAR_ID` to show a second calendar in Pearl. Its events are labeled read-only, and all Google writes target `GOOGLE_CALENDAR_ID`. The overlay does not subscribe to or import anything into your Google calendar.

To disconnect a source, remove the service account's access from that calendar or sheet. Delete or rotate its Google key and update or remove the Cloudflare secret if you retire the service account.

## other providers

| provider   | where you authorize it                                                                                                                                                                          | initial access                                                                                                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gmail      | When Pearl has a Gmail connector, select **connect gmail**, sign in with the intended account, and review Google's consent screen. A school-managed account may require administrator approval. | Mailbox read-only access is a restricted scope. Start with user-supplied message excerpts if you do not want mailbox-wide read access or cannot obtain approval. [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) |
| campus lms | Ask the campus LMS team about an approved course export.                                                                                                                                        | Upload the syllabus and relevant files to the matching coursework subject.                                                                                                                                                                         |

If you want only reminders, you can use Pearl's internal calendar right away and configure [Cloudflare email delivery](cloudflare.md) independently of Gmail mailbox access. For a ChatGPT-only workflow, use the Apps settings and official sign-in prompts for any apps your workspace makes available. Those permissions belong to ChatGPT.
