from rest_framework import serializers

from ..models import (
    CourseRoutine,
    Department,
    Session,
    SessionCourse,
    SessionCourseTeacher,
)
from ..services import RoutineServices


class CourseRoutineStatusSerializer(serializers.Serializer):
    department = serializers.PrimaryKeyRelatedField(
        queryset=Department.objects.all()
    )
    session = serializers.PrimaryKeyRelatedField(
        queryset=Session.objects.all()
    )
    is_active = serializers.BooleanField(required=False)


class CourseRoutineSerializer(serializers.ModelSerializer):
    session_course = serializers.PrimaryKeyRelatedField(
        queryset=SessionCourse.objects.all()
    )
    session = serializers.IntegerField(
        source="session_course.session_id",
        read_only=True,
    )
    session_name = serializers.CharField(
        source="session_course.session.academic_year",
        read_only=True,
    )
    department = serializers.IntegerField(
        source="session_course.course.department_id",
        read_only=True,
    )
    department_name = serializers.CharField(
        source="session_course.course.department.name",
        read_only=True,
    )
    year_semester_name = serializers.CharField(
        source="session_course.course.year_semester",
        read_only=True,
    )
    course_code = serializers.CharField(
        source="session_course.course.code",
        read_only=True,
    )
    course_title = serializers.CharField(
        source="session_course.course.title",
        read_only=True,
    )
    day_name = serializers.CharField(
        source="get_day_of_week_display",
        read_only=True,
    )
    teacher_names = serializers.SerializerMethodField()
    duration_minutes = serializers.IntegerField(min_value=1)
    end_time = serializers.TimeField(read_only=True)

    class Meta:
        model = CourseRoutine
        fields = [
            "id",
            "session_course",
            "session",
            "session_name",
            "department",
            "department_name",
            "year_semester_name",
            "course_code",
            "course_title",
            "teacher_names",
            "day_of_week",
            "day_name",
            "start_time",
            "duration_minutes",
            "end_time",
            "room",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "session",
            "session_name",
            "department",
            "department_name",
            "year_semester_name",
            "course_code",
            "course_title",
            "teacher_names",
            "day_name",
            "end_time",
            "created_at",
            "updated_at",
        ]

    def get_teacher_names(self, routine):
        assignments = getattr(
            routine.session_course,
            "course_teacher_assignments",
            None,
        )
        if assignments is None:
            assignments = routine.session_course.teacher_assignments.filter(
                type=SessionCourseTeacher.Type.COURSE_TEACHER
            ).select_related("teacher__user")
        return [
            assignment.teacher.user.name
            for assignment in assignments
        ]

    def validate(self, attrs):
        session_course = attrs.get(
            "session_course",
            self.instance.session_course if self.instance else None,
        )
        day_of_week = attrs.get(
            "day_of_week",
            self.instance.day_of_week if self.instance else None,
        )
        start_time = attrs.get(
            "start_time",
            self.instance.start_time if self.instance else None,
        )
        duration_minutes = attrs.get(
            "duration_minutes",
            self.instance.duration_minutes if self.instance else None,
        )
        room = attrs.get("room", self.instance.room if self.instance else "")
        if not room.strip():
            raise serializers.ValidationError({"room": "Room is required."})
        if None not in (session_course, day_of_week, start_time, duration_minutes):
            RoutineServices.validate_schedule(
                session_course=session_course,
                day_of_week=day_of_week,
                start_time=start_time,
                duration_minutes=duration_minutes,
                instance=self.instance,
            )
        return attrs

    def create(self, validated_data):
        return RoutineServices.create_routine(validated_data)

    def update(self, instance, validated_data):
        return RoutineServices.update_routine(instance, validated_data)
