from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.generics import ListAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.pagination import PageNumberPagination

from ..models import ChatAttachment, Message
from ..permissions import IsChatUser
from ..serializers import (
    ChatConversationCreateSerializer,
    ChatConversationSerializer,
    ChatMessageCreateSerializer,
    ChatMessageSerializer,
    ChatParticipantSerializer,
    ChatSharedAttachmentSerializer,
)
from ..services import ChatServices


class ChatMessagePagination(PageNumberPagination):
    page_size = 30
    max_page_size = 100
    page_size_query_param = "records"


class ChatAttachmentPagination(PageNumberPagination):
    page_size = 30
    max_page_size = 100
    page_size_query_param = "records"


class ChatContactsView(APIView):
    permission_classes = [IsAuthenticated, IsChatUser]

    def get(self, request):
        contacts = ChatServices.get_contacts(
            request.user,
            request.query_params.get("search", ""),
        )
        serializer = ChatParticipantSerializer(
            contacts,
            many=True,
            context={"request": request},
        )
        return Response(serializer.data)


class ChatConversationsView(APIView):
    permission_classes = [IsAuthenticated, IsChatUser]

    def get(self, request):
        conversations = ChatServices.get_conversations(request.user)
        serializer = ChatConversationSerializer(
            conversations,
            many=True,
            context={"request": request},
        )
        return Response(serializer.data)

    def post(self, request):
        serializer = ChatConversationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        conversation = ChatServices.create_or_get_conversation(
            request.user,
            serializer.validated_data["participant_id"],
        )
        self.check_object_permissions(request, conversation)
        conversation_data = next(
            item
            for item in ChatServices.get_conversations(
                request.user,
                include_empty=True,
            )
            if item["id"] == conversation.id
        )
        output = ChatConversationSerializer(
            conversation_data,
            context={"request": request},
        )
        return Response(output.data, status=status.HTTP_200_OK)


class ChatMessageListCreateView(ListAPIView):
    permission_classes = [IsAuthenticated, IsChatUser]
    serializer_class = ChatMessageSerializer
    pagination_class = ChatMessagePagination

    def get_conversation(self):
        if not hasattr(self, "_conversation"):
            self._conversation = ChatServices.get_conversation_for_user(
                self.kwargs["conversation_id"],
                self.request.user,
            )
            if self._conversation is None:
                raise NotFound("Conversation not found.")
            self.check_object_permissions(self.request, self._conversation)
        return self._conversation

    def get_queryset(self):
        messages = (
            Message.objects.filter(conversation=self.get_conversation())
            .select_related("sender", "reply_to__sender")
            .prefetch_related("attachments")
        )
        search = self.request.query_params.get("search", "").strip()
        if len(search) > 100:
            raise ValidationError(
                {"search": "Search must be 100 characters or fewer."}
            )
        if search:
            messages = messages.filter(
                Q(content__icontains=search)
                | Q(attachments__name__icontains=search)
            ).distinct()
        return messages.order_by("-created_at", "-id")

    def post(self, request, *args, **kwargs):
        conversation = self.get_conversation()
        serializer = ChatMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = ChatServices.create_message(
            conversation,
            request.user,
            serializer.validated_data.get("content", ""),
            reply_to_id=serializer.validated_data.get("reply_to_id"),
            attachments=serializer.validated_data.get("attachments", []),
        )
        output = ChatMessageSerializer(
            message,
            context={"request": request},
        )
        ChatServices.broadcast_event(
            conversation.id,
            {"event": "message", "message": output.data},
        )
        return Response(output.data, status=status.HTTP_201_CREATED)


class ChatConversationAttachmentsView(APIView):
    permission_classes = [IsAuthenticated, IsChatUser]

    def get(self, request, conversation_id):
        conversation = ChatServices.get_conversation_for_user(
            conversation_id,
            request.user,
        )
        if conversation is None:
            raise NotFound("Conversation not found.")
        self.check_object_permissions(request, conversation)

        attachments = (
            ChatAttachment.objects.filter(message__conversation=conversation)
            .select_related("message__sender")
            .order_by("-message__created_at", "-id")
        )
        paginator = ChatAttachmentPagination()
        page = paginator.paginate_queryset(attachments, request, view=self)
        serializer = ChatSharedAttachmentSerializer(
            page,
            many=True,
            context={"request": request},
        )
        return paginator.get_paginated_response(serializer.data)


class ChatMessageDetailView(APIView):
    permission_classes = [IsAuthenticated, IsChatUser]

    def get_message(self, request, message_id):
        message = (
            Message.objects.select_related(
                "sender",
                "conversation__user_one",
                "conversation__user_two",
                "reply_to__sender",
            )
            .prefetch_related("attachments")
            .filter(pk=message_id)
            .filter(
                Q(conversation__user_one_id=request.user.id)
                | Q(conversation__user_two_id=request.user.id)
            )
            .first()
        )
        if message is None:
            raise NotFound("Message not found.")
        self.check_object_permissions(request, message)
        return message

    def patch(self, request, message_id):
        message = self.get_message(request, message_id)
        serializer = ChatMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = ChatServices.edit_message(
            message,
            request.user,
            serializer.validated_data["content"],
        )
        output = ChatMessageSerializer(message, context={"request": request})
        ChatServices.broadcast_event(
            message.conversation_id,
            {"event": "message_edited", "message": output.data},
        )
        return Response(output.data)

    def delete(self, request, message_id):
        message = self.get_message(request, message_id)
        message = ChatServices.delete_message(message, request.user)
        output = ChatMessageSerializer(message, context={"request": request})
        ChatServices.broadcast_event(
            message.conversation_id,
            {"event": "message_deleted", "message": output.data},
        )
        return Response(output.data)


class ChatMarkReadView(APIView):
    permission_classes = [IsAuthenticated, IsChatUser]

    def post(self, request, conversation_id):
        conversation = ChatServices.get_conversation_for_user(
            conversation_id,
            request.user,
        )
        if conversation is None:
            raise NotFound("Conversation not found.")
        self.check_object_permissions(request, conversation)
        message_ids, read_at = ChatServices.mark_messages_read(
            conversation,
            request.user,
        )
        if message_ids:
            ChatServices.broadcast_event(
                conversation.id,
                {
                    "event": "read",
                    "user_id": request.user.id,
                    "message_ids": message_ids,
                    "read_at": read_at,
                },
            )
        return Response({"read_count": len(message_ids), "read_at": read_at})


class ChatConversationDetailView(APIView):
    permission_classes = [IsAuthenticated, IsChatUser]

    def delete(self, request, conversation_id):
        conversation = ChatServices.get_conversation_for_user(
            conversation_id,
            request.user,
        )
        if conversation is None:
            raise NotFound("Conversation not found.")
        self.check_object_permissions(request, conversation)
        ChatServices.delete_conversation(conversation, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChatConversationBlockView(APIView):
    permission_classes = [IsAuthenticated, IsChatUser]

    def get_conversation(self, request, conversation_id):
        conversation = ChatServices.get_conversation_for_user(
            conversation_id,
            request.user,
        )
        if conversation is None:
            raise NotFound("Conversation not found.")
        self.check_object_permissions(request, conversation)
        return conversation

    def post(self, request, conversation_id):
        conversation = self.get_conversation(request, conversation_id)
        ChatServices.block_conversation_user(conversation, request.user)
        return Response({"blocked": True})

    def delete(self, request, conversation_id):
        conversation = self.get_conversation(request, conversation_id)
        ChatServices.unblock_conversation_user(conversation, request.user)
        return Response({"blocked": False})


class ChatUnreadCountView(APIView):
    permission_classes = [IsAuthenticated, IsChatUser]

    def get(self, request):
        unread_count = (
            Message.objects.filter(
                Q(conversation__user_one_id=request.user.id)
                | Q(conversation__user_two_id=request.user.id),
                read_at__isnull=True,
            )
            .exclude(sender=request.user)
            .count()
        )
        return Response({"unread_count": unread_count, "updated_at": timezone.now()})
