import type { UserRole } from "../types/auth";
import { authClient } from "./auth-client";

export const adminAccess = {
  changeRole(body: { userId: string; role: UserRole }) {
    return authClient.$fetch<{ changed: boolean; role: UserRole }>("/admin/change-role", { method: "POST", body });
  },
  revokeSession(body: { userId: string; sessionId: string }) {
    return authClient.$fetch<{ success: boolean }>("/admin/revoke-session-by-id", { method: "POST", body });
  },
  refreshSession() {
    authClient.$store.notify("$sessionSignal");
  },
};
