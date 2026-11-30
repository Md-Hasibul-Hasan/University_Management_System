import json
from datetime import timedelta

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.core.serializers.json import DjangoJSONEncoder
from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, OuterRef, Prefetch, Q
from django.core.files.storage import default_storage
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from ..models import (
    ChatAttachment,
    ChatBlock,
    ChatConnection,
    ChatPresence,
    Conversation,
    Message,
    User,
)


class ChatServices:
    CONNECTION_TIMEOUT = timedelta(seconds=90)

    @staticmethod
    def get_user_role(user):
        if not user or not user.is_authenticated:
            return None

        if user.is_student and getattr(user, "student_profile", None):
            return "student"
        if user.is_teacher and getattr(user, "teacher_profile", None):
            return "teacher"
        if user.is_admin or user.is_staff or user.is_superuser:
            return "admin"
        if getattr(user, "teacher_profile", None):
            return "teacher"
        return None

    @classmethod
    def is_chat_user(cls, user):
        return bool(user and user.is_authenticated and user.is_active)

    @classmethod
    def get_conversation_for_user(cls, conversation_id, user):
        return (
            Conversation.objects.select_related(
                "user_one",
                "user_two",
            )
            .filter(pk=conversation_id)
            .filter(Q(user_one_id=user.id) | Q(user_two_id=user.id))
            .first()
        )

    @classmethod
    def get_conversations(cls, user, include_empty=False):
        conversations = (
            Conversation.objects.filter(
                Q(user_one_id=user.id) | Q(user_two_id=user.id)
            )
            .select_related(
                "user_one",
                "user_one__student_profile",
                "user_one__teacher_profile",
                "user_two",
                "user_two__student_profile",
                "user_two__teacher_profile",
            )
            .annotate(
                unread_count=Count(
                    "messages",
                    filter=Q(messages__read_at__isnull=True)
                    & ~Q(messages__sender_id=user.id),
                    distinct=True,
                )
            )
            .prefetch_related(
                Prefetch(
                    "messages",
                    queryset=Message.objects.select_related(
                        "sender",
                        "reply_to__sender",
                    ).prefetch_related("attachments").order_by(
                        "-created_at", "-id"
                    )[:1],
                    to_attr="latest_messages",
                )
            )
            .order_by("-updated_at", "-id")
        )
        if not include_empty:
            conversations = conversations.filter(
                Exists(
                    Message.objects.filter(conversation_id=OuterRef("pk"))
                )
            )

        entries = []
        counterpart_ids = []
        for conversation in conversations:
            participant = cls.get_other_user(conversation, user.id)
            counterpart_ids.append(participant.id)
            entries.append((conversation, participant))

        presence = cls.get_presence_for_users(counterpart_ids)
        blocked_by_me = set(
            ChatBlock.objects.filter(blocker=user).values_list("blocked_id", flat=True)
        )
        blocked_me = set(
            ChatBlock.objects.filter(blocked=user).values_list("blocker_id", flat=True)
        )
        return [
            {
                "id": conversation.id,
                "participant": cls.participant_data(
                    participant,
                    presence.get(participant.id),
                ),
                "latest_message": next(iter(conversation.latest_messages), None),
                "unread_count": conversation.unread_count,
                "updated_at": conversation.updated_at,
                "is_blocked_by_me": participant.id in blocked_by_me,
                "is_blocked_by_them": participant.id in blocked_me,
            }
            for conversation, participant in entries
        ]

    @classmethod
    def get_contacts(cls, user, search=""):
        search = search.strip()
        if len(search) > 100:
            raise ValidationError({"search": "Search must be 100 characters or fewer."})

        users = User.objects.filter(is_active=True).exclude(pk=user.id).select_related(
            "student_profile",
            "teacher_profile",
        )
        if search:
            users = users.filter(
                Q(name__icontains=search)
                | Q(student_profile__student_id__icontains=search)
                | Q(teacher_profile__employee_id__icontains=search)
            ).distinct()

        users = list(users.order_by("name", "id")[:100])
        presence = cls.get_presence_for_users([contact.id for contact in users])

        return [
            cls.participant_data(
                contact,
                presence.get(contact.id),
            )
            for contact in users
        ]

    @classmethod
    def create_or_get_conversation(cls, user, participant_id):
        if participant_id == user.id:
            raise ValidationError({"participant_id": "You cannot message yourself."})
        if not cls.is_chat_user(user):
            raise PermissionDenied("An active account is required to use chat.")

        participant = User.objects.filter(
            pk=participant_id,
            is_active=True,
        ).first()
        if participant is None:
            raise NotFound("User not found.")

        user_one_id, user_two_id = sorted((user.id, participant.id))

        try:
            with transaction.atomic():
                conversation, created = Conversation.objects.get_or_create(
                    user_one_id=user_one_id,
                    user_two_id=user_two_id,
                )
        except IntegrityError:
            conversation = Conversation.objects.get(
                user_one_id=user_one_id,
                user_two_id=user_two_id,
            )
            created = False
        if created:
            cls.broadcast_event(
                conversation.id,
                {"event": "conversation_created"},
            )
        return conversation

    @staticmethod
    def get_other_user(conversation, user_id):
        return (
            conversation.user_two
            if conversation.user_one_id == user_id
            else conversation.user_one
        )

    @classmethod
    def participant_data(cls, user, presence=None):
        presence = presence or {}
        return {
            "id": user.id,
            "name": user.name,
            "image": user.image,
            "role": cls.get_user_role(user) or "user",
            "profile_id": cls.get_other_profile_id_for_user(user),
            "identifier": cls.get_identifier_for_user(user),
            "is_online": presence.get("is_online", False),
            "last_seen_at": presence.get("last_seen_at"),
        }

    @staticmethod
    def get_other_profile_id_for_user(user):
        student = getattr(user, "student_profile", None)
        if student:
            return student.id
        teacher = getattr(user, "teacher_profile", None)
        return teacher.id if teacher else None

    @staticmethod
    def get_identifier_for_user(user):
        student = getattr(user, "student_profile", None)
        if student and student.student_id:
            return student.student_id
        teacher = getattr(user, "teacher_profile", None)
        return teacher.employee_id or "" if teacher else ""

    @staticmethod
    def get_presence_for_users(user_ids):
        user_ids = set(user_ids)
        if not user_ids:
            return {}

        now = timezone.now()
        online_ids = set(
            ChatConnection.objects.filter(
                user_id__in=user_ids,
                expires_at__gt=now,
            ).values_list("user_id", flat=True)
        )
        last_seen = {
            entry["user_id"]: entry["last_seen_at"]
            for entry in ChatPresence.objects.filter(user_id__in=user_ids).values(
                "user_id", "last_seen_at"
            )
        }
        return {
            user_id: {
                "is_online": user_id in online_ids,
                "last_seen_at": last_seen.get(user_id),
            }
            for user_id in user_ids
        }

    @classmethod
    def get_conversation_ids_for_user(cls, user_id):
        return list(
            Conversation.objects.filter(
                Q(user_one_id=user_id) | Q(user_two_id=user_id)
            ).values_list("id", flat=True)
        )

    @classmethod
    def open_connection(cls, user):
        now = timezone.now()
        ChatConnection.objects.filter(
            user=user,
            expires_at__lt=now - timedelta(days=1),
        ).delete()
        ChatPresence.objects.update_or_create(
            user=user,
            defaults={"last_seen_at": now},
        )
        return ChatConnection.objects.create(
            user=user,
            expires_at=now + cls.CONNECTION_TIMEOUT,
        )

    @classmethod
    def refresh_connection(cls, user_id, connection_id):
        now = timezone.now()
        ChatConnection.objects.filter(
            id=connection_id,
            user_id=user_id,
        ).update(
            expires_at=now + cls.CONNECTION_TIMEOUT,
            last_seen_at=now,
        )
        ChatPresence.objects.update_or_create(
            user_id=user_id,
            defaults={"last_seen_at": now},
        )

    @classmethod
    def close_connection(cls, user_id, connection_id):
        now = timezone.now()
        ChatConnection.objects.filter(
            id=connection_id,
            user_id=user_id,
        ).update(
            expires_at=now,
            last_seen_at=now,
        )
        ChatPresence.objects.update_or_create(
            user_id=user_id,
            defaults={"last_seen_at": now},
        )

    @classmethod
    def create_message(
        cls,
        conversation,
        sender,
        content,
        reply_to_id=None,
        attachments=None,
    ):
        if cls.get_conversation_for_user(conversation.id, sender) is None:
            raise PermissionDenied("You are not a participant in this conversation.")
        if cls.is_blocked_between(conversation, sender):
            raise PermissionDenied("Messaging is blocked for this conversation.")
        reply_to = None
        if reply_to_id is not None:
            reply_to = Message.objects.filter(
                pk=reply_to_id,
                conversation=conversation,
            ).first()
            if reply_to is None:
                raise ValidationError(
                    {"reply_to_id": "Reply target must belong to this conversation."}
                )
            if reply_to.deleted_at is not None:
                raise ValidationError(
                    {"reply_to_id": "Deleted messages cannot be replied to."}
                )
        with transaction.atomic():
            message = Message.objects.create(
                conversation=conversation,
                sender=sender,
                content=content,
                reply_to=reply_to,
            )
            for uploaded_file in attachments or []:
                file_name = uploaded_file.name.replace("\\", "/").rsplit("/", 1)[-1]
                ChatAttachment.objects.create(
                    message=message,
                    file=uploaded_file,
                    name=file_name,
                    content_type=uploaded_file.content_type or "application/octet-stream",
                    size=uploaded_file.size,
                )
        Conversation.objects.filter(pk=conversation.pk).update(updated_at=message.created_at)
        return message

    @classmethod
    def is_blocked_between(cls, conversation, user):
        other_user_id = cls.get_other_user(conversation, user.id).id
        return ChatBlock.objects.filter(
            Q(blocker_id=user.id, blocked_id=other_user_id)
            | Q(blocker_id=other_user_id, blocked_id=user.id)
        ).exists()

    @classmethod
    def block_conversation_user(cls, conversation, user):
        if cls.get_conversation_for_user(conversation.id, user) is None:
            raise PermissionDenied("You are not a participant in this conversation.")
        other_user = cls.get_other_user(conversation, user.id)
        ChatBlock.objects.get_or_create(blocker=user, blocked=other_user)
        cls.broadcast_event(
            conversation.id,
            {"event": "block_status", "user_id": user.id, "is_blocked": True},
        )

    @classmethod
    def unblock_conversation_user(cls, conversation, user):
        if cls.get_conversation_for_user(conversation.id, user) is None:
            raise PermissionDenied("You are not a participant in this conversation.")
        other_user = cls.get_other_user(conversation, user.id)
        ChatBlock.objects.filter(blocker=user, blocked=other_user).delete()
        cls.broadcast_event(
            conversation.id,
            {"event": "block_status", "user_id": user.id, "is_blocked": False},
        )

    @classmethod
    def delete_conversation(cls, conversation, user):
        if cls.get_conversation_for_user(conversation.id, user) is None:
            raise PermissionDenied("You are not a participant in this conversation.")
        attachment_names = list(
            ChatAttachment.objects.filter(
                message__conversation=conversation,
            ).values_list("file", flat=True)
        )
        cls.broadcast_event(
            conversation.id,
            {"event": "conversation_deleted"},
        )
        conversation.delete()
        for attachment_name in attachment_names:
            default_storage.delete(attachment_name)

    @classmethod
    def edit_message(cls, message, user, content):
        if message.sender_id != user.id:
            raise PermissionDenied("You can only edit your own messages.")
        if cls.is_blocked_between(message.conversation, user):
            raise PermissionDenied("Messages cannot be edited while this conversation is blocked.")
        if message.deleted_at:
            raise ValidationError({"content": "Deleted messages cannot be edited."})
        message.content = content
        message.edited_at = timezone.now()
        message.save(update_fields=["content", "edited_at"])
        return message

    @classmethod
    def delete_message(cls, message, user):
        if message.sender_id != user.id:
            raise PermissionDenied("You can only delete your own messages.")
        if message.deleted_at is None:
            for attachment in message.attachments.all():
                attachment.file.delete(save=False)
            message.attachments.all().delete()
            message.content = ""
            message.deleted_at = timezone.now()
            message.save(update_fields=["content", "deleted_at"])
        return message

    @classmethod
    def mark_message_delivered(cls, message_id, user_id):
        now = timezone.now()
        message = Message.objects.select_related("conversation").filter(
            pk=message_id
        ).first()
        if (
            message is None
            or message.sender_id == user_id
            or message.deleted_at is not None
            or not Conversation.objects.filter(pk=message.conversation_id)
            .filter(
                Q(user_one_id=user_id)
                | Q(user_two_id=user_id)
            )
            .exists()
        ):
            return None

        updated = Message.objects.filter(
            pk=message_id,
            delivered_at__isnull=True,
            read_at__isnull=True,
        ).update(delivered_at=now)
        return now if updated else None

    @classmethod
    def mark_messages_read(cls, conversation, user):
        if cls.get_conversation_for_user(conversation.id, user) is None:
            raise PermissionDenied("You are not a participant in this conversation.")

        unread = Message.objects.filter(
            conversation=conversation,
            read_at__isnull=True,
        ).exclude(sender=user)
        message_ids = list(unread.values_list("id", flat=True))
        if not message_ids:
            return message_ids, None

        now = timezone.now()
        unread.filter(delivered_at__isnull=True).update(delivered_at=now)
        unread.update(read_at=now)
        return message_ids, now

    @staticmethod
    def broadcast_event(conversation_id, payload):
        participant_ids = (
            Conversation.objects.filter(pk=conversation_id)
            .values_list("user_one_id", "user_two_id")
            .first()
        )
        if participant_ids is None:
            raise NotFound("Conversation not found.")

        event_payload = {**payload, "conversation_id": conversation_id}
        event_payload = json.loads(
            json.dumps(event_payload, cls=DjangoJSONEncoder)
        )
        channel_layer = get_channel_layer()
        for user_id in participant_ids:
            async_to_sync(channel_layer.group_send)(
                f"chat_user_{user_id}",
                {"type": "chat.event", "payload": event_payload},
            )

    @classmethod
    def broadcast_presence(cls, user_id):
        presence = cls.get_presence_for_users([user_id]).get(user_id, {})
        for conversation_id in cls.get_conversation_ids_for_user(user_id):
            cls.broadcast_event(
                conversation_id,
                {
                    "event": "presence",
                    "user_id": user_id,
                    "is_online": presence.get("is_online", False),
                    "last_seen_at": presence.get("last_seen_at"),
                },
            )
