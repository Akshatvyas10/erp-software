import React, { useState } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import feeApi, { type FeePayment, type FeeReminderLog } from '../api/feeApi';
import queryKeys from '@/lib/queryKeys';
import { getApiErrorMessage } from '@/lib/errorUtils';
import { toast } from 'sonner';
import {
  UserCheck,
  Printer,
  Eye,
  CreditCard,
  FileText,
  User,
  ShieldCheck,
  Receipt,
  Calendar,
  BellRing,
  RotateCcw,
  CheckCircle2,
  Clock,
  IndianRupee,
  GraduationCap,
} from 'lucide-react';
import { formatMoney, toMoney } from '../utils/moneyUtils';
import { usePermissions } from '@/store/hooks';
import { useSessionMode } from '@/hooks/useSessionMode';

interface StudentLedgerDrawerProps {
  studentId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onPrintReceipt?: (receiptId: string) => void;
}

export const StudentLedgerDrawer: React.FC<StudentLedgerDrawerProps> = ({
  studentId,
  isOpen,
  onClose,
  onPrintReceipt,
}) => {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const { isReadOnly } = useSessionMode();
  const canAdjust = !isReadOnly && can('fees', 'adjust');
  const [selectedPaymentDetail, setSelectedPaymentDetail] = useState<FeePayment | null>(null);
  const [reversalPayment, setReversalPayment] = useState<FeePayment | null>(null);
  const [reversalReason, setReversalReason] = useState<string>('');

  const reverseMutation = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      feeApi.reversePayment(paymentId, { reason }),
    onSuccess: () => {
      toast.success('Payment successfully reversed and invoice balance restored');
      setReversalPayment(null);
      setReversalReason('');
      queryClient.invalidateQueries({ queryKey: queryKeys.fees.all });
      if (studentId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.fees.studentLedger(studentId) });
      }
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, 'Failed to reverse payment'));
    },
  });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.fees.studentLedger(studentId || ''),
    queryFn: () => feeApi.getStudentFeeLedger(studentId!),
    enabled: !!studentId && isOpen,
  });

  const { data: reminderLogsData } = useQuery({
    queryKey: queryKeys.fees.reminderLogs({ studentId: studentId || '' }),
    queryFn: () => feeApi.getReminderLogs({ studentId: studentId || '', limit: 20 }),
    enabled: !!studentId && isOpen,
  });

  if (!studentId) return null;

  const student = data?.student;
  const summary = data?.summary;
  const invoices = data?.invoices || [];
  const payments = data?.payments || [];

  const getModeBadgeClass = (mode: string) => {
    switch (mode) {
      case 'CASH':
        return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20';
      case 'UPI':
        return 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20';
      case 'BANK_TRANSFER':
        return 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20';
      case 'CHEQUE':
        return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20';
      case 'CARD':
        return 'bg-primary/10 text-primary border-primary/20';
      case 'DEMAND_DRAFT':
        return 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20';
      default:
        return 'bg-muted text-muted-foreground border-border';
    }
  };

  const getStatusBadgeClass = (status?: string) => {
    switch (status) {
      case 'SUCCESS':
        return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
      case 'REVERSED':
        return 'bg-destructive/15 text-destructive border-destructive/30';
      case 'BOUNCED':
        return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
      case 'CANCELLED':
        return 'bg-muted text-muted-foreground border-border';
      default:
        return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
    }
  };

  const renderModeSummary = (p: FeePayment) => {
    const details = p.paymentDetails || {};
    const ref = p.transactionReference || p.referenceNumber || details.transactionReference;
    const chequeNo = p.chequeNumber || details.chequeNumber;
    const bank = p.bankName || details.bankName || details.chequeBank;

    switch (p.paymentMode) {
      case 'UPI':
        return (
          <div className="text-[11px] text-muted-foreground space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              {ref && (
                <span className="font-mono text-foreground font-medium break-all">
                  UTR: {ref}
                </span>
              )}
              {details.upiId && (
                <span className="text-muted-foreground break-all">• {details.upiId}</span>
              )}
            </div>
            {details.payerName && (
              <div className="text-[10px] text-muted-foreground truncate">
                Payer: <span className="font-medium text-foreground">{details.payerName}</span>
              </div>
            )}
          </div>
        );
      case 'CHEQUE':
        return (
          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
            {chequeNo && <span className="font-mono text-foreground font-medium">Chq #{chequeNo}</span>}
            {bank && <span className="text-muted-foreground">• {bank}</span>}
            {(p.chequeDate || details.chequeDate) && (
              <span className="text-muted-foreground text-[10px]">• Dt: {p.chequeDate || details.chequeDate}</span>
            )}
          </div>
        );
      case 'CASH':
        return (
          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
            <span className="font-medium text-foreground">Cash Counter</span>
            {p.collectedBy && (
              <span className="text-muted-foreground text-[10px]">
                • Recd by: {p.collectedBy.firstName} {p.collectedBy.lastName || ''}
              </span>
            )}
          </div>
        );
      case 'CARD':
        return (
          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
            <span className="font-medium text-foreground">POS Card</span>
            {details.cardLast4 && (
              <span className="font-mono text-foreground font-medium">• •••• {details.cardLast4}</span>
            )}
            {ref && <span className="font-mono text-muted-foreground text-[10px] break-all">• Ref: {ref}</span>}
          </div>
        );
      case 'BANK_TRANSFER':
      case 'DEMAND_DRAFT':
        return (
          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
            {ref && <span className="font-mono text-foreground font-medium break-all">Ref: {ref}</span>}
            {bank && <span className="text-muted-foreground">• {bank}</span>}
          </div>
        );
      default:
        return ref ? (
          <div className="text-[11px] text-muted-foreground break-all">
            <span className="font-mono text-foreground">Ref: {ref}</span>
          </div>
        ) : null;
    }
  };

  const studentFullName = student?.user
    ? `${student.user.firstName || ''} ${student.user.lastName || ''}`.trim()
    : student && 'account' in student && student.account && typeof student.account === 'object'
    ? `${(student.account as { firstName?: string; lastName?: string }).firstName || ''} ${(student.account as { firstName?: string; lastName?: string }).lastName || ''}`.trim()
    : 'Student Profile';

  return (
    <>
      <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <SheetContent
          side="right"
          className="w-full max-w-none data-[side=right]:w-full data-[side=right]:sm:max-w-xl data-[side=right]:md:max-w-2xl p-0 flex flex-col h-full bg-white dark:bg-card text-foreground border-l border-border shadow-2xl gap-0"
        >
          {/* Header */}
          <SheetHeader className="px-4 py-4 sm:px-6 sm:py-5 border-b border-border/80 bg-white dark:bg-card shrink-0 pr-12 sm:pr-14 text-left">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block">
                  Student Fee Ledger
                </span>
                <SheetTitle className="text-base sm:text-lg font-bold text-foreground truncate leading-snug">
                  {studentFullName}
                </SheetTitle>
                <SheetDescription className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5 pt-0.5">
                  {student?.admissionNumber && (
                    <Badge
                      variant="secondary"
                      className="text-[10px] sm:text-[11px] px-2 py-0.5 font-mono font-semibold bg-slate-100 dark:bg-muted text-foreground border border-border/70 rounded-md"
                    >
                      Adm: {student.admissionNumber}
                    </Badge>
                  )}
                  {student?.classroom && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground bg-slate-50 dark:bg-muted/40 px-2 py-0.5 rounded-md border border-border/60">
                      <GraduationCap className="w-3 h-3 text-muted-foreground/80 shrink-0" />
                      {student.classroom.name} ({student.classroom.section})
                    </span>
                  )}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto bg-white dark:bg-card p-4 sm:p-6 space-y-5">
            {isLoading ? (
              <div className="space-y-4 py-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="h-24 bg-card border border-border/70 rounded-xl animate-pulse" />
                  <div className="h-24 bg-card border border-border/70 rounded-xl animate-pulse" />
                  <div className="h-24 bg-card border border-border/70 rounded-xl animate-pulse" />
                </div>
                <div className="h-10 bg-muted/60 rounded-xl animate-pulse" />
                <div className="h-36 bg-card border border-border/70 rounded-xl animate-pulse" />
                <div className="h-36 bg-card border border-border/70 rounded-xl animate-pulse" />
              </div>
            ) : (
              <>
                {/* Responsive KPI Summary Cards: 1 col on mobile, 3 equal cols on sm+ */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <Card className="rounded-xl border border-border/80 p-3.5 sm:p-4 bg-card shadow-xs flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] sm:text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                        Total Invoiced
                      </p>
                      <div className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <IndianRupee className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div>
                      <p className="text-lg sm:text-xl font-bold font-mono text-foreground tracking-tight">
                        {formatMoney(summary?.totalBilled)}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {summary?.invoicesCount || invoices.length} issued invoices
                      </p>
                    </div>
                  </Card>

                  <Card className="rounded-xl border border-emerald-500/25 p-3.5 sm:p-4 bg-emerald-500/5 shadow-xs flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] sm:text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                        Total Received
                      </p>
                      <div className="w-6 h-6 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div>
                      <p className="text-lg sm:text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 tracking-tight">
                        {formatMoney(summary?.totalPaid)}
                      </p>
                      <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
                        {summary?.paymentsCount || payments.length} cleared receipts
                      </p>
                    </div>
                  </Card>

                  <Card
                    className={`rounded-xl border p-3.5 sm:p-4 shadow-xs flex flex-col justify-between gap-2 ${
                      toMoney(summary?.outstandingBalance) > 0
                        ? 'border-amber-500/25 bg-amber-500/5'
                        : 'border-border/80 bg-card'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider ${
                          toMoney(summary?.outstandingBalance) > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-muted-foreground'
                        }`}
                      >
                        Net Outstanding
                      </p>
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                          toMoney(summary?.outstandingBalance) > 0
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div>
                      <p
                        className={`text-lg sm:text-xl font-bold font-mono tracking-tight ${
                          toMoney(summary?.outstandingBalance) > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-foreground'
                        }`}
                      >
                        {formatMoney(summary?.outstandingBalance)}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {toMoney(summary?.outstandingBalance) > 0 ? 'Dues pending' : 'Zero balance / settled'}
                      </p>
                    </div>
                  </Card>
                </div>

                {/* Tabs */}
                <Tabs defaultValue="invoices" className="w-full">
                  <TabsList className="grid grid-cols-3 w-full p-1 rounded-xl h-auto border border-border/80 bg-slate-100/80 dark:bg-muted/60 gap-1">
                    <TabsTrigger
                      value="invoices"
                      className="min-w-0 rounded-lg text-[11px] sm:text-xs font-semibold py-2 px-1.5 sm:px-3 gap-1 sm:gap-1.5 text-muted-foreground data-[state=active]:bg-white dark:data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all"
                    >
                      <span className="truncate">Invoices</span>
                      <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold bg-muted text-foreground/80 shrink-0">
                        {invoices.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="payments"
                      className="min-w-0 rounded-lg text-[11px] sm:text-xs font-semibold py-2 px-1.5 sm:px-3 gap-1 sm:gap-1.5 text-muted-foreground data-[state=active]:bg-white dark:data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all"
                    >
                      <span className="truncate">Receipts</span>
                      <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold bg-muted text-foreground/80 shrink-0">
                        {payments.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="reminders"
                      className="min-w-0 rounded-lg text-[11px] sm:text-xs font-semibold py-2 px-1.5 sm:px-3 gap-1 sm:gap-1.5 text-muted-foreground data-[state=active]:bg-white dark:data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all"
                    >
                      <span className="truncate">Reminders</span>
                      <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold bg-muted text-foreground/80 shrink-0">
                        {reminderLogsData?.items?.length || 0}
                      </span>
                    </TabsTrigger>
                  </TabsList>

                  {/* Invoices Tab */}
                  <TabsContent value="invoices" className="space-y-3 mt-4">
                    {invoices.length === 0 ? (
                      <div className="text-center py-12 bg-card border border-dashed border-border/80 rounded-xl px-6">
                        <div className="w-11 h-11 rounded-full bg-muted/70 flex items-center justify-center mx-auto mb-3">
                          <Receipt className="w-5 h-5 text-muted-foreground/60" />
                        </div>
                        <p className="text-sm font-semibold text-foreground">No Invoices Found</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          No invoices issued for this student.
                        </p>
                      </div>
                    ) : (
                      invoices.map((inv) => (
                        <div
                          key={inv.id}
                          className="border border-border/80 rounded-xl p-3.5 sm:p-4 text-xs space-y-3 bg-card shadow-xs hover:border-border transition-colors"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-bold text-primary text-[11px] bg-primary/8 px-2 py-0.5 rounded-md border border-primary/15">
                                  {inv.invoiceNumber}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                  <Calendar className="w-3 h-3 text-muted-foreground/70 shrink-0" />
                                  Due: {inv.dueDate}
                                </span>
                              </div>
                              <h4 className="font-semibold text-foreground text-xs sm:text-sm pt-1 leading-snug">
                                {inv.title}
                              </h4>
                            </div>
                            <div className="shrink-0">
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                                  inv.status === 'PAID'
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                    : inv.status === 'PARTIALLY_PAID'
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                                    : 'bg-muted text-muted-foreground border-border'
                                }`}
                              >
                                {inv.status}
                              </Badge>
                            </div>
                          </div>

                          {/* Financial Breakdown Strip */}
                          <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/35 border border-border/60 p-2.5">
                            <div>
                              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold block">
                                Total
                              </span>
                              <span className="font-mono font-bold text-xs sm:text-sm text-foreground mt-0.5 block">
                                {formatMoney(inv.totalAmount)}
                              </span>
                            </div>
                            <div className="border-l border-border/60 pl-2.5">
                              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold block">
                                Paid
                              </span>
                              <span className="font-mono font-bold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                                {formatMoney(inv.paidAmount ?? Math.max(0, Number(inv.totalAmount || 0) - Number(inv.balanceAmount || 0)))}
                              </span>
                            </div>
                            <div className="border-l border-border/60 pl-2.5">
                              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold block">
                                Balance
                              </span>
                              <span
                                className={`font-mono font-bold text-xs sm:text-sm mt-0.5 block ${
                                  toMoney(inv.balanceAmount) > 0
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-foreground'
                                }`}
                              >
                                {formatMoney(inv.balanceAmount)}
                              </span>
                            </div>
                          </div>

                          {/* Installments Breakdown (if present) */}
                          {inv.installments && inv.installments.length > 0 && (
                            <div className="pt-2 border-t border-border/60 space-y-2">
                              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                                Installment Schedule ({inv.installments.length})
                              </span>
                              <div className="space-y-1.5">
                                {inv.installments.map((inst) => {
                                  const instOverdue = inst.status === 'OVERDUE' || Number(inst.lateFineAmount || 0) > 0;
                                  return (
                                    <div
                                      key={inst.id}
                                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 p-2 rounded-lg text-[11px] border ${
                                        inst.status === 'PAID'
                                          ? 'bg-emerald-500/8 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                                          : instOverdue
                                          ? 'bg-destructive/8 border-destructive/20 text-destructive'
                                          : 'bg-muted/20 border-border/70 text-foreground'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <span className="font-semibold">
                                          Inst #{inst.installmentNumber}: {inst.title}
                                        </span>
                                        <span className="text-[10px] text-muted-foreground ml-1.5">
                                          (Due: {inst.dueDate})
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between sm:justify-end gap-2 font-mono shrink-0">
                                        {Number(inst.lateFineAmount) > 0 && (
                                          <span className="text-[10px] text-destructive font-bold">
                                            +₹{Number(inst.lateFineAmount)} Fine
                                          </span>
                                        )}
                                        <span>
                                          Bal: <strong>₹{Number(inst.balanceAmount).toLocaleString('en-IN')}</strong>
                                        </span>
                                        <Badge variant="outline" className="text-[9px] px-1.5 py-0 rounded-md">
                                          {inst.status}
                                        </Badge>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </TabsContent>

                  {/* Payments Tab */}
                  <TabsContent value="payments" className="space-y-3 mt-4">
                    {payments.length === 0 ? (
                      <div className="text-center py-12 bg-card border border-dashed border-border/80 rounded-xl px-6">
                        <div className="w-11 h-11 rounded-full bg-muted/70 flex items-center justify-center mx-auto mb-3">
                          <FileText className="w-5 h-5 text-muted-foreground/60" />
                        </div>
                        <p className="text-sm font-semibold text-foreground">No Receipts Recorded</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          No payment receipts recorded yet.
                        </p>
                      </div>
                    ) : (
                      payments.map((p) => {
                        const amount = p.amountPaid ?? p.amount;
                        return (
                          <div
                            key={p.id}
                            className="border border-border/80 rounded-xl bg-white dark:bg-card shadow-xs hover:border-border transition-colors"
                          >
                            <div className="p-3.5 sm:p-4 text-xs space-y-3">
                              {/* Receipt Header Row: stacks cleanly on mobile */}
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm bg-emerald-500/8 px-2 py-0.5 rounded-md border border-emerald-500/20">
                                      {p.receiptNumber}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] font-semibold border px-2 py-0.5 rounded-md ${getModeBadgeClass(p.paymentMode)}`}
                                    >
                                      {p.paymentMode}
                                    </Badge>
                                    {Boolean(p.isBelowMinimum || p.paymentDetails?.isBelowMinimum) && (
                                      <Badge
                                        variant="outline"
                                        className="text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 px-1.5 py-0.5 rounded-md"
                                        title="Below minimum policy concession granted"
                                      >
                                        Min-Waived
                                      </Badge>
                                    )}
                                    {p.status && p.status !== 'SUCCESS' && (
                                      <Badge
                                        variant="outline"
                                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${getStatusBadgeClass(p.status)}`}
                                      >
                                        {p.status}
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground flex items-center gap-2 flex-wrap pt-0.5">
                                    <span className="inline-flex items-center gap-1">
                                      <Calendar className="w-3 h-3 text-muted-foreground/70" />
                                      {p.paymentDate}
                                    </span>
                                    {p.invoice?.invoiceNumber && (
                                      <span className="inline-flex items-center gap-1">
                                        • Inv: <strong className="text-foreground font-mono">{p.invoice.invoiceNumber}</strong>
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="self-start sm:self-auto sm:text-right shrink-0">
                                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold block sm:hidden">
                                    Paid Amount
                                  </span>
                                  <span className="font-bold text-base sm:text-lg text-foreground font-mono tracking-tight">
                                    {formatMoney(amount)}
                                  </span>
                                </div>
                              </div>

                              {/* Short Mode-Specific Details Summary */}
                              <div className="bg-muted/35 border border-border/60 rounded-lg p-2.5 sm:p-3">
                                {renderModeSummary(p)}
                              </div>
                            </div>

                            {/* Actions Footer: View Details + Re-print Receipt + Reverse */}
                            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2 px-3.5 sm:px-4 py-2.5 bg-slate-50/80 dark:bg-muted/25 border-t border-border/70 rounded-b-xl">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 text-xs px-3 text-muted-foreground hover:text-foreground gap-1.5 rounded-lg justify-center whitespace-nowrap shrink-0"
                                onClick={() => setSelectedPaymentDetail(p)}
                              >
                                <Eye className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                View Details
                              </Button>
                              {onPrintReceipt && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-8 text-xs px-3 text-primary hover:bg-primary/10 border-primary/25 gap-1.5 rounded-lg font-semibold justify-center shadow-2xs whitespace-nowrap shrink-0 bg-white dark:bg-card"
                                  onClick={() => onPrintReceipt(p.id)}
                                >
                                  <Printer className="w-3.5 h-3.5 text-primary shrink-0" />
                                  Re-print Receipt
                                </Button>
                              )}
                              {canAdjust && !p.isReversed && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 text-xs px-3 text-destructive hover:text-destructive hover:bg-destructive/10 gap-1.5 rounded-lg justify-center whitespace-nowrap shrink-0"
                                  onClick={() => setReversalPayment(p)}
                                >
                                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                  Reverse
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </TabsContent>

                  {/* Reminders Tab */}
                  <TabsContent value="reminders" className="space-y-3 mt-4">
                    {!reminderLogsData?.items || reminderLogsData.items.length === 0 ? (
                      <div className="text-center py-12 bg-card border border-dashed border-border/80 rounded-xl px-6">
                        <div className="w-11 h-11 rounded-full bg-muted/70 flex items-center justify-center mx-auto mb-3">
                          <BellRing className="w-5 h-5 text-muted-foreground/60" />
                        </div>
                        <p className="text-sm font-semibold text-foreground">No Reminders Sent</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          No fee reminders sent to this student yet.
                        </p>
                      </div>
                    ) : (
                      reminderLogsData.items.map((log: FeeReminderLog) => (
                        <div
                          key={log.id}
                          className="border border-border/80 rounded-xl p-3.5 sm:p-4 text-xs space-y-2.5 bg-card shadow-xs hover:border-border transition-colors"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-foreground text-xs sm:text-sm">
                                  {log.periodKey || 'Fee Cycle'}
                                </span>
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                                    log.status === 'SENT'
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                      : log.status === 'SKIPPED'
                                      ? 'bg-muted text-muted-foreground border-border'
                                      : log.status === 'FAILED'
                                      ? 'bg-destructive/10 text-destructive border-destructive/25'
                                      : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                                  }`}
                                >
                                  {log.status}
                                </Badge>
                              </div>
                              <p className="text-[11px] text-muted-foreground break-words">
                                Sent to: {log.recipientEmail || 'N/A'} • {new Date(log.createdAt).toLocaleString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </p>
                            </div>
                            <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start bg-muted/35 sm:bg-transparent px-2.5 py-1.5 sm:p-0 rounded-lg shrink-0">
                              <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                                Statement Due
                              </span>
                              <span className="font-bold font-mono text-xs sm:text-sm text-primary">
                                {formatMoney(log.payableAmount)}
                              </span>
                            </div>
                          </div>
                          {(log.skipReason || log.errorMessage || (log.metadata && typeof log.metadata === 'object' && 'note' in log.metadata ? String(log.metadata.note) : '')) && (
                            <p className="text-[11px] text-muted-foreground bg-muted/35 p-2.5 rounded-lg border border-border/60">
                              {log.skipReason ? `Skip Reason: ${log.skipReason}` : log.errorMessage || (log.metadata && typeof log.metadata === 'object' && 'note' in log.metadata ? String(log.metadata.note) : '')}
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </TabsContent>
                </Tabs>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Mode-Specific Payment Details Dialog */}
      <Dialog open={!!selectedPaymentDetail} onOpenChange={(open) => !open && setSelectedPaymentDetail(null)}>
        <DialogContent className="w-[95vw] sm:max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl bg-white dark:bg-card">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              Payment Transaction Details
            </DialogTitle>
            <DialogDescription className="font-mono text-xs text-muted-foreground">
              Receipt No: {selectedPaymentDetail?.receiptNumber}
            </DialogDescription>
          </DialogHeader>

          {selectedPaymentDetail && (
            <div className="space-y-3.5 py-1 text-xs">
              {/* Financial Box */}
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex justify-between items-center">
                <div>
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Amount Paid</span>
                  <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-300">
                    {formatMoney(selectedPaymentDetail.amountPaid ?? selectedPaymentDetail.amount)}
                  </div>
                </div>
                <div className="text-right">
                  <Badge variant="outline" className={`text-xs font-bold border ${getModeBadgeClass(selectedPaymentDetail.paymentMode)}`}>
                    {selectedPaymentDetail.paymentMode}
                  </Badge>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1">{selectedPaymentDetail.paymentDate}</div>
                </div>
              </div>

              {/* Mode Breakdown Attributes */}
              <div className="border border-border rounded-xl p-3.5 space-y-2.5 bg-card">
                <div className="font-semibold text-foreground uppercase tracking-wider text-[10px] flex items-center gap-1.5 border-b border-border/60 pb-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-muted-foreground" /> Mode Specific Info
                </div>

                {selectedPaymentDetail.paymentMode === 'UPI' && (
                  <div className="space-y-2">
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <span className="text-muted-foreground">UTR / Ref Number:</span>
                      <span className="font-mono font-semibold text-foreground break-all">
                        {selectedPaymentDetail.transactionReference || selectedPaymentDetail.referenceNumber || selectedPaymentDetail.paymentDetails?.transactionReference || '—'}
                      </span>
                    </div>
                    {selectedPaymentDetail.paymentDetails?.upiId && (
                      <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                        <span className="text-muted-foreground">UPI ID / Number:</span>
                        <span className="font-mono font-medium text-foreground break-all">
                          {selectedPaymentDetail.paymentDetails.upiId}
                        </span>
                      </div>
                    )}
                    {selectedPaymentDetail.paymentDetails?.payerName && (
                      <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                        <span className="text-muted-foreground">Payer Name:</span>
                        <span className="font-medium text-foreground">
                          {selectedPaymentDetail.paymentDetails.payerName}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {selectedPaymentDetail.paymentMode === 'CHEQUE' && (
                  <div className="space-y-2">
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <span className="text-muted-foreground">Cheque Number:</span>
                      <span className="font-mono font-semibold text-foreground break-all">
                        {selectedPaymentDetail.chequeNumber || selectedPaymentDetail.paymentDetails?.chequeNumber || '—'}
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <span className="text-muted-foreground">Bank Name:</span>
                      <span className="font-medium text-foreground">
                        {selectedPaymentDetail.bankName || selectedPaymentDetail.paymentDetails?.chequeBank || selectedPaymentDetail.paymentDetails?.bankName || '—'}
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <span className="text-muted-foreground">Cheque Date:</span>
                      <span className="font-medium text-foreground">
                        {selectedPaymentDetail.chequeDate || selectedPaymentDetail.paymentDetails?.chequeDate || '—'}
                      </span>
                    </div>
                    {selectedPaymentDetail.paymentDetails?.chequeStatus && (
                      <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                        <span className="text-muted-foreground">Deposit / Clear Status:</span>
                        <Badge variant="outline" className="text-[10px] w-fit">
                          {selectedPaymentDetail.paymentDetails.chequeStatus}
                        </Badge>
                      </div>
                    )}
                  </div>
                )}

                {selectedPaymentDetail.paymentMode === 'CASH' && (
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Counter Type:</span>
                      <span className="font-medium text-foreground">School Cash Desk</span>
                    </div>
                    {selectedPaymentDetail.collectedBy && (
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">Received By (Staff):</span>
                        <span className="font-semibold text-foreground flex items-center gap-1">
                          <User className="w-3 h-3 text-muted-foreground" />
                          {selectedPaymentDetail.collectedBy.firstName} {selectedPaymentDetail.collectedBy.lastName}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {selectedPaymentDetail.paymentMode === 'CARD' && (
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Card Digits:</span>
                      <span className="font-mono font-semibold text-foreground">
                        {selectedPaymentDetail.paymentDetails?.cardLast4 ? `•••• ${selectedPaymentDetail.paymentDetails.cardLast4}` : '—'}
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <span className="text-muted-foreground">Txn / RRN:</span>
                      <span className="font-mono font-medium text-foreground break-all">
                        {selectedPaymentDetail.transactionReference || selectedPaymentDetail.referenceNumber || '—'}
                      </span>
                    </div>
                    {selectedPaymentDetail.paymentDetails?.authCode && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Auth Code:</span>
                        <span className="font-mono text-foreground">
                          {selectedPaymentDetail.paymentDetails.authCode}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {['BANK_TRANSFER', 'DEMAND_DRAFT'].includes(selectedPaymentDetail.paymentMode) && (
                  <div className="space-y-2">
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <span className="text-muted-foreground">Reference No:</span>
                      <span className="font-mono font-semibold text-foreground break-all">
                        {selectedPaymentDetail.transactionReference || selectedPaymentDetail.referenceNumber || '—'}
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <span className="text-muted-foreground">Bank Name:</span>
                      <span className="font-medium text-foreground">
                        {selectedPaymentDetail.bankName || selectedPaymentDetail.paymentDetails?.bankName || '—'}
                      </span>
                    </div>
                  </div>
                )}

                {selectedPaymentDetail.notes && (
                  <div className="pt-2 border-t border-border/60 text-muted-foreground">
                    <span className="text-muted-foreground block mb-0.5 font-medium">Remarks / Counter Note:</span>
                    <p className="bg-muted/30 p-2 rounded text-[11px] italic text-foreground">{selectedPaymentDetail.notes}</p>
                  </div>
                )}

                {/* Audit Below-Minimum Concession info */}
                {(selectedPaymentDetail.isBelowMinimum || selectedPaymentDetail.belowMinimumReasonCode) && (
                  <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-700 dark:text-amber-300 space-y-1">
                    <span className="font-bold text-[10px] uppercase tracking-wider block">Below-Minimum Concession Audit</span>
                    <div className="flex justify-between">
                      <span className="text-amber-600 dark:text-amber-400">Reason Code:</span>
                      <span className="font-semibold">{selectedPaymentDetail.belowMinimumReasonCode}</span>
                    </div>
                    {selectedPaymentDetail.belowMinimumReasonText && (
                      <div className="text-[11px] text-amber-700/90 dark:text-amber-300/90 italic">
                        "{selectedPaymentDetail.belowMinimumReasonText}"
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="border-t pt-3 flex flex-col-reverse sm:flex-row sm:justify-between gap-2 items-stretch sm:items-center">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedPaymentDetail(null)}
              className="rounded-xl text-xs w-full sm:w-auto"
            >
              Close
            </Button>
            {onPrintReceipt && selectedPaymentDetail && (
              <Button
                size="sm"
                className="rounded-xl text-xs font-bold gap-1.5 shadow-xs w-full sm:w-auto"
                onClick={() => {
                  const receiptId = selectedPaymentDetail.id;
                  setSelectedPaymentDetail(null);
                  onPrintReceipt(receiptId);
                }}
              >
                <Printer className="w-3.5 h-3.5" /> Re-print Receipt
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payment Reversal Confirmation Dialog */}
      <Dialog open={!!reversalPayment} onOpenChange={(open) => !open && setReversalPayment(null)}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-2xl p-5 bg-white dark:bg-card">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-destructive">
              <RotateCcw className="w-5 h-5 text-destructive" />
              Reverse Fee Payment
            </DialogTitle>
            <DialogDescription className="text-xs">
              This action will mark the receipt as reversed, re-open the invoice balance, and log an audit record.
            </DialogDescription>
          </DialogHeader>

          {reversalPayment && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 bg-muted/30 rounded-xl space-y-1.5 border border-border">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Receipt Number:</span>
                  <span className="font-mono font-bold text-foreground">{reversalPayment.receiptNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Reversal Amount:</span>
                  <span className="font-bold text-destructive">{formatMoney(reversalPayment.amountPaid)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Original Mode:</span>
                  <span className="font-medium text-foreground">{reversalPayment.paymentMode}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reversal-reason" className="text-xs font-semibold text-foreground">Mandatory Reversal Justification</Label>
                <Textarea
                  id="reversal-reason"
                  placeholder="e.g. Cheque returned unpaid / Bounced or duplicate entry correction..."
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  rows={3}
                  className="text-xs resize-none"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setReversalPayment(null);
                setReversalReason('');
              }}
              className="rounded-xl text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!reversalReason.trim() || reverseMutation.isPending}
              onClick={() => {
                if (reversalPayment) {
                  reverseMutation.mutate({
                    paymentId: reversalPayment.id,
                    reason: reversalReason.trim(),
                  });
                }
              }}
              className="rounded-xl text-xs font-bold gap-1.5"
            >
              {reverseMutation.isPending ? 'Reversing...' : 'Confirm Reversal'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default StudentLedgerDrawer;
