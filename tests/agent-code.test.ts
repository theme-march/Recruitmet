import test from "node:test";
import assert from "node:assert/strict";
import { nextAgentCode } from "../src/lib/agent-code.ts";
import { withUniqueRetry } from "../src/lib/id-generator.ts";
import { Prisma } from "@prisma/client";

test("starts agent codes at AGT-101 for an empty database", () => {
  assert.equal(nextAgentCode([]), "AGT-101");
});

test("continues after the highest numeric code despite deletions and legacy codes", () => {
  assert.equal(nextAgentCode([
    { code: "AGT-101" }, { code: "AGT-999" }, { code: "AGT-A12F00" }, { code: "CUSTOM-5000" },
  ]), "AGT-1000");
});

test("recomputes the next code when another request claims the same code", async () => {
  const agents = [{ code: "AGT-101" }];
  const attempts: string[] = [];
  const result = await withUniqueRetry(async () => {
    const code = nextAgentCode(agents);
    attempts.push(code);
    if (attempts.length === 1) {
      agents.push({ code });
      throw new Prisma.PrismaClientKnownRequestError("Code already exists", {
        code: "P2002", clientVersion: "6.19.0", meta: { target: ["code"] },
      });
    }
    return code;
  });
  assert.deepEqual(attempts, ["AGT-102", "AGT-103"]);
  assert.equal(result, "AGT-103");
});

test("withUniqueRetry does not retry unrelated unique violations", async () => {
  let calls = 0;
  await assert.rejects(withUniqueRetry(async () => {
    calls++;
    throw new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "6.19.0", meta: { target: ["passportNo"] } });
  }));
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(withUniqueRetry(async () => {
    calls++;
    throw new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "6.19.0", meta: { target: ["fileNo"] } });
  }, 3));
  assert.equal(calls, 3);
});
