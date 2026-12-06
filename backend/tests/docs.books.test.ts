import express from "express";
import request from "supertest";
import { expect, it } from "vitest";
import { buildSwaggerSpec } from "../src/docs/swagger.js";

it("publishes every book operation, including archive-before-delete and restore", async () => {
  const app = express();
  app.get("/api/docs/swagger.json", (_req, res) => res.json(buildSwaggerSpec()));
  const { body: { paths, definitions } } = await request(app).get("/api/docs/swagger.json").expect(200);
  const bookOps = Object.entries(paths)
    .filter(([url]) => url.startsWith("/api/v1/books"))
    .flatMap(([url, methods]) => Object.keys(methods as object).map((method) => `${method} ${url}`));
  expect(bookOps.sort()).toEqual([
    "delete /api/v1/books/{id}",
    "get /api/v1/books",
    "get /api/v1/books/admin",
    "get /api/v1/books/genres",
    "get /api/v1/books/{id}",
    "get /api/v1/books/{id}/feedback",
    "get /api/v1/books/{id}/rating",
    "patch /api/v1/books/{id}/archive",
    "patch /api/v1/books/{id}/restore",
    "post /api/v1/books",
    "post /api/v1/books/{id}/comments",
    "put /api/v1/books/{id}",
    "put /api/v1/books/{id}/cover",
    "put /api/v1/books/{id}/rating",
  ]);
  expect(definitions.BookInput.required).not.toContain("available");
  expect(definitions.BookInput.properties.available.default).toBe(true);
  expect(definitions.BookInput.properties.description.maxLength).toBe(500);
  expect(definitions.BookUpdate.properties.description.maxLength).toBe(500);
  expect(definitions.Book.properties.description.maxLength).toBe(500);
  expect(paths["/api/v1/books/{id}/rating"].put.responses[401]).toBeDefined();
  expect(paths["/api/v1/books/{id}/comments"].post.responses[401]).toBeDefined();
  expect(paths["/api/v1/books/{id}"].delete.responses[409]).toBeDefined();
  expect(paths["/api/v1/books/{id}/restore"].patch.responses[403]).toBeDefined();
});
