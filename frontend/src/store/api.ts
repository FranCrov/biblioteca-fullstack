import { createApi, type BaseQueryFn } from "@reduxjs/toolkit/query/react";
import { isAxiosError, type AxiosRequestConfig } from "axios";
import { api } from "../lib/api";
import type { BookFilters } from "../schemas/book.schema";
import type { Book, BookInput, BookList, BookComment, BookFeedback } from "../types/book";

type ApiRequest = Pick<
  AxiosRequestConfig,
  "url" | "method" | "params" | "data" | "headers"
>;
type ApiError = { status: number | "FETCH_ERROR"; message: string };

const axiosBaseQuery: BaseQueryFn<ApiRequest, unknown, ApiError> = async (
  request,
  { signal },
) => {
  try {
    const { data } = await api({ ...request, signal });
    return { data };
  } catch (error) {
    if (
      isAxiosError<{ error?: { message?: string } }>(error) &&
      error.response
    ) {
      const message = error.response.data?.error?.message;
      return {
        error: {
          status: error.response.status,
          message:
            typeof message === "string" ? message : "The request failed.",
        },
      };
    }
    return {
      error: { status: "FETCH_ERROR", message: "Could not reach the library." },
    };
  }
};

export const libraryApi = createApi({
  reducerPath: "libraryApi",
  baseQuery: axiosBaseQuery,
  tagTypes: ["Books", "Favorites", "Feedback", "MyRating"],
  endpoints: () => ({}),
});

export const { useGetFavoritesQuery, useSetFavoriteMutation } = libraryApi.injectEndpoints({
  endpoints: (build) => ({
    getFavorites: build.query<Book[], string>({
      query: () => ({ url: "/favorites" }),
      keepUnusedDataFor: 0,
      providesTags: (_result, _error, account) => ["Books", { type: "Favorites", id: account }],
    }),
    setFavorite: build.mutation<void, { account: string; id: string; saved: boolean }>({
      query: ({ id, saved }) => ({
        url: `/favorites/${encodeURIComponent(id)}`, method: saved ? "PUT" : "DELETE",
      }),
      invalidatesTags: (_result, error, { account }) => error ? [] : [{ type: "Favorites", id: account }],
    }),
  }),
});

export const booksApi = libraryApi.injectEndpoints({
  endpoints: (build) => ({
    getGenres: build.query<string[], void>({
      query: () => ({ url: "/books/genres" }),
      providesTags: ["Books"],
    }),
    getFeedback: build.query<BookFeedback, { id: string; page: number }>({
      query: ({ id, page }) => ({ url: `/books/${encodeURIComponent(id)}/feedback`, params: { page } }),
      providesTags: (_result, _error, { id }) => [{ type: "Feedback", id }],
    }),
    getMyRating: build.query<{ rating: number | null }, { id: string; userId: string }>({
      query: ({ id }) => ({ url: `/books/${encodeURIComponent(id)}/rating` }),
      keepUnusedDataFor: 0,
      providesTags: (_result, _error, { id, userId }) => [{ type: "MyRating", id: `${id}:${userId}` }],
    }),
    addComment: build.mutation<BookComment, { id: string; content: string }>({
      query: ({ id, content }) => ({ url: `/books/${encodeURIComponent(id)}/comments`, method: "POST", data: { content } }),
      invalidatesTags: (_result, error, { id }) => error ? [] : [{ type: "Feedback", id }],
    }),
    rateBook: build.mutation<{ rating: number }, { id: string; userId: string; rating: number }>({
      query: ({ id, rating }) => ({ url: `/books/${encodeURIComponent(id)}/rating`, method: "PUT", data: { rating } }),
      invalidatesTags: (_result, error, { id, userId }) => error ? [] : [
        { type: "Feedback", id }, { type: "MyRating", id: `${id}:${userId}` },
      ],
    }),
    getBooks: build.query<BookList, BookFilters>({
      query: (params) => ({ url: "/books", params }),
      providesTags: ["Books"],
    }),
    getAdminBooks: build.query<BookList, BookFilters>({
      query: (params) => ({ url: "/books/admin", params }),
      providesTags: ["Books"],
    }),
    getBookById: build.query<Book, string>({
      query: (id) => ({ url: `/books/${encodeURIComponent(id)}` }),
      providesTags: ["Books"],
    }),
    createBook: build.mutation<Book, BookInput>({
      query: (data) => ({ url: "/books", method: "POST", data }),
      invalidatesTags: (_result, error) => (error ? [] : ["Books"]),
    }),
    updateBook: build.mutation<Book, { id: string; data: Partial<BookInput> }>({
      query: ({ id, data }) => ({
        url: `/books/${encodeURIComponent(id)}`,
        method: "PUT",
        data,
      }),
      invalidatesTags: (_result, error) => (error ? [] : ["Books"]),
    }),
    setBookCover: build.mutation<Book, { id: string; file: File }>({
      query: ({ id, file }) => ({
        url: `/books/${encodeURIComponent(id)}/cover`, method: "PUT", data: file,
        headers: { "Content-Type": file.type },
      }),
      invalidatesTags: (_result, error) => (error ? [] : ["Books"]),
    }),
    archiveBook: build.mutation<Book, string>({
      query: (id) => ({ url: `/books/${encodeURIComponent(id)}/archive`, method: "PATCH" }),
      invalidatesTags: (_result, error) => (error ? [] : ["Books"]),
    }),
    restoreBook: build.mutation<Book, string>({
      query: (id) => ({ url: `/books/${encodeURIComponent(id)}/restore`, method: "PATCH" }),
      invalidatesTags: (_result, error) => (error ? [] : ["Books"]),
    }),
    deleteBook: build.mutation<void, string>({
      query: (id) => ({
        url: `/books/${encodeURIComponent(id)}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, error) => (error ? [] : ["Books"]),
    }),
  }),
});

export const {
  useGetGenresQuery,
  useGetFeedbackQuery,
  useGetMyRatingQuery,
  useAddCommentMutation,
  useRateBookMutation,
  useGetBooksQuery,
  useGetAdminBooksQuery,
  useGetBookByIdQuery,
  useCreateBookMutation,
  useUpdateBookMutation,
  useSetBookCoverMutation,
  useArchiveBookMutation,
  useRestoreBookMutation,
  useDeleteBookMutation,
} = booksApi;
