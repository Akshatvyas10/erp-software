import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    History,
    Loader2,
    ShieldCheck,
    TrendingUp,
} from "lucide-react";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form";

const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];

const REASONS = [
    "Annual Increment",
    "Promotion",
    "Correction",
    "Special Allowance",
    "Other",
] as const;

const revisionSchema = z.object({
    teacherId: z.string().min(1, "Please select a staff member"),
    newBasicSalary: z.number().positive("Must be greater than 0"),
    newAllowances: z.number().min(0, "Cannot be negative"),
    newFixedDeductions: z.number().min(0, "Cannot be negative"),
    effectiveMonth: z.string().min(1, "Select effective month"),
    effectiveYear: z.string().min(1, "Select effective year"),
    reason: z.string().min(1, "Select a reason").max(120),
    remarks: z.string().max(500).optional(),
});

type RevisionValues = z.infer<typeof revisionSchema>;

export interface RevisionTeacherOption {
    id: string;
    employeeNumber?: string;
    designation?: string;
    department?: string;
    employmentType?: string;
    salaryType?: string;
    fixedMonthlySalary?: number | string;
    hourlyRate?: number | string;
    account?: {
        firstName?: string;
        lastName?: string;
    };
}

interface SalaryRevisionRecord {
    id: string;
    teacherId: string;
    effectiveMonth: number;
    effectiveYear: number;
    salaryType: string;
    previousBasicSalary: number | string;
    newBasicSalary: number | string;
    newAllowances: number | string;
    newFixedDeductions: number | string;
    newNetEstimate: number | string;
    reason: string;
    remarks?: string | null;
    createdAt: string;
    teacher?: {
        employeeNumber?: string;
        employmentType?: string;
        account?: { firstName?: string; lastName?: string };
    };
    reviser?: {
        firstName?: string;
        lastName?: string;
    };
}

interface SalaryRevisionDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    teachers: RevisionTeacherOption[];
}

const isPermanentType = (empType?: string) =>
    empType === "full_time" || empType === "double_shift";

export function SalaryRevisionDialog({
    open,
    onOpenChange,
    teachers,
}: SalaryRevisionDialogProps) {
    const qc = useQueryClient();
    const [tab, setTab] = useState<"create" | "history">("create");
    const [confirmStep, setConfirmStep] = useState(false);

    const now = new Date();
    const form = useForm<RevisionValues>({
        resolver: zodResolver(revisionSchema),
        defaultValues: {
            teacherId: "",
            newBasicSalary: 0,
            newAllowances: 0,
            newFixedDeductions: 0,
            effectiveMonth: String(now.getMonth() + 1),
            effectiveYear: String(now.getFullYear()),
            reason: "Annual Increment",
            remarks: "",
        },
    });

    const selectedTeacherId = useWatch({ control: form.control, name: "teacherId" });
    const watchedBasic = Number(useWatch({ control: form.control, name: "newBasicSalary" }) || 0);
    const watchedAllowances = Number(useWatch({ control: form.control, name: "newAllowances" }) || 0);
    const watchedDeductions = Number(useWatch({ control: form.control, name: "newFixedDeductions" }) || 0);
    const watchedMonth = Number(useWatch({ control: form.control, name: "effectiveMonth" }) || now.getMonth() + 1);
    const watchedYear = Number(useWatch({ control: form.control, name: "effectiveYear" }) || now.getFullYear());

    const selectedTeacher = teachers.find((t) => t.id === selectedTeacherId);
    const currentBasic = selectedTeacher
        ? selectedTeacher.salaryType === "hourly"
            ? Number(selectedTeacher.hourlyRate || 0)
            : Number(selectedTeacher.fixedMonthlySalary || 0)
        : 0;

    const { data: revisions = [], isLoading: historyLoading } = useQuery<SalaryRevisionRecord[]>({
        queryKey: ["salary", "revisions", selectedTeacherId || "all"],
        queryFn: async () => {
            const params = selectedTeacherId ? `?teacherId=${selectedTeacherId}` : "";
            const res = await api.get(`/salary/revisions${params}`);
            return res.data?.data?.revisions || [];
        },
        enabled: open,
    });

    useEffect(() => {
        if (!open) {
            setConfirmStep(false);
            setTab("create");
            return;
        }
        form.reset({
            teacherId: "",
            newBasicSalary: 0,
            newAllowances: 0,
            newFixedDeductions: 0,
            effectiveMonth: String(new Date().getMonth() + 1),
            effectiveYear: String(new Date().getFullYear()),
            reason: "Annual Increment",
            remarks: "",
        });
        setConfirmStep(false);
    }, [open, form]);

    useEffect(() => {
        if (selectedTeacher) {
            const base =
                selectedTeacher.salaryType === "hourly"
                    ? Number(selectedTeacher.hourlyRate || 0)
                    : Number(selectedTeacher.fixedMonthlySalary || 0);
            form.setValue("newBasicSalary", base);
            setConfirmStep(false);
        }
    }, [selectedTeacher, form]);

    const newGross = Math.max(0, watchedBasic + watchedAllowances);
    const newNetEst = Math.max(0, newGross - watchedDeductions);
    const diffAmount = newNetEst - currentBasic;
    const diffPct = currentBasic > 0 ? ((diffAmount / currentBasic) * 100).toFixed(1) : "0.0";
    const effectiveLabel = `${MONTH_NAMES[Math.max(0, watchedMonth - 1)] || `Month ${watchedMonth}`} ${watchedYear}`;

    const mutation = useMutation({
        mutationFn: async (values: RevisionValues) => {
            const res = await api.post(`/salary/${values.teacherId}/revisions`, {
                newBasicSalary: values.newBasicSalary,
                newAllowances: values.newAllowances,
                newFixedDeductions: values.newFixedDeductions,
                effectiveMonth: Number(values.effectiveMonth),
                effectiveYear: Number(values.effectiveYear),
                reason: values.reason,
                remarks: values.remarks?.trim() || null,
            });
            return res.data;
        },
        onSuccess: () => {
            toast.success(`Salary revision saved. Applies from ${effectiveLabel}.`);
            qc.invalidateQueries({ queryKey: ["salary", "revisions"] });
            qc.invalidateQueries({ queryKey: ["salary", "slips"] });
            qc.invalidateQueries({ queryKey: ["teachers"] });
            setConfirmStep(false);
            setTab("history");
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to save salary revision")),
    });

    const handleReviewClick = async () => {
        const valid = await form.trigger();
        if (valid) setConfirmStep(true);
    };

    const sortedTeachers = [...teachers].sort((a, b) => {
        const aPerm = isPermanentType(a.employmentType) ? 0 : 1;
        const bPerm = isPermanentType(b.employmentType) ? 0 : 1;
        return aPerm - bPerm;
    });

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={onOpenChange}
            title={
                <span className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-primary shrink-0" />
                    <span>Salary Revision &amp; Increment</span>
                </span>
            }
            description="Revise staff compensation from a chosen month without altering past salary slips."
            maxWidth="sm:max-w-xl"
            footer={
                tab === "create" ? (
                    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        {confirmStep ? (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setConfirmStep(false)}
                                    disabled={mutation.isPending}
                                >
                                    Back to Edit
                                </Button>
                                <Button
                                    type="button"
                                    onClick={form.handleSubmit((v) => mutation.mutate(v))}
                                    disabled={mutation.isPending}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                                >
                                    {mutation.isPending ? (
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    ) : (
                                        <CheckCircle2 className="mr-2 h-4 w-4" />
                                    )}
                                    Confirm &amp; Save Revision
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                                    Cancel
                                </Button>
                                <Button
                                    type="button"
                                    onClick={handleReviewClick}
                                    disabled={!selectedTeacherId}
                                >
                                    Review Revision
                                </Button>
                            </>
                        )}
                    </div>
                ) : (
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Close
                    </Button>
                )
            }
        >
            <div className="space-y-4">
                {/* Mode Toggle */}
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1">
                    <button
                        type="button"
                        onClick={() => {
                            setTab("create");
                            setConfirmStep(false);
                        }}
                        className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                            tab === "create"
                                ? "bg-background text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                        New Revision
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("history")}
                        className={`rounded-lg py-1.5 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                            tab === "history"
                                ? "bg-background text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                        <History className="h-3.5 w-3.5" />
                        Revision History ({revisions.length})
                    </button>
                </div>

                {tab === "create" ? (
                    <Form {...form}>
                        <form className="space-y-4">
                            <FormField
                                control={form.control}
                                name="teacherId"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="text-xs font-semibold">Staff Member</FormLabel>
                                        <Select
                                            value={field.value}
                                            onValueChange={field.onChange}
                                            disabled={confirmStep}
                                        >
                                            <FormControl>
                                                <SelectTrigger className="h-10 rounded-xl text-xs">
                                                    <SelectValue placeholder="Select faculty / staff member..." />
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent position="popper" className="rounded-xl">
                                                {sortedTeachers.map((t) => {
                                                    const name = `${t.account?.firstName || ""} ${t.account?.lastName || ""}`.trim() || "Staff";
                                                    const perm = isPermanentType(t.employmentType);
                                                    return (
                                                        <SelectItem key={t.id} value={t.id}>
                                                            {name} ({t.employeeNumber || "EMP"}) • {perm ? "Permanent" : t.employmentType || "Staff"}
                                                        </SelectItem>
                                                    );
                                                })}
                                            </SelectContent>
                                        </Select>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            {selectedTeacher && (
                                <>
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-xs">
                                        <div className="flex items-center gap-2">
                                            <Badge
                                                variant="outline"
                                                className={
                                                    isPermanentType(selectedTeacher.employmentType)
                                                        ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/25 text-[10px]"
                                                        : "bg-amber-500/10 text-amber-600 border-amber-500/25 text-[10px]"
                                                }
                                            >
                                                {isPermanentType(selectedTeacher.employmentType)
                                                    ? "Permanent Staff"
                                                    : `Non-Permanent (${selectedTeacher.employmentType || "Staff"})`}
                                            </Badge>
                                            <span className="text-muted-foreground">
                                                {selectedTeacher.department || "General"}
                                            </span>
                                        </div>
                                        <span className="font-semibold text-foreground">
                                            Current {selectedTeacher.salaryType === "hourly" ? "Hourly Rate" : "Basic"}: ₹{currentBasic.toLocaleString("en-IN")}
                                        </span>
                                    </div>

                                    {!confirmStep ? (
                                        <>
                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                                <FormField
                                                    control={form.control}
                                                    name="newBasicSalary"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel className="text-xs">
                                                                {selectedTeacher.salaryType === "hourly" ? "New Hourly Rate (₹)" : "New Basic Salary (₹)"}
                                                            </FormLabel>
                                                            <FormControl>
                                                                <Input
                                                                    type="number"
                                                                    step="0.01"
                                                                    value={field.value}
                                                                    onChange={(e) => field.onChange(e.target.value === "" ? 0 : Number(e.target.value))}
                                                                />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                                <FormField
                                                    control={form.control}
                                                    name="newAllowances"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel className="text-xs">Allowances (₹)</FormLabel>
                                                            <FormControl>
                                                                <Input
                                                                    type="number"
                                                                    step="0.01"
                                                                    value={field.value}
                                                                    onChange={(e) => field.onChange(e.target.value === "" ? 0 : Number(e.target.value))}
                                                                />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                                <FormField
                                                    control={form.control}
                                                    name="newFixedDeductions"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel className="text-xs">Fixed Deductions (₹)</FormLabel>
                                                            <FormControl>
                                                                <Input
                                                                    type="number"
                                                                    step="0.01"
                                                                    value={field.value}
                                                                    onChange={(e) => field.onChange(e.target.value === "" ? 0 : Number(e.target.value))}
                                                                />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                            </div>

                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                                <FormField
                                                    control={form.control}
                                                    name="effectiveMonth"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel className="text-xs">Effective Month</FormLabel>
                                                            <Select value={field.value} onValueChange={field.onChange}>
                                                                <FormControl>
                                                                    <SelectTrigger className="h-9 rounded-xl text-xs">
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                </FormControl>
                                                                <SelectContent position="popper" className="rounded-xl">
                                                                    {MONTH_NAMES.map((mName, idx) => (
                                                                        <SelectItem key={idx + 1} value={String(idx + 1)}>
                                                                            {mName}
                                                                        </SelectItem>
                                                                    ))}
                                                                </SelectContent>
                                                            </Select>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                                <FormField
                                                    control={form.control}
                                                    name="effectiveYear"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel className="text-xs">Effective Year</FormLabel>
                                                            <Select value={field.value} onValueChange={field.onChange}>
                                                                <FormControl>
                                                                    <SelectTrigger className="h-9 rounded-xl text-xs">
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                </FormControl>
                                                                <SelectContent position="popper" className="rounded-xl">
                                                                    {[2025, 2026, 2027, 2028].map((y) => (
                                                                        <SelectItem key={y} value={String(y)}>
                                                                            {y}
                                                                        </SelectItem>
                                                                    ))}
                                                                </SelectContent>
                                                            </Select>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                                <FormField
                                                    control={form.control}
                                                    name="reason"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel className="text-xs">Reason</FormLabel>
                                                            <Select value={field.value} onValueChange={field.onChange}>
                                                                <FormControl>
                                                                    <SelectTrigger className="h-9 rounded-xl text-xs">
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                </FormControl>
                                                                <SelectContent position="popper" className="rounded-xl">
                                                                    {REASONS.map((r) => (
                                                                        <SelectItem key={r} value={r}>
                                                                            {r}
                                                                        </SelectItem>
                                                                    ))}
                                                                </SelectContent>
                                                            </Select>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                            </div>

                                            <FormField
                                                control={form.control}
                                                name="remarks"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel className="text-xs">Remarks (Optional)</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="e.g. Approved in annual appraisal" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </>
                                    ) : null}

                                    {/* Old vs New Comparison Card */}
                                    <div className="rounded-xl border border-border/80 bg-card p-3.5 space-y-2.5 text-xs">
                                        <div className="flex items-center justify-between">
                                            <span className="font-bold uppercase tracking-wider text-[10px] text-muted-foreground">
                                                Salary Comparison
                                            </span>
                                            <Badge
                                                className={
                                                    diffAmount >= 0
                                                        ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px]"
                                                        : "bg-rose-500/10 text-rose-600 border-rose-500/20 text-[10px]"
                                                }
                                            >
                                                {diffAmount >= 0 ? "+" : ""}₹{diffAmount.toLocaleString("en-IN")} ({diffPct}%)
                                            </Badge>
                                        </div>
                                        <div className="grid grid-cols-3 items-center gap-2 text-center bg-muted/30 rounded-lg p-2.5">
                                            <div>
                                                <p className="text-[10px] text-muted-foreground">Previous Base</p>
                                                <p className="font-bold text-sm text-foreground tabular-nums">
                                                    ₹{currentBasic.toLocaleString("en-IN")}
                                                </p>
                                            </div>
                                            <div className="flex justify-center">
                                                <ArrowRight className="h-4 w-4 text-primary" />
                                            </div>
                                            <div>
                                                <p className="text-[10px] text-muted-foreground">New Net Est.</p>
                                                <p className="font-extrabold text-sm text-emerald-600 tabular-nums">
                                                    ₹{newNetEst.toLocaleString("en-IN")}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex justify-between text-[11px] text-muted-foreground pt-1">
                                            <span>Effective From: <strong className="text-foreground">{effectiveLabel}</strong></span>
                                            <span>Reason: <strong className="text-foreground">{form.getValues("reason")}</strong></span>
                                        </div>
                                    </div>

                                    {/* Non-retroactive warning */}
                                    <Alert className="border-amber-500/30 bg-amber-500/10">
                                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                                        <AlertDescription className="text-xs text-amber-800 dark:text-amber-300">
                                            Previous salary slips will remain unchanged. New salary will apply from{" "}
                                            <strong>{effectiveLabel}</strong>.
                                        </AlertDescription>
                                    </Alert>

                                    {confirmStep && (
                                        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
                                            <ShieldCheck className="h-4 w-4 shrink-0" />
                                            <span>Click <strong>Confirm &amp; Save Revision</strong> to record this change in the audit log.</span>
                                        </div>
                                    )}
                                </>
                            )}
                        </form>
                    </Form>
                ) : (
                    <div className="space-y-2.5">
                        {historyLoading ? (
                            <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
                                <Loader2 className="h-4 w-4 animate-spin" /> Loading revision history...
                            </div>
                        ) : revisions.length === 0 ? (
                            <div className="py-8 text-center text-xs text-muted-foreground">
                                No salary revisions recorded yet.
                            </div>
                        ) : (
                            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                                {revisions.map((rev) => {
                                    const staffName = `${rev.teacher?.account?.firstName || ""} ${rev.teacher?.account?.lastName || ""}`.trim() || "Staff";
                                    const mLabel = `${MONTH_NAMES[(rev.effectiveMonth || 1) - 1] || rev.effectiveMonth} ${rev.effectiveYear}`;
                                    return (
                                        <div key={rev.id} className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-1.5 text-xs">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-bold text-foreground">{staffName}</span>
                                                <Badge variant="outline" className="text-[10px]">
                                                    From {mLabel}
                                                </Badge>
                                            </div>
                                            <div className="flex items-center justify-between text-[11px]">
                                                <span className="text-muted-foreground">
                                                    ₹{Number(rev.previousBasicSalary || 0).toLocaleString("en-IN")} →{" "}
                                                    <strong className="text-emerald-600">
                                                        ₹{Number(rev.newBasicSalary || 0).toLocaleString("en-IN")}
                                                    </strong>
                                                    {Number(rev.newAllowances || 0) > 0 && ` (+₹${Number(rev.newAllowances).toLocaleString("en-IN")} allow.)`}
                                                </span>
                                                <span className="font-medium text-foreground">{rev.reason}</span>
                                            </div>
                                            {rev.remarks && (
                                                <p className="text-[11px] text-muted-foreground italic">{rev.remarks}</p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </ResponsiveModal>
    );
}
