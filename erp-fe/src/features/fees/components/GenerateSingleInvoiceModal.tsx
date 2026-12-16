import React, { useState, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import feeApi, { type FeeHead } from '../api/feeApi';
import api from '@/lib/api';
import queryKeys from '@/lib/queryKeys';
import { toast } from 'sonner';
import { Plus, Trash2, Receipt, Loader2 } from 'lucide-react';
import type { Student } from '@/types/erp';
import type { AcademicYear } from '@/features/school-config/api/academicYearApi';

interface GenerateSingleInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  feeHeads: FeeHead[];
  academicYears: AcademicYear[];
  preselectedStudentId?: string;
}

interface LineItemDraft {
  feeHeadId: string;
  title: string;
  amount: string;
  discountAmount: string;
}

export const GenerateSingleInvoiceModal: React.FC<GenerateSingleInvoiceModalProps> = ({
  isOpen,
  onClose,
  feeHeads,
  academicYears,
  preselectedStudentId = '',
}) => {
  const queryClient = useQueryClient();
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];

  const [studentId, setStudentId] = useState(preselectedStudentId);
  const [academicYearId, setAcademicYearId] = useState(currentYear?.id || '');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().split('T')[0];
  });
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<LineItemDraft[]>([
    { feeHeadId: '', title: '', amount: '', discountAmount: '0' },
  ]);

  const { data: studentsList = [] } = useQuery<Student[]>({
    queryKey: ['students', 'single-invoice-picker'],
    enabled: isOpen,
    queryFn: async () => {
      const res = await api.get('/students?limit=250');
      return res.data?.data?.students || res.data?.data || [];
    },
  });

  const activeHeads = useMemo(
    () => feeHeads.filter((h) => (h.status ? h.status === 'ACTIVE' : h.isActive !== false)),
    [feeHeads]
  );

  const totalNet = useMemo(
    () =>
      items.reduce((sum, item) => {
        const amt = Math.max(0, Number(item.amount || 0));
        const disc = Math.max(0, Number(item.discountAmount || 0));
        return sum + Math.max(0, amt - disc);
      }, 0),
    [items]
  );

  const handleAddRow = () => {
    setItems((prev) => [...prev, { feeHeadId: '', title: '', amount: '', discountAmount: '0' }]);
  };

  const handleRemoveRow = (idx: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleSelectHead = (idx: number, headId: string) => {
    const found = activeHeads.find((h) => h.id === headId);
    setItems((prev) =>
      prev.map((row, i) =>
        i === idx
          ? { ...row, feeHeadId: headId, title: found?.name || row.title }
          : row
      )
    );
  };

  const mutation = useMutation({
    mutationFn: () => {
      const targetStudent = studentId || preselectedStudentId;
      const targetYear = academicYearId || currentYear?.id;
      if (!targetStudent) throw new Error('Please select a student');
      if (!targetYear) throw new Error('Please select an academic year');
      if (title.trim().length < 3) throw new Error('Invoice title must be at least 3 characters');
      if (!dueDate) throw new Error('Due date is required');

      const validItems = items
        .filter((it) => it.feeHeadId && Number(it.amount) > 0)
        .map((it) => ({
          feeHeadId: it.feeHeadId,
          title: it.title.trim() || 'Fee Item',
          amount: Number(it.amount),
          discountAmount: Number(it.discountAmount || 0),
        }));

      if (validItems.length === 0) {
        throw new Error('Add at least one fee line item with an amount greater than 0');
      }

      return feeApi.generateSingleInvoice({
        studentId: targetStudent,
        academicYearId: targetYear,
        title: title.trim(),
        dueDate,
        notes: notes.trim() || undefined,
        items: validItems,
      });
    },
    onSuccess: () => {
      toast.success('Individual student invoice generated');
      queryClient.invalidateQueries({ queryKey: queryKeys.fees.all });
      setTitle('');
      setNotes('');
      setItems([{ feeHeadId: '', title: '', amount: '', discountAmount: '0' }]);
      onClose();
    },
    onError: (err: AxiosError<{ message?: string }> | Error) => {
      const msg =
        (err as AxiosError<{ message?: string }>)?.response?.data?.message ||
        err.message ||
        'Failed to generate invoice';
      toast.error(msg);
    },
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex flex-col w-[calc(100%-1.5rem)] sm:max-w-2xl max-h-[90dvh] sm:max-h-[85vh] p-0 overflow-hidden rounded-2xl gap-0">
        <DialogHeader className="shrink-0 border-b px-4 py-3.5 sm:px-6 sm:py-4 bg-muted/30">
          <DialogTitle className="text-lg font-bold flex items-center gap-2">
            <Receipt className="w-5 h-5 text-primary" />
            Generate Individual Student Invoice
          </DialogTitle>
          <DialogDescription className="text-xs">
            Create an itemized fee invoice (including optional, transport, or hostel charges) for a single student.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs font-semibold">Student *</Label>
              <Select value={studentId || preselectedStudentId} onValueChange={setStudentId}>
                <SelectTrigger className="mt-1 h-10 sm:h-9 rounded-xl text-xs">
                  <SelectValue placeholder="Select Student" />
                </SelectTrigger>
                <SelectContent>
                  {studentsList.map((s) => {
                    const name = s.account
                      ? `${s.account.firstName || ''} ${s.account.lastName || ''}`.trim()
                      : s.admissionNumber;
                    return (
                      <SelectItem key={s.id} value={s.id} className="text-xs">
                        {name} ({s.admissionNumber})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-semibold">Academic Session *</Label>
              <Select value={academicYearId || currentYear?.id || ''} onValueChange={setAcademicYearId}>
                <SelectTrigger className="mt-1 h-10 sm:h-9 rounded-xl text-xs">
                  <SelectValue placeholder="Select Session" />
                </SelectTrigger>
                <SelectContent>
                  {academicYears.map((y) => (
                    <SelectItem key={y.id} value={y.id} className="text-xs">
                      {y.name} {y.isCurrent ? '(Active)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs font-semibold">Invoice Title *</Label>
              <Input
                placeholder="e.g. Transport Fee - Term 2"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 h-10 sm:h-9 rounded-xl text-xs"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold">Due Date *</Label>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 h-10 sm:h-9 rounded-xl text-xs"
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">Fee Line Items *</Label>
              <Button type="button" variant="outline" size="sm" onClick={handleAddRow} className="h-7 text-[11px] gap-1 rounded-lg">
                <Plus className="w-3 h-3" /> Add Item
              </Button>
            </div>

            <div className="space-y-2">
              {items.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl border border-border bg-muted/20 items-end">
                  <div className="sm:col-span-5">
                    <Label className="text-[10px] text-muted-foreground">Fee Head</Label>
                    <Select value={row.feeHeadId} onValueChange={(v) => handleSelectHead(idx, v)}>
                      <SelectTrigger className="mt-1 h-9 rounded-lg text-xs bg-background">
                        <SelectValue placeholder="Choose Fee Head" />
                      </SelectTrigger>
                      <SelectContent>
                        {activeHeads.map((h) => (
                          <SelectItem key={h.id} value={h.id} className="text-xs">
                            <div className="flex items-center gap-1.5">
                              <span>{h.name}</span>
                              {h.isOptional && (
                                <Badge variant="outline" className="text-[9px] px-1 py-0">Optional</Badge>
                              )}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="sm:col-span-3">
                    <Label className="text-[10px] text-muted-foreground">Amount (₹)</Label>
                    <Input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={row.amount}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, amount: e.target.value } : it))
                        )
                      }
                      className="mt-1 h-9 rounded-lg text-xs bg-background"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <Label className="text-[10px] text-muted-foreground">Discount (₹)</Label>
                    <Input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={row.discountAmount}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, discountAmount: e.target.value } : it))
                        )
                      }
                      className="mt-1 h-9 rounded-lg text-xs bg-background"
                    />
                  </div>

                  <div className="sm:col-span-1 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 text-muted-foreground hover:text-destructive"
                      onClick={() => handleRemoveRow(idx)}
                      disabled={items.length === 1}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs font-semibold">Notes (Optional)</Label>
            <Textarea
              rows={2}
              placeholder="Optional remarks for this invoice"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 rounded-xl text-xs"
            />
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-primary/5 border border-primary/20">
            <span className="text-xs font-semibold text-foreground">Net Invoice Total</span>
            <span className="text-base font-extrabold text-primary">
              ₹{totalNet.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <DialogFooter className="shrink-0 border-t bg-background px-4 py-3 sm:px-6 sm:py-4 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="w-full sm:w-auto rounded-xl text-xs">
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
            className="w-full sm:w-auto rounded-xl text-xs font-bold gap-1.5"
          >
            {mutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Generate Invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default GenerateSingleInvoiceModal;
