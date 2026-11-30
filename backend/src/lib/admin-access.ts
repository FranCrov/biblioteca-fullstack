import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import mongoose from "mongoose";
import { z } from "zod";
import type { getDb, startDbSession } from "../config/db.js";

const id = z.string().regex(/^[a-f\d]{24}$/i).transform((value) => new mongoose.mongo.ObjectId(value));
const role = z.enum(["admin", "user"]);
type Db = NonNullable<ReturnType<typeof getDb>>;
type Transaction = Awaited<ReturnType<typeof startDbSession>>;
type Actor = { user: { id: string; role?: unknown }; session: { id: string; impersonatedBy?: unknown } };

function requireAdministrator({ user, session }: Actor) {
  if (user.role !== "admin" || session.impersonatedBy) throw administratorRequired();
}

const administratorRequired = () => APIError.from("FORBIDDEN", {
  code: "ADMIN_REQUIRED", message: "An active administrator session is required.",
});

export function bibliotecaAdmin(db: Db, startSession: typeof startDbSession, providers: string[]) {
  const users = db.collection<{ role?: string; banned?: boolean; banExpires?: Date }>("user");
  const sessions = db.collection<{ userId: mongoose.Types.ObjectId; expiresAt: Date }>("session");
  const guard = db.collection<{ _id: string }>("adminAccessGuard");
  const { ObjectId, MongoServerError } = mongoose.mongo;

  const usable = (now: Date) => ({
    role: "admin",
    $or: [{ banned: { $ne: true } }, { banExpires: { $type: "date" as const, $lte: now } }],
  });

  async function asAdmin<T>(actor: Actor, action: (session: Transaction, now: Date) => Promise<T>) {
    requireAdministrator(actor);
    const session = await startSession();
    try {
      return await session.withTransaction(async () => {
        // Serialize writes across processes before taking the authorization/count snapshot.
        await guard.updateOne({ _id: "admin-access" }, { $set: { revision: new ObjectId() } }, { upsert: true, session });
        const now = new Date();
        const userId = new ObjectId(actor.user.id);
        const user = await users.findOne({ _id: userId, ...usable(now) }, { session });
        const active = await sessions.findOne({ _id: new ObjectId(actor.session.id), userId, expiresAt: { $gt: now }, impersonatedBy: null }, { session });
        if (!user || !active) throw administratorRequired();
        return action(session, now);
      }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, timeoutMS: 5000 });
    } catch (error) {
      // The driver can wrap the standalone server error as a retryable-write error.
      const original = error instanceof MongoServerError ? (error.errorResponse.originalError ?? error) : error;
      if (original instanceof MongoServerError && original.code === 20) {
        throw APIError.from("SERVICE_UNAVAILABLE", { code: "ADMIN_TRANSACTIONS_UNAVAILABLE", message: "Administrator changes require MongoDB transaction support." });
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }

  const notFound = (subject: "User" | "Session") => APIError.from("NOT_FOUND", {
    code: `${subject.toUpperCase()}_NOT_FOUND`, message: `${subject} not found.`,
  });

  return {
    id: "biblioteca-admin",
    endpoints: {
      listUserSessions: createAuthEndpoint("/admin/list-user-sessions", {
        method: "POST", use: [sessionMiddleware], body: z.object({ userId: id }),
      }, async (ctx) => {
        requireAdministrator(ctx.context.session);
        const rows = await sessions.find({ userId: ctx.body.userId, expiresAt: { $gt: new Date() } }, { projection: { expiresAt: 1 } }).toArray();
        return ctx.json({ sessions: rows.map(({ _id, expiresAt }) => ({ id: _id.toHexString(), expiresAt })) });
      }),
      changeLibraryRole: createAuthEndpoint("/admin/change-role", {
        method: "POST", use: [sessionMiddleware], body: z.strictObject({ userId: id, role }),
      }, async (ctx) => {
        const { userId, role } = ctx.body;
        const changed = await asAdmin(ctx.context.session, async (session, now) => {
          const target = await users.findOne({ _id: userId }, { session });
          if (!target) throw notFound("User");
          if ((target.role ?? "user") === role) return false;
          await users.updateOne({ _id: userId }, { $set: { role, updatedAt: now } }, { session });
          // A usable administrator is not banned and can sign in again, even with no active sessions.
          const [remaining] = await users.aggregate([
            { $match: usable(now) },
            { $lookup: {
              from: "account", localField: "_id", foreignField: "userId", as: "signInAccounts",
              pipeline: [{ $match: { $or: [
                { providerId: "credential", password: { $type: "string", $ne: "" } },
                { providerId: { $in: providers } },
              ] } }, { $limit: 1 }],
            } },
            { $match: { "signInAccounts.0": { $exists: true } } },
            { $limit: 1 },
          ], { session }).toArray();
          if (!remaining) throw APIError.from("CONFLICT", { code: "LAST_ADMIN", message: "At least one administrator must be able to sign in." });
          await sessions.deleteMany({ userId }, { session });
          return true;
        });
        return ctx.json({ changed, role });
      }),
      revokeLibrarySession: createAuthEndpoint("/admin/revoke-session-by-id", {
        method: "POST", use: [sessionMiddleware], body: z.strictObject({ userId: id, sessionId: id }),
      }, async (ctx) => {
        await asAdmin(ctx.context.session, async (session, now) => {
          const { userId, sessionId } = ctx.body;
          const result = await sessions.deleteOne({ _id: sessionId, userId, expiresAt: { $gt: now } }, { session });
          if (result.deletedCount === 0) throw notFound("Session");
        });
        return ctx.json({ success: true });
      }),
    },
  };
}
