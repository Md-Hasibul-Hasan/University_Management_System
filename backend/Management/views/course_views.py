from rest_framework.viewsets import ModelViewSet
from rest_framework.generics import ListAPIView, RetrieveAPIView, GenericAPIView
from django.db.models import Prefetch
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated, AllowAny
from ..permissions import IsAdminUser, IsTeacherUser, IsDepartmentChairman,IsAdminOrChairman,IsAdminOrTeacher,IsAdminOrTeacherOrStudent
from rest_framework.response import Response
from rest_framework import status
from rest_framework.decorators import action

from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import SearchFilter, OrderingFilter
from ..paginations import MyPageNumberPagination


from ..models import *
from ..serializers import *
from ..services import *
from drf_spectacular.utils import extend_schema


class PublicReadPrivateWriteMixin:
    def get_permissions(self):
        if self.action in ["list", "retrieve"]:
            return [AllowAny()]

        return [IsAdminUser()]
    

@extend_schema(tags=["Course"])
class CourseViewSet(PublicReadPrivateWriteMixin,ModelViewSet):
    queryset = Course.objects.select_related(
        "department",
        "year_semester",
    )

    serializer_class = CourseSerializer

    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ["department", "year_semester"]
    search_fields = ["code", "title"]
    ordering_fields = ["created_at"]
    pagination_class = MyPageNumberPagination

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        course = CourseServices.create_course(serializer)

        output = self.get_serializer(course)
        return Response(output.data, status=status.HTTP_201_CREATED)




@extend_schema(tags=["Session Course"] , summary="Auto generated when session or course is created")
class SessionCourseViewSet(ModelViewSet):
    queryset = (
        SessionCourse.objects
        .select_related(
            "session",
            "course",
            "course__department",
            "course__year_semester",
        )
    )

    serializer_class = SessionCourseSerializer
    permission_classes = [IsAdminOrTeacherOrStudent]

    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ["session", "course__department", "course__year_semester", "status"]
    search_fields = ["session__session_no", "session__academic_year", "course__code", "course__title"]
    ordering_fields = ["created_at"]
    pagination_class = MyPageNumberPagination



@extend_schema(tags=["Session Course Teacher"])
class SessionCourseTeacherViewSet(ModelViewSet):
    queryset = (
        SessionCourseTeacher.objects
        .select_related(
            "teacher",
            "teacher__user",
            "session_course",
            "session_course__session",
            "session_course__course",
        )
    )

    serializer_class = SessionCourseTeacherSerializer
    permission_classes = [IsAdminOrTeacher]

    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ["session_course", "session_course__session", "session_course__course", "teacher", "type"]
    search_fields = ["session_course__session__session_no", "session_course__session__academic_year", "session_course__course__code", "session_course__course__title", "teacher__user__name"]
    ordering_fields = ["created_at"]
    pagination_class = MyPageNumberPagination

    def perform_create(self, serializer):
        serializer.save(assigned_by=self.request.user)

    @action(detail=True, methods=["get"])
    def results(self, request, pk=None):
        """Per-student results computed from THIS teacher's own final marks.

        The final exam mark used here is only the requesting teacher's own
        entry (not the average of both teachers), so each teacher can preview
        Total / Grade / Grade Point based on their own marking.
        """
        assignment = self.get_object()
        teacher = getattr(request.user, "teacher_profile", None)

        is_privileged = (
            request.user.is_staff
            or request.user.is_superuser
            or request.user.groups.filter(name="Admin").exists()
        )

        if teacher is None or assignment.teacher_id != teacher.id:
            if not is_privileged:
                raise NotFound("You are not assigned to this course.")

        results = ResultServices.list_session_course_results(
            session_course=assignment.session_course,
            teacher=assignment.teacher,
            own_marks_only=True,
        )

        return Response({"results": results})

    @action(detail=True, methods=["post"])
    def publish_result(self, request, pk=None):
        """Publish this teacher's course result.

        The course itself is only completed once every assigned teacher (course
        teacher and external examiner) has published their result.
        """
        assignment = self.get_object()
        teacher = getattr(request.user, "teacher_profile", None)

        if teacher is None:
            raise NotFound("You do not have a teacher profile.")

        if assignment.teacher_id != teacher.id and not (
            request.user.is_staff
            or request.user.is_superuser
            or request.user.groups.filter(name="Admin").exists()
        ):
            raise NotFound("You are not assigned to this course.")

        session_course = assignment.session_course

        assignment.result_published = True
        assignment.save(update_fields=["result_published"])

        # Read fresh values from the DB so the just-saved assignment (and any
        # published by the other teacher) are reflected accurately.
        assignments = list(
            session_course.teacher_assignments.select_related("teacher__user").all()
        )
        all_published = bool(assignments) and all(a.result_published for a in assignments)

        if all_published:
            session_course.publish_course_result = True
            session_course.status = SessionCourse.Status.COMPLETED
            session_course.save(
                update_fields=["publish_course_result", "status", "updated_at"]
            )

        return Response(
            {
                "detail": (
                    "Course result published successfully."
                    if all_published
                    else "Your result has been submitted. Waiting for the "
                         "other teacher to publish."
                ),
                "result_published": True,
                "course_published": all_published,
                "pending_teachers": [
                    a.teacher.user.name for a in assignments if not a.result_published
                ],
            }
        )


@extend_schema(tags=["Session Course Assessment"])
class CourseAssessmentViewSet(ModelViewSet):
    queryset = (
        CourseAssessment.objects
        .select_related("session_course__course")
        .order_by("display_order")
    )

    serializer_class = CourseAssessmentSerializer
    permission_classes = [IsAdminOrTeacherOrStudent]

    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ["session_course","session_course__session", "session_course__course", "session_course__course__year_semester"]
    search_fields = ["session_course__course__title",  "session_course__course__code", "session_course__session__session_no","session_course__session__academic_year"]
    ordering_fields = ["created_at","display_order"]
    # ordering = ['display_order'] # Default ordering
    pagination_class = MyPageNumberPagination

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user

        if user.groups.filter(name="Student").exists():
            return queryset.filter(session_course__student_courses__student__user=user).distinct()

        return queryset






@extend_schema(
    tags=["Session Course Student"],
    summary="Student Course List - auto generated when student is approved",
)
class StudentCourseListView(ListAPIView):
    queryset = (
        StudentCourse.objects.select_related(
            "student__user",
            "session_course__course",
            "session_course__session",
        )
    )
    serializer_class = StudentCourseSerializer
    permission_classes = [IsAdminOrTeacherOrStudent]

    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = [ "session_course", "session_course__session", "session_course__course__department", "session_course__course__year_semester"]
    search_fields = ["student__user__name","student__student_id","session_course__course__code","session_course__course__title"]
    ordering_fields = ["created_at", "enrolled_at"]
    # ordering = ['-created_at'] # Default ordering
    pagination_class = MyPageNumberPagination

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user

        if user.groups.filter(name="Student").exists():
            session_course_id = self.request.query_params.get("session_course")
            if session_course_id and queryset.filter(
                session_course_id=session_course_id,
                student__user=user,
            ).exists():
                return queryset
            return queryset.filter(student__user=user)

        return queryset


@extend_schema(
    tags=["Session Course Student"],
    summary="Student Course Detail",
)
class StudentCourseDetailView(RetrieveAPIView):
    queryset = (
        StudentCourse.objects.select_related(
            "student__user",
            "session_course__course",
            "session_course__session",
        )
    )
    serializer_class = StudentCourseSerializer
    permission_classes = [IsAdminOrTeacher]


