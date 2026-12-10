import { NextResponse } from "next/server";

// Newsletter signups for /newsletter ("Notes from APEX").
//
// The page used to call Mailchimp's JSONP endpoint straight from the browser.
// Ad and tracker blockers block *.list-manage.com, so for many visitors the
// request never left the browser and they saw "Could not reach the server".
// This route makes the same call server-side, so the browser only talks to
// apex.org.il.
//
// Audience "Apex": account u=27bb05458f18b3acc438ac243, list id cc6d95dc7d, dc us12.
const MC_URL = "https://apex.us12.list-manage.com/subscribe/post-json";
const MC_U = "27bb05458f18b3acc438ac243";
const MC_ID = "cc6d95dc7d";
const FIELDS = ["FNAME", "LNAME", "MERGE6", "MERGE7"] as const;

// Mailchimp messages can contain HTML and a "0 - " prefix. Keep plain text.
function clean(msg: unknown): string {
  return String(msg || "")
    .replace(/<[^>]*>/g, "")
    .replace(/^\s*\d+\s*-\s*/, "")
    .trim();
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, msg: "Bad request." }, { status: 400 });
  }

  // Honeypot: real people never fill it. Pretend success for bots.
  if (String(body.hp || "").trim()) {
    return NextResponse.json({ ok: true, confirm: false });
  }

  const email = String(body.EMAIL || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { ok: false, msg: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const params = new URLSearchParams({ u: MC_U, id: MC_ID, EMAIL: email, c: "cb" });
  for (const f of FIELDS) {
    const v = String(body[f] || "").trim().slice(0, 200);
    if (v) params.set(f, v);
  }

  try {
    const res = await fetch(`${MC_URL}?${params.toString()}`, {
      headers: { Accept: "application/javascript, application/json" },
      cache: "no-store",
    });
    const text = await res.text();
    if (process.env.NEWSLETTER_DEBUG !== "off" && !/^\s*cb\(/.test(text)) {
      return NextResponse.json({ ok: false, debug: `${res.status} ${text.slice(0, 300)}` }, { status: 502 });
    }
    // Response is JSONP: cb({"result":"success","msg":"..."})
    const json = text.slice(text.indexOf("(") + 1, text.lastIndexOf(")"));
    const data = JSON.parse(json) as { result?: string; msg?: string };
    const msg = clean(data.msg);

    if (data.result === "success") {
      return NextResponse.json({ ok: true, confirm: /confirm/i.test(msg) });
    }
    if (/already subscribed/i.test(msg)) {
      return NextResponse.json({ ok: true, already: true });
    }
    return NextResponse.json({ ok: false, msg: msg || "Something went wrong." }, { status: 422 });
  } catch (e) {
    console.error("Newsletter signup failed", e);
    if (process.env.NEWSLETTER_DEBUG !== "off") {
      return NextResponse.json({ ok: false, debug: String(e) }, { status: 502 });
    }
    return NextResponse.json(
      { ok: false, msg: "Something went wrong. Please try again in a moment." },
      { status: 502 }
    );
  }
}

// TEMP probe - remove before merge
export async function GET() {
  const q = `u=${MC_U}&id=${MC_ID}`;
  const urls = [
    `https://us12.list-manage.com/subscribe?${q}`,
    `https://apex.us12.list-manage.com/subscribe?${q}`,
    `https://us12.list-manage.com/subscribe/post-json?${q}&EMAIL=test%40example.com&c=cb`,
    `https://apex.us12.list-manage.com/subscribe/post-json?${q}&EMAIL=test%40example.com&c=cb`,
  ];
  const out = [];
  for (const u of urls) {
    try {
      const r = await fetch(u, { redirect: "manual", cache: "no-store" });
      const t = await r.text();
      out.push({
        u: u.split("?")[0],
        s: r.status,
        loc: (r.headers.get("location") || "").split("?")[0],
        title: (t.match(/<title>([^<]*)/i) || [])[1] || null,
        start: t.slice(0, 120).replace(/[?&][^\s"']*/g, ""),
        actions: Array.from(t.matchAll(/action="([^"?]*)/g)).map((m) => m[1]).slice(0, 3),
      });
    } catch (e) {
      out.push({ u, err: String(e) });
    }
  }
  return NextResponse.json(out);
}
