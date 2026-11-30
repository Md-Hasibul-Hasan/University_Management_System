import os
import tempfile

from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from .models import ChatAttachment, ChatBlock, Conversation, Message, Student, Teacher
from .models.auth_models import Groups, User


class ChatApiTests(TestCase):
    def setUp(self):
        student_group, _ = Group.objects.get_or_create(name=Groups.STUDENT)
        teacher_group, _ = Group.objects.get_or_create(name=Groups.TEACHER)

        self.student_user = User.objects.create_user(
            "Student One",
            "student-one@example.edu",
            "SafePassword123!",
        )
        self.teacher_user = User.objects.create_user(
            "Teacher One",
            "teacher-one@example.edu",
            "SafePassword123!",
        )
        self.outsider_user = User.objects.create_user(
            "Student Two",
            "student-two@example.edu",
            "SafePassword123!",
        )
        for user in (self.student_user, self.teacher_user, self.outsider_user):
            user.is_active = True
            user.save(update_fields=["is_active"])
        self.student_user.groups.add(student_group)
        self.teacher_user.groups.add(teacher_group)
        self.outsider_user.groups.add(student_group)

        self.student = Student.objects.create(
            user=self.student_user,
            student_id="CHAT-STUDENT-1",
        )
        self.teacher = Teacher.objects.create(
            user=self.teacher_user,
            employee_id="CHAT-TEACHER-1",
        )
        Student.objects.create(
            user=self.outsider_user,
            student_id="CHAT-STUDENT-2",
        )
        self.client = APIClient()

    def create_conversation(self):
        self.client.force_authenticate(user=self.student_user)
        response = self.client.post(
            reverse("chat-conversations"),
            {"participant_id": self.teacher_user.id},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        return response.data["id"]

    def test_user_search_matches_name_and_role_identifier(self):
        self.client.force_authenticate(user=self.student_user)
        teacher_results = self.client.get(
            reverse("chat-contacts"),
            {"search": "CHAT-TEACHER"},
        )
        self.assertEqual(teacher_results.status_code, 200)
        self.assertEqual(
            [(person["id"], person["identifier"]) for person in teacher_results.data],
            [(self.teacher_user.id, "CHAT-TEACHER-1")],
        )

        other_student_results = self.client.get(
            reverse("chat-contacts"),
            {"search": "CHAT-STUDENT-2"},
        )
        self.assertEqual(other_student_results.status_code, 200)
        self.assertEqual(
            [
                (person["id"], person["identifier"])
                for person in other_student_results.data
            ],
            [(self.outsider_user.id, "CHAT-STUDENT-2")],
        )

        self.client.force_authenticate(user=self.teacher_user)
        student_id_results = self.client.get(
            reverse("chat-contacts"),
            {"search": "CHAT-STUDENT-1"},
        )
        self.assertEqual(student_id_results.status_code, 200)
        self.assertEqual(
            [(person["id"], person["identifier"]) for person in student_id_results.data],
            [(self.student_user.id, "CHAT-STUDENT-1")],
        )

        student_results = self.client.get(
            reverse("chat-contacts"),
            {"search": "Student One"},
        )
        self.assertEqual(student_results.status_code, 200)
        self.assertEqual(
            [(person["id"], person["identifier"]) for person in student_results.data],
            [(self.student_user.id, "CHAT-STUDENT-1")],
        )

    def test_admin_with_teacher_profile_can_search_students(self):
        admin_group, _ = Group.objects.get_or_create(name=Groups.ADMIN)
        admin_user = User.objects.create_user(
            "Teacher Admin",
            "teacher-admin@example.edu",
            "SafePassword123!",
        )
        admin_user.is_active = True
        admin_user.save(update_fields=["is_active"])
        admin_user.groups.add(admin_group)
        Teacher.objects.create(user=admin_user, employee_id="CHAT-ADMIN-1")

        self.client.force_authenticate(user=admin_user)
        response = self.client.get(
            reverse("chat-contacts"),
            {"search": "CHAT-STUDENT-1"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [(person["id"], person["identifier"]) for person in response.data],
            [(self.student_user.id, "CHAT-STUDENT-1")],
        )

    def test_two_users_share_one_private_conversation(self):
        conversation_id = self.create_conversation()

        self.client.force_authenticate(user=self.teacher_user)
        response = self.client.post(
            reverse("chat-conversations"),
            {"participant_id": self.student_user.id},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], conversation_id)
        self.assertEqual(Conversation.objects.count(), 1)

    def test_any_active_user_can_start_a_conversation(self):
        other_user = User.objects.create_user(
            "Unprofiled User",
            "unprofiled@example.edu",
            "SafePassword123!",
            is_active=True,
        )
        self.client.force_authenticate(user=self.student_user)

        response = self.client.post(
            reverse("chat-conversations"),
            {"participant_id": other_user.id},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["participant"]["role"], "user")
        self.assertEqual(Conversation.objects.count(), 1)

    def test_conversation_appears_in_sidebar_after_first_message(self):
        conversation_id = self.create_conversation()

        before_message = self.client.get(reverse("chat-conversations"))
        self.assertEqual(before_message.status_code, 200)
        self.assertEqual(before_message.data, [])

        sent = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "Hello"},
            format="json",
        )
        self.assertEqual(sent.status_code, 201)

        after_message = self.client.get(reverse("chat-conversations"))
        self.assertEqual(after_message.status_code, 200)
        self.assertEqual(len(after_message.data), 1)

    def test_message_can_reply_to_another_message_in_same_conversation(self):
        conversation_id = self.create_conversation()
        original = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "Original message"},
            format="json",
        )

        reply = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {
                "content": "Reply",
                "reply_to_id": original.data["id"],
            },
            format="json",
        )

        self.assertEqual(reply.status_code, 201)
        stored_reply = Message.objects.get(pk=reply.data["id"])
        self.assertEqual(stored_reply.reply_to_id, original.data["id"])
        self.assertEqual(
            reply.data["reply_to"],
            {
                "id": original.data["id"],
                "sender_id": self.student_user.id,
                "sender_name": self.student_user.name,
                "content": "Original message",
                "is_deleted": False,
            },
        )
        history = self.client.get(
            reverse("chat-messages", args=[conversation_id]),
        )
        history_reply = next(
            item
            for item in history.data["results"]
            if item["id"] == reply.data["id"]
        )
        self.assertEqual(
            history_reply["reply_to"]["id"],
            original.data["id"],
        )

    def test_message_cannot_reply_to_a_message_from_another_conversation(self):
        conversation_id = self.create_conversation()
        original = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "Original message"},
            format="json",
        )
        other_conversation = self.client.post(
            reverse("chat-conversations"),
            {"participant_id": self.outsider_user.id},
            format="json",
        )

        response = self.client.post(
            reverse("chat-messages", args=[other_conversation.data["id"]]),
            {
                "content": "Invalid reply",
                "reply_to_id": original.data["id"],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("reply_to_id", response.data)

    def test_users_cannot_start_a_conversation_with_themselves(self):
        self.client.force_authenticate(user=self.student_user)
        response = self.client.post(
            reverse("chat-conversations"),
            {"participant_id": self.student_user.id},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Conversation.objects.count(), 0)

    def test_nonparticipant_cannot_read_conversation_messages(self):
        conversation_id = self.create_conversation()
        self.client.force_authenticate(user=self.outsider_user)

        response = self.client.get(
            reverse("chat-messages", args=[conversation_id]),
        )

        self.assertEqual(response.status_code, 404)

    def test_only_message_owner_can_edit_or_delete(self):
        conversation_id = self.create_conversation()
        self.client.force_authenticate(user=self.student_user)
        sent = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "Hello"},
            format="json",
        )
        message_id = sent.data["id"]

        self.client.force_authenticate(user=self.teacher_user)
        denied_edit = self.client.patch(
            reverse("chat-message-detail", args=[message_id]),
            {"content": "Changed"},
            format="json",
        )
        denied_delete = self.client.delete(
            reverse("chat-message-detail", args=[message_id]),
        )
        self.assertEqual(denied_edit.status_code, 403)
        self.assertEqual(denied_delete.status_code, 403)

        self.client.force_authenticate(user=self.student_user)
        edited = self.client.patch(
            reverse("chat-message-detail", args=[message_id]),
            {"content": "Updated"},
            format="json",
        )
        deleted = self.client.delete(
            reverse("chat-message-detail", args=[message_id]),
        )
        self.assertEqual(edited.status_code, 200)
        self.assertEqual(edited.data["content"], "Updated")
        self.assertEqual(deleted.status_code, 200)
        self.assertTrue(deleted.data["is_deleted"])
        self.assertEqual(deleted.data["content"], "")

    def test_read_receipt_clears_unread_count(self):
        conversation_id = self.create_conversation()
        self.client.force_authenticate(user=self.student_user)
        self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "Please review this."},
            format="json",
        )

        self.client.force_authenticate(user=self.teacher_user)
        unread = self.client.get(reverse("chat-unread-count"))
        self.assertEqual(unread.data["unread_count"], 1)

        read = self.client.post(
            reverse("chat-mark-read", args=[conversation_id]),
            format="json",
        )
        unread_after_read = self.client.get(reverse("chat-unread-count"))
        self.assertEqual(read.status_code, 200)
        self.assertEqual(read.data["read_count"], 1)
        self.assertEqual(unread_after_read.data["unread_count"], 0)

    def test_blocking_prevents_messages_in_both_directions_until_unblocked(self):
        conversation_id = self.create_conversation()
        original = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "Before blocking"},
            format="json",
        )

        blocked = self.client.post(
            reverse("chat-conversation-block", args=[conversation_id]),
        )
        self.assertEqual(blocked.status_code, 200)
        self.assertTrue(
            ChatBlock.objects.filter(
                blocker=self.student_user,
                blocked=self.teacher_user,
            ).exists()
        )

        student_conversations = self.client.get(reverse("chat-conversations"))
        self.assertTrue(student_conversations.data[0]["is_blocked_by_me"])

        self.client.force_authenticate(user=self.teacher_user)
        teacher_conversations = self.client.get(reverse("chat-conversations"))
        self.assertTrue(teacher_conversations.data[0]["is_blocked_by_them"])
        blocked_from_teacher = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "Blocked reply", "reply_to_id": original.data["id"]},
            format="json",
        )
        self.assertEqual(blocked_from_teacher.status_code, 403)

        self.client.force_authenticate(user=self.student_user)
        blocked_edit = self.client.patch(
            reverse("chat-message-detail", args=[original.data["id"]]),
            {"content": "Edited while blocked"},
            format="json",
        )
        self.assertEqual(blocked_edit.status_code, 403)
        original_message = Message.objects.get(pk=original.data["id"])
        self.assertEqual(original_message.content, "Before blocking")

        blocked_from_student = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "Also blocked"},
            format="json",
        )
        self.assertEqual(blocked_from_student.status_code, 403)

        unblocked = self.client.delete(
            reverse("chat-conversation-block", args=[conversation_id]),
        )
        self.assertEqual(unblocked.status_code, 200)
        self.client.force_authenticate(user=self.teacher_user)
        allowed_after_unblock = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "After unblocking"},
            format="json",
        )
        self.assertEqual(allowed_after_unblock.status_code, 201)
        self.client.force_authenticate(user=self.student_user)
        editable_after_unblock = self.client.patch(
            reverse("chat-message-detail", args=[original.data["id"]]),
            {"content": "Edited after unblocking"},
            format="json",
        )
        self.assertEqual(editable_after_unblock.status_code, 200)

    def test_message_accepts_multiple_attachments_and_deletes_files_with_conversation(self):
        conversation_id = self.create_conversation()
        files = [
            SimpleUploadedFile("photo.png", b"image bytes", content_type="image/png"),
            SimpleUploadedFile("notes.pdf", b"document bytes", content_type="application/pdf"),
        ]

        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                sent = self.client.post(
                    reverse("chat-messages", args=[conversation_id]),
                    {"attachments": files},
                    format="multipart",
                )

                self.assertEqual(sent.status_code, 201)
                self.assertEqual(sent.data["content"], "")
                self.assertEqual(
                    [attachment["name"] for attachment in sent.data["attachments"]],
                    ["photo.png", "notes.pdf"],
                )
                text_message = self.client.post(
                    reverse("chat-messages", args=[conversation_id]),
                    {"content": "Searchable conversation phrase"},
                    format="json",
                )
                self.assertEqual(text_message.status_code, 201)
                file_search = self.client.get(
                    reverse("chat-messages", args=[conversation_id]),
                    {"search": "photo.png"},
                )
                text_search = self.client.get(
                    reverse("chat-messages", args=[conversation_id]),
                    {"search": "searchable conversation"},
                )
                self.assertEqual(
                    [item["id"] for item in file_search.data["results"]],
                    [sent.data["id"]],
                )
                self.assertEqual(
                    [item["id"] for item in text_search.data["results"]],
                    [text_message.data["id"]],
                )
                attachments = list(ChatAttachment.objects.all())
                self.assertEqual(len(attachments), 2)
                stored_paths = [attachment.file.path for attachment in attachments]
                self.assertTrue(all(os.path.isfile(path) for path in stored_paths))

                shared_files = self.client.get(
                    reverse("chat-attachments", args=[conversation_id]),
                )
                self.assertEqual(shared_files.status_code, 200)
                self.assertEqual(
                    {item["name"] for item in shared_files.data["results"]},
                    {"photo.png", "notes.pdf"},
                )
                self.assertTrue(
                    all(item["sender_id"] == self.student_user.id
                        for item in shared_files.data["results"])
                )

                self.client.force_authenticate(user=self.outsider_user)
                denied_files = self.client.get(
                    reverse("chat-attachments", args=[conversation_id]),
                )
                self.assertEqual(denied_files.status_code, 404)

                self.client.force_authenticate(user=self.student_user)
                deleted = self.client.delete(
                    reverse("chat-conversation-detail", args=[conversation_id]),
                )

                self.assertEqual(deleted.status_code, 204)
                self.assertFalse(Conversation.objects.filter(pk=conversation_id).exists())
                self.assertFalse(ChatAttachment.objects.exists())
                self.assertTrue(all(not os.path.exists(path) for path in stored_paths))

    def test_message_rejects_unsupported_attachment_extensions(self):
        conversation_id = self.create_conversation()
        unsupported_file = SimpleUploadedFile(
            "program.exe",
            b"not allowed",
            content_type="application/octet-stream",
        )

        response = self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"attachments": [unsupported_file]},
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("attachments", response.data)

    def test_conversation_deletion_removes_it_for_both_participants(self):
        conversation_id = self.create_conversation()
        self.client.post(
            reverse("chat-messages", args=[conversation_id]),
            {"content": "Remove this conversation"},
            format="json",
        )

        deleted = self.client.delete(
            reverse("chat-conversation-detail", args=[conversation_id]),
        )
        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(Conversation.objects.filter(pk=conversation_id).exists())

        self.client.force_authenticate(user=self.teacher_user)
        teacher_conversations = self.client.get(reverse("chat-conversations"))
        teacher_messages = self.client.get(
            reverse("chat-messages", args=[conversation_id]),
        )
        self.assertEqual(teacher_conversations.data, [])
        self.assertEqual(teacher_messages.status_code, 404)
