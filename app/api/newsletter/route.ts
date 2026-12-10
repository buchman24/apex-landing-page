import { NextResponse } from "next/server";
import { createHash } from "crypto";

// Newsletter signups for /newsletter ("Notes from APEX").
//
// Mailchimp's browser JSONP endpoint (/subscribe/post-json) now returns 404,
// which the page showed as "Could not reach the server". This route adds the
// subscriber through the Mailchimp Marketing API instead.
//
// Env: MAILCHIMP_API_KEY - a Mailchimp API key for the APEX account (ends in "-us12").
// Without it the route answers 503 and the page falls back to Mailchimp's
// hosted signup form in a new tab.
//
// Audience "Apex": list id cc6d95dc7d, data center us12.
const LIST_ID = "cc6d95dc7d";
const API_KEY = process.env.MAILCHIMP_API_KEY;
const FIELDS = ["FNAME", "LNAME", "MERGE6", "MERGE7"] as const;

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

  const email = String(body.EMAIL || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { ok: false, msg: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  if (!API_KEY) {
    return NextResponse.json({ ok: false, fallback: true }, { status: 503 });
  }

  const dc = API_KEY.split("-")[1] || "us12";
  const hash = createHash("md5").update(email).digest("hex");
  const url = `https://${dc}.api.mailchimp.com/3.0/lists/${LIST_ID}/members/${hash}`;
  const auth = "Basic " + Buffer.from(`apex:${API_KEY}`).toString("base64");

  const merge: Record<string, string> = {};
  for (const f of FIELDS) {
    const v = String(body[f] || "").trim().slice(0, 200);
    if (v) merge[f] = v;
  }

  const send = (fields: Record<string, string>) =>
    fetch(url, {
      method: "PUT",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      cache: "no-store",
      // "pending" = double opt-in: Mailchimp emails a confirmation link.
      body: JSON.stringify({ email_address: email, status_if_new: "pending", merge_fields: fields }),
    });

  try {
    let res = await send(merge);
    let data = await res.json();
    // If a merge tag name doesn't match the audience, retry with names only.
    if (res.status === 400 && /merge/i.test(String(data.detail || ""))) {
      const basic: Record<string, string> = {};
      if (merge.FNAME) basic.FNAME = merge.FNAME;
      if (merge.LNAME) basic.LNAME = merge.LNAME;
      res = await send(basic);
      data = await res.json();
    }

    if (res.ok) {
      if (data.status === "subscribed") return NextResponse.json({ ok: true, already: true });
      return NextResponse.json({ ok: true, confirm: data.status === "pending" });
    }
    if (res.status === 400) {
      return NextResponse.json(
        { ok: false, msg: "Mailchimp couldn't add this address. Please check it and try again." },
        { status: 422 }
      );
    }
    console.error("Mailchimp error", res.status, data.title, data.detail);
    return NextResponse.json({ ok: false, fallback: true }, { status: 502 });
  } catch (e) {
    console.error("Newsletter signup failed", e);
    return NextResponse.json({ ok: false, fallback: true }, { status: 502 });
  }
}
