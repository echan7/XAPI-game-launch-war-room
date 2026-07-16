import { createHash } from "crypto";

/**
 * Normalize post text for *near-duplicate* detection.
 * Same user often replies the same complaint to multiple people → different tweet_ids.
 * Idempotency on tweet_id still applies; this catches content clones.
 */
export function normalizeContent(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/www\.\S+/g, " ")
    .replace(/@\w+/g, " ")
    .replace(/#\w+/g, " ")
    .replace(/&amp;/g, "and")
    .replace(/&lt;/g, " ")
    .replace(/&gt;/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Stable fingerprint: author + normalized body (mentions/urls stripped). */
export function contentFingerprint(
  authorKey: string,
  text: string,
): string {
  const norm = normalizeContent(text);
  const payload = `${authorKey.toLowerCase()}|${norm}`;
  return createHash("sha256").update(payload).digest("hex").slice(0, 24);
}

/**
 * Collapse near-duplicate incidents for display/grouping.
 * Keeps the earliest (or first) report; attaches near_dup_count on a side channel
 * via returning unique list + map of extras.
 */
export function collapseNearDuplicateIncidents<
  T extends {
    tweet_id: string;
    author_username: string;
    title: string;
    summary: string;
    created_at?: string;
    /** Original post body when available (preferred for near-dupe). */
    body_text?: string | null;
  },
>(
  items: T[],
): { unique: T[]; suppressed: number; aliases: Map<string, T[]> } {
  const byFp = new Map<string, T[]>();

  for (const item of items) {
    // Prefer raw tweet body — LLM titles can differ for the same complaint.
    const text = item.body_text || `${item.title}\n${item.summary}`;
    const fp = contentFingerprint(item.author_username, text);
    const list = byFp.get(fp) || [];
    list.push(item);
    byFp.set(fp, list);
  }

  const unique: T[] = [];
  const aliases = new Map<string, T[]>();
  let suppressed = 0;

  for (const [, list] of byFp) {
    list.sort((a, b) =>
      (a.created_at || "").localeCompare(b.created_at || ""),
    );
    const [keep, ...rest] = list;
    unique.push(keep);
    if (rest.length) {
      aliases.set(keep.tweet_id, rest);
      suppressed += rest.length;
    }
  }

  return { unique, suppressed, aliases };
}
