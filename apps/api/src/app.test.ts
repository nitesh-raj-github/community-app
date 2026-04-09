import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import { app } from "./app.js";
import { seedIfEmpty } from "./seed.js";

test("returns health status", async () => {
  await seedIfEmpty();
  const response = await request(app).get("/api/health");
  assert.equal(response.status, 200);
  assert.equal(response.body.status, "ok");
});
