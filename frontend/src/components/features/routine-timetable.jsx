"use client";

import { useMemo, useState } from "react";
import { Building2, CalendarDays, ChevronDown, Loader2, MapPin, Users } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useGetAllDepartmentsQuery, useGetAllSessionsQuery } from "@/redux/features/academics/academicsApi";
import {
  useGetCourseRoutineStatusQuery,
  useGetAllCourseRoutinesQuery,
} from "@/redux/features/academics/routineApi";

const WEEK_DAYS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

const normalizeList = (response) => {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data?.results)) return response.data.results;
  if (Array.isArray(response?.results)) return response.results;
  if (Array.isArray(response?.data?.data?.results)) return response.data.data.results;
  if (Array.isArray(response?.data)) return response.data;
  return [];
};

const formatTime = (value) => {
  if (!value) return "-";
  const [hoursPart, minutesPart] = String(value).split(":");
  const hours = Number(hoursPart);
  const minutes = Number(minutesPart);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value;
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour = hours % 12 || 12;
  return `${hour}:${String(minutes).padStart(2, "0")} ${suffix}`;
};

const getTimeInMinutes = (value) => {
  const [hours, minutes] = String(value).split(":").map(Number);
  return hours * 60 + minutes;
};

const getRoutineDuration = (routine) => {
  const duration = Number(routine.duration_minutes);
  if (Number.isFinite(duration) && duration > 0) return duration;
  return getTimeInMinutes(routine.end_time) - getTimeInMinutes(routine.start_time);
};

const getGreatestCommonDivisor = (left, right) =>
  right === 0 ? left : getGreatestCommonDivisor(right, left % right);

const formatClockTime = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const buildTimeSlots = (routines) => {
  const durations = routines.map(getRoutineDuration).filter((duration) => duration > 0);
  if (durations.length === 0) return [];

  const periodMinutes = durations.reduce(getGreatestCommonDivisor);
  const actualStartTimes = [
    ...new Set(routines.map((routine) => getTimeInMinutes(routine.start_time))),
  ];
  const slotStartTimes = new Set(actualStartTimes);

  routines.forEach((routine) => {
    const start = getTimeInMinutes(routine.start_time);
    const duration = getRoutineDuration(routine);
    const periodCount = Math.ceil(duration / periodMinutes);
    let previousStart = start;

    for (let periodIndex = 1; periodIndex < periodCount; periodIndex += 1) {
      const expectedStart = start + periodIndex * periodMinutes;
      const end = start + duration;
      const nearbyStart = actualStartTimes
        .filter((time) => time > previousStart && time < end)
        .sort(
          (left, right) =>
            Math.abs(left - expectedStart) - Math.abs(right - expectedStart)
        )[0];
      const nextStart =
        nearbyStart !== undefined &&
        Math.abs(nearbyStart - expectedStart) <= periodMinutes / 2
          ? nearbyStart
          : expectedStart;

      slotStartTimes.add(nextStart);
      previousStart = nextStart;
    }
  });

  return [...slotStartTimes]
    .sort((left, right) => left - right)
    .map((start) => {
      const matchingPeriod = routines.find(
        (routine) =>
          getTimeInMinutes(routine.start_time) === start &&
          getRoutineDuration(routine) === periodMinutes
      );
      const end = matchingPeriod
        ? matchingPeriod.end_time
        : formatClockTime(start + periodMinutes);

      return {
        key: String(start),
        start: formatClockTime(start),
        end,
        periodMinutes,
      };
    });
};

const buildPeriodCellsByDay = (days, routines, timeSlots) => {
  const cellsByDay = new Map();

  days.forEach((day) => {
    const routinesByPeriod = timeSlots.map(() => []);
    routines
      .filter((routine) => Number(routine.day_of_week) === day.value)
      .forEach((routine) => {
        const periodIndex = timeSlots.findIndex(
          (slot) => getTimeInMinutes(slot.start) === getTimeInMinutes(routine.start_time)
        );
        if (periodIndex >= 0) routinesByPeriod[periodIndex].push(routine);
      });

    const cells = [];
    for (let periodIndex = 0; periodIndex < timeSlots.length;) {
      const cellRoutines = [...routinesByPeriod[periodIndex]];
      let coveredUntil =
        periodIndex +
        Math.max(
          1,
          ...cellRoutines.map((routine) =>
            Math.ceil(getRoutineDuration(routine) / timeSlots[periodIndex].periodMinutes)
          )
        );
      coveredUntil = Math.min(coveredUntil, timeSlots.length);

      for (let coveredIndex = periodIndex + 1; coveredIndex < coveredUntil; coveredIndex += 1) {
        const coveredRoutines = routinesByPeriod[coveredIndex];
        cellRoutines.push(...coveredRoutines);
        coveredUntil = Math.min(
          timeSlots.length,
          Math.max(
            coveredUntil,
            coveredIndex +
              Math.max(
                1,
                ...coveredRoutines.map((routine) =>
                  Math.ceil(
                    getRoutineDuration(routine) / timeSlots[coveredIndex].periodMinutes
                  )
                )
              )
          )
        );
      }

      cellRoutines.sort((left, right) =>
        String(left.course_code).localeCompare(String(right.course_code))
      );
      cells.push({
        key: `${day.value}-${periodIndex}`,
        colSpan: coveredUntil - periodIndex,
        routines: cellRoutines,
      });
      periodIndex = coveredUntil;
    }

    cellsByDay.set(day.value, cells);
  });

  return cellsByDay;
};

const getErrorMessage = (error) =>
  error?.data?.detail || error?.data?.message || error?.error || "Could not load the routine.";

export default function RoutineTimetable({ user, preferredSessionIds = [] }) {
  const [selectedDepartment, setSelectedDepartment] = useState("");
  const [selectedSession, setSelectedSession] = useState("");
  const { data: departmentsResponse, isLoading: loadingDepartments } = useGetAllDepartmentsQuery({
    ordering: "code",
  });
  const { data: sessionsResponse, isLoading: loadingSessions } = useGetAllSessionsQuery({
    ordering: "-session_no",
  });

  const departments = useMemo(() => normalizeList(departmentsResponse), [departmentsResponse]);
  const sessions = useMemo(() => normalizeList(sessionsResponse), [sessionsResponse]);
  const profileDepartment = user?.student?.department || user?.teacher?.department;
  const ownDepartment = departments.find(
    (item) => item.name === profileDepartment || item.code === profileDepartment
  );
  const defaultDepartment = ownDepartment || (user?.is_admin ? departments[0] : null);
  const ownSession = sessions.find(
    (item) => item.academic_year === user?.student?.session
  );
  const preferredSessionSet = new Set(preferredSessionIds.map(String));
  const defaultSession =
    ownSession ||
    sessions.find((item) => preferredSessionSet.has(String(item.id))) ||
    sessions[0];

  const defaultDepartmentId =
    defaultDepartment ? String(defaultDepartment.id) : "";
  const defaultSessionId = defaultSession ? String(defaultSession.id) : "";

  const selectedDepartmentId = selectedDepartment || defaultDepartmentId;
  const selectedSessionId = selectedSession || defaultSessionId;
  const {
    data: routineStatus,
    isLoading: loadingStatus,
    isFetching: fetchingStatus,
    isError: statusError,
    error: statusLoadError,
  } = useGetCourseRoutineStatusQuery(
    {
      department: selectedDepartmentId,
      session: selectedSessionId,
    },
    { skip: !selectedDepartmentId || !selectedSessionId }
  );
  const { data: routinesResponse, isLoading, isFetching, isError, error } =
    useGetAllCourseRoutinesQuery(
      {
        department: selectedDepartmentId,
        session: selectedSessionId,
      },
      { skip: !selectedDepartmentId || !selectedSessionId }
    );
  const routines = useMemo(() => normalizeList(routinesResponse), [routinesResponse]);
  const scheduleIsActive =
    (routineStatus?.data ?? routineStatus)?.is_active !== false;

  const days = useMemo(() => {
    const presentDays = new Set(routines.map((item) => Number(item.day_of_week)));
    return WEEK_DAYS.filter((day) => presentDays.has(day.value));
  }, [routines]);
  const timeSlots = useMemo(() => buildTimeSlots(routines), [routines]);
  const periodCellsByDay = useMemo(
    () => buildPeriodCellsByDay(days, routines, timeSlots),
    [days, routines, timeSlots]
  );

  const departmentOptions = departments.map((item) => ({
    value: String(item.id),
    label: `${item.name}-${item.code}`,
  }));
  const sessionOptions = sessions.map((item) => ({
    value: String(item.id),
    label: item.academic_year,
  }));
  const renderRoutineCards = (slotRoutines) => (
    <div className="grid gap-1.5">
      {slotRoutines.map((routine) => (
        <div
          key={routine.id}
          className="rounded-md border border-primary/20 bg-primary/5 px-2.5 py-2"
        >
          <p className="font-semibold text-foreground">{routine.course_code}</p>
          <p className="text-xs leading-5 text-muted-foreground">
            {formatTime(routine.start_time)} - {formatTime(routine.end_time)}
          </p>
          <p className="text-xs leading-5 text-muted-foreground">{routine.course_title}</p>
          {routine.room && (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <MapPin className="h-3 w-3 shrink-0" />
              {routine.room}
            </p>
          )}
          {routine.teacher_names?.length > 0 && (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <Users className="h-3 w-3 shrink-0" />
              {routine.teacher_names.join(", ")}
            </p>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <Card className="w-full min-w-0 max-w-full overflow-hidden border-border/70 bg-card/90 shadow-sm">
      <CardHeader className="min-w-0 max-w-full space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="h-4 w-4" />
              Class Routine
            </CardTitle>
            <CardDescription className="mt-1">
              Weekly course schedule by department and session.
            </CardDescription>
          </div>
          {user?.is_admin && (
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href="/teacher/routines">Manage routine</Link>
            </Button>
          )}
        </div>
        <div className="grid gap-3 rounded-xl border border-border/70 bg-muted/30 p-3 sm:grid-cols-2">
          <label className="min-w-0 space-y-1.5 text-xs font-medium text-muted-foreground">
            Department
            <span className="relative block">
              <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <select
                aria-label="Filter routine by department"
                value={selectedDepartmentId}
                onChange={(event) => setSelectedDepartment(event.target.value)}
                disabled={loadingDepartments || departmentOptions.length === 0}
                className="h-10 w-full appearance-none rounded-lg border border-border bg-background pl-9 pr-9 text-sm font-medium text-foreground outline-none transition focus:border-ring focus:ring-4 focus:ring-ring/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {departmentOptions.length === 0 && <option value="">No departments available</option>}
                {departmentOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            </span>
          </label>
          <label className="min-w-0 space-y-1.5 text-xs font-medium text-muted-foreground">
            Session
            <span className="relative block">
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <select
                aria-label="Filter routine by session"
                value={selectedSessionId}
                onChange={(event) => setSelectedSession(event.target.value)}
                disabled={loadingSessions || sessionOptions.length === 0}
                className="h-10 w-full appearance-none rounded-lg border border-border bg-background pl-9 pr-9 text-sm font-medium text-foreground outline-none transition focus:border-ring focus:ring-4 focus:ring-ring/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {sessionOptions.length === 0 && <option value="">No sessions available</option>}
                {sessionOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            </span>
          </label>
        </div>
      </CardHeader>
      <CardContent className="w-full min-w-0 max-w-full overflow-hidden">
        {loadingDepartments ||
        loadingSessions ||
        loadingStatus ||
        fetchingStatus ||
        isLoading ||
        isFetching ? (
          <div className="flex min-h-40 items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading routine...
          </div>
        ) : statusError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            {getErrorMessage(statusLoadError)}
          </div>
        ) : isError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            {getErrorMessage(error)}
          </div>
        ) : !selectedDepartmentId || !selectedSessionId ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            Select a department and session to view its routine.
          </div>
        ) : !scheduleIsActive ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            This routine is currently inactive.
          </div>
        ) : routines.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            No routine has been published for this department and session.
          </div>
        ) : (
          <div className="block w-full min-w-0 max-w-full overflow-x-auto overscroll-x-contain rounded-lg border border-border">
            <table className="w-full min-w-max border-collapse text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="sticky left-0 z-10 min-w-28 border-b border-r border-border bg-muted/90 px-3 py-3 text-left font-semibold">
                    Day
                  </th>
                  {timeSlots.map((slot) => (
                    <th
                      key={slot.key}
                      className="min-w-48 border-b border-r border-border px-3 py-3 text-center font-semibold last:border-r-0"
                    >
                      {formatTime(slot.start)} - {formatTime(slot.end)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((day) => (
                  <tr key={day.value}>
                    <th className="sticky left-0 z-10 border-b border-r border-border bg-card px-3 py-3 text-left font-semibold">
                      {day.label}
                    </th>
                    {(periodCellsByDay.get(day.value) || []).map((cell) => (
                      <td
                        key={cell.key}
                        colSpan={cell.colSpan}
                        className="min-w-48 border-b border-r border-border p-2 align-top last:border-r-0"
                      >
                        {renderRoutineCards(cell.routines)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
