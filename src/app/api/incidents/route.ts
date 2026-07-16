import { NextResponse } from "next/server";
import { listIncidents } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ incidents: listIncidents() });
}
