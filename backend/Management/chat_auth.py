from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from django.contrib.auth.models import AnonymousUser
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken


@database_sync_to_async
def _authenticate_access_token(token):
    authentication = JWTAuthentication()
    validated_token = authentication.get_validated_token(token)
    if validated_token.get("requires_2fa") is True:
        raise AuthenticationFailed("2FA verification is required.")
    return authentication.get_user(validated_token)


class ChatJWTAuthMiddleware:
    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        query = parse_qs(scope.get("query_string", b"").decode("utf-8"))
        tokens = query.get("token")
        if tokens:
            try:
                scope["user"] = await _authenticate_access_token(tokens[0])
            except (AuthenticationFailed, InvalidToken):
                scope["user"] = AnonymousUser()

        return await self.inner(scope, receive, send)
