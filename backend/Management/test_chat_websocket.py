from channels.db import database_sync_to_async
from channels.testing import WebsocketCommunicator
from django.contrib.auth.models import Group
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import AccessToken

from config.asgi import application
from .models import ChatBlock, ChatConnection, Conversation, Student, Teacher
from .models.auth_models import Groups, User


@override_settings(
    ALLOWED_HOSTS=["localhost"],
    CHANNEL_LAYERS={
        "default": {
            "BACKEND": "channels.layers.InMemoryChannelLayer",
        }
    },
)
class ChatWebsocketTests(TransactionTestCase):
    def setUp(self):
        student_group, _ = Group.objects.get_or_create(name=Groups.STUDENT)
        teacher_group, _ = Group.objects.get_or_create(name=Groups.TEACHER)
        self.student_user = User.objects.create_user(
            "WebSocket Student",
            "ws-student@example.edu",
            "SafePassword123!",
        )
        self.teacher_user = User.objects.create_user(
            "WebSocket Teacher",
            "ws-teacher@example.edu",
            "SafePassword123!",
        )
        self.student_user.is_active = True
        self.student_user.save(update_fields=["is_active"])
        self.teacher_user.is_active = True
        self.teacher_user.save(update_fields=["is_active"])
        self.student_user.groups.add(student_group)
        self.teacher_user.groups.add(teacher_group)
        student = Student.objects.create(
            user=self.student_user,
            student_id="WS-STUDENT-1",
        )
        teacher = Teacher.objects.create(
            user=self.teacher_user,
            employee_id="WS-TEACHER-1",
        )
        self.conversation = Conversation.objects.create(
            user_one_id=min(student.user_id, teacher.user_id),
            user_two_id=max(student.user_id, teacher.user_id),
        )

    def communicator(self, user=None):
        path = "/ws/chat/"
        if user:
            path += f"?token={AccessToken.for_user(user)}"
        return WebsocketCommunicator(
            application,
            path,
            headers=[(b"origin", b"http://localhost")],
        )

    async def test_authenticated_user_receives_typing_events(self):
        communicator = self.communicator(self.student_user)
        connected, _ = await communicator.connect()
        self.assertTrue(connected)

        await communicator.send_json_to(
            {
                "type": "typing",
                "conversation_id": self.conversation.id,
                "is_typing": True,
            }
        )

        typing_event = None
        for _ in range(3):
            event = await communicator.receive_json_from(timeout=1)
            if event.get("event") == "typing":
                typing_event = event
                break

        self.assertIsNotNone(typing_event)
        self.assertEqual(typing_event["user_id"], self.student_user.id)
        await communicator.disconnect()
        has_active_connection = await database_sync_to_async(
            lambda: ChatConnection.objects.filter(
                user=self.student_user,
                expires_at__gt=timezone.now(),
            ).exists()
        )()
        self.assertFalse(has_active_connection)

    async def test_blocked_users_cannot_send_typing_events(self):
        await database_sync_to_async(ChatBlock.objects.create)(
            blocker=self.student_user,
            blocked=self.teacher_user,
        )
        communicator = self.communicator(self.student_user)
        connected, _ = await communicator.connect()
        self.assertTrue(connected)

        await communicator.send_json_to(
            {
                "type": "typing",
                "conversation_id": self.conversation.id,
                "is_typing": True,
            }
        )

        blocked_event = None
        for _ in range(2):
            event = await communicator.receive_json_from(timeout=1)
            if event.get("event") == "error":
                blocked_event = event
                break

        self.assertIsNotNone(blocked_event)
        self.assertEqual(blocked_event["message"], "Messaging is blocked.")
        await communicator.disconnect()

    async def test_anonymous_connection_is_rejected(self):
        communicator = self.communicator()
        connected, close_code = await communicator.connect()
        self.assertFalse(connected)
        self.assertEqual(close_code, 4401)
