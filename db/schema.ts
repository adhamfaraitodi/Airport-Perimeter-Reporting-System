import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  integer,
  bigint,
  bigserial,
  time,
  timestamp,
  jsonb,
  doublePrecision,
  index,
  unique,
  uniqueIndex,
  primaryKey,
  check,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

// ============================================================================
// 1. Enums & Shared Constants
// ============================================================================

export const logStatusEnum = pgEnum("log_status", [
  "create",
  "ongoing",
  "waiting",
  "signed",
  "revision",
  "completed",
]);

export const logParticipantsActionEnum = pgEnum("logParticipants_action", [
  "handed_over",
  "received",
  "approved",
  "replaced",
]);

export const dailyRotationStatusEnum = pgEnum("daily_rotation_status", [
  "draft",
  "active",
  "finished",
]);

export const accountStatusEnum = pgEnum("account_status", [
  "ACTIVE",
  "INACTIVE",
]);

export const USER_POSITIONS = [
  "Officer",
  "Chief",
  "Chief Assistant",
  "Departement Head",
  "Supervisor",
  "Technician",
] as const;

export type UserPosition = (typeof USER_POSITIONS)[number];

export const reportStatusEnum = pgEnum("report_status", [
  "OPEN",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
]);

export const locationSourceEnum = pgEnum("location_source", ["GPS", "MANUAL"]);

export const photoTypeEnum = pgEnum("photo_type", [
  "REPORT_INITIAL",
  "STATUS_UPDATE",
  "SOFT_DELETE",
]);

export const notificationCategoryEnum = pgEnum("notification_category", [
  "REPORT_NEW",
  "STATUS_UPDATE",
  "REPORT_CLOSED",
  "SYSTEM",
]);

// ============================================================================
// 2. Organization & Structure Tables
// ============================================================================

export const role = pgTable("role", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
});

export const zone = pgTable("zone", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
});

export const team = pgTable(
  "team",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    idZone: uuid("id_zone").references(() => zone.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (table) => [index("idx_team_id_zone").on(table.idZone)]
);

export const post = pgTable(
  "post",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    idZone: uuid("id_zone").notNull().references(() => zone.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (table) => [index("idx_post_id_zone").on(table.idZone)]
);

export const subpost = pgTable(
  "subpost",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    idZone: uuid("id_zone").notNull().references(() => zone.id, { onDelete: "restrict" }),
    idPost: uuid("id_post").notNull().references(() => post.id, { onDelete: "restrict" }),
  },
  (table) => [
    index("idx_subpost_id_zone").on(table.idZone),
    index("idx_subpost_id_post").on(table.idPost),
    unique("uq_subpost_post_name").on(table.idPost, table.name),
  ]
);

export const shift = pgTable("shift", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  shiftStartTime: time("shift_start_time").notNull(),
  shiftEndTime: time("shift_end_time").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
});

// ============================================================================
// 3. User & Better-Auth Tables
// ============================================================================

export const user = pgTable(
  "user",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    nomorIndukPekerja: text("nomor_induk_pekerja").notNull().unique(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    name: text("name").notNull(),

    // Better-Auth username plugin
    username: text("username").unique(),
    displayUsername: text("display_username"),

    // Role & Division Mapping (Terpisah per Aplikasi)
    idRolePerimeter: uuid("id_role_perimeter").references(() => role.id, { onDelete: "set null" }),
    idRoleLogbook: uuid("id_role_logbook").references(() => role.id, { onDelete: "set null" }),

    idTeam: uuid("id_team").references(() => team.id, { onDelete: "set null" }),
    position: text("position").default("Officer"),
    unit: text("unit").notNull().default("Operasional Bandara"),
    phone: text("phone"),
    status: accountStatusEnum("status").notNull().default("ACTIVE"),

    // Security & Auth specific to Logbook
    pinHash: text("pin_hash"),
    pinFailedAttempts: integer("pin_failed_attempts").default(0).notNull(),
    pinLockedUntil: timestamp("pin_locked_until", { withTimezone: true }),

    // Media
    avatarUrl: text("avatar_url"),
    signatureUrl: text("signature_url"),

    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_user_id_role_perimeter").on(table.idRolePerimeter),
    index("idx_user_id_role_logbook").on(table.idRoleLogbook),
    index("idx_user_id_team").on(table.idTeam),
  ]
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_session_user_id").on(table.userId),
    index("idx_session_expires_at").on(table.expiresAt),
  ]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    idToken: text("id_token"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_account_user_id").on(table.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_verification_identifier").on(table.identifier)]
);

export const rateLimit = pgTable(
  "rate_limit",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull().unique(),
    count: integer("count").notNull(),
    lastRequest: bigint("last_request", { mode: "number" }).notNull(),
  },
  (table) => [index("idx_rate_limit_last_request").on(table.lastRequest)]
);

// ============================================================================
// 4. Logbook Operational Tables
// ============================================================================

export const inventory = pgTable("inventory", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const inventoryZone = pgTable(
  "inventory_zone",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idInventory: uuid("id_inventory").notNull().references(() => inventory.id, { onDelete: "cascade" }),
    idZone: uuid("id_zone").notNull().references(() => zone.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_inventory_zone_inv").on(table.idInventory),
    index("idx_inventory_zone_zone").on(table.idZone),
  ]
);

export const log = pgTable(
  "log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idUser: uuid("id_user").notNull().references(() => user.id, { onDelete: "restrict" }),
    idPost: uuid("id_post").references(() => post.id, { onDelete: "restrict" }),
    idShift: uuid("id_shift").references(() => shift.id, { onDelete: "restrict" }),
    status: logStatusEnum("status").default("create").notNull(),
    clockIn: timestamp("clock_in", { withTimezone: true }),
    clockOut: timestamp("clock_out", { withTimezone: true }),
    inventoryNote: text("inventory_note"),
    isApproved: boolean("is_approved").default(false).notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    takeoverNextUserId: uuid("takeover_next_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_log_id_user").on(table.idUser),
    index("idx_log_id_post").on(table.idPost),
    index("idx_log_id_shift").on(table.idShift),
    index("idx_log_created_at").on(table.createdAt),
    index("idx_log_status").on(table.status),
    index("idx_log_user_created").on(table.idUser, table.createdAt.desc()),
    index("idx_log_status_created_id").on(table.status, table.createdAt.desc(), table.id.desc()),
    index("idx_log_takeover_next_user").on(table.takeoverNextUserId),
    uniqueIndex("uq_log_active_draft_user").on(table.idUser).where(sql`${table.status} in ('create', 'ongoing')`),
  ]
);

export const inventoryLogZone = pgTable(
  "inventory_log_zone",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    idLog: uuid("id_log").notNull().references(() => log.id, { onDelete: "cascade" }),
    idInventoryZone: uuid("id_inventory_zone").notNull().references(() => inventoryZone.id, { onDelete: "cascade" }),
    total: integer("total").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_ilz_id_log").on(table.idLog),
    index("idx_ilz_id_inv_zone").on(table.idInventoryZone),
    index("idx_ilz_inv_zone_created_id").on(table.idInventoryZone, table.createdAt, table.id),
    unique("uq_log_inventory_zone").on(table.idLog, table.idInventoryZone),
  ]
);

export const logActivity = pgTable(
  "log_activity",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idLog: uuid("id_log").notNull().references(() => log.id, { onDelete: "cascade" }),
    time: text("time"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (table) => [index("idx_log_activities_id_log").on(table.idLog)]
);

export const logParticipantAction = pgTable(
  "log_participant_action",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "restrict" }),
    logId: uuid("log_id").notNull().references(() => log.id, { onDelete: "cascade" }),
    action: logParticipantsActionEnum("action"),
    signatureUrl: text("signature_url"),
    reason: text("reason"),
    delegatedBy: uuid("delegated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_lpa_user_id").on(table.userId),
    index("idx_lpa_log_id").on(table.logId),
    index("idx_lpa_signature_url").on(table.signatureUrl),
    index("idx_lpa_user_action_created_id").on(table.userId, table.action, table.createdAt.desc(), table.id.desc()),
    index("idx_lpa_pending_received").on(table.userId).where(sql`${table.action} = 'received' and ${table.signatureUrl} is null`),
    uniqueIndex("uq_lpa_log_action_unique").on(table.logId, table.action).where(sql`${table.action} in ('handed_over', 'received', 'approved')`),
  ]
);

export const personnelBatchJob = pgTable(
  "personnel_batch_job",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    createdBy: uuid("created_by").notNull().references(() => user.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    status: text("status").notNull().default("draft"),
    payload: jsonb("payload").notNull().default([]),
    total: integer("total").notNull().default(0),
    processed: integer("processed").notNull().default(0),
    succeeded: integer("succeeded").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    leaseToken: uuid("lease_token"),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_pbj_created_by").on(table.createdBy),
    index("idx_pbj_status").on(table.status),
    index("idx_pbj_expires_at").on(table.expiresAt),
  ]
);

export type DailyRotationInspectionPersonType = "random" | "unpredictable";
export type DailyRotationInspectionBaggageType =
  | "random"
  | "unpredictable"
  | "suspect";

export type DailyRotationInspectionEntry<T extends string = string> = {
  id: string;
  type: T;
  note: string;
};

export type DailyRotationTurnInspection = {
  person?: DailyRotationInspectionEntry<DailyRotationInspectionPersonType>[];
  baggage?: DailyRotationInspectionEntry<DailyRotationInspectionBaggageType>[];
};

export const dailyRotation = pgTable(
  "daily_rotation",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idTeam: uuid("id_team").notNull().references(() => team.id, { onDelete: "cascade" }),
    idShift: uuid("id_shift").notNull().references(() => shift.id, { onDelete: "restrict" }),
    idPost: uuid("id_post").references(() => post.id, { onDelete: "restrict" }),
    lane: integer("lane").default(1).notNull(),
    rotationDate: text("rotation_date").notNull(),
    status: dailyRotationStatusEnum("status").default("draft").notNull(),
    activeTurn: integer("active_turn").default(1).notNull(),
    formations: jsonb("formations")
      .$type<Record<number, Record<string, { id: string; order: number; name: string } | null>>>()
      .notNull()
      .default({}),
    inspections: jsonb("inspections")
      .$type<Record<number, DailyRotationTurnInspection>>()
      .notNull()
      .default({}),
    updatedBy: uuid("updated_by").references(() => user.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_daily_rotation_team_shift_date_post_lane").on(
      table.idTeam,
      table.idShift,
      table.rotationDate,
      table.idPost,
      table.lane
    ),
    index("idx_daily_rotation_team_date").on(table.idTeam, table.rotationDate),
    index("idx_daily_rotation_post").on(table.idPost),
    check("ck_daily_rotation_lane", sql`${table.lane} between 1 and 9`),
  ]
);

// ============================================================================
// 5. APRS (Perimeter) Master Data & Operational Tables (Original Table Names)
// ============================================================================

export const perimeterParts = pgTable("perimeter_parts", {
  id: text("id").primaryKey(), // slug identifier (e.g. 'pondasi', 'tiang-pagar')
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const damageTypes = pgTable(
  "damage_types",
  {
    id: text("id").notNull(), // slug identifier
    partId: text("part_id").notNull().references(() => perimeterParts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    exclusiveGroup: text("exclusive_group"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.partId, table.id] }),
    index("damage_types_part_id_idx").on(table.partId),
  ]
);

export interface ReportFindingSnapshot {
  partId: string;
  partName: string;
  damages: Array<{
    id: string;
    name: string;
    exclusiveGroup?: string | null;
  }>;
}

export interface ReportGpsMetadata {
  latitude: number;
  longitude: number;
  accuracy: number;
  capturedAt?: string;
}

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id").notNull().references(() => user.id, { onDelete: "restrict" }),
    status: reportStatusEnum("status").notNull().default("OPEN"),
    side: text("side"),
    segmentCode: text("segment_code"),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    locationSource: locationSourceEnum("location_source").notNull().default("MANUAL"),
    findings: jsonb("findings").$type<ReportFindingSnapshot[]>().notNull().default([]),
    gpsMetadata: jsonb("gps_metadata").$type<ReportGpsMetadata | null>(),
    narrative: text("narrative").notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: uuid("deleted_by").references(() => user.id, { onDelete: "set null" }),
    deletionReason: text("deletion_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("reports_reporter_id_idx").on(table.reporterId),
    index("reports_deleted_by_idx").on(table.deletedBy),
    index("reports_status_idx").on(table.status),
    index("reports_created_at_idx").on(table.createdAt),
    index("reports_findings_gin_idx").using("gin", table.findings),
    index("reports_active_idx").on(table.createdAt).where(sql`deleted_at IS NULL`),
  ]
);

export const reportStatusHistory = pgTable(
  "report_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportId: uuid("report_id").notNull().references(() => reports.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").notNull().references(() => user.id, { onDelete: "restrict" }),
    previousStatus: reportStatusEnum("previous_status"),
    newStatus: reportStatusEnum("new_status").notNull(),
    narrative: text("narrative").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("report_status_history_report_id_idx").on(table.reportId),
    index("report_status_history_actor_id_idx").on(table.actorId),
  ]
);

export const reportPhotos = pgTable(
  "report_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportId: uuid("report_id").notNull().references(() => reports.id, { onDelete: "cascade" }),
    historyId: uuid("history_id").references(() => reportStatusHistory.id, { onDelete: "cascade" }),
    photoType: photoTypeEnum("photo_type").notNull().default("REPORT_INITIAL"),
    filePath: text("file_path").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    exifOrMeta: jsonb("exif_or_meta").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("report_photos_report_id_idx").on(table.reportId),
    index("report_photos_history_id_idx").on(table.historyId),
  ]
);

export const notification = pgTable(
  "notification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportId: uuid("report_id").references(() => reports.id, { onDelete: "cascade" }),
    category: notificationCategoryEnum("category").notNull().default("SYSTEM"),
    status: text("status"),
    templateKey: text("template_key").notNull().default("SYSTEM_ALERT"),
    params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
    title: text("title"),
    description: text("description"),
    targetRole: text("target_role"),
    targetUserId: uuid("target_user_id").references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("notification_target_role_idx").on(table.targetRole),
    index("notification_target_user_id_idx").on(table.targetUserId),
    index("notification_created_at_idx").on(table.createdAt),
    index("notification_report_id_idx").on(table.reportId),
    index("notification_template_key_idx").on(table.templateKey),
  ]
);

export const notificationRead = pgTable(
  "notification_read",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    notificationId: uuid("notification_id").notNull().references(() => notification.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("notification_read_user_notif_idx").on(table.userId, table.notificationId),
  ]
);

// ============================================================================
// 6. Drizzle Relations Definitions
// ============================================================================

export const userRelations = relations(user, ({ one, many }) => ({
  rolePerimeter: one(role, { fields: [user.idRolePerimeter], references: [role.id], relationName: "user_role_perimeter" }),
  roleLogbook: one(role, { fields: [user.idRoleLogbook], references: [role.id], relationName: "user_role_logbook" }),
  team: one(team, { fields: [user.idTeam], references: [team.id] }),
  sessions: many(session),
  accounts: many(account),
  batchJobs: many(personnelBatchJob),
  logs: many(log),
  participantActions: many(logParticipantAction),
  reports: many(reports),
}));

export const roleRelations = relations(role, ({ many }) => ({
  usersPerimeter: many(user, { relationName: "user_role_perimeter" }),
  usersLogbook: many(user, { relationName: "user_role_logbook" }),
}));

export const zoneRelations = relations(zone, ({ many }) => ({
  teams: many(team),
  posts: many(post),
  subposts: many(subpost),
  inventoryZones: many(inventoryZone),
}));

export const teamRelations = relations(team, ({ one, many }) => ({
  zone: one(zone, { fields: [team.idZone], references: [zone.id] }),
  users: many(user),
  dailyRotations: many(dailyRotation),
}));

export const postRelations = relations(post, ({ one, many }) => ({
  zone: one(zone, { fields: [post.idZone], references: [zone.id] }),
  subposts: many(subpost),
  dailyRotations: many(dailyRotation),
  logs: many(log),
}));

export const subpostRelations = relations(subpost, ({ one }) => ({
  zone: one(zone, { fields: [subpost.idZone], references: [zone.id] }),
  post: one(post, { fields: [subpost.idPost], references: [post.id] }),
}));

export const shiftRelations = relations(shift, ({ many }) => ({
  logs: many(log),
  dailyRotations: many(dailyRotation),
}));

export const personnelBatchJobRelations = relations(personnelBatchJob, ({ one }) => ({
  creator: one(user, { fields: [personnelBatchJob.createdBy], references: [user.id] }),
}));

export const inventoryRelations = relations(inventory, ({ many }) => ({
  inventoryZones: many(inventoryZone),
}));

export const inventoryZoneRelations = relations(inventoryZone, ({ one, many }) => ({
  inventory: one(inventory, { fields: [inventoryZone.idInventory], references: [inventory.id] }),
  zone: one(zone, { fields: [inventoryZone.idZone], references: [zone.id] }),
  inventoryLogZones: many(inventoryLogZone),
}));

export const logRelations = relations(log, ({ one, many }) => ({
  user: one(user, { fields: [log.idUser], references: [user.id] }),
  post: one(post, { fields: [log.idPost], references: [post.id] }),
  shift: one(shift, { fields: [log.idShift], references: [shift.id] }),
  activities: many(logActivity),
  inventoryLogZones: many(inventoryLogZone),
  participantActions: many(logParticipantAction),
}));

export const inventoryLogZoneRelations = relations(inventoryLogZone, ({ one }) => ({
  log: one(log, { fields: [inventoryLogZone.idLog], references: [log.id] }),
  inventoryZone: one(inventoryZone, { fields: [inventoryLogZone.idInventoryZone], references: [inventoryZone.id] }),
}));

export const logActivityRelations = relations(logActivity, ({ one }) => ({
  log: one(log, { fields: [logActivity.idLog], references: [log.id] }),
}));

export const logParticipantActionRelations = relations(logParticipantAction, ({ one }) => ({
  log: one(log, { fields: [logParticipantAction.logId], references: [log.id] }),
  user: one(user, { fields: [logParticipantAction.userId], references: [user.id] }),
}));

export const dailyRotationRelations = relations(dailyRotation, ({ one }) => ({
  team: one(team, { fields: [dailyRotation.idTeam], references: [team.id] }),
  shift: one(shift, { fields: [dailyRotation.idShift], references: [shift.id] }),
  post: one(post, { fields: [dailyRotation.idPost], references: [post.id] }),
  updater: one(user, { fields: [dailyRotation.updatedBy], references: [user.id] }),
}));

export const reportsRelations = relations(reports, ({ one, many }) => ({
  reporter: one(user, { fields: [reports.reporterId], references: [user.id] }),
  history: many(reportStatusHistory),
  photos: many(reportPhotos),
}));

export const perimeterPartsRelations = relations(perimeterParts, ({ many }) => ({
  damages: many(damageTypes),
}));

export const damageTypesRelations = relations(damageTypes, ({ one }) => ({
  part: one(perimeterParts, { fields: [damageTypes.partId], references: [perimeterParts.id] }),
}));
