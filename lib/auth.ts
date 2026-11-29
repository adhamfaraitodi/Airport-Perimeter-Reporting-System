import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { customSession } from "better-auth/plugins/custom-session";
import { db, schema } from "@/db";
import { resolvePerimeterRole, type UserRole } from "@/lib/roles";

export type { UserRole };
export type AccountStatus = "ACTIVE" | "INACTIVE";
export type { UserPosition } from "@/db/schema";

const isNextBuild = process.env.NEXT_PHASE === "phase-production-build";

if (!process.env.BETTER_AUTH_SECRET && !isNextBuild) {
  throw new Error(
    "FATAL: Environment variable BETTER_AUTH_SECRET wajib dikonfigurasi di .env.local / environment server."
  );
}

export const AUTH_SECRET =
  process.env.BETTER_AUTH_SECRET ||
  (isNextBuild ? "build-time-placeholder-secret-not-for-runtime" : "");

/**
 * Helper to derive a deterministic internal email from NIP when Better-Auth
 * requires an email address on the user record.
 */
export function nipToEmail(nip: string): string {
  return `${nip.trim()}@injourney.com`;
}

export const auth = betterAuth({
  secret: AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  advanced: {
    database: {
      // Generate RFC-4122 UUIDs in JS so both uuid("id") (`user`) and text("id")
      // (`session`, `account`, `verification`, `rate_limit` without SQL DEFAULT) succeed.
      generateId: () => randomUUID(),
    },
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      rateLimit: schema.rateLimit,
    },
  }),
  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 1 day
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5, // 5 minutes signed cache for fast proxy checks
    },
  },
  user: {
    fields: {
      image: "avatarUrl",
    },
    additionalFields: {
      nomorIndukPekerja: {
        type: "string",
        required: true,
        input: true,
      },
      idRolePerimeter: {
        type: "string",
        required: false,
        input: false,
      },
      idRoleLogbook: {
        type: "string",
        required: false,
        input: false,
      },
      idTeam: {
        type: "string",
        required: false,
        input: false,
      },
      position: {
        type: "string",
        required: false,
        defaultValue: "Officer",
        input: true,
      },
      phone: {
        type: "string",
        required: false,
        input: true,
      },
      unit: {
        type: "string",
        required: false,
        defaultValue: "Operasional Bandara",
        input: true,
      },
      status: {
        type: "string",
        required: false,
        defaultValue: "ACTIVE",
        input: false,
      },
      signatureUrl: {
        type: "string",
        required: false,
        input: false,
      },
      deletedAt: {
        type: "date",
        required: false,
        input: false,
      },
    },
  },
  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 30,
      usernameValidator: (val) => /^[0-9]+$/.test(val),
    }),
    customSession(async ({ user, session }) => {
      const u = user as Record<string, unknown>;
      return {
        session,
        user: {
          ...user,
          nip: (u.nomorIndukPekerja as string) || "",
          role: resolvePerimeterRole({
            role: u.role,
            idRolePerimeter: u.idRolePerimeter as string | null,
            idRoleLogbook: u.idRoleLogbook as string | null,
          }),
        },
      };
    }),
    nextCookies(),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
