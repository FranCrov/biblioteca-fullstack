import express from "express";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CatalogProposals } from "../src/lib/catalog-agent.js";

const fixture = vi.hoisted(() => ({
  action: "edit",
  capabilities: undefined as CatalogProposals | undefined,
  book: {
    _id: "507f1f77bcf86cd799439011",
    title: "Dune",
    author: "Herbert",
    isbn: "9780441172719",
    available: false,
    updatedAt: new Date("2026-01-01"),
  },
  services: {
    listBooks: vi.fn(),
    listArchivedBooks: vi.fn(),
    getBookById: vi.fn(),
    updateBook: vi.fn(),
    restoreBook: vi.fn(),
    setBookCover: vi.fn(),
    createBook: vi.fn(),
    archiveBook: vi.fn(),
  },
}));
vi.mock("../src/services/books.service.js", () => fixture.services);
vi.mock("../src/lib/catalog-quota.js", () => ({
  createCatalogQuota:
    () => async (_id: string, generate: () => Promise<unknown>) =>
      generate(),
}));
vi.mock("../src/middlewares/auth.middleware.js", () => ({
  authMiddleware: (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const role = req.get("x-role");
    if (role !== "admin" && role !== "user") return res.sendStatus(401);
    req.user = {
      id: req.get("x-owner") ?? "owner",
      role,
      email: "test@example.test",
    };
    next();
  },
  requireRole:
    () =>
    (
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => (req.user?.role === "admin" ? next() : res.sendStatus(403)),
}));
vi.mock("../src/lib/catalog-agent.js", () => ({
  createCatalogAgent: (
    _key: string,
    lookup: (query: string) => Promise<unknown>,
    capabilities?: CatalogProposals,
  ) => ({
    generate: async () => {
      fixture.capabilities = capabilities;
      await lookup("Dune");
      if (capabilities) {
        if (fixture.action === "restore")
          await capabilities.searchArchived("Dune");
        const book =
          fixture.action === "restore"
            ? capabilities.restoreTarget(fixture.book._id)
            : capabilities.archiveTarget(fixture.book._id);
        if (book && fixture.action === "cover")
          await capabilities.findCover(book);
        else if (book && fixture.action === "edit")
          capabilities.stage({
            action: "edit",
            book,
            changes: { title: "Changed" },
          });
        else if (book) capabilities.stage({ action: "restore", book });
      }
      return { text: "Review" };
    },
  }),
}));
import { apiRouter } from "../src/routes/index.js";
import { errorMiddleware } from "../src/middlewares/error.middleware.js";

const app = express()
  .use(express.json())
  .use("/api/v1", apiRouter)
  .use(errorMiddleware);
const path = "/api/v1/catalog-chat";
const image = Buffer.from("ffd8ff010203ffd9", "hex");
const writeMethods = [
  "updateBook",
  "restoreBook",
  "setBookCover",
  "createBook",
  "archiveBook",
] as const;
const writes = () =>
  writeMethods.reduce(
    (total, method) => total + fixture.services[method].mock.calls.length,
    0,
  );
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GROQ_API_KEY", "fixture-only");
  fixture.services.listBooks.mockResolvedValue({
    data: [fixture.book],
    meta: { total: 1 },
  });
  fixture.services.listArchivedBooks.mockResolvedValue({
    data: [fixture.book],
    meta: { total: 1 },
  });
  fixture.services.getBookById.mockResolvedValue(fixture.book);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(
        async () =>
          new Response(image, { headers: { "content-type": "image/jpeg" } }),
      ),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each(["edit", "restore", "cover"])(
  "preserves persistence across every rejected production %s confirmation",
  async (action) => {
    fixture.action = action;
    const before = JSON.stringify(fixture.book);
    const issue = async () => {
      const response = await request(app)
        .post(path)
        .set("x-role", "admin")
        .send({ prompt: "Change Dune" })
        .expect(200);
      return `${path}/proposals/${response.body.proposal.id}`;
    };
    const canceled = await issue();
    expect(writes()).toBe(0);
    await request(app)
      .post(canceled)
      .set("x-role", "admin")
      .send({ confirm: false })
      .expect(204);
    await request(app)
      .post(canceled)
      .set("x-role", "admin")
      .send({ confirm: true })
      .expect(404);
    expect(writes()).toBe(0);
    const decision = await issue();
    for (const body of [
      {},
      { confirm: "true" },
      { confirm: true, action: "edit" },
    ]) {
      const response = await request(app)
        .post(decision)
        .set("x-role", "admin")
        .send(body)
        .expect(400);
      expect(response.body.error.message).toBe("Invalid catalog decision.");
      expect(writes()).toBe(0);
    }
    await request(app)
      .post(decision)
      .set("x-role", "user")
      .send({ confirm: true })
      .expect(403);
    await request(app)
      .post(decision)
      .set("x-role", "admin")
      .set("x-owner", "other")
      .send({ confirm: true })
      .expect(404);
    expect(writes()).toBe(0);
    expect(JSON.stringify(fixture.book)).toBe(before);
    await request(app)
      .post(decision)
      .set("x-role", "admin")
      .send({ confirm: true })
      .expect(204);
    expect(writes()).toBe(1);
    await request(app)
      .post(decision)
      .set("x-role", "admin")
      .send({ confirm: true })
      .expect(404);
    expect(writes()).toBe(1);
  },
);

it("gives ordinary users no archived search or write capabilities", async () => {
  fixture.action = "edit";
  await request(app)
    .post(path)
    .set("x-role", "user")
    .send({ prompt: "Edit Dune" })
    .expect(200);
  expect(fixture.capabilities).toBeUndefined();
  expect(fixture.services.listArchivedBooks).not.toHaveBeenCalled();
  expect(writes()).toBe(0);
});

it("rejects a changed cover digest in production before any storage persistence", async () => {
  fixture.action = "cover";
  const response = await request(app)
    .post(path)
    .set("x-role", "admin")
    .send({ prompt: "Find cover" })
    .expect(200);
  expect(response.body.proposal.details.coverUrl).toContain(
    "https://covers.openlibrary.org/",
  );
  expect(writes()).toBe(0);
  vi.mocked(fetch).mockImplementation(
    async () =>
      new Response(Buffer.from("ffd8ff040506ffd9", "hex"), {
        headers: { "content-type": "image/jpeg" },
      }),
  );
  const confirmation = await request(app)
    .post(`${path}/proposals/${response.body.proposal.id}`)
    .set("x-role", "admin")
    .send({ confirm: true })
    .expect(409);
  expect(confirmation.body.error.message).toBe(
    "The proposed cover changed. Search again before confirming.",
  );
  expect(writes()).toBe(0);
});
