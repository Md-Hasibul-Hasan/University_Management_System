import { baseApi } from "../../baseApi";
import { ALL_PAGES_PAGE_SIZE, fetchAllPages } from "../../fetchAllPages";

const buildDepartmentUrl = ({
	search = "",
	ordering = "-created_at",
	page = 1,
	records = 5,
} = {}) => {
	const params = new URLSearchParams();
	if (search) params.set("search", search);
	if (ordering) params.set("ordering", ordering);
	if (page) params.set("page", page);
	if (records) params.set("records", records);
	const query = params.toString();
	return `api/departments/${query ? `?${query}` : ""}`;
};

const buildSessionUrl = ({
	search = "",
	ordering = "-session_no",
	page = 1,
	records = 5,
} = {}) => {
	const params = new URLSearchParams();
	if (search) params.set("search", search);
	if (ordering) params.set("ordering", ordering);
	if (page) params.set("page", page);
	if (records) params.set("records", records);
	const query = params.toString();
	return `api/sessions/${query ? `?${query}` : ""}`;
};

export const academicsApi = baseApi.injectEndpoints({
	endpoints: (builder) => ({
        
		getFaculties: builder.query({
			query: ({ search = "", ordering = "-created_at", page = 1, records = 5 } = {}) => {
				const params = new URLSearchParams();

				if (search) params.set("search", search);
				if (ordering) params.set("ordering", ordering);
				if (page) params.set("page", page);
				if (records) params.set("records", records);

				const query = params.toString();

				return {
					url: `api/faculties/${query ? `?${query}` : ""}`,
					method: "GET",
				};
			},
		}),

		getFaculty: builder.query({
			query: (id) => ({
				url: `api/faculties/${id}/`,
				method: "GET",
			}),
		}),

		createFaculty: builder.mutation({
			query: (body) => ({
				url: "api/faculties/",
				method: "POST",
				body,
			}),
		}),

		updateFaculty: builder.mutation({
			query: ({ id, ...body }) => ({
				url: `api/faculties/${id}/`,
				method: "PATCH",
				body,
			}),
		}),

		deleteFaculty: builder.mutation({
			query: (id) => ({
				url: `api/faculties/${id}/`,
				method: "DELETE",
			}),
		}),

		getDepartments: builder.query({
			query: (args = {}) => ({
				url: buildDepartmentUrl(args),
				method: "GET",
			}),
		}),

		getAllDepartments: builder.query({
			queryFn: (args = {}, _queryApi, _extraOptions, fetchWithBQ) =>
				fetchAllPages(
					fetchWithBQ,
					(page) =>
						buildDepartmentUrl({
							...args,
							page,
							records: ALL_PAGES_PAGE_SIZE,
						}),
					"department"
				),
		}),

		getDepartment: builder.query({
			query: (id) => ({
				url: `api/departments/${id}/`,
				method: "GET",
			}),
		}),

		createDepartment: builder.mutation({
			query: (body) => ({
				url: "api/departments/",
				method: "POST",
				body,
			}),
		}),

		updateDepartment: builder.mutation({
			query: ({ id, ...body }) => ({
				url: `api/departments/${id}/`,
				method: "PATCH",
				body,
			}),
		}),

		deleteDepartment: builder.mutation({
			query: (id) => ({
				url: `api/departments/${id}/`,
				method: "DELETE",
			}),
		}),

		getSessions: builder.query({
			query: (args = {}) => ({
				url: buildSessionUrl(args),
				method: "GET",
			}),
		}),

		getAllSessions: builder.query({
			queryFn: (args = {}, _queryApi, _extraOptions, fetchWithBQ) =>
				fetchAllPages(
					fetchWithBQ,
					(page) =>
						buildSessionUrl({
							...args,
							page,
							records: ALL_PAGES_PAGE_SIZE,
						}),
					"session"
				),
		}),

		getSession: builder.query({
			query: (id) => ({
				url: `api/sessions/${id}/`,
				method: "GET",
			}),
		}),

		createSession: builder.mutation({
			query: (body) => ({
				url: "api/sessions/",
				method: "POST",
				body,
			}),
		}),

		updateSession: builder.mutation({
			query: ({ id, ...body }) => ({
				url: `api/sessions/${id}/`,
				method: "PATCH",
				body,
			}),
		}),

		deleteSession: builder.mutation({
			query: (id) => ({
				url: `api/sessions/${id}/`,
				method: "DELETE",
			}),
		}),

		getYearSemesters: builder.query({
			query: ({ search = "", ordering = "year", page = 1, records = 5 } = {}) => {
				const params = new URLSearchParams();

				if (search) params.set("search", search);
				if (ordering) params.set("ordering", ordering);
				if (page) params.set("page", page);
				if (records) params.set("records", records);

				const query = params.toString();

				return {
					url: `api/year-semesters/${query ? `?${query}` : ""}`,
					method: "GET",
				};
			},
		}),

		getYearSemester: builder.query({
			query: (id) => ({
				url: `api/year-semesters/${id}/`,
				method: "GET",
			}),
		}),

		createYearSemester: builder.mutation({
			query: (body) => ({
				url: "api/year-semesters/",
				method: "POST",
				body,
			}),
		}),

		updateYearSemester: builder.mutation({
			query: ({ id, ...body }) => ({
				url: `api/year-semesters/${id}/`,
				method: "PATCH",
				body,
			}),
		}),

		deleteYearSemester: builder.mutation({
			query: (id) => ({
				url: `api/year-semesters/${id}/`,
				method: "DELETE",
			}),
		}),

	}),
});

export const {
	useGetFacultiesQuery,
	useGetFacultyQuery,
	useCreateFacultyMutation,
	useUpdateFacultyMutation,
	useDeleteFacultyMutation,
	useGetDepartmentsQuery,
	useGetAllDepartmentsQuery,
	useGetDepartmentQuery,
	useCreateDepartmentMutation,
	useUpdateDepartmentMutation,
	useDeleteDepartmentMutation,
	useGetSessionsQuery,
	useGetAllSessionsQuery,
	useGetSessionQuery,
	useCreateSessionMutation,
	useUpdateSessionMutation,
	useDeleteSessionMutation,
	useGetYearSemestersQuery,
	useGetYearSemesterQuery,
	useCreateYearSemesterMutation,
	useUpdateYearSemesterMutation,
	useDeleteYearSemesterMutation,
} = academicsApi;
