import assert from "node:assert/strict";
import {
  buildDeterministicSubpostId,
  buildScreeningSubpostRows,
  isTargetScreeningPost,
  resolveSeedMode,
  SCREENING_SUBPOST_NAMES,
  SCREENING_ZONE_ID,
} from "./subpost-seed";

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function runSubpostSeedTests() {
  console.log("Running subpost-seed unit tests...");

  assert.equal(resolveSeedMode([]), "full");
  assert.equal(resolveSeedMode(["--subposts-only"]), "subposts");
  assert.throws(() => resolveSeedMode(["--unknown"]), /Unknown seed argument/);

  const idA = buildDeterministicSubpostId("post-1", "Operasi X-Ray");
  const idB = buildDeterministicSubpostId("post-1", "Operasi X-Ray");
  const idC = buildDeterministicSubpostId("post-2", "Operasi X-Ray");
  assert.equal(idA, idB);
  assert.notEqual(idA, idC);
  assert.match(idA, UUID_V4_RE);

  assert.equal(
    isTargetScreeningPost({
      id: "p1",
      name: "PSCP Domestik",
      idZone: SCREENING_ZONE_ID,
    }),
    true
  );
  assert.equal(
    isTargetScreeningPost({
      id: "p2",
      name: "OOG Internasional",
      idZone: SCREENING_ZONE_ID,
    }),
    true
  );
  assert.equal(
    isTargetScreeningPost({
      id: "p3",
      name: "Posko Perimeter",
      idZone: SCREENING_ZONE_ID,
    }),
    false
  );
  assert.equal(
    isTargetScreeningPost({
      id: "p4",
      name: "PSCP Domestik",
      idZone: "other-zone-id",
    }),
    false
  );

  const rows = buildScreeningSubpostRows([
    { id: "post-pscp", name: "PSCP Domestik", idZone: SCREENING_ZONE_ID },
    { id: "post-other", name: "Patroli", idZone: SCREENING_ZONE_ID },
  ]);
  assert.equal(rows.length, SCREENING_SUBPOST_NAMES.length);
  assert.ok(rows.every((r) => r.id_post === "post-pscp" && r.id_zone === SCREENING_ZONE_ID));

  console.log("All subpost-seed unit tests passed!");
}

runSubpostSeedTests();
