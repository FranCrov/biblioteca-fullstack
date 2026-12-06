import express from "express";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { createCatalogChatRouter } from "../src/routes/catalog-chat.routes.js";
import { errorMiddleware } from "../src/middlewares/error.middleware.js";
import { buildSwaggerSpec } from "../src/docs/swagger.js";
import { createProposalStore } from "../src/lib/catalog-proposals.js";

it("documents catalog chat for both signed-in roles", () => {
  expect(buildSwaggerSpec().paths["/api/v1/catalog-chat"]?.post?.responses).toMatchObject({
    200: expect.any(Object), 400: expect.any(Object), 401: expect.any(Object),
    413: expect.any(Object), 503: expect.any(Object),
  });
  const schema = buildSwaggerSpec().paths["/api/v1/catalog-chat"].post!.responses[200].schema!;
  expect(schema.properties!.proposal.properties!.action.enum).toEqual(["create", "archive", "edit", "restore", "cover"]);
});

vi.mock("../src/middlewares/auth.middleware.js", () => ({
  authMiddleware: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const role = req.get("x-test-role");
    if (role !== "user" && role !== "admin") return res.sendStatus(401);
    req.user = { id: req.get("x-test-id") ?? "owner", role, email: "test@example.test" };
    next();
  },
  requireRole: () => (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.user?.role !== "admin") return res.sendStatus(403);
    next();
  },
}));

it("answers for both signed-in roles and rejects anonymous or invalid input before generation", async () => {
  const answer = vi.fn().mockResolvedValue("Sí, está disponible.");
  const app = express().use(express.json(), createCatalogChatRouter(answer), errorMiddleware);
  await request(app).post("/").send({ prompt: "¿Tienen Ficciones?" }).expect(401);
  await request(app).post("/").set("x-test-role", "user").send({ prompt: " " }).expect(400);
  expect(answer).not.toHaveBeenCalled();
  for (const role of ["user", "admin"]) {
    await request(app).post("/").set("x-test-role", role).send({ prompt: "¿Tienen Ficciones?" })
      .expect(200, { text: "Sí, está disponible." });
  }
  expect(answer).toHaveBeenCalledTimes(2);
});

it("rejects non-owners, consumes canceled proposals, and resolves concurrent confirmations once", async () => {
  const store = createProposalStore();
  const write = vi.fn();
  const app = express().use(express.json(), createCatalogChatRouter(async () => "ok", async (actor, id, confirm) => {
    const action = store.consume(actor.id, id);
    if (confirm) write(action);
  }), errorMiddleware);
  const action = { action: "create", book: { title: "Ficciones", author: "Borges", genre: "Fiction", publishedYear: 1944, isbn: "1234567890", available: true } } as const;
  const cancel = store.issue("owner", action);
  const approval = store.issue("owner", action);
  const post = (id: string, confirm: boolean, role = "admin", owner = "owner") =>
    request(app).post(`/proposals/${id}`).set("x-test-role", role).set("x-test-id", owner).send({ confirm });
  await post(approval.id, true, "user").expect(403);
  await post(approval.id, true, "admin", "other").expect(404);
  await post(cancel.id, false).expect(204);
  await post(cancel.id, true).expect(404);
  expect(write).not.toHaveBeenCalled();
  const results = await Promise.all([post(approval.id, true), post(approval.id, true)]);
  expect(results.map((result) => result.status).sort()).toEqual([204, 404]);
  expect(write).toHaveBeenCalledExactlyOnceWith(action);
});
