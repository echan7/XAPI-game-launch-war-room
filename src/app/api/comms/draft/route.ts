import { NextResponse } from "next/server";
import { chatCompletion, hasLlmKey } from "@/lib/llm";
import { buildEnrichedGroups } from "@/lib/pipeline/group-insights";
import { listIncidentsWithBody } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

/**
 * Draft a human-approved public reply tone-matched to cluster sentiment.
 * Does NOT post to X (no write credentials required).
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    groupId?: string;
    voice?: string;
  };

  if (!body.groupId) {
    return NextResponse.json({ error: "groupId required" }, { status: 400 });
  }

  const incidents = listIncidentsWithBody(500);
  const groups = await buildEnrichedGroups(incidents, {
    useLlm: false,
    maxLlmGroups: 0,
  });
  const group = groups.find((g) => g.id === body.groupId);
  if (!group) {
    return NextResponse.json({ error: "group not found" }, { status: 404 });
  }

  const sentiment = group.insight?.sentiment || "concerned";
  const theme = group.insight?.theme || group.label;
  const voice = body.voice || "studio community manager";

  let draft: string;
  let source: "llm" | "mock" = "mock";

  if (hasLlmKey()) {
    try {
      draft = await chatCompletion(
        `You draft short public X replies for a game studio. Never promise unfixed timelines. Empathetic, professional, under 240 chars. Tone matches player sentiment: ${sentiment}.`,
        `Theme: ${theme}\nSeverity: ${group.severity}\nPlatform: ${group.platform}\nReports: ${group.count}\nSummary: ${group.insight?.summary || group.summary}\nVoice: ${voice}\nWrite ONE reply only, no quotes.`,
        { temperature: 0.4, maxTokens: 120 },
      );
      source = "llm";
    } catch {
      draft = mockDraft(theme, sentiment);
    }
  } else {
    draft = mockDraft(theme, sentiment);
  }

  return NextResponse.json({
    ok: true,
    draft: draft.trim().slice(0, 280),
    sentiment,
    theme,
    source,
    requires_human_approval: true,
    note: "Draft only — posting requires OAuth user context and is intentionally not automated.",
  });
}

function mockDraft(theme: string, sentiment: string): string {
  if (sentiment === "furious" || sentiment === "frustrated") {
    return `We're actively investigating reports around ${theme}. Thanks for the detailed feedback — please keep eyes on @Palworld_EN for updates.`;
  }
  if (sentiment === "relieved" || sentiment === "positive") {
    return `Glad to hear things are improving re: ${theme}. Keep the feedback coming as we continue to polish 1.0.`;
  }
  return `Thanks for flagging ${theme}. Our team is reviewing reports and working on fixes — more soon.`;
}
