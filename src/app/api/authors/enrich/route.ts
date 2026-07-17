import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { fetchUsersByIds } from "@/lib/x-client";

export const runtime = "nodejs";

/** Enrich authors for posts in DB (Users lookup — $0.01/user). */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { limit?: number };
  const limit = Math.min(100, Math.max(1, body.limit || 50));

  const rows = getDb()
    .prepare(
      `SELECT DISTINCT author_id, author_username FROM posts
       WHERE author_id IS NOT NULL AND author_id != 'unknown'
       ORDER BY ingested_at DESC LIMIT ?`,
    )
    .all(limit) as { author_id: string; author_username: string }[];

  // Skip already enriched recently
  const need: string[] = [];
  for (const r of rows) {
    const existing = getDb()
      .prepare("SELECT updated_at FROM authors WHERE author_id = ?")
      .get(r.author_id) as { updated_at: string } | undefined;
    if (!existing) need.push(r.author_id);
  }

  if (need.length === 0) {
    return NextResponse.json({
      ok: true,
      enriched: 0,
      message: "All recent authors already enriched",
    });
  }

  const users = await fetchUsersByIds(need);
  const now = new Date().toISOString();
  let count = 0;

  for (const [id, u] of users) {
    const isCreator = (u.followers_count || 0) >= 10_000 ? 1 : 0;
    getDb()
      .prepare(
        `INSERT INTO authors (author_id, username, name, followers_count, verified, description, is_creator, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(author_id) DO UPDATE SET
           username = excluded.username,
           name = excluded.name,
           followers_count = excluded.followers_count,
           verified = excluded.verified,
           description = excluded.description,
           is_creator = excluded.is_creator,
           updated_at = excluded.updated_at`,
      )
      .run(
        id,
        u.username,
        u.name,
        u.followers_count || 0,
        u.verified ? 1 : 0,
        u.description || "",
        isCreator,
        now,
      );
    count += 1;
  }

  return NextResponse.json({
    ok: true,
    enriched: count,
    requested: need.length,
    estimated_user_read_usd: Number((count * 0.01).toFixed(4)),
  });
}
