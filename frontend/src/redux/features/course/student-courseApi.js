import { baseApi } from "../../baseApi";
import { ALL_PAGES_PAGE_SIZE, fetchAllPages } from "../../fetchAllPages";

const buildStudentCoursesUrl = ({
  search = "",
  session_course: sessionCourse = "",
  "session_course__session": session = "",
  "session_course__course__department": department = "",
  "session_course__course__year_semester": yearSemester = "",
  ordering = "-created_at",
  page = 1,
  records = 5,
} = {}) => {
  const params = new URLSearchParams();

  if (search) params.set("search", search);
  if (sessionCourse) params.set("session_course", sessionCourse);
  if (session) params.set("session_course__session", session);
  if (department) params.set("session_course__course__department", department);
  if (yearSemester) params.set("session_course__course__year_semester", yearSemester);
  if (ordering) params.set("ordering", ordering);
  if (page) params.set("page", page);
  if (records) params.set("records", records);

  const query = params.toString();
  return `api/student-courses/${query ? `?${query}` : ""}`;
};

export const studentCourseApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getStudentCourses: builder.query({
      query: (args = {}) => ({
        url: buildStudentCoursesUrl(args),
        method: "GET",
      }),
    }),

    getAllStudentCourses: builder.query({
      queryFn: (args = {}, _queryApi, _extraOptions, fetchWithBQ) =>
        fetchAllPages(
          fetchWithBQ,
          (page) =>
            buildStudentCoursesUrl({
              ...args,
              page,
              records: ALL_PAGES_PAGE_SIZE,
            }),
          "student-course"
        ),
    }),

    getStudentCourse: builder.query({
      query: (id) => ({
        url: `api/student-courses/${id}/`,
        method: "GET",
      }),
    }),
  }),
});

export const {
  useGetStudentCoursesQuery,
  useGetAllStudentCoursesQuery,
  useGetStudentCourseQuery,
} = studentCourseApi;


