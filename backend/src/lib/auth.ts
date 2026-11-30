import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { dash } from "@better-auth/infra";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import type { Db } from "mongodb";
import { env, requireEnv } from "../config/env.js";
import { getDb, startDbSession } from "../config/db.js";
import { bibliotecaAdmin } from "./admin-access.js";

export interface SocialCredentials {
  githubClientId?: string;
  githubClientSecret?: string;
  googleClientId?: string;
  googleClientSecret?: string;
}

export function buildSocialProviders(config: SocialCredentials) {
  const providers: {
    github?: { clientId: string; clientSecret: string };
    google?: { clientId: string; clientSecret: string };
  } = {};

  if (config.githubClientId && config.githubClientSecret) {
    providers.github = {
      clientId: config.githubClientId,
      clientSecret: config.githubClientSecret,
    };
  }

  if (config.googleClientId && config.googleClientSecret) {
    providers.google = {
      clientId: config.googleClientId,
      clientSecret: config.googleClientSecret,
    };
  }

  return providers;
}

export function createAuth(db = getDb(), startSession = startDbSession) {
  if (!db)
    throw new Error("MongoDB must be connected before authentication is used");

  const socialProviders = buildSocialProviders(env);
  const adminPlugin = admin({ defaultRole: "user" });
  const { listUsers, getUser, userHasPermission } = adminPlugin.endpoints;
  const dashPlugin = dash();
  // Allow only audited read routes. Dash also registers some state-changing GET endpoints.
  const {
    getDashConfig, getDashValidate, getDashUsers, getDashUser, exportDashUsers, dashGetUserStats, dashGetUserGraphData,
    dashGetUserRetentionData, getUserEvents, getAuditLogs, getAllAuditLogs, getEventTypes,
  } = dashPlugin.endpoints;

  return betterAuth({
    database: mongodbAdapter(db as unknown as Db),
    baseURL: env.betterAuthUrl,
    secret: requireEnv("BETTER_AUTH_SECRET", env.betterAuthSecret),
    emailAndPassword: { enabled: true },
    socialProviders,
    // Self-service sign-out is still available. Unlinking the last usable sign-in
    // method (including during a concurrent promotion) is not supported.
    disabledPaths: ["/unlink-account"],
    plugins: [
      { ...adminPlugin, endpoints: { listUsers, getUser, userHasPermission } },
      { ...dashPlugin, endpoints: {
        getDashConfig, getDashValidate, getDashUsers, getDashUser, exportDashUsers, dashGetUserStats, dashGetUserGraphData,
        dashGetUserRetentionData, getUserEvents, getAuditLogs, getAllAuditLogs, getEventTypes,
      } },
      bibliotecaAdmin(db, startSession, Object.keys(socialProviders)),
    ],
    account: {
      accountLinking: { enabled: true, trustedProviders: ["github"] },
    },
    trustedOrigins: [env.betterAuthUrl],
  });
}

type AuthInstance = ReturnType<typeof createAuth>;
let authInstance: AuthInstance | undefined;

export function getAuth(): AuthInstance {
  if (!authInstance) authInstance = createAuth();
  return authInstance;
}
