import { NextResponse } from "next/server";
import { searchConversation } from "@/lib/x-client";

export const runtime = "nodejs";

/** Expand a conversation thread via Recent Search conversation_id. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id") || searchParams.get("conversation_id");
  if (!id) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }

  const tweets = await searchConversation(id, 30);
  return NextResponse.json({
    conversation_id: id,
    count: tweets.length,
    tweets,
  });
}
