from django.db.models import Prefetch
from rest_framework.exceptions import ValidationError

from ..models import CourseRoutine, SessionCourseTeacher


class RoutineServices:
    @staticmethod
    def _parse_filter_id(name, value):
        if value in (None, ""):
            return None
        try:
            return int(value)
        except (TypeError, ValueError) as error:
            raise ValidationError({name: "Enter a valid ID."}) from error

    @staticmethod
    def list_routines(*, department=None, session=None):
        department_id = RoutineServices._parse_filter_id("department", department)
        session_id = RoutineServices._parse_filter_id("session", session)

        routines = CourseRoutine.objects.select_related(
            "session_course__session",
            "session_course__course",
            "session_course__course__department",
            "session_course__course__year_semester",
        ).prefetch_related(
            Prefetch(
                "session_course__teacher_assignments",
                queryset=SessionCourseTeacher.objects.filter(
                    type=SessionCourseTeacher.Type.COURSE_TEACHER
                ).select_related("teacher__user"),
                to_attr="course_teacher_assignments",
            )
        )
        if department_id is not None:
            routines = routines.filter(
                session_course__course__department_id=department_id
            )
        if session_id is not None:
            routines = routines.filter(session_course__session_id=session_id)
        return routines

    @staticmethod
    def validate_schedule(
        *,
        session_course,
        day_of_week,
        start_time,
        duration_minutes,
        instance=None,
    ):
        if duration_minutes < 1:
            raise ValidationError({"duration_minutes": "Duration must be at least one minute."})

        start_minutes = start_time.hour * 60 + start_time.minute
        end_minutes = start_minutes + duration_minutes
        if end_minutes >= 24 * 60:
            raise ValidationError(
                {"duration_minutes": "Routine must end before midnight."}
            )

        same_day = CourseRoutine.objects.filter(
            session_course=session_course,
            day_of_week=day_of_week,
        )
        if instance is not None:
            same_day = same_day.exclude(pk=instance.pk)
        for existing in same_day:
            existing_start = (
                existing.start_time.hour * 60 + existing.start_time.minute
            )
            existing_end = existing_start + existing.duration_minutes
            if start_minutes < existing_end and existing_start < end_minutes:
                raise ValidationError(
                    {
                        "start_time":
                        "This course already has an overlapping slot on this day."
                    }
                )

    @staticmethod
    def create_routine(validated_data):
        RoutineServices.validate_schedule(
            session_course=validated_data["session_course"],
            day_of_week=validated_data["day_of_week"],
            start_time=validated_data["start_time"],
            duration_minutes=validated_data["duration_minutes"],
        )
        return CourseRoutine.objects.create(**validated_data)

    @staticmethod
    def update_routine(instance, validated_data):
        session_course = validated_data.get("session_course", instance.session_course)
        day_of_week = validated_data.get("day_of_week", instance.day_of_week)
        start_time = validated_data.get("start_time", instance.start_time)
        duration_minutes = validated_data.get(
            "duration_minutes",
            instance.duration_minutes,
        )
        RoutineServices.validate_schedule(
            session_course=session_course,
            day_of_week=day_of_week,
            start_time=start_time,
            duration_minutes=duration_minutes,
            instance=instance,
        )
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save()
        return instance

    @staticmethod
    def delete_routine(instance):
        instance.delete()
