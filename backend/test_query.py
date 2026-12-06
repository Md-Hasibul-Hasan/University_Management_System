import json
import os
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
    Department,
    Groups,
    Session,
    SessionCourse,
    Student,
    StudentCourse,
    Teacher,
    User,
    YearSemester,
)
from Management.services.student_services import StudentServices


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
    session_no=1,
    department_id=2,
    year_semester_id=1,
    student_count=20,
    password=None,
):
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


def main():
    actions = {
        "1": ("Export courses", export_courses),
        "2": ("Import courses", import_courses),
        "3": ("Seed teachers", seed_teachers),
        "4": ("Seed students", seed_student),
        "5": ("Seed course assessments", seed_course_assessments),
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

