import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
    CalendarDays,
    CheckCircle2,
    Clock,
    AlertCircle,
    Loader2,
    CalendarCheck,
    ChevronRight,
    Edit3,
    Plus,
    Trash2,
    Download,
} from "lucide-react";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { useAppDispatch, useAppSelector, usePermissions } from "@/store/hooks";
import { setActiveAcademicYearId } from "@/store/slices/authSlice";
import { CreateSessionModal } from "./CreateSessionModal";
import { ActivateSessionConfirmDialog } from "./ActivateSessionConfirmDialog";
import { ExportSessionDataDialog } from "./ExportSessionDataDialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
    fetchAcademicYears,
    updateAcademicYear,
    deleteAcademicYear,
    type AcademicYear,
} from "../api/academicYearApi";
import queryKeys from "@/lib/queryKeys";
import { DatePicker } from "@/components/common/DatePicker";
import { useSessionMode } from "@/hooks/useSessionMode";
import {
    findOverlappingSession,
    formatSessionMonthRange,
    getFallbackSessionName,
} from "@/utils/academicSession";

export function AcademicYearManagerCard() {
    const queryClient = useQueryClient();
    const dispatch = useAppDispatch();
    const activeAcademicYearId = useAppSelector((s) => s.auth.activeAcademicYearId);
    const { isReadOnly, canActivateSession } = useSessionMode();
    const { can, roles = [] } = usePermissions();
    const isAdminOrSuper = roles.some((r) => ["admin", "super_admin", "super admin"].includes(String(r).toLowerCase()));
    const canCreateSession = !isReadOnly && (isAdminOrSuper || can("academic_session", "create"));
    const canEditSession = !isReadOnly && (isAdminOrSuper || can("academic_session", "status_update"));
    const canDeleteSession = !isReadOnly && (isAdminOrSuper || can("academic_session", "delete"));
    const canActivate = canActivateSession;
    const [createOpen, setCreateOpen] = useState(false);
    const [exportOpen, setExportOpen] = useState(false);
    const [editingYear, setEditingYear] = useState<AcademicYear | null>(null);
    const [confirmActivateId, setConfirmActivateId] = useState<string | null>(null);
    const [deletingYear, setDeletingYear] = useState<AcademicYear | null>(null);
    const [deletePassword, setDeletePassword] = useState("");
    const [confirmFinancialDeletion, setConfirmFinancialDeletion] = useState(false);
    const [financialCounts, setFinancialCounts] = useState<Record<string, number> | null>(null);
    const [editName, setEditName] = useState("");
    const [editStartDate, setEditStartDate] = useState("");
    const [editEndDate, setEditEndDate] = useState("");
    const [editNotes, setEditNotes] = useState("");
    const [editError, setEditError] = useState<string | null>(null);

    useEffect(() => {
        if (editingYear) {
            setEditName(editingYear.name || "");
            setEditStartDate(editingYear.startDate || "");
            setEditEndDate(editingYear.endDate || "");
            setEditNotes(editingYear.notes || "");
            setEditError(null);
        } else {
            setEditName("");
            setEditStartDate("");
            setEditEndDate("");
            setEditNotes("");
            setEditError(null);
        }
    }, [editingYear]);

    const { data: years = [], isLoading, isError } = useQuery<AcademicYear[]>({
        queryKey: ["academicYears"],
        queryFn: fetchAcademicYears,
    });

    const updateMutation = useMutation({
        mutationFn: ({ id, data }: { id: string; data: { name?: string; startDate?: string; endDate?: string; notes?: string } }) =>
            updateAcademicYear(id, data),
        onSuccess: (updated) => {
            setEditError(null);
            queryClient.invalidateQueries({ queryKey: ["academicYears"] });
            queryClient.invalidateQueries({ queryKey: ["academic-years"] });
            queryClient.invalidateQueries({ queryKey: ["currentAcademicYear"] });
            queryClient.invalidateQueries({ queryKey: queryKeys.fees.all });
            toast.success(`Academic Year ${updated.name} updated successfully.`);
            setEditingYear(null);
        },
        onError: (err: unknown) => {
            const msg = getApiErrorMessage(err, "Failed to update academic year");
            setEditError(msg);
            toast.error(msg);
        },
    });

    const currentYear = years.find((y) => y.isCurrent || y.status === "ACTIVE");

    const deleteMutation = useMutation({
        mutationFn: ({
            id,
            password,
            confirmFinancial,
        }: {
            id: string;
            password: string;
            confirmFinancial: boolean;
        }) => deleteAcademicYear(id, { password, confirmFinancialDeletion: confirmFinancial }),
        onSuccess: (res) => {
            if (activeAcademicYearId === res.sessionId && currentYear) {
                dispatch(setActiveAcademicYearId(currentYear.id));
            }
            queryClient.invalidateQueries({ queryKey: ["academicYears"] });
            queryClient.invalidateQueries({ queryKey: ["academic-years"] });
            queryClient.invalidateQueries();
            toast.success(`Academic session ${res.sessionName} and its session data were deleted.`);
            setDeletingYear(null);
            setDeletePassword("");
            setConfirmFinancialDeletion(false);
            setFinancialCounts(null);
        },
        onError: (err: unknown) => {
            const axiosErr = err as {
                response?: {
                    status?: number;
                    data?: {
                        message?: string;
                        errors?: { requiresFinancialConfirmation?: boolean; counts?: Record<string, number> };
                    };
                };
            };
            if (
                axiosErr?.response?.status === 409 &&
                axiosErr?.response?.data?.errors?.requiresFinancialConfirmation
            ) {
                setFinancialCounts(axiosErr.response.data.errors.counts ?? null);
                toast.warning(
                    axiosErr.response.data.message ||
                        "Financial records exist in this session. Check confirmation to proceed."
                );
                return;
            }
            toast.error(getApiErrorMessage(err, "Failed to delete academic session"));
        },
    });

    const getStatusBadge = (status: AcademicYear["status"], isCurrent: boolean) => {
        if (isCurrent || status === "ACTIVE") {
            return (
                <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    ACTIVE (CURRENT)
                </Badge>
            );
        }
        if (status === "UPCOMING") {
            return (
                <Badge variant="outline" className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    UPCOMING
                </Badge>
            );
        }
        return (
            <Badge variant="secondary" className="bg-muted text-muted-foreground text-[10px] font-semibold px-2 py-0.5 rounded-full">
                COMPLETED
            </Badge>
        );
    };

    const editOverlappingSession = useMemo(
        () =>
            editingYear && editStartDate && editEndDate
                ? findOverlappingSession(editStartDate, editEndDate, years, editingYear.id)
                : null,
        [editingYear, editStartDate, editEndDate, years]
    );

    const handleOpenEdit = (year: AcademicYear) => {
        setEditingYear(year);
        setEditName(year.name || "");
        setEditStartDate(year.startDate || "");
        setEditEndDate(year.endDate || "");
        setEditNotes(year.notes || "");
        setEditError(null);
    };

    const handleSaveEdit = () => {
        if (!editingYear) return;
        if (editStartDate && editEndDate && editStartDate >= editEndDate) {
            const msg = "End date must be strictly after start date";
            setEditError(msg);
            toast.error(msg);
            return;
        }
        if (editOverlappingSession) {
            const msg = `Session dates overlap with existing session "${editOverlappingSession.name}" (${editOverlappingSession.startDate} to ${editOverlappingSession.endDate}).`;
            setEditError(msg);
            toast.error(msg);
            return;
        }
        updateMutation.mutate({
            id: editingYear.id,
            data: {
                name: editName.trim(),
                startDate: editStartDate || undefined,
                endDate: editEndDate || undefined,
                notes: editNotes,
            },
        });
    };

    return (
        <Card className="rounded-2xl border-border/70 shadow-xs bg-card/60 backdrop-blur-xs overflow-hidden mb-6">
            <CardHeader className="p-4 sm:p-5 border-b border-border/50 bg-muted/20">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shadow-xs">
                            <CalendarDays className="w-4 h-4" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <CardTitle className="text-base font-bold tracking-tight">
                                    Academic Year Management
                                </CardTitle>
                                {currentYear && (
                                    <Badge className="bg-primary/15 text-primary border-primary/20 text-[10px] font-extrabold uppercase px-2 py-0.2">
                                        Current: {currentYear.name}
                                    </Badge>
                                )}
                            </div>
                            <CardDescription className="text-xs text-muted-foreground mt-0.5">
                                Automatically synchronized from Academic Calendar session boundaries. Drives classrooms, promotions, and attendance.
                            </CardDescription>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                        {isAdminOrSuper && (
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setExportOpen(true)}
                                className="gap-1.5 rounded-xl text-xs"
                            >
                                <Download className="w-3.5 h-3.5" />
                                Export Session Data
                            </Button>
                        )}
                        {canCreateSession && (
                            <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5 rounded-xl text-xs">
                                <Plus className="w-3.5 h-3.5" />
                                Create Session
                            </Button>
                        )}
                    </div>
                </div>
            </CardHeader>

            <CardContent className="p-4 sm:p-5">
                {isLoading ? (
                    <div className="space-y-3">
                        <Skeleton className="h-14 w-full rounded-xl" />
                        <Skeleton className="h-14 w-full rounded-xl" />
                    </div>
                ) : isError ? (
                    <div className="flex items-center gap-2 p-3 text-xs text-destructive bg-destructive/10 rounded-xl border border-destructive/20">
                        <AlertCircle className="w-4 h-4" />
                        <span>Failed to load academic years. Please check server connection.</span>
                    </div>
                ) : years.length === 0 ? (
                    <div className="text-center py-6 px-4 rounded-xl border border-dashed border-border/80 bg-muted/10">
                        <CalendarCheck className="w-8 h-8 text-muted-foreground/60 mx-auto mb-2" />
                        <h4 className="text-sm font-semibold text-foreground">No Academic Year Found</h4>
                        <p className="text-xs text-muted-foreground max-w-md mx-auto mt-1">
                            Save an Academic Calendar session range in the Academic Calendar setup to automatically provision your academic year.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {years.map((year) => {
                            const isCurrent = year.isCurrent || year.status === "ACTIVE";
                            return (
                                <div
                                    key={year.id}
                                    className={`relative p-3.5 rounded-xl border transition-all ${
                                        isCurrent
                                            ? "border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-950/15 shadow-xs"
                                            : "border-border/60 bg-background/50 hover:border-border"
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2 mb-2">
                                        <div>
                                            <span className="text-base font-bold text-foreground tracking-tight">
                                                {year.name}
                                            </span>
                                            <p className="text-[11px] font-medium text-primary/90">
                                                {formatSessionMonthRange(year)}
                                            </p>
                                            <p className="text-[10px] text-muted-foreground font-mono">
                                                {year.startDate} → {year.endDate}
                                            </p>
                                        </div>
                                        {getStatusBadge(year.status, isCurrent)}
                                    </div>

                                    {year.notes && (
                                        <p className="text-[11px] text-muted-foreground/80 line-clamp-1 italic mb-3">
                                            {year.notes}
                                        </p>
                                    )}

                                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40 mt-2">
                                        <div className="flex items-center gap-1">
                                            {canEditSession && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => handleOpenEdit(year)}
                                                    className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                                                >
                                                    <Edit3 className="w-3 h-3 mr-1" />
                                                    Edit
                                                </Button>
                                            )}
                                            {canDeleteSession && !isCurrent && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => {
                                                        setDeletingYear(year);
                                                        setDeletePassword("");
                                                        setConfirmFinancialDeletion(false);
                                                        setFinancialCounts(null);
                                                    }}
                                                    className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                                                >
                                                    <Trash2 className="w-3 h-3 mr-1" />
                                                    Delete
                                                </Button>
                                            )}
                                        </div>

                                        {!isCurrent && canActivate && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => setConfirmActivateId(year.id)}
                                                className="h-7 px-2.5 text-xs font-semibold rounded-lg border-primary/30 text-primary hover:bg-primary/10"
                                            >
                                                Activate Year
                                                <ChevronRight className="w-3 h-3 ml-1" />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </CardContent>

            {/* Confirm Activation Modal (ID + Password + Permission) */}
            <ActivateSessionConfirmDialog
                open={!!confirmActivateId}
                onOpenChange={(open) => !open && setConfirmActivateId(null)}
                sessionId={confirmActivateId}
                sessionName={years.find((y) => y.id === confirmActivateId)?.name}
                canActivate={canActivate}
            />

            {/* Edit Year Modal */}
            <ResponsiveModal
                open={!!editingYear}
                onOpenChange={(open) => !open && setEditingYear(null)}
                title={`Edit Session ${editingYear?.name ?? ""}`}
                description="Update display label or administration notes"
            >
                <div key={editingYear?.id ?? "edit-year"} className="space-y-4 py-2">
                    {editingYear && (
                        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-muted/40 border border-border/60 text-xs">
                            <span className="text-muted-foreground font-medium">
                                {formatSessionMonthRange(editingYear) || editingYear.name}
                            </span>
                            {getStatusBadge(editingYear.status, editingYear.isCurrent || editingYear.status === "ACTIVE")}
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <label className="text-xs font-bold text-foreground">Display Label / Name</label>
                        <Input
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="h-9 text-xs rounded-xl"
                            placeholder={`e.g. ${getFallbackSessionName()}`}
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-foreground">Start Date</label>
                            <DatePicker
                                value={editStartDate}
                                onChange={(val) => {
                                    setEditError(null);
                                    setEditStartDate(val);
                                }}
                                placeholder="Pick start date"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-foreground">End Date</label>
                            <DatePicker
                                value={editEndDate}
                                onChange={(val) => {
                                    setEditError(null);
                                    setEditEndDate(val);
                                }}
                                placeholder="Pick end date"
                            />
                        </div>
                    </div>

                    {editStartDate && editEndDate && (
                        <p className="text-[11px] text-muted-foreground bg-muted/40 border border-border/60 rounded-lg px-2.5 py-1.5">
                            Session Months:{" "}
                            <strong className="text-foreground">
                                {formatSessionMonthRange({ startDate: editStartDate, endDate: editEndDate })}
                            </strong>
                        </p>
                    )}

                    {editOverlappingSession && (
                        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-destructive/10 border border-destructive/25 text-xs text-destructive">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                                Dates overlap with existing session{" "}
                                <strong>{editOverlappingSession.name}</strong> ({editOverlappingSession.startDate}{" "}
                                to {editOverlappingSession.endDate}).
                            </span>
                        </div>
                    )}

                    {editError && !editOverlappingSession && (
                        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-destructive/10 border border-destructive/25 text-xs text-destructive">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{editError}</span>
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <label className="text-xs font-bold text-foreground">Admin Notes</label>
                        <Textarea
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            className="text-xs rounded-xl min-h-[70px]"
                            placeholder="Optional metadata or school term information"
                        />
                    </div>

                    <div className="flex justify-end gap-2 pt-3 border-t border-border/70">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingYear(null)}
                            className="rounded-xl text-xs font-bold"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={updateMutation.isPending || !editName.trim() || Boolean(editOverlappingSession)}
                            onClick={handleSaveEdit}
                            className="rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/95"
                        >
                            {updateMutation.isPending && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                            )}
                            Save Changes
                        </Button>
                    </div>
                </div>
            </ResponsiveModal>
            <CreateSessionModal
                open={createOpen}
                onOpenChange={setCreateOpen}
                existingYears={years}
            />

            {/* Confirm Cascading Session Deletion Modal */}
            <ResponsiveModal
                open={!!deletingYear}
                onOpenChange={(open) => {
                    if (!open && !deleteMutation.isPending) {
                        setDeletingYear(null);
                        setDeletePassword("");
                        setConfirmFinancialDeletion(false);
                        setFinancialCounts(null);
                    }
                }}
                title={`Delete Session ${deletingYear?.name ?? ""}`}
                description="Permanently delete this inactive session and all data scoped to it"
            >
                <div className="space-y-4 py-2">
                    <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                            <p className="font-semibold">Permanent Session Data Deletion</p>
                            <p>
                                Deleting <strong>{deletingYear?.name}</strong> will permanently remove all
                                classrooms, enrollments, timetables, homework, exams, attendance, calendar events,
                                and fee records belonging to this session. Master profiles (students, teachers,
                                subjects, users) will be preserved.
                            </p>
                        </div>
                    </div>

                    {financialCounts && (
                        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 space-y-2">
                            <p className="font-semibold">
                                Financial records detected ({financialCounts.invoices ?? 0} invoices,{" "}
                                {financialCounts.payments ?? 0} payments, {financialCounts.classrooms ?? 0}{" "}
                                classrooms)
                            </p>
                            <label className="flex items-start gap-2 cursor-pointer">
                                <Checkbox
                                    checked={confirmFinancialDeletion}
                                    onCheckedChange={(v) => setConfirmFinancialDeletion(Boolean(v))}
                                />
                                <span>
                                    I understand this will permanently delete all invoices and fee payments for{" "}
                                    <strong>{deletingYear?.name}</strong>.
                                </span>
                            </label>
                        </div>
                    )}

                    <div>
                        <label className="text-xs font-semibold text-foreground mb-1 block">
                            Confirm your password
                        </label>
                        <Input
                            type="password"
                            value={deletePassword}
                            onChange={(e) => setDeletePassword(e.target.value)}
                            placeholder="Enter your account password"
                            className="h-9 text-xs rounded-xl"
                            autoComplete="current-password"
                        />
                    </div>

                    <div className="flex justify-end gap-2 pt-3 border-t border-border/70">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={deleteMutation.isPending}
                            onClick={() => setDeletingYear(null)}
                            className="rounded-xl text-xs font-bold"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={
                                deleteMutation.isPending ||
                                !deletePassword.trim() ||
                                (Boolean(financialCounts) && !confirmFinancialDeletion)
                            }
                            onClick={() =>
                                deletingYear &&
                                deleteMutation.mutate({
                                    id: deletingYear.id,
                                    password: deletePassword,
                                    confirmFinancial: confirmFinancialDeletion,
                                })
                            }
                            className="rounded-xl text-xs font-bold"
                        >
                            {deleteMutation.isPending && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                            )}
                            Delete Session
                        </Button>
                    </div>
                </div>
            </ResponsiveModal>

            <ExportSessionDataDialog
                open={exportOpen}
                onOpenChange={setExportOpen}
                initialAcademicYearId={activeAcademicYearId}
            />
        </Card>
    );
}
