import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const SCREENING_ZONE_ID = "294f9473-3855-4a05-b9da-938394adcf7c";

export const SCREENING_TARGET_POST_CODES = [
  "PSCP",
  "TPSCP",
  "SSCP",
  "OOG",
] as const;

export const SCREENING_SUBPOST_NAMES = [
  "Pemeriksaan Dokumen",
  "Pengaturan Flow",
  "Operasi X-Ray",
  "Pemeriksaan Orang",
  "Pemeriksaan Manual Bagasi",
] as const;

export type SubpostTargetPost = {
  id: string;
  name: string;
  idZone: string;
};

export type SubpostSeedRow = {
  id: string;
  name: string;
  id_zone: string;
  id_post: string;
};

export type SeedCliMode = "full" | "subposts";

const TARGET_POST_PREFIX_RE = new RegExp(
  `^(${SCREENING_TARGET_POST_CODES.join("|")})(?:$|[^a-z0-9])`,
  "i"
);

export function isTargetScreeningPost(
  post: SubpostTargetPost,
  screeningZoneId = SCREENING_ZONE_ID
): boolean {
  return (
    post.idZone === screeningZoneId &&
    TARGET_POST_PREFIX_RE.test(post.name.trim())
  );
}

export function buildDeterministicSubpostId(idPost: string, name: string): string {
  const bytes = createHash("sha256")
    .update(`subpost:${idPost}:${name}`)
    .digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function buildScreeningSubpostRows(
  posts: readonly SubpostTargetPost[],
  screeningZoneId = SCREENING_ZONE_ID
): SubpostSeedRow[] {
  const rows: SubpostSeedRow[] = [];

  for (const post of posts) {
    if (!isTargetScreeningPost(post, screeningZoneId)) continue;

    for (const name of SCREENING_SUBPOST_NAMES) {
      rows.push({
        id: buildDeterministicSubpostId(post.id, name),
        name,
        id_zone: post.idZone,
        id_post: post.id,
      });
    }
  }

  return rows;
}

export function resolveSeedMode(args: readonly string[]): SeedCliMode {
  if (args.length === 0) return "full";
  if (args.length === 1 && args[0] === "--subposts-only") return "subposts";
  throw new Error(
    `Unknown seed argument(s): ${args.join(" ")}. Expected no arguments or "--subposts-only".`
  );
}

export function isSeedEntrypoint(metaUrl: string, argv1?: string): boolean {
  if (!argv1) return false;
  try {
    return realpathSync(fileURLToPath(metaUrl)) === realpathSync(argv1);
  } catch {
    return false;
  }
}
