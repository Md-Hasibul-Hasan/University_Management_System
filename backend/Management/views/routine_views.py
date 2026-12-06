from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ModelViewSet

from ..models import CourseRoutineStatus
from ..paginations import MyPageNumberPagination
from ..permissions import IsAdminUser
from ..serializers import CourseRoutineSerializer
from ..serializers.routine_serializers import CourseRoutineStatusSerializer
from ..services import RoutineServices


class CourseRoutineStatusView(APIView):
    def get_permissions(self):
        if self.request.method == "OPTIONS":
            return [AllowAny()]
        if self.request.method == "GET":
            return [IsAuthenticated()]
        return [IsAdminUser()]

    def _validate_scope(self, request, include_status=False):
        data = {
            "department": request.query_params.get("department"),
            "session": request.query_params.get("session"),
        }
        if include_status and "is_active" in request.data:
            data["is_active"] = request.data["is_active"]

        serializer = CourseRoutineStatusSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data

    def get(self, request):
        scope = self._validate_scope(request)
        status = CourseRoutineStatus.objects.filter(
            department=scope["department"],
            session=scope["session"],
        ).first()
        return Response(
            {
                "department": scope["department"].pk,
                "session": scope["session"].pk,
                "is_active": status.is_active if status else True,
            }
        )

    def patch(self, request):
        scope = self._validate_scope(request, include_status=True)
        if "is_active" not in scope:
            raise ValidationError({"is_active": "This field is required."})

        status, created = CourseRoutineStatus.objects.get_or_create(
            department=scope["department"],
            session=scope["session"],
            defaults={"is_active": scope["is_active"]},
        )
        if not created and status.is_active != scope["is_active"]:
            status.is_active = scope["is_active"]
            status.save(update_fields=["is_active", "updated_at"])

        return Response(
            {
                "department": status.department_id,
                "session": status.session_id,
                "is_active": status.is_active,
            }
        )


class CourseRoutineViewSet(ModelViewSet):
    serializer_class = CourseRoutineSerializer
    pagination_class = MyPageNumberPagination
    ordering_fields = [
        "day_of_week",
        "start_time",
        "end_time",
        "session_course__course__code",
    ]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [IsAuthenticated()]
        return [IsAdminUser()]

    def get_queryset(self):
        return RoutineServices.list_routines(
            department=self.request.query_params.get("department"),
            session=self.request.query_params.get("session"),
        )

    def perform_destroy(self, instance):
        RoutineServices.delete_routine(instance)
