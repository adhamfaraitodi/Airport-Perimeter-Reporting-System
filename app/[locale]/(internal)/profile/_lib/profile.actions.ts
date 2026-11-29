"use server";

import fs from "fs";
import path from "path";
import sharp from "sharp";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { auth, type UserRole } from "@/lib/auth";
import { resolvePerimeterRole } from "@/lib/roles";
import { getUploadRootDir } from "@/lib/evidence-image";
import { updateProfileSchema } from "./profile.schema";

export interface ProfileData {
  id: string;
  name: string;
  nip: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  unit: string;
  status: string;
  image?: string | null;
  signatureUrl?: string | null;
  createdAt?: string;
}

export interface UpdateProfileInput {
  name: string;
  phone?: string | null;
  avatarDataUrl?: string | null; // Base64 dataUrl or null to remove
}

export interface UpdateProfileResult {
  success: boolean;
  user?: ProfileData;
  errorMessage?: string;
}

/**
 * Fetch current authenticated user profile directly from PostgreSQL DB.
 */
export async function getProfileAction(): Promise<{
  success: boolean;
  user?: ProfileData;
  errorMessage?: string;
}> {
  try {
    const reqHeaders = await headers();
    const session = await auth.api.getSession({ headers: reqHeaders }).catch(() => null);

    const targetUserId = session?.user?.id;

    if (!targetUserId) {
      return { success: false, errorMessage: "Sesi pengguna tidak valid. Silakan login kembali." };
    }

    const record = await db.query.user.findFirst({
      where: eq(schema.user.id, targetUserId),
    });

    if (!record || record.status === "INACTIVE" || Boolean(record.deletedAt)) {
      return { success: false, errorMessage: "Data profil tidak ditemukan atau akun nonaktif." };
    }

    return {
      success: true,
      user: {
        id: record.id,
        name: record.name,
        nip: record.nomorIndukPekerja,
        email: record.email,
        role: resolvePerimeterRole(record),
        phone: record.phone,
        unit: record.unit,
        status: record.status,
        image: record.avatarUrl,
        signatureUrl: record.signatureUrl,
        createdAt: record.createdAt?.toISOString(),
      },
    };
  } catch (err) {
    console.error("getProfileAction error:", err);
    return {
      success: false,
      errorMessage: "Gagal memuat profil pengguna dari database.",
    };
  }
}

/**
 * Autonomous Update Profile:
 * - Updates name, phone
 * - Saves compressed WebP avatar to <UPLOAD_DIR>/avatars/
 * - Persists updates to PostgreSQL `user` table
 * - Validates input via Zod updateProfileSchema
 */
export async function updateProfileAction(
  input: UpdateProfileInput
): Promise<UpdateProfileResult> {
  try {
    const reqHeaders = await headers();
    const session = await auth.api.getSession({ headers: reqHeaders }).catch(() => null);

    const targetUserId = session?.user?.id;

    if (!targetUserId) {
      return { success: false, errorMessage: "Sesi pengguna tidak valid. Silakan login kembali." };
    }

    const parsed = updateProfileSchema.safeParse(input);
    if (!parsed.success) {
      const firstError = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
      return { success: false, errorMessage: firstError || "Data profil tidak valid." };
    }

    const existing = await db.query.user.findFirst({
      where: eq(schema.user.id, targetUserId),
    });

    if (!existing || existing.status === "INACTIVE" || Boolean(existing.deletedAt)) {
      return { success: false, errorMessage: "Akun pengguna tidak ditemukan atau nonaktif." };
    }

    let finalImageUrl = existing.avatarUrl;
    const avatarsDir = path.join(/*turbopackIgnore: true*/ getUploadRootDir(), "avatars");

    // 1. Process Avatar
    if (parsed.data.avatarDataUrl !== undefined) {
      if (parsed.data.avatarDataUrl === null) {
        // Remove existing avatar file
        finalImageUrl = null;
        const oldFile = path.join(/*turbopackIgnore: true*/ avatarsDir, `${targetUserId}.webp`);
        if (fs.existsSync(/*turbopackIgnore: true*/ oldFile)) {
          fs.unlinkSync(/*turbopackIgnore: true*/ oldFile);
        }
      } else if (parsed.data.avatarDataUrl.startsWith("data:image/")) {
        // Save avatar file converted to genuine WebP (512x512 cover, quality 85)
        const base64Data = parsed.data.avatarDataUrl.replace(/^data:image\/\w+;base64,/, "");
        const buffer = Buffer.from(base64Data, "base64");
        if (!fs.existsSync(/*turbopackIgnore: true*/ avatarsDir)) {
          fs.mkdirSync(/*turbopackIgnore: true*/ avatarsDir, { recursive: true });
        }
        const filePath = path.join(/*turbopackIgnore: true*/ avatarsDir, `${targetUserId}.webp`);
        const webpBuffer = await sharp(buffer)
          .rotate()
          .resize(512, 512, { fit: "cover" })
          .webp({ quality: 85, effort: 4 })
          .toBuffer();
        fs.writeFileSync(/*turbopackIgnore: true*/ filePath, webpBuffer);
        finalImageUrl = `/uploads/avatars/${targetUserId}.webp?t=${Date.now()}`;
      }
    }

    // 2. Update PostgreSQL
    const [updated] = await db
      .update(schema.user)
      .set({
        name: parsed.data.name.trim(),
        phone: parsed.data.phone ? parsed.data.phone.trim() : null,
        avatarUrl: finalImageUrl,
        updatedAt: new Date(),
      })
      .where(eq(schema.user.id, targetUserId))
      .returning();

    return {
      success: true,
      user: {
        id: updated.id,
        name: updated.name,
        nip: updated.nomorIndukPekerja,
        email: updated.email,
        role: resolvePerimeterRole(updated),
        phone: updated.phone,
        unit: updated.unit,
        status: updated.status,
        image: updated.avatarUrl,
        signatureUrl: updated.signatureUrl,
        createdAt: updated.createdAt?.toISOString(),
      },
    };
  } catch (err) {
    console.error("updateProfileAction error:", err);
    return {
      success: false,
      errorMessage: "Gagal menyimpan perubahan profil ke database.",
    };
  }
}
