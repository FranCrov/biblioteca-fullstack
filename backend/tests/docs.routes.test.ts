import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { buildSwaggerSpec } from "../src/docs/swagger.js";
import { getAuth } from "../src/lib/auth.js";
import { createDocsRouter } from "../src/routes/docs.routes.js";

vi.mock("../src/config/db.js", () => ({ getDb: () => ({ collection: () => ({}) }), startDbSession: vi.fn() }));
vi.mock("../src/config/env.js", () => ({
  env: {
    betterAuthUrl: "http://localhost:5173",
    betterAuthSecret: "synthetic-docs-test-secret-not-for-use-00000",
  },
  requireEnv: (_name: string, value: string) => value,
}));

const auth = {
  api: {
    getSession: Object.assign(() => undefined, {
      path: "/get-session",
      options: { method: "GET" },
    }),
    signInEmail: { path: "/sign-in/email", options: { method: "POST" } },
    adminListUsers: Object.assign(() => undefined, {
      path: "/admin/list-users",
      options: { method: "GET" },
    }),
    notAnEndpoint: {},
  },
};

describe("Swagger 2.0 specification", () => {
  const spec = buildSwaggerSpec(auth);

  it("uses Swagger 2.0 and inventories every enabled operation", () => {
    expect(spec.swagger).toBe("2.0");
    for (const path of [
      "/health",
      "/api/v1/books",
      "/api/v1/books/admin",
      "/api/v1/books/{id}",
      "/api/v1/books/{id}/archive",
      "/api/v1/books/{id}/restore",
      "/api/auth/get-session",
      "/api/auth/sign-in/email",
      "/api/auth/admin/list-users",
    ]) {
      expect(spec.paths).toHaveProperty(path);
    }
    expect(spec.paths).not.toHaveProperty("/api/auth/not-an-endpoint");
    expect(Object.keys(spec.paths["/api/v1/books/{id}"])).toEqual(
      expect.arrayContaining(["get", "put", "delete"]),
    );
  });

  it("documents real cookie auth, roles and statuses without credentials", () => {
    const json = JSON.stringify(spec);
    expect(json).toContain("better-auth.session_token");
    expect(spec).not.toHaveProperty("securityDefinitions");
    expect(json).not.toContain("Authorization: Bearer");
    expect(Object.keys(spec.paths["/api/v1/books"].post.responses)).toEqual(
      expect.arrayContaining(["201", "400", "401", "403", "409"]),
    );
    expect(Object.keys(spec.paths["/api/v1/books/{id}"].delete.responses)).toEqual(
      expect.arrayContaining(["204", "401", "403", "404", "409"]),
    );
    expect(json).not.toMatch(/password\s*[:=]\s*["'][^"']+["']/i);
  });
});

describe("docs routes", () => {
  const app = express();
  app.use("/api/docs", createDocsRouter(getAuth));

  it("serves the specification as JSON with resolvable local schema references", async () => {
    const response = await request(app).get("/api/docs/swagger.json");
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body.swagger).toBe("2.0");
    expect(response.body.paths).toHaveProperty("/api/v1/books/{id}/restore");
    const specs = JSON.stringify(response.body);
    const references = [...specs.matchAll(/"\$ref":"#\/definitions\/([^"/]+)"/g)];
    expect(references.length).toBeGreaterThan(0);
    for (const [, name] of references) expect(response.body.definitions).toHaveProperty(name);
  });

  it("documents registered auth methods and every templated path parameter", async () => {
    const { body: { paths } } = await request(app).get("/api/docs/swagger.json").expect(200);
    expect(paths["/api/auth/get-session"].get.responses[200].schema).toBeDefined();
    expect(paths["/api/auth/get-session"].post.responses[405]).toBeDefined();
    for (const method of ["get", "post"]) {
      expect(paths["/api/auth/callback/{id}"][method].responses[302]).toBeDefined();
    }
    const operationIds = [];
    for (const [path, item] of Object.entries(paths)) {
      const names = Array.from(path.matchAll(/\{([^}]+)\}/g), ([, name]) => name);
      for (const operation of Object.values(item as Record<string, {
        operationId: string;
        parameters?: { in: string; name: string; required?: boolean }[];
      }>)) {
        operationIds.push(operation.operationId);
        const pathParams = (operation.parameters ?? []).filter((param) => param.in === "path");
        expect(pathParams.map((param) => param.name), path).toEqual(names);
        expect(pathParams.every((param) => param.required === true), path).toBe(true);
      }
    }
    expect(new Set(operationIds).size).toBe(operationIds.length);
    const entries = Object.entries(getAuth().api).flatMap(([, endpoint]) => {
      if (!("path" in endpoint) || typeof endpoint.path !== "string" || !("options" in endpoint)) return [];
      const options = endpoint.options as { method: string | string[]; metadata?: { SERVER_ONLY?: boolean } };
      if (options.metadata?.SERVER_ONLY || getAuth().options.disabledPaths?.includes(endpoint.path)) return [];
      const path = `/api/auth${endpoint.path.replace(/:(\w+)/g, "{$1}")}`;
      return [options.method].flat().map((method) => `${method.toLowerCase()} ${path}`);
    });
    const documented = Object.entries(paths)
      .filter(([path]) => path.startsWith("/api/auth/"))
      .flatMap(([path, item]) => Object.keys(item as object).map((method) => `${method} ${path}`));
    expect(documented.sort()).toEqual(entries.sort());
  });

  it("documents the shapes and role behavior used by the app", async () => {
    const { body: { definitions, paths } } = await request(app).get("/api/docs/swagger.json").expect(200);
    expect(definitions.BookInput.required).not.toContain("available");
    expect(paths["/health"].get.responses[200].schema.properties.status.enum).toEqual(["ok"]);
    const signIn = paths["/api/auth/sign-in/email"].post;
    expect(signIn.parameters).toContainEqual(expect.objectContaining({
      in: "body",
      required: true,
      schema: expect.objectContaining({ required: expect.arrayContaining(["email", "password"]) }),
    }));
    expect(signIn.responses[200].schema).toBeDefined();
    expect(signIn.responses[400].schema.$ref).toBe("#/definitions/AuthError");
    expect(paths["/api/auth/sign-in/social"].post.responses[404].description).toContain("PROVIDER_NOT_FOUND");
    const listUsers = paths["/api/auth/admin/list-users"].get;
    expect(listUsers.parameters).toContainEqual(expect.objectContaining({ name: "limit", in: "query" }));
    expect(listUsers.responses[200].schema.properties.users.type).toBe("array");
    expect(paths["/api/auth/admin/change-role"].post.responses[409]).toBeDefined();
    expect(paths["/api/auth/admin/revoke-session-by-id"].post.responses[200]).toBeDefined();
    expect(paths["/api/auth/admin/set-role"]).toBeUndefined();
    expect(paths["/api/auth/dash/set-user-role"]).toBeUndefined();
    expect(paths["/api/auth/dash/user-stats"].get).toBeDefined();
    const permission = paths["/api/auth/admin/has-permission"].post;
    expect(permission.description).toContain("Any signed-in user");
    expect(permission.responses[200].schema.properties.success.type).toBe("boolean");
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

  it("keeps credential-gated Dash user monitoring without exposing access writes", async () => {
    const origin = "http://localhost:5173";
    for (const path of ["/dash/user", "/dash/export-users"]) {
      const response = await getAuth().handler(new Request(`${origin}/api/auth${path}`));
      expect(response.status, path).toBe(401);
      expect(await response.json()).toEqual({ message: "Invalid API key" });
    }
    for (const path of ["/dash/set-user-role", "/dash/execute-adapter", "/dash/sessions/revoke-all"]) {
      const response = await getAuth().handler(new Request(`${origin}/api/auth${path}`, {
        method: "POST", headers: { origin, "content-type": "application/json" }, body: "{}",
      }));
      expect(response.status, path).toBe(404);
    }
  });
});
