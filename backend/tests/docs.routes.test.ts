import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createDocsRouter } from "../src/routes/docs.routes.js";

describe("docs routes", () => {
  const app = express();
  app.use("/api/docs", createDocsRouter());

  it("serves Swagger 2.0 JSON with the health response", async () => {
    const response = await request(app).get("/api/docs/swagger.json").expect(200);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body.swagger).toBe("2.0");
    expect(response.body.paths["/health"].get.responses[200].schema.properties.status.enum).toEqual(["ok"]);
  });

  it("serves a self-contained UI without external scripts or secrets", async () => {
    const response = await request(app).get("/api/docs");
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/text\/html/);
    expect(response.text).toContain("Swagger 2.0");
    expect(response.text).toContain("/api/docs/swagger.json");
    expect(response.text).not.toContain("<script src=");
    expect(response.text).not.toContain("https://cdn");
  });
});
