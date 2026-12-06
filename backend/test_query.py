import json
import os
import random
from datetime import time
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django

django.setup()

from django.contrib.auth.models import Group
from django.db import transaction

from Management.models import (
    Course,
    CourseAssessment,
    CourseRoutine,
    Department,
    Groups,
    Session,
    SessionCourse,
    SessionCourseTeacher,
    Student,
    StudentCourse,
    Teacher,
    User,
    YearSemester,
)
from Management.services.student_services import StudentServices
from Management.services.marks_attendance_services import Marks_Attendance_Services


COURSES_FILE = Path(__file__).with_name("courses.json")
TEACHER_PREFIXES = {
    "104": "cse",
    "108": "math",
}
STUDENT_PREFIXES = {
    1: "cse",
    2: "math",
}
DEFAULT_SEED_PASSWORD = "123456Hh@"
ROUTINE_DAYS = (
    CourseRoutine.DayOfWeek.SUNDAY,
    CourseRoutine.DayOfWeek.MONDAY,
    CourseRoutine.DayOfWeek.TUESDAY,
    CourseRoutine.DayOfWeek.WEDNESDAY,
    CourseRoutine.DayOfWeek.THURSDAY,
)
ROUTINE_START_TIMES = (
    time(9, 0),
    time(10, 25),
    time(11, 50),
    time(14, 10),
    time(15, 35),
)

ASSESSMENTS_BY_COURSE_TYPE = {
    Course.CourseType.THEORY: (
        ("Incourse 1", "25", CourseAssessment.AssessmentType.INCOURSE,
         CourseAssessment.CalculationType.AVERAGE),
        ("Incourse 2", "25", CourseAssessment.AssessmentType.INCOURSE,
         CourseAssessment.CalculationType.AVERAGE),
        ("Attendance", "5", CourseAssessment.AssessmentType.ATTENDANCE,
         CourseAssessment.CalculationType.INDIVIDUAL),
        ("Final", "70", CourseAssessment.AssessmentType.FINAL,
         CourseAssessment.CalculationType.INDIVIDUAL),
    ),
    Course.CourseType.LAB: (
        ("Evaluation 1", "25", CourseAssessment.AssessmentType.EVALUATION,
         CourseAssessment.CalculationType.INDIVIDUAL),
        ("Evaluation 2", "25", CourseAssessment.AssessmentType.EVALUATION,
         CourseAssessment.CalculationType.INDIVIDUAL),
        ("Attendance", "10", CourseAssessment.AssessmentType.ATTENDANCE,
         CourseAssessment.CalculationType.INDIVIDUAL),
        ("Lab Final", "40", CourseAssessment.AssessmentType.FINAL,
         CourseAssessment.CalculationType.INDIVIDUAL),
    ),
}


def export_courses(file_path=COURSES_FILE):
    courses = Course.objects.select_related("department", "year_semester").all()
    courses_data = [
        {
            "code": course.code,
            "title": course.title,
            "credit": str(course.credit),
            "department_id": course.department_id,
            "year_semester_id": course.year_semester_id,
            "course_type": course.course_type,
            "is_active": course.is_active,
        }
        for course in courses
    ]

    with Path(file_path).open("w", encoding="utf-8") as file:
        json.dump(courses_data, file, indent=4, ensure_ascii=False)

    print(f"Successfully exported {len(courses_data)} courses to {file_path}.")
    return len(courses_data)


def import_courses(file_path=COURSES_FILE):
    with Path(file_path).open("r", encoding="utf-8") as file:
        courses_data = json.load(file)

    created_count = 0
    skipped_count = 0

    with transaction.atomic():
        for data in courses_data:
            if Course.objects.filter(code=data["code"]).exists():
                skipped_count += 1
                continue

            department = Department.objects.get(pk=data["department_id"])
            year_semester = YearSemester.objects.get(pk=data["year_semester_id"])
            Course.objects.create(
                code=data["code"],
                title=data["title"],
                credit=data["credit"],
                department=department,
                year_semester=year_semester,
                course_type=data["course_type"],
                is_active=data["is_active"],
            )
            created_count += 1

    print(f"Created: {created_count}; skipped: {skipped_count}.")
    return created_count, skipped_count


def teacher_prefix(department):
    try:
        return TEACHER_PREFIXES[department.code]
    except KeyError:
        raise ValueError(
            f"No teacher prefix configured for department code {department.code}."
        ) from None


def _get_seed_password(password):
    return password or DEFAULT_SEED_PASSWORD


def _resolve_integer_input(value, label):
    if value is None:
        value = input(f"{label}: ").strip()
    try:
        return int(value)
    except (TypeError, ValueError):
        raise ValueError(f"{label} must be an integer.") from None


def seed_teachers(password=None, teachers_per_department=5):
    departments = list(Department.objects.order_by("code"))
    if not departments:
        raise RuntimeError("No departments exist; create departments before teachers.")
    if teachers_per_department < 1:
        raise ValueError("teachers_per_department must be at least 1.")

    prefixes = [teacher_prefix(department) for department in departments]
    if len(prefixes) != len(set(prefixes)):
        raise ValueError("Department teacher prefixes must be unique.")

    teacher_group, _ = Group.objects.get_or_create(name=Groups.TEACHER)
    created_count = 0

    with transaction.atomic():
        for department in departments:
            prefix = teacher_prefix(department)
            for number in range(1, teachers_per_department + 1):
                name = f"{prefix}teacher{number}"
                email = f"{name}@gmail.com"
                employee_id = f"{department.code}{number:02d}"
                user = User.objects.filter(email=email).first()

                if user:
                    teacher = Teacher.objects.filter(user=user).first()
                    if teacher and teacher.department_id == department.id:
                        user.groups.add(teacher_group)
                        continue
                    raise ValueError(
                        f"{email} already exists but is not assigned to "
                        f"{department.name}."
                    )

                if Teacher.objects.filter(employee_id=employee_id).exists():
                    raise ValueError(f"Employee ID {employee_id} is already in use.")

                user = User.objects.create_user(
                    name=name,
                    email=email,
                    password=_get_seed_password(password),
                    is_active=True,
                )
                user.groups.add(teacher_group)
                Teacher.objects.create(
                    user=user,
                    employee_id=employee_id,
                    department=department,
                )
                created_count += 1

    print(f"Created {created_count} teachers across {len(departments)} departments.")
    return created_count


def ensure_student_course_enrollments(student, session_courses):
    session_course_ids = [session_course.id for session_course in session_courses]
    existing_ids = set(
        StudentCourse.objects.filter(
            student=student,
            session_course_id__in=session_course_ids,
        ).values_list("session_course_id", flat=True)
    )
    missing_enrollments = [
        StudentCourse(student=student, session_course=session_course)
        for session_course in session_courses
        if session_course.id not in existing_ids
    ]
    StudentCourse.objects.bulk_create(missing_enrollments, ignore_conflicts=True)
    enrollment_count = StudentCourse.objects.filter(
        student=student,
        session_course_id__in=session_course_ids,
    ).count()
    if enrollment_count != len(session_courses):
        raise RuntimeError(
            f"Could not enroll {student.user.email} in every matching course."
        )
    return enrollment_count


def seed_student(
    session_no=None,
    department_id=None,
    year_semester_id=None,
    student_count=20,
    password=None,
):
    session_no = _resolve_integer_input(session_no, "Session number")
    department_id = _resolve_integer_input(department_id, "Department ID")
    year_semester_id = _resolve_integer_input(year_semester_id, "Year/semester ID")

    if student_count < 1:
        raise ValueError("student_count must be at least 1.")

    session = Session.objects.get(session_no=session_no)
    department = Department.objects.get(pk=department_id)
    year_semester = YearSemester.objects.get(pk=year_semester_id)
    session_courses = list(
        SessionCourse.objects.filter(
            session=session,
            course__department=department,
            course__year_semester=year_semester,
        )
    )
    if not session_courses:
        raise RuntimeError(
            "No session courses match the selected session, department, and year/semester."
        )

    prefix = STUDENT_PREFIXES.get(department.id)
    if prefix is None:
        raise ValueError(
            f"No student name prefix configured for department ID {department.id}."
        )

    approver = User.objects.filter(is_superuser=True).first()
    if approver is None:
        approver = User.objects.filter(groups__name=Groups.ADMIN).first()
    if approver is None:
        raise RuntimeError("Create an admin user before approving seeded students.")

    student_group, _ = Group.objects.get_or_create(name=Groups.STUDENT)
    created_count = 0
    skipped_count = 0
    enrollment_count = 0

    with transaction.atomic(), patch(
        "Management.services.student_services.Util.send_email"
    ):
        for number in range(1, student_count + 1):
            name = f"{prefix}stu{number}s{session.session_no}"
            email = f"{name}@gmail.com"
            user = User.objects.filter(email=email).first()

            if user:
                student = Student.objects.filter(user=user).first()
                if student is None:
                    raise ValueError(
                        f"{email} already exists without a student profile."
                    )
                if (
                    student.session_id != session.id
                    or student.department_id != department.id
                    or student.year_semester_id != year_semester.id
                ):
                    raise ValueError(
                        f"{email} already exists with different student enrollment details."
                    )

                if not user.is_active:
                    user.is_active = True
                    user.save(update_fields=["is_active"])
                user.groups.add(student_group)

                if student.approval_status != Student.ApprovalStatus.APPROVED:
                    StudentServices.approve_student(student, approved_by=approver)
                    created_count += 1
                elif not student.student_id:
                    student.student_id = StudentServices.generate_student_id(student)
                    student.save(update_fields=["student_id"])
                else:
                    skipped_count += 1
            else:
                user = User.objects.create_user(
                    name=name,
                    email=email,
                    password=_get_seed_password(password),
                    is_active=True,
                )
                user.groups.add(student_group)
                student = Student.objects.create(
                    user=user,
                    department=department,
                    session=session,
                    year_semester=year_semester,
                )
                StudentServices.approve_student(student, approved_by=approver)
                created_count += 1

            enrollment_count += ensure_student_course_enrollments(
                student, session_courses
            )

    print(
        f"Approved/created: {created_count}; already seeded: {skipped_count}; "
        f"course enrollments verified: {enrollment_count}."
    )
    return created_count, skipped_count, enrollment_count


def seed_course_assessments():
    created_count = 0
    existing_count = 0

    with transaction.atomic():
        session_courses = SessionCourse.objects.select_related("course").order_by("id")
        for session_course in session_courses:
            assessments = ASSESSMENTS_BY_COURSE_TYPE.get(
                session_course.course.course_type
            )
            if assessments is None:
                continue

            for display_order, (
                title,
                max_marks,
                assessment_type,
                calculation_type,
            ) in enumerate(assessments, start=1):
                _, created = CourseAssessment.objects.get_or_create(
                    session_course=session_course,
                    title=title,
                    defaults={
                        "max_marks": max_marks,
                        "assessment_type": assessment_type,
                        "calculation_type": calculation_type,
                        "display_order": display_order,
                    },
                )
                if created:
                    created_count += 1
                else:
                    existing_count += 1

    print(
        f"Created {created_count} assessments; "
        f"left {existing_count} existing assessments unchanged."
    )
    return created_count, existing_count


def assign_course_teachers(
    session_no=None,
    year_semester_id=None,
    department_id=None,
    course_teacher_name="admin",
    external_teacher_name="cseteacher1",
):
    session_no = _resolve_integer_input(session_no, "Session number")
    year_semester_id = _resolve_integer_input(year_semester_id, "Year/semester ID")
    department_id = _resolve_integer_input(department_id, "Department ID")

    session = Session.objects.filter(session_no=session_no).first()
    if session is None:
        raise ValueError(f"No session found with session number {session_no}.")

    year_semester = YearSemester.objects.filter(pk=year_semester_id).first()
    if year_semester is None:
        raise ValueError(f"No year/semester found with ID {year_semester_id}.")

    department = Department.objects.filter(pk=department_id).first()
    if department is None:
        raise ValueError(f"No department found with ID {department_id}.")

    def get_teacher(name, assignment_label):
        matching_teachers = list(
            Teacher.objects.select_related("user").filter(user__name=name)[:2]
        )
        if not matching_teachers:
            raise ValueError(
                f"No teacher profile found with name {name!r} "
                f"for {assignment_label}."
            )
        if len(matching_teachers) > 1:
            raise ValueError(
                f"Multiple teacher profiles found with name {name!r}; "
                "use unique teacher names."
            )
        return matching_teachers[0]

    course_teacher = get_teacher(course_teacher_name, "course teacher assignment")
    external_teacher = get_teacher(external_teacher_name, "external teacher assignment")
    if course_teacher.id == external_teacher.id:
        raise ValueError("Course teacher and external teacher must be different.")

    session_courses = list(
        SessionCourse.objects.filter(
            session=session,
            course__year_semester=year_semester,
            course__department=department,
        ).select_related("course")
    )
    if not session_courses:
        raise RuntimeError(
            f"No courses found for session {session_no} and "
            f"year/semester ID {year_semester_id} in department ID {department_id}."
        )

    assignments = (
        (course_teacher, SessionCourseTeacher.Type.COURSE_TEACHER),
        (external_teacher, SessionCourseTeacher.Type.EXTERNAL_TEACHER),
    )
    created_count = 0
    updated_count = 0
    existing_count = 0
    status_updated_count = 0

    with transaction.atomic():
        for session_course in session_courses:
            for teacher, assignment_type in assignments:
                assignment, created = SessionCourseTeacher.objects.get_or_create(
                    session_course=session_course,
                    teacher=teacher,
                    defaults={"type": assignment_type},
                )
                if created:
                    created_count += 1
                elif assignment.type != assignment_type:
                    assignment.type = assignment_type
                    assignment.save(update_fields=["type", "updated_at"])
                    updated_count += 1
                else:
                    existing_count += 1

            if session_course.status != SessionCourse.Status.RUNNING:
                session_course.status = SessionCourse.Status.RUNNING
                session_course.save(update_fields=["status", "updated_at"])
                status_updated_count += 1

    print(
        f"Assigned teachers to {len(session_courses)} courses; "
        f"created {created_count}, updated {updated_count}, "
        f"already correct {existing_count}; marked "
        f"{status_updated_count} session courses as running."
    )
    return created_count, updated_count, existing_count


def seed_routine(dept_id=None, session_no=None):
    dept_id = _resolve_integer_input(dept_id, "Department ID")
    session_no = _resolve_integer_input(session_no, "Session number")

    session = Session.objects.filter(session_no=session_no).first()
    if session is None:
        raise ValueError(f"No session found with session number {session_no}.")

    department = Department.objects.filter(pk=dept_id).first()
    if department is None:
        raise ValueError(f"No department found with ID {dept_id}.")

    session_courses = list(
        SessionCourse.objects.filter(
            session=session,
            course__department=department,
            status=SessionCourse.Status.RUNNING,
        )
        .select_related("course")
        .order_by("course__code")
    )
    if not session_courses:
        raise RuntimeError(
            f"No running courses found for session {session_no} "
            f"and department ID {dept_id}."
        )

    session_course_ids = [session_course.pk for session_course in session_courses]
    existing_routines = {}
    for routine in CourseRoutine.objects.filter(
        session_course_id__in=session_course_ids
    ):
        existing_routines.setdefault(routine.session_course_id, []).append(routine)

    created_count = 0
    updated_count = 0
    skipped_count = 0
    with transaction.atomic():
        for index, session_course in enumerate(session_courses):
            day_index = index % len(ROUTINE_DAYS)
            period_index = (
                index // len(ROUTINE_DAYS)
            ) % len(ROUTINE_START_TIMES)
            day = ROUTINE_DAYS[day_index]
            start_time = ROUTINE_START_TIMES[period_index]
            routines = existing_routines.get(session_course.pk, [])

            if not routines:
                CourseRoutine.objects.create(
                    session_course=session_course,
                    day_of_week=day,
                    start_time=start_time,
                    duration_minutes=80,
                    room="R-101",
                )
                created_count += 1
                continue

            old_day_index, old_period_index = divmod(
                index, len(ROUTINE_START_TIMES)
            )
            routine_matches_previous_seed = (
                len(routines) == 1
                and routines[0].day_of_week
                == ROUTINE_DAYS[old_day_index % len(ROUTINE_DAYS)]
                and routines[0].start_time == ROUTINE_START_TIMES[old_period_index]
                and routines[0].duration_minutes == 80
                and routines[0].room == "R-101"
            )
            if routine_matches_previous_seed and (
                routines[0].day_of_week != day or routines[0].start_time != start_time
            ):
                routines[0].day_of_week = day
                routines[0].start_time = start_time
                routines[0].save(update_fields=["day_of_week", "start_time", "updated_at"])
                updated_count += 1
            else:
                skipped_count += 1

    print(
        f"Created {created_count} and updated {updated_count} routine entries; "
        f"left {skipped_count} courses with existing routines unchanged."
    )
    return created_count, updated_count, skipped_count


def seed_student_marks(session_no=None, dept_id=None, year_sem_id=None):
    session_no = _resolve_integer_input(session_no, "Session number")
    dept_id = _resolve_integer_input(dept_id, "Department ID")
    year_sem_id = _resolve_integer_input(year_sem_id, "Year/semester ID")

    session = Session.objects.filter(session_no=session_no).first()
    if session is None:
        raise ValueError(f"No session found with session number {session_no}.")

    department = Department.objects.filter(pk=dept_id).first()
    if department is None:
        raise ValueError(f"No department found with ID {dept_id}.")

    year_semester = YearSemester.objects.filter(pk=year_sem_id).first()
    if year_semester is None:
        raise ValueError(f"No year/semester found with ID {year_sem_id}.")

    session_courses = list(
        SessionCourse.objects.filter(
            session=session,
            course__department=department,
            course__year_semester=year_semester,
        )
        .select_related("course")
        .prefetch_related(
            "student_courses",
            "assessments",
            "teacher_assignments__teacher__user",
        )
    )
    if not session_courses:
        raise RuntimeError(
            f"No courses found for session {session_no}, department ID {dept_id}, "
            f"and year/semester ID {year_sem_id}."
        )

    plans = []
    for session_course in session_courses:
        student_courses = list(session_course.student_courses.all())
        assessments = list(session_course.assessments.all())
        assignments = list(session_course.teacher_assignments.all())
        course_teachers = [
            assignment
            for assignment in assignments
            if assignment.type == SessionCourseTeacher.Type.COURSE_TEACHER
        ]
        external_teachers = [
            assignment
            for assignment in assignments
            if assignment.type == SessionCourseTeacher.Type.EXTERNAL_TEACHER
        ]

        if not student_courses:
            raise RuntimeError(
                f"No student enrollments found for {session_course.course.code}."
            )
        if not assessments:
            raise RuntimeError(
                f"No assessments found for {session_course.course.code}; "
                "seed course assessments first."
            )
        if not any(
            assessment.assessment_type == CourseAssessment.AssessmentType.FINAL
            for assessment in assessments
        ):
            raise RuntimeError(
                f"No final assessment found for {session_course.course.code}."
            )
        if not course_teachers or not external_teachers:
            raise RuntimeError(
                f"{session_course.course.code} must have both a course teacher "
                "and an external teacher assigned."
            )

        plans.append(
            (
                session_course,
                student_courses,
                assessments,
                assignments,
                course_teachers,
                external_teachers,
            )
        )

    marks_saved = 0
    teacher_results_submitted = 0
    course_results_published = 0

    with transaction.atomic():
        for (
            session_course,
            student_courses,
            assessments,
            assignments,
            course_teachers,
            external_teachers,
        ) in plans:
            for assessment in assessments:
                teachers = course_teachers
                if assessment.assessment_type == CourseAssessment.AssessmentType.FINAL:
                    teachers = course_teachers + external_teachers

                for assignment in teachers:
                    max_marks_in_cents = int(assessment.max_marks * 100)
                    marks_data = [
                        {
                            "student_course": student_course.id,
                            "marks": Decimal(
                                random.randint(0, max_marks_in_cents)
                            ) / Decimal("100"),
                        }
                        for student_course in student_courses
                    ]
                    Marks_Attendance_Services.save_marks(
                        assessment=assessment,
                        marks_data=marks_data,
                        teacher=assignment.teacher,
                        entered_by=assignment.teacher.user,
                    )
                    marks_saved += len(marks_data)

            for assignment in assignments:
                assignment.result_published = True
                assignment.save(update_fields=["result_published"])
                teacher_results_submitted += 1

            if assignments and all(
                assignment.result_published for assignment in assignments
            ):
                session_course.publish_course_result = True
                session_course.status = SessionCourse.Status.COMPLETED
                session_course.save(
                    update_fields=["publish_course_result", "status", "updated_at"]
                )
                course_results_published += 1

    print(
        f"Saved/updated {marks_saved} random student marks and submitted "
        f"{teacher_results_submitted} teacher results across {len(session_courses)} "
        f"courses; published {course_results_published} course results."
    )
    return marks_saved


def main():
    actions = {
        "1": ("Export courses", export_courses),
        "2": ("Import courses", import_courses),
        "3": ("Seed teachers", seed_teachers),
        "4": ("Seed students", seed_student),
        "5": ("Seed course assessments", seed_course_assessments),
        "6": ("Assign course teachers", assign_course_teachers),
        "7": ("Seed student marks", seed_student_marks),
        "8": ("Seed course routine", seed_routine),
    }

    print("Choose a function to run:")
    for option, (label, _) in actions.items():
        print(f"{option}. {label}")
    print("0. Exit")

    choice = input("Enter your choice: ").strip()
    if choice == "0":
        return
    if choice not in actions:
        raise ValueError(f"Invalid choice: {choice}")

    label, action = actions[choice]
    print(f"Running {label.lower()}...")
    action()


if __name__ == "__main__":
    main()
