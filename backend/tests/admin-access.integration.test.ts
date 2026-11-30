import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createAuth, getAuth } from "../src/lib/auth.js";

const base = "http://127.0.0.1:54023";
const fixture = "Fixture-password-123!";
const port = process.env.BIBLIOTECA_ADMIN_MONGO_PORT;
const standalone = process.env.BIBLIOTECA_ADMIN_STANDALONE === "1";
const dbName = `biblioteca_admin_test_${randomUUID().replaceAll("-", "")}`;
const uri = `mongodb://127.0.0.1:${port}/${dbName}?directConnection=true`;

vi.mock("../src/config/env.js", () => ({
  env: { betterAuthUrl: "http://127.0.0.1:54023", betterAuthSecret: "local-admin-access-integration-test-secret" },
  requireEnv: (_name: string, value: string) => value,
}));

beforeAll(async () => {
  if (!port) return;
  if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) throw new Error("Use a disposable loopback MongoDB port");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
});

afterAll(async () => {
  if (!port) return;
  await mongoose.connection.db?.dropDatabase();
  await mongoose.disconnect();
});

function send(path: string, body?: object, cookie?: string, auth = getAuth()) {
  return auth.handler(new Request(`${base}/api/auth${path}`, {
    method: body ? "POST" : "GET",
    headers: { origin: base, "content-type": "application/json", ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  }));
}

async function account(name: string, role = "user") {
  const email = `${name}@biblioteca.test`;
  const signed = await send("/sign-up/email", { name, email, password: fixture });
  expect(signed.status).toBe(200);
  const { user: { id } } = await signed.json();
  const users = mongoose.connection.db!.collection("user");
  if (role === "admin") await users.updateOne({ _id: new mongoose.mongo.ObjectId(id) }, { $set: { role } });
  return { id, email, cookie: signed.headers.getSetCookie()[0].split(";")[0] };
}

test.skipIf(!port || standalone)("only admins can manage access and two authenticated admins cannot remove one another concurrently", async () => {
  const admin = await account("admin", "admin");
  const peer = await account("peer");
  const role = (userId: string, nextRole: string, cookie?: string) => send("/admin/change-role", { userId, role: nextRole }, cookie);
  const db = mongoose.connection.db!;
  const snapshot = () => Promise.all(["user", "session", "adminAccessGuard"].map((name) => db.collection(name).find().sort({ _id: 1 }).toArray()));
  const before = await snapshot();
  expect((await role(peer.id, "admin")).status).toBe(401);
  expect((await role(peer.id, "admin", peer.cookie)).status).toBe(403);
  expect((await role(peer.id, "owner", admin.cookie)).status).toBe(400);
  expect((await role(admin.id, "user", admin.cookie)).status).toBe(409);
  for (const path of ["/admin/set-role", "/admin/update-user", "/dash/set-user-role", "/dash/execute-adapter", "/unlink-account"]) {
    expect((await send(path, {}, admin.cookie)).status, path).toBe(404);
  }
  expect(await snapshot()).toEqual(before);
  expect((await role(peer.id, "admin", admin.cookie)).status).toBe(200);
  expect(await (await send("/get-session", undefined, peer.cookie)).json()).toBeNull();

  const signin = await send("/sign-in/email", { email: peer.email, password: fixture });
  expect(signin.status).toBe(200);
  const peerCookie = signin.headers.getSetCookie()[0].split(";")[0];
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 4000 }).asPromise();
  const otherInstance = createAuth(connection.db!, () => connection.startSession());
  const replies = await Promise.all([
    role(peer.id, "user", admin.cookie),
    send("/admin/change-role", { userId: admin.id, role: "user" }, peerCookie, otherInstance),
  ]).finally(() => connection.close());
  expect(replies.filter((response) => response.ok)).toHaveLength(1);
  expect([401, 403]).toContain(replies.find((response) => !response.ok)?.status);
  const winner = replies[0].ok ? admin : { ...peer, cookie: peerCookie };
  const demoted = replies[0].ok ? { ...peer, cookie: peerCookie } : admin;
  expect(await db.collection("user").countDocuments({ role: "admin" })).toBe(1);
  expect(await (await send("/get-session", undefined, demoted.cookie)).json()).toBeNull();

  const targetSignin = await send("/sign-in/email", { email: demoted.email, password: fixture });
  expect(targetSignin.status).toBe(200);
  const targetCookie = targetSignin.headers.getSetCookie()[0].split(";")[0];
  const listed = await send("/admin/list-user-sessions", { userId: demoted.id }, winner.cookie);
  expect(listed.status).toBe(200);
  const { sessions: [targetSession] } = await listed.json();
  expect(Object.keys(targetSession).sort()).toEqual(["expiresAt", "id"]);
  const revoke = (userId: string) => send("/admin/revoke-session-by-id", { userId, sessionId: targetSession.id }, winner.cookie);
  expect((await revoke(winner.id)).status).toBe(404);
  expect(await (await send("/get-session", undefined, targetCookie)).json()).not.toBeNull();
  expect((await revoke(demoted.id)).status).toBe(200);
  expect(await (await send("/get-session", undefined, targetCookie)).json()).toBeNull();
  expect((await send("/sign-in/email", { email: winner.email, password: fixture })).status).toBe(200);
}, 15000);

test.skipIf(!port || standalone)("does not count banned or credentialless admins as usable", async () => {
  const actor = await account("eligible-admin", "admin");
  const banned = await account("ineligible-banned", "admin");
  const credentialless = await account("ineligible-credentialless", "admin");
  const db = mongoose.connection.db!;
  await db.collection("user").updateOne({ _id: new mongoose.mongo.ObjectId(banned.id) }, {
    $set: { banned: true, banExpires: new Date("2099-01-01") },
  });
  await db.collection("account").deleteMany({ userId: new mongoose.mongo.ObjectId(credentialless.id) });
  // Isolate this scenario from the administrator created by the concurrency case.
  await db.collection("user").updateMany({ email: { $in: ["admin@biblioteca.test", "peer@biblioteca.test"] } }, { $set: { role: "user" } });
  const snapshot = () => Promise.all(["user", "account", "session", "adminAccessGuard"].map(
    (name) => db.collection(name).find().sort({ _id: 1 }).toArray(),
  ));
  const before = await snapshot();
  const result = await send("/admin/change-role", { userId: actor.id, role: "user" }, actor.cookie);
  expect(result.status).toBe(409);
  expect(await result.json()).toMatchObject({ code: "LAST_ADMIN" });
  expect(await snapshot()).toEqual(before);
}, 15000);

test.skipIf(!port || !standalone)("standalone keeps read access and does not change roles without transaction support", async () => {
  const admin = await account("standalone-admin", "admin");
  const user = await account("standalone-user");
  const result = await send("/admin/change-role", { userId: user.id, role: "admin" }, admin.cookie);
  expect(result.status).toBe(503);
  expect(await mongoose.connection.db!.collection("user").countDocuments({ role: "admin" })).toBe(1);
  expect((await send("/admin/list-users", undefined, admin.cookie)).status).toBe(200);
}, 15000);
