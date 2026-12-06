from .auth_views import LoginView, RefreshTokenView, ChangePasswordView, ForgotPasswordView, ResetPasswordView, ChangeEmailView, VerifyChangeEmailView
from .student_views import StudentRegisterView, VerifyEmailByLinkView, VerifyEmailByOTPView, ResendVerificationEmailView, StudentListView, StudentProgressionListView, StudentDetailView, GenerateStudentIdView, StudentApproveView, StudentRejectView
from .teacher_views import TeacherInvitationView, TeacherRegisterView, TeacherInvitationDetailView, TeacherListView, TeacherDetailView
from .master_data_views import FacultyViewSet, DepartmentViewSet, SessionViewSet, YearSemesterViewSet
from .profile_views import ProfileView
from .course_views import CourseViewSet, CourseAssessmentViewSet, SessionCourseViewSet, SessionCourseTeacherViewSet, StudentCourseListView, StudentCourseDetailView
from .marks_attendance_views import AssessmentMarksView, AttendanceSessionView, AttendanceRecordView
from .course_content_views import CourseMaterialViewSet, CourseAnnouncementViewSet, AssignmentViewSet, AssignmentSubmissionViewSet
from .features_views import NotificationViewSet, NewsfeedViewSet, NewsfeedCommentViewSet, ComplainBoxViewSet, DashboardReminderViewSet
from .result_views import (
    DepartmentSemesterResultCalculateView,
    DepartmentSemesterResultPublishView,
    AllPublishableSemesterResultsView,
    MySemesterResultView,
    MyCgpaView,
    StudentProgressionPromoteView,
    StudentProgressionDemoteView,
)
from .routine_views import CourseRoutineViewSet
