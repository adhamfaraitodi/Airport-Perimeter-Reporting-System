import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import * as schema from "./schema";
import {
  buildScreeningSubpostRows,
  isSeedEntrypoint,
  resolveSeedMode,
  SCREENING_ZONE_ID,
} from "./subpost-seed";
import {
  inventoriesData,
  inventoryZonesData,
  postsData,
  shiftsData,
  teamsData,
  zonesData,
} from "./logbook-master-data";
import {
  ROLE_LOGBOOK_CHIEF,
  ROLE_LOGBOOK_SUPER_ADMIN,
  ROLE_LOGBOOK_USER,
  ROLE_PERIMETER_CHIEF,
  ROLE_PERIMETER_OPERATOR,
  ROLE_PERIMETER_REPORTER,
  ROLE_PERIMETER_TECHNICIAN,
  ROLES_SEED_DATA,
} from "../lib/roles";

// Load .env.local / .env when executed directly without --env-file
for (const envFile of [".env.local", ".env"]) {
  const fullPath = path.resolve(process.cwd(), envFile);
  if (!fs.existsSync(fullPath)) continue;
  for (const line of fs.readFileSync(fullPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (!match) continue;
    const key = match[1];
    if (process.env[key] !== undefined) continue;
    let val = (match[2] ?? "").trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

const connectionString =
  process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5432/avsec_db";

const pool = new Pool({
  connectionString,
});
const db = drizzle(pool, { schema });

// ============================================================================
// 1. DATA MASTER (FIXED UUIDs)
// ============================================================================

export const rolesData = ROLES_SEED_DATA;

export const defaultUsersData = [
  {
    nip: "00001",
    name: "Super Admin (Adham)",
    email: "00001@injourney.com",
    position: "Departement Head",
    unit: "Manajemen",
    idRolePerimeter: ROLE_PERIMETER_OPERATOR,
    idRoleLogbook: ROLE_LOGBOOK_SUPER_ADMIN,
  },
  {
    nip: "11111",
    name: "Petugas Bravo",
    email: "11111@injourney.com",
    position: "Officer",
    unit: "Aviation Security (AVSEC)",
    idRolePerimeter: ROLE_PERIMETER_REPORTER,
    idRoleLogbook: ROLE_LOGBOOK_USER,
  },
  {
    nip: "22222",
    name: "Teknisi Fasilitas",
    email: "22222@injourney.com",
    position: "Technician",
    unit: "Facility Operation",
    idRolePerimeter: ROLE_PERIMETER_TECHNICIAN,
    idRoleLogbook: null, // Akses diblokir ke Logbook
  },
  {
    nip: "33333",
    name: "Chief Lapangan",
    email: "33333@injourney.com",
    position: "Chief",
    unit: "Aviation Security (AVSEC)",
    idRolePerimeter: ROLE_PERIMETER_CHIEF,
    idRoleLogbook: ROLE_LOGBOOK_CHIEF,
  },
];

// Data Master Perimeter
export const DEFAULT_PARTS: Array<{
  id: string;
  name: string;
  sortOrder: number;
  damages: Array<{ id: string; name: string; exclusiveGroup?: string }>;
}> = [
  {
    id: "pondasi",
    name: "Pondasi",
    sortOrder: 1,
    damages: [
      { id: "bercelah", name: "Bercelah" },
      { id: "miring", name: "Miring" },
      { id: "runtuh", name: "Runtuh" },
      { id: "lainnya", name: "Lainnya" },
    ],
  },
  {
    id: "tiang-pagar",
    name: "Tiang Pagar",
    sortOrder: 2,
    damages: [
      { id: "berkarat-berat", name: "Berkarat berat", exclusiveGroup: "korosi" },
      { id: "berkarat-sedang", name: "Berkarat sedang", exclusiveGroup: "korosi" },
      { id: "miring", name: "Miring" },
      { id: "penyok", name: "Penyok" },
      { id: "lainnya", name: "Lainnya" },
    ],
  },
  {
    id: "pagar-harmonika-brc",
    name: "Pagar Harmonika /BRC",
    sortOrder: 3,
    damages: [
      { id: "berkarat-berat", name: "Berkarat berat", exclusiveGroup: "korosi" },
      { id: "berkarat-sedang", name: "Berkarat sedang", exclusiveGroup: "korosi" },
      { id: "berlubang", name: "Berlubang" },
      { id: "klem-terlepas", name: "Klem terlepas" },
      { id: "lainnya", name: "Lainnya" },
    ],
  },
  {
    id: "kawat-duri-razor",
    name: "Kawat Duri /Razor",
    sortOrder: 4,
    damages: [
      { id: "berkarat-berat", name: "Berkarat berat", exclusiveGroup: "korosi" },
      { id: "berkarat-sedang", name: "Berkarat sedang", exclusiveGroup: "korosi" },
      { id: "terlepas", name: "Terlepas" },
      { id: "tumpul", name: "Tumpul" },
      { id: "lainnya", name: "Lainnya" },
    ],
  },
  {
    id: "tiang-penyangga-kawat-duri",
    name: "Tiang Penyangga Kawat Duri",
    sortOrder: 5,
    damages: [
      { id: "patah", name: "Patah" },
      { id: "terlepas", name: "Terlepas" },
      { id: "lainnya", name: "Lainnya" },
    ],
  },
];

export {
  zonesData,
  teamsData,
  postsData,
  shiftsData,
  inventoriesData,
  inventoryZonesData,
};

function resolveSeedPassword(): string {
  const envPassword = process.env.SEED_DEFAULT_PASSWORD;
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DESTRUCTIVE_SEED !== "true" &&
    (!envPassword || envPassword.length < 12)
  ) {
    throw new Error(
      "Refusing seed in production unless ALLOW_DESTRUCTIVE_SEED=true or SEED_DEFAULT_PASSWORD (>= 12 chars) is set."
    );
  }
  return envPassword || "password123";
}

// ============================================================================
// 2. SEEDER EXECUTION
// ============================================================================

export async function seedScreeningSubpostsOnly() {
  console.log("🌱 [Seed] Menyinkronkan Screening Subposts...");

  await db.transaction(async (tx) => {
    const existingZone = await tx
      .select({ id: schema.zone.id })
      .from(schema.zone)
      .where(eq(schema.zone.id, SCREENING_ZONE_ID))
      .limit(1);

    if (existingZone.length === 0) {
      throw new Error(
        `Screening zone (${SCREENING_ZONE_ID}) belum tersedia di database. Jalankan full seed terlebih dahulu.`
      );
    }

    const screeningPosts = await tx
      .select({
        id: schema.post.id,
        name: schema.post.name,
        idZone: schema.post.idZone,
      })
      .from(schema.post)
      .where(eq(schema.post.idZone, SCREENING_ZONE_ID));

    const subpostRows = buildScreeningSubpostRows(
      screeningPosts,
      SCREENING_ZONE_ID
    );

    if (subpostRows.length > 0) {
      await tx
        .insert(schema.subpost)
        .values(
          subpostRows.map((r) => ({
            id: r.id,
            name: r.name,
            idZone: r.id_zone,
            idPost: r.id_post,
          }))
        )
        .onConflictDoNothing({
          target: [schema.subpost.idPost, schema.subpost.name],
        });
    }

    console.log(`✓ Screening Subposts synced (${subpostRows.length} target rows)`);
  });
}

export async function seed() {
  const rawPassword = resolveSeedPassword();
  const hashedPassword = await hashPassword(rawPassword);
  console.log("🌱 [Seed] Memulai penyelarasan Master Data Terpadu (avsec_db)...");

  await db.transaction(async (tx) => {
    // 1. Roles (Logbook + APRS)
    if (rolesData.length > 0) {
      await tx
        .insert(schema.role)
        .values(
          rolesData.map((r) => ({
            id: r.id,
            name: r.name,
            createdAt: new Date(),
          }))
        )
        .onConflictDoNothing({ target: schema.role.id });
      console.log(`✓ Roles synced (${rolesData.length} roles)`);
    }

    // 2. Logbook Master Data (Zone, Team, Post, Subpost, Shift, Inventory, InventoryZone)
    if (zonesData.length > 0) {
      await tx
        .insert(schema.zone)
        .values(zonesData)
        .onConflictDoNothing({ target: schema.zone.id });
    }
    if (teamsData.length > 0) {
      await tx
        .insert(schema.team)
        .values(teamsData)
        .onConflictDoNothing({ target: schema.team.id });
    }
    if (postsData.length > 0) {
      await tx
        .insert(schema.post)
        .values(postsData)
        .onConflictDoNothing({ target: schema.post.id });
    }

    const subpostRows = buildScreeningSubpostRows(postsData, SCREENING_ZONE_ID);
    if (subpostRows.length > 0) {
      await tx
        .insert(schema.subpost)
        .values(
          subpostRows.map((r) => ({
            id: r.id,
            name: r.name,
            idZone: r.id_zone,
            idPost: r.id_post,
          }))
        )
        .onConflictDoNothing({
          target: [schema.subpost.idPost, schema.subpost.name],
        });
    }

    if (shiftsData.length > 0) {
      await tx
        .insert(schema.shift)
        .values(shiftsData)
        .onConflictDoNothing({ target: schema.shift.id });
    }
    if (inventoriesData.length > 0) {
      await tx
        .insert(schema.inventory)
        .values(inventoriesData)
        .onConflictDoNothing({ target: schema.inventory.id });
    }
    if (inventoryZonesData.length > 0) {
      await tx
        .insert(schema.inventoryZone)
        .values(inventoryZonesData)
        .onConflictDoNothing({ target: schema.inventoryZone.id });
    }
    console.log(
      `✓ Logbook Master Data synced (zones: ${zonesData.length}, teams: ${teamsData.length}, posts: ${postsData.length}, subposts: ${subpostRows.length}, shifts: ${shiftsData.length}, inventories: ${inventoriesData.length}, inventoryZones: ${inventoryZonesData.length})`
    );

    // 3. APRS Perimeter Parts & Damage Types
    for (const part of DEFAULT_PARTS) {
      await tx
        .insert(schema.perimeterParts)
        .values({
          id: part.id,
          name: part.name,
          sortOrder: part.sortOrder,
          isActive: true,
        })
        .onConflictDoNothing({ target: schema.perimeterParts.id });

      if (part.damages.length > 0) {
        await tx
          .insert(schema.damageTypes)
          .values(
            part.damages.map((d) => ({
              id: d.id,
              partId: part.id,
              name: d.name,
              exclusiveGroup: d.exclusiveGroup ?? null,
              isActive: true,
            }))
          )
          .onConflictDoNothing({
            target: [schema.damageTypes.partId, schema.damageTypes.id],
          });
      }
    }
    console.log("✓ Perimeter Parts & Damages synced");

    // 4. Default Users & Better-Auth Credential Accounts
    for (const u of defaultUsersData) {
      const existingUser = await tx
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(schema.user.nomorIndukPekerja, u.nip))
        .limit(1);

      if (existingUser.length === 0) {
        const userId = randomUUID();
        await tx.insert(schema.user).values({
          id: userId,
          nomorIndukPekerja: u.nip,
          username: u.nip,
          email: u.email,
          emailVerified: true,
          name: u.name,
          displayUsername: u.name,
          position: u.position,
          unit: u.unit,
          status: "ACTIVE",
          idRolePerimeter: u.idRolePerimeter,
          idRoleLogbook: u.idRoleLogbook,
          createdAt: new Date(),
          updatedAt: new Date(),
        });

        // Better-Auth credential account: accountId must equal userId for both username & email sign-in
        await tx.insert(schema.account).values({
          id: randomUUID(),
          userId,
          accountId: userId,
          providerId: "credential",
          password: hashedPassword,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log(`  + Created User: ${u.name} (NIP: ${u.nip})`);
      } else {
        const userId = existingUser[0].id;
        await tx
          .update(schema.user)
          .set({
            idRolePerimeter: u.idRolePerimeter,
            idRoleLogbook: u.idRoleLogbook,
            username: u.nip,
            displayUsername: u.name,
            updatedAt: new Date(),
          })
          .where(eq(schema.user.id, userId));

        const existingCred = await tx
          .select({ id: schema.account.id })
          .from(schema.account)
          .where(
            and(
              eq(schema.account.userId, userId),
              eq(schema.account.providerId, "credential")
            )
          )
          .limit(1);

        if (existingCred.length === 0) {
          await tx.insert(schema.account).values({
            id: randomUUID(),
            userId,
            accountId: userId,
            providerId: "credential",
            password: hashedPassword,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        } else {
          await tx
            .update(schema.account)
            .set({
              accountId: userId,
              updatedAt: new Date(),
            })
            .where(eq(schema.account.id, existingCred[0].id));
        }

        console.log(`  = Synced Roles & Account for User: ${u.name} (NIP: ${u.nip})`);
      }
    }
  });

  console.log("✅ [Seed] Seeding completed successfully!");
}

if (isSeedEntrypoint(import.meta.url, process.argv[1])) {
  let mode: ReturnType<typeof resolveSeedMode>;
  try {
    mode = resolveSeedMode(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    pool.end();
    process.exit(1);
  }
  const runner = mode === "subposts" ? seedScreeningSubpostsOnly : seed;

  runner()
    .then(() => pool.end())
    .catch((err) => {
      console.error("Seeding failed:", err);
      pool.end();
      process.exit(1);
    });
}
