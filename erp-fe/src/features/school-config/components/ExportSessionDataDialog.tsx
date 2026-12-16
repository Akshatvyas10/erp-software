import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    Download,
    FileSpreadsheet,
    Loader2,
    CheckSquare,
    Archive,
    AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { useAppSelector } from "@/store/hooks";
import { fetchAcademicYears, type AcademicYear } from "../api/academicYearApi";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { formatSessionMonthRange } from "@/utils/academicSession";

export type SessionExportModuleKey =
    | "session_summary"
    | "students"
    | "teachers"
    | "classes"
    | "subjects"
    | "fee_structures"
    | "invoices_payments"
    | "attendance"
    | "exams_results"
    | "payroll"
    | "other_session_data"
    | "admissions"
    | "audit_trail";

interface ModuleOption {
    key: SessionExportModuleKey;
    label: string;
    description: string;
    fileLabel: string;
}

const MODULE_OPTIONS: ModuleOption[] = [
    {
        key: "session_summary",
        label: "Session Summary & KPIs",
        description: "School metadata, session dates, IST timestamp & financial KPIs",
        fileLabel: "00_session_summary.xlsx",
    },
    {
        key: "students",
        label: "Students",
        description: "Enrollments, guardian info, addresses, blood group, masked govt ID & advance",
        fileLabel: "01_students.xlsx",
    },
    {
        key: "teachers",
        label: "Teachers & Staff",
        description: "Staff directory, qualifications, leave balances, masked bank/PAN/Aadhaar",
        fileLabel: "02_teachers_staff.xlsx",
    },
    {
        key: "classes",
        label: "Classes & Sections",
        description: "Classrooms, enrolled counts, vacant seats, building block & monitors",
        fileLabel: "03_classes_sections.xlsx",
    },
    {
        key: "subjects",
        label: "Subjects",
        description: "Class-subject mappings, teachers, weekly periods & active status",
        fileLabel: "04_subjects_mapping.xlsx",
    },
    {
        key: "fee_structures",
        label: "Fee Structures & Heads",
        description: "Fee heads, class structures, late fine rules & discounts/concessions",
        fileLabel: "05_fee_structures_heads.xlsx",
    },
    {
        key: "invoices_payments",
        label: "Invoices, Payments & Refunds",
        description: "Invoices, receipts, reversals, fee refunds & student concessions",
        fileLabel: "06_invoices_payments.xlsx",
    },
    {
        key: "attendance",
        label: "Attendance & Summaries",
        description: "Student & staff daily attendance + per-student/staff % summary sheets",
        fileLabel: "07_attendance_records.xlsx",
    },
    {
        key: "exams_results",
        label: "Exams, CCE & Ranks",
        description: "Subject marks, pass/fail, co-scholastic CCE & class rank summary",
        fileLabel: "08_exams_results.xlsx",
    },
    {
        key: "payroll",
        label: "Salary / Payroll Data",
        description: "Slips, PF/ESI/TDS/PT deductions, paid-from bank & masked staff bank",
        fileLabel: "09_salary_payroll.xlsx",
    },
    {
        key: "other_session_data",
        label: "Events, Leaves, Homework & Timetable",
        description: "Calendar events, student & staff leaves, homework & class timetable",
        fileLabel: "10_other_session_data.xlsx",
    },
    {
        key: "admissions",
        label: "Admissions",
        description: "Admission applications, fee paid, status & converted admission no",
        fileLabel: "11_admissions.xlsx",
    },
    {
        key: "audit_trail",
        label: "System Audit Trail",
        description: "Session-scoped financial & administrative audit logs (IST)",
        fileLabel: "12_audit_trail.xlsx",
    },
];

interface ExportSessionDataDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialAcademicYearId?: string | null;
}

export function ExportSessionDataDialog({
    open,
    onOpenChange,
    initialAcademicYearId,
}: ExportSessionDataDialogProps) {
    const activeAcademicYearId = useAppSelector((s) => s.auth.activeAcademicYearId);
    const [selectedYearId, setSelectedYearId] = useState<string>("");
    const [selectedModules, setSelectedModules] = useState<SessionExportModuleKey[]>(
        MODULE_OPTIONS.map((m) => m.key)
    );
    const [isDownloading, setIsDownloading] = useState(false);

    const { data: years = [], isLoading: yearsLoading } = useQuery<AcademicYear[]>({
        queryKey: ["academic-years", "export-dialog"],
        queryFn: fetchAcademicYears,
        enabled: open,
    });

    useEffect(() => {
        if (!open) return;
        const preferred =
            initialAcademicYearId ||
            activeAcademicYearId ||
            years.find((y) => y.isCurrent || y.status === "ACTIVE")?.id ||
            years[0]?.id ||
            "";
        if (preferred && !selectedYearId) {
            setSelectedYearId(preferred);
        }
    }, [open, initialAcademicYearId, activeAcademicYearId, years, selectedYearId]);

    const {
        data: countsData,
        isLoading: countsLoading,
        isError: countsError,
    } = useQuery<{ counts: Record<SessionExportModuleKey, number> }>({
        queryKey: ["session-export-counts", selectedYearId],
        queryFn: async () => {
            const res = await api.get("/session-export/counts", {
                params: { academicYearId: selectedYearId },
            });
            return res.data.data;
        },
        enabled: open && Boolean(selectedYearId),
    });

    const selectedYear = useMemo(
        () => years.find((y) => y.id === selectedYearId) || null,
        [years, selectedYearId]
    );

    const allSelected = selectedModules.length === MODULE_OPTIONS.length;

    const toggleAll = () => {
        if (allSelected) {
            setSelectedModules([]);
        } else {
            setSelectedModules(MODULE_OPTIONS.map((m) => m.key));
        }
    };

    const toggleModule = (key: SessionExportModuleKey) => {
        setSelectedModules((prev) =>
            prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
        );
    };

    const handleDownload = async () => {
        if (!selectedYearId) {
            toast.error("Please select an academic session.");
            return;
        }
        if (selectedModules.length === 0) {
            toast.error("Please select at least one module to export.");
            return;
        }

        setIsDownloading(true);
        try {
            const res = await api.post(
                "/session-export/download",
                {
                    academicYearId: selectedYearId,
                    modules: selectedModules,
                },
                {
                    responseType: "blob",
                    timeout: 120000,
                }
            );

            const contentDisposition = res.headers?.["content-disposition"] || "";
            const filenameMatch = contentDisposition.match(/filename="?([^"]+)"?/i);
            const fallbackName = `session-export-${selectedYear?.name || "data"}.zip`.replace(
                /[^a-zA-Z0-9._-]/g,
                "_"
            );
            const filename = filenameMatch?.[1] || fallbackName;

            const blob = new Blob([res.data], { type: "application/zip" });
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", filename);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);

            toast.success(
                `Session export ZIP downloaded (${selectedModules.length} Excel file${
                    selectedModules.length > 1 ? "s" : ""
                }).`
            );
            onOpenChange(false);
        } catch (err) {
            toast.error(getApiErrorMessage(err, "Failed to export session data."));
        } finally {
            setIsDownloading(false);
        }
    };

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={onOpenChange}
            maxWidth="sm:max-w-2xl"
            title={
                <span className="flex items-center gap-2">
                    <Archive className="w-5 h-5 text-primary" />
                    Export Session Data
                </span>
            }
            description="Download organized Excel (.xlsx) workbooks packaged in a single ZIP archive for the selected academic session."
            footer={
                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
                    <span className="text-xs text-muted-foreground">
                        {selectedModules.length} of {MODULE_OPTIONS.length} modules selected
                    </span>
                    <div className="flex flex-col-reverse sm:flex-row gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={isDownloading}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={handleDownload}
                            disabled={
                                isDownloading ||
                                !selectedYearId ||
                                selectedModules.length === 0
                            }
                            className="gap-2"
                        >
                            {isDownloading ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    Generating ZIP...
                                </>
                            ) : (
                                <>
                                    <Download className="w-4 h-4" />
                                    Download ZIP ({selectedModules.length})
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            }
        >
            <div className="space-y-4">
                <div className="space-y-1.5">
                    <Label htmlFor="export-session-select" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Academic Session
                    </Label>
                    {yearsLoading ? (
                        <Skeleton className="h-10 w-full rounded-md" />
                    ) : (
                        <Select value={selectedYearId} onValueChange={setSelectedYearId}>
                            <SelectTrigger id="export-session-select" className="w-full">
                                <SelectValue placeholder="Select academic session..." />
                            </SelectTrigger>
                            <SelectContent>
                                {years.map((y) => (
                                    <SelectItem key={y.id} value={y.id}>
                                        <span className="font-medium">{y.name}</span>
                                        <span className="ml-2 text-xs text-muted-foreground">
                                            ({formatSessionMonthRange(y)})
                                            {y.isCurrent || y.status === "ACTIVE" ? " • Active" : ""}
                                        </span>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/30 px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                        <Checkbox
                            id="export-select-all"
                            checked={allSelected}
                            onCheckedChange={toggleAll}
                        />
                        <Label
                            htmlFor="export-select-all"
                            className="text-sm font-semibold cursor-pointer flex items-center gap-1.5"
                        >
                            <CheckSquare className="w-4 h-4 text-primary" />
                            Select All Modules
                        </Label>
                    </div>
                    <Badge variant="secondary" className="text-xs">
                        {selectedModules.length} / {MODULE_OPTIONS.length}
                    </Badge>
                </div>

                {countsError && (
                    <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>Could not load estimated record counts, but you can still export.</span>
                    </div>
                )}

                <ScrollArea className="h-[320px] sm:h-[360px] pr-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pb-1">
                        {MODULE_OPTIONS.map((mod) => {
                            const checked = selectedModules.includes(mod.key);
                            const count = countsData?.counts?.[mod.key];
                            return (
                                <label
                                    key={mod.key}
                                    htmlFor={`export-mod-${mod.key}`}
                                    className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                                        checked
                                            ? "border-primary/50 bg-primary/5"
                                            : "border-border/60 bg-background hover:bg-muted/30"
                                    }`}
                                >
                                    <Checkbox
                                        id={`export-mod-${mod.key}`}
                                        checked={checked}
                                        onCheckedChange={() => toggleModule(mod.key)}
                                        className="mt-0.5"
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-sm font-semibold text-foreground leading-tight">
                                                {mod.label}
                                            </span>
                                            {countsLoading ? (
                                                <Skeleton className="h-4 w-10 rounded" />
                                            ) : typeof count === "number" ? (
                                                <Badge variant="outline" className="text-[11px] font-mono shrink-0">
                                                    {count.toLocaleString()}
                                                </Badge>
                                            ) : null}
                                        </div>
                                        <p className="text-xs text-muted-foreground leading-snug">
                                            {mod.description}
                                        </p>
                                        <div className="flex items-center gap-1 text-[11px] text-muted-foreground/80 font-mono">
                                            <FileSpreadsheet className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                            <span className="truncate">{mod.fileLabel}</span>
                                        </div>
                                    </div>
                                </label>
                            );
                        })}
                    </div>
                </ScrollArea>
            </div>
        </ResponsiveModal>
    );
}
