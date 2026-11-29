type HttpMethod = "get" | "post" | "put" | "patch" | "delete" | "options" | "head";

export interface Schema {
  type?: string;
  format?: string;
  description?: string;
  $ref?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
  required?: string[];
  enum?: Array<string | number | boolean>;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minProperties?: number;
  maxProperties?: number;
  pattern?: string;
  example?: unknown;
  default?: unknown;
  additionalProperties?: boolean | Schema;
}

export interface Parameter {
  name: string;
  in: "query" | "path" | "header" | "body";
  required?: boolean;
  type?: string;
  format?: string;
  description?: string;
  schema?: Schema;
  items?: Schema;
  collectionFormat?: "multi" | "csv";
  pattern?: string;
  minimum?: number;
  maximum?: number;
  enum?: Array<string | number | boolean>;
}

export interface ResponseObject {
  description: string;
  schema?: Schema;
  examples?: Record<string, unknown>;
  headers?: Record<string, { type: string; description: string }>;
}

export interface Operation {
  summary: string;
  description?: string;
  operationId: string;
  tags: string[];
  parameters?: Parameter[];
  consumes?: string[];
  produces?: string[];
  responses: Record<string, ResponseObject>;
}

export type PathItem = Partial<Record<HttpMethod, Operation>>;

export interface SwaggerSpec {
  swagger: "2.0";
  info: {
    title: string;
    version: string;
    description: string;
  };
  basePath: string;
  consumes: string[];
  produces: string[];
  tags: Array<{ name: string; description: string }>;
  paths: Record<string, PathItem>;
  definitions: Record<string, Schema>;
}

export function buildSwaggerSpec(): SwaggerSpec {
  return {
    swagger: "2.0",
    info: {
      title: "Biblioteca API",
      version: "1.0.0",
      description: "Read-only reference for Biblioteca backend endpoints.",
    },
    basePath: "/",
    consumes: ["application/json"],
    produces: ["application/json"],
    tags: [{ name: "Health", description: "Backend liveness." }],
    paths: {
      "/health": {
        get: {
          summary: "Backend health check",
          operationId: "healthGet",
          tags: ["Health"],
          responses: {
            "200": {
              description: "Backend is running.",
              schema: { type: "object", required: ["status"], properties: { status: { type: "string", enum: ["ok"] } } },
            },
          },
        },
      },
    },
    definitions: {},
  };
}
