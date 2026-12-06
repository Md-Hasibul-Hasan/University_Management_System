"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  CalendarDays,
  CalendarRange,
  Clock3,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useSelector } from "react-redux";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import CompactSelect from "@/components/ui/compact-select";
import { useGetAllDepartmentsQuery, useGetAllSessionsQuery } from "@/redux/features/academics/academicsApi";
import {
  useCreateCourseRoutineMutation,
  useDeleteCourseRoutineMutation,
  useGetCourseRoutineStatusQuery,
  useGetAllCourseRoutinesQuery,
  useUpdateCourseRoutineStatusMutation,
  useUpdateCourseRoutineMutation,
} from "@/redux/features/academics/routineApi";
import { useGetAllSessionCoursesQuery } from "@/redux/features/course/sesion-courseApi";

const DAYS = [
  { value: "0", label: "Sunday" },
  { value: "1", label: "Monday" },
  { value: "2", label: "Tuesday" },
  { value: "3", label: "Wednesday" },
  { value: "4", label: "Thursday" },
  { value: "5", label: "Friday" },
  { value: "6", label: "Saturday" },
];

const normalizeList = (response) => {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data?.results)) return response.data.results;
  if (Array.isArray(response?.results)) return response.results;
  if (Array.isArray(response?.data?.data?.results)) return response.data.data.results;
  if (Array.isArray(response?.data)) return response.data;
  return [];
};

const errorMessage = (error, fallback) => {
  const data = error?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data?.message === "string") return data.message;
  if (data && typeof data === "object") {
    const firstError = Object.values(data).flat()[0];
    if (firstError) return String(firstError);
  }
  return fallback;
};

const formatTime = (value) => String(value || "").slice(0, 5);

const formatDisplayTime = (value) => {
  const [hoursPart, minutesPart] = String(value || "").split(":");
  const hours = Number(hoursPart);
  const minutes = Number(minutesPart);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value || "-";
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
};

export default function RoutineManagementPage() {
  const { user } = useSelector((state) => state.auth);
  const [department, setDepartment] = useState("");
  const [session, setSession] = useState("");
  const [sessionCourse, setSessionCourse] = useState("");
  const [dayOfWeek, setDayOfWeek] = useState("0");
  const [startTime, setStartTime] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("40");
  const [room, setRoom] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [formError, setFormError] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [routineStatusActionError, setRoutineStatusActionError] = useState("");

  const { data: departmentsResponse, isLoading: loadingDepartments } = useGetAllDepartmentsQuery({
    ordering: "code",
  });
  const { data: sessionsResponse, isLoading: loadingSessions } = useGetAllSessionsQuery({
    ordering: "-session_no",
  });
  const departments = useMemo(() => normalizeList(departmentsResponse), [departmentsResponse]);
  const sessions = useMemo(() => normalizeList(sessionsResponse), [sessionsResponse]);
  const departmentId = department || (departments[0] ? String(departments[0].id) : "");
  const sessionId = session || (sessions[0] ? String(sessions[0].id) : "");

  const {
    data: routinesResponse,
    isLoading: loadingRoutines,
    isFetching: fetchingRoutines,
    isError: routinesError,
    error: routinesLoadError,
    refetch,
  } = useGetAllCourseRoutinesQuery(
    { department: departmentId, session: sessionId },
    { skip: !departmentId || !sessionId }
  );
  const {
    data: routineStatus,
    isLoading: loadingRoutineStatus,
    isFetching: fetchingRoutineStatus,
    isError: routineStatusError,
    error: routineStatusLoadError,
    refetch: refetchRoutineStatus,
  } = useGetCourseRoutineStatusQuery(
    { department: departmentId, session: sessionId },
    { skip: !departmentId || !sessionId }
  );
  const {
    data: coursesResponse,
    isLoading: loadingCourses,
  } = useGetAllSessionCoursesQuery(
    {
      session: sessionId,
      "course__department": departmentId,
      status: "running",
      ordering: "created_at",
    },
    { skip: !departmentId || !sessionId, refetchOnMountOrArgChange: true }
  );
  const routines = useMemo(() => normalizeList(routinesResponse), [routinesResponse]);
  const courses = useMemo(() => normalizeList(coursesResponse), [coursesResponse]);

  const [createRoutine, { isLoading: creating }] = useCreateCourseRoutineMutation();
  const [updateRoutine, { isLoading: updating }] = useUpdateCourseRoutineMutation();
  const [deleteRoutine] = useDeleteCourseRoutineMutation();
  const [
    updateRoutineStatus,
    { isLoading: savingRoutineStatus },
  ] = useUpdateCourseRoutineStatusMutation();
  const saving = creating || updating;
  const scheduleIsActive =
    (routineStatus?.data ?? routineStatus)?.is_active !== false;

  const departmentOptions = departments.map((item) => ({
    value: String(item.id),
    label: `${item.name}-${item.code}`,
  }));
  const sessionOptions = sessions.map((item) => ({
    value: String(item.id),
    label: item.academic_year,
  }));
  const courseOptions = courses.map((item) => ({
    value: String(item.id),
    label: `${item.course_code} - ${item.course_title}`,
  }));

  const resetForm = () => {
    setSessionCourse("");
    setDayOfWeek("0");
    setStartTime("");
    setDurationMinutes("40");
    setRoom("");
    setEditingId(null);
    setFormError("");
  };

  const changeDepartment = (value) => {
    setDepartment(value);
    setRoutineStatusActionError("");
    resetForm();
  };

  const changeSession = (value) => {
    setSession(value);
    setRoutineStatusActionError("");
    resetForm();
  };

  const handleEdit = (routine) => {
    setEditingId(routine.id);
    setSessionCourse(String(routine.session_course));
    setDayOfWeek(String(routine.day_of_week));
    setStartTime(formatTime(routine.start_time));
    setDurationMinutes(String(routine.duration_minutes));
    setRoom(routine.room || "");
    setFormError("");
    setFormMessage("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    setFormMessage("");
    const payload = {
      session_course: Number(sessionCourse),
      day_of_week: Number(dayOfWeek),
      start_time: startTime,
      duration_minutes: Number(durationMinutes),
      room: room.trim(),
    };
    try {
      if (editingId) {
        await updateRoutine({ id: editingId, ...payload }).unwrap();
        setFormMessage("Routine entry updated.");
      } else {
        await createRoutine(payload).unwrap();
        setFormMessage("Routine entry created.");
      }
      resetForm();
      refetch();
    } catch (error) {
      setFormError(errorMessage(error, "Unable to save the routine entry."));
    }
  };

  const handleDelete = async (routine) => {
    if (!window.confirm(`Delete the routine for ${routine.course_code}?`)) return;
    setFormError("");
    setFormMessage("");
    setDeletingId(routine.id);
    try {
      await deleteRoutine(routine.id).unwrap();
      if (editingId === routine.id) resetForm();
      setFormMessage("Routine entry deleted.");
      refetch();
    } catch (error) {
      setFormError(errorMessage(error, "Unable to delete the routine entry."));
    } finally {
      setDeletingId(null);
    }
  };

  const handleRoutineStatusToggle = async () => {
    setRoutineStatusActionError("");
    try {
      await updateRoutineStatus({
        department: departmentId,
        session: sessionId,
        is_active: !scheduleIsActive,
      }).unwrap();
    } catch (error) {
      setRoutineStatusActionError(
        errorMessage(error, "Unable to update the routine status.")
      );
    }
  };

  if (!user?.is_admin) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          Admin access is required to manage course routines.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-8">
      <header className="relative overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/10 via-card to-card p-5 shadow-sm sm:p-7">
        <div className="flex items-start gap-4">
          <div className="rounded-xl bg-primary/10 p-3 text-primary">
            <CalendarRange className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              Academic operations
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Routine management
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Build a weekly timetable for running course offerings by setting each class duration in minutes.
            </p>
          </div>
        </div>
      </header>

      <Card className="overflow-visible border-border/70 shadow-sm">
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
          <label className="min-w-0 space-y-2 text-sm font-medium">
            <span className="flex items-center gap-2 text-muted-foreground">
              <Building2 className="h-4 w-4" />
              Department
            </span>
            <CompactSelect
              value={departmentId}
              onChange={changeDepartment}
              options={departmentOptions}
              placeholder="Select department"
              disabled={loadingDepartments || departmentOptions.length === 0}
            />
          </label>
          <label className="min-w-0 space-y-2 text-sm font-medium">
            <span className="flex items-center gap-2 text-muted-foreground">
              <CalendarDays className="h-4 w-4" />
              Session
            </span>
            <CompactSelect
              value={sessionId}
              onChange={changeSession}
              options={sessionOptions}
              placeholder="Select session"
              disabled={loadingSessions || sessionOptions.length === 0}
            />
          </label>
        </CardContent>
      </Card>

      {!loadingCourses && departmentId && sessionId && courses.length === 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold">No running courses</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Assign a course teacher to enable routine scheduling.
            </p>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link href="/teacher/course-teachers">
              Assign course teacher <ArrowUpRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(17rem,0.78fr)_minmax(0,1.55fr)]">
        <Card className="border-border/70 shadow-sm">
          <CardHeader className="border-b border-border/70 p-5">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary/10 p-2 text-primary">
                {editingId ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              </div>
              <div>
                <CardTitle className="text-base">
                  {editingId ? "Edit routine" : "Add to routine"}
                </CardTitle>
                <CardDescription className="mt-1">
                  {editingId ? "Update this weekly slot." : "Choose a course and set its time."}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-5">
            <form onSubmit={handleSubmit} className="space-y-4">
              <label className="block space-y-2 text-sm font-medium">
                Course offering
                <CompactSelect
                  value={sessionCourse}
                  onChange={setSessionCourse}
                  options={courseOptions}
                  placeholder={loadingCourses ? "Loading offerings..." : "Select a running course"}
                  disabled={loadingCourses || courseOptions.length === 0 || saving}
                  required
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="min-w-0 space-y-2 text-sm font-medium">
                  Day
                  <CompactSelect
                    value={dayOfWeek}
                    onChange={setDayOfWeek}
                    options={DAYS}
                    disabled={saving}
                    required
                  />
                </label>
                <label className="min-w-0 space-y-2 text-sm font-medium">
                  Start time
                  <span className="relative block">
                    <Clock3 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type="time"
                      step="60"
                      value={startTime}
                      onChange={(event) => setStartTime(event.target.value)}
                      required
                      disabled={saving}
                      className="pl-10 dark:[color-scheme:dark]"
                    />
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="min-w-0 space-y-2 text-sm font-medium">
                  Duration (minutes)
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    value={durationMinutes}
                    onChange={(event) => setDurationMinutes(event.target.value)}
                    required
                    disabled={saving}
                  />
                </label>
                <label className="min-w-0 space-y-2 text-sm font-medium">
                  Room
                  <Input
                    value={room}
                    onChange={(event) => setRoom(event.target.value)}
                    maxLength={100}
                    placeholder="e.g. R-404"
                    required
                    disabled={saving}
                  />

                </label>
              </div>

              {formError && (
                <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
                  {formError}
                </p>
              )}
              {formMessage && (
                <p role="status" className="rounded-lg border border-green-500/20 bg-green-500/5 p-3 text-sm text-green-700 dark:text-green-400">
                  {formMessage}
                </p>
              )}

              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <Button
                  type="submit"
                  className="w-full sm:flex-1"
                  disabled={
                    saving ||
                    !departmentId ||
                    !sessionId ||
                    !sessionCourse ||
                    !startTime
                  }
                >
                  {saving ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : editingId ? (
                    <Pencil className="mr-2 h-4 w-4" />
                  ) : (
                    <Plus className="mr-2 h-4 w-4" />
                  )}
                  {editingId ? "Save changes" : "Add routine"}
                </Button>
                {editingId && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetForm}
                    disabled={saving}
                    className="w-full sm:w-auto"
                  >
                    <X className="mr-2 h-4 w-4" />
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="overflow-hidden border-border/70 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border/70 p-5">
            <div>
              <CardTitle className="text-base">Weekly schedule</CardTitle>
              <CardDescription className="mt-1">
                {departmentOptions.find((item) => item.value === departmentId)?.label || "Department"}{" "}
                <span aria-hidden="true">·</span>{" "}
                {sessionOptions.find((item) => item.value === sessionId)?.label || "Session"}
              </CardDescription>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-label="Toggle weekly schedule active status"
                  aria-checked={scheduleIsActive}
                  disabled={
                    loadingRoutineStatus ||
                    fetchingRoutineStatus ||
                    savingRoutineStatus ||
                    routineStatusError ||
                    !departmentId ||
                    !sessionId
                  }
                  onClick={handleRoutineStatusToggle}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    scheduleIsActive ? "bg-primary" : "bg-muted-foreground/40"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-background shadow transition-transform ${
                      scheduleIsActive ? "translate-x-5" : "translate-x-0.5"
                    }`}
                  />
                </button>
                <span className="text-xs font-semibold text-muted-foreground">
                  {loadingRoutineStatus || fetchingRoutineStatus
                    ? "Loading"
                    : scheduleIsActive
                      ? "Active"
                      : "Inactive"}
                </span>
              </div>
              {!loadingRoutines && !routinesError && (
                <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  {routines.length} {routines.length === 1 ? "slot" : "slots"}
                </span>
              )}
            </div>
          </CardHeader>
          {routineStatusActionError && (
            <div
              role="alert"
              className="mx-5 mt-4 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive"
            >
              {routineStatusActionError}
            </div>
          )}
          {loadingRoutines || fetchingRoutines || loadingRoutineStatus || fetchingRoutineStatus ? (
            <div className="flex min-h-56 items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading schedule...
            </div>
          ) : routineStatusError ? (
            <div role="alert" className="m-5 rounded-lg border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive">
              <p>{errorMessage(routineStatusLoadError, "Unable to load routine status.")}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={refetchRoutineStatus}
              >
                Retry
              </Button>
            </div>
          ) : routinesError ? (
            <div role="alert" className="m-5 rounded-lg border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive">
              {errorMessage(routinesLoadError, "Unable to load routine entries.")}
            </div>
          ) : routines.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center p-8 text-center">
              <div className="rounded-full bg-muted p-3 text-muted-foreground">
                <CalendarDays className="h-6 w-6" />
              </div>
              <p className="mt-4 font-medium">No routine slots yet</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                Add a running course to start building this session&apos;s weekly schedule.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {routines.map((routine) => (
                <article
                  key={routine.id}
                  className="grid gap-4 p-4 transition-colors hover:bg-muted/30 sm:grid-cols-[7.5rem_minmax(0,1fr)_auto] sm:items-center sm:p-5"
                >
                  <div className="flex items-center gap-3 sm:block">
                    <span className="inline-flex min-w-20 items-center justify-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                      {routine.day_name}
                    </span>
                    <div className="sm:mt-2">
                      <p className="whitespace-nowrap text-sm font-semibold tabular-nums">
                        {formatDisplayTime(routine.start_time)}–{formatDisplayTime(routine.end_time)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {routine.duration_minutes} min
                      </p>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      {routine.course_title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground/80">{routine.course_code}</span>
                      {routine.year_semester_name && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{routine.year_semester_name}</span>
                        </>
                      )}
                    </div>
                    {routine.teacher_names?.length > 0 && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{routine.teacher_names.join(", ")}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{routine.room || "No room"}</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${routine.course_code} routine`}
                        onClick={() => handleEdit(routine)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete ${routine.course_code} routine`}
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={deletingId === routine.id}
                        onClick={() => handleDelete(routine)}
                      >
                        {deletingId === routine.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
