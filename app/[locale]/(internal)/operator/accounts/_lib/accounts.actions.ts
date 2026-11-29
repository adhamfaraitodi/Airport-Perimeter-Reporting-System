"use server";

import { headers } from "next/headers";
import { and, desc, eq, isNull } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db, schema } from "@/db";
import { auth, nipToEmail, type AccountStatus } from "@/lib/auth";
import { perimeterRoleToRoleIds, resolvePerimeterRole } from "@/lib/roles";
import type { ManagedAccount, AccountInput } from "../../../../_lib/accounts-store";
import {
  createAccountSchema,
  updateAccountSchema,
  toggleAccountStatusSchema,
  resetPasswordSchema,
  deleteAccountSchema,
} from "./accounts.schema";

export interface CreateAccountInput extends AccountInput {
  password: string;
}

async function verifyOperatorSession() {
  const reqHeaders = await headers();
  const session = await auth.api.getSession({ headers: reqHeaders }).catch(() => null);

  if (!session?.user?.id) {
    throw new Error("Sesi tidak valid. Silakan login kembali.");
  }

  const userRecord = session.user as Record<string, unknown>;
  const role = resolvePerimeterRole(userRecord);
  const status = userRecord.status as string | undefined;

  if (status === "INACTIVE" || Boolean(userRecord.deletedAt)) {
    throw new Error("Akun Anda telah dinonaktifkan.");
  }

  if (role !== "OPERATOR") {
    throw new Error("Akses ditolak. Hanya Operator yang dapat mengelola akun.");
  }

  return session.user;
}

/**
 * Fetch all active (non-soft-deleted) user accounts from PostgreSQL database.
 */
export async function getAccountsAction(): Promise<{
  success: boolean;
  accounts: ManagedAccount[];
  errorMessage?: string;
}> {
  try {
    await verifyOperatorSession();

    const records = await db
      .select({
        id: schema.user.id,
        nomorIndukPekerja: schema.user.nomorIndukPekerja,
        name: schema.user.name,
        email: schema.user.email,
        phone: schema.user.phone,
        avatarUrl: schema.user.avatarUrl,
        idRolePerimeter: schema.user.idRolePerimeter,
        idRoleLogbook: schema.user.idRoleLogbook,
        position: schema.user.position,
        unit: schema.user.unit,
        status: schema.user.status,
        createdAt: schema.user.createdAt,
      })
      .from(schema.user)
      .where(isNull(schema.user.deletedAt))
      .orderBy(desc(schema.user.createdAt));

    const accounts: ManagedAccount[] = records.map((r) => ({
      id: r.id,
      nip: r.nomorIndukPekerja,
      name: r.name,
      email: r.email,
      phone: r.phone || "-",
      avatarUrl: r.avatarUrl,
      role: resolvePerimeterRole({
        idRolePerimeter: r.idRolePerimeter,
        idRoleLogbook: r.idRoleLogbook,
      }),
      position: r.position || "Officer",
      unit: r.unit,
      status: r.status as AccountStatus,
      createdAt: r.createdAt.toISOString(),
    }));

    return { success: true, accounts };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memuat daftar akun.";
    return { success: false, accounts: [], errorMessage: msg };
  }
}

/**
 * Create a new user account with Better-Auth credentials.
 * Validates input via Zod createAccountSchema.
 */
export async function createAccountAction(
  input: CreateAccountInput
): Promise<{
  success: boolean;
  account?: ManagedAccount;
  errorMessage?: string;
}> {
  try {
    await verifyOperatorSession();

    const parsed = createAccountSchema.safeParse(input);
    if (!parsed.success) {
      const firstError = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
      return { success: false, errorMessage: firstError || "Data akun baru tidak valid." };
    }

    const { nip, name, phone, unit, role, position, status, password } = parsed.data;

    // Check duplicate nomor_induk_pekerja
    const existing = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.nomorIndukPekerja, nip))
      .limit(1);

    if (existing.length > 0) {
      return { success: false, errorMessage: `ID pegawai ${nip} sudah terdaftar pada akun lain.` };
    }

    const email = nipToEmail(nip);
    const resolvedPosition = position || "Officer";

    // Create via Better-Auth signUpEmail
    const res = await auth.api.signUpEmail({
      body: {
        email,
        password,
        name,
        nomorIndukPekerja: nip,
        unit,
        position: resolvedPosition,
        phone: phone || undefined,
      },
    });

    const newUserId = res?.user?.id;
    if (!newUserId) {
      return { success: false, errorMessage: "Gagal membuat akun melalui Better-Auth." };
    }

    // Explicitly set unified role FKs, status, position, username & displayUsername in database
    await db
      .update(schema.user)
      .set({
        ...perimeterRoleToRoleIds(role),
        status,
        position: resolvedPosition,
        username: nip,
        displayUsername: name,
      })
      .where(eq(schema.user.id, newUserId));

    const created: ManagedAccount = {
      id: newUserId,
      nip,
      name,
      email,
      phone: phone || "-",
      avatarUrl: null,
      role,
      position: resolvedPosition,
      unit,
      status,
      createdAt: new Date().toISOString(),
    };

    return { success: true, account: created };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal membuat akun baru.";
    return { success: false, errorMessage: msg };
  }
}

/**
 * Update an existing user account.
 * Validates input via Zod updateAccountSchema.
 */
export async function updateAccountAction(
  id: string,
  input: AccountInput
): Promise<{
  success: boolean;
  account?: ManagedAccount;
  errorMessage?: string;
}> {
  try {
    const currentUser = await verifyOperatorSession();

    const parsed = updateAccountSchema.safeParse({ id, ...input });
    if (!parsed.success) {
      const firstError = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
      return { success: false, errorMessage: firstError || "Data pembaruan akun tidak valid." };
    }

    const { nip, name, phone, unit, role, position, status } = parsed.data;

    if (currentUser.id === id && (role !== "OPERATOR" || status === "INACTIVE")) {
      return {
        success: false,
        errorMessage: "Anda tidak dapat menurunkan peran atau menonaktifkan akun Anda sendiri.",
      };
    }

    const [targetUser] = await db
      .select({
        id: schema.user.id,
        nomorIndukPekerja: schema.user.nomorIndukPekerja,
        email: schema.user.email,
        idRoleLogbook: schema.user.idRoleLogbook,
        deletedAt: schema.user.deletedAt,
      })
      .from(schema.user)
      .where(eq(schema.user.id, id))
      .limit(1);

    if (!targetUser || targetUser.deletedAt) {
      return { success: false, errorMessage: "Akun pengguna tidak ditemukan." };
    }

    // Check duplicate NIP if changed
    const existingNip = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.nomorIndukPekerja, nip))
      .limit(1);

    if (existingNip.length > 0 && existingNip[0].id !== id) {
      return { success: false, errorMessage: `ID pegawai ${nip} sudah terdaftar pada akun lain.` };
    }

    const email =
      targetUser.nomorIndukPekerja === nip ? targetUser.email : nipToEmail(nip);
    const resolvedPosition = position || "Officer";

    await db.transaction(async (tx) => {
      await tx
        .update(schema.user)
        .set({
          name,
          nomorIndukPekerja: nip,
          email,
          phone: phone || null,
          ...perimeterRoleToRoleIds(role, targetUser.idRoleLogbook),
          position: resolvedPosition,
          unit,
          status,
          username: nip,
          displayUsername: name,
          updatedAt: new Date(),
        })
        .where(eq(schema.user.id, id));

      // Revoke active sessions if status becomes INACTIVE
      if (status === "INACTIVE") {
        await tx.delete(schema.session).where(eq(schema.session.userId, id));
      }
    });

    const updated: ManagedAccount = {
      id,
      nip,
      name,
      email,
      phone: phone || "-",
      avatarUrl: input.avatarUrl ?? null,
      role,
      position: resolvedPosition,
      unit,
      status,
      createdAt: new Date().toISOString(),
    };

    return { success: true, account: updated };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memperbarui akun.";
    return { success: false, errorMessage: msg };
  }
}

/**
 * Toggle account status between ACTIVE and INACTIVE.
 * Validates input via Zod toggleAccountStatusSchema.
 */
export async function toggleAccountStatusAction(
  id: string,
  newStatus: AccountStatus
): Promise<{
  success: boolean;
  status?: AccountStatus;
  errorMessage?: string;
}> {
  try {
    const currentUser = await verifyOperatorSession();

    const parsed = toggleAccountStatusSchema.safeParse({ id, newStatus });
    if (!parsed.success) {
      return { success: false, errorMessage: "Status akun tidak valid." };
    }

    if (currentUser.id === id) {
      return {
        success: false,
        errorMessage: "Anda tidak dapat menonaktifkan akun Anda sendiri yang sedang aktif.",
      };
    }

    await db.transaction(async (tx) => {
      await tx
        .update(schema.user)
        .set({
          status: parsed.data.newStatus,
          updatedAt: new Date(),
        })
        .where(eq(schema.user.id, id));

      // Immediately revoke all active sessions when an account is deactivated
      if (parsed.data.newStatus === "INACTIVE") {
        await tx.delete(schema.session).where(eq(schema.session.userId, id));
      }
    });

    return { success: true, status: parsed.data.newStatus };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal mengubah status akun.";
    return { success: false, errorMessage: msg };
  }
}

/**
 * Reset password for a user account.
 * Validates input via Zod resetPasswordSchema.
 */
export async function resetAccountPasswordAction(
  id: string,
  newPassword: string
): Promise<{
  success: boolean;
  errorMessage?: string;
}> {
  try {
    await verifyOperatorSession();

    const parsed = resetPasswordSchema.safeParse({ id, newPassword });
    if (!parsed.success) {
      const firstError = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
      return { success: false, errorMessage: firstError || "Password tidak valid." };
    }

    const hashedPassword = await hashPassword(parsed.data.newPassword);

    await db.transaction(async (tx) => {
      // Update password in Better-Auth credential account record
      await tx
        .update(schema.account)
        .set({
          password: hashedPassword,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.account.userId, id),
            eq(schema.account.providerId, "credential")
          )
        );

      // Revoke existing sessions on password reset
      await tx.delete(schema.session).where(eq(schema.session.userId, id));
    });

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal mereset password akun.";
    return { success: false, errorMessage: msg };
  }
}

/**
 * Delete a user account from PostgreSQL.
 * Validates input via Zod deleteAccountSchema.
 */
export async function deleteAccountAction(
  id: string
): Promise<{
  success: boolean;
  errorMessage?: string;
}> {
  try {
    const currentUser = await verifyOperatorSession();

    const parsed = deleteAccountSchema.safeParse({ id });
    if (!parsed.success) {
      return { success: false, errorMessage: "ID akun tidak valid." };
    }

    if (currentUser.id === id) {
      return {
        success: false,
        errorMessage: "Anda tidak dapat menghapus akun Anda sendiri.",
      };
    }

    await db.delete(schema.user).where(eq(schema.user.id, id));

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus akun.";
    return { success: false, errorMessage: msg };
  }
}
