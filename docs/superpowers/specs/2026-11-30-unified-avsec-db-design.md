# Unified AVSEC Database (`avsec_db`) — APRS & Logbook Integration Spec

## 1. Intent & Why

Unify **Airport Perimeter Reporting System (APRS)** and **AVSEC Daily Logbook** onto a single shared PostgreSQL database named **`avsec_db`**, using a shared relational + JSONB Drizzle schema and shared Better-Auth user/session/account tables so personnel authenticate with a single employee account (`nomor_induk_pekerja` / NIP) across both applications.

## 2. Goals, Non-Goals & Constraints

### Goals
1. **Preserve original APRS Drizzle & PostgreSQL table names** in both `baru/schema.txt` and `db/schema.ts`:
   - `perimeterParts` (`"perimeter_parts"`), `damageTypes` (`"damage_types"`), `reports` (`"reports"`), `reportStatusHistory` (`"report_status_history"`), `reportPhotos` (`"report_photos"`), `notification` (`"notification"`), `notificationRead` (`"notification_read"`).
2. **Adopt unified `user` & Better-Auth table structure**:
   - Replace `user.nip` with `user.nomorIndukPekerja` (`"nomor_induk_pekerja"`).
   - Replace `user.image` with `user.avatarUrl` (`"avatar_url"`), mapped in Better-Auth via `user.fields: { image: "avatarUrl" }`.
   - Remove `userRoleEnum` / `user.role` column; use `user.idRolePerimeter` and `user.idRoleLogbook` (nullable UUID FKs to `role.id`).
   - Add Logbook-compatible columns on `user` (`idTeam`, `pinHash`, `pinFailedAttempts`, `pinLockedUntil`, `deletedAt`) and `text("id")` primary keys on `session`, `account`, `verification`, and `rateLimit` (`"rate_limit"`).
   - Include `subpost` (`"subpost"`) and full `dailyRotation` columns (`idPost`, `lane`, `inspections`) so `subpost-seed.ts` and Logbook operate cleanly against the same schema.
3. **Fix APRS static Role UUIDs** in `baru/seeder.txt`, `db/seed.ts`, and `lib/roles.ts` using valid RFC 4122 hex UUIDs:
   - `ROLE_LOGBOOK_USER = "6e07fd96-e830-4b69-97cb-e95444733753"` (`"User"`)
   - `ROLE_LOGBOOK_CHIEF = "4624aaf0-bde8-4ec1-9ce5-e2fc0c9d6b04"` (`"Chief"`)
   - `ROLE_LOGBOOK_SUPER_ADMIN = "754b5b70-11d5-4ea2-8e52-050556ab82bc"` (`"Super Admin"`)
   - `ROLE_LOGBOOK_SUPERVISOR = "37fc1a17-b444-425a-906d-18550c13c5d9"` (`"Supervisor"`)
   - `ROLE_LOGBOOK_CHIEF_ASSISTANT = "3bd8f483-789f-4341-bfc4-1cfe41f77a3c"` (`"Chief Assistant"`)
   - `ROLE_LOGBOOK_DEPT_HEAD = "bb727db7-a2f1-4f38-b080-f36fdb89dc6e"` (`"Department Head"`)
   - `ROLE_PERIMETER_REPORTER = "d6e3f4a1-1234-4a12-9b2c-34d5e6f7a8b9"` (`"REPORTER"`)
   - `ROLE_PERIMETER_TECHNICIAN = "a1b2c3d4-e5f6-4a8b-9c0d-1e2f3a4b5c6d"` (`"TECHNICIAN"`)
   - `ROLE_PERIMETER_OPERATOR = "b2c3d4e5-f6a7-4b9c-8d1e-2f3a4b5c6d7e"` (`"OPERATOR"`)
   - `ROLE_PERIMETER_CHIEF = "c3d4e5f6-a7b8-4c0d-9e2f-3a4b5c6d7e8f"` (`"CHIEF_PERIMETER"`)
4. **Cross-app missing-role resolution**:
   - **Only `TECHNICIAN` is blocked from Logbook** (`idRoleLogbook = null`). No active, non-deleted user in `avsec_db` is blocked from APRS due to a missing `idRolePerimeter`.
   - When `idRolePerimeter` is set, map directly: `OPERATOR` → `"OPERATOR"`, `TECHNICIAN` → `"TECHNICIAN"`, `CHIEF_PERIMETER` → `"CHIEF"`, `REPORTER` → `"REPORTER"`.
   - When `idRolePerimeter` is `null` (e.g. account created from Logbook), derive APRS role from `idRoleLogbook`:
     - `Chief`, `Chief Assistant`, `Supervisor` (and `Department Head`) → `"CHIEF"`
     - `Super Admin` → `"OPERATOR"` *(builder call matching `defaultUsersData` Super Admin)*
     - `User` or any other/missing role → `"REPORTER"`
   - When creating/updating accounts in APRS Operator Accounts UI (`perimeterRoleToRoleIds`):
     - `"TECHNICIAN"` → `idRolePerimeter = ROLE_PERIMETER_TECHNICIAN`, `idRoleLogbook = null`
     - `"REPORTER"` → `idRolePerimeter = ROLE_PERIMETER_REPORTER`, `idRoleLogbook = existingIdRoleLogbook ?? ROLE_LOGBOOK_USER`
     - `"CHIEF"` → `idRolePerimeter = ROLE_PERIMETER_CHIEF`, `idRoleLogbook = existingIdRoleLogbook ?? ROLE_LOGBOOK_CHIEF`
     - `"OPERATOR"` → `idRolePerimeter = ROLE_PERIMETER_OPERATOR`, `idRoleLogbook = existingIdRoleLogbook ?? ROLE_LOGBOOK_SUPER_ADMIN`
5. **Unified Seeder & Database Target (`avsec_db`)**:
   - Point `.env.local`, `db/index.ts`, and `drizzle.config.ts` to `postgresql://postgres@127.0.0.1:5432/avsec_db`.
   - Integrate `db/subpost-seed.ts` (from `baru/subpost-seed.ts`) and Logbook master data (`zonesData`, `teamsData`, `postsData`, `shiftsData`, `inventoriesData`, `inventoryZonesData`) alongside APRS `DEFAULT_PARTS` and `defaultUsersData` (`nomorIndukPekerja`, `@injourney.com` emails, Better-Auth `account.accountId = userId`).
   - Update `baru/schema.txt` and `baru/seeder.txt` to match all agreed adjustments so the sibling Logbook project can adopt the exact same reference files.

### Non-Goals & Anti-Goals
- Do **not** build Logbook UI screens inside APRS.
- Do **not** change frontend DTO field names (`SessionUser.nip`, `SessionUser.image`, `ManagedAccount.nip`, `ManagedAccount.role`) so existing React components remain untouched.
- Do **not** allow soft-deleted users (`deletedAt IS NOT NULL`) or `INACTIVE` users to authenticate or retain active sessions.

### Constraints
- Next.js `16.3.8`, React `19.2.8`, Drizzle ORM `^0.45.4`, Drizzle Kit `^0.31.11`, Better-Auth `^1.7.13`, PostgreSQL (`pg` `^8.23.1`), Zod `^4.6.7`.
- `Dockerfile` bundles `db/migrate.ts` and `db/seed.ts` via `esbuild` into `migrate.mjs` and `seed.mjs`; all imports in `db/seed.ts` must bundle cleanly.

## 3. Approaches Considered

1. **Centralized Role & User Adapter Layer + `customSession` (Selected)**
   - Keep `lib/roles.ts` as the single source of truth for static role UUIDs, `resolvePerimeterRole()`, and `perimeterRoleToRoleIds()`. Enrich Better-Auth sessions via `customSession` (`role`, `nip`) while teaching `lib/proxy/auth-proxy.ts` to also resolve `idRolePerimeter` / `idRoleLogbook` directly from `cookieCache` with zero DB hits in proxy middleware.
   - *Trade-off:* Slight care needed in `auth-proxy.ts` because Better-Auth `cookieCache` caches raw DB fields rather than `customSession` output — handled cleanly by calling `resolvePerimeterRole(cachedUser)` in `auth-proxy.ts`.
2. **Database SQL Joins on `role` Table in Every Action & Middleware**
   - Join `role` table on every request to read `role.name`.
   - *Rejected:* Adds unnecessary SQL round-trips and cannot run synchronously inside cookie-cached proxy checks.
