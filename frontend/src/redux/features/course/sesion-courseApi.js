import { baseApi } from "../../baseApi";
import { ALL_PAGES_PAGE_SIZE, fetchAllPages } from "../../fetchAllPages";

const buildSessionCoursesUrl = ({
  search = "",
  session = "",
  "course__department": department = "",
  "course__year_semester": yearSemester = "",
  status = "",
  ordering = "-created_at",
  page = 1,
  records = 5,
} = {}) => {
  const params = new URLSearchParams();

  if (search) params.set("search", search);
  if (session) params.set("session", session);
  if (department) params.set("course__department", department);
  if (yearSemester) params.set("course__year_semester", yearSemester);
  if (status) params.set("status", status);
  if (ordering) params.set("ordering", ordering);
  if (page) params.set("page", page);
  if (records) params.set("records", records);

  const query = params.toString();
  return `api/session-course/${query ? `?${query}` : ""}`;
};

export const sessionCourseApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getSessionCourses: builder.query({
      query: (args = {}) => ({
        url: buildSessionCoursesUrl(args),
        method: "GET",
      }),
    }),

    getAllSessionCourses: builder.query({
      queryFn: (args = {}, _queryApi, _extraOptions, fetchWithBQ) =>
        fetchAllPages(
          fetchWithBQ,
          (page) =>
            buildSessionCoursesUrl({
              ...args,
              page,
              records: ALL_PAGES_PAGE_SIZE,
            }),
          "session-course"
        ),
    }),

    getSessionCourse: builder.query({
      query: (id) => ({
        url: `api/session-course/${id}/`,
        method: "GET",
      }),
    }),

    createSessionCourse: builder.mutation({
      query: (body) => ({
        url: "api/session-course/",
        method: "POST",
        body,
      }),
    }),

    updateSessionCourse: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `api/session-course/${id}/`,
        method: "PUT",
        body,
      }),
    }),

    partialUpdateSessionCourse: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `api/session-course/${id}/`,
        method: "PATCH",
        body,
      }),
    }),

    deleteSessionCourse: builder.mutation({
      query: (id) => ({
        url: `api/session-course/${id}/`,
        method: "DELETE",
      }),
    }),
  }),
});

export const {
  useGetSessionCoursesQuery,
  useGetAllSessionCoursesQuery,
  useGetSessionCourseQuery,
  useCreateSessionCourseMutation,
  useUpdateSessionCourseMutation,
  usePartialUpdateSessionCourseMutation,
  useDeleteSessionCourseMutation,
} = sessionCourseApi;