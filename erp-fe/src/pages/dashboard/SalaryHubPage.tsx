import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog";
import {
    DollarSign,
    CheckCircle2,
    Clock,
    Printer,
    Mail,
    Loader2,
    Plus,
    Download,
    Settings2,
    TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { StatCard } from "@/components/common/StatCard";
import { Checkbox } from "@/components/ui/checkbox";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { useSessionMode } from "@/hooks/useSessionMode";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { StatutoryConfigDialog } from "@/features/payroll/components/StatutoryConfigDialog";
import { MarkSalaryPaidDialog, type PayoutSlipTarget } from "@/features/payroll/components/MarkSalaryPaidDialog";
import { SalaryRevisionDialog, type RevisionTeacherOption } from "@/features/payroll/components/SalaryRevisionDialog";

interface SalarySlipItem {
    id: string;
    month?: number | string;
    year?: number | string;
    basicSalary?: number | string;
    baseSalary?: number | string;
    grossSalary?: number | string;
    totalAllowances?: number | string;
    totalWorkingDays?: number;
    presentDays?: number;
    halfDays?: number;
    leaveDays?: number;
    absentDays?: number;
    absentDeduction?: number | string;
    unpaidLeaveDeduction?: number | string;
    pfDeduction?: number | string;
    esiDeduction?: number | string;
    tdsDeduction?: number | string;
    professionalTax?: number | string;
    otherDeductions?: number | string;
    totalDeductions?: number | string;
    netSalary?: number | string;
    bankName?: string | null;
    accountNumber?: string | null;
    ifscCode?: string | null;
    paymentStatus?: string;
    paymentDate?: string | null;
    paidFromAccount?: {
        bankName?: string;
        accountHolderName?: string;
        maskedAccountNumber?: string;
        ifscCode?: string;
        branchName?: string;
    } | null;
    teacher?: {
        teacherId?: string;
        employeeNumber?: string;
        department?: string;
        designation?: string;
        bankName?: string | null;
        bankBranch?: string | null;
        accountNumber?: string | null;
        ifscCode?: string | null;
        account?: {
            firstName?: string;
            lastName?: string;
            email?: string;
        };
    };
}

export default function SalaryHubPage() {
    const qc = useQueryClient();
    const { isReadOnly, selectedAcademicYearId } = useSessionMode();
    const [selectedMonth, setSelectedMonth] = useState(String(new Date().getMonth() + 1));
    const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
    const [statutoryOpen, setStatutoryOpen] = useState(false);
    const [markPaidOpen, setMarkPaidOpen] = useState(false);
    const [revisionOpen, setRevisionOpen] = useState(false);
    const [isExportingNeft, setIsExportingNeft] = useState(false);

    const handleExportNeft = async () => {
        try {
            setIsExportingNeft(true);
            const res = await api.get("/salary/neft-export", {
                params: { month: selectedMonth, year: selectedYear },
                responseType: "blob",
            });
            const url = window.URL.createObjectURL(new Blob([res.data]));
            const a = document.createElement("a");
            a.href = url;
            a.download = `salary_neft_${selectedYear}_${selectedMonth.padStart(2, "0")}.csv`;
            a.click();
            window.URL.revokeObjectURL(url);
            toast.success("Bank NEFT CSV exported");
        } catch (err) {
            toast.error(getApiErrorMessage(err, "Failed to export NEFT CSV"));
        } finally {
            setIsExportingNeft(false);
        }
    };
    const [statusFilter, setStatusFilter] = useState("all");
    const [activeSlip, setActiveSlip] = useState<SalarySlipItem | null>(null);
    const [generateOpen, setGenerateOpen] = useState(false);
    const [selectedTeacherId, setSelectedTeacherId] = useState("");
    const [selectedSlipIds, setSelectedSlipIds] = useState<string[]>([]);
    const [payoutTargets, setPayoutTargets] = useState<PayoutSlipTarget[]>([]);

    const { data: slipsData } = useQuery<{ salarySlips?: SalarySlipItem[]; slips?: SalarySlipItem[] }>({
        queryKey: ["salary", "slips", selectedMonth, selectedYear, statusFilter, selectedAcademicYearId],
        queryFn: async () => {
            const params = new URLSearchParams({
                month: selectedMonth,
                year: selectedYear,
            });
            if (statusFilter !== "all") params.append("status", statusFilter);
            const res = await api.get(`/salary?${params.toString()}`);
            return res.data.data;
        },
    });

    const emailSlipMutation = useMutation({
        mutationFn: async (slipId: string) => {
            return await api.post(`/salary/slip/${slipId}/email`);
        },
        onSuccess: (res) => {
            toast.success(res.data?.message || "Salary slip email queued successfully");
        },
        onError: (err: unknown) => {
            toast.error(getApiErrorMessage(err, "Failed to queue salary slip email"));
        },
    });

    const { data: teachersList = [] } = useQuery<RevisionTeacherOption[]>({
        queryKey: ["teachers", "payroll-list"],
        queryFn: async () => {
            const res = await api.get("/teachers?limit=200");
            return res.data.data?.teachers || res.data.data || [];
        },
        enabled: generateOpen || revisionOpen,
    });

    const { data: previewData, isLoading: previewLoading } = useQuery<{
        totalWorkingDays?: number;
        presentDays?: number;
        absentDays?: number;
        halfDays?: number;
        grossSalary?: number;
        totalDeductions?: number;
        netSalary?: number;
    }>({
        queryKey: ["salary", "preview", selectedTeacherId, selectedMonth, selectedYear],
        queryFn: async () => {
            const res = await api.get(`/salary/${selectedTeacherId}/preview?month=${selectedMonth}&year=${selectedYear}`);
            return res.data.data?.calculation || res.data.data?.preview || res.data.data;
        },
        enabled: generateOpen && Boolean(selectedTeacherId),
    });

    const generateSlipMutation = useMutation({
        mutationFn: async (teacherId: string) => {
            return await api.post(`/salary/${teacherId}/generate`, {
                month: Number(selectedMonth),
                year: Number(selectedYear),
            });
        },
        onSuccess: () => {
            toast.success("Salary slip generated successfully");
            qc.invalidateQueries({ queryKey: ["salary", "slips"] });
            setGenerateOpen(false);
            setSelectedTeacherId("");
        },
        onError: (err: unknown) => {
            toast.error(getApiErrorMessage(err, "Failed to generate salary slip"));
        },
    });

    const generateBatchMutation = useMutation({
        mutationFn: async () => {
            const results = await Promise.allSettled(
                teachersList.map((t) =>
                    api.post(`/salary/${t.id}/generate`, {
                        month: Number(selectedMonth),
                        year: Number(selectedYear),
                    })
                )
            );
            const succeeded = results.filter((r) => r.status === "fulfilled").length;
            return { succeeded, total: teachersList.length };
        },
        onSuccess: ({ succeeded, total }) => {
            toast.success(`Generated salary slips for ${succeeded} of ${total} faculty members`);
            qc.invalidateQueries({ queryKey: ["salary", "slips"] });
            setGenerateOpen(false);
        },
        onError: (err: unknown) => {
            toast.error(getApiErrorMessage(err, "Batch payroll generation failed"));
        },
    });

    const slips: SalarySlipItem[] = slipsData?.salarySlips || slipsData?.slips || [];
    const unpaidSlips = slips.filter((s) => s.paymentStatus !== "paid");
    const allUnpaidSelected =
        unpaidSlips.length > 0 && unpaidSlips.every((s) => selectedSlipIds.includes(s.id));

    const toPayoutTarget = (slip: SalarySlipItem): PayoutSlipTarget => {
        const acc = slip.teacher?.account;
        const teacherName = acc ? `${acc.firstName || ""} ${acc.lastName || ""}`.trim() || "Faculty" : "Faculty";
        return {
            id: slip.id,
            teacherName,
            netSalary: slip.netSalary ?? 0,
            periodLabel: `${String(slip.month || selectedMonth).padStart(2, "0")}/${slip.year || selectedYear}`,
        };
    };

    const toggleSlipSelection = (id: string) => {
        setSelectedSlipIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    };

    const toggleSelectAllUnpaid = () => {
        if (allUnpaidSelected) {
            setSelectedSlipIds([]);
        } else {
            setSelectedSlipIds(unpaidSlips.map((s) => s.id));
        }
    };

    const openPayoutForSlips = (targets: PayoutSlipTarget[]) => {
        if (targets.length === 0) return;
        setPayoutTargets(targets);
        setMarkPaidOpen(true);
    };

    const selectedUnpaidTargets = unpaidSlips
        .filter((s) => selectedSlipIds.includes(s.id))
        .map(toPayoutTarget);

    const selectedTotalAmount = selectedUnpaidTargets.reduce(
        (sum, t) => sum + Number(t.netSalary || 0),
        0
    );

    const totalDisbursed = slips.reduce((sum, s) => sum + Number(s.netSalary || 0), 0);
    const paidCount = slips.filter((s) => s.paymentStatus === "paid").length;
    const pendingCount = slips.filter((s) => s.paymentStatus === "pending").length;

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl md:text-2xl font-extrabold tracking-tight text-foreground">
                        Payroll & Salary Management
                    </h1>
                    <p className="text-xs text-muted-foreground">
                        Review faculty monthly payroll, disburse salary slips, and manage compensation status.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                        <SelectTrigger className="w-32 h-9 rounded-xl text-xs bg-card">
                            <SelectValue placeholder="Month" />
                        </SelectTrigger>
                        <SelectContent position="popper" className="rounded-xl">
                            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                                <SelectItem key={m} value={String(m)}>
                                    Month {m}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <Select value={selectedYear} onValueChange={setSelectedYear}>
                        <SelectTrigger className="w-28 h-9 rounded-xl text-xs bg-card">
                            <SelectValue placeholder="Year" />
                        </SelectTrigger>
                        <SelectContent position="popper" className="rounded-xl">
                            {[2025, 2026, 2027].map((y) => (
                                <SelectItem key={y} value={String(y)}>
                                    {y}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <Button
                        variant="outline"
                        size="sm"
                        onClick={handleExportNeft}
                        disabled={isExportingNeft}
                        className="h-9 rounded-xl text-xs gap-1.5 font-semibold"
                    >
                        {isExportingNeft ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                            <Download className="h-3.5 w-3.5" />
                        )}
                        Bank NEFT CSV
                    </Button>

                    {!isReadOnly && (
                        <>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setRevisionOpen(true)}
                                className="h-9 rounded-xl text-xs gap-1.5 font-semibold"
                            >
                                <TrendingUp className="h-3.5 w-3.5" />
                                Salary Revision
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setStatutoryOpen(true)}
                                className="h-9 rounded-xl text-xs gap-1.5 font-semibold"
                            >
                                <Settings2 className="h-3.5 w-3.5" />
                                Statutory Rules
                            </Button>
                            <Button
                                size="sm"
                                onClick={() => setGenerateOpen(true)}
                                className="h-9 rounded-xl text-xs gap-1.5 font-semibold"
                            >
                                <Plus className="h-3.5 w-3.5" /> Generate Slip
                            </Button>
                        </>
                    )}
                </div>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                <StatCard
                    title="Monthly Payroll"
                    value={`₹${totalDisbursed.toLocaleString("en-IN")}`}
                    subtitle="Total net payable"
                    icon={DollarSign}
                    variant="success"
                    className="col-span-2 sm:col-span-1"
                />
                <StatCard
                    title="Disbursed (Paid)"
                    value={paidCount}
                    subtitle="Completed slips"
                    icon={CheckCircle2}
                    variant="info"
                />
                <StatCard
                    title="Pending Approval"
                    value={pendingCount}
                    subtitle="Awaiting payout"
                    icon={Clock}
                    variant="warning"
                />
            </div>

            {/* Salary Slips Table */}
            <Card className="rounded-2xl border-border/80 bg-card overflow-hidden">
                <CardHeader className="p-4 border-b border-border/60 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <CardTitle className="text-sm font-bold text-foreground">Staff Salary Slips</CardTitle>
                        <CardDescription className="text-xs text-muted-foreground">
                            Generated compensation records for Month {selectedMonth}, {selectedYear}
                        </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {!isReadOnly && selectedUnpaidTargets.length > 0 && (
                            <Button
                                size="sm"
                                onClick={() => openPayoutForSlips(selectedUnpaidTargets)}
                                className="h-8 rounded-lg text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5"
                            >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Bulk Pay ({selectedUnpaidTargets.length}) • ₹{selectedTotalAmount.toLocaleString("en-IN")}
                            </Button>
                        )}
                        <Select value={statusFilter} onValueChange={setStatusFilter}>
                            <SelectTrigger className="w-32 h-8 rounded-lg text-xs bg-background">
                                <SelectValue placeholder="All Status" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                                <SelectItem value="all">All Status</SelectItem>
                                <SelectItem value="pending">Pending</SelectItem>
                                <SelectItem value="paid">Paid</SelectItem>
                                <SelectItem value="on_hold">On Hold</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </CardHeader>

                <CardContent className="p-0">
                    {/* Mobile Card View */}
                    <div className="md:hidden divide-y divide-border/60">
                        {!isReadOnly && unpaidSlips.length > 0 && (
                            <div className="px-4 py-2.5 bg-muted/30 flex items-center justify-between text-xs">
                                <label className="flex items-center gap-2 font-semibold text-foreground cursor-pointer">
                                    <Checkbox
                                        checked={allUnpaidSelected}
                                        onCheckedChange={toggleSelectAllUnpaid}
                                        aria-label="Select all unpaid slips"
                                    />
                                    Select All Unpaid ({unpaidSlips.length})
                                </label>
                                {selectedUnpaidTargets.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setSelectedSlipIds([])}
                                        className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
                                    >
                                        Clear
                                    </button>
                                )}
                            </div>
                        )}
                        {slips.map((slip) => {
                            const teacher = slip.teacher;
                            const account = teacher?.account;
                            const name = account ? `${account.firstName} ${account.lastName}` : "Faculty";
                            const isPaid = slip.paymentStatus === "paid";
                            const isSelected = selectedSlipIds.includes(slip.id);
                            return (
                                <div key={slip.id} className="p-4 space-y-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-start gap-2.5 min-w-0">
                                            {!isReadOnly && !isPaid && (
                                                <Checkbox
                                                    checked={isSelected}
                                                    onCheckedChange={() => toggleSlipSelection(slip.id)}
                                                    aria-label={`Select ${name}`}
                                                    className="mt-0.5"
                                                />
                                            )}
                                            <div className="min-w-0">
                                                <p className="font-bold text-sm text-foreground truncate">{name}</p>
                                                <p className="text-[11px] text-muted-foreground font-mono">
                                                    {teacher?.employeeNumber || "EMP"} • {teacher?.department || "General"}
                                                </p>
                                            </div>
                                        </div>
                                        {isPaid ? (
                                            <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px] font-bold shrink-0">
                                                Paid
                                            </Badge>
                                        ) : slip.paymentStatus === "on_hold" ? (
                                            <Badge className="bg-rose-500/10 text-rose-600 border-rose-500/20 text-[10px] font-bold shrink-0">
                                                On Hold
                                            </Badge>
                                        ) : (
                                            <Badge variant="outline" className="text-amber-600 border-amber-500/30 text-[10px] font-bold shrink-0">
                                                Pending
                                            </Badge>
                                        )}
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-xs bg-muted/30 p-2.5 rounded-xl">
                                        <div>
                                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">Base</span>
                                            <span className="font-semibold text-foreground">₹{Number(slip.baseSalary || 0).toLocaleString("en-IN")}</span>
                                        </div>
                                        <div>
                                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">Net Payable</span>
                                            <span className="font-extrabold text-foreground">₹{Number(slip.netSalary || 0).toLocaleString("en-IN")}</span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            {!isPaid && !isReadOnly && (
                                                <Button
                                                    size="sm"
                                                    onClick={() => openPayoutForSlips([toPayoutTarget(slip)])}
                                                    className="h-8 text-xs rounded-xl px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                                                >
                                                    Pay
                                                </Button>
                                            )}
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => setActiveSlip(slip)}
                                                className="h-8 text-xs rounded-xl px-2.5 font-semibold"
                                            >
                                                View
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Desktop Table View */}
                    <div className="hidden md:block divide-y divide-border/60">
                        <div className="grid grid-cols-12 px-4 py-2.5 bg-muted/40 text-[10px] font-bold uppercase text-muted-foreground items-center">
                            <div className="col-span-4 flex items-center gap-2.5">
                                {!isReadOnly && unpaidSlips.length > 0 && (
                                    <Checkbox
                                        checked={allUnpaidSelected}
                                        onCheckedChange={toggleSelectAllUnpaid}
                                        aria-label="Select all unpaid slips"
                                    />
                                )}
                                <span>Teacher / Employee</span>
                            </div>
                            <div className="col-span-2 text-right">Base Salary</div>
                            <div className="col-span-2 text-right">Net Payable</div>
                            <div className="col-span-2 text-center">Status</div>
                            <div className="col-span-2 text-right">Action</div>
                        </div>

                        {slips.map((slip) => {
                            const teacher = slip.teacher;
                            const account = teacher?.account;
                            const name = account ? `${account.firstName} ${account.lastName}` : "Faculty";
                            const isPaid = slip.paymentStatus === "paid";
                            const isSelected = selectedSlipIds.includes(slip.id);
                            return (
                                <div key={slip.id} className="grid grid-cols-12 px-4 py-3 items-center text-xs hover:bg-muted/30 transition-colors">
                                    <div className="col-span-4 flex items-center gap-2.5 min-w-0">
                                        {!isReadOnly && (
                                            <Checkbox
                                                checked={isSelected}
                                                disabled={isPaid}
                                                onCheckedChange={() => toggleSlipSelection(slip.id)}
                                                aria-label={`Select ${name}`}
                                            />
                                        )}
                                        <div className="min-w-0">
                                            <p className="font-bold text-foreground truncate">{name}</p>
                                            <p className="text-[10px] text-muted-foreground font-mono truncate">
                                                {teacher?.employeeNumber || "EMP"} • {teacher?.department || "General"}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="col-span-2 text-right font-medium text-muted-foreground">
                                        ₹{Number(slip.grossSalary ?? slip.basicSalary ?? slip.baseSalary ?? 0).toLocaleString("en-IN")}
                                    </div>

                                    <div className="col-span-2 text-right font-extrabold text-foreground">
                                        ₹{Number(slip.netSalary || 0).toLocaleString("en-IN")}
                                    </div>

                                    <div className="col-span-2 text-center">
                                        {isPaid ? (
                                            <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px] font-bold">
                                                Paid
                                            </Badge>
                                        ) : slip.paymentStatus === "on_hold" ? (
                                            <Badge className="bg-rose-500/10 text-rose-600 border-rose-500/20 text-[10px] font-bold">
                                                On Hold
                                            </Badge>
                                        ) : (
                                            <Badge variant="outline" className="text-amber-600 border-amber-500/30 text-[10px] font-bold">
                                                Pending
                                            </Badge>
                                        )}
                                    </div>

                                    <div className="col-span-2 flex items-center justify-end gap-1.5">
                                        {!isPaid && !isReadOnly && (
                                            <Button
                                                size="sm"
                                                onClick={() => openPayoutForSlips([toPayoutTarget(slip)])}
                                                className="h-7 text-xs rounded-lg px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                                            >
                                                Paid
                                            </Button>
                                        )}
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setActiveSlip(slip)}
                                            className="h-7 text-xs rounded-lg px-2"
                                        >
                                            View Slip
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}

                        {slips.length === 0 && (
                            <div className="py-12 text-center space-y-2">
                                <DollarSign className="h-7 w-7 text-muted-foreground mx-auto" />
                                <p className="text-sm font-semibold text-foreground">No Salary Slips Generated</p>
                                <p className="text-xs text-muted-foreground">Select month and year or generate batch salary.</p>
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* Slip Detail & Print Modal */}
            <ResponsiveModal
                open={Boolean(activeSlip)}
                onOpenChange={(open) => !open && setActiveSlip(null)}
                title={
                    <span className="flex items-center gap-2">
                        <DollarSign className="h-4 w-4 text-primary shrink-0" />
                        <span>Salary Slip Details</span>
                    </span>
                }
                description={
                    activeSlip
                        ? `Month ${activeSlip.month}, ${activeSlip.year} • Reference: ${activeSlip.id?.slice(0, 8)}`
                        : undefined
                }
                maxWidth="sm:max-w-xl"
                footer={
                    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => window.print()}
                                className="h-9 rounded-xl text-xs gap-1.5"
                            >
                                <Printer className="h-3.5 w-3.5" /> Print
                            </Button>
                            {activeSlip && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={isReadOnly || emailSlipMutation.isPending}
                                    onClick={() => emailSlipMutation.mutate(activeSlip.id)}
                                    className="h-9 rounded-xl text-xs gap-1.5"
                                >
                                    {emailSlipMutation.isPending ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <Mail className="h-3.5 w-3.5" />
                                    )}
                                    Email Slip
                                </Button>
                            )}
                        </div>

                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setActiveSlip(null)}
                                className="h-9 rounded-xl text-xs"
                            >
                                Close
                            </Button>
                            {activeSlip && activeSlip.paymentStatus !== "paid" && !isReadOnly && (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => openPayoutForSlips([toPayoutTarget(activeSlip)])}
                                    className="h-9 rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                                >
                                    Mark as Paid
                                </Button>
                            )}
                        </div>
                    </div>
                }
            >
                {activeSlip && (
                    <div
                        data-printable-document
                        className="space-y-4 text-xs print:bg-white print:text-slate-900 print:p-6"
                    >
                        <div className="hidden print:block text-center border-b border-slate-300 pb-3">
                            <h2 className="text-lg font-bold text-slate-900">Official Salary Slip</h2>
                            <p className="text-xs text-slate-600">
                                Period: {String(activeSlip.month).padStart(2, "0")}/{activeSlip.year} • Ref: {activeSlip.id.slice(0, 8)}
                            </p>
                        </div>

                        {/* Employee & Bank Summary Card */}
                        <div className="p-3.5 sm:p-4 rounded-xl bg-muted/40 border border-border/70 space-y-3 print:bg-slate-50 print:border-slate-300">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <p className="font-bold text-sm sm:text-base text-foreground print:text-slate-900 truncate">
                                        {activeSlip.teacher?.account?.firstName} {activeSlip.teacher?.account?.lastName}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground print:text-slate-600">
                                        {activeSlip.teacher?.designation || "Faculty"} • {activeSlip.teacher?.department || "General"}
                                    </p>
                                </div>
                                <Badge
                                    className={
                                        activeSlip.paymentStatus === "paid"
                                            ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 shrink-0"
                                            : "bg-amber-500/10 text-amber-600 border-amber-500/20 shrink-0"
                                    }
                                >
                                    {activeSlip.paymentStatus?.toUpperCase()}
                                </Badge>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-2.5 border-t border-border/50 text-[11px]">
                                <div className="flex items-center justify-between sm:block">
                                    <span className="text-muted-foreground">Teacher ID: </span>
                                    <span className="font-mono font-semibold text-foreground">{activeSlip.teacher?.teacherId || "—"}</span>
                                </div>
                                <div className="flex items-center justify-between sm:block">
                                    <span className="text-muted-foreground">Emp No: </span>
                                    <span className="font-mono font-semibold text-foreground">{activeSlip.teacher?.employeeNumber || "—"}</span>
                                </div>
                                <div className="sm:col-span-2 flex items-center justify-between sm:block gap-2">
                                    <span className="text-muted-foreground shrink-0">Email: </span>
                                    <span className="font-medium text-foreground break-all">{activeSlip.teacher?.account?.email || "—"}</span>
                                </div>
                                <div className="flex items-center justify-between sm:block">
                                    <span className="text-muted-foreground">Bank: </span>
                                    <span className="font-medium text-foreground">{activeSlip.bankName || activeSlip.teacher?.bankName || "—"}</span>
                                </div>
                                <div className="flex items-center justify-between sm:block">
                                    <span className="text-muted-foreground">Branch: </span>
                                    <span className="font-medium text-foreground">{activeSlip.teacher?.bankBranch || "—"}</span>
                                </div>
                                <div className="flex items-center justify-between sm:block">
                                    <span className="text-muted-foreground">Account No: </span>
                                    <span className="font-mono font-semibold text-foreground">{activeSlip.accountNumber || activeSlip.teacher?.accountNumber || "—"}</span>
                                </div>
                                <div className="flex items-center justify-between sm:block">
                                    <span className="text-muted-foreground">IFSC Code: </span>
                                    <span className="font-mono font-semibold text-foreground">{activeSlip.ifscCode || activeSlip.teacher?.ifscCode || "—"}</span>
                                </div>
                                {activeSlip.paymentDate && (
                                    <div className="sm:col-span-2 flex items-center justify-between sm:block">
                                        <span className="text-muted-foreground">Payment Date: </span>
                                        <span className="font-mono font-medium text-foreground">{activeSlip.paymentDate}</span>
                                    </div>
                                )}
                                {activeSlip.paidFromAccount?.bankName && (
                                    <div className="sm:col-span-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-2 text-[11px]">
                                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Paid From: </span>
                                        <span className="font-semibold text-foreground">
                                            {activeSlip.paidFromAccount.accountHolderName
                                                ? `${activeSlip.paidFromAccount.accountHolderName} / `
                                                : ""}
                                            {activeSlip.paidFromAccount.bankName} ({activeSlip.paidFromAccount.maskedAccountNumber || "••••"})
                                            {activeSlip.paidFromAccount.ifscCode ? ` • ${activeSlip.paidFromAccount.ifscCode}` : ""}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Attendance Strip */}
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 rounded-xl border border-border/60 bg-card p-3 text-center text-[11px] print:border-slate-300">
                            <div>
                                <p className="text-muted-foreground">Working</p>
                                <p className="font-bold text-foreground tabular-nums">{activeSlip.totalWorkingDays ?? 0}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Present</p>
                                <p className="font-bold text-emerald-600 tabular-nums">{activeSlip.presentDays ?? 0}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Half</p>
                                <p className="font-bold text-foreground tabular-nums">{activeSlip.halfDays ?? 0}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Leave</p>
                                <p className="font-bold text-amber-600 tabular-nums">{activeSlip.leaveDays ?? 0}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Absent</p>
                                <p className="font-bold text-rose-600 tabular-nums">{activeSlip.absentDays ?? 0}</p>
                            </div>
                        </div>

                        {/* Earnings & Deductions Breakdown */}
                        <div className="rounded-xl border border-border/60 divide-y divide-border/60 overflow-hidden print:border-slate-300">
                            <div className="p-3.5 space-y-2">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                    Earnings &amp; Deductions
                                </p>
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Base / Basic Salary</span>
                                    <span className="font-semibold text-foreground tabular-nums print:text-slate-900">
                                        ₹{Number(activeSlip.basicSalary ?? activeSlip.baseSalary ?? 0).toLocaleString("en-IN")}
                                    </span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Gross Earnings</span>
                                    <span className="font-semibold text-emerald-600 tabular-nums">
                                        ₹{Number(activeSlip.grossSalary ?? activeSlip.baseSalary ?? 0).toLocaleString("en-IN")}
                                    </span>
                                </div>
                                {Number(activeSlip.absentDeduction || 0) > 0 && (
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Absent Deduction</span>
                                        <span className="font-semibold text-rose-600 tabular-nums">-₹{Number(activeSlip.absentDeduction).toLocaleString("en-IN")}</span>
                                    </div>
                                )}
                                {Number(activeSlip.unpaidLeaveDeduction || 0) > 0 && (
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Unpaid Leave Deduction</span>
                                        <span className="font-semibold text-rose-600 tabular-nums">-₹{Number(activeSlip.unpaidLeaveDeduction).toLocaleString("en-IN")}</span>
                                    </div>
                                )}
                                {Number(activeSlip.pfDeduction || 0) > 0 && (
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Provident Fund (PF)</span>
                                        <span className="font-semibold text-rose-600 tabular-nums">-₹{Number(activeSlip.pfDeduction).toLocaleString("en-IN")}</span>
                                    </div>
                                )}
                                {Number(activeSlip.esiDeduction || 0) > 0 && (
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">ESI</span>
                                        <span className="font-semibold text-rose-600 tabular-nums">-₹{Number(activeSlip.esiDeduction).toLocaleString("en-IN")}</span>
                                    </div>
                                )}
                                {Number(activeSlip.professionalTax || 0) > 0 && (
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Professional Tax (PT)</span>
                                        <span className="font-semibold text-rose-600 tabular-nums">-₹{Number(activeSlip.professionalTax).toLocaleString("en-IN")}</span>
                                    </div>
                                )}
                                {Number(activeSlip.tdsDeduction || 0) > 0 && (
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">TDS</span>
                                        <span className="font-semibold text-rose-600 tabular-nums">-₹{Number(activeSlip.tdsDeduction).toLocaleString("en-IN")}</span>
                                    </div>
                                )}
                                {Number(activeSlip.otherDeductions || 0) > 0 && (
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Other Deductions</span>
                                        <span className="font-semibold text-rose-600 tabular-nums">-₹{Number(activeSlip.otherDeductions).toLocaleString("en-IN")}</span>
                                    </div>
                                )}
                                <div className="flex justify-between pt-1">
                                    <span className="text-muted-foreground font-medium">Total Deductions</span>
                                    <span className="font-semibold text-rose-600 tabular-nums">-₹{Number(activeSlip.totalDeductions || 0).toLocaleString("en-IN")}</span>
                                </div>
                            </div>

                            <div className="flex items-center justify-between bg-muted/30 px-3.5 py-3 font-bold text-sm">
                                <span className="text-foreground">Net Payable</span>
                                <span className="text-primary text-base font-extrabold tabular-nums">
                                    ₹{Number(activeSlip.netSalary || 0).toLocaleString("en-IN")}
                                </span>
                            </div>
                        </div>

                        <div className="flex justify-end pt-4 pb-1 text-[11px] text-muted-foreground print:text-slate-700">
                            <div className="w-44 text-center">
                                <div className="h-9 border-b border-dashed border-border/80 print:border-slate-400" />
                                <p className="mt-1.5 font-semibold">Authorized Signatory</p>
                            </div>
                        </div>
                    </div>
                )}
            </ResponsiveModal>

            {/* Generate Salary Slip Modal */}
            <Dialog open={generateOpen} onOpenChange={setGenerateOpen}>
                <DialogContent className="max-w-md rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold flex items-center gap-2">
                            <DollarSign className="h-4 w-4 text-primary" /> Generate Salary Slip
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            Calculate attendance-adjusted payroll for Month {selectedMonth}, {selectedYear}.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2 text-xs">
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-semibold text-foreground">Select Faculty Member</label>
                            <Select value={selectedTeacherId} onValueChange={setSelectedTeacherId}>
                                <SelectTrigger className="h-9 rounded-xl text-xs">
                                    <SelectValue placeholder="Choose a teacher..." />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl max-h-60">
                                    {teachersList.map((t) => (
                                        <SelectItem key={t.id} value={t.id}>
                                            {t.account?.firstName} {t.account?.lastName} ({t.employeeNumber || t.designation || "Faculty"})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {selectedTeacherId && (
                            <div className="p-3 rounded-xl bg-muted/40 border border-border/60 space-y-2">
                                {previewLoading ? (
                                    <div className="flex items-center gap-2 text-muted-foreground py-2">
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Calculating preview...
                                    </div>
                                ) : previewData ? (
                                    <>
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">Attendance (P / A / HD)</span>
                                            <span className="font-semibold">
                                                {previewData.presentDays ?? 0} / {previewData.absentDays ?? 0} / {previewData.halfDays ?? 0}
                                            </span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">Gross Salary</span>
                                            <span className="font-semibold">${Number(previewData.grossSalary || 0).toLocaleString()}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">Deductions</span>
                                            <span className="font-semibold text-rose-600">-${Number(previewData.totalDeductions || 0).toLocaleString()}</span>
                                        </div>
                                        <div className="flex justify-between pt-2 border-t border-border font-bold text-sm">
                                            <span>Net Payable</span>
                                            <span className="text-primary">${Number(previewData.netSalary || 0).toLocaleString()}</span>
                                        </div>
                                    </>
                                ) : (
                                    <p className="text-muted-foreground">Unable to preview salary for this teacher.</p>
                                )}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="flex items-center justify-between sm:justify-between gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={teachersList.length === 0 || generateBatchMutation.isPending}
                            onClick={() => generateBatchMutation.mutate()}
                            className="rounded-xl text-xs"
                        >
                            {generateBatchMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
                            Generate All ({teachersList.length})
                        </Button>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={() => setGenerateOpen(false)} className="rounded-xl text-xs">
                                Cancel
                            </Button>
                            <Button
                                size="sm"
                                disabled={!selectedTeacherId || generateSlipMutation.isPending}
                                onClick={() => generateSlipMutation.mutate(selectedTeacherId)}
                                className="rounded-xl text-xs font-semibold"
                            >
                                {generateSlipMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
                                Generate Slip
                            </Button>
                        </div>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <StatutoryConfigDialog open={statutoryOpen} onOpenChange={setStatutoryOpen} />

            <SalaryRevisionDialog
                open={revisionOpen}
                onOpenChange={setRevisionOpen}
                teachers={teachersList}
            />

            <MarkSalaryPaidDialog
                open={markPaidOpen}
                onOpenChange={setMarkPaidOpen}
                slips={payoutTargets}
                onSuccessPaid={() => {
                    setActiveSlip(null);
                    setSelectedSlipIds([]);
                }}
            />
        </div>
    );
}
