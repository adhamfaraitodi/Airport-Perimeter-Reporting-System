# Unified AVSEC Database & Auth Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate APRS from standalone `airport_perimeter` to the unified `avsec_db` schema and seeder shared with AVSEC Logbook while preserving APRS table names and updating all auth, proxy, and Drizzle queries.

**Architecture:** Introduce a pure role-mapping module (`lib/roles.ts`) holding the 10 static Role UUIDs and cross-app fallback rules (`resolvePerimeterRole`, `perimeterRoleToRoleIds`). Replace `db/schema.ts` (and sync `baru/schema.txt`) with the unified Logbook + APRS schema keeping plural APRS table names, wire Better-Auth `user.fields` (`image -> avatarUrl`) + `customSession` (`role`, `nip`), update all server actions/loaders/proxy to use `nomorIndukPekerja`, `avatarUrl`, and `idRolePerimeter`/`idRoleLogbook`, and seed `avsec_db` end-to-end.

**Tech Stack:** Next.js 16.3.8, TypeScript 5, Drizzle ORM ^0.45.4, Drizzle Kit ^0.31.11, PostgreSQL (`pg` ^8.23.1), Better-Auth ^1.7.13, Zod ^4.6.7, `tsx` test runner.

**Spec:** `docs/superpowers/specs/2026-11-30-unified-avsec-db-design.md`

## Global Constraints

- Target PostgreSQL database name: `avsec_db` (`postgresql://postgres@127.0.0.1:5432/avsec_db`).
- Original APRS Drizzle exports and SQL table names MUST be preserved in both `db/schema.ts` and `baru/schema.txt`: `perimeterParts` (`"perimeter_parts"`), `damageTypes` (`"damage_types"`), `reports` (`"reports"`), `reportStatusHistory` (`"report_status_history"`), `reportPhotos` (`"report_photos"`), `notification` (`"notification"`), `notificationRead` (`"notification_read"`).
- `user` table uses `nomorIndukPekerja` (`"nomor_induk_pekerja"`), `avatarUrl` (`"avatar_url"`), `idRolePerimeter` (`"id_role_perimeter"`), `idRoleLogbook` (`"id_role_logbook"`), and `deletedAt` (`"deleted_at"`), with no `user.role` enum column.
- Valid static APRS Role UUIDs in `lib/roles.ts`, `db/seed.ts`, and `baru/seeder.txt`:
  - `ROLE_PERIMETER_REPORTER = "d6e3f4a1-1234-4a12-9b2c-34d5e6f7a8b9"` (`"REPORTER"`)
  - `ROLE_PERIMETER_TECHNICIAN = "a1b2c3d4-e5f6-4a8b-9c0d-1e2f3a4b5c6d"` (`"TECHNICIAN"`)
  - `ROLE_PERIMETER_OPERATOR = "b2c3d4e5-f6a7-4b9c-8d1e-2f3a4b5c6d7e"` (`"OPERATOR"`)
  - `ROLE_PERIMETER_CHIEF = "c3d4e5f6-a7b8-4c0d-9e2f-3a4b5c6d7e8f"` (`"CHIEF_PERIMETER"`)
- Missing `idRolePerimeter` fallback: Logbook `Chief`, `Chief Assistant`, `Supervisor`, `Department Head` → `"CHIEF"`; `Super Admin` → `"OPERATOR"`; `User` or null/unknown → `"REPORTER"`. Only `TECHNICIAN` sets `idRoleLogbook = null`.
- Seeded Better-Auth credential accounts MUST set `account.accountId = userId` and `providerId = "credential"`.
- Frontend DTO shapes (`SessionUser.nip`, `SessionUser.image`, `ManagedAccount.nip`, `ManagedAccount.role`) remain unchanged.

## Review Focus

1. **Cookie-cached sessions carry raw DB columns (`idRolePerimeter`, `idRoleLogbook`), not `customSession` output:** `resolveProxySession` in `lib/proxy/auth-proxy.ts` must resolve APRS role from `idRolePerimeter`/`idRoleLogbook` when `cachedUser.role` is absent.
2. **Soft-deleted users (`deletedAt IS NOT NULL`) with `status = "ACTIVE"`:** Must be treated identically to `INACTIVE` in proxy cookie cache, login, and server actions.
3. **Preserving Logbook roles during APRS account edits:** Updating an existing `Supervisor`'s APRS role to `CHIEF` must preserve their `Supervisor` `idRoleLogbook`, whereas switching any user to `TECHNICIAN` must clear `idRoleLogbook` to `null`.
4. **Better-Auth `signInEmail` credential lookup:** Requires `account.accountId === user.id` (`providerId === "credential"`), otherwise email fallback login fails with `INVALID_EMAIL_OR_PASSWORD`.
5. **Valid RFC 4122 hex UUIDs & `subpost` unique conflict target:** All 10 static role IDs must match `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`, and `subpost` must define `unique("uq_subpost_post_name").on(table.idPost, table.name)` for `--subposts-only` seeding.

---

### Task 1: Cross-App Role UUID Constants & Role Resolver (`lib/roles.ts`)

**Files:**
- Create: `lib/roles.ts`
- Create: `lib/roles.test.ts`
- Modify: `package.json:10`

**Interfaces:**
- Consumes: none (pure TypeScript module).
- Produces:
  - `export type UserRole = "REPORTER" | "OPERATOR" | "CHIEF" | "TECHNICIAN"`
  - `export const ROLE_LOGBOOK_USER`, `ROLE_LOGBOOK_CHIEF`, `ROLE_LOGBOOK_SUPER_ADMIN`, `ROLE_LOGBOOK_SUPERVISOR`, `ROLE_LOGBOOK_CHIEF_ASSISTANT`, `ROLE_LOGBOOK_DEPT_HEAD`
  - `export const ROLE_PERIMETER_REPORTER`, `ROLE_PERIMETER_TECHNICIAN`, `ROLE_PERIMETER_OPERATOR`, `ROLE_PERIMETER_CHIEF`
  - `export const ROLES_SEED_DATA: ReadonlyArray<{ id: string; name: string }>`
  - `export function isValidPerimeterRole(value: unknown): value is UserRole`
  - `export function resolvePerimeterRole(input?: { role?: unknown; idRolePerimeter?: string | null; idRoleLogbook?: string | null; rolePerimeterName?: string | null; roleLogbookName?: string | null } | null): UserRole`
  - `export function perimeterRoleToRoleIds(role: UserRole, currentIdRoleLogbook?: string | null): { idRolePerimeter: string; idRoleLogbook: string | null }`

- [ ] **Step 1: Write the failing unit test in `lib/roles.test.ts`**

```ts
import {
  ROLES_SEED_DATA,
  ROLE_LOGBOOK_USER,
  ROLE_LOGBOOK_CHIEF,
  ROLE_LOGBOOK_CHIEF_ASSISTANT,
  ROLE_LOGBOOK_SUPERVISOR,
  ROLE_LOGBOOK_DEPT_HEAD,
  ROLE_LOGBOOK_SUPER_ADMIN,
  ROLE_PERIMETER_REPORTER,
  ROLE_PERIMETER_TECHNICIAN,
  ROLE_PERIMETER_OPERATOR,
  ROLE_PERIMETER_CHIEF,
  resolvePerimeterRole,
  perimeterRoleToRoleIds,
} from "./roles";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

for (const r of ROLES_SEED_DATA) {
  if (!UUID_RE.test(r.id)) throw new Error(`Invalid UUID for ${r.name}: ${r.id}`);
}
if (ROLES_SEED_DATA.length !== 10) throw new Error("Expected 10 seeded roles");

// Direct APRS role resolution
if (resolvePerimeterRole({ idRolePerimeter: ROLE_PERIMETER_OPERATOR }) !== "OPERATOR") throw new Error("Expected OPERATOR");
if (resolvePerimeterRole({ idRolePerimeter: ROLE_PERIMETER_TECHNICIAN }) !== "TECHNICIAN") throw new Error("Expected TECHNICIAN");
if (resolvePerimeterRole({ idRolePerimeter: ROLE_PERIMETER_CHIEF }) !== "CHIEF") throw new Error("Expected CHIEF");
if (resolvePerimeterRole({ rolePerimeterName: "CHIEF_PERIMETER" }) !== "CHIEF") throw new Error("Expected CHIEF from name");
if (resolvePerimeterRole({ idRolePerimeter: ROLE_PERIMETER_REPORTER }) !== "REPORTER") throw new Error("Expected REPORTER");

// Fallback from Logbook role when idRolePerimeter is null
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_USER }) !== "REPORTER") throw new Error("Logbook User -> REPORTER");
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_CHIEF }) !== "CHIEF") throw new Error("Logbook Chief -> CHIEF");
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_CHIEF_ASSISTANT }) !== "CHIEF") throw new Error("Logbook Chief Assistant -> CHIEF");
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_SUPERVISOR }) !== "CHIEF") throw new Error("Logbook Supervisor -> CHIEF");
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_DEPT_HEAD }) !== "CHIEF") throw new Error("Logbook Dept Head -> CHIEF");
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_SUPER_ADMIN }) !== "OPERATOR") throw new Error("Logbook Super Admin -> OPERATOR");
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: null }) !== "REPORTER") throw new Error("Null both -> REPORTER");

// Write-path mapping (Technician blocked from Logbook; existing Logbook roles preserved for non-technicians)
const techIds = perimeterRoleToRoleIds("TECHNICIAN", ROLE_LOGBOOK_USER);
if (techIds.idRolePerimeter !== ROLE_PERIMETER_TECHNICIAN || techIds.idRoleLogbook !== null) {
  throw new Error("Technician must clear idRoleLogbook to null");
}
const preservedSup = perimeterRoleToRoleIds("CHIEF", ROLE_LOGBOOK_SUPERVISOR);
if (preservedSup.idRolePerimeter !== ROLE_PERIMETER_CHIEF || preservedSup.idRoleLogbook !== ROLE_LOGBOOK_SUPERVISOR) {
  throw new Error("Non-technician update must preserve existing non-null idRoleLogbook");
}
const promotedFromTech = perimeterRoleToRoleIds("REPORTER", null);
if (promotedFromTech.idRolePerimeter !== ROLE_PERIMETER_REPORTER || promotedFromTech.idRoleLogbook !== ROLE_LOGBOOK_USER) {
  throw new Error("Null idRoleLogbook promoted to REPORTER should receive ROLE_LOGBOOK_USER");
}

console.log("All role mapping unit tests passed!");
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx lib/roles.test.ts`
Expected: FAIL with `Cannot find module './roles'`.

- [ ] **Step 3: Implement `lib/roles.ts` and register test in `package.json`**

Implement `lib/roles.ts` with the exact UUIDs from Global Constraints, `ROLES_SEED_DATA`, `isValidPerimeterRole`, `resolvePerimeterRole` (checking `input.role` if already a valid `UserRole`, then `idRolePerimeter`/`rolePerimeterName`, then `idRoleLogbook`/`roleLogbookName` fallback), and `perimeterRoleToRoleIds`. Append `&& tsx lib/roles.test.ts` to `scripts.test` in `package.json`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx lib/roles.test.ts`
Expected: PASS (`All role mapping unit tests passed!`).

---

### Task 2: Unified Schema, Reference `baru/schema.txt`, & `avsec_db` Connection

**Files:**
- Modify: `db/schema.ts`
- Modify: `baru/schema.txt`
- Modify: `db/index.ts:5-8`
- Modify: `drizzle.config.ts:28-31`
- Modify: `.env.local:2`
- Modify: `drizzle/` (replace legacy `0000`–`0003` with clean `avsec_db` baseline migration)

**Interfaces:**
- Consumes: Drizzle `pg-core` (`pgTable`, `pgEnum`, `uuid`, `text`, `boolean`, `integer`, `bigint`, `bigserial`, `time`, `timestamp`, `jsonb`, `doublePrecision`, `index`, `unique`, `uniqueIndex`, `primaryKey`, `check`).
- Produces:
  - Logbook tables: `role`, `zone`, `team`, `post`, `subpost`, `shift`, `inventory`, `inventoryZone`, `log`, `inventoryLogZone`, `logActivity`, `logParticipantAction`, `personnelBatchJob`, `dailyRotation`, `rateLimit` + their Drizzle `relations`.
  - Shared Auth/User tables: `user` (`nomorIndukPekerja`, `avatarUrl`, `idRolePerimeter`, `idRoleLogbook`, `idTeam`, `position`, `unit`, `phone`, `status`, `pinHash`, `pinFailedAttempts`, `pinLockedUntil`, `signatureUrl`, `createdAt`, `updatedAt`, `deletedAt`), `session` (`text("id")`), `account` (`text("id")`), `verification` (`text("id")`).
  - Original APRS tables & types: `USER_POSITIONS` (`["Officer", "Chief", "Chief Assistant", "Departement Head", "Supervisor", "Technician"] as const`), `UserPosition`, `perimeterParts` (`"perimeter_parts"`), `damageTypes` (`"damage_types"`), `reports` (`"reports"`), `reportStatusHistory` (`"report_status_history"`), `reportPhotos` (`"report_photos"`), `notification` (`"notification"`), `notificationRead` (`"notification_read"`), `ReportFindingSnapshot`, `ReportGpsMetadata` + their Drizzle `relations`.

- [ ] **Step 1: Update `db/schema.ts` and `baru/schema.txt` with the unified schema**

Base both files on `baru/schema.txt` with these exact adjustments:
1. Keep APRS table definitions and relations in their original plural identifiers & table names: `perimeterParts` (`"perimeter_parts"`), `damageTypes` (`"damage_types"`), `reports` (`"reports"`), `reportPhotos` (`"report_photos"`), `perimeterPartsRelations`, `damageTypesRelations`, `reportsRelations` (and `userRelations.reports: many(reports)`).
2. Add `USER_POSITIONS` (`"Officer"`, `"Chief"`, `"Chief Assistant"`, `"Departement Head"`, `"Supervisor"`, `"Technician"`) and `export type UserPosition = (typeof USER_POSITIONS)[number]`.
3. Add `subpost = pgTable("subpost", { id: uuid("id").defaultRandom().primaryKey(), name: text("name").notNull(), idZone: uuid("id_zone").notNull().references(() => zone.id, { onDelete: "restrict" }), idPost: uuid("id_post").notNull().references(() => post.id, { onDelete: "restrict" }) }, (table) => [index("idx_subpost_id_zone").on(table.idZone), index("idx_subpost_id_post").on(table.idPost), unique("uq_subpost_post_name").on(table.idPost, table.name)])` plus `subpostRelations` and `subposts: many(subpost)` in `zoneRelations` & `postRelations`.
4. Align `dailyRotation` with Logbook's `idPost`, `lane`, `inspections`, `uq_daily_rotation_team_shift_date_post_lane`, `idx_daily_rotation_post`, and `check("ck_daily_rotation_lane", sql`${table.lane} between 1 and 9`)`.

- [ ] **Step 2: Point `.env.local`, `db/index.ts`, and `drizzle.config.ts` to `avsec_db`**

Replace `postgresql://postgres@127.0.0.1:5432/airport_perimeter` with `postgresql://postgres@127.0.0.1:5432/avsec_db` in `.env.local`, `db/index.ts`, and `drizzle.config.ts`.

- [ ] **Step 3: Regenerate clean Drizzle baseline migration in `drizzle/`**

Delete old `airport_perimeter` migration files (`drizzle/0000_*.sql` through `0003_*.sql` and `drizzle/meta/*`), then run `npm run db:generate` to produce the clean `0000_*.sql` + `drizzle/meta/0000_snapshot.json` + `_journal.json` for `avsec_db`.

- [ ] **Step 4: Verify generated SQL migration**

Run: `npx tsx -e "import * as s from './db/schema'; console.log(Object.keys(s).length);"`
Expected: Exits `0` and generated `drizzle/0000_*.sql` contains `"perimeter_parts"`, `"damage_types"`, `"reports"`, `"report_photos"`, `"subpost"`, `"nomor_induk_pekerja"`, `"id_role_perimeter"`, and `"id_role_logbook"`.

---

### Task 3: Better-Auth, Proxy Session Cookie Cache, & Login Service

**Files:**
- Modify: `lib/auth.ts`
- Modify: `lib/auth-client.ts`
- Modify: `lib/proxy/auth-proxy.ts`
- Modify: `lib/proxy/auth-proxy.test.ts`
- Modify: `app/[locale]/(auth)/login/_lib/auth.service.ts`

**Interfaces:**
- Consumes: `lib/roles.ts` (`UserRole`, `isValidPerimeterRole`, `resolvePerimeterRole`), `db/schema.ts`.
- Produces:
  - `auth` in `lib/auth.ts` with `nipToEmail(nip)` returning `${nip.trim()}@injourney.com`, `user.fields: { image: "avatarUrl" }`, `user.additionalFields` (`nomorIndukPekerja`, `idRolePerimeter`, `idRoleLogbook`, `idTeam`, `position`, `phone`, `unit`, `status`, `signatureUrl`, `deletedAt`), and `customSession` adding `role: UserRole` and `nip: string` onto `session.user`.
  - `resolveProxySession(request)` in `lib/proxy/auth-proxy.ts` handling raw cookie-cache user fields (`idRolePerimeter`, `idRoleLogbook`, `deletedAt`).

- [ ] **Step 1: Add regression tests to `lib/proxy/auth-proxy.test.ts` for raw cookie-cache role resolution & `deletedAt`**

Add assertions testing an exported helper `resolveCachedProxyUser(cachedUser: Record<string, unknown> | undefined)` in `lib/proxy/auth-proxy.ts`:
- `{ status: "ACTIVE", deletedAt: null, idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_SUPERVISOR }` → `{ active: true, role: "CHIEF" }`
- `{ status: "ACTIVE", deletedAt: null, idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_USER }` → `{ active: true, role: "REPORTER" }`
- `{ status: "ACTIVE", deletedAt: "2026-11-30T00:00:00.000Z", idRolePerimeter: ROLE_PERIMETER_OPERATOR }` → `{ active: false, role: null }`
- `{ status: "INACTIVE", deletedAt: null, idRolePerimeter: ROLE_PERIMETER_OPERATOR }` → `{ active: false, role: null }`

- [ ] **Step 2: Run proxy test to verify it fails**

Run: `npx tsx lib/proxy/auth-proxy.test.ts`
Expected: FAIL (`resolveCachedProxyUser is not a function`).

- [ ] **Step 3: Implement updates in `lib/auth.ts`, `lib/auth-client.ts`, `lib/proxy/auth-proxy.ts`, and `app/[locale]/(auth)/login/_lib/auth.service.ts`**

1. In `lib/auth.ts`:
   - Re-export `type UserRole` from `@/lib/roles`.
   - Update `nipToEmail(nip)` to return `${nip.trim()}@injourney.com`.
   - Pass `rateLimit: schema.rateLimit` in `drizzleAdapter` schema map.
   - Configure `user.fields: { image: "avatarUrl" }` and `user.additionalFields` for `nomorIndukPekerja` (`required: true, input: true`), `idRolePerimeter`, `idRoleLogbook`, `idTeam`, `position`, `phone`, `unit`, `status`, `signatureUrl`, `deletedAt`.
   - Add `customSession(async ({ user, session }) => { const u = user as Record<string, unknown>; return { session, user: { ...user, nip: (u.nomorIndukPekerja as string) || "", role: resolvePerimeterRole({ idRolePerimeter: u.idRolePerimeter as string | null, idRoleLogbook: u.idRoleLogbook as string | null }) } }; })` from `"better-auth/plugins/custom-session"`.
2. In `lib/auth-client.ts`: add `customSessionClient<typeof auth>()` from `"better-auth/client/plugins"`.
3. In `lib/proxy/auth-proxy.ts`: implement and use `resolveCachedProxyUser(cachedUser)` inside `resolveProxySession`: reject if `cachedUser?.status === "INACTIVE" || Boolean(cachedUser?.deletedAt)`; resolve role via `isValidPerimeterRole(cachedUser.role) ? cachedUser.role : resolvePerimeterRole({ idRolePerimeter: cachedUser.idRolePerimeter as string | null, idRoleLogbook: cachedUser.idRoleLogbook as string | null })` whenever `cachedUser` has `role`, `idRolePerimeter`, or `idRoleLogbook` keys.
4. In `app/[locale]/(auth)/login/_lib/auth.service.ts`: reject if `status === "INACTIVE" || Boolean(userRecord.deletedAt)`, compute `role = resolvePerimeterRole(userRecord)`, and return `nip: (userRecord.nomorIndukPekerja as string) || (userRecord.nip as string) || nip`.

- [ ] **Step 4: Run proxy test to verify it passes**

Run: `npx tsx lib/proxy/auth-proxy.test.ts`
Expected: PASS (`All auth proxy regression tests passed successfully!`).

---

### Task 4: Update All APRS Server Actions, Services, Loaders & Client API

**Files:**
- Modify: `app/[locale]/(internal)/operator/accounts/_lib/accounts.schema.ts`
- Modify: `app/[locale]/(internal)/operator/accounts/_lib/accounts.actions.ts`
- Modify: `app/[locale]/(internal)/profile/_lib/profile.actions.ts`
- Modify: `app/[locale]/(internal)/operator/_lib/operator-reports.actions.ts`
- Modify: `app/[locale]/(internal)/operator/perimeter-damage/_lib/damage-catalog.actions.ts`
- Modify: `app/[locale]/(internal)/technician/_lib/technician.actions.ts`
- Modify: `app/[locale]/(internal)/technician/_lib/technician.loader.ts`
- Modify: `app/[locale]/(internal)/technician/_lib/technician.service.ts`
- Modify: `app/[locale]/_lib/notifications.actions.ts`
- Modify: `app/[locale]/_lib/client-api.ts`

**Interfaces:**
- Consumes: `lib/roles.ts` (`resolvePerimeterRole`, `perimeterRoleToRoleIds`, `ROLE_PERIMETER_REPORTER`), `db/schema.ts`, `lib/auth.ts`.
- Produces: Unchanged public Server Action & `client-api.ts` signatures/DTOs so all UI pages compile and behave identically.

- [ ] **Step 1: Update `accounts.schema.ts` and `accounts.actions.ts`**

1. In `accounts.schema.ts`: update `userPositionEnum` error message to include `Technician`.
2. In `accounts.actions.ts`:
   - `verifyOperatorSession()`: reject if `userRecord.status === "INACTIVE" || Boolean(userRecord.deletedAt)`, resolve role with `resolvePerimeterRole(userRecord)`.
   - `getAccountsAction()`: select `id`, `nomorIndukPekerja`, `name`, `email`, `phone`, `avatarUrl`, `idRolePerimeter`, `idRoleLogbook`, `position`, `unit`, `status`, `createdAt` from `schema.user` where `isNull(schema.user.deletedAt)`, map `nip: r.nomorIndukPekerja`, `role: resolvePerimeterRole(r)`.
   - `createAccountAction()`: check duplicate on `schema.user.nomorIndukPekerja`; call `auth.api.signUpEmail` passing `nomorIndukPekerja: nip`; update `schema.user` with `...perimeterRoleToRoleIds(role)`, `status`, `position: resolvedPosition`, `username: nip`, `displayUsername: name`.
   - `updateAccountAction()`: fetch current user row (`email`, `idRoleLogbook`), check duplicate `nomorIndukPekerja`, update `nomorIndukPekerja: nip`, `...perimeterRoleToRoleIds(role, existingAccount.idRoleLogbook)` (preserve existing email if NIP unchanged, otherwise `nipToEmail(nip)`).
   - `resetAccountPasswordAction()`: filter `schema.account` with `and(eq(schema.account.userId, id), eq(schema.account.providerId, "credential"))`.

- [ ] **Step 2: Update `profile.actions.ts`**

In `getProfileAction` and `updateProfileAction`: reject if `!record || record.status === "INACTIVE" || Boolean(record.deletedAt)`; read/update `avatarUrl` instead of `image`; return `ProfileData` with `nip: record.nomorIndukPekerja`, `image: record.avatarUrl`, `role: resolvePerimeterRole(record)`.

- [ ] **Step 3: Update report, catalog, technician, notification actions & `client-api.ts`**

1. `operator-reports.actions.ts`, `damage-catalog.actions.ts`, `technician.actions.ts`: check `Boolean(userRecord.deletedAt)` alongside `INACTIVE`, resolve session user role via `resolvePerimeterRole(userRecord)`, and read `nip`/`image` with fallback to `nomorIndukPekerja`/`avatarUrl`.
2. `operator-reports.actions.ts:115-158`, `technician.loader.ts:85-130`, `technician.service.ts:182-223`: replace `actorRole: schema.user.role` in `reportStatusHistory` select with `actorIdRolePerimeter: schema.user.idRolePerimeter` and `actorIdRoleLogbook: schema.user.idRoleLogbook`, mapping `actorRole: h.actorName ? resolvePerimeterRole({ idRolePerimeter: h.actorIdRolePerimeter, idRoleLogbook: h.actorIdRoleLogbook }) : undefined`.
3. `notifications.actions.ts`: use `resolvePerimeterRole(userRecord)` + `!userRecord.deletedAt` in `resolveCurrentActor()`, and replace `eq(schema.user.role, "REPORTER")` at line 376 with `eq(schema.user.idRolePerimeter, ROLE_PERIMETER_REPORTER)`.
4. `client-api.ts`: update default `users` placeholder NIP/emails (`@injourney.com`) and in `api.getSession()` resolve `role = resolvePerimeterRole(sessionUser)`, `nip = (sessionUser.nip as string) || (sessionUser.nomorIndukPekerja as string) || undefined`, `image = (sessionUser.image as string) || (sessionUser.avatarUrl as string) || undefined`.

- [ ] **Step 4: Run TypeScript typecheck and unit test suite**

Run: `npx tsc --noEmit && npm test`
Expected: Zero TypeScript errors and all unit tests PASS.

---

### Task 5: Unified Seeder (`db/seed.ts`, `baru/seeder.txt`) & `avsec_db` Provisioning + E2E Verification

**Files:**
- Create: `db/subpost-seed.ts`
- Create: `db/subpost-seed.test.ts`
- Create: `db/logbook-master-data.ts`
- Modify: `db/seed.ts`
- Modify: `baru/seeder.txt`
- Modify: `package.json:10`

**Interfaces:**
- Consumes: `db/schema.ts`, `lib/roles.ts`, `baru/subpost-seed.ts`.
- Produces:
  - `db/subpost-seed.ts` (copied 1:1 from `baru/subpost-seed.ts`).
  - `db/logbook-master-data.ts` exporting `zonesData`, `teamsData`, `postsData`, `shiftsData`, `inventoriesData`, `inventoryZonesData`.
  - `db/seed.ts` & synced `baru/seeder.txt` supporting `npm run db:seed` (full seed) and `npm run db:seed -- --subposts-only`.

- [ ] **Step 1: Create `db/subpost-seed.ts` and `db/subpost-seed.test.ts`**

Copy `baru/subpost-seed.ts` to `db/subpost-seed.ts`. Add `db/subpost-seed.test.ts` verifying `resolveSeedMode([]) === "full"`, `resolveSeedMode(["--subposts-only"]) === "subposts"`, invalid flag throws, and `buildScreeningSubpostRows` produces 5 deterministic UUIDv4 subposts for a `PSCP` post in `SCREENING_ZONE_ID`. Append `&& tsx db/subpost-seed.test.ts` to `package.json` `scripts.test`.

- [ ] **Step 2: Run subpost seed test**

Run: `npx tsx db/subpost-seed.test.ts`
Expected: PASS.

- [ ] **Step 3: Populate `db/logbook-master-data.ts`, `db/seed.ts`, and `baru/seeder.txt`**

1. Populate `db/logbook-master-data.ts` with the Logbook master arrays (`zonesData`, `teamsData`, `postsData`, `shiftsData`, `inventoriesData`, `inventoryZonesData`) from the existing `avsec_logbook` PostgreSQL tables so `avsec_db` gets complete master data on a fresh seed.
2. Implement `db/seed.ts` and update `baru/seeder.txt`:
   - Import valid UUIDs & `ROLES_SEED_DATA` (inline in `baru/seeder.txt`, imported from `@/lib/roles` in `db/seed.ts`).
   - Seed `schema.role`, Logbook master tables (`zone`, `team`, `post`, `subpost`, `shift`, `inventory`, `inventoryZone`), APRS `schema.perimeterParts` & `schema.damageTypes`, and `defaultUsersData` (`00001`, `11111`, `22222`, `33333`) using `nomorIndukPekerja` and `account.accountId = userId` (`providerId: "credential"`, `password: hashedPassword`).
   - Implement `seedScreeningSubpostsOnly()` querying `schema.zone`, `schema.post`, and upserting `schema.subpost` with `.onConflictDoNothing({ target: [schema.subpost.idPost, schema.subpost.name] })`.

- [ ] **Step 4: Create `avsec_db` in PostgreSQL, run migration, run full & subpost seeders**

Run:
1. Create `avsec_db` if missing via `pg` client against `postgresql://postgres@127.0.0.1:5432/postgres`.
2. `npm run db:migrate`
3. `npm run db:seed`
4. `npm run db:seed -- --subposts-only`

Expected: All 4 commands exit `0`; `role` (10), `perimeter_parts` (5), `damage_types` (22), `user` (4), `zone` (3), `team` (12), `post` (27), `subpost` (>0), `shift` (3), `inventory` (70), `inventory_zone` (93) exist in `avsec_db`.

- [ ] **Step 5: Verify Better-Auth login (`signInUsername` & `signInEmail`), test suite, production build, and Docker esbuild bundle**

Run:
1. Verify `auth.api.signInUsername` (`00001`, `11111`, `22222`, `33333` with `password123`) and `auth.api.signInEmail` (`00001@injourney.com` with `password123`) against `avsec_db`.
2. `npm test`
3. `npm run build`
4. Verify `esbuild` bundling of `db/migrate.ts` and `db/seed.ts` (matching `Dockerfile` lines 16–28).

Expected: All sign-ins succeed, `npm test` passes, `npm run build` succeeds, and `esbuild` bundles cleanly.
