import { isAdmin } from "../../../../lib/checkAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Open /api/admin/register-discord in your browser while logged in to /admin.
// It registers (or refreshes) the /fort download command with Discord.
// Needs Vercel env vars: DISCORD_APP_ID, DISCORD_BOT_TOKEN
// Optional: DISCORD_GUILD_ID (command shows up instantly in just that server)

const command = {
  name: "fort",
  description: "Fort tracker tools",
  options: [
    {
      type: 1,
      name: "download",
      description: "Download the fort tracker as a CSV file",
      options: [
        {
          type: 5,
          name: "summarize",
          description: "True = one total row per governor. False = one row per governor per week. Default True.",
          required: false,
        },
        {
          type: 3,
          name: "start_date",
          description: "First date to include, DD/MM/YYYY (UTC). Leave empty for the earliest week.",
          required: false,
        },
        {
          type: 3,
          name: "end_date",
          description: "Last date to include, DD/MM/YYYY (UTC). Leave empty for the latest week.",
          required: false,
        },
      ],
    },
  ],
};

const page = (msg, status = 200) =>
  new Response(`<pre style="font:16px monospace;padding:24px;white-space:pre-wrap">${msg}</pre>`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });

export async function GET() {
  if (!isAdmin()) return page("Not logged in. Log in at /admin first, then open this page again.", 401);

  const appId = process.env.DISCORD_APP_ID;
  const token = process.env.DISCORD_BOT_TOKEN;
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!appId || !token) {
    return page("Missing DISCORD_APP_ID or DISCORD_BOT_TOKEN in Vercel environment variables. Add them, redeploy, and try again.", 400);
  }

  const url = guildId
    ? `https://discord.com/api/v10/applications/${appId}/guilds/${guildId}/commands`
    : `https://discord.com/api/v10/applications/${appId}/commands`;

  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const text = await res.text();
  const ok = res.status === 200 || res.status === 201;
  const safe = text.replace(/</g, "&lt;");
  return page(
    ok
      ? `SUCCESS (${res.status}). The /fort download command is registered${guildId ? " for your server (instant)" : " globally (can take up to an hour)"}.\n\nYou can now delete DISCORD_BOT_TOKEN from Vercel if you like.`
      : `FAILED (${res.status}). Discord said:\n\n${safe}`,
    ok ? 200 : 500
  );
}
