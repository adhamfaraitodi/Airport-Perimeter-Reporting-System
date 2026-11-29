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
  if (!UUID_RE.test(r.id)) {
    throw new Error(`Invalid UUID for ${r.name}: ${r.id}`);
  }
}
if (ROLES_SEED_DATA.length !== 10) {
  throw new Error(`Expected 10 seeded roles, got ${ROLES_SEED_DATA.length}`);
}

// Direct APRS role resolution
if (resolvePerimeterRole({ idRolePerimeter: ROLE_PERIMETER_OPERATOR }) !== "OPERATOR") {
  throw new Error("Expected OPERATOR");
}
if (resolvePerimeterRole({ idRolePerimeter: ROLE_PERIMETER_TECHNICIAN }) !== "TECHNICIAN") {
  throw new Error("Expected TECHNICIAN");
}
if (resolvePerimeterRole({ idRolePerimeter: ROLE_PERIMETER_CHIEF }) !== "CHIEF") {
  throw new Error("Expected CHIEF");
}
if (resolvePerimeterRole({ rolePerimeterName: "CHIEF_PERIMETER" }) !== "CHIEF") {
  throw new Error("Expected CHIEF from name");
}
if (resolvePerimeterRole({ idRolePerimeter: ROLE_PERIMETER_REPORTER }) !== "REPORTER") {
  throw new Error("Expected REPORTER");
}

// Fallback from Logbook role when idRolePerimeter is null
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_USER }) !== "REPORTER") {
  throw new Error("Logbook User -> REPORTER");
}
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_CHIEF }) !== "CHIEF") {
  throw new Error("Logbook Chief -> CHIEF");
}
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_CHIEF_ASSISTANT }) !== "CHIEF") {
  throw new Error("Logbook Chief Assistant -> CHIEF");
}
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_SUPERVISOR }) !== "CHIEF") {
  throw new Error("Logbook Supervisor -> CHIEF");
}
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_DEPT_HEAD }) !== "CHIEF") {
  throw new Error("Logbook Dept Head -> CHIEF");
}
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: ROLE_LOGBOOK_SUPER_ADMIN }) !== "OPERATOR") {
  throw new Error("Logbook Super Admin -> OPERATOR");
}
if (resolvePerimeterRole({ idRolePerimeter: null, idRoleLogbook: null }) !== "REPORTER") {
  throw new Error("Null both -> REPORTER");
}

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
