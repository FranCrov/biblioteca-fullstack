import { toJSONSchema, type ZodType } from "zod";
import type { Operation, Parameter, PathItem, ResponseObject, Schema } from "./swagger.js";

export interface AuthLike {
  api?: Record<string, unknown>;
  options?: unknown;
}

type EndpointOptions = {
  method?: unknown;
  body?: unknown;
  query?: unknown;
  metadata?: {
    SERVER_ONLY?: boolean;
    allowedMediaTypes?: string[];
    openapi?: { summary?: string; description?: string; responses?: Record<string, unknown> };
  };
};

const methods = ["get", "post", "put", "patch", "delete", "options", "head"] as const;
const primitiveTypes = ["string", "boolean", "number", "integer"];
const string: Schema = { type: "string" };
const integer: Schema = { type: "integer" };
const boolean: Schema = { type: "boolean" };
const timestamp: Schema = { type: "string", format: "date-time" };
const ref = (name: string): Schema => ({ $ref: `#/definitions/${name}` });
const object = (properties: Record<string, Schema>, required?: string[]): Schema => ({
  type: "object", properties, ...(required?.length ? { required } : {}),
});
const authError = (description: string): ResponseObject => ({ description, schema: ref("AuthError") });
const redirect = (description: string): ResponseObject => ({
  description, headers: { Location: { type: "string", description: "Redirect destination." } },
});

export const authDefinitions: Record<string, Schema> = {
  AuthError: object({ code: string, message: string }),
  User: object({
    id: string, name: string, email: string, emailVerified: boolean, image: string,
    role: string, banned: boolean, banReason: string, banExpires: timestamp,
    createdAt: timestamp, updatedAt: timestamp,
  }),
  Session: object({
    id: string, token: string, userId: string, expiresAt: timestamp,
    createdAt: timestamp, updatedAt: timestamp, ipAddress: string, userAgent: string, impersonatedBy: string,
  }),
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

// Swagger 2.0 cannot express JSON Schema unions or null. Project the supported
// keywords only; prefer the concrete branch for nullable scalars.
function swaggerSchema(source: unknown): Schema {
  const raw = record(source);
  const reference = /^#\/components\/schemas\/(User|Session)$/.exec(String(raw.$ref ?? ""));
  if (reference) return ref(reference[1]);
  const branches = raw.anyOf ?? raw.oneOf;
  if (Array.isArray(branches)) {
    const nonNull = branches.filter((branch) => record(branch).type !== "null");
    if (nonNull.length === 1) return swaggerSchema(nonNull[0]);
  }

  const result: Schema = {};
  const type = Array.isArray(raw.type) ? raw.type.find((item) => item !== "null") : raw.type;
  if (typeof type === "string" && [...primitiveTypes, "object", "array"].includes(type)) result.type = type;
  if (raw.properties) {
    result.type = "object";
    result.properties = Object.fromEntries(Object.entries(record(raw.properties)).map(([key, value]) => [key, swaggerSchema(value)]));
  }
  if (Array.isArray(raw.required) && raw.required.length) result.required = raw.required.filter((key): key is string => typeof key === "string");
  if (result.type === "array") result.items = swaggerSchema(raw.items);
  if (typeof raw.additionalProperties === "boolean") result.additionalProperties = raw.additionalProperties;
  else if (raw.additionalProperties && typeof raw.additionalProperties === "object") result.additionalProperties = swaggerSchema(raw.additionalProperties);
  if (typeof raw.description === "string") result.description = raw.description;
  if (typeof raw.format === "string") result.format = raw.format;
  if (typeof raw.pattern === "string") result.pattern = raw.pattern;
  if (raw.default !== undefined) result.default = raw.default;
  if (raw.example !== undefined) result.example = raw.example;
  for (const key of ["minimum", "maximum", "minLength", "maxLength", "minProperties", "maxProperties"] as const) {
    if (typeof raw[key] === "number") result[key] = raw[key];
  }
  const values = Array.isArray(raw.enum) ? raw.enum : [raw.const];
  const enumValues = values.filter((value): value is string | number | boolean => ["string", "number", "boolean"].includes(typeof value));
  if (enumValues.length) result.enum = enumValues;
  return result;
}

function inputSchema(input: unknown): Schema | undefined {
  if (!record(input)._zod) return undefined;
  return swaggerSchema(toJSONSchema(input as ZodType, {
    io: "input", target: "draft-04", unrepresentable: "any",
  }));
}

function queryParameters(query?: Schema): Parameter[] {
  return Object.entries(query?.properties ?? {}).map(([name, schema]) => {
    const { type, items, format, description, enum: values, minimum, maximum } = schema;
    const itemType = items?.type ?? "";
    const array = type === "array" && primitiveTypes.includes(itemType);
    return {
      name, in: "query", required: query?.required?.includes(name) ?? false,
      type: array ? "array" : primitiveTypes.includes(type ?? "") ? type : "string",
      ...(array ? { items: { type: itemType }, collectionFormat: "multi" } : { format, enum: values, minimum, maximum }),
      description,
    };
  });
}

function upstreamResponses(source: Record<string, unknown> = {}): [Operation["responses"], string[]] {
  const responses: Operation["responses"] = {};
  const produces = new Set<string>();
  for (const [status, value] of Object.entries(source)) {
    if (!/^[1-5]\d\d$/.test(status) && status !== "default") continue;
    const { description, content } = record(value);
    const media = record(content);
    for (const type of Object.keys(media)) produces.add(type);
    const schema = record(media["application/json"] ?? Object.values(media)[0]).schema;
    responses[status] = {
      description: typeof description === "string" ? description : "Better Auth response.",
      ...(schema ? { schema: swaggerSchema(schema) } : {}),
    };
  }
  return [responses, [...produces]];
}

function documentAppAuth(path: string, method: string, operation: Operation): void {
  const { responses } = operation;
  if (operation.parameters?.length) responses[400] ??= authError("Invalid parameters; Better Auth errors are flat when a JSON body is returned.");
  if (path.startsWith("/admin/")) {
    responses[401] = { description: "A valid session is required. The response may have no body." };
    if (path === "/admin/has-permission") {
      operation.description = "Any signed-in user can check their current permissions; a missing permission returns success: false.";
      responses[200] = { description: "Permission check result.", schema: object({ success: boolean }, ["success"]) };
    } else if (path === "/admin/stop-impersonating") {
      operation.description = "Requires an impersonated session and the original administrator's session cookie.";
    } else {
      operation.description = `Requires an admin session with the relevant permission. ${operation.description ?? ""}`.trim();
      responses[403] = authError("The session does not have the required permission.");
    }
  }
  switch (path) {
    case "/get-session":
      if (method === "post") {
        operation.description = "This route is registered upstream, but deferred session refresh is not enabled in Biblioteca.";
        operation.responses = { 405: authError("POST requires deferred session refresh. Use GET in this application.") };
      } else {
        responses[200] = { description: "Current session and user, or JSON null when not signed in.", schema: object({ session: ref("Session"), user: ref("User") }, ["session", "user"]) };
      }
      break;
    case "/sign-in/email":
    case "/sign-up/email":
      operation.description = `${operation.description ?? ""} A successful sign-in or registration sets the HTTP-only session cookie; accounts created here default to the user role.`.trim();
      responses[400] = authError("Invalid request body.");
      if (path === "/sign-in/email") {
        responses[200] = { description: "Signed in; sets the session cookie.", schema: object({ token: string, user: ref("User"), redirect: boolean, url: string }, ["token", "user", "redirect"]) };
        responses[401] = authError("Email or password is incorrect.");
      }
      break;
    case "/sign-in/social":
      operation.description = "Starts OAuth. Google and GitHub are only available when configured; the browser follows the returned URL or redirect.";
      responses[200] = { description: "OAuth authorization URL and redirect indicator.", schema: object({ url: string, redirect: boolean }) };
      responses[404] = authError("PROVIDER_NOT_FOUND: the requested OAuth provider is not configured.");
      break;
    case "/callback/:id":
    case "/reset-password/:token":
      delete responses[200];
      responses[302] = redirect(path.startsWith("/callback") ? "Redirects to the OAuth continuation or error page." : "Redirects to the password reset continuation or error page.");
      break;
    case "/admin/list-users":
      responses[200] = { description: "Paginated user accounts.", schema: object({ users: { type: "array", items: ref("User") }, total: integer, limit: integer, offset: integer }, ["users", "total"]) };
      break;
    case "/admin/list-user-sessions":
      responses[200] = { description: "Active sessions without bearer tokens.", schema: object({ sessions: { type: "array", items: object({ id: string, expiresAt: timestamp }, ["id", "expiresAt"]) } }, ["sessions"]) };
      break;
    case "/admin/change-role":
      responses[200] = { description: "Current role. A changed role invalidates the account's existing sessions.", schema: object({ role: { type: "string", enum: ["admin", "user"] }, changed: boolean }, ["role", "changed"]) };
      responses[404] = authError("User not found.");
      responses[409] = authError("LAST_ADMIN: at least one administrator must be able to sign in.");
      responses[503] = authError("MongoDB transactions are not available.");
      break;
    case "/admin/revoke-session-by-id":
      responses[200] = { description: "The selected session was revoked.", schema: object({ success: boolean }, ["success"]) };
      responses[404] = authError("No active session with that ID belongs to the selected user.");
      responses[503] = authError("MongoDB transactions are not available.");
      break;
  }
}

export function addAuthPaths(paths: Record<string, PathItem>, auth: AuthLike): void {
  const disabled = record(auth.options).disabledPaths;
  for (const [name, candidate] of Object.entries(auth.api ?? {})) {
    if (!candidate || !["object", "function"].includes(typeof candidate)) continue;
    const { path, options } = candidate as { path?: unknown; options?: EndpointOptions };
    if (typeof path !== "string" || !options || options.metadata?.SERVER_ONLY || (Array.isArray(disabled) && disabled.includes(path))) continue;

    const segments = Array.from(path.matchAll(/:([A-Za-z0-9_]+)/g), ([, segment]) => segment);
    const url = `/api/auth${path.replace(/:([A-Za-z0-9_]+)/g, "{$1}")}`;
    const registered = [options.method].flat().map((value) => String(value).toLowerCase());
    const metadata = options.metadata?.openapi;
    const dash = path.startsWith("/dash/") || path.startsWith("/events/");
    const body = inputSchema(options.body);
    const query = queryParameters(inputSchema(options.query));
    for (const method of methods.filter((value) => registered.includes(value))) {
      const parameters: Parameter[] = [
        ...segments.map((name): Parameter => ({ name, in: "path", type: "string", required: true })),
        ...query,
      ];
      if (body && method !== "get" && method !== "head") {
        parameters.push({ name: "body", in: "body", required: Boolean(body.required?.length), schema: body });
      }
      const [responses, produces] = upstreamResponses(metadata?.responses);
      const consumes = options.metadata?.allowedMediaTypes?.filter(Boolean);
      const operation: Operation = {
        operationId: `auth_${method}_${name.replace(/[^A-Za-z0-9_]/g, "_")}`,
        summary: metadata?.summary ?? `Better Auth: ${name}`,
        description: dash ? "Provider-managed Dash infrastructure operation; authorization and availability are defined by Better Auth Infra." : metadata?.description,
        tags: [dash ? "Dash infrastructure" : "Authentication"],
        parameters, responses,
        ...(consumes?.length ? { consumes } : {}),
        ...(produces.length ? { produces } : {}),
      };
      if (!dash) documentAppAuth(path, method, operation);
      if (!Object.keys(operation.responses).length) {
        operation.responses.default = { description: "Response contract not provided by the installed Better Auth endpoint metadata." };
      }
      paths[url] ??= {};
      paths[url][method] = operation;
    }
  }
}
