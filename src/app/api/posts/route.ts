import { NextResponse } from "next/server";
import { listPosts } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ posts: listPosts() });
}
