import { baseApi } from "@/redux/baseApi";

const chatApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getChatConversations: builder.query({
      query: () => ({
        url: "api/chat/conversations/",
        method: "GET",
      }),
      providesTags: ["ChatConversation"],
    }),

    getChatContacts: builder.query({
      query: (search = "") => {
        const params = new URLSearchParams();
        if (search) params.set("search", search);
        const query = params.toString();
        return {
          url: `api/chat/contacts/${query ? `?${query}` : ""}`,
          method: "GET",
        };
      },
      providesTags: ["ChatContact"],
    }),

    getChatMessages: builder.query({
      query: ({ conversationId, page = 1, records = 30, search = "" }) => {
        const params = new URLSearchParams({
          page: String(page),
          records: String(records),
        });
        if (search) params.set("search", search);
        return {
          url: `api/chat/conversations/${conversationId}/messages/?${params}`,
          method: "GET",
        };
      },
      providesTags: (result, error, { conversationId }) => [
        { type: "ChatMessage", id: conversationId },
      ],
    }),

    getChatConversationAttachments: builder.query({
      query: ({ conversationId, page = 1, records = 30 }) => ({
        url: `api/chat/conversations/${conversationId}/attachments/?page=${page}&records=${records}`,
        method: "GET",
      }),
      providesTags: (result, error, { conversationId }) => [
        { type: "ChatMessage", id: conversationId },
      ],
    }),

    createChatConversation: builder.mutation({
      query: (participantId) => ({
        url: "api/chat/conversations/",
        method: "POST",
        body: { participant_id: participantId },
      }),
      invalidatesTags: ["ChatConversation"],
    }),

    sendChatMessage: builder.mutation({
      query: ({ conversationId, content, replyToId, files = [] }) => {
        const url = `api/chat/conversations/${conversationId}/messages/`;
        const hasReplyTarget =
          replyToId !== undefined && replyToId !== null;
        if (files.length) {
          const body = new FormData();
          body.append("content", content);
          if (hasReplyTarget) body.append("reply_to_id", String(replyToId));
          files.forEach((file) => body.append("attachments", file));
          return { url, method: "POST", body };
        }
        return {
          url,
          method: "POST",
          body: {
            content,
            ...(hasReplyTarget ? { reply_to_id: replyToId } : {}),
          },
        };
      },
      invalidatesTags: (result, error, { conversationId }) => [
        "ChatConversation",
        "ChatUnreadCount",
        { type: "ChatMessage", id: conversationId },
      ],
    }),

    editChatMessage: builder.mutation({
      query: ({ messageId, content }) => ({
        url: `api/chat/messages/${messageId}/`,
        method: "PATCH",
        body: { content },
      }),
      invalidatesTags: ["ChatConversation", "ChatMessage"],
    }),

    deleteChatMessage: builder.mutation({
      query: (messageId) => ({
        url: `api/chat/messages/${messageId}/`,
        method: "DELETE",
      }),
      invalidatesTags: ["ChatConversation", "ChatMessage"],
    }),

    setChatBlock: builder.mutation({
      query: ({ conversationId, blocked }) => ({
        url: `api/chat/conversations/${conversationId}/block/`,
        method: blocked ? "POST" : "DELETE",
      }),
      invalidatesTags: ["ChatConversation", "ChatContact"],
    }),

    deleteChatConversation: builder.mutation({
      query: (conversationId) => ({
        url: `api/chat/conversations/${conversationId}/`,
        method: "DELETE",
      }),
      invalidatesTags: ["ChatConversation", "ChatUnreadCount", "ChatMessage"],
    }),

    markChatMessagesRead: builder.mutation({
      query: (conversationId) => ({
        url: `api/chat/conversations/${conversationId}/read/`,
        method: "POST",
      }),
      invalidatesTags: (result, error, conversationId) => [
        "ChatConversation",
        "ChatUnreadCount",
        { type: "ChatMessage", id: conversationId },
      ],
    }),

    getChatUnreadCount: builder.query({
      query: () => ({
        url: "api/chat/unread-count/",
        method: "GET",
      }),
      providesTags: ["ChatUnreadCount"],
    }),
  }),
});

export const {
  useGetChatConversationsQuery,
  useGetChatContactsQuery,
  useGetChatMessagesQuery,
  useLazyGetChatMessagesQuery,
  useLazyGetChatConversationAttachmentsQuery,
  useCreateChatConversationMutation,
  useSendChatMessageMutation,
  useEditChatMessageMutation,
  useDeleteChatMessageMutation,
  useSetChatBlockMutation,
  useDeleteChatConversationMutation,
  useMarkChatMessagesReadMutation,
  useGetChatUnreadCountQuery,
} = chatApi;

export { chatApi };
