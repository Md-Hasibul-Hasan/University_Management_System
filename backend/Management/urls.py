from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import *
from .views.chat_views import (
    ChatContactsView,
    ChatConversationsView,
    ChatConversationAttachmentsView,
    ChatConversationBlockView,
    ChatConversationDetailView,
    ChatMarkReadView,
    ChatMessageDetailView,
    ChatMessageListCreateView,
    ChatUnreadCountView,
)
from .views.routine_views import CourseRoutineStatusView, CourseRoutineViewSet

router = DefaultRouter()

# router.register(r"permissions", views.PermissionViewSet, basename="permission")
# router.register(r"groups", views.GroupViewSet, basename="group")
# router.register(r"user-access", views.UserGroupPermissionViewSet, basename="user-access")


# Master Data done
router.register("faculties", FacultyViewSet, basename="faculty")
router.register("departments", DepartmentViewSet, basename="department")
router.register("sessions", SessionViewSet, basename="session")
router.register("year-semesters", YearSemesterViewSet, basename="year-semester")


# Course done
router.register("course", CourseViewSet, basename="course")
router.register("session-course",SessionCourseViewSet,basename="session-course")
router.register("session-course-teacher",SessionCourseTeacherViewSet,basename="session-course-teacher")
router.register("course-routines", CourseRoutineViewSet, basename="course-routine")
router.register("course-assessments",CourseAssessmentViewSet,basename="course-assessment")

# Course Content
router.register("course-material",CourseMaterialViewSet,basename="course-material")
router.register("course-announcement",CourseAnnouncementViewSet,basename="course-announcement")
router.register("course-assignment",AssignmentViewSet,basename="course-assignment")
router.register("course-assignment-submission",AssignmentSubmissionViewSet,basename="course-assignment-submission")

# Notification
router.register("notifications",NotificationViewSet,basename="notification")

# Newsfeed
router.register("newsfeed/comments",NewsfeedCommentViewSet,basename="newsfeed-comment")
router.register("newsfeed",NewsfeedViewSet,basename="newsfeed")

# Complain Box
router.register("complainbox",ComplainBoxViewSet,basename="complainbox")

# Dashboard Reminders (/api/reminders/)
router.register("reminders", DashboardReminderViewSet, basename="reminder")


urlpatterns = [

    path("chat/contacts/", ChatContactsView.as_view(), name="chat-contacts"),
    path("chat/conversations/", ChatConversationsView.as_view(), name="chat-conversations"),
    path(
        "chat/conversations/<int:conversation_id>/",
        ChatConversationDetailView.as_view(),
        name="chat-conversation-detail",
    ),
    path(
        "chat/conversations/<int:conversation_id>/block/",
        ChatConversationBlockView.as_view(),
        name="chat-conversation-block",
    ),
    path(
        "chat/conversations/<int:conversation_id>/messages/",
        ChatMessageListCreateView.as_view(),
        name="chat-messages",
    ),
    path(
        "chat/conversations/<int:conversation_id>/attachments/",
        ChatConversationAttachmentsView.as_view(),
        name="chat-attachments",
    ),
    path(
        "chat/conversations/<int:conversation_id>/read/",
        ChatMarkReadView.as_view(),
        name="chat-mark-read",
    ),
    path("chat/messages/<int:message_id>/", ChatMessageDetailView.as_view(), name="chat-message-detail"),
    path("chat/unread-count/", ChatUnreadCountView.as_view(), name="chat-unread-count"),

    # auth done
    path('login/', LoginView.as_view(), name="login"),
    path('refresh-token/', RefreshTokenView.as_view(), name="refresh-token" ),
    path("change-password/",ChangePasswordView.as_view(),name="change-password"),
    path("forgot-password/", ForgotPasswordView.as_view(), name="forgot-password"),
    path("reset-password/", ResetPasswordView.as_view(),name="reset-password"),
    path('change-email/', ChangeEmailView.as_view(), name="change-email"),
    path('verify-change-email/', VerifyChangeEmailView.as_view(), name="verify-change-email"),


    # Teacher done
    path('teacher/invitation/', TeacherInvitationView.as_view(), name="teacher-invitation"),
    path("teacher/register/<uuid:token>/", TeacherRegisterView.as_view(), name="teacher-register" ),
    path("teacher/invitation/<uuid:token>/", TeacherInvitationDetailView.as_view(), name="teacher-invitation-detail"),
    path("teacher/", TeacherListView.as_view(), name="teacher"),
    path("teacher/<int:pk>/", TeacherDetailView.as_view(), name="teacher"),

    #Student done
    path("student/register/", StudentRegisterView.as_view(), name="student-register"),
    path("verify-email-link/<uid>/<token>/", VerifyEmailByLinkView.as_view(), name="verify-email-link"),
    path("verify-email-otp/", VerifyEmailByOTPView.as_view(), name="verify-email-otp"),
    path("resend-verification-email/", ResendVerificationEmailView.as_view(), name="resend-verification-email"),
    path("student/", StudentListView.as_view(), name="student"),
    path("student-progression/students/", StudentProgressionListView.as_view(), name="student-progression-students"),
    path("student/<int:pk>/", StudentDetailView.as_view(), name="student"),
    path("student/<int:pk>/generate-student-id/",GenerateStudentIdView.as_view(),name="generate-student-id",),
    path("student/<int:pk>/approve/",StudentApproveView.as_view(),name="student-approve",),
    path("student/<int:pk>/reject/",StudentRejectView.as_view(),name="student-reject",),


    #profile done
    path('profile/', ProfileView.as_view(), name="profile"),

    path(
        "course-routine-status/",
        CourseRoutineStatusView.as_view(),
        name="course-routine-status",
    ),
    path("", include(router.urls)),


    # Student-Course done
    path("student-courses/", StudentCourseListView.as_view(), name="student-courses"),
    path("student-courses/<int:pk>/", StudentCourseDetailView.as_view(), name="student-courses"),



    # Marks & Attendance by teacher
    path("assessments/<int:assessment_id>/marks/",AssessmentMarksView.as_view(),name="assessment-marks",),
    path("session-courses/<int:session_course_id>/attendance/",AttendanceSessionView.as_view(),name="attendance-session",),
    path("attendance-sessions/<int:attendance_session_id>/records/",AttendanceRecordView.as_view(),name="attendance-records",),

    # Result 
    # path('results/department-semester/status/', DepartmentSemesterResultStatusView.as_view(), name="department-semester-result-status"),
    path('results/department-semester/publishable/', AllPublishableSemesterResultsView.as_view(), name="all-publishable-semester-results"), 
    path('results/department-semester/calculate/', DepartmentSemesterResultCalculateView.as_view(), name="department-semester-result-calculate"),
    path('results/department-semester/publish/', DepartmentSemesterResultPublishView.as_view(), name="department-semester-result-publish"),
    path('results/my-semester/', MySemesterResultView.as_view(), name="my-semester-result"),
    path('results/my-cgpa/', MyCgpaView.as_view(), name="my-cgpa"),
    # path('results/session-course/<int:session_course_id>/', SessionCourseResultsView.as_view(), name="session-course-results"),
    path('student-progression/promote/', StudentProgressionPromoteView.as_view(), name="student-progression-promote"),
    path('student-progression/demote/', StudentProgressionDemoteView.as_view(), name="student-progression-demote"),



]

