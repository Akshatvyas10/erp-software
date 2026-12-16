import { useState, useMemo } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Plus, UserCheck, XCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { usePermissions } from "@/store/hooks";
import { useSessionMode } from "@/hooks/useSessionMode";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";

interface TeacherItem {
    id: string;
    employeeNumber?: string;
    department?: string;
    account?: { firstName?: string; lastName?: string; email?: string };
}

interface AttendanceRecord {
    id: string;
    date: string;
    status: "present" | "absent" | "half_day" | "late" | "on_leave" | "holiday";
    checkInTime?: string | null;
    checkOutTime?: string | null;
    hoursWorked?: number | string | null;
    remarks?: string | null;
}

const markAttendanceSchema = z.object({
    date: z.string().min(1, "Date is required"),
    status: z.enum(["present", "absent", "half_day", "late", "on_leave", "holiday"]),
    checkInTime: z.string().optional(),
    checkOutTime: z.string().optional(),
    remarks: z.string().max(300, "Remarks must be under 300 characters").optional(),
});

type MarkAttendanceFormValues = z.infer<typeof markAttendanceSchema>;

export default function StaffAttendancePage() {
    const qc = useQueryClient();
    const { can } = usePermissions();
    const { isReadOnly, selectedAcademicYearId } = useSessionMode();
    const canMark = !isReadOnly && (can("teachers", "manage") || can("teachers", "update"));

    const now = new Date();
    const [selectedTeacherId, setSelectedTeacherId] = useState<string>("");
    const [month, setMonth] = useState<string>(String(now.getMonth() + 1));
    const [year, setYear] = useState<string>(String(now.getFullYear()));
    const [markOpen, setMarkOpen] = useState(false);

    const {
        register,
        control,
        handleSubmit,
        reset,
        formState: { errors },
    } = useForm<MarkAttendanceFormValues>({
        resolver: zodResolver(markAttendanceSchema),
        defaultValues: {
            date: now.toISOString().split("T")[0],
            status: "present",
            checkInTime: "08:30",
            checkOutTime: "15:30",
            remarks: "",
        },
    });

    const { data: teachers = [] } = useQuery<TeacherItem[]>({
        queryKey: ["teachers", "list-compact"],
        queryFn: async () => {
            const res = await api.get("/teachers?limit=200");
            return res.data.data?.teachers || res.data.data?.rows || [];
        },
    });

    const activeTeacherId = useMemo(
        () => selectedTeacherId || teachers[0]?.id || "",
        [selectedTeacherId, teachers]
    );

    const { data: attendanceData, isLoading } = useQuery<{
        records: AttendanceRecord[];
        summary?: Record<string, number>;
    }>({
        queryKey: ["staff-attendance", activeTeacherId, month, year, selectedAcademicYearId],
        enabled: Boolean(activeTeacherId),
        queryFn: async () => {
            const res = await api.get(
                `/attendance/teacher/${activeTeacherId}?month=${month}&year=${year}`
            );
            const data = res.data.data;
            return {
                records: data?.records || data?.attendance || (Array.isArray(data) ? data : []),
                summary: data?.summary,
            };
        },
    });

    const records = attendanceData?.records ?? [];
    const presentCount = records.filter((r) => r.status === "present" || r.status === "late").length;
    const absentCount = records.filter((r) => r.status === "absent").length;
    const halfDayCount = records.filter((r) => r.status === "half_day").length;

    const markMutation = useMutation({
        mutationFn: async (values: MarkAttendanceFormValues) => {
            await api.post("/attendance/teacher", {
                teacherId: activeTeacherId,
                date: values.date,
                status: values.status,
                checkIn: values.checkInTime || undefined,
                checkOut: values.checkOutTime || undefined,
                remarks: values.remarks || undefined,
            });
        },
        onSuccess: () => {
            toast.success("Staff attendance saved");
            qc.invalidateQueries({ queryKey: ["staff-attendance", activeTeacherId] });
            setMarkOpen(false);
            reset({
                date: new Date().toISOString().split("T")[0],
                status: "present",
                checkInTime: "08:30",
                checkOutTime: "15:30",
                remarks: "",
            });
        },
        onError: (err: unknown) => {
            toast.error(getApiErrorMessage(err, "Failed to mark staff attendance"));
        },
    });

    const getStatusBadge = (status: AttendanceRecord["status"]) => {
        switch (status) {
            case "present":
                return <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20">Present</Badge>;
            case "late":
                return <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/20">Late</Badge>;
            case "half_day":
                return <Badge className="bg-sky-500/10 text-sky-600 border-sky-500/20">Half Day</Badge>;
            case "on_leave":
                return <Badge variant="secondary">On Leave</Badge>;
            case "holiday":
                return <Badge variant="outline">Holiday</Badge>;
            default:
                return <Badge variant="destructive">Absent</Badge>;
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <PageHeader
                    title="Staff Attendance"
                    description="Track daily faculty attendance, check-in/out logs, and monthly summaries."
                />
                {canMark && activeTeacherId && (
                    <Button size="sm" onClick={() => setMarkOpen(true)} className="gap-1.5 rounded-xl self-start sm:self-auto">
                        <Plus className="h-4 w-4" />
                        Mark Attendance
                    </Button>
                )}
            </div>

            {/* Filters */}
            <Card className="rounded-2xl border-border/60">
                <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Faculty Member</Label>
                        <Select value={activeTeacherId} onValueChange={setSelectedTeacherId}>
                            <SelectTrigger className="h-9 rounded-xl text-xs">
                                <SelectValue placeholder="Select teacher" />
                            </SelectTrigger>
                            <SelectContent>
                                {teachers.map((t) => (
                                    <SelectItem key={t.id} value={t.id}>
                                        {`${t.account?.firstName || ""} ${t.account?.lastName || ""}`.trim() ||
                                            t.employeeNumber ||
                                            "Teacher"}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Month</Label>
                        <Select value={month} onValueChange={setMonth}>
                            <SelectTrigger className="h-9 rounded-xl text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                                    <SelectItem key={m} value={String(m)}>
                                        {new Date(2026, m - 1, 1).toLocaleString("en-IN", { month: "long" })}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Year</Label>
                        <Input
                            type="number"
                            value={year}
                            onChange={(e) => setYear(e.target.value)}
                            className="h-9 rounded-xl text-xs"
                        />
                    </div>
                </CardContent>
            </Card>

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                <StatCard
                    title="Present / Late"
                    value={presentCount}
                    subtitle="Recorded this month"
                    icon={CheckCircle2}
                    variant="success"
                />
                <StatCard
                    title="Half Days"
                    value={halfDayCount}
                    subtitle="Partial attendance"
                    icon={Clock}
                    variant="info"
                />
                <StatCard
                    title="Absent"
                    value={absentCount}
                    subtitle="Unpaid / leave"
                    icon={XCircle}
                    variant="destructive"
                    className="col-span-2 sm:col-span-1"
                />
            </div>

            {/* Records */}
            <Card className="rounded-2xl border-border/60">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                        <UserCheck className="h-4 w-4 text-primary" />
                        Monthly Attendance Log
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    {isLoading ? (
                        <div className="py-10 flex justify-center">
                            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : records.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-8">
                            No attendance records found for this period.
                        </p>
                    ) : (
                        <>
                            {/* Mobile Card List */}
                            <div className="md:hidden space-y-2.5">
                                {records.map((rec) => (
                                    <div key={rec.id} className="p-3.5 rounded-xl border border-border/70 bg-muted/20 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-sm text-foreground">{rec.date}</span>
                                            {getStatusBadge(rec.status)}
                                        </div>
                                        <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                                            <div>
                                                <span className="block text-[10px] uppercase font-bold">In</span>
                                                <span className="text-foreground font-medium">{rec.checkInTime || "—"}</span>
                                            </div>
                                            <div>
                                                <span className="block text-[10px] uppercase font-bold">Out</span>
                                                <span className="text-foreground font-medium">{rec.checkOutTime || "—"}</span>
                                            </div>
                                            <div>
                                                <span className="block text-[10px] uppercase font-bold">Hours</span>
                                                <span className="text-foreground font-medium">{rec.hoursWorked ?? "—"}</span>
                                            </div>
                                        </div>
                                        {rec.remarks && (
                                            <p className="text-xs text-muted-foreground border-t border-border/50 pt-1.5">{rec.remarks}</p>
                                        )}
                                    </div>
                                ))}
                            </div>

                            {/* Desktop Table */}
                            <div className="hidden md:block overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b text-left text-xs text-muted-foreground">
                                            <th className="py-2.5 pr-4">Date</th>
                                            <th className="py-2.5 pr-4">Status</th>
                                            <th className="py-2.5 pr-4">Check-In</th>
                                            <th className="py-2.5 pr-4">Check-Out</th>
                                            <th className="py-2.5 pr-4">Hours</th>
                                            <th className="py-2.5">Remarks</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {records.map((rec) => (
                                            <tr key={rec.id} className="border-b last:border-0">
                                                <td className="py-2.5 pr-4 font-medium">{rec.date}</td>
                                                <td className="py-2.5 pr-4">{getStatusBadge(rec.status)}</td>
                                                <td className="py-2.5 pr-4 text-muted-foreground">{rec.checkInTime || "—"}</td>
                                                <td className="py-2.5 pr-4 text-muted-foreground">{rec.checkOutTime || "—"}</td>
                                                <td className="py-2.5 pr-4 text-muted-foreground">{rec.hoursWorked ?? "—"}</td>
                                                <td className="py-2.5 text-muted-foreground">{rec.remarks || "—"}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </CardContent>
            </Card>

            <Dialog open={markOpen} onOpenChange={setMarkOpen}>
                <DialogContent className="rounded-2xl">
                    <DialogHeader>
                        <DialogTitle>Mark Staff Attendance</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleSubmit((values) => markMutation.mutate(values))} className="space-y-3 py-2">
                        <div>
                            <Label className="text-xs mb-1 block">Date</Label>
                            <Input type="date" {...register("date")} className="h-9 rounded-xl text-xs" />
                            {errors.date && <p className="text-[11px] text-destructive mt-1">{errors.date.message}</p>}
                        </div>
                        <div>
                            <Label className="text-xs mb-1 block">Status</Label>
                            <Controller
                                name="status"
                                control={control}
                                render={({ field }) => (
                                    <Select value={field.value} onValueChange={field.onChange}>
                                        <SelectTrigger className="h-9 rounded-xl text-xs">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="present">Present</SelectItem>
                                            <SelectItem value="late">Late</SelectItem>
                                            <SelectItem value="half_day">Half Day</SelectItem>
                                            <SelectItem value="absent">Absent</SelectItem>
                                            <SelectItem value="on_leave">On Leave</SelectItem>
                                            <SelectItem value="holiday">Holiday</SelectItem>
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                            {errors.status && <p className="text-[11px] text-destructive mt-1">{errors.status.message}</p>}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <Label className="text-xs mb-1 block">Check-In</Label>
                                <Input type="time" {...register("checkInTime")} className="h-10 sm:h-9 rounded-xl text-xs" />
                            </div>
                            <div>
                                <Label className="text-xs mb-1 block">Check-Out</Label>
                                <Input type="time" {...register("checkOutTime")} className="h-10 sm:h-9 rounded-xl text-xs" />
                            </div>
                        </div>
                        <div>
                            <Label className="text-xs mb-1 block">Remarks</Label>
                            <Input {...register("remarks")} placeholder="Optional note" className="h-9 rounded-xl text-xs" />
                            {errors.remarks && <p className="text-[11px] text-destructive mt-1">{errors.remarks.message}</p>}
                        </div>
                        <DialogFooter className="pt-2">
                            <Button type="button" variant="ghost" size="sm" onClick={() => setMarkOpen(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" size="sm" disabled={markMutation.isPending}>
                                {markMutation.isPending && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                                Save Attendance
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
