// One-time setup: registers the /fort download command with Discord.
// Run on your own computer (Node 18+):
//   DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... node scripts/register-discord-command.mjs
// Optional: DISCORD_GUILD_ID=... registers for just that server (shows up instantly).
// Without it the command is global and can take up to an hour to appear.

const appId = process.env.DISCORD_APP_ID;
const token = process.env.DISCORD_BOT_TOKEN;
const guildId = process.env.DISCORD_GUILD_ID;

if (!appId || !token) {
  console.error("Set DISCORD_APP_ID and DISCORD_BOT_TOKEN first.");
  process.exit(1);
}

const command = {
  name: "fort",
  description: "Fort tracker tools",
  options: [
    {
      type: 1, // subcommand
      name: "download",
      description: "Download the fort tracker as a CSV file",
      options: [
        {
          type: 5, // boolean
          name: "summarize",
          description: "True = one total row per governor. False = one row per governor per week. Default True.",
          required: false,
        },
        {
          type: 3, // string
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

const url = guildId
  ? `https://discord.com/api/v10/applications/${appId}/guilds/${guildId}/commands`
  : `https://discord.com/api/v10/applications/${appId}/commands`;

const res = await fetch(url, {
  method: "POST",
  headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(command),
});
console.log(res.status, await res.text());
