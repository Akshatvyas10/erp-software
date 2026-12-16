import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { usePermissions } from '@/store/hooks';
import { useSessionMode } from '@/hooks/useSessionMode';
import { toast } from 'sonner';
import type { AxiosError } from 'axios';
import type { FeeStructure } from '../api/feeApi';
import type { Student, FeeQuota } from '@/types/erp';
import { STUDENT_QUOTA_OPTIONS, QUOTA_BADGE_CLASSES, getQuotaLabel, FEE_QUOTA } from '@/constants/quotas';
import { Award, Search, Percent } from 'lucide-react';

interface FeeConcessionsTabProps {
  structures: FeeStructure[];
}

export const FeeConcessionsTab: React.FC<FeeConcessionsTabProps> = ({ structures }) => {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const { isReadOnly } = useSessionMode();
  const canManage = !isReadOnly && can('fees', 'manage');

  const [search, setSearch] = useState('');
  const [quotaFilter, setQuotaFilter] = useState<string>('ALL');

  const { data: students = [], isLoading } = useQuery<Student[]>({
    queryKey: ['students', 'concessions-list'],
    queryFn: async () => {
      const res = await api.get('/students?limit=250');
      return res.data?.data?.students || res.data?.data || [];
    },
  });

  const updateQuotaMutation = useMutation({
    mutationFn: ({ studentId, feeQuota }: { studentId: string; feeQuota: FeeQuota }) =>
      api.put(`/students/${studentId}`, { feeQuota }),
    onSuccess: () => {
      toast.success('Student scholarship / concession quota updated');
      queryClient.invalidateQueries({ queryKey: ['students', 'concessions-list'] });
    },
    onError: (err: AxiosError<{ message?: string }>) => {
      toast.error(err?.response?.data?.message || 'Failed to update student quota');
    },
  });

  const activeDiscountRules = useMemo(() => {
    const rules: Array<{ structureName: string; quota: string; type: string; value: number; scope: string }> = [];
    structures.forEach((st) => {
      (st.discounts || []).forEach((d) => {
        rules.push({
          structureName: st.name,
          quota: d.quota,
          type: d.discountType,
          value: d.discountValue,
          scope: d.scope,
        });
      });
    });
    return rules;
  }, [structures]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      const quota = (s.feeQuota || 'REGULAR') as FeeQuota;
      if (quotaFilter !== 'ALL' && quota !== quotaFilter) return false;
      if (!q) return true;
      const fullName = s.account
        ? `${s.account.firstName || ''} ${s.account.lastName || ''}`.toLowerCase()
        : '';
      return (
        fullName.includes(q) ||
        (s.admissionNumber || '').toLowerCase().includes(q) ||
        (s.studentId || '').toLowerCase().includes(q)
      );
    });
  }, [students, search, quotaFilter]);

  return (
    <div className="space-y-4">
      {/* Configured Concession Rules Summary */}
      <Card className="rounded-2xl border-border/80 shadow-xs">
        <CardHeader className="p-4 border-b border-border/60 bg-muted/20">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <Percent className="w-4 h-4 text-primary" />
            Active Fee Structure Concession Rules
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          {activeDiscountRules.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No quota discount rules configured on fee structures yet. Add discount rules in the Fee Structures tab to apply automatic concessions during invoice generation.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {activeDiscountRules.map((r, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-border/70 bg-muted/20 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{r.structureName}</p>
                    <p className="text-[11px] text-muted-foreground">{getQuotaLabel(r.quota)} • {r.scope.replace(/_/g, ' ')}</p>
                  </div>
                  <Badge variant="outline" className="font-bold shrink-0 text-emerald-600 border-emerald-500/30">
                    {r.type === 'PERCENTAGE' ? `${r.value}%` : `₹${r.value}`}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Student Quota & Scholarship Assignment */}
      <Card className="rounded-2xl border-border/80 shadow-xs overflow-hidden">
        <CardHeader className="p-4 border-b border-border/60 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Award className="w-4 h-4 text-primary" />
              Student Scholarships &amp; Concessions
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Assign scholarship or staff-child fee quotas to students for automatic invoice concessions.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search student or adm no..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9 text-xs rounded-xl"
              />
            </div>
            <Select value={quotaFilter} onValueChange={setQuotaFilter}>
              <SelectTrigger className="h-9 w-full sm:w-44 text-xs rounded-xl">
                <SelectValue placeholder="All Quotas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-xs">All Quotas</SelectItem>
                {STUDENT_QUOTA_OPTIONS.map((q) => (
                  <SelectItem key={q.value} value={q.value} className="text-xs">
                    {q.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="text-xs font-semibold">Student</TableHead>
                <TableHead className="text-xs font-semibold">Admission No.</TableHead>
                <TableHead className="text-xs font-semibold">Transport</TableHead>
                <TableHead className="text-xs font-semibold">Current Quota</TableHead>
                {canManage && <TableHead className="text-xs font-semibold text-right">Fee Quota</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={canManage ? 5 : 4} className="text-center py-8 text-xs text-muted-foreground">
                    Loading students...
                  </TableCell>
                </TableRow>
              ) : filteredStudents.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canManage ? 5 : 4} className="text-center py-8 text-xs text-muted-foreground">
                    No students match your filter.
                  </TableCell>
                </TableRow>
              ) : (
                filteredStudents.slice(0, 50).map((s) => {
                  const name = s.account
                    ? `${s.account.firstName || ''} ${s.account.lastName || ''}`.trim()
                    : 'Student';
                  const quota = (s.feeQuota || FEE_QUOTA.REGULAR) as FeeQuota;
                  const badgeClass = QUOTA_BADGE_CLASSES[quota] || QUOTA_BADGE_CLASSES.REGULAR;
                  return (
                    <TableRow key={s.id} className="text-xs">
                      <TableCell className="font-semibold text-foreground">{name}</TableCell>
                      <TableCell className="font-mono text-muted-foreground">{s.admissionNumber || '—'}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {(s.transportationMode || 'SELF').replace(/_/g, ' ')}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[10px] ${badgeClass}`}>
                          {getQuotaLabel(quota)}
                        </Badge>
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <Select
                            value={quota}
                            disabled={updateQuotaMutation.isPending}
                            onValueChange={(val) =>
                              updateQuotaMutation.mutate({ studentId: s.id, feeQuota: val as FeeQuota })
                            }
                          >
                            <SelectTrigger className="h-8 w-44 ml-auto text-xs rounded-lg">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {STUDENT_QUOTA_OPTIONS.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
};

export default FeeConcessionsTab;
