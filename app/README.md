# Kingdom 2194

Full rebuild — same Supabase database as before (no DB changes needed), fixes:

- **Power** is no longer treated as a "gain" stat. It's pinned to the baseline (matchmaking) snapshot for the main account only, so a scan missing the Power column, or a linked farm account, can never zero it out or inflate it.
- **Renaming a governor in-game no longer breaks anything.** Every lookup — search, Top 15 kills, Top 10 deaths, Rankings, the Kingsland Reminder — is now built from one shared function (`lib/aggregate.js`) that keys strictly by `governor_id` and displays the name pinned from the baseline snapshot.
- Upload now warns in the admin panel if a big share of an uploaded file's rows come back all-zero, so a bad scan export gets caught before it goes live.

## Environment variables (Vercel → Settings → Environment Variables)

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_PASSWORD`
- `DISCORD_WEBHOOK_URL` (MGE applications)
- `TELEPORT_WEBHOOK_URL` (Pass 7 Teleport)
- `ANNOUNCEMENT_WEBHOOK_URL` (Kingsland Reminder)

## Deploying

1. Delete everything in your GitHub repo and drag this entire folder back in (don't drag just the changed files — GitHub's web uploader has silently missed nested files before).
2. Vercel will pick up the push and redeploy automatically. If it doesn't, click **Redeploy** on the latest deployment.
3. No Supabase/database changes are needed — the table structure is unchanged.

## Discord `/fort download` command

Lets anyone in your Discord server (or just one role) pull the fort tracker as a CSV:

`/fort download summarize:True start_date:01/12/2026 end_date:31/12/2026`

- `summarize` — True (default): one row per governor, totalled over every week in range. False: one row per governor per week.
- `start_date` / `end_date` — `DD/MM/YYYY`, UTC, both optional. `DDMMYYYY` also works, and an optional `@HHMM` time can be added. Without a time, start means 00:00 and end means the end of that day.
- Dates match the day each weekly fort sheet was **uploaded** (fort sheets have no per-player timestamps).
- Only the person who ran the command sees the reply and file.

This is a separate Discord application from your Hero Scrolls Titlebot (that bot belongs to its own developer, so you can't add commands to it). Your Titlebot keeps working exactly as before.

### One-time setup

1. Go to https://discord.com/developers/applications → **New Application** → name it (e.g. "Kingdom 2194 Fort").
2. On **General Information**, copy the **Application ID** and the **Public Key**.
3. On **Bot** → **Reset Token** → copy the token (keep it private; it is only used for step 6).
4. **Vercel → Settings → Environment Variables**, add:
   - `DISCORD_PUBLIC_KEY` = the Public Key
   - `DISCORD_ALLOWED_ROLE_ID` = *(optional)* a role ID, to limit the command to that role (enable Developer Mode in Discord → right-click the role → Copy Role ID). Leave out to allow everyone.
   Then **Redeploy**.
5. Back in the Developer Portal → General Information → **Interactions Endpoint URL** = `https://YOUR-SITE.vercel.app/api/discord` → Save. Discord tests it; if it says it can't verify, check the Public Key and that the redeploy finished.
6. Register the command (once, on any computer with Node 18+, from this project folder):
   `DISCORD_APP_ID=your_app_id DISCORD_BOT_TOKEN=your_token node scripts/register-discord-command.mjs`
   (Add `DISCORD_GUILD_ID=your_server_id` to make it appear instantly in just your server; otherwise it can take up to an hour.)
7. Invite the app to your server: Developer Portal → **OAuth2 → URL Generator** → tick `applications.commands` (and `bot`) → open the URL → pick your server.

No new Discord permissions or always-on hosting are needed. The token is never stored on the website.
