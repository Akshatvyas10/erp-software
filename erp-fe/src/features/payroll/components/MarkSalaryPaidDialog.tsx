import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, CheckCircle2, Landmark, Loader2, ShieldCheck, Users } from "lucide-react";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { getSchoolConfig, type SchoolBankAccount } from "@/features/school-config/api/schoolConfigApi";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form";
import { cn } from "@/lib/utils";

const markPaidSchema = z.object({
    schoolAccountNumber: z.string().optional(),
    paymentDate: z.string().min(1, "Payment date is required"),
    paymentRemarks: z.string().max(300).optional(),
});

type MarkPaidValues = z.infer<typeof markPaidSchema>;

export interface PayoutSlipTarget {
    id: string;
    teacherName: string;
    netSalary: number | string;
    periodLabel?: string;
}

interface PaidSuccessReceipt {
    isBulk: boolean;
    count: number;
    totalAmount: number;
    paymentDate: string;
    paymentRemarks?: string;
    recipients: PayoutSlipTarget[];
    paidFromAccount?: {
        bankName?: string;
        accountHolderName?: string;
        maskedAccountNumber?: string;
        ifscCode?: string;
    } | null;
}

function maskAcc(acct?: string): string {
    const clean = String(acct || "").trim();
    if (!clean) return "••••";
    if (clean.length <= 4) return `•••• ${clean}`;
    return `•••• ${clean.slice(-4)}`;
}

interface MarkSalaryPaidDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    slips: PayoutSlipTarget[];
    onSuccessPaid?: () => void;
}

export function MarkSalaryPaidDialog({
    open,
    onOpenChange,
    slips,
    onSuccessPaid,
}: MarkSalaryPaidDialogProps) {
    const qc = useQueryClient();
    const [receipt, setReceipt] = useState<PaidSuccessReceipt | null>(null);

    const { data: schoolConfig } = useQuery({
        queryKey: ["schoolConfig"],
        queryFn: getSchoolConfig,
        enabled: open,
    });

    const accounts: SchoolBankAccount[] = Array.isArray(schoolConfig?.bankDetails?.accounts)
        ? schoolConfig.bankDetails.accounts
        : [];

    const primaryAccount = accounts.find((a) => a.isPrimary) || accounts[0];
    const isBulk = slips.length > 1;
    const totalAmount = slips.reduce((sum, s) => sum + Number(s.netSalary || 0), 0);

    const form = useForm<MarkPaidValues>({
        resolver: zodResolver(markPaidSchema),
        defaultValues: {
            schoolAccountNumber: "",
            paymentDate: new Date().toISOString().slice(0, 10),
            paymentRemarks: "",
        },
    });

    useEffect(() => {
        if (!open) {
            setReceipt(null);
            return;
        }
        form.reset({
            schoolAccountNumber: primaryAccount?.accountNumber || "",
            paymentDate: new Date().toISOString().slice(0, 10),
            paymentRemarks: "",
        });
    }, [open, primaryAccount?.accountNumber, form]);

    const selectedAcctNo = useWatch({ control: form.control, name: "schoolAccountNumber" });

    const formatDisplayDate = (isoDate: string) => {
        if (!isoDate) return "—";
        const parsed = new Date(`${isoDate}T00:00:00`);
        if (Number.isNaN(parsed.getTime())) return isoDate;
        return parsed.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
    };

    const mutation = useMutation({
        mutationFn: async (values: MarkPaidValues) => {
            if (slips.length === 0) throw new Error("No salary slip selected");
            if (accounts.length > 0 && !values.schoolAccountNumber) {
                throw new Error("Please select a school bank account");
            }

            const matchedAccount = accounts.find(
                (a) => String(a.accountNumber).trim() === String(values.schoolAccountNumber || "").trim()
            );

            if (slips.length === 1) {
                const res = await api.patch(`/salary/slip/${slips[0].id}/status`, {
                    status: "paid",
                    schoolAccountNumber: values.schoolAccountNumber || null,
                    paymentDate: values.paymentDate,
                    paymentRemarks: values.paymentRemarks?.trim() || null,
                });
                const slip = res.data?.data?.slip;
                const rawAmount = Number(slip?.netSalary ?? slips[0].netSalary ?? 0);
                const resolvedAmount = Number.isFinite(rawAmount) ? rawAmount : 0;
                return {
                    isBulk: false,
                    count: 1,
                    totalAmount: resolvedAmount,
                    paymentDate: values.paymentDate,
                    paymentRemarks: values.paymentRemarks?.trim() || undefined,
                    recipients: slips.map((s) => ({
                        ...s,
                        netSalary: resolvedAmount || s.netSalary,
                    })),
                    paidFromAccount:
                        slip?.paidFromAccount ||
                        (matchedAccount
                            ? {
                                  bankName: matchedAccount.bankName,
                                  accountHolderName: matchedAccount.accountHolderName,
                                  maskedAccountNumber: maskAcc(matchedAccount.accountNumber),
                                  ifscCode: matchedAccount.ifscCode,
                              }
                            : null),
                } satisfies PaidSuccessReceipt;
            }

            const res = await api.post("/salary/bulk-pay", {
                slipIds: slips.map((s) => s.id),
                schoolAccountNumber: values.schoolAccountNumber || null,
                paymentDate: values.paymentDate,
                paymentRemarks: values.paymentRemarks?.trim() || null,
            });
            const data = res.data?.data;
            const rawBulkAmount = Number(data?.totalAmount ?? totalAmount ?? 0);
            const resolvedBulkAmount = Number.isFinite(rawBulkAmount) ? rawBulkAmount : 0;
            return {
                isBulk: true,
                count: Number(data?.paidCount || slips.length),
                totalAmount: resolvedBulkAmount,
                paymentDate: values.paymentDate,
                paymentRemarks: values.paymentRemarks?.trim() || undefined,
                recipients: slips,
                paidFromAccount:
                    data?.paidFromAccount ||
                    (matchedAccount
                        ? {
                              bankName: matchedAccount.bankName,
                              accountHolderName: matchedAccount.accountHolderName,
                              maskedAccountNumber: maskAcc(matchedAccount.accountNumber),
                              ifscCode: matchedAccount.ifscCode,
                          }
                        : null),
            } satisfies PaidSuccessReceipt;
        },
        onSuccess: (receiptData) => {
            setReceipt(receiptData);
            qc.invalidateQueries({ queryKey: ["salary", "slips"] });
            onSuccessPaid?.();
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to mark salary as paid")),
    });

    const handleClose = () => {
        setReceipt(null);
        onOpenChange(false);
    };

    if (receipt) {
        const recipientLabel = receipt.isBulk
            ? `${receipt.count} Staff Members`
            : receipt.recipients[0]?.teacherName || "Faculty";

        return (
            <ResponsiveModal
                open={open}
                onOpenChange={handleClose}
                maxWidth="sm:max-w-[440px]"
                className="bg-white dark:bg-card"
                contentClassName="px-5 pt-7 pb-5 sm:px-6 sm:pt-8 sm:pb-6"
                footer={
                    <Button
                        type="button"
                        onClick={handleClose}
                        className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors"
                    >
                        Done
                    </Button>
                }
            >
                <div className="flex w-full flex-col items-center text-center space-y-6">
                    {/* 1. Success Header (PhonePe / GPay style) */}
                    <div className="flex flex-col items-center space-y-3">
                        <div className="relative flex items-center justify-center">
                            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/15 ring-8 ring-emerald-500/10 animate-in zoom-in-75 duration-300">
                                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md shadow-emerald-600/30 animate-in zoom-in-50 duration-300">
                                    <Check className="h-7 w-7 stroke-[3]" />
                                </div>
                            </div>
                        </div>
                        <div className="space-y-1 animate-in fade-in slide-in-from-bottom-1 duration-300">
                            <h3 className="text-lg font-bold tracking-tight text-foreground">
                                {receipt.isBulk ? "Bulk Payment Successful" : "Payment Successful"}
                            </h3>
                            <p className="text-xs text-muted-foreground">
                                Salary disbursement recorded and audited
                            </p>
                        </div>
                    </div>

                    {/* 2. Amount Hero Section */}
                    <div className="space-y-1.5 animate-in fade-in slide-in-from-bottom-2 duration-300">
                        <p className="text-4xl font-extrabold tracking-tight tabular-nums text-foreground">
                            ₹{receipt.totalAmount.toLocaleString("en-IN")}
                        </p>
                        <p className="text-sm font-medium text-muted-foreground">
                            Paid to <span className="font-semibold text-foreground">{recipientLabel}</span>
                        </p>
                    </div>

                    {/* 3. Payment Details Card */}
                    <div className="w-full rounded-2xl border border-border/80 bg-slate-50/80 dark:bg-muted/30 shadow-sm text-left divide-y divide-border/60">
                        <div className="flex items-center justify-between gap-4 px-4 py-3 text-xs">
                            <span className="text-muted-foreground shrink-0">Paid To</span>
                            <span className="font-semibold text-foreground text-right truncate">
                                {recipientLabel}
                            </span>
                        </div>

                        <div className="flex items-start justify-between gap-4 px-4 py-3 text-xs">
                            <span className="text-muted-foreground shrink-0 pt-0.5">Paid From</span>
                            <div className="text-right min-w-0">
                                {receipt.paidFromAccount?.bankName ? (
                                    <>
                                        <p className="font-semibold text-foreground">
                                            {receipt.paidFromAccount.bankName} •{" "}
                                            <span className="font-mono">
                                                {receipt.paidFromAccount.maskedAccountNumber || "••••"}
                                            </span>
                                        </p>
                                        {receipt.paidFromAccount.accountHolderName && (
                                            <p className="text-[11px] text-muted-foreground truncate">
                                                {receipt.paidFromAccount.accountHolderName}
                                            </p>
                                        )}
                                    </>
                                ) : (
                                    <span className="font-semibold text-foreground">School Account</span>
                                )}
                            </div>
                        </div>

                        <div className="flex items-center justify-between gap-4 px-4 py-3 text-xs">
                            <span className="text-muted-foreground shrink-0">Payment Date</span>
                            <span className="font-semibold text-foreground">
                                {formatDisplayDate(receipt.paymentDate)}
                            </span>
                        </div>

                        {receipt.paymentRemarks && (
                            <div className="flex items-center justify-between gap-4 px-4 py-3 text-xs">
                                <span className="text-muted-foreground shrink-0">Reference ID</span>
                                <span className="font-mono font-semibold text-foreground text-right break-all">
                                    {receipt.paymentRemarks}
                                </span>
                            </div>
                        )}

                        {receipt.isBulk && (
                            <div className="px-4 py-3 space-y-2">
                                <p className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                                    <Users className="h-3.5 w-3.5 text-emerald-600" />
                                    Disbursed Slips ({receipt.count})
                                </p>
                                <div className="max-h-28 overflow-y-auto space-y-1.5 pr-1">
                                    {receipt.recipients.map((r) => (
                                        <div key={r.id} className="flex items-center justify-between text-xs">
                                            <span className="truncate text-foreground">{r.teacherName}</span>
                                            <span className="font-mono font-semibold text-foreground shrink-0 ml-3 tabular-nums">
                                                ₹{Number(r.netSalary || 0).toLocaleString("en-IN")}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* 4. Trust Badge */}
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        Verified &amp; logged in System Audit
                    </div>
                </div>
            </ResponsiveModal>
        );
    }

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={handleClose}
            title={isBulk ? `Bulk Salary Payout (${slips.length} Staff)` : "Select Payout Bank Account"}
            description={
                isBulk
                    ? `Disburse total ₹${totalAmount.toLocaleString("en-IN")} across ${slips.length} selected salary slips`
                    : slips[0]
                    ? `Disburse ₹${Number(slips[0].netSalary || 0).toLocaleString("en-IN")} to ${slips[0].teacherName}`
                    : "Choose the school bank account used to disburse this salary."
            }
            maxWidth="sm:max-w-[520px]"
            footer={
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button type="button" variant="outline" onClick={handleClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form="mark-salary-paid-form"
                        disabled={mutation.isPending || (accounts.length > 0 && !selectedAcctNo)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                        {mutation.isPending ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                            <CheckCircle2 className="mr-2 h-4 w-4" />
                        )}
                        {isBulk ? `Confirm Bulk Payout (₹${totalAmount.toLocaleString("en-IN")})` : "Confirm Payout"}
                    </Button>
                </div>
            }
        >
            <Form {...form}>
                <form
                    id="mark-salary-paid-form"
                    onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
                    className="space-y-4"
                >
                    {isBulk && (
                        <div className="rounded-xl border border-border/70 bg-muted/30 p-3 space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-semibold">
                                <span className="text-muted-foreground flex items-center gap-1.5">
                                    <Users className="h-3.5 w-3.5 text-primary" />
                                    Selected Staff ({slips.length})
                                </span>
                                <span className="font-extrabold text-foreground">
                                    Total: ₹{totalAmount.toLocaleString("en-IN")}
                                </span>
                            </div>
                            <div className="max-h-24 overflow-y-auto space-y-1 text-[11px] pr-1">
                                {slips.map((s) => (
                                    <div key={s.id} className="flex justify-between text-muted-foreground">
                                        <span className="truncate">{s.teacherName}</span>
                                        <span className="font-mono font-medium text-foreground shrink-0 ml-2">
                                            ₹{Number(s.netSalary || 0).toLocaleString("en-IN")}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="space-y-2">
                        <FormLabel className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Pay From School Account
                        </FormLabel>

                        {accounts.length === 0 ? (
                            <Alert>
                                <AlertDescription className="text-xs">
                                    No school bank accounts are configured yet in <strong>School Config → Financial &amp; System Settings</strong>. You can still confirm payout or add bank accounts there first.
                                </AlertDescription>
                            </Alert>
                        ) : (
                            <div className="space-y-2">
                                {accounts.map((acct) => {
                                    const isSelected = selectedAcctNo === acct.accountNumber;
                                    return (
                                        <button
                                            key={acct.accountNumber}
                                            type="button"
                                            onClick={() =>
                                                form.setValue("schoolAccountNumber", acct.accountNumber, {
                                                    shouldValidate: true,
                                                })
                                            }
                                            className={cn(
                                                "w-full rounded-xl border p-3 text-left transition-all flex items-start justify-between gap-3",
                                                isSelected
                                                    ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                                                    : "border-border bg-card hover:bg-muted/40"
                                            )}
                                        >
                                            <div className="flex items-start gap-2.5 min-w-0">
                                                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                    <Landmark className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0 space-y-0.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="text-sm font-bold text-foreground">
                                                            {acct.bankName}
                                                        </span>
                                                        {acct.isPrimary && (
                                                            <Badge
                                                                variant="outline"
                                                                className="bg-primary/15 text-primary border-primary/25 text-[10px]"
                                                            >
                                                                Primary
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-muted-foreground truncate">
                                                        {acct.accountHolderName} • {maskAcc(acct.accountNumber)}
                                                    </p>
                                                    <p className="text-[11px] font-mono text-muted-foreground">
                                                        IFSC: {acct.ifscCode}
                                                        {acct.branchName ? ` • ${acct.branchName}` : ""}
                                                    </p>
                                                </div>
                                            </div>
                                            {isSelected && (
                                                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary mt-1" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <FormField
                            control={form.control}
                            name="paymentDate"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-xs">Payment Date</FormLabel>
                                    <FormControl>
                                        <Input type="date" {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="paymentRemarks"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-xs">UTR / Ref (Optional)</FormLabel>
                                    <FormControl>
                                        <Input placeholder="e.g. NEFT-88412" {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </div>
                </form>
            </Form>
        </ResponsiveModal>
    );
}
