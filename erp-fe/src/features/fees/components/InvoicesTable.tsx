import React, { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Receipt, Eye, IndianRupee, Ban, CalendarDays, List, Download, MoreVertical } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable, type Column } from '@/components/common/DataTable';
import { usePermissions } from '@/store/hooks';
import { useSessionMode } from '@/hooks/useSessionMode';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { AxiosError } from 'axios';
import queryKeys from '@/lib/queryKeys';
import feeApi, { type StudentInvoice } from '../api/feeApi';
import { formatSessionMonthRange, getSessionMonths } from '@/utils/academicSession';

interface InvoicesTableProps {
  invoices: StudentInvoice[];
  isLoading: boolean;
  onCollectPayment: (invoice: StudentInvoice) => void;
  onViewLedger: (studentId: string) => void;
  onViewInvoiceDetails: (invoice: StudentInvoice) => void;
  onIssueInvoiceClick?: () => void;
}

export const InvoicesTable: React.FC<InvoicesTableProps> = ({
  invoices,
  isLoading,
  onCollectPayment,
  onViewLedger,
  onViewInvoiceDetails,
  onIssueInvoiceClick,
}) => {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const { isReadOnly, selectedSession, currentSession } = useSessionMode();
  const canCollect = !isReadOnly && can('fees', 'collect');
  const canAdjust = !isReadOnly && can('fees', 'adjust');

  const [cancelTarget, setCancelTarget] = useState<StudentInvoice | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [viewMode, setViewMode] = useState<'invoice' | 'monthly'>('invoice');

  // Resolve active/selected academic session and generate all spanned month columns dynamically (supports any start/end month & length)
  const resolvedSession = useMemo(
    () => selectedSession || currentSession || invoices[0]?.academicYear || null,
    [selectedSession, currentSession, invoices]
  );

  const sessionMonths = useMemo(
    () => getSessionMonths(resolvedSession),
    [resolvedSession]
  );

  const sessionRangeLabel = useMemo(
    () => formatSessionMonthRange(resolvedSession),
    [resolvedSession]
  );

  const handleDownloadMonthlyCsv = () => {
    if (!invoices || invoices.length === 0) {
      toast.error('No invoices available to export');
      return;
    }

    const esc = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };

    const headers = [
      'Invoice No',
      'Student Name',
      'Admission No',
      'Class',
      'Invoice Title',
      'Total (INR)',
      'Balance (INR)',
      ...sessionMonths.map((m) => `${m.label} ${m.year}`),
      'Paid (INR)',
      'Status',
    ];

    const rows = invoices.map((inv) => {
      const studentUser = inv.student?.user || inv.student?.account;
      const studentName = studentUser
        ? `${studentUser.firstName || ''} ${studentUser.lastName || ''}`.trim()
        : (inv.student?.admissionNumber ? `Student (${inv.student.admissionNumber})` : 'Unknown Student');
      const clsLabel = inv.classroom ? `${inv.classroom.name} (${inv.classroom.section})` : '';
      const byMonth = getMonthlyMap(inv);

      return [
        inv.invoiceNumber,
        studentName,
        inv.student?.admissionNumber || '',
        clsLabel,
        inv.title,
        Number(inv.totalAmount || 0),
        Number(inv.balanceAmount || 0),
        ...sessionMonths.map((m) => Number(byMonth[m.key] || 0)),
        Number(inv.paidAmount || 0),
        inv.status,
      ]
        .map(esc)
        .join(',');
    });

    const csvContent = [headers.map(esc).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const sessionLabel = (selectedSession?.name || currentSession?.name || 'session').replace(/\s+/g, '_');
    a.download = `Monthwise_Fee_Invoices_${sessionLabel}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast.success('Month-wise fee sheet downloaded');
  };
  // Resolve month-wise payment map (uses backend paymentsByMonth, with client fallback from inv.payments)
  const getMonthlyMap = (inv: StudentInvoice): Record<string, number> => {
    if (inv.paymentsByMonth && Object.keys(inv.paymentsByMonth).length > 0) {
      return inv.paymentsByMonth;
    }
    const map: Record<string, number> = {};
    for (const p of inv.payments || []) {
      if (p.status === 'REVERSED' || p.status === 'CANCELLED') continue;
      const amt = Number(p.amountPaid ?? p.amount ?? 0);
      if (amt <= 0 || !p.paymentDate) continue;
      const m = String(p.paymentDate).match(/^(\d{4})-(\d{2})/);
      let key = m ? `${m[1]}-${m[2]}` : '';
      if (!key) {
        const d = new Date(p.paymentDate);
        if (!Number.isNaN(d.getTime())) {
          key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        }
      }
      if (key) map[key] = (map[key] || 0) + amt;
    }
    return map;
  };

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => feeApi.cancelInvoice(id, reason),
    onSuccess: () => {
      toast.success('Invoice cancelled successfully');
      queryClient.invalidateQueries({ queryKey: queryKeys.fees.all });
      setCancelTarget(null);
      setCancelReason('');
    },
    onError: (err: AxiosError<{ message?: string }>) => {
      toast.error(err?.response?.data?.message || 'Failed to cancel invoice');
    },
  });

  const renderInvoiceActionsMenu = (inv: StudentInvoice) => {
    const balance = Number(inv.balanceAmount || 0);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-xl text-muted-foreground hover:text-foreground"
            aria-label="Invoice Actions"
          >
            <MoreVertical className="w-4 h-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48 rounded-xl">
          {canCollect && balance > 0 && inv.status !== 'CANCELLED' && (
            <DropdownMenuItem
              onClick={() => onCollectPayment(inv)}
              className="gap-2 text-xs font-semibold cursor-pointer text-primary"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              Collect Payment
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              if (onViewInvoiceDetails) onViewInvoiceDetails(inv);
              else onViewLedger(inv.studentId);
            }}
            className="gap-2 text-xs font-medium cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-muted-foreground" />
            View Ledger &amp; Details
          </DropdownMenuItem>
          {canAdjust && Number(inv.paidAmount || 0) === 0 && inv.status !== 'CANCELLED' && inv.status !== 'PAID' && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => setCancelTarget(inv)}
                className="gap-2 text-xs font-medium cursor-pointer text-destructive focus:text-destructive"
              >
                <Ban className="w-3.5 h-3.5" />
                Cancel Invoice
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const columns: Column<StudentInvoice>[] = [
    {
      header: 'Invoice No.',
      cell: (inv) => (
        <span className="font-mono text-xs font-semibold text-primary">
          {inv.invoiceNumber}
        </span>
      ),
    },
    {
      header: 'Student',
      cell: (inv) => {
        const studentUser = inv.student?.user || inv.student?.account;
        const studentName = studentUser
          ? `${studentUser.firstName || ''} ${studentUser.lastName || ''}`.trim()
          : (inv.student?.admissionNumber ? `Student (${inv.student.admissionNumber})` : 'Unknown Student');
        const admNo = inv.student?.admissionNumber || '—';
        return (
          <div>
            <div className="font-medium text-foreground text-xs">{studentName}</div>
            <div className="text-[11px] text-muted-foreground">Adm: {admNo}</div>
          </div>
        );
      },
    },
    {
      header: 'Class',
      cell: (inv) => (
        <span className="text-xs text-muted-foreground">
          {inv.classroom ? `${inv.classroom.name} (${inv.classroom.section})` : '—'}
        </span>
      ),
    },
    {
      header: 'Title & Due',
      cell: (inv) => (
        <div>
          <div className="text-xs font-medium text-foreground line-clamp-1">{inv.title}</div>
          <div className="text-[11px] text-muted-foreground">Due: {inv.dueDate}</div>
        </div>
      ),
    },
    {
      header: 'Total (₹)',
      className: 'text-right whitespace-nowrap',
      cell: (inv) => (
        <div className="text-right text-xs font-semibold text-foreground tabular-nums whitespace-nowrap">
          ₹{Number(inv.totalAmount).toLocaleString('en-IN')}
        </div>
      ),
    },
    {
      header: 'Paid (₹)',
      className: 'text-right whitespace-nowrap',
      cell: (inv) => (
        <div className="text-right text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
          ₹{Number(inv.paidAmount).toLocaleString('en-IN')}
        </div>
      ),
    },
    {
      header: 'Balance (₹)',
      className: 'text-right whitespace-nowrap',
      cell: (inv) => (
        <div className="text-right text-xs font-bold text-amber-700 dark:text-amber-400 tabular-nums whitespace-nowrap">
          ₹{Number(inv.balanceAmount || 0).toLocaleString('en-IN')}
        </div>
      ),
    },
    {
      header: 'Status',
      className: 'text-center',
      cell: (inv) => (
        <div className="flex justify-center">
          <StatusBadge status={inv.status} />
        </div>
      ),
    },
    {
      header: 'Actions',
      className: 'text-center w-[76px] min-w-[76px]',
      cell: (inv) => (
        <div className="flex justify-center">
          {renderInvoiceActionsMenu(inv)}
        </div>
      ),
    },
  ];

  // Mobile card view representation
  const renderMobileCard = (inv: StudentInvoice) => {
    const studentUser = inv.student?.user || inv.student?.account;
    const studentName = studentUser
      ? `${studentUser.firstName || ''} ${studentUser.lastName || ''}`.trim()
      : (inv.student?.admissionNumber ? `Student (${inv.student.admissionNumber})` : 'Unknown Student');
    const balance = Number(inv.balanceAmount || 0);

    return (
      <div className="p-4 bg-card border border-border/80 rounded-xl space-y-3 shadow-xs">
        <div className="flex justify-between items-start">
          <div>
            <span className="font-mono text-xs font-semibold text-primary">{inv.invoiceNumber}</span>
            <h4 className="text-sm font-semibold text-foreground mt-0.5">{studentName}</h4>
            <p className="text-xs text-muted-foreground">
              {inv.classroom ? `${inv.classroom.name} (${inv.classroom.section})` : '—'}
            </p>
          </div>
          <StatusBadge status={inv.status} />
        </div>

        <div className="grid grid-cols-3 gap-2 py-2 border-y border-border/50 text-xs">
          <div>
            <span className="text-[11px] text-muted-foreground block">Total</span>
            <span className="font-semibold text-foreground">₹{Number(inv.totalAmount).toLocaleString('en-IN')}</span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">Paid</span>
            <span className="font-semibold text-emerald-600">₹{Number(inv.paidAmount).toLocaleString('en-IN')}</span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">Balance</span>
            <span className="font-bold text-amber-700">₹{balance.toLocaleString('en-IN')}</span>
          </div>
        </div>

        <div className="flex justify-between items-center pt-1">
          <span className="text-xs text-muted-foreground">Due: {inv.dueDate}</span>
          {renderInvoiceActionsMenu(inv)}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* View Mode Toggle (Normal View vs Month-wise View) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-muted/50 border border-border/80 w-fit">
          <button
            type="button"
            onClick={() => setViewMode('invoice')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${viewMode === 'invoice'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
              }`}
          >
            <List className="w-3.5 h-3.5" />
            Normal View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${viewMode === 'monthly'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
              }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Month-wise View
          </button>
        </div>

        {viewMode === 'monthly' && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
            <p className="text-xs text-muted-foreground">
              Session: {sessionRangeLabel || (sessionMonths.length > 0 ? `${sessionMonths[0].shortLabel} – ${sessionMonths[sessionMonths.length - 1].shortLabel}` : '—')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadMonthlyCsv}
              disabled={isLoading || invoices.length === 0}
              className="h-9 sm:h-8 text-xs font-semibold gap-1.5 rounded-xl w-full sm:w-auto"
            >
              <Download className="w-3.5 h-3.5" />
              Download Month-wise Sheet
            </Button>
          </div>
        )}
      </div>

      {viewMode === 'invoice' ? (
        <DataTable
          columns={columns}
          data={invoices}
          keyExtractor={(inv) => inv.id}
          isLoading={isLoading}
          emptyTitle="No student invoices found"
          emptyDescription="Generate an invoice for an individual student or issue in bulk for an entire classroom to start collection."
          emptyIcon={Receipt}
          emptyActionLabel={onIssueInvoiceClick ? "Issue Class Invoices" : undefined}
          onEmptyAction={onIssueInvoiceClick}
          renderMobileCard={renderMobileCard}
        />
      ) : isLoading ? (
        <div className="p-6 text-center text-xs text-muted-foreground bg-card border border-border/60 rounded-2xl">
          Loading month-wise payment breakdown...
        </div>
      ) : invoices.length === 0 ? (
        <div className="p-8 text-center text-xs text-muted-foreground bg-card border border-border/60 rounded-2xl">
          No student invoices found.
        </div>
      ) : (
        <div className="space-y-3">
          {/* Mobile Month-wise Cards */}
          <div className="md:hidden space-y-2.5">
            {invoices.map((inv) => {
              const studentUser = inv.student?.user || inv.student?.account;
              const studentName = studentUser
                ? `${studentUser.firstName || ''} ${studentUser.lastName || ''}`.trim()
                : (inv.student?.admissionNumber ? `Student (${inv.student.admissionNumber})` : 'Unknown Student');
              const balance = Number(inv.balanceAmount || 0);
              const byMonth = getMonthlyMap(inv);

              return (
                <div key={inv.id} className="bg-card border border-border/80 rounded-xl p-3.5 space-y-3 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-primary">{inv.invoiceNumber}</span>
                      <h4 className="text-sm font-semibold text-foreground truncate">{studentName}</h4>
                      <p className="text-xs text-muted-foreground truncate">
                        {inv.classroom ? `${inv.classroom.name} (${inv.classroom.section})` : '—'} • {inv.title}
                      </p>
                    </div>
                    <StatusBadge status={inv.status} />
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {sessionMonths.map((m) => {
                      const amt = Number(byMonth[m.key] || 0);
                      return (
                        <div
                          key={m.key}
                          className={`px-2 py-1.5 rounded-lg border text-center ${amt > 0
                            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : 'bg-muted/20 border-border/50 text-muted-foreground'
                            }`}
                        >
                          <span className="block text-[10px] font-bold uppercase">{m.label}</span>
                          <span className="text-[11px] font-semibold">
                            {amt > 0 ? `₹${amt.toLocaleString('en-IN')}` : '-'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-border/50">
                    <div>
                      <span className="text-muted-foreground">Total: </span>
                      <span className="font-semibold">₹{Number(inv.totalAmount).toLocaleString('en-IN')}</span>
                      <span className="mx-1.5 text-border">|</span>
                      <span className="text-muted-foreground">Bal: </span>
                      <span className="font-bold text-amber-700">₹{balance.toLocaleString('en-IN')}</span>
                    </div>
                    {renderInvoiceActionsMenu(inv)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop 12-Month Columns Table (Single scroll container inside Shadcn <Table> so sticky left/right work cleanly) */}
          <div className="hidden md:block bg-card border border-border/60 rounded-2xl shadow-xs overflow-hidden">
            <Table className="w-max min-w-full border-collapse">
              <TableHeader className="bg-slate-100 dark:bg-muted text-[11px] uppercase text-muted-foreground">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="sticky left-0 z-20 bg-slate-100 dark:bg-muted min-w-[170px]">Student</TableHead>
                  <TableHead className="sticky left-[170px] z-20 bg-slate-100 dark:bg-muted min-w-[120px] border-r border-border/60">Class</TableHead>
                  <TableHead className="min-w-[180px]">Invoice Title</TableHead>
                  <TableHead className="text-right min-w-[95px]">Total (₹)</TableHead>
                  <TableHead className="text-right min-w-[95px]">Balance (₹)</TableHead>
                  {sessionMonths.map((m) => (
                    <TableHead key={m.key} className="text-right min-w-[82px]">
                      {m.label}
                    </TableHead>
                  ))}
                  <TableHead className="min-w-[110px]">Status</TableHead>
                  <TableHead className="sticky right-0 z-20 bg-slate-100 dark:bg-muted text-center w-[76px] min-w-[76px] px-2 border-l border-border/80">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv) => {
                  const studentUser = inv.student?.user || inv.student?.account;
                  const studentName = studentUser
                    ? `${studentUser.firstName || ''} ${studentUser.lastName || ''}`.trim()
                    : (inv.student?.admissionNumber ? `Student (${inv.student.admissionNumber})` : 'Unknown Student');
                  const balance = Number(inv.balanceAmount || 0);
                  const byMonth = getMonthlyMap(inv);

                  return (
                    <TableRow key={inv.id} className="group hover:bg-slate-50 dark:hover:bg-slate-800 text-xs transition-colors">
                      <TableCell className="sticky left-0 z-10 bg-card group-hover:bg-slate-50 dark:group-hover:bg-slate-800 transition-colors py-3 min-w-[170px]">
                        <div className="font-semibold text-foreground">{studentName}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">{inv.invoiceNumber}</div>
                      </TableCell>
                      <TableCell className="sticky left-[170px] z-10 bg-card group-hover:bg-slate-50 dark:group-hover:bg-slate-800 transition-colors py-3 min-w-[120px] border-r border-border/60 text-muted-foreground">
                        {inv.classroom ? `${inv.classroom.name} (${inv.classroom.section})` : '—'}
                      </TableCell>
                      <TableCell className="py-3 max-w-[200px] truncate font-medium text-foreground">
                        {inv.title}
                      </TableCell>
                      <TableCell className="py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                        ₹{Number(inv.totalAmount).toLocaleString('en-IN')}
                      </TableCell>
                      <TableCell className="py-3 text-right font-bold text-amber-700 dark:text-amber-400 tabular-nums whitespace-nowrap">
                        ₹{balance.toLocaleString('en-IN')}
                      </TableCell>
                      {sessionMonths.map((m) => {
                        const amt = Number(byMonth[m.key] || 0);
                        return (
                          <TableCell
                            key={m.key}
                            className={`py-3 text-right tabular-nums whitespace-nowrap ${amt > 0
                              ? 'font-bold text-emerald-600 dark:text-emerald-400'
                              : 'text-muted-foreground/60'
                              }`}
                          >
                            {amt > 0 ? `₹${amt.toLocaleString('en-IN')}` : '-'}
                          </TableCell>
                        );
                      })}
                      <TableCell className="py-3">
                        <StatusBadge status={inv.status} />
                      </TableCell>
                      <TableCell className="sticky right-0 z-10 bg-card group-hover:bg-slate-50 dark:group-hover:bg-slate-800 transition-colors py-3 px-2 text-center w-[76px] min-w-[76px] border-l border-border/80">
                        {renderInvoiceActionsMenu(inv)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <AlertDialog
        open={!!cancelTarget}
        onOpenChange={(open) => {
          if (!open) {
            setCancelTarget(null);
            setCancelReason('');
          }
        }}
      >
        <AlertDialogContent className="rounded-2xl max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel Invoice {cancelTarget?.invoiceNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the unpaid invoice as <strong>CANCELLED</strong> and zero out its pending balance.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-2">
            <Input
              placeholder="Cancellation reason (optional)"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="h-9 text-xs rounded-xl"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl text-xs">Keep Invoice</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => cancelTarget && cancelMutation.mutate({ id: cancelTarget.id, reason: cancelReason })}
              disabled={cancelMutation.isPending}
              className="rounded-xl text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelMutation.isPending ? 'Cancelling...' : 'Cancel Invoice'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default InvoicesTable;
