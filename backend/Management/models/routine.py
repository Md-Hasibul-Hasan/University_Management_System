from datetime import date, datetime, timedelta

from django.db import models
from django.utils.translation import gettext_lazy as _

from .academic import Department, Session
from .course import SessionCourse


class CourseRoutineStatus(models.Model):
    department = models.ForeignKey(
        Department,
        on_delete=models.CASCADE,
        related_name="routine_statuses",
    )
    session = models.ForeignKey(
        Session,
        on_delete=models.CASCADE,
        related_name="routine_statuses",
    )
    is_active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["department", "session"],
                name="unique_course_routine_status_scope",
            ),
        ]


class CourseRoutine(models.Model):
    class DayOfWeek(models.IntegerChoices):
        SUNDAY = 0, _("Sunday")
        MONDAY = 1, _("Monday")
        TUESDAY = 2, _("Tuesday")
        WEDNESDAY = 3, _("Wednesday")
        THURSDAY = 4, _("Thursday")
        FRIDAY = 5, _("Friday")
        SATURDAY = 6, _("Saturday")

    session_course = models.ForeignKey(
        SessionCourse,
        on_delete=models.CASCADE,
        related_name="routine_entries",
    )
    day_of_week = models.PositiveSmallIntegerField(choices=DayOfWeek.choices)
    start_time = models.TimeField()
    duration_minutes = models.PositiveSmallIntegerField(default=40)
    room = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["day_of_week", "start_time"]
        indexes = [
            models.Index(fields=["day_of_week", "start_time"]),
        ]

    @property
    def end_time(self):
        start = datetime.combine(date.min, self.start_time)
        return (start + timedelta(minutes=self.duration_minutes)).time()

    def __str__(self):
        return (
            f"{self.session_course} - {self.get_day_of_week_display()} "
            f"{self.start_time}-{self.end_time}"
        )
