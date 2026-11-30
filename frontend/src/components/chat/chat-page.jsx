"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDispatch, useSelector } from "react-redux";
import Image from "next/image";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronDown,
  FileText,
  Info,
  Loader2,
  MessageCircle,
  MoreVertical,
  Paperclip,
  Pencil,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  chatApi,
  useCreateChatConversationMutation,
  useDeleteChatConversationMutation,
  useDeleteChatMessageMutation,
  useEditChatMessageMutation,
  useGetChatContactsQuery,
  useLazyGetChatConversationAttachmentsQuery,
  useGetChatConversationsQuery,
  useGetChatMessagesQuery,
  useGetChatUnreadCountQuery,
  useLazyGetChatMessagesQuery,
  useMarkChatMessagesReadMutation,
  useSendChatMessageMutation,
  useSetChatBlockMutation,
} from "@/redux/features/chat/chatApi";

const getSocketUrl = (token) => {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || window.location.origin;
  const url = new URL("/ws/chat/", apiUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("token", token);
  return url.toString();
};

const toAbsoluteUrl = (url) => {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "";
  return `${baseUrl.replace(/\/$/, "")}${url}`;
};

const getInitials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase() || "?";

const formatTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
};

const formatDateTime = (value) => {
  if (!value) return "Unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
};

const formatFileSize = (size) => {
  if (!size) return "0 B";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

const formatLastSeen = (value) => {
  if (!value) return "Offline";
  return `Last seen ${formatTime(value)}`;
};

const getApiData = (response) => response?.data ?? response;

const getChatRequestError = (error, fallback) => {
  if (error?.status === 413) {
    return "A file exceeds the upload limit configured on the server.";
  }
  return error?.data?.message || fallback;
};

const getApiList = (response) => {
  const data = getApiData(response);
  return Array.isArray(data) ? data : null;
};

const getContactErrorMessage = (error) => {
  switch (error?.status) {
    case 401:
      return "Your session has expired. Sign in again to search for people.";
    case 403:
      return "Your account is not permitted to search for users.";
    case 404:
      return "The people search API was not found. Check that the backend is up to date.";
    case 500:
      return "The server could not search for people. Check the backend logs and database migrations.";
    case "FETCH_ERROR":
      return "Could not reach the server. Check that the backend is running and accessible.";
    default:
      return "People could not be loaded. Please try again.";
  }
};

function PersonAvatar({ person, className = "h-11 w-11" }) {
  return (
    <Avatar className={className}>
      {person?.image ? (
        <AvatarImage src={toAbsoluteUrl(person.image)} alt={person.name} />
      ) : null}
      <AvatarFallback>{getInitials(person?.name)}</AvatarFallback>
    </Avatar>
  );
}

function MessageStatus({ message }) {
  if (!message.delivered_at) {
    return (
      <Check
        className="h-3.5 w-3.5 text-primary-foreground/65"
        aria-label="Sent"
      />
    );
  }
  return (
    <CheckCheck
      className={`h-3.5 w-3.5 ${
        message.read_at ? "text-primary-foreground" : "text-primary-foreground/65"
      }`}
      aria-label={message.read_at ? "Read" : "Delivered"}
    />
  );
}

function MessageBubble({
  message,
  isMine,
  isChatBlocked = false,
  isSearchTarget = false,
  onReply,
  onStartEdit,
  onDelete,
}) {
  const actionsRef = useRef(null);
  const actionsButtonRef = useRef(null);
  const infoCloseRef = useRef(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState(null);

  useEffect(() => {
    if (!actionsOpen) return;
    const closeOnOutsideClick = (event) => {
      if (
        !actionsRef.current?.contains(event.target) &&
        !actionsButtonRef.current?.contains(event.target)
      ) {
        setActionsOpen(false);
      }
    };
    const closeOnScroll = () => setActionsOpen(false);
    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnScroll);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnScroll);
    };
  }, [actionsOpen]);

  useEffect(() => {
    if (!infoOpen) return;
    infoCloseRef.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setInfoOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [infoOpen]);

  const toggleActions = () => {
    if (actionsOpen) {
      setActionsOpen(false);
      return;
    }

    const trigger = actionsButtonRef.current?.getBoundingClientRect();
    if (!trigger) return;

    const menuWidth = 176;
    const menuHeight = isMine && !isChatBlocked && !message.is_deleted ? 180 : 80;
    const topBelow = trigger.bottom + 4;
    const top = topBelow + menuHeight <= window.innerHeight - 8
      ? topBelow
      : Math.max(8, trigger.top - menuHeight - 4);
    const left = Math.max(
      8,
      Math.min(window.innerWidth - menuWidth - 8, trigger.right - menuWidth),
    );
    setMenuPosition({ top, left });
    setActionsOpen(true);
  };

  return (
    <>
      <div
        id={`chat-message-${message.id}`}
        className={`flex scroll-m-8 ${isMine ? "justify-end" : "justify-start"}`}
      >
        <div className="group relative max-w-[88%] sm:max-w-[76%]">
          <div
            className={`rounded-2xl px-4 py-3 shadow-md ring-1 ring-foreground/5 transition-shadow duration-300 ${
              isSearchTarget
                ? "ring-4 ring-primary/40 ring-offset-2 ring-offset-background"
                : ""
            } ${
              isMine
                ? "rounded-br-md bg-primary text-primary-foreground shadow-primary/10"
                : "rounded-bl-md bg-card text-foreground ring-border/70"
            }`}
          >
            {message.reply_to && (
              <div
                className={`mb-2 rounded-md border-l-2 px-2.5 py-1.5 text-xs ${
                  isMine
                    ? "border-primary-foreground/60 bg-primary-foreground/10"
                    : "border-primary bg-background/80"
                }`}
              >
                <p className={`font-semibold ${isMine ? "text-primary-foreground" : "text-primary"}`}>
                  {message.reply_to.sender_name}
                </p>
                <p className={`mt-0.5 line-clamp-2 whitespace-pre-wrap break-words ${
                  isMine ? "text-primary-foreground/75" : "text-muted-foreground"
                }`}>
                  {message.reply_to.is_deleted
                    ? "Message deleted"
                    : message.reply_to.content || "Attachment"}
                </p>
              </div>
            )}
            <p className="whitespace-pre-wrap break-words pr-5 text-sm">
              {message.is_deleted ? "This message was deleted." : message.content}
            </p>
            {!message.is_deleted && message.attachments?.length > 0 && (
              <div className="mt-2 space-y-2">
                {message.attachments.map((attachment) => {
                  const fileUrl = toAbsoluteUrl(attachment.url);
                  if (!fileUrl) return null;
                  if (attachment.content_type?.startsWith("image/")) {
                    return (
                      <a
                        key={attachment.id}
                        href={fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block overflow-hidden rounded-xl"
                      >
                        <Image
                          src={fileUrl}
                          alt={attachment.name}
                          width={480}
                          height={320}
                          unoptimized
                          className="max-h-64 w-full rounded-xl object-cover"
                        />
                      </a>
                    );
                  }
                  return (
                    <a
                      key={attachment.id}
                      href={fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-xl border border-border/60 bg-background/70 p-2.5 text-xs text-foreground transition-colors hover:bg-background"
                    >
                      <FileText className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{attachment.name}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {formatFileSize(attachment.size)}
                      </span>
                    </a>
                  );
                })}
              </div>
            )}
            <div className={`mt-1.5 flex items-center justify-end gap-1.5 text-[10px] tabular-nums ${isMine ? "text-primary-foreground/75" : "text-muted-foreground"}`}>
              {message.is_edited && !message.is_deleted && <span>Edited</span>}
              <time dateTime={message.created_at}>{formatTime(message.created_at)}</time>
              {isMine && !message.is_deleted && <MessageStatus message={message} />}
            </div>
          </div>
          <div
            ref={actionsRef}
            className="absolute right-1 top-1 z-10"
          >
            <button
              ref={actionsButtonRef}
              type="button"
              aria-label="Message actions"
              aria-expanded={actionsOpen}
              onClick={toggleActions}
              className={`flex h-5 w-5 items-center justify-center rounded transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 ${
                isMine
                  ? "bg-primary/80 text-primary-foreground/80 hover:bg-primary hover:text-primary-foreground"
                  : "bg-card/90 text-muted-foreground hover:bg-card hover:text-foreground"
              }`}
            >
              <ChevronDown className="h-3 w-3" />
            </button>
            {actionsOpen && menuPosition && typeof document !== "undefined" && createPortal(
              <div
                ref={actionsRef}
                className="fixed z-[100] min-w-44 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
                style={{ top: menuPosition.top, left: menuPosition.left }}
              >
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  onClick={() => {
                    setActionsOpen(false);
                    setInfoOpen(true);
                  }}
                >
                  <Info className="h-4 w-4 shrink-0" />
                  Message info
                </button>
                {!isChatBlocked && !message.is_deleted && (
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                    onClick={() => {
                      setActionsOpen(false);
                      onReply();
                    }}
                  >
                    <Reply className="h-4 w-4 shrink-0" />
                    Reply
                  </button>
                )}
                {isMine && !isChatBlocked && !message.is_deleted && (
                  <>
                    <div className="my-1 border-t border-border" />
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                      onClick={() => {
                        setActionsOpen(false);
                        onStartEdit();
                      }}
                    >
                      <Pencil className="h-4 w-4 shrink-0" />
                      Edit
                    </button>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-destructive hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                      onClick={() => {
                        setActionsOpen(false);
                        onDelete();
                      }}
                    >
                      <Trash2 className="h-4 w-4 shrink-0" />
                      Delete
                    </button>
                  </>
                )}
              </div>,
              document.body,
            )}
          </div>
        </div>
      </div>
      {infoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setInfoOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={`chat-message-info-${message.id}`}
            className="w-full max-w-sm rounded-xl border border-border bg-background p-5 text-foreground shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 id={`chat-message-info-${message.id}`} className="font-semibold">
                Message info
              </h2>
              <Button
                ref={infoCloseRef}
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close message info"
                onClick={() => setInfoOpen(false)}
              >
                <X />
              </Button>
            </div>
            <p className="mb-4 max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-sm">
              {message.is_deleted ? "This message was deleted." : message.content}
            </p>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Sent</dt>
                <dd>{formatDateTime(message.created_at)}</dd>
              </div>
              {isMine && message.delivered_at && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Delivered</dt>
                  <dd>{formatDateTime(message.delivered_at)}</dd>
                </div>
              )}
              {isMine && message.read_at && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Read</dt>
                  <dd>{formatDateTime(message.read_at)}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>
      )}
    </>
  );
}

export default function ChatPage() {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const socketRef = useRef(null);
  const selectedIdRef = useRef(null);
  const replyToIdRef = useRef(null);
  const attachmentInputRef = useRef(null);
  const conversationActionMenuRef = useRef(null);
  const sharedFilesMenuRef = useRef(null);
  const sharedFilesConversationIdRef = useRef(null);
  const chatSearchRequestRef = useRef(0);
  const typingTimerRef = useRef(null);
  const typingStopTimerRef = useRef(null);
  const typingActiveRef = useRef(false);
  const messageEndRef = useRef(null);
  const pendingMessageJumpRef = useRef(null);
  const messageHighlightTimerRef = useRef(null);
  const messageInputRef = useRef(null);
  const draftBeforeEditRef = useRef("");

  const [selectedId, setSelectedId] = useState(null);
  const [createdConversation, setCreatedConversation] = useState(null);
  const [userSearch, setUserSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [chatError, setChatError] = useState("");
  const [conversationActionError, setConversationActionError] = useState("");
  const [socketStatus, setSocketStatus] = useState("connecting");
  const [presenceByUser, setPresenceByUser] = useState({});
  const [typingByConversation, setTypingByConversation] = useState({});
  const [olderMessages, setOlderMessages] = useState([]);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const [isFindingSearchedMessage, setIsFindingSearchedMessage] = useState(false);
  const [nextHistoryPage, setNextHistoryPage] = useState(2);
  const [historyHasMore, setHistoryHasMore] = useState(null);
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [openConversationMenuId, setOpenConversationMenuId] = useState(null);
  const [conversationMenuPosition, setConversationMenuPosition] = useState(null);
  const [conversationMenuOpen, setConversationMenuOpen] = useState(false);
  const [sharedFilesOpen, setSharedFilesOpen] = useState(false);
  const [searchChatOpen, setSearchChatOpen] = useState(false);
  const [sharedFiles, setSharedFiles] = useState([]);
  const [sharedFilesError, setSharedFilesError] = useState("");
  const [nextSharedFilesPage, setNextSharedFilesPage] = useState(null);
  const [chatSearchInput, setChatSearchInput] = useState("");
  const [chatSearchTerm, setChatSearchTerm] = useState("");
  const [chatSearchResults, setChatSearchResults] = useState([]);
  const [chatSearchError, setChatSearchError] = useState("");
  const [nextChatSearchPage, setNextChatSearchPage] = useState(null);
  const setReplyTarget = useCallback((message) => {
    replyToIdRef.current = message?.id ?? null;
    setReplyingTo(message);
  }, []);
  const closeConversationTools = useCallback(() => {
    chatSearchRequestRef.current += 1;
    pendingMessageJumpRef.current = null;
    sharedFilesConversationIdRef.current = null;
    setConversationMenuOpen(false);
    setSharedFilesOpen(false);
    setSearchChatOpen(false);
    setSharedFiles([]);
    setSharedFilesError("");
    setNextSharedFilesPage(null);
    setChatSearchInput("");
    setChatSearchTerm("");
    setChatSearchResults([]);
    setChatSearchError("");
    setNextChatSearchPage(null);
    setIsFindingSearchedMessage(false);
  }, []);

  const conversationsQuery = useGetChatConversationsQuery();
  const unreadQuery = useGetChatUnreadCountQuery();
  const contactSearch = userSearch.trim();
  const contactsQuery = useGetChatContactsQuery(contactSearch, {
    skip: !contactSearch,
  });
  const messagesQuery = useGetChatMessagesQuery(
    { conversationId: selectedId, page: 1, records: 30 },
    { skip: !selectedId },
  );
  const [loadMessagesPage, olderPageQuery] = useLazyGetChatMessagesQuery();
  const [searchChatMessages, chatSearchQuery] = useLazyGetChatMessagesQuery();
  const [loadSharedAttachments, sharedFilesQuery] =
    useLazyGetChatConversationAttachmentsQuery();
  const [createConversation, createConversationState] = useCreateChatConversationMutation();
  const [sendMessage, sendMessageState] = useSendChatMessageMutation();
  const [editMessage, editMessageState] = useEditChatMessageMutation();
  const [deleteMessage] = useDeleteChatMessageMutation();
  const [setChatBlock, chatBlockState] = useSetChatBlockMutation();
  const [deleteConversation, deleteConversationState] =
    useDeleteChatConversationMutation();
  const [markMessagesRead] = useMarkChatMessagesReadMutation();

  const conversations = useMemo(
    () => getApiList(conversationsQuery.currentData),
    [conversationsQuery.currentData],
  );
  const contacts = getApiList(contactsQuery.currentData);
  const pageData = getApiData(messagesQuery.currentData);
  const pageMessages = useMemo(() => pageData?.results ?? [], [pageData]);
  const totalUnread = getApiData(unreadQuery.data)?.unread_count ?? 0;
  const actionMenuConversation =
    conversations?.find((item) => item.id === openConversationMenuId) ?? null;
  const conversationToolsOpen =
    conversationMenuOpen || sharedFilesOpen || searchChatOpen;
  const selectedConversation =
    conversations?.find((item) => item.id === selectedId) ??
    (createdConversation?.id === selectedId ? createdConversation : null);
  const isChatBlocked = Boolean(
    selectedConversation?.is_blocked_by_me ||
      selectedConversation?.is_blocked_by_them,
  );
  const participant = selectedConversation?.participant
    ? {
        ...selectedConversation.participant,
        ...presenceByUser[selectedConversation.participant.id],
      }
    : null;
  const messages = useMemo(() => {
    const newestPage = [...pageMessages].reverse();
    const uniqueMessages = new Map();
    for (const message of [...olderMessages, ...newestPage]) {
      uniqueMessages.set(message.id, message);
    }
    return [...uniqueMessages.values()];
  }, [olderMessages, pageMessages]);
  const latestMessageId = messages[messages.length - 1]?.id;
  const isTyping = Boolean(
    selectedId && typingByConversation[selectedId]?.is_typing,
  );
  const focusMessageInHistory = useCallback((messageId) => {
    const element = document.getElementById(`chat-message-${messageId}`);
    if (!element) return false;

    element.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(messageId);
    window.clearTimeout(messageHighlightTimerRef.current);
    messageHighlightTimerRef.current = window.setTimeout(
      () => setHighlightedMessageId(null),
      2500,
    );
    return true;
  }, []);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    if (openConversationMenuId === null) return;
    const closeOnOutsideClick = (event) => {
      if (!conversationActionMenuRef.current?.contains(event.target)) {
        setOpenConversationMenuId(null);
        setConversationMenuPosition(null);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("scroll", closeOnOutsideClick, true);
    window.addEventListener("resize", closeOnOutsideClick);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("scroll", closeOnOutsideClick, true);
      window.removeEventListener("resize", closeOnOutsideClick);
    };
  }, [openConversationMenuId]);

  useEffect(() => {
    if (!conversationToolsOpen) return;
    const closeOnOutsideClick = (event) => {
      if (!sharedFilesMenuRef.current?.contains(event.target)) {
        closeConversationTools();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [closeConversationTools, conversationToolsOpen]);

  const invalidateChatData = useCallback((conversationId) => {
    const tags = ["ChatConversation", "ChatUnreadCount"];
    if (conversationId) tags.push({ type: "ChatMessage", id: conversationId });
    dispatch(chatApi.util.invalidateTags(tags));
  }, [dispatch]);

  useEffect(() => {
    let stopped = false;
    let reconnectTimer;
    let heartbeatTimer;
    let retryDelay = 1000;

    const connect = () => {
      const token = localStorage.getItem("accessToken");
      if (!token || stopped) {
        setSocketStatus("offline");
        return;
      }

      const socket = new WebSocket(getSocketUrl(token));
      socketRef.current = socket;

      socket.onopen = () => {
        retryDelay = 1000;
        setSocketStatus("online");
        heartbeatTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "ping" }));
          }
        }, 30000);
      };

      socket.onmessage = (event) => {
        let payload;
        try {
          payload = JSON.parse(event.data);
        } catch {
          setChatError("A real-time update could not be read.");
          return;
        }

        const conversationId = payload.conversation_id;
        if (payload.event === "presence") {
          setPresenceByUser((previous) => ({
            ...previous,
            [payload.user_id]: {
              is_online: payload.is_online,
              last_seen_at: payload.last_seen_at,
            },
          }));
          invalidateChatData(conversationId);
          return;
        }

        if (payload.event === "typing") {
          if (payload.user_id === user?.id) return;
          setTypingByConversation((previous) => ({
            ...previous,
            [conversationId]: {
              user_id: payload.user_id,
              is_typing: payload.is_typing,
            },
          }));
          window.clearTimeout(typingTimerRef.current);
          if (payload.is_typing) {
            typingTimerRef.current = window.setTimeout(() => {
              setTypingByConversation((previous) => ({
                ...previous,
                [conversationId]: { user_id: payload.user_id, is_typing: false },
              }));
            }, 2500);
          }
          return;
        }

        if (
          [
            "message",
            "message_edited",
            "message_deleted",
            "delivery",
            "read",
            "conversation_created",
            "block_status",
            "conversation_deleted",
          ].includes(
            payload.event,
          )
        ) {
          invalidateChatData(conversationId);
        }
        if (
          payload.event === "block_status" &&
          payload.is_blocked &&
          selectedIdRef.current === conversationId
        ) {
          setEditingMessageId(null);
          setDraft(draftBeforeEditRef.current);
          setReplyTarget(null);
          setSelectedFiles([]);
        }
        if (
          payload.event === "conversation_deleted" &&
          selectedIdRef.current === conversationId
        ) {
          closeConversationTools();
          setOpenConversationMenuId(null);
          setConversationMenuPosition(null);
          setSelectedId(null);
          setCreatedConversation(null);
          setDraft("");
          setSelectedFiles([]);
          setReplyTarget(null);
          setEditingMessageId(null);
        }
      };

      socket.onerror = () => {
        setSocketStatus("offline");
      };

      socket.onclose = (event) => {
        window.clearInterval(heartbeatTimer);
        if (stopped) return;
        setSocketStatus("offline");
        if (event.code === 4401 || event.code === 4403) {
          setChatError("Real-time chat authentication failed. Please sign in again.");
          return;
        }
        reconnectTimer = window.setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30000);
      };
    };

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(reconnectTimer);
      window.clearInterval(heartbeatTimer);
      window.clearTimeout(typingTimerRef.current);
      window.clearTimeout(typingStopTimerRef.current);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [closeConversationTools, dispatch, invalidateChatData, setReplyTarget, user?.id]);

  useEffect(() => {
    if (pendingMessageJumpRef.current !== null) return;
    messageEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedId]);

  useEffect(() => {
    const messageId = pendingMessageJumpRef.current;
    if (
      messageId === null ||
      !messages.some((message) => String(message.id) === String(messageId))
    ) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      if (focusMessageInHistory(messageId)) {
        pendingMessageJumpRef.current = null;
        setIsFindingSearchedMessage(false);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusMessageInHistory, messages]);

  useEffect(
    () => () => window.clearTimeout(messageHighlightTimerRef.current),
    [],
  );

  useEffect(() => {
    if (!editingMessageId || !messageInputRef.current) return;
    messageInputRef.current.focus();
    messageInputRef.current.setSelectionRange(
      messageInputRef.current.value.length,
      messageInputRef.current.value.length,
    );
  }, [editingMessageId]);

  useEffect(() => {
    if (!selectedId || latestMessageId == null) return;
    markMessagesRead(selectedId)
      .unwrap()
      .catch(() => setChatError("Could not update message read status."));
  }, [latestMessageId, markMessagesRead, selectedId]);

  const openConversation = (conversationId) => {
    cancelEditing();
    closeConversationTools();
    pendingMessageJumpRef.current = null;
    setIsFindingSearchedMessage(false);
    setHighlightedMessageId(null);
    setReplyTarget(null);
    setSelectedId(conversationId);
    setCreatedConversation(null);
    setOlderMessages([]);
    setNextHistoryPage(2);
    setHistoryHasMore(null);
    setUserSearch("");
    setSelectedFiles([]);
    setChatError("");
    setConversationActionError("");
    setOpenConversationMenuId(null);
    setConversationMenuPosition(null);
  };

  const openContact = async (contact) => {
    cancelEditing();
    closeConversationTools();
    setReplyTarget(null);
    setChatError("");
    try {
      const response = await createConversation(contact.id).unwrap();
      const conversation = getApiData(response);
      if (!conversation?.id) {
        throw new Error("Conversation response did not contain an ID.");
      }
      setCreatedConversation(conversation);
      setSelectedId(conversation.id);
      setOlderMessages([]);
      setNextHistoryPage(2);
      setHistoryHasMore(null);
      setUserSearch("");
      setSelectedFiles([]);
      setConversationActionError("");
      setOpenConversationMenuId(null);
      setConversationMenuPosition(null);
    } catch {
      setChatError("Could not start this conversation.");
    }
  };

  const fetchSharedFilesPage = async (conversationId, page, append = false) => {
    if (!conversationId) return;
    setSharedFilesError("");
    try {
      const response = await loadSharedAttachments({
        conversationId,
        page,
        records: 30,
      }).unwrap();
      if (sharedFilesConversationIdRef.current !== conversationId) return;
      const data = getApiData(response);
      const results = Array.isArray(data?.results) ? data.results : [];
      setSharedFiles((previous) =>
        append ? [...previous, ...results] : results,
      );
      setNextSharedFilesPage(data?.next ? page + 1 : null);
    } catch (error) {
      if (sharedFilesConversationIdRef.current !== conversationId) return;
      setSharedFilesError(
        getChatRequestError(error, "Shared files could not be loaded."),
      );
    }
  };

  const openSharedFiles = () => {
    if (!selectedId) return;

    chatSearchRequestRef.current += 1;
    sharedFilesConversationIdRef.current = selectedId;
    setConversationMenuOpen(false);
    setSearchChatOpen(false);
    setSharedFiles([]);
    setNextSharedFilesPage(null);
    setSharedFilesError("");
    setSharedFilesOpen(true);
    void fetchSharedFilesPage(selectedId, 1);
  };

  const openChatSearch = () => {
    chatSearchRequestRef.current += 1;
    sharedFilesConversationIdRef.current = null;
    setConversationMenuOpen(false);
    setSharedFilesOpen(false);
    setChatSearchInput("");
    setChatSearchTerm("");
    setChatSearchResults([]);
    setChatSearchError("");
    setNextChatSearchPage(null);
    setSearchChatOpen(true);
  };

  const fetchChatSearchPage = async (
    conversationId,
    search,
    page,
    requestId,
    append = false,
  ) => {
    try {
      const response = await searchChatMessages({
        conversationId,
        page,
        records: 20,
        search,
      }).unwrap();
      if (requestId !== chatSearchRequestRef.current) return;
      const data = getApiData(response);
      const results = Array.isArray(data?.results) ? data.results : [];
      setChatSearchResults((previous) =>
        append ? [...previous, ...results] : results,
      );
      setNextChatSearchPage(data?.next ? page + 1 : null);
      setChatSearchError("");
    } catch (error) {
      if (requestId !== chatSearchRequestRef.current) return;
      setChatSearchError(
        getChatRequestError(error, "Chat search could not be completed."),
      );
    }
  };

  const openSearchedMessage = async (message) => {
    const conversationId = selectedId;
    if (!conversationId) return;
    if (olderPageQuery.isFetching) {
      setChatError("Wait for older messages to finish loading, then try again.");
      return;
    }

    setChatError("");
    setSearchChatOpen(false);
    setConversationMenuOpen(false);
    if (focusMessageInHistory(message.id)) return;

    pendingMessageJumpRef.current = message.id;
    setIsFindingSearchedMessage(true);
    let page = nextHistoryPage;
    let currentPageData = pageData;
    if (!currentPageData) {
      try {
        const response = await messagesQuery.refetch().unwrap();
        if (selectedIdRef.current !== conversationId) {
          pendingMessageJumpRef.current = null;
          setIsFindingSearchedMessage(false);
          return;
        }
        currentPageData = getApiData(response);
      } catch (error) {
        pendingMessageJumpRef.current = null;
        setIsFindingSearchedMessage(false);
        setChatError(
          getChatRequestError(error, "Unable to load the conversation history."),
        );
        return;
      }
    }

    const targetInCurrentPage = currentPageData?.results?.some(
      (result) => String(result.id) === String(message.id),
    );
    if (targetInCurrentPage) {
      window.requestAnimationFrame(() => {
        if (focusMessageInHistory(message.id)) {
          pendingMessageJumpRef.current = null;
          setIsFindingSearchedMessage(false);
        }
      });
      return;
    }

    let hasMore = historyHasMore === null
      ? Boolean(currentPageData?.next)
      : historyHasMore;

    while (hasMore) {
      try {
        const response = await loadMessagesPage({
          conversationId,
          page,
          records: 30,
        }).unwrap();
        if (selectedIdRef.current !== conversationId) {
          pendingMessageJumpRef.current = null;
          setIsFindingSearchedMessage(false);
          return;
        }

        const data = getApiData(response);
        const results = Array.isArray(data?.results) ? data.results : [];
        setOlderMessages((previous) => [
          ...[...results].reverse(),
          ...previous,
        ]);
        page += 1;
        hasMore = Boolean(data?.next);
        setNextHistoryPage(page);
        setHistoryHasMore(hasMore);

        if (results.some((result) => String(result.id) === String(message.id))) {
          return;
        }
      } catch (error) {
        pendingMessageJumpRef.current = null;
        setIsFindingSearchedMessage(false);
        setChatError(
          getChatRequestError(error, "Unable to open the selected message."),
        );
        return;
      }
    }

    pendingMessageJumpRef.current = null;
    setIsFindingSearchedMessage(false);
    setChatError("That message is no longer available in this conversation.");
  };

  const submitChatSearch = (event) => {
    event.preventDefault();
    const search = chatSearchInput.trim();
    if (!selectedId || !search) return;

    const requestId = chatSearchRequestRef.current + 1;
    chatSearchRequestRef.current = requestId;
    setChatSearchTerm(search);
    setChatSearchResults([]);
    setNextChatSearchPage(null);
    setChatSearchError("");
    void fetchChatSearchPage(selectedId, search, 1, requestId);
  };

  const toggleConversationTools = () => {
    if (sharedFilesOpen || searchChatOpen) {
      setSharedFilesOpen(false);
      setSearchChatOpen(false);
      setConversationMenuOpen(true);
      return;
    }
    setConversationMenuOpen((open) => !open);
  };

  const sendTypingEvent = (isTyping) => {
    if (!selectedId || socketRef.current?.readyState !== WebSocket.OPEN) return;
    socketRef.current.send(
      JSON.stringify({
        type: "typing",
        conversation_id: selectedId,
        is_typing: isTyping,
      }),
    );
  };

  const handleDraftChange = (value) => {
    setDraft(value);
    if (!typingActiveRef.current) {
      typingActiveRef.current = true;
      sendTypingEvent(true);
    }
    window.clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = window.setTimeout(() => {
      typingActiveRef.current = false;
      sendTypingEvent(false);
    }, 1400);
  };

  const cancelEditing = () => {
    if (!editingMessageId) return;
    setEditingMessageId(null);
    setDraft(draftBeforeEditRef.current);
    setChatError("");
  };

  const startEditing = (message) => {
    if (isChatBlocked) return;
    draftBeforeEditRef.current = draft;
    setEditingMessageId(message.id);
    setReplyTarget(null);
    setDraft(message.content);
    setChatError("");
  };

  const startReplying = (message) => {
    if (isChatBlocked) return;
    cancelEditing();
    setReplyTarget(message);
    setChatError("");
    messageInputRef.current?.focus();
  };

  const handleFileSelection = (event) => {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    setSelectedFiles((previous) => [...previous, ...files]);
    event.target.value = "";
  };

  const submitMessage = async (event) => {
    event.preventDefault();
    const content = draft.trim();
    if (
      (!content && !selectedFiles.length) ||
      !selectedId ||
      isChatBlocked ||
      sendMessageState.isLoading ||
      editMessageState.isLoading
    ) return;
    if (editingMessageId) {
      await saveEditedMessage(editingMessageId);
      return;
    }
    setChatError("");
    try {
      await sendMessage({
        conversationId: selectedId,
        content,
        replyToId: replyToIdRef.current,
        files: selectedFiles,
      }).unwrap();
      setDraft("");
      setSelectedFiles([]);
      setReplyTarget(null);
      typingActiveRef.current = false;
      window.clearTimeout(typingStopTimerRef.current);
      sendTypingEvent(false);
    } catch (error) {
      setChatError(
        getChatRequestError(error, "Your message could not be sent. Please try again."),
      );
    }
  };

  const loadOlderMessages = async () => {
    if (!selectedId || olderPageQuery.isFetching) return;
    try {
      const response = await loadMessagesPage({
        conversationId: selectedId,
        page: nextHistoryPage,
        records: 30,
      }).unwrap();
      const data = getApiData(response);
      setOlderMessages((previous) => [
        ...[...(data?.results ?? [])].reverse(),
        ...previous,
      ]);
      setHistoryHasMore(Boolean(data?.next));
      setNextHistoryPage((page) => page + 1);
    } catch {
      setChatError("Older messages could not be loaded.");
    }
  };

  const saveEditedMessage = async (messageId) => {
    if (isChatBlocked) return;
    const content = draft.trim();
    if (!content) return;
    try {
      await editMessage({ messageId, content }).unwrap();
      setEditingMessageId(null);
      setDraft(draftBeforeEditRef.current);
      setChatError("");
    } catch {
      setChatError("The message could not be edited.");
    }
  };

  const removeMessage = async (messageId) => {
    try {
      await deleteMessage(messageId).unwrap();
      if (replyingTo?.id === messageId) setReplyTarget(null);
      setChatError("");
    } catch {
      setChatError("The message could not be deleted.");
    }
  };

  const openConversationActions = (event, conversationId) => {
    if (openConversationMenuId === conversationId) {
      setOpenConversationMenuId(null);
      setConversationMenuPosition(null);
      return;
    }

    const trigger = event.currentTarget.getBoundingClientRect();
    const menuWidth = 224;
    const menuHeight = 112;
    const topBelow = trigger.bottom + 4;
    const top = topBelow + menuHeight <= window.innerHeight - 8
      ? topBelow
      : Math.max(8, trigger.top - menuHeight - 4);
    const left = Math.max(
      8,
      Math.min(window.innerWidth - menuWidth - 8, trigger.right - menuWidth),
    );
    setConversationMenuPosition({ top, left });
    setOpenConversationMenuId(conversationId);
  };

  const handleBlockToggle = async (conversation) => {
    if (!conversation) return;
    setOpenConversationMenuId(null);
    setConversationActionError("");
    const blocked = !conversation.is_blocked_by_me;
    try {
      await setChatBlock({
        conversationId: conversation.id,
        blocked,
      }).unwrap();
      setCreatedConversation((previous) =>
        previous?.id === conversation.id
          ? { ...previous, is_blocked_by_me: blocked }
          : previous,
      );
      if (blocked && selectedId === conversation.id) {
        setEditingMessageId(null);
        setDraft(draftBeforeEditRef.current);
        setReplyTarget(null);
        setSelectedFiles([]);
      }
      setConversationActionError("");
    } catch (error) {
      setConversationActionError(
        getChatRequestError(error, "The block setting could not be updated."),
      );
    }
  };

  const handleDeleteConversation = async (conversation) => {
    if (!conversation) return;
    setOpenConversationMenuId(null);
    setConversationActionError("");
    const confirmed = window.confirm(
      `Delete this conversation with ${conversation.participant.name} and all its messages for both participants? This cannot be undone.`,
    );
    if (!confirmed) return;
    try {
      await deleteConversation(conversation.id).unwrap();
      if (selectedId === conversation.id) {
        closeConversationTools();
        setSelectedId(null);
        setDraft("");
        setSelectedFiles([]);
        setReplyTarget(null);
        setEditingMessageId(null);
        setOlderMessages([]);
      }
      setCreatedConversation((previous) =>
        previous?.id === conversation.id ? null : previous,
      );
      setConversationActionError("");
    } catch (error) {
      setConversationActionError(
        getChatRequestError(error, "The conversation could not be deleted."),
      );
    }
  };

  const hasOlderMessages =
    historyHasMore === null ? Boolean(pageData?.next) : historyHasMore;

  return (
    <section className="flex h-[calc(100dvh-11rem)] min-h-0 flex-col">
      <div className="grid min-h-0 flex-1 overflow-hidden rounded-2xl border border-border/70 bg-card/80 shadow-xl shadow-foreground/5 md:grid-cols-[20rem_minmax(0,1fr)]">
        <aside
          className={`min-h-0 flex-col border-r border-border/70 bg-card/70 ${
            selectedId ? "hidden md:flex" : "flex"
          }`}
          aria-label="Conversations"
        >
          <div className="shrink-0 space-y-3 border-b border-border/70 bg-card/80 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h1 className="text-xl font-semibold tracking-tight">Messages</h1>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Your conversations with other users.
                </p>
              </div>
              {totalUnread > 0 && (
                <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-semibold text-primary ring-1 ring-primary/15">
                  {totalUnread} unread
                </span>
              )}
            </div>
            {contactSearch && <h2 className="text-lg font-semibold">People</h2>}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={userSearch}
                onChange={(event) => setUserSearch(event.target.value)}
                placeholder="Search User ..."
                className="h-10 rounded-xl border-border/70 bg-background/70 pl-9 shadow-sm"
                aria-label="Search users by name, student ID, or employee ID"
                maxLength={100}
              />
            </div>
            {conversationActionError && (
              <p role="alert" className="text-sm text-destructive">
                {conversationActionError}
              </p>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-1 py-2">
            {contactSearch ? (
              contactsQuery.isFetching ? (
                <div className="flex justify-center p-8">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : contacts?.length ? (
                contacts.map((contact) => (
                  <button
                    key={contact.id}
                    type="button"
                    onClick={() => openContact(contact)}
                    disabled={createConversationState.isLoading}
                    className="mx-1 flex w-[calc(100%-0.5rem)] items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-muted/70 disabled:opacity-60"
                  >
                    <PersonAvatar person={contact} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{contact.name}</span>
                      <span className="block truncate text-xs capitalize text-muted-foreground">
                        {contact.role}{contact.identifier ? ` - ${contact.identifier}` : ""}
                      </span>
                    </span>
                  </button>
                ))
              ) : (
                <div className="space-y-3 p-6 text-center text-sm text-muted-foreground">
                  <p>
                    {contactsQuery.isError
                      ? getContactErrorMessage(contactsQuery.error)
                      : contacts
                        ? "No matching users."
                        : "The people search returned an unexpected response."}
                  </p>
                  {contactsQuery.isError && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => contactsQuery.refetch()}
                    >
                      Try again
                    </Button>
                  )}
                </div>
              )
            ) : conversationsQuery.isLoading ? (
              <div className="flex justify-center p-8">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : conversations?.length ? (
              conversations.map((conversation) => {
                const person = {
                  ...conversation.participant,
                  ...presenceByUser[conversation.participant.id],
                };
                const latest = conversation.latest_message;
                const preview = latest?.is_deleted
                  ? "Message deleted"
                  : latest?.content ||
                    (latest?.attachments?.length
                      ? `${latest.attachments.length} attachment${latest.attachments.length === 1 ? "" : "s"}`
                      : "Start a conversation");
                return (
                  <div
                    key={conversation.id}
                    className={`group mx-1 flex w-[calc(100%-0.5rem)] items-center gap-1 rounded-xl border border-transparent px-1 transition-colors hover:bg-muted/60 ${
                      selectedId === conversation.id
                        ? "border-primary/20 bg-primary/10 shadow-sm"
                        : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openConversation(conversation.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-2 text-left"
                    >
                      <span className="relative shrink-0">
                        <PersonAvatar
                          person={person}
                          className="h-11 w-11 border-2 border-background shadow-sm"
                        />
                        {person.is_online && (
                          <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-card bg-primary" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium">{person.name}</span>
                          <time className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                            {formatTime(latest?.created_at || conversation.updated_at)}
                          </time>
                        </span>
                        <span className="mt-1 flex items-center justify-between gap-2">
                          <span className="truncate text-xs text-muted-foreground">{preview}</span>
                          {conversation.unread_count > 0 && (
                            <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                              {conversation.unread_count}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Actions for ${person.name}`}
                      aria-expanded={openConversationMenuId === conversation.id}
                      onClick={(event) =>
                        openConversationActions(event, conversation.id)
                      }
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
                <MessageCircle className="h-8 w-8 text-muted-foreground/70" />
                <p className="mt-3 text-sm font-medium">
                  {conversationsQuery.isError ? "Conversations could not be loaded." : "No conversations yet"}
                </p>
                {!conversationsQuery.isError && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Search for any user to start a private conversation.
                  </p>
                )}
              </div>
            )}
          </div>
          {actionMenuConversation &&
            conversationMenuPosition &&
            typeof document !== "undefined" &&
            createPortal(
              <div
                ref={conversationActionMenuRef}
                className="fixed z-[100] min-w-52 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
                style={{
                  top: conversationMenuPosition.top,
                  left: conversationMenuPosition.left,
                }}
              >
                {actionMenuConversation.is_blocked_by_me ? (
                  <button
                    type="button"
                    disabled={chatBlockState.isLoading}
                    className="flex w-full items-center rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
                    onClick={() => handleBlockToggle(actionMenuConversation)}
                  >
                    Unblock user
                  </button>
                ) : actionMenuConversation.is_blocked_by_them ? (
                  <p className="px-2.5 py-2 text-sm text-muted-foreground">
                    This user blocked you
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={chatBlockState.isLoading}
                    className="flex w-full items-center rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
                    onClick={() => handleBlockToggle(actionMenuConversation)}
                  >
                    Block User
                  </button>
                )}
                <div className="my-1 border-t border-border" />
                <button
                  type="button"
                  disabled={deleteConversationState.isLoading}
                  className="flex w-full items-center rounded-md px-2.5 py-2 text-left text-sm text-destructive hover:bg-muted disabled:opacity-50"
                  onClick={() => handleDeleteConversation(actionMenuConversation)}
                >
                  Delete Chat
                </button>
              </div>,
              document.body,
            )}
        </aside>

        <main className={`min-h-0 min-w-0 flex-col bg-background ${selectedId ? "flex" : "hidden md:flex"}`}>
          {selectedId && selectedConversation ? (
            <>
              <header className="relative z-40 flex shrink-0 items-center gap-3 border-b border-border/70 bg-card/85 px-3 py-3 backdrop-blur sm:px-5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="md:hidden"
                  aria-label="Back to conversations"
                  onClick={() => {
                    closeConversationTools();
                    setSelectedId(null);
                  }}
                >
                  <ArrowLeft />
                </Button>
                <PersonAvatar
                  person={participant}
                  className="h-10 w-10 border-2 border-background shadow-sm"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-semibold">{participant?.name}</h2>
                  <p className="text-xs text-muted-foreground">
                    {participant?.is_online ? "Online" : formatLastSeen(participant?.last_seen_at)}
                  </p>
                </div>
                <span
                  className={`hidden rounded-full px-2.5 py-1 text-xs sm:inline-flex ${
                    socketStatus === "online"
                      ? "bg-primary/10 text-primary ring-1 ring-primary/15"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {socketStatus === "online" ? "Live" : "Reconnecting"}
                </span>
                <div ref={sharedFilesMenuRef} className="relative z-30 shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Conversation options"
                    aria-expanded={conversationToolsOpen}
                    aria-controls="chat-conversation-options"
                    onClick={toggleConversationTools}
                  >
                    <MoreVertical />
                  </Button>
                  {conversationMenuOpen && (
                    <div
                      id="chat-conversation-options"
                      className="absolute right-0 top-full mt-1 min-w-48 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
                    >
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted"
                        onClick={openSharedFiles}
                      >
                        <Paperclip className="h-4 w-4" />
                        Shared files
                      </button>
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted"
                        onClick={openChatSearch}
                      >
                        <Search className="h-4 w-4" />
                        Search chat
                      </button>
                    </div>
                  )}
                  {sharedFilesOpen && (
                    <section
                      id="chat-shared-files"
                      role="region"
                      aria-label="Shared files"
                      className="absolute right-0 top-full mt-1 flex max-h-[70dvh] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg"
                    >
                      <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Back to conversation options"
                          onClick={() => {
                            setSharedFilesOpen(false);
                            setConversationMenuOpen(true);
                          }}
                        >
                          <ArrowLeft />
                        </Button>
                        <h3 className="text-sm font-semibold">Shared files</h3>
                      </div>
                      <div className="min-h-0 overflow-y-auto p-2">
                        {sharedFilesError && (
                          <div className="mb-2 flex items-center justify-between gap-2 px-2 text-xs">
                            <p role="alert" className="text-destructive">
                              {sharedFilesError}
                            </p>
                            <button
                              type="button"
                              className="shrink-0 font-medium underline"
                              onClick={() =>
                                fetchSharedFilesPage(
                                  sharedFilesConversationIdRef.current,
                                  nextSharedFilesPage ?? 1,
                                  sharedFiles.length > 0,
                                )
                              }
                            >
                              Retry
                            </button>
                          </div>
                        )}
                        {sharedFilesQuery.isFetching && !sharedFiles.length ? (
                          <div className="flex justify-center p-5">
                            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                          </div>
                        ) : sharedFiles.length ? (
                          <div className="space-y-1">
                            {sharedFiles.map((attachment) => {
                              const fileUrl = toAbsoluteUrl(attachment.url);
                              if (!fileUrl) return null;
                              return (
                                <a
                                  key={attachment.id}
                                  href={fileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center gap-2 rounded-lg p-2 hover:bg-muted"
                                >
                                  {attachment.content_type?.startsWith("image/") ? (
                                    <Image
                                      src={fileUrl}
                                      alt={attachment.name}
                                      width={48}
                                      height={48}
                                      unoptimized
                                      className="h-12 w-12 shrink-0 rounded object-cover"
                                    />
                                  ) : (
                                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded bg-muted">
                                      <FileText className="h-5 w-5 text-muted-foreground" />
                                    </span>
                                  )}
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-xs font-medium">
                                      {attachment.name}
                                    </span>
                                    <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                                      {attachment.sender_name} · {formatDateTime(attachment.shared_at)}
                                    </span>
                                  </span>
                                  <span className="shrink-0 text-[10px] text-muted-foreground">
                                    {formatFileSize(attachment.size)}
                                  </span>
                                </a>
                              );
                            })}
                          </div>
                        ) : sharedFilesError ? null : sharedFilesQuery.isFetching ? null : (
                          <p className="px-2 py-5 text-center text-xs text-muted-foreground">
                            No files shared yet.
                          </p>
                        )}
                        {nextSharedFilesPage && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="mt-1 w-full"
                            disabled={sharedFilesQuery.isFetching}
                            onClick={() =>
                              fetchSharedFilesPage(
                                sharedFilesConversationIdRef.current,
                                nextSharedFilesPage,
                                true,
                              )
                            }
                          >
                            {sharedFilesQuery.isFetching && (
                              <Loader2 className="animate-spin" />
                            )}
                            Load more
                          </Button>
                        )}
                      </div>
                    </section>
                  )}
                  {searchChatOpen && (
                    <section
                      id="chat-search"
                      role="region"
                      aria-label="Search chat"
                      className="absolute right-0 top-full mt-1 flex max-h-[70dvh] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg"
                    >
                      <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Back to conversation options"
                          onClick={() => {
                            setSearchChatOpen(false);
                            setConversationMenuOpen(true);
                          }}
                        >
                          <ArrowLeft />
                        </Button>
                        <h3 className="text-sm font-semibold">Search chat</h3>
                      </div>
                      <form
                        onSubmit={submitChatSearch}
                        className="flex shrink-0 gap-2 border-b border-border p-2"
                      >
                        <Input
                          value={chatSearchInput}
                          onChange={(event) =>
                            setChatSearchInput(event.target.value)
                          }
                          placeholder="Search messages or files"
                          aria-label="Search messages or files"
                          maxLength={100}
                        />
                        <Button
                          type="submit"
                          size="icon"
                          aria-label="Search chat"
                          disabled={
                            !chatSearchInput.trim() || chatSearchQuery.isFetching
                          }
                        >
                          {chatSearchQuery.isFetching ? (
                            <Loader2 className="animate-spin" />
                          ) : (
                            <Search />
                          )}
                        </Button>
                      </form>
                      <div className="min-h-0 overflow-y-auto p-2">
                        {chatSearchError && (
                          <p role="alert" className="px-2 py-1 text-xs text-destructive">
                            {chatSearchError}
                          </p>
                        )}
                        {chatSearchQuery.isFetching && !chatSearchResults.length ? (
                          <div className="flex justify-center p-5">
                            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                          </div>
                        ) : chatSearchResults.length ? (
                          <div className="space-y-1">
                            {chatSearchResults.map((message) => (
                              <button
                                key={message.id}
                                type="button"
                                onClick={() => void openSearchedMessage(message)}
                                className="w-full rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate text-xs font-medium">
                                    {message.sender_name}
                                  </span>
                                  <time className="shrink-0 text-[10px] text-muted-foreground">
                                    {formatDateTime(message.created_at)}
                                  </time>
                                </div>
                                <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">
                                  {message.is_deleted
                                    ? "Message deleted"
                                    : message.content ||
                                      message.attachments
                                        ?.map((attachment) => attachment.name)
                                        .join(", ") ||
                                      "Attachment"}
                                </p>
                              </button>
                            ))}
                          </div>
                        ) : chatSearchTerm && !chatSearchError ? (
                          <p className="px-2 py-5 text-center text-xs text-muted-foreground">
                            No matching messages.
                          </p>
                        ) : null}
                        {nextChatSearchPage && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="mt-1 w-full"
                            disabled={chatSearchQuery.isFetching}
                            onClick={() =>
                              void fetchChatSearchPage(
                                selectedId,
                                chatSearchTerm,
                                nextChatSearchPage,
                                chatSearchRequestRef.current,
                                true,
                              )
                            }
                          >
                            {chatSearchQuery.isFetching && (
                              <Loader2 className="animate-spin" />
                            )}
                            Load more results
                          </Button>
                        )}
                      </div>
                    </section>
                  )}
                </div>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto bg-gradient-to-b from-muted/40 via-background to-muted/25 px-3 py-5 sm:px-6">
                {isFindingSearchedMessage && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="sticky top-0 z-10 mx-auto mb-3 flex w-fit items-center gap-2 rounded-full border border-border/70 bg-card/90 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur"
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Finding message…
                  </div>
                )}
                {hasOlderMessages && (
                  <div className="mb-4 flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={loadOlderMessages}
                      disabled={olderPageQuery.isFetching}
                    >
                      {olderPageQuery.isFetching && <Loader2 className="animate-spin" />}
                      Load older messages
                    </Button>
                  </div>
                )}
                {messagesQuery.isLoading ? (
                  <div className="flex h-full items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : messages.length ? (
                  <div className="space-y-4 sm:space-y-5">
                    {messages.map((message) => (
                      <MessageBubble
                        key={message.id}
                        message={message}
                        isMine={message.sender_id === user?.id}
                        isChatBlocked={isChatBlocked}
                        isSearchTarget={
                          String(highlightedMessageId) === String(message.id)
                        }
                        onReply={() => startReplying(message)}
                        onStartEdit={() => startEditing(message)}
                        onDelete={() => removeMessage(message.id)}
                      />
                    ))}
                    <div ref={messageEndRef} />
                  </div>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15">
                      <MessageCircle className="h-7 w-7" />
                    </span>
                    <p className="mt-4 text-base font-semibold tracking-tight">Start the conversation</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Messages are private to you and {participant?.name}.
                    </p>
                  </div>
                )}
                {isTyping && (
                  <p className="mt-4 inline-flex rounded-full border border-border/70 bg-card/80 px-3 py-1.5 text-xs text-muted-foreground shadow-sm">
                    {participant?.name} is typing…
                  </p>
                )}
              </div>

              <div className="shrink-0 border-t border-border/70 bg-card/85 p-3 backdrop-blur sm:px-5">
                {isChatBlocked ? (
                  <div
                    role="status"
                    className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 sm:items-center sm:px-4"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400">
                      <ShieldAlert className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">
                        {selectedConversation.is_blocked_by_me
                          ? `You blocked ${participant?.name ?? "this user"}`
                          : `${participant?.name ?? "This user"} blocked you`}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {selectedConversation.is_blocked_by_me
                          ? "Messaging is paused. You can’t send, reply to, or edit messages until you unblock them."
                          : "Messaging is paused. You can’t send, reply to, or edit messages while this block is active."}
                      </p>
                      {conversationActionError && (
                        <p role="alert" className="mt-1 text-xs text-destructive">
                          {conversationActionError}
                        </p>
                      )}
                    </div>
                    {selectedConversation.is_blocked_by_me && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="shrink-0 border-amber-500/30 bg-background/80 hover:bg-amber-500/10"
                        disabled={chatBlockState.isLoading}
                        onClick={() => handleBlockToggle(selectedConversation)}
                      >
                        {chatBlockState.isLoading ? (
                          <Loader2 className="animate-spin" />
                        ) : null}
                        Unblock
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                {chatError && (
                  <p role="alert" className="mb-2 text-sm text-destructive">
                    {chatError}
                  </p>
                )}
                {editingMessageId && (
                  <div className="mb-2 flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 px-3 py-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Editing message
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Cancel editing"
                      onClick={cancelEditing}
                    >
                      <X />
                    </Button>
                  </div>
                )}
                {!isChatBlocked && !editingMessageId && replyingTo && (
                  <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2">
                    <div className="min-w-0 border-l-2 border-primary pl-2">
                      <p className="text-xs font-medium">
                        Replying to {replyingTo.sender_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {replyingTo.is_deleted
                          ? "Message deleted"
                          : replyingTo.content || "Attachment"}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Cancel reply"
                      onClick={() => setReplyTarget(null)}
                    >
                      <X />
                    </Button>
                  </div>
                )}
                {selectedFiles.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {selectedFiles.map((file, index) => (
                      <span
                        key={`${file.name}-${file.lastModified}-${index}`}
                        className="flex max-w-full items-center gap-2 rounded-lg border border-border/70 bg-muted/70 px-2.5 py-1.5 text-xs"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span className="max-w-48 truncate">{file.name}</span>
                        <span className="shrink-0 text-muted-foreground">
                          {formatFileSize(file.size)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${file.name}`}
                          disabled={sendMessageState.isLoading}
                          onClick={() =>
                            setSelectedFiles((previous) =>
                              previous.filter((_, fileIndex) => fileIndex !== index),
                            )
                          }
                          className="rounded-full p-0.5 hover:bg-background disabled:opacity-50"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <input
                  ref={attachmentInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/gif,image/webp,image/avif,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                  className="hidden"
                  aria-label="Choose photos or files"
                  disabled={
                    isChatBlocked ||
                    Boolean(editingMessageId) ||
                    sendMessageState.isLoading
                  }
                  onChange={handleFileSelection}
                />
                <form onSubmit={submitMessage} className="flex items-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-11 w-11 shrink-0 rounded-xl bg-background shadow-sm"
                    aria-label="Attach photos or files"
                    disabled={
                      isChatBlocked ||
                      Boolean(editingMessageId) ||
                      sendMessageState.isLoading
                    }
                    onClick={() => attachmentInputRef.current?.click()}
                  >
                    <Paperclip />
                  </Button>
                  <textarea
                    ref={messageInputRef}
                    value={draft}
                    disabled={isChatBlocked}
                    onChange={(event) => {
                      if (editingMessageId) setDraft(event.target.value);
                      else handleDraftChange(event.target.value);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape" && editingMessageId) {
                        event.preventDefault();
                        cancelEditing();
                        return;
                      }
                      if (event.key === "Escape" && replyingTo) {
                        event.preventDefault();
                        setReplyTarget(null);
                        return;
                      }
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        event.currentTarget.form?.requestSubmit();
                      }
                    }}
                    rows={1}
                    maxLength={4000}
                    placeholder={
                      editingMessageId
                        ? "Edit your message..."
                        : replyingTo
                          ? "Write a reply..."
                          : "Write a message..."
                    }
                    aria-label="Message"
                    className="max-h-32 min-h-11 flex-1 resize-y rounded-xl border border-input bg-muted/40 px-3 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:bg-background focus-visible:ring-3 focus-visible:ring-ring/40"
                  />
                  <Button
                    type="submit"
                    size="icon"
                    className="h-11 w-11 shrink-0 rounded-xl shadow-sm"
                    disabled={
                      (!draft.trim() && !selectedFiles.length) ||
                      isChatBlocked ||
                      sendMessageState.isLoading ||
                      (editingMessageId && editMessageState.isLoading)
                    }
                    aria-label={editingMessageId ? "Save edited message" : "Send message"}
                  >
                    {sendMessageState.isLoading || (editingMessageId && editMessageState.isLoading) ? (
                      <Loader2 className="animate-spin" />
                    ) : editingMessageId ? (
                      <Check />
                    ) : (
                      <Send />
                    )}
                  </Button>
                </form>
                  </>
                )}
              </div>
            </>
          ) : selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Opening conversation…</p>
            </div>
          ) : conversations ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15">
                <MessageCircle className="h-8 w-8" />
              </div>
              <h2 className="mt-4 text-lg font-semibold">Your messages</h2>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Search any user by name, student ID, or employee ID to start a conversation.
              </p>
            </div>
          ) : (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Conversations could not be loaded.
            </p>
          )}
        </main>
      </div>
    </section>
  );
}
