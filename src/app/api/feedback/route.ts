import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";

/** Eng feedback: false_positive | confirmed | needs_info */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    groupId?: string;
    tweetId?: string;
    kind?: string;
    note?: string;
  };

  const kind = body.kind || "false_positive";
  if (!body.groupId && !body.tweetId) {
    return NextResponse.json(
      { error: "groupId or tweetId required" },
      { status: 400 },
    );
  }

  getDb()
    .prepare(
      `INSERT INTO feedback (id, group_id, tweet_id, kind, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      randomUUID(),
      body.groupId || null,
      body.tweetId || null,
      kind,
      body.note || "",
      new Date().toISOString(),
    );

  return NextResponse.json({ ok: true, kind });
}

export async function GET() {
  const rows = getDb()
    .prepare(
      `SELECT * FROM feedback ORDER BY created_at DESC LIMIT 100`,
    )
    .all();
  return NextResponse.json({ feedback: rows });
}
