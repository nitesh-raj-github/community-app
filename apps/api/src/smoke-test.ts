import request from "supertest";

import { app } from "./app.js";
import { seedIfEmpty } from "./seed.js";

async function run() {
  await seedIfEmpty();
  const response = await request(app).get("/api/health");
  if (response.status !== 200 || response.body.status !== "ok") {
    throw new Error("Health check smoke test failed.");
  }
  console.log("Smoke test passed.");
}

void run();
