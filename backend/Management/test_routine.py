from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from .models import (
    Course,
    CourseRoutine,
    Department,
    Faculty,
    Session,
    SessionCourse,
    SessionCourseTeacher,
    Teacher,
    YearSemester,
)

User = get_user_model()


class CourseRoutineApiTest(TestCase):
    def setUp(self):
        faculty = Faculty.objects.create(name="Faculty")
        self.department = Department.objects.create(
            code="CSE",
            name="Computer Science",
            faculty=faculty,
        )
        self.session = Session.objects.create(
            session_no=1,
            academic_year="2025-26",
        )
        year_semester = YearSemester.objects.create(year="first", semester="first")
        course = Course.objects.create(
            code="CSE101",
            title="Introduction to Programming",
            credit=3,
            department=self.department,
            year_semester=year_semester,
        )
        self.session_course = SessionCourse.objects.create(
            session=self.session,
            course=course,
        )
        course_teacher = Teacher.objects.create(
            user=User.objects.create_user(
                "Course Teacher",
                "course-teacher@example.edu",
                "pass1234",
            ),
            employee_id="T001",
        )
        external_teacher = Teacher.objects.create(
            user=User.objects.create_user(
                "External Teacher",
                "external-teacher@example.edu",
                "pass1234",
            ),
            employee_id="T002",
        )
        SessionCourseTeacher.objects.create(
            session_course=self.session_course,
            teacher=course_teacher,
            type=SessionCourseTeacher.Type.COURSE_TEACHER,
        )
        SessionCourseTeacher.objects.create(
            session_course=self.session_course,
            teacher=external_teacher,
            type=SessionCourseTeacher.Type.EXTERNAL_TEACHER,
        )
        self.admin = User.objects.create_user(
            "Admin",
            "admin@example.edu",
            "pass1234",
            is_staff=True,
        )
        self.viewer = User.objects.create_user(
            "Viewer",
            "viewer@example.edu",
            "pass1234",
        )
        self.admin_client = APIClient()
        self.admin_client.force_authenticate(self.admin)
        self.viewer_client = APIClient()
        self.viewer_client.force_authenticate(self.viewer)
        self.url = reverse("course-routine-list")

    def payload(self, **overrides):
        data = {
            "session_course": self.session_course.id,
            "day_of_week": CourseRoutine.DayOfWeek.SUNDAY,
            "start_time": "09:00",
            "duration_minutes": 80,
            "room": "R-404",
        }
        data.update(overrides)
        return data

    def test_admin_can_create_update_and_delete_routine(self):
        created = self.admin_client.post(self.url, self.payload(), format="json")
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data["course_code"], "CSE101")
        self.assertEqual(created.data["day_name"], "Sunday")
        self.assertEqual(created.data["end_time"], "10:20:00")
        self.assertEqual(created.data["teacher_names"], ["Course Teacher"])

        updated = self.admin_client.patch(
            reverse("course-routine-detail", args=[created.data["id"]]),
            {"room": "R-502"},
            format="json",
        )
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertEqual(updated.data["room"], "R-502")

        deleted = self.admin_client.delete(
            reverse("course-routine-detail", args=[created.data["id"]])
        )
        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(CourseRoutine.objects.exists())

    def test_authenticated_users_can_read_but_not_write_routines(self):
        CourseRoutine.objects.create(
            session_course=self.session_course,
            day_of_week=CourseRoutine.DayOfWeek.MONDAY,
            start_time="11:00",
            duration_minutes=80,
            room="R-101",
        )
        listed = self.viewer_client.get(
            self.url,
            {"department": self.department.id, "session": self.session.id},
        )
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.data["count"], 1)
        self.assertEqual(
            listed.data["results"][0]["teacher_names"],
            ["Course Teacher"],
        )

        forbidden = self.viewer_client.post(self.url, self.payload(), format="json")
        self.assertEqual(forbidden.status_code, 403)

    def test_rejects_invalid_or_overlapping_time_periods(self):
        invalid = self.admin_client.post(
            self.url,
            self.payload(duration_minutes=0),
            format="json",
        )
        self.assertEqual(invalid.status_code, 400)

        CourseRoutine.objects.create(
            session_course=self.session_course,
            day_of_week=CourseRoutine.DayOfWeek.SUNDAY,
            start_time="09:00",
            duration_minutes=80,
        )
        overlapping = self.admin_client.post(
            self.url,
            self.payload(start_time="10:00", duration_minutes=40),
            format="json",
        )
        self.assertEqual(overlapping.status_code, 400)

        past_midnight = self.admin_client.post(
            self.url,
            self.payload(start_time="23:40", duration_minutes=40),
            format="json",
        )
        self.assertEqual(past_midnight.status_code, 400)
