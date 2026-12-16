import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, Loader2, Save } from "lucide-react";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import type { ClassroomEnrollment } from "@/types/erp";

const CCE_GRADES = ["A+", "A", "B+", "B", "C"] as const;

interface CceRow {
    studentId: string;
    workEducation: string;
    artEducation: string;
    healthPhysical: string;
    discipline: string;
    attitudeValues: string;
    teacherRemarks: string;
}

interface CoScholasticDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    scheduleId: string | null;
    scheduleName?: string;
    enrollments: ClassroomEnrollment[];
    canEdit: boolean;
}

export function CoScholasticDialog({
    open,
    onOpenChange,
    scheduleId,
    scheduleName,
    enrollments,
    canEdit,
}: CoScholasticDialogProps) {
    const qc = useQueryClient();
    const [rows, setRows] = useState<Record<string, CceRow>>({});

    const { data: existing = [], isLoading } = useQuery<CceRow[]>({
        queryKey: ["exams", "co-scholastic", scheduleId],
        queryFn: async () => {
            const res = await api.get(`/exams/schedules/${scheduleId}/co-scholastic`);
            return res.data?.data?.assessments || [];
        },
        enabled: open && Boolean(scheduleId),
    });

    useEffect(() => {
        if (!open) return;
        const byStudent = new Map(existing.map((a) => [a.studentId, a]));
        const next: Record<string, CceRow> = {};
        for (const en of enrollments) {
            const stuId = en.student?.id || en.studentId;
            if (!stuId) continue;
            const found = byStudent.get(stuId);
            next[stuId] = {
                studentId: stuId,
                workEducation: found?.workEducation || "A",
                artEducation: found?.artEducation || "A",
                healthPhysical: found?.healthPhysical || "A",
                discipline: found?.discipline || "A",
                attitudeValues: found?.attitudeValues || "A",
                teacherRemarks: found?.teacherRemarks || "",
            };
        }
        setRows(next);
    }, [open, existing, enrollments]);

    const saveMutation = useMutation({
        mutationFn: async () => {
            if (!scheduleId) throw new Error("No schedule selected");
            await api.put(`/exams/schedules/${scheduleId}/co-scholastic`, {
                entries: Object.values(rows),
            });
        },
        onSuccess: () => {
            toast.success("Co-Scholastic (CCE) grades saved");
            qc.invalidateQueries({ queryKey: ["exams", "co-scholastic", scheduleId] });
            onOpenChange(false);
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to save CCE grades")),
    });

    const updateField = (studentId: string, field: keyof CceRow, value: string) => {
        setRows((prev) => ({
            ...prev,
            [studentId]: {
                ...(prev[studentId] || {
                    studentId,
                    workEducation: "A",
                    artEducation: "A",
                    healthPhysical: "A",
                    discipline: "A",
                    attitudeValues: "A",
                    teacherRemarks: "",
                }),
                [field]: value,
            },
        }));
    };

    const fields: Array<{ key: keyof CceRow; label: string }> = [
        { key: "workEducation", label: "Work Edu" },
        { key: "artEducation", label: "Art Edu" },
        { key: "healthPhysical", label: "Health/PE" },
        { key: "discipline", label: "Discipline" },
        { key: "attitudeValues", label: "Attitude" },
    ];

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={onOpenChange}
            title={
                <span className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-primary" />
                    <span>Co-Scholastic (CCE) Grading</span>
                </span>
            }
            description={scheduleName ? `CCE Grade Entry for ${scheduleName}` : undefined}
            maxWidth="sm:max-w-4xl"
            footer={
                <div className="flex w-full justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Close
                    </Button>
                    {canEdit && (
                        <Button
                            type="button"
                            disabled={saveMutation.isPending || Object.keys(rows).length === 0}
                            onClick={() => saveMutation.mutate()}
                        >
                            {saveMutation.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
                            Save CCE Grades
                        </Button>
                    )}
                </div>
            }
        >
            {isLoading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading CCE assessments...
                </div>
            ) : (
                <div className="space-y-3 text-xs">
                    {enrollments.map((en) => {
                        const stuId = en.student?.id || en.studentId;
                        if (!stuId) return null;
                        const row = rows[stuId];
                        if (!row) return null;
                        const name = `${en.student?.account?.firstName || ""} ${en.student?.account?.lastName || ""}`.trim() || "Student";
                        return (
                            <div key={stuId} className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-foreground">{name}</span>
                                    <span className="text-[11px] font-mono text-muted-foreground">
                                        Roll #{en.rollNumber || "—"} • {en.student?.admissionNumber || "—"}
                                    </span>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                    {fields.map((f) => (
                                        <div key={f.key} className="space-y-1">
                                            <label className="text-[10px] font-semibold text-muted-foreground">{f.label}</label>
                                            <Select
                                                value={String(row[f.key])}
                                                onValueChange={(val) => updateField(stuId, f.key, val)}
                                                disabled={!canEdit}
                                            >
                                                <SelectTrigger className="h-8 text-xs">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent position="popper">
                                                    {CCE_GRADES.map((g) => (
                                                        <SelectItem key={g} value={g}>{g}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    ))}
                                </div>
                                <Input
                                    placeholder="Class teacher remarks..."
                                    value={row.teacherRemarks}
                                    disabled={!canEdit}
                                    onChange={(e) => updateField(stuId, "teacherRemarks", e.target.value)}
                                    className="h-8 text-xs"
                                />
                            </div>
                        );
                    })}
                </div>
            )}
        </ResponsiveModal>
    );
}
