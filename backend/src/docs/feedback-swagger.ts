import type { PathItem, Schema, Parameter } from "./swagger.js";

const id: Parameter = {
  name: "id",
  in: "path",
  required: true,
  type: "string",
  pattern: "^[a-fA-F0-9]{24}$",
};
const failure = (description: string) => ({
  description,
  schema: { $ref: "#/definitions/ApiError" },
});
const errors = {
  "400": failure("Invalid book id or input."),
  "404": failure("Book not found or archived."),
};
const authentication = {
  "401": failure("A valid session cookie is required."),
};
const rating: Schema = { type: "integer", minimum: 1, maximum: 5 };

export const feedbackDefinitions: Record<string, Schema> = {
  BookComment: {
    type: "object",
    required: ["id", "content", "createdAt"],
    properties: {
      id: { type: "string" },
      content: { type: "string", minLength: 1, maxLength: 2000 },
      createdAt: { type: "string", format: "date-time" },
    },
  },
  BookFeedback: {
    type: "object",
    properties: {
      comments: { type: "array", items: { $ref: "#/definitions/BookComment" } },
      hasMore: { type: "boolean" },
      average: { type: "number", minimum: 0, maximum: 5 },
      count: { type: "integer", minimum: 0 },
    },
  },
  BookRating: {
    type: "object",
    properties: {
      rating: {
        ...rating,
        description: "The current user's rating, or null if not rated.",
      },
    },
  },
};

export function addFeedbackPaths(paths: Record<string, PathItem>): void {
  paths["/api/v1/books/genres"] = {
    get: {
      summary: "List available genres",
      operationId: "booksGenres",
      tags: ["Books"],
      description:
        "Public. Distinct sorted genres of all active books, independent of pagination or loan availability.",
      responses: {
        "200": {
          description: "All catalog genres.",
          schema: { type: "array", items: { type: "string" } },
        },
      },
    },
  };
  paths["/api/v1/books/{id}/feedback"] = {
    get: {
      summary: "Read book comments and ratings",
      operationId: "booksFeedback",
      tags: ["Books"],
      description:
        "Public. Newest comments first, 10 per page. Author identifiers and email addresses are not exposed. Rating average and count include every vote for this book.",
      parameters: [
        id,
        {
          name: "page",
          in: "query",
          type: "integer",
          minimum: 1,
          maximum: 100000,
          description: "Defaults to 1.",
        },
      ],
      responses: {
        "200": {
          description: "Comments page and rating summary.",
          schema: { $ref: "#/definitions/BookFeedback" },
        },
        ...errors,
      },
    },
  };
  paths["/api/v1/books/{id}/comments"] = {
    post: {
      summary: "Comment on a book",
      operationId: "booksComment",
      tags: ["Books"],
      description:
        "Requires a session cookie, not an admin role. Ownership comes from the session; unknown body fields are rejected. Plain text only.",
      parameters: [
        id,
        {
          name: "comment",
          in: "body",
          required: true,
          schema: {
            type: "object",
            required: ["content"],
            additionalProperties: false,
            properties: {
              content: {
                type: "string",
                minLength: 1,
                maxLength: 2000,
                description: "Trimmed, nonblank comment.",
              },
            },
          },
        },
      ],
      responses: {
        "201": {
          description: "Comment posted.",
          schema: { $ref: "#/definitions/BookComment" },
        },
        ...errors,
        ...authentication,
      },
    },
  };
  paths["/api/v1/books/{id}/rating"] = {
    get: {
      summary: "Read your rating",
      operationId: "booksMyRating",
      tags: ["Books"],
      parameters: [id],
      description:
        "Requires a session cookie. Returns only the session user's rating; null when unrated. Response is not cacheable.",
      responses: {
        "200": {
          description: "Your rating.",
          schema: { $ref: "#/definitions/BookRating" },
        },
        ...errors,
        ...authentication,
      },
    },
    put: {
      summary: "Save your rating",
      operationId: "booksRate",
      tags: ["Books"],
      description:
        "Requires a session cookie. Creates or replaces the single rating belonging to this user and book. Unknown fields are rejected.",
      parameters: [
        id,
        {
          name: "rating",
          in: "body",
          required: true,
          schema: {
            type: "object",
            required: ["rating"],
            additionalProperties: false,
            properties: { rating },
          },
        },
      ],
      responses: {
        "200": {
          description: "Rating saved.",
          schema: { $ref: "#/definitions/BookRating" },
        },
        ...errors,
        ...authentication,
        "409": failure(
          "Concurrent update could not be completed. Retry the rating.",
        ),
      },
    },
  };
}
