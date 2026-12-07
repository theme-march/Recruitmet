import test from "node:test";
import assert from "node:assert/strict";
import { readableRecordData } from "../src/lib/record-detail-data.ts";

test("passport metadata in remarks becomes individual fields without duplicated JSON", () => {
  const result = readableRecordData({ passportNumber: "A123", fullName: "Current Name", remarks: JSON.stringify({ givenName: "Ahmed", fullName: "Earlier Name", nationality: "BANGLADESHI" }) });
  assert.equal(result.remarks, undefined);
  assert.deepEqual(result, { passportNumber: "A123", fullName: "Current Name", givenName: "Ahmed", nationality: "BANGLADESHI" });
});
test("human remarks inside legacy metadata are retained", () => {
  assert.equal(readableRecordData({ remarks: '{"givenName":"Ahmed","remarks":"Original checked"}' }).remarks, "Original checked");
});
test("ordinary remarks and invalid JSON remain untouched", () => {
  for (const remarks of ["Original checked", "{unfinished", "[1,2]", "null", "123"]) {
    const data = { remarks };
    assert.deepEqual(readableRecordData(data), data);
  }
});
