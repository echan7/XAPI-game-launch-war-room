import { getXApiConfig } from "@/lib/config";

export async function fetchXUsage(): Promise<{
  project_usage?: string | number;
  project_cap?: string | number;
  cap_reset_day?: number;
  project_id?: string;
  raw?: unknown;
  error?: string;
}> {
  const { bearerToken } = getXApiConfig();
  if (!bearerToken) return { error: "X_BEARER_TOKEN not set" };

  try {
    const res = await fetch("https://api.x.com/2/usage/tweets", {
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    const data = await res.json();
    if (!res.ok) {
      return { error: data?.detail || `HTTP ${res.status}`, raw: data };
    }
    const d = data?.data || {};
    return {
      project_usage: d.project_usage,
      project_cap: d.project_cap,
      cap_reset_day: d.cap_reset_day,
      project_id: d.project_id,
      raw: data,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function fetchUsersByIds(
  ids: string[],
): Promise<
  Map<
    string,
    {
      id: string;
      username: string;
      name: string;
      followers_count?: number;
      verified?: boolean;
      description?: string;
    }
  >
> {
  const map = new Map();
  const { bearerToken } = getXApiConfig();
  if (!bearerToken || ids.length === 0) return map;

  // API allows up to 100 ids per request
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 100);
  const params = new URLSearchParams({
    ids: unique.join(","),
    "user.fields": "public_metrics,verified,description,username,name",
  });

  const res = await fetch(`https://api.x.com/2/users?${params}`, {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  if (!res.ok) return map;
  const data = await res.json();
  for (const u of data.data || []) {
    map.set(u.id, {
      id: u.id,
      username: u.username,
      name: u.name,
      followers_count: u.public_metrics?.followers_count,
      verified: Boolean(u.verified),
      description: u.description,
    });
  }
  return map;
}

export async function searchConversation(
  conversationId: string,
  maxResults = 25,
): Promise<
  {
    id: string;
    text: string;
    author_id?: string;
    created_at?: string;
    username?: string;
  }[]
> {
  const { bearerToken } = getXApiConfig();
  if (!bearerToken) return [];

  const params = new URLSearchParams({
    query: `conversation_id:${conversationId}`,
    max_results: String(Math.min(100, Math.max(10, maxResults))),
    "tweet.fields": "created_at,author_id,conversation_id,public_metrics",
    expansions: "author_id",
    "user.fields": "username,name",
  });

  const res = await fetch(
    `https://api.x.com/2/tweets/search/recent?${params}`,
    { headers: { Authorization: `Bearer ${bearerToken}` } },
  );
  if (!res.ok) return [];
  const data = await res.json();
  const users = new Map(
    (data.includes?.users || []).map((u: { id: string; username: string }) => [
      u.id,
      u.username,
    ]),
  );
  return (data.data || []).map(
    (t: {
      id: string;
      text: string;
      author_id?: string;
      created_at?: string;
    }) => ({
      id: t.id,
      text: t.text,
      author_id: t.author_id,
      created_at: t.created_at,
      username: t.author_id ? users.get(t.author_id) : undefined,
    }),
  );
}
