import { addAuthPaths, authDefinitions, type AuthLike } from "./auth-swagger.js";
import { addFeedbackPaths, feedbackDefinitions } from "./feedback-swagger.js";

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

const bookExample = {
  id: "000000000000000000000001",
  title: "Example Title",
  author: "Example Author",
  genre: "Fiction",
  publishedYear: 2020,
  isbn: "9780000000000",
  available: true,
  addedAt: "2026-01-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function errorResponse(description: string): ResponseObject {
  return {
    description,
    schema: { $ref: "#/definitions/ApiError" },
  };
}

function jsonResponse(description: string, definition?: string): ResponseObject {
  return {
    description,
    schema: definition ? { $ref: `#/definitions/${definition}` } : { type: "object" },
    examples: definition === "Book" ? { "application/json": bookExample } : undefined,
  };
}

function idParameter(): Parameter {
  return {
    name: "id",
    in: "path",
    required: true,
    type: "string",
    pattern: "^[a-fA-F0-9]{24}$",
    description: "MongoDB ObjectId of the book.",
  };
}

function listParameters(): Parameter[] {
  return [
    { name: "page", in: "query", type: "integer", minimum: 1, description: "Page number. Defaults to 1." },
    { name: "limit", in: "query", type: "integer", minimum: 1, maximum: 100, description: "Page size. Defaults to 10; the admin UI uses 50." },
    { name: "available", in: "query", type: "string", enum: ["true", "false"], description: "Filter by loan availability." },
    { name: "search", in: "query", type: "string", description: "Case-insensitive title, author or genre search." },
    { name: "genre", in: "query", type: "string", description: "Exact genre filter." },
    { name: "sortBy", in: "query", type: "string", enum: ["title", "author", "genre", "publishedYear", "isbn", "available", "addedAt", "createdAt", "updatedAt"], description: "Sort field. Defaults to addedAt." },
    { name: "sortOrder", in: "query", type: "string", enum: ["asc", "desc"], description: "Sort direction. Defaults to desc." },
  ];
}

function definitions(): Record<string, Schema> {
  return {
    BookInput: {
      type: "object",
      required: ["title", "author", "genre", "publishedYear", "isbn"],
      additionalProperties: false,
      properties: {
        title: { type: "string", description: "1–120 characters." },
        author: { type: "string", description: "1–120 characters." },
        genre: { type: "string", description: "1–60 characters." },
        description: { type: "string", maxLength: 500, description: "Optional plain-text synopsis. Send an empty string to clear it." },
        publishedYear: { type: "integer", minimum: 1450, maximum: new Date().getFullYear() + 1 },
        isbn: { type: "string", pattern: "^(\\d{10}|\\d{13})$", description: "10 or 13 digits; unique." },
        available: { type: "boolean", default: true, description: "Loan availability, independent of archiving." },
      },
    },
    BookUpdate: {
      type: "object",
      minProperties: 1,
      description: "At least one known BookInput field. Unknown fields are rejected.",
      properties: {
        title: { type: "string" },
        author: { type: "string" },
        genre: { type: "string" },
        description: { type: "string", maxLength: 500 },
        publishedYear: { type: "integer" },
        isbn: { type: "string" },
        available: { type: "boolean" },
      },
    },
    Book: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        author: { type: "string" },
        genre: { type: "string" },
        description: { type: "string", maxLength: 500, description: "Optional plain-text synopsis." },
        publishedYear: { type: "integer" },
        isbn: { type: "string" },
        available: { type: "boolean" },
        archivedAt: { type: "string", format: "date-time", description: "Present only for archived books." },
        coverUrl: { type: "string", format: "uri", description: "Read-only public cover image URL, when present." },
        addedAt: { type: "string", format: "date-time" },
        createdAt: { type: "string", format: "date-time" },
        updatedAt: { type: "string", format: "date-time" },
      },
      example: bookExample,
    },
    PaginationMeta: {
      type: "object",
      properties: {
        total: { type: "integer" },
        page: { type: "integer" },
        limit: { type: "integer" },
        totalPages: { type: "integer" },
      },
    },
    BookList: {
      type: "object",
      properties: {
        data: { type: "array", items: { $ref: "#/definitions/Book" } },
        meta: { $ref: "#/definitions/PaginationMeta" },
      },
    },
    ApiError: {
      type: "object",
      properties: {
        success: { type: "boolean", example: false },
        error: {
          type: "object",
          properties: {
            message: { type: "string" },
            details: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  path: { type: "array", items: { type: "string" } },
                  message: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  };
}

function addBookPaths(paths: Record<string, PathItem>): void {
  paths["/health"] = {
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
  };

  paths["/api/v1/books"] = {
    get: {
      summary: "List active books",
      description: "Public, paginated catalog. Archived books are hidden.",
      operationId: "booksList",
      tags: ["Books"],
      parameters: listParameters(),
      responses: {
        "200": jsonResponse("Paginated active books.", "BookList"),
        "400": errorResponse("Invalid query parameters."),
      },
    },
    post: {
      summary: "Create a book",
      description: "Requires an admin session cookie. Availability is independent of archiving.",
      operationId: "booksCreate",
      tags: ["Books"],
      parameters: [{ name: "book", in: "body", required: true, schema: { $ref: "#/definitions/BookInput" } }],
      responses: {
        "201": jsonResponse("Created book.", "Book"),
        "400": errorResponse("Validation failed."),
        "401": errorResponse("No session cookie was supplied."),
        "403": errorResponse("The session user is not an admin."),
        "409": errorResponse("The ISBN already exists."),
      },
    },
  };

  paths["/api/v1/books/admin"] = {
    get: {
      summary: "List all books for administration",
      description: "Requires an admin session cookie. Includes archived books.",
      operationId: "booksListAdmin",
      tags: ["Books"],
      parameters: listParameters(),
      responses: {
        "200": jsonResponse("Paginated books including archived ones.", "BookList"),
        "400": errorResponse("Invalid query parameters."),
        "401": errorResponse("No session cookie was supplied."),
        "403": errorResponse("The session user is not an admin."),
      },
    },
  };

  paths["/api/v1/books/{id}"] = {
    get: {
      summary: "Get an active book",
      description: "Public. Archived books return 404.",
      operationId: "booksGet",
      tags: ["Books"],
      parameters: [idParameter()],
      responses: {
        "200": jsonResponse("Active book.", "Book"),
        "400": errorResponse("Invalid book id."),
        "404": errorResponse("Book not found or archived."),
      },
    },
    put: {
      summary: "Update a book",
      description: "Requires an admin session cookie. Unknown fields are rejected.",
      operationId: "booksUpdate",
      tags: ["Books"],
      parameters: [idParameter(), { name: "book", in: "body", required: true, schema: { $ref: "#/definitions/BookUpdate" } }],
      responses: {
        "200": jsonResponse("Updated book.", "Book"),
        "400": errorResponse("Validation failed or invalid id."),
        "401": errorResponse("No session cookie was supplied."),
        "403": errorResponse("The session user is not an admin."),
        "404": errorResponse("Book not found."),
        "409": errorResponse("The ISBN already exists."),
      },
    },
    delete: {
      summary: "Permanently delete an archived book",
      description: "Requires an admin session cookie. Only archived books can be deleted.",
      operationId: "booksDelete",
      tags: ["Books"],
      parameters: [idParameter()],
      responses: {
        "204": { description: "Book permanently deleted." },
        "400": errorResponse("Invalid book id."),
        "401": errorResponse("No session cookie was supplied."),
        "403": errorResponse("The session user is not an admin."),
        "404": errorResponse("Book not found."),
        "409": errorResponse("The book must be archived before deletion."),
        "503": errorResponse("Cover cleanup could not be confirmed. The book remains archived; retry deletion."),
      },
    },
  };

  paths["/api/v1/books/{id}/cover"] = {
    put: {
      summary: "Upload or replace a book cover",
      description: "Requires an admin session cookie and an active book. Send raw PNG or JPEG bytes, not JSON or multipart (maximum 2 MiB).",
      operationId: "booksSetCover",
      tags: ["Books"],
      consumes: ["image/png", "image/jpeg"],
      parameters: [idParameter(), { name: "image", in: "body", required: true, schema: { type: "string", format: "binary" } }],
      responses: {
        "200": jsonResponse("Book with the new public cover URL.", "Book"),
        "400": errorResponse("Invalid book id or image bytes."),
        "401": errorResponse("No session cookie was supplied."),
        "403": errorResponse("The session user is not an admin."),
        "404": errorResponse("Book not found."),
        "409": errorResponse("The book is archived or changed during the upload."),
        "413": errorResponse("The image exceeds 2 MiB."),
        "415": errorResponse("Unsupported image type or content encoding."),
        "503": errorResponse("Cover storage is unavailable or not configured."),
      },
    },
  };

  paths["/api/v1/books/{id}/archive"] = {
    patch: {
      summary: "Archive a book",
      description: "Requires an admin session cookie. Archived books leave the public catalog but remain in the admin list.",
      operationId: "booksArchive",
      tags: ["Books"],
      parameters: [idParameter()],
      responses: {
        "200": jsonResponse("Archived book.", "Book"),
        "400": errorResponse("Invalid book id."),
        "401": errorResponse("No session cookie was supplied."),
        "403": errorResponse("The session user is not an admin."),
        "404": errorResponse("Book not found."),
      },
    },
  };

  paths["/api/v1/books/{id}/restore"] = {
    patch: {
      summary: "Restore an archived book",
      description: "Requires an admin session cookie. The book returns to the public catalog without changing availability.",
      operationId: "booksRestore",
      tags: ["Books"],
      parameters: [idParameter()],
      responses: {
        "200": jsonResponse("Restored book.", "Book"),
        "400": errorResponse("Invalid book id."),
        "401": errorResponse("No session cookie was supplied."),
        "403": errorResponse("The session user is not an admin."),
        "404": errorResponse("Book not found."),
        "409": errorResponse("Permanent deletion is pending. Retry deletion instead."),
      },
    },
  };
}

export function buildSwaggerSpec(auth: AuthLike = { api: {} }): SwaggerSpec {
  const paths: Record<string, PathItem> = {};
  addBookPaths(paths);
  addFeedbackPaths(paths);
  const favoriteSession = "Requires a Better Auth session cookie. Only the signed-in account's favorites are accessible.";
  paths["/api/v1/favorites"] = { get: {
    summary: "List favorite books", description: favoriteSession,
    operationId: "listFavorites", tags: ["Books"], responses: {
      "200": { description: "Active favorite books (no-store).", schema: { type: "array", items: { $ref: "#/definitions/Book" } } },
      "401": errorResponse("No valid session cookie."),
    },
  } };
  paths["/api/v1/favorites/{id}"] = {
    put: {
      summary: "Save a book as a favorite", description: favoriteSession,
      operationId: "saveFavorite", tags: ["Books"], parameters: [idParameter()], responses: {
        "204": { description: "Saved or already a favorite." },
        "400": errorResponse("Invalid book ID."),
        "401": errorResponse("No valid session cookie."),
        "404": errorResponse("Book missing or archived."),
      },
    },
    delete: {
      summary: "Remove a favorite", description: favoriteSession,
      operationId: "removeFavorite", tags: ["Books"], parameters: [idParameter()], responses: {
        "204": { description: "Removed or already absent." },
        "400": errorResponse("Invalid book ID."),
        "401": errorResponse("No valid session cookie."),
      },
    },
  };
  paths["/api/v1/catalog-chat"] = {
    post: {
      summary: "Ask about the public catalog",
      description: "Requires a Better Auth session cookie. Both roles can search active books. Administrators can search archived books for restoration and propose create, archive, edit, restore or Open Library ISBN cover replacement. Cover search downloads a bounded image for validation but never uploads it or changes books. No comment or rating tools are available.",
      operationId: "catalogChat",
      tags: ["Books"],
      parameters: [{ name: "question", in: "body", required: true, schema: {
        type: "object", required: ["prompt"], additionalProperties: false,
        properties: {
          prompt: { type: "string", description: "1–1000 characters after trimming." },
          history: { type: "array", description: "Up to four prior turns.", items: {
            type: "object", required: ["prompt", "text"], additionalProperties: false,
            properties: { prompt: { type: "string", maxLength: 1000 }, text: { type: "string", maxLength: 2000 } },
          } },
        },
      } }],
      responses: {
        "200": { description: "Answer (Cache-Control: no-store).", schema: {
          type: "object", required: ["text"], properties: {
            text: { type: "string" },
            proposal: { type: "object", required: ["id", "action", "details"], properties: {
              id: { type: "string", format: "uuid" }, action: { type: "string", enum: ["create", "archive", "edit", "restore", "cover"] }, details: { type: "object", description: "Selected book fields; edits include Change <field>; covers include coverUrl and source for preview. Version and digest remain server-side." },
            } },
          },
        } },
        "400": errorResponse("Invalid JSON or prompt."),
        "401": errorResponse("No valid session cookie."),
        "413": errorResponse("Request body too large."),
        "429": errorResponse("Local usage limit or Groq quota reached."),
        "503": errorResponse("Chat is not configured or temporarily unavailable."),
      },
    },
  };
  paths["/api/v1/catalog-chat/proposals/{id}"] = {
    post: {
      summary: "Confirm or cancel a catalog proposal",
      description: "Requires the originating administrator's current Better Auth session. Confirm or cancel create, archive, edit, restore or cover replacement. Proposals expire after two minutes and are consumed once, even if a confirmed write fails. Existing-book changes require the selected version. Cover confirmation downloads and validates the exact proposed image digest before using normal cover storage; no arbitrary URL input is accepted.",
      operationId: "resolveCatalogProposal",
      tags: ["Books"],
      parameters: [
        { name: "id", in: "path", required: true, type: "string", format: "uuid" },
        { name: "decision", in: "body", required: true, schema: {
          type: "object", required: ["confirm"], additionalProperties: false, properties: { confirm: { type: "boolean" } },
        } },
      ],
      responses: {
        "204": { description: "Applied or canceled (Cache-Control: no-store)." },
        "400": errorResponse("Invalid proposal ID or decision."),
        "401": errorResponse("No valid session cookie."),
        "403": errorResponse("Administrator role required."),
        "404": errorResponse("Proposal unavailable, expired, already consumed, or belongs to another user."),
        "409": errorResponse("The book changed or the ISBN already exists."),
        "413": errorResponse("Request body too large."),
        "415": errorResponse("The cover provider did not return a supported image."),
        "502": errorResponse("Unsupported cover-provider redirect."),
        "503": errorResponse("The cover provider or storage is temporarily unavailable."),
      },
    },
  };
  addAuthPaths(paths, auth);

  return {
    swagger: "2.0",
    info: {
      title: "Biblioteca API",
      version: "1.0.0",
      description:
        "Biblioteca application routes use the signed, HTTP-only, SameSite=Lax Better Auth session cookie: better-auth.session_token (prefixed with __Secure- on HTTPS). Make browser requests on the configured application origin; the session is not sent as a Bearer token. Books admin routes require the admin role. Dash infrastructure operations are listed separately and use their own authorization.",
    },
    basePath: "/",
    consumes: ["application/json"],
    produces: ["application/json"],
    tags: [
      { name: "Books", description: "Catalog and admin book operations." },
      { name: "Authentication", description: "Enabled Better Auth endpoints, including plugins." },
      { name: "Dash infrastructure", description: "Provider-managed operations; not part of the Biblioteca client API." },
      { name: "Health", description: "Backend liveness." },
    ],
    paths,
    definitions: { ...definitions(), ...feedbackDefinitions, ...authDefinitions },
  };
}
