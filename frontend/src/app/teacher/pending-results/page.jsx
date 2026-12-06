"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, BookOpen, CheckCircle, ClipboardList, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  useGetPublishableSemesterResultsQuery,
  usePublishDepartmentSemesterResultsMutation,
  useCalculateDepartmentSemesterResultsMutation,
} from "@/redux/features/result/resultApi";

const normalizeList = (response) => {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data?.results)) return response.data.results;
  if (Array.isArray(response?.results)) return response.results;
  if (Array.isArray(response?.data?.data?.results)) return response.data.data.results;
  if (Array.isArray(response?.data?.results)) return response.data.results;
  if (Array.isArray(response?.data?.publishable_semester_results)) return response.data.publishable_semester_results;
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray(response?.data?.data)) return response.data.data;
  return [];
};

function formatValue(value) {
  if (value === null || value === undefined || value === "") return "-";
  return String(value);
}

function formatCourseCode(value) {
  if (!value) return "-";
  return String(value).trim().replace(/^([A-Za-z]+)\s*-?\s*(\d.*)$/, "$1-$2");
}

function formatDepartmentName(value) {
  const department = formatValue(value);
  const match = department.match(/^(\d+)\s*-\s*(.+)$/);
  return match ? `${match[2].trim()}-${match[1]}` : department;
}

export default function Page() {
  const {
    data: pendingResponse,
    isLoading,
    isError: pendingIsError,
    error: pendingError,
    refetch,
  } = useGetPublishableSemesterResultsQuery();
  const [calculate, { isLoading: calculating }] = useCalculateDepartmentSemesterResultsMutation();
  const [publish, { isLoading: publishing }] = usePublishDepartmentSemesterResultsMutation();

  const pending = useMemo(() => {
    const list = normalizeList(pendingResponse);
    return Array.isArray(list) ? list : [];
  }, [pendingResponse]);
  const responseData = pendingResponse?.data?.data ?? pendingResponse?.data ?? pendingResponse;
  const departmentName = formatDepartmentName(responseData?.department_name);

  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [publishError, setPublishError] = useState("");

  const handleReview = async (item) => {
    setSelected(item);
    setPreview(null);
    setPublishError("");
    setIsLoadingPreview(true);
    try {
      const result = await calculate({
        department: item.department,
        session: item.session,
        year_semester: item.year_semester,
      }).unwrap();
      const data = result?.data?.data ?? result?.data ?? result;
      setPreview(normalizeList(data.results));
    } catch (err) {
      setPublishError(err?.data?.message || err?.data?.detail || "Failed to calculate semester results.");
      setPreview([]);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleBack = () => {
    setSelected(null);
    setPreview(null);
    setPublishError("");
  };

  const handlePublish = async () => {
    if (!selected) return;
    setPublishError("");
    try {
      await publish({
        department: selected.department,
        session: selected.session,
        year_semester: selected.year_semester,
      }).unwrap();
      setPreview(null);
      setSelected(null);
      refetch();
    } catch (err) {
      setPublishError(err?.data?.message || err?.data?.detail || "Failed to publish semester result.");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground">Pending Semester Results</h1>
          <p className="mt-1 text-muted-foreground">
            Semester results ready to be reviewed and published for your department.
          </p>

        </div>

        {selected ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={handleBack}>
                  <ArrowLeft className="h-4 w-4" />
                  Back to List
                </Button>
                {/* <h2 className="text-xl font-semibold text-foreground">Review Semester Result</h2> */}
              </div>
              <div className="text-right">
                <p className="text-sm text-muted-foreground">
                  {formatDepartmentName(selected.department_name)} <span className="mx-1">&middot;</span>{" "}
                  {formatValue(selected.session_name)} <span className="mx-1">&middot;</span>{" "}
                  {formatValue(selected.year_semester_name)}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <h2 className="text-xl font-semibold text-foreground">Semester Result Preview</h2>
              <p className="text-sm text-muted-foreground">Computed from all published course results. Verify before publishing.</p>
            </div>

            {isLoadingPreview || calculating ? (
              <div className="flex items-center justify-center p-10 text-muted-foreground">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Calculating semester result...
              </div>
            ) : preview && preview.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-160 table-fixed text-left">
                  <colgroup>
                    <col className="w-1/4" />
                    <col className="w-1/4" />
                    <col className="w-1/2" />
                  </colgroup>
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="w-1/4 px-6 py-4 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Student</th>
                      <th className="w-1/4 px-6 py-4 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">GPA</th>
                      <th scope="col" className="w-1/2 px-6 py-4 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">Course Results</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((row, idx) => (
                      <tr key={row.student_id || idx} className="border-t border-border align-top transition hover:bg-accent/50">
                        <td className="w-1/4 px-6 py-4">
                          <p className="font-medium text-foreground">{row.student_name}</p>
                          <p className="text-sm text-muted-foreground">{row.student_id}</p>
                        </td>
                        <td className="w-1/4 px-6 py-4 text-center">
                          <span className="inline-flex min-w-20 items-center justify-center rounded-lg border border-border bg-muted/40 px-3 py-2 text-lg font-semibold text-foreground">
                            {formatValue(row.gpa)}
                          </span>
                        </td>
                        <td className="w-1/2 px-6 py-4 text-left text-sm text-muted-foreground">
                          <div className="grid gap-2 sm:grid-cols-2">
                            {Array.isArray(row.courses) && row.courses.length > 0
                              ? row.courses.map((course) => (
                                <div key={course.student_course || course.course_code} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2">
                                  <span className="truncate font-medium text-foreground">
                                    {formatCourseCode(course.course_code)}
                                  </span>
                                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${course.letter_grade === "F" ? "bg-red-500/10 text-red-600 dark:text-red-400" : "bg-green-500/10 text-green-600 dark:text-green-400"}`}>
                                    {course.letter_grade || "-"}
                                  </span>
                                </div>
                              ))
                              : "-"}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-10 text-center">
                {publishError ? (
                  <>
                    <BookOpen className="mx-auto h-10 w-10 text-destructive" />
                    <h3 className="mt-3 font-medium text-foreground">Cannot preview</h3>
                    <p className="mt-2 text-sm text-muted-foreground">{publishError}</p>
                  </>
                ) : (
                  <>
                    <BookOpen className="mx-auto h-10 w-10 text-muted-foreground" />
                    <h3 className="mt-3 font-medium text-foreground">No results yet</h3>
                    <p className="mt-2 text-sm text-muted-foreground">No students were found for this semester.</p>
                  </>
                )}
              </div>
            )}

            {preview && preview.length > 0 && (
              <div className="flex items-center justify-end gap-3 px-6 py-4">
                {publishError && <span className="text-sm text-destructive">{publishError}</span>}
                <Button onClick={handlePublish} disabled={publishing}>
                  {publishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle className="mr-2 h-4 w-4" />}
                  Publish Semester Result
                </Button>
              </div>
            )}
          </div>
        ) : isLoading ? (
          <div className="p-10 text-center text-muted-foreground">
            <Loader2 className="mx-auto h-6 w-6 animate-spin" />
            <p className="mt-2 text-sm">Loading pending semester results...</p>
          </div>
        ) : pendingIsError ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-10 text-center shadow-sm">
            <BookOpen className="mx-auto h-10 w-10 text-destructive" />
            <h2 className="mt-3 font-medium text-foreground">Could not load pending results</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {pendingError?.data?.detail ||
                pendingError?.data?.message ||
                pendingError?.error ||
                "Please try again."}
            </p>
            <Button className="mt-4" variant="outline" onClick={refetch}>
              Retry
            </Button>
          </div>
        ) : pending.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center shadow-sm">
            <BookOpen className="mx-auto h-10 w-10 text-muted-foreground" />
            <h2 className="mt-3 font-medium text-foreground">No Pending Results</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              No semester results are currently ready to review. All course results must be
              published before a semester result can appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-max">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-muted-foreground">Department</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-muted-foreground">Session</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-muted-foreground">Year &amp; Semester</th>
                    <th className="px-6 py-4 text-center text-sm font-semibold text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pending.map((item) => (
                    <tr key={`${item.department}-${item.session}-${item.year_semester}`} className="border-t border-border transition hover:bg-accent/50">
                      <td className="px-6 py-4">
                        <p className="font-medium text-foreground">
                          {formatDepartmentName(item.department_name)}
                        </p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-medium text-foreground">{formatValue(item.session_name)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-medium text-foreground">{formatValue(item.year_semester_name)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex justify-center">
                          <Button size="sm" onClick={() => handleReview(item)} disabled={calculating}>
                            Review
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}