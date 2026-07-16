import fs from "fs";
import path from "path";
import type { NormalizedTweet } from "@/lib/types";

export function loadPalworldFixtures(): NormalizedTweet[] {
  const filePath = path.join(
    process.cwd(),
    "fixtures",
    "palworld-1.0.json",
  );
  const raw = fs.readFileSync(filePath, "utf-8");
  const data = JSON.parse(raw) as { tweets: NormalizedTweet[] };
  return data.tweets;
}
