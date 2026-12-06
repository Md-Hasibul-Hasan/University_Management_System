import { baseApi } from "../../baseApi";
import { ALL_PAGES_PAGE_SIZE, fetchAllPages } from "../../fetchAllPages";

const buildCourseRoutinesUrl = ({
  department = "",
  session = "",
  page = 1,
  records = 5,
} = {}) => {
  const params = new URLSearchParams();
  if (department) params.set("department", department);
  if (session) params.set("session", session);
  if (page) params.set("page", page);
  if (records) params.set("records", records);
  const query = params.toString();
  return `api/course-routines/${query ? `?${query}` : ""}`;
};

export const routineApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCourseRoutineStatus: builder.query({
      query: ({ department, session }) => {
        const params = new URLSearchParams({ department, session });
        return {
          url: `api/course-routine-status/?${params.toString()}`,
          method: "GET",
        };
      },
      providesTags: ["Routine"],
    }),
    updateCourseRoutineStatus: builder.mutation({
      query: ({ department, session, is_active }) => {
        const params = new URLSearchParams({ department, session });
        return {
          url: `api/course-routine-status/?${params.toString()}`,
          method: "PATCH",
          body: { is_active },
        };
      },
      invalidatesTags: ["Routine"],
    }),
    getCourseRoutines: builder.query({
      query: (args = {}) => ({
        url: buildCourseRoutinesUrl(args),
        method: "GET",
      }),
      providesTags: ["Routine"],
    }),
    getAllCourseRoutines: builder.query({
      queryFn: (args = {}, _queryApi, _extraOptions, fetchWithBQ) =>
        fetchAllPages(
          fetchWithBQ,
          (page) =>
            buildCourseRoutinesUrl({
              ...args,
              page,
              records: ALL_PAGES_PAGE_SIZE,
            }),
          "course-routine"
        ),
      providesTags: ["Routine"],
    }),
    createCourseRoutine: builder.mutation({
      query: (body) => ({
        url: "api/course-routines/",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Routine"],
    }),
    updateCourseRoutine: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `api/course-routines/${id}/`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["Routine"],
    }),
    deleteCourseRoutine: builder.mutation({
      query: (id) => ({
        url: `api/course-routines/${id}/`,
        method: "DELETE",
      }),
      invalidatesTags: ["Routine"],
    }),
  }),
});

export const {
  useGetCourseRoutineStatusQuery,
  useUpdateCourseRoutineStatusMutation,
  useGetCourseRoutinesQuery,
  useGetAllCourseRoutinesQuery,
  useCreateCourseRoutineMutation,
  useUpdateCourseRoutineMutation,
  useDeleteCourseRoutineMutation,
} = routineApi;
