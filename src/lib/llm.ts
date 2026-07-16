import { getLlmConfig } from "@/lib/config";

export function hasLlmKey(): boolean {
  return Boolean(getLlmConfig().apiKey);
}

/** OpenAI-compatible chat completion; returns assistant text. */
export async function chatCompletion(
  system: string,
  user: string,
  opts?: { temperature?: number; maxTokens?: number },
): Promise<string> {
  const { apiKey, baseUrl, model } = getLlmConfig();
  if (!apiKey) {
    throw new Error("LLM API key missing");
  }

  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: opts?.temperature ?? 0,
      max_tokens: opts?.maxTokens ?? 600,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LLM HTTP ${res.status}: ${body.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content?.trim() || "";
}

export function parseJsonObject<T extends object>(content: string): T {
  const match = content.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`LLM non-JSON: ${content.slice(0, 120)}`);
  return JSON.parse(match[0]) as T;
}
