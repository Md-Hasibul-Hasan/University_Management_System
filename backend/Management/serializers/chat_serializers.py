from rest_framework import serializers

from ..models import ChatAttachment, Message


class ChatParticipantSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    image = serializers.ImageField(allow_null=True)
    role = serializers.CharField()
    profile_id = serializers.IntegerField(allow_null=True)
    identifier = serializers.CharField(allow_blank=True)
    is_online = serializers.BooleanField()
    last_seen_at = serializers.DateTimeField(allow_null=True)


class ChatMessageReplySerializer(serializers.ModelSerializer):
    sender_id = serializers.IntegerField(source="sender.id", read_only=True)
    sender_name = serializers.CharField(source="sender.name", read_only=True)
    is_deleted = serializers.BooleanField(read_only=True)

    class Meta:
        model = Message
        fields = ["id", "sender_id", "sender_name", "content", "is_deleted"]
        read_only_fields = fields


class ChatAttachmentSerializer(serializers.ModelSerializer):
    url = serializers.FileField(source="file", read_only=True)

    class Meta:
        model = ChatAttachment
        fields = ["id", "name", "content_type", "size", "url"]
        read_only_fields = fields


class ChatSharedAttachmentSerializer(serializers.ModelSerializer):
    url = serializers.FileField(source="file", read_only=True)
    message_id = serializers.IntegerField(source="message.id", read_only=True)
    sender_id = serializers.IntegerField(source="message.sender.id", read_only=True)
    sender_name = serializers.CharField(source="message.sender.name", read_only=True)
    shared_at = serializers.DateTimeField(source="message.created_at", read_only=True)

    class Meta:
        model = ChatAttachment
        fields = [
            "id",
            "message_id",
            "sender_id",
            "sender_name",
            "name",
            "content_type",
            "size",
            "url",
            "shared_at",
        ]
        read_only_fields = fields


class ChatMessageSerializer(serializers.ModelSerializer):
    sender_id = serializers.IntegerField(source="sender.id", read_only=True)
    sender_name = serializers.CharField(source="sender.name", read_only=True)
    sender_image = serializers.ImageField(source="sender.image", read_only=True, allow_null=True)
    is_edited = serializers.BooleanField(read_only=True)
    is_deleted = serializers.BooleanField(read_only=True)
    reply_to = ChatMessageReplySerializer(read_only=True, allow_null=True)
    attachments = ChatAttachmentSerializer(many=True, read_only=True)

    class Meta:
        model = Message
        fields = [
            "id",
            "sender_id",
            "sender_name",
            "sender_image",
            "reply_to",
            "attachments",
            "content",
            "created_at",
            "edited_at",
            "deleted_at",
            "delivered_at",
            "read_at",
            "is_edited",
            "is_deleted",
        ]
        read_only_fields = fields


class ChatConversationSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    participant = ChatParticipantSerializer()
    latest_message = ChatMessageSerializer(allow_null=True)
    unread_count = serializers.IntegerField()
    updated_at = serializers.DateTimeField()
    is_blocked_by_me = serializers.BooleanField()
    is_blocked_by_them = serializers.BooleanField()


class ChatConversationCreateSerializer(serializers.Serializer):
    participant_id = serializers.IntegerField(min_value=1)


class ChatMessageCreateSerializer(serializers.Serializer):
    content = serializers.CharField(
        max_length=4000,
        trim_whitespace=True,
        allow_blank=True,
        required=False,
    )
    reply_to_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    attachments = serializers.ListField(
        child=serializers.FileField(),
        required=False,
        allow_empty=True,
    )

    allowed_extensions = {
        "jpg", "jpeg", "png", "gif", "webp", "avif",
        "pdf", "txt", "csv", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
    }

    def validate_attachments(self, attachments):
        for attachment in attachments:
            file_name = attachment.name.replace("\\", "/").rsplit("/", 1)[-1]
            if len(file_name) > 255:
                raise serializers.ValidationError("File names must be 255 characters or fewer.")
            extension = file_name.rsplit(".", 1)[-1].lower()
            if extension not in self.allowed_extensions:
                raise serializers.ValidationError(
                    f"Unsupported file type: {file_name}"
                )
        return attachments

    def validate(self, attrs):
        if not attrs.get("content") and not attrs.get("attachments"):
            raise serializers.ValidationError(
                "A message must contain text or at least one attachment."
            )
        return attrs
