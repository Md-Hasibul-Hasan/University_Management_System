from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from .services import ChatServices


class ChatConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        self.user = self.scope["user"]
        if not self.user.is_authenticated:
            await self.close(code=4401)
            return
        is_chat_user = await database_sync_to_async(ChatServices.is_chat_user)(self.user)
        if not is_chat_user:
            await self.close(code=4401)
            return

        self.group_name = f"chat_user_{self.user.id}"
        connection = await database_sync_to_async(ChatServices.open_connection)(self.user)
        self.connection_id = connection.id
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()
        await database_sync_to_async(ChatServices.broadcast_presence)(self.user.id)

    async def disconnect(self, close_code):
        connection_id = getattr(self, "connection_id", None)
        user = getattr(self, "user", None)
        if connection_id and user and user.is_authenticated:
            await database_sync_to_async(ChatServices.close_connection)(
                user.id,
                connection_id,
            )
            await database_sync_to_async(ChatServices.broadcast_presence)(user.id)

        group_name = getattr(self, "group_name", None)
        if group_name:
            await self.channel_layer.group_discard(group_name, self.channel_name)

    async def receive_json(self, content, **kwargs):
        if not isinstance(content, dict):
            await self.send_json({"event": "error", "message": "Invalid event."})
            return

        event_type = content.get("type")
        if event_type == "ping":
            await database_sync_to_async(ChatServices.refresh_connection)(
                self.user.id,
                self.connection_id,
            )
            await self.send_json({"event": "pong"})
            return

        if event_type == "typing":
            is_typing = content.get("is_typing")
            conversation_id = content.get("conversation_id")
            if not isinstance(is_typing, bool) or type(conversation_id) is not int:
                await self.send_json({"event": "error", "message": "Invalid typing event."})
                return
            conversation = await database_sync_to_async(
                ChatServices.get_conversation_for_user
            )(conversation_id, self.user)
            if conversation is None:
                await self.send_json({"event": "error", "message": "Conversation not found."})
                return
            blocked = await database_sync_to_async(
                ChatServices.is_blocked_between
            )(conversation, self.user)
            if blocked:
                await self.send_json({"event": "error", "message": "Messaging is blocked."})
                return
            await database_sync_to_async(ChatServices.broadcast_event)(
                conversation_id,
                {
                    "event": "typing",
                    "user_id": self.user.id,
                    "is_typing": is_typing,
                },
            )
            return

        await self.send_json({"event": "error", "message": "Unsupported event."})

    async def chat_event(self, event):
        payload = event["payload"]
        if payload.get("event") == "message":
            message = payload.get("message") or {}
            if message.get("sender_id") != self.user.id:
                delivered_at = await database_sync_to_async(
                    ChatServices.mark_message_delivered
                )(message.get("id"), self.user.id)
                if delivered_at:
                    await database_sync_to_async(ChatServices.broadcast_event)(
                        payload["conversation_id"],
                        {
                            "event": "delivery",
                            "message_id": message["id"],
                            "delivered_at": delivered_at.isoformat(),
                        },
                    )

        await self.send_json(payload)
