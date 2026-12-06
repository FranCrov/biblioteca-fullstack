import { libraryApi } from "./api";

type Turn = { prompt: string; text: string };
export type Proposal = { id: string; action: "create" | "archive" | "edit" | "restore" | "cover"; details: Record<string, string | number | boolean> };

export const { useAskCatalogMutation, useResolveCatalogProposalMutation } = libraryApi.injectEndpoints({
  endpoints: (build) => ({
    askCatalog: build.mutation<{ text: string; proposal?: Proposal }, { prompt: string; history: Turn[] }>({
      query: (data) => ({ url: "/catalog-chat", method: "POST", data }),
    }),
    resolveCatalogProposal: build.mutation<void, { id: string; confirm: boolean }>({
      query: ({ id, confirm }) => ({ url: `/catalog-chat/proposals/${encodeURIComponent(id)}`, method: "POST", data: { confirm } }),
      invalidatesTags: (_result, error, { confirm }) => !error && confirm ? ["Books"] : [],
    }),
  }),
});
