import express from "express";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  action: "edit",
  capabilities: undefined as unknown,
  ambiguous: false,
  version: new Date("2026-01-01"),
  id: "507f1f77bcf86cd799439011",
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
  covers: { findInternetCover: vi.fn(), downloadInternetCover: vi.fn() },
}));
vi.mock("../src/services/books.service.js", () => fixture.services);
vi.mock("../src/lib/internet-cover.js", () => fixture.covers);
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
    const role = req.get("x-test-role");
    if (role !== "user" && role !== "admin") return res.sendStatus(401);
    req.user = {
      id: req.get("x-test-id") ?? "owner",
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
    capabilities?: {
      archiveTarget: (id: string) => unknown;
      restoreTarget: (id: string) => unknown;
      searchArchived: (query: string) => Promise<unknown>;
      stage: (action: unknown) => unknown;
      findCover: (book: unknown) => Promise<unknown>;
    },
  ) => ({
    generate: async () => {
      fixture.capabilities = capabilities;
      await lookup("Book");
      if (capabilities) {
        if (fixture.action === "restore")
          await capabilities.searchArchived("Book");
        const book =
          fixture.action === "restore"
            ? capabilities.restoreTarget(fixture.id)
            : capabilities.archiveTarget(fixture.id);
        if (book) {
          if (fixture.action === "cover") await capabilities.findCover(book);
          else
            capabilities.stage({
              action: fixture.action,
              book,
              ...(fixture.action === "edit"
                ? { changes: { description: "New synopsis" } }
                : {}),
            });
        }
      }
      return { text: "Review the proposed action." };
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
beforeEach(() => {
  vi.clearAllMocks();
  fixture.ambiguous = false;
  fixture.capabilities = undefined;
  const book = {
    _id: fixture.id,
    title: "Book",
    author: "Author",
    isbn: "1234567890",
    available: true,
    updatedAt: fixture.version,
  };
  fixture.services.listBooks.mockResolvedValue({
    data: [book],
    meta: { total: 1 },
  });
  fixture.services.listArchivedBooks.mockResolvedValue({
    data: [book],
    meta: { total: 1 },
  });
  fixture.services.getBookById.mockResolvedValue(book);
  fixture.covers.findInternetCover.mockResolvedValue({
    url: "https://covers.openlibrary.org/b/isbn/1234567890-L.jpg?default=false",
    sha256: "a".repeat(64),
  });
  fixture.covers.downloadInternetCover.mockResolvedValue({
    bytes: Buffer.from("image"),
    contentType: "image/jpeg",
    extension: "jpg",
  });
  vi.stubEnv("GROQ_API_KEY", "fixture-only");
});
afterEach(() => vi.unstubAllEnvs());

it.each(["edit", "restore", "cover"])(
  "requires explicit administrator confirmation for production %s dispatch",
  async (action) => {
    fixture.action = action;
    const response = await request(app)
      .post(path)
      .set("x-test-role", "admin")
      .send({ prompt: "Change Book" })
      .expect(200);
    expect(response.body.proposal.action).toBe(action);
    expect(fixture.services.updateBook).not.toHaveBeenCalled();
    expect(fixture.services.restoreBook).not.toHaveBeenCalled();
    expect(fixture.services.setBookCover).not.toHaveBeenCalled();
    const decide = `${path}/proposals/${response.body.proposal.id}`;
    await request(app)
      .post(decide)
      .set("x-test-role", "user")
      .send({ confirm: true })
      .expect(403);
    await request(app)
      .post(decide)
      .set("x-test-role", "admin")
      .set("x-test-id", "other")
      .send({ confirm: true })
      .expect(404);
    await request(app)
      .post(decide)
      .set("x-test-role", "admin")
      .send({ confirm: true })
      .expect(204);
    if (action === "edit")
      expect(fixture.services.updateBook).toHaveBeenCalledWith(
        fixture.id,
        { description: "New synopsis" },
        fixture.version,
      );
    if (action === "restore")
      expect(fixture.services.restoreBook).toHaveBeenCalledWith(
        fixture.id,
        fixture.version,
      );
    if (action === "cover")
      expect(fixture.services.setBookCover).toHaveBeenCalledWith(
        fixture.id,
        expect.objectContaining({ contentType: "image/jpeg" }),
        fixture.version,
      );
    await request(app)
      .post(decide)
      .set("x-test-role", "admin")
      .send({ confirm: true })
      .expect(404);
  },
);

it("keeps ordinary users search-only and rejects direct action input", async () => {
  fixture.action = "restore";
  const response = await request(app)
    .post(path)
    .set("x-test-role", "user")
    .send({ prompt: "Restore Book" })
    .expect(200);
  expect(response.body.proposal).toBeUndefined();
  expect(fixture.capabilities).toBeUndefined();
  expect(fixture.services.listArchivedBooks).not.toHaveBeenCalled();
  await request(app)
    .post(path)
    .set("x-test-role", "user")
    .send({ prompt: "Change Book", action: "edit" })
    .expect(400);
  expect(fixture.services.updateBook).not.toHaveBeenCalled();
});

it("cancels cover changes without fetching again or uploading, and refuses ambiguous selections", async () => {
  fixture.action = "cover";
  const response = await request(app)
    .post(path)
    .set("x-test-role", "admin")
    .send({ prompt: "Find cover" })
    .expect(200);
  await request(app)
    .post(`${path}/proposals/${response.body.proposal.id}`)
    .set("x-test-role", "admin")
    .send({ confirm: false })
    .expect(204);
  expect(fixture.covers.downloadInternetCover).not.toHaveBeenCalled();
  expect(fixture.services.setBookCover).not.toHaveBeenCalled();
  fixture.services.listBooks.mockResolvedValue({
    data: [],
    meta: { total: 2 },
  });
  const ambiguous = await request(app)
    .post(path)
    .set("x-test-role", "admin")
    .send({ prompt: "Find cover" })
    .expect(200);
  expect(ambiguous.body.proposal).toBeUndefined();
  expect(fixture.covers.findInternetCover).toHaveBeenCalledTimes(1);
});
