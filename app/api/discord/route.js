import crypto from "crypto";
import { supabaseAdmin } from "../../../lib/supabaseClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ---------- Discord signature check (Ed25519) ----------
// Discord signs every request. Anything without a valid signature is rejected.
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

function verifyDiscord(rawBody, signature, timestamp) {
  try {
    const pub = process.env.DISCORD_PUBLIC_KEY;
    if (!pub || !signature || !timestamp) return false;
    const key = crypto.createPublicKey({
      key: Buffer.concat([SPKI_PREFIX, Buffer.from(pub, "hex")]),
      format: "der",
      type: "spki",
    });
    return crypto.verify(
      null,
      Buffer.from(timestamp + rawBody),
      key,
      Buffer.from(signature, "hex")
    );
  } catch {
    return false;
  }
}

// ---------- Date parsing ----------
// Accepts DD/MM/YYYY, DDMMYYYY, and either one followed by @HHMM. All UTC.
function parseDate(text, isEnd) {
  if (!text) return { ok: true, value: null };
  const m = String(text).trim().match(/^(\d{2})\/?(\d{2})\/?(\d{4})(?:@(\d{2})(\d{2}))?$/);
  if (!m) return { ok: false };
  const [, dd, mm, yyyy, hh, mi] = m;
  const day = Number(dd), month = Number(mm), year = Number(yyyy);
  const hasTime = hh !== undefined;
  const h = hasTime ? Number(hh) : isEnd ? 23 : 0;
  const n = hasTime ? Number(mi) : isEnd ? 59 : 0;
  const s = !hasTime && isEnd ? 59 : 0;
  const ms = !hasTime && isEnd ? 999 : 0;
  const d = new Date(Date.UTC(year, month - 1, day, h, n, s, ms));
  // Reject things like 31/02/2026 that JS silently rolls over.
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return { ok: false };
  }
  return { ok: true, value: d };
}

// ---------- CSV ----------
function csvCell(v) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+@]/.test(s)) s = "'" + s; // stops spreadsheet formula tricks in names
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
const toCsv = (header, rows) =>
  [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

// ---------- Data ----------
async function fetchAllStats(admin, weekIds) {
  const out = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("fort_stats")
      .select("week_id, governor_id, governor_name, started, completed, joined, total")
      .in("week_id", weekIds)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < PAGE) break;
  }
  return out;
}

async function buildFortCsv({ summarize, start, end }) {
  const admin = supabaseAdmin();
  let q = admin.from("fort_weeks").select("id, label, uploaded_at").order("uploaded_at", { ascending: true });
  if (start) q = q.gte("uploaded_at", start.toISOString());
  if (end) q = q.lte("uploaded_at", end.toISOString());
  const { data: weeks, error } = await q;
  if (error) throw new Error(error.message);
  if (!weeks || weeks.length === 0) return { empty: true };

  const weekById = new Map(weeks.map((w) => [String(w.id), w]));
  const stats = await fetchAllStats(admin, weeks.map((w) => w.id));
  const num = (v) => Number(v) || 0;

  if (summarize) {
    // One row per governor, totalled over every week in range. Keyed by ID;
    // the name shown is the one from the most recent week.
    const byGov = new Map();
    const ordered = [...stats].sort(
      (a, b) =>
        new Date(weekById.get(String(a.week_id)).uploaded_at) -
        new Date(weekById.get(String(b.week_id)).uploaded_at)
    );
    for (const r of ordered) {
      const id = String(r.governor_id);
      const g = byGov.get(id) || { id, name: "", weeks: 0, started: 0, completed: 0, joined: 0, total: 0 };
      g.name = r.governor_name || g.name;
      g.weeks += 1;
      g.started += num(r.started);
      g.completed += num(r.completed);
      g.joined += num(r.joined);
      g.total += num(r.total);
      byGov.set(id, g);
    }
    const rows = [...byGov.values()]
      .sort((a, b) => b.total - a.total)
      .map((g) => [g.id, g.name, g.weeks, g.started, g.completed, g.joined, g.total]);
    return {
      csv: toCsv(["Governor ID", "Name", "Weeks", "Started", "Completed", "Joined", "Total"], rows),
      weekCount: weeks.length,
      rowCount: rows.length,
    };
  }

  const rows = stats
    .map((r) => {
      const w = weekById.get(String(r.week_id));
      return {
        t: new Date(w.uploaded_at).getTime(),
        row: [
          w.label,
          new Date(w.uploaded_at).toISOString().slice(0, 10),
          String(r.governor_id),
          r.governor_name,
          num(r.started),
          num(r.completed),
          num(r.joined),
          num(r.total),
        ],
      };
    })
    .sort((a, b) => a.t - b.t || String(a.row[2]).localeCompare(String(b.row[2])))
    .map((x) => x.row);
  return {
    csv: toCsv(["Week", "Week Uploaded", "Governor ID", "Name", "Started", "Completed", "Joined", "Total"], rows),
    weekCount: weeks.length,
    rowCount: rows.length,
  };
}

// ---------- Discord replies ----------
const reply = (content) =>
  Response.json({ type: 4, data: { content, flags: 64 } }); // 64 = only the requester sees it

function replyWithFile(content, filename, csv) {
  const form = new FormData();
  form.append(
    "payload_json",
    JSON.stringify({
      type: 4,
      data: { content, attachments: [{ id: 0, filename }] },
    })
  );
  form.append("files[0]", new Blob([csv], { type: "text/csv" }), filename);
  return new Response(form);
}

const ddmmyyyy = (d) =>
  `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

export async function POST(req) {
  const raw = await req.text();
  const ok = verifyDiscord(raw, req.headers.get("x-signature-ed25519"), req.headers.get("x-signature-timestamp"));
  if (!ok) return new Response("invalid request signature", { status: 401 });

  const body = JSON.parse(raw);

  // Discord's handshake ping when you save the endpoint URL.
  if (body.type === 1) return Response.json({ type: 1 });

  if (body.type !== 2 || body.data?.name !== "fort") {
    return reply("Unknown command.");
  }

  // Optional: limit to one role (e.g. R4). Leave DISCORD_ALLOWED_ROLE_ID unset to allow everyone.
  const allowedRole = process.env.DISCORD_ALLOWED_ROLE_ID;
  if (allowedRole) {
    const roles = body.member?.roles || [];
    if (!roles.includes(allowedRole)) return reply("You don't have permission to use this command.");
  }

  const sub = body.data.options?.[0];
  if (!sub || sub.name !== "download") return reply("Use `/fort download`.");

  const opt = Object.fromEntries((sub.options || []).map((o) => [o.name, o.value]));
  const summarize = opt.summarize === undefined ? true : !!opt.summarize;

  const start = parseDate(opt.start_date, false);
  const end = parseDate(opt.end_date, true);
  if (!start.ok) return reply("Couldn't read `start_date`. Use DD/MM/YYYY, for example `01/12/2026`.");
  if (!end.ok) return reply("Couldn't read `end_date`. Use DD/MM/YYYY, for example `31/12/2026`.");
  if (start.value && end.value && start.value > end.value) {
    return reply("`start_date` is after `end_date`.");
  }

  try {
    const result = await buildFortCsv({ summarize, start: start.value, end: end.value });
    if (result.empty) {
      return reply("No fort weeks were uploaded in that date range.");
    }
    const range =
      start.value || end.value
        ? `${start.value ? ddmmyyyy(start.value) : "start"} to ${end.value ? ddmmyyyy(end.value) : "now"}`
        : "all weeks";
    const filename = `fort-${summarize ? "summary" : "by-week"}.csv`;
    return replyWithFile(
      `Fort tracker (${summarize ? "summarized" : "week by week"}), ${range}: ${result.weekCount} week(s), ${result.rowCount} row(s).`,
      filename,
      result.csv
    );
  } catch (e) {
    return reply("Something went wrong reading the fort data: " + e.message);
  }
}
