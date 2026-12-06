export type BookInput = {
  title: string;
  author: string;
  genre: string;
  description?: string;
  publishedYear: number;
  isbn: string;
  available: boolean;
};

export type Book = BookInput & {
  id: string;
  archivedAt?: string | null;
  coverUrl?: string;
  addedAt: string;
  createdAt: string;
  updatedAt: string;
};

export type BookList = {
  data: Book[];
  meta: { total: number; page: number; limit: number; totalPages: number };
};

export type BookComment = { id: string; content: string; createdAt: string };
export type BookFeedback = {
  comments: BookComment[];
  hasMore: boolean;
  average: number;
  count: number;
};
