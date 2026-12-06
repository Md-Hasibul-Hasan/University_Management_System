"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CheckCircle2, ChevronDown, Plus, Save, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import DataTableToolbar from "@/components/table/DataTableToolbar";
import DataTablePagination from "@/components/table/DataTablePagination";
import {
  useCreateCourseMutation,
  useDeleteCourseMutation,
  useGetCoursesQuery,
  useUpdateCourseMutation,
} from "@/redux/features/course/courseApi";
import {
  useGetDepartmentsQuery,
  useGetYearSemestersQuery,
} from "@/redux/features/academics/academicsApi";

const normalizeList = (response) => {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data?.results)) return response.data.results;
  if (Array.isArray(response?.results)) return response.results;
  if (Array.isArray(response?.data?.data?.results)) return response.data.data.results;
  if (Array.isArray(response?.data)) return response.data;
  return [];
};

const capitalize = (value) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : "-";

const ordinalToNumber = (value) => {
  const map = {
    first: 1, second: 2, third: 3, fourth: 4,
    fifth: 5, sixth: 6, seventh: 7, eighth: 8,
  };
  return map[String(value || "").toLowerCase()] ?? value;
};

function CourseSelect({ value, onChange, placeholder, options, disabled = false }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const selected = options.find((option) => String(option.value) === String(value));

  useEffect(() => {
    if (!open) return undefined;
    const closeMenu = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", closeMenu);
    return () => document.removeEventListener("mousedown", closeMenu);
  }, [open]);

  return (
    <div ref={menuRef} className="relative">
      <button type="button" disabled={disabled} onClick={() => setOpen((isOpen) => !isOpen)} onKeyDown={(event) => event.key === "Escape" && setOpen(false)} aria-haspopup="listbox" aria-expanded={open} className={`flex h-10 w-full items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 text-left text-sm outline-none transition-colors focus:border-ring focus:ring-4 focus:ring-ring/20 dark:border-input dark:bg-card ${selected ? "text-foreground" : "text-muted-foreground"} disabled:cursor-not-allowed disabled:opacity-60`}>
        <span className="min-w-0 truncate">{disabled && !selected ? "Loading..." : selected?.label || placeholder}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg">
        {options.map((option) => <button key={option.value} type="button" role="option" aria-selected={String(option.value) === String(value)} onClick={() => { onChange(String(option.value)); setOpen(false); }} className="w-full rounded-md px-3 py-2 text-left text-sm wrap-break-word hover:bg-accent hover:text-accent-foreground">{option.label}</button>)}
      </div>}
    </div>
  );
}

export default function Page() {
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [yearSemester, setYearSemester] = useState("");
  const [ordering, setOrdering] = useState("-created_at");
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState(5);
  const updateSearch = (value) => {
    setSearch(value);
    setPage(1);
  };
  const updateDepartment = (value) => {
    setDepartment(value);
    setPage(1);
  };
  const updateYearSemester = (value) => {
    setYearSemester(value);
    setPage(1);
  };
  const updateOrdering = (value) => {
    setOrdering(value);
    setPage(1);
  };
  const updateRecords = (value) => {
    setRecords(value);
    setPage(1);
  };
  const [form, setForm] = useState({
    id: null,
    code: "",
    title: "",
    credit: "",
    department: "",
    year_semester: "",
    course_type: "theory",
    is_active: true,
  });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const {
    data: coursesResponse,
    isLoading,
    isFetching,
    refetch,
  } = useGetCoursesQuery({ search, department, year_semester: yearSemester, ordering, page, records });

  const { data: departmentsResponse, isLoading: isLoadingDepartments } =
    useGetDepartmentsQuery({ ordering: "name", page: 1, records: 10 });
  const { data: yearSemestersResponse, isLoading: isLoadingYearSemesters } =
    useGetYearSemestersQuery({ ordering: "created_at", page: 1, records: 10 });

  const [createCourse, { isLoading: isCreating }] = useCreateCourseMutation();
  const [updateCourse, { isLoading: isUpdating }] = useUpdateCourseMutation();
  const [deleteCourse, { isLoading: isDeleting }] = useDeleteCourseMutation();

  const courses = useMemo(() => normalizeList(coursesResponse), [coursesResponse]);
  const departments = useMemo(() => normalizeList(departmentsResponse), [departmentsResponse]);
  const yearSemesters = useMemo(() => normalizeList(yearSemestersResponse), [yearSemestersResponse]);

  const count = coursesResponse?.data?.count ?? coursesResponse?.count ?? courses.length;
  const totalPages = Math.ceil(count / records);
  const submitting = isCreating || isUpdating;

  useEffect(() => {
    if (!message && !error) return;

    const timer = setTimeout(() => {
      setMessage("");
      setError("");
    }, 5000);

    return () => clearTimeout(timer);
  }, [message, error]);

  const resetForm = () => {
    setForm({
      id: null,
      code: "",
      title: "",
      credit: "",
      department: "",
      year_semester: "",
      course_type: "theory",
      is_active: true,
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage("");
    setError("");

    try {
      const payload = {
        code: form.code.trim(),
        title: form.title.trim(),
        credit: Number(form.credit),
        department: Number(form.department),
        year_semester: Number(form.year_semester),
        course_type: form.course_type,
        is_active: form.is_active,
      };

      if (form.id) {
        await updateCourse({ id: form.id, ...payload }).unwrap();
        setMessage("Course updated successfully.");
      } else {
        await createCourse(payload).unwrap();
        setMessage("Course created successfully.");
      }

      resetForm();
      await refetch();
    } catch (requestError) {
      const responseError = requestError?.data;
      const firstFieldError = responseError
        ? Object.values(responseError).flat().find(Boolean)
        : "";

      setError( responseError?.message ||firstFieldError || responseError?.detail || "Failed to save course.");
    }
  };

  const handleEdit = (item) => {
    setMessage("");
    setError("");
    setForm({
      id: item.id,
      code: item.code || "",
      title: item.title || "",
      credit: item.credit ?? "",
      department: String(item.department ?? ""),
      year_semester: String(item.year_semester ?? ""),
      course_type: item.course_type || "theory",
      is_active: item.is_active ?? true,
    });
  };

  const handleDelete = async (item) => {
    const confirmed = window.confirm(`Delete course "${item.title}"? This cannot be undone.`);
    if (!confirmed) return;

    setMessage("");
    setError("");

    try {
      await deleteCourse(item.id).unwrap();
      if (form.id === item.id) resetForm();
      setMessage("Course deleted successfully.");
      await refetch();
    } catch (requestError) {
      const responseError = requestError?.data;
      const firstFieldError = responseError
        ? Object.values(responseError).flat().find(Boolean)
        : "";

      setError(responseError?.message || firstFieldError || responseError?.detail || "Failed to delete course.");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground">Course Management</h1>
          <p className="mt-1 text-muted-foreground">Create, update and manage courses.</p>
        </div>

        {message && (
          <div className="mb-6 flex items-center gap-2 rounded-lg border bg-muted px-4 py-3 text-sm">
            <CheckCircle2 className="h-4 w-4" />
            {message}
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="mb-6">
                <h2 className="text-xl font-semibold text-foreground">
                  {form.id ? "Update Course" : "Add Course"}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {form.id ? "Modify selected course." : "Create a new course."}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">Code</label>
                  <Input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value }))}
                    placeholder="CSE101"
                    className="w-full"
                    required
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">Title</label>
                  <Input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="Data Structures"
                    className="w-full"
                    required
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">Credit</label>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    value={form.credit}
                    onChange={(e) => setForm((prev) => ({ ...prev, credit: e.target.value }))}
                    placeholder="3"
                    className="w-full"
                    required
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">Department</label>
                  <CourseSelect value={form.department} onChange={(value) => setForm((prev) => ({ ...prev, department: value }))} placeholder="Select department" options={departments.map((department) => ({ value: department.id, label: department.name }))} disabled={isLoadingDepartments || !!form.id} />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">Year / Semester</label>
                  <CourseSelect value={form.year_semester} onChange={(value) => setForm((prev) => ({ ...prev, year_semester: value }))} placeholder="Select year / semester" options={yearSemesters.map((item) => ({ value: item.id, label: `${ordinalToNumber(item.year)} - ${ordinalToNumber(item.semester)}` }))} disabled={isLoadingYearSemesters || !!form.id} />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">Course Type</label>
                  <CourseSelect value={form.course_type} onChange={(value) => setForm((prev) => ({ ...prev, course_type: value }))} options={[{ value: "theory", label: "Theory" }, { value: "lab", label: "Lab" }, { value: "viva", label: "Viva" }, { value: "project", label: "Project" }]} />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">Status</label>
                  <CourseSelect value={String(form.is_active)} onChange={(value) => setForm((prev) => ({ ...prev, is_active: value === "true" }))} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} />
                </div>

                <Button type="submit" disabled={submitting} className="w-full gap-2">
                  {form.id ? (
                    <>
                      <Save className="h-4 w-4" />
                      {isUpdating ? "Updating..." : "Update Course"}
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" />
                      {isCreating ? "Saving..." : "Add Course"}
                    </>
                  )}
                </Button>

                {form.id && (
                  <Button type="button" variant="outline" className="w-full gap-2" onClick={resetForm}>
                    <X className="h-4 w-4" />
                    Cancel
                  </Button>
                )}
              </form>
            </div>
          </div>

          <div className="lg:col-span-8">
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              <DataTableToolbar
                search={search}
                setSearch={updateSearch}
                filters={[
                  {
                    key: "department",
                    label: "Department",
                    value: department,
                    setValue: updateDepartment,
                    options: departments.map((d) => ({
                      value: String(d.id),
                      label: d.name,
                    })),
                  },
                  {
                    key: "year_semester",
                    label: "Year & Semester",
                    value: yearSemester,
                    setValue: updateYearSemester,
                    options: yearSemesters.map((item) => ({
                      value: String(item.id),
                      label: `${ordinalToNumber(item.year)} - ${ordinalToNumber(item.semester)}`,
                    })),
                  },
                ]}
                ordering={ordering}
                setOrdering={updateOrdering}
                searchPlaceholder="Search courses..."
                count={count}
                countLabel="Courses"
                orderingOptions={[
                  { value: "-created_at", label: "Newest First" },
                  { value: "created_at", label: "Oldest First" },
                  { value: "code", label: "Code (A–Z)" },
                  { value: "-code", label: "Code (Z–A)" },
                  { value: "title", label: "Title (A–Z)" },
                  { value: "-title", label: "Title (Z–A)" },
                ]}
              />

              <div className="flex items-center justify-between border-b border-border px-6 py-4">
                <h2 className="text-xl font-semibold text-foreground">Course List</h2>
              </div>

              {isLoading || isFetching ? (
                <div className="p-10 text-center text-muted-foreground">Loading courses...</div>
              ) : courses.length === 0 ? (
                <div className="p-10 text-center">
                  <BookOpen className="mx-auto h-10 w-10 text-muted-foreground" />
                  <h3 className="mt-3 font-medium text-foreground">No Course Found</h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {search ? "Try adjusting your search or ordering." : "Create your first course from the left panel."}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-175">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="px-6 py-4 text-left text-sm font-semibold text-muted-foreground">ID</th>
                        <th className="px-6 py-4 text-left text-sm font-semibold text-muted-foreground">Code</th>
                        <th className="px-6 py-4 text-left text-sm font-semibold text-muted-foreground">Title</th>
                        <th className="px-6 py-4 text-center text-sm font-semibold text-muted-foreground">Credit</th>
                        <th className="px-6 py-4 text-left text-sm font-semibold text-muted-foreground">Department</th>
                        <th className="px-6 py-4 text-left text-sm font-semibold text-muted-foreground">Year / Semester</th>
                        <th className="px-6 py-4 text-left text-sm font-semibold text-muted-foreground">Type</th>
                        <th className="px-6 py-4 text-center text-sm font-semibold text-muted-foreground">Status</th>
                        <th className="px-6 py-4 text-center text-sm font-semibold text-muted-foreground">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {courses.map((item) => {
                        const departmentName =
                          departments.find((d) => String(d.id) === String(item.department))?.name || item.department || "-";
                        const yearSemester =
                          yearSemesters.find((ys) => String(ys.id) === String(item.year_semester));
                        const yearSemesterLabel = yearSemester
                          ? `${ordinalToNumber(yearSemester.year)} - ${ordinalToNumber(yearSemester.semester)}`
                          : item.year_semester || "-";

                        return (
                          <tr key={item.id} className="border-t border-border transition hover:bg-accent/50">
                            <td className="px-6 py-4 text-muted-foreground">#{item.id}</td>
                            <td className="px-6 py-4 font-medium text-foreground">{item.code}</td>
                            <td className="px-6 py-4 font-medium text-foreground">{item.title}</td>
                            <td className="px-6 py-4 text-center text-foreground">{item.credit}</td>
                            <td className="px-6 py-4 text-sm text-muted-foreground">{departmentName}</td>
                            <td className="px-6 py-4 text-sm text-muted-foreground">{yearSemesterLabel}</td>
                            <td className="px-6 py-4 text-sm text-muted-foreground">{capitalize(item.course_type)}</td>
                            <td className="px-6 py-4 text-center">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                                  item.is_active
                                    ? "bg-green-500/10 text-green-600 dark:text-green-400"
                                    : "bg-destructive/10 text-destructive"
                                }`}
                              >
                                {item.is_active ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleEdit(item)}
                                  className="rounded-lg bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground transition hover:bg-secondary/80"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(item)}
                                  className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground transition hover:bg-destructive/80"
                                  disabled={isDeleting}
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <DataTablePagination
                page={page}
                totalPages={totalPages}
                records={records}
                setRecords={updateRecords}
                setPage={setPage}
                maxRecords={10}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}