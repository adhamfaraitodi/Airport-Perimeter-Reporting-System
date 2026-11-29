export type UserRole = "REPORTER" | "OPERATOR" | "CHIEF" | "TECHNICIAN";

// Fixed Logbook Role UUIDs (shared with AVSEC Daily Logbook)
export const ROLE_LOGBOOK_USER = "6e07fd96-e830-4b69-97cb-e95444733753";
export const ROLE_LOGBOOK_CHIEF = "4624aaf0-bde8-4ec1-9ce5-e2fc0c9d6b04";
export const ROLE_LOGBOOK_SUPER_ADMIN = "754b5b70-11d5-4ea2-8e52-050556ab82bc";
export const ROLE_LOGBOOK_SUPERVISOR = "37fc1a17-b444-425a-906d-18550c13c5d9";
export const ROLE_LOGBOOK_CHIEF_ASSISTANT = "3bd8f483-789f-4341-bfc4-1cfe41f77a3c";
export const ROLE_LOGBOOK_DEPT_HEAD = "bb727db7-a2f1-4f38-b080-f36fdb89dc6e";

// Fixed APRS (Perimeter) Role UUIDs (valid RFC 4122 hex UUIDs)
export const ROLE_PERIMETER_REPORTER = "d6e3f4a1-1234-4a12-9b2c-34d5e6f7a8b9";
export const ROLE_PERIMETER_TECHNICIAN = "a1b2c3d4-e5f6-4a8b-9c0d-1e2f3a4b5c6d";
export const ROLE_PERIMETER_OPERATOR = "b2c3d4e5-f6a7-4b9c-8d1e-2f3a4b5c6d7e";
export const ROLE_PERIMETER_CHIEF = "c3d4e5f6-a7b8-4c0d-9e2f-3a4b5c6d7e8f";

export const ROLES_SEED_DATA = [
  { id: ROLE_LOGBOOK_USER, name: "User" },
  { id: ROLE_LOGBOOK_CHIEF, name: "Chief" },
  { id: ROLE_LOGBOOK_SUPER_ADMIN, name: "Super Admin" },
  { id: ROLE_LOGBOOK_SUPERVISOR, name: "Supervisor" },
  { id: ROLE_LOGBOOK_CHIEF_ASSISTANT, name: "Chief Assistant" },
  { id: ROLE_LOGBOOK_DEPT_HEAD, name: "Department Head" },
  { id: ROLE_PERIMETER_REPORTER, name: "REPORTER" },
  { id: ROLE_PERIMETER_TECHNICIAN, name: "TECHNICIAN" },
  { id: ROLE_PERIMETER_OPERATOR, name: "OPERATOR" },
  { id: ROLE_PERIMETER_CHIEF, name: "CHIEF_PERIMETER" },
] as const;

export function isValidPerimeterRole(value: unknown): value is UserRole {
  return (
    value === "REPORTER" ||
    value === "OPERATOR" ||
    value === "CHIEF" ||
    value === "TECHNICIAN"
  );
}

export interface RoleResolutionInput {
  role?: unknown;
  idRolePerimeter?: unknown;
  idRoleLogbook?: unknown;
  rolePerimeterName?: unknown;
  roleLogbookName?: unknown;
}

/**
 * Resolves an account's effective APRS (Perimeter) role:
 * 1. Explicit pre-resolved `role` if already a valid `UserRole`
 * 2. Primary mapping from `idRolePerimeter` / `rolePerimeterName`
 * 3. Cross-app fallback from `idRoleLogbook` / `roleLogbookName` when `idRolePerimeter` is null:
 *    - Chief, Chief Assistant, Supervisor, Department Head -> CHIEF
 *    - Super Admin -> OPERATOR
 *    - User / unknown / missing -> REPORTER
 */
export function resolvePerimeterRole(
  input?: RoleResolutionInput | Record<string, unknown> | null
): UserRole {
  if (!input) return "REPORTER";

  const rec = input as RoleResolutionInput;
  if (isValidPerimeterRole(rec.role)) {
    return rec.role;
  }

  const idPerimeter =
    typeof rec.idRolePerimeter === "string" ? rec.idRolePerimeter.trim() : "";
  const namePerimeter =
    typeof rec.rolePerimeterName === "string"
      ? rec.rolePerimeterName.trim().toUpperCase()
      : "";

  if (idPerimeter === ROLE_PERIMETER_OPERATOR || namePerimeter === "OPERATOR") {
    return "OPERATOR";
  }
  if (
    idPerimeter === ROLE_PERIMETER_TECHNICIAN ||
    namePerimeter === "TECHNICIAN"
  ) {
    return "TECHNICIAN";
  }
  if (
    idPerimeter === ROLE_PERIMETER_CHIEF ||
    namePerimeter === "CHIEF_PERIMETER" ||
    namePerimeter === "CHIEF"
  ) {
    return "CHIEF";
  }
  if (idPerimeter === ROLE_PERIMETER_REPORTER || namePerimeter === "REPORTER") {
    return "REPORTER";
  }

  // Fallback to Logbook role when idRolePerimeter is null/unset
  const idLogbook =
    typeof rec.idRoleLogbook === "string" ? rec.idRoleLogbook.trim() : "";
  const nameLogbook =
    typeof rec.roleLogbookName === "string"
      ? rec.roleLogbookName.trim().toLowerCase()
      : "";

  if (
    idLogbook === ROLE_LOGBOOK_SUPER_ADMIN ||
    nameLogbook === "super admin"
  ) {
    return "OPERATOR";
  }

  if (
    idLogbook === ROLE_LOGBOOK_CHIEF ||
    idLogbook === ROLE_LOGBOOK_CHIEF_ASSISTANT ||
    idLogbook === ROLE_LOGBOOK_SUPERVISOR ||
    idLogbook === ROLE_LOGBOOK_DEPT_HEAD ||
    nameLogbook === "chief" ||
    nameLogbook === "chief assistant" ||
    nameLogbook === "supervisor" ||
    nameLogbook === "department head" ||
    nameLogbook === "departement head"
  ) {
    return "CHIEF";
  }

  return "REPORTER";
}

/**
 * Maps an APRS `UserRole` to `(idRolePerimeter, idRoleLogbook)` foreign keys:
 * - TECHNICIAN is strictly blocked from Logbook (`idRoleLogbook = null`).
 * - Non-technician roles preserve any existing non-null `currentIdRoleLogbook`,
 *   or assign the matching default Logbook role when creating/promoting from null.
 */
export function perimeterRoleToRoleIds(
  role: UserRole,
  currentIdRoleLogbook?: string | null
): { idRolePerimeter: string; idRoleLogbook: string | null } {
  switch (role) {
    case "TECHNICIAN":
      return {
        idRolePerimeter: ROLE_PERIMETER_TECHNICIAN,
        idRoleLogbook: null,
      };
    case "OPERATOR":
      return {
        idRolePerimeter: ROLE_PERIMETER_OPERATOR,
        idRoleLogbook: currentIdRoleLogbook ?? ROLE_LOGBOOK_SUPER_ADMIN,
      };
    case "CHIEF":
      return {
        idRolePerimeter: ROLE_PERIMETER_CHIEF,
        idRoleLogbook: currentIdRoleLogbook ?? ROLE_LOGBOOK_CHIEF,
      };
    case "REPORTER":
    default:
      return {
        idRolePerimeter: ROLE_PERIMETER_REPORTER,
        idRoleLogbook: currentIdRoleLogbook ?? ROLE_LOGBOOK_USER,
      };
  }
}
