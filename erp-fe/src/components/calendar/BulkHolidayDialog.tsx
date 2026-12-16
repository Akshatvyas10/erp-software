import { useEffect, useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Loader2, Lock } from 'lucide-react';
import { cn } from '../../lib/utils';
import { getApiErrorMessage } from '../../lib/errorUtils';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { ResponsiveModal } from '../common/ResponsiveModal';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '../ui/form';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../ui/select';
import { toast } from 'sonner';
import { useBulkGenerateHolidays } from '../../hooks/useEvents';
import { useSessionMode } from '@/hooks/useSessionMode';
import { fetchAcademicYears } from '@/features/school-config/api/academicYearApi';
import { formatSessionMonthRange } from '@/utils/academicSession';

const formSchema = z.object({
    academicYearId: z.string().min(1, 'Please select an academic session.'),
    saturdayRule: z.enum(['NONE', 'ALL', 'SECOND_FOURTH', 'HALF_DAY']),
    sundayRule: z.enum(['NONE', 'ALL']),
});

type FormValues = z.infer<typeof formSchema>;

interface BulkHolidayDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const getSessionStoredRules = (sessionId?: string | null): { saturdayRule: FormValues['saturdayRule']; sundayRule: FormValues['sundayRule'] } => {
    if (!sessionId) return { saturdayRule: 'NONE', sundayRule: 'ALL' };
    try {
        const stored = localStorage.getItem(`calendarSessionSetup:${sessionId}`);
        if (!stored) return { saturdayRule: 'NONE', sundayRule: 'ALL' };
        const parsed = JSON.parse(stored);
        return {
            saturdayRule: parsed?.saturdayRule || 'NONE',
            sundayRule: parsed?.sundayRule || 'ALL',
        };
    } catch {
        return { saturdayRule: 'NONE', sundayRule: 'ALL' };
    }
};

export function BulkHolidayDialog({ open, onOpenChange }: BulkHolidayDialogProps) {
    const { mutate: generateHolidays, isPending } = useBulkGenerateHolidays();
    const { selectedSession, currentSession } = useSessionMode();

    const { data: academicYears = [] } = useQuery({
        queryKey: ['academic-years'],
        queryFn: fetchAcademicYears,
        enabled: open,
    });

    const defaultSessionId = selectedSession?.id || currentSession?.id || academicYears[0]?.id || '';

    const form = useForm<FormValues>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            academicYearId: defaultSessionId,
            ...getSessionStoredRules(defaultSessionId),
        },
    });

    // Re-populate form whenever modal opens or selected session changes — never leak stale values across sessions
    useEffect(() => {
        if (!open) return;
        const targetId = selectedSession?.id || currentSession?.id || academicYears[0]?.id || '';
        const rules = getSessionStoredRules(targetId);
        form.reset({
            academicYearId: targetId,
            saturdayRule: rules.saturdayRule,
            sundayRule: rules.sundayRule,
        });
    }, [open, selectedSession?.id, currentSession?.id, academicYears, form]);

    const watchedYearId = useWatch({ control: form.control, name: 'academicYearId' });
    const resolvedFormSession = useMemo(
        () =>
            academicYears.find((y) => y.id === watchedYearId) ||
            (selectedSession?.id === watchedYearId ? selectedSession : null) ||
            currentSession ||
            null,
        [academicYears, watchedYearId, selectedSession, currentSession]
    );

    const isSelectedSessionReadOnly = Boolean(
        resolvedFormSession && (!resolvedFormSession.isCurrent || resolvedFormSession.status === 'COMPLETED')
    );

    const handleSessionSelect = (sessionId: string) => {
        const rules = getSessionStoredRules(sessionId);
        form.setValue('academicYearId', sessionId, { shouldValidate: true });
        form.setValue('saturdayRule', rules.saturdayRule);
        form.setValue('sundayRule', rules.sundayRule);
    };

    const onSubmit = (data: FormValues) => {
        generateHolidays(
            {
                academicYearId: data.academicYearId,
                saturdayRule: data.saturdayRule,
                sundayRule: data.sundayRule,
            },
            {
                onSuccess: (res) => {
                    try {
                        localStorage.setItem(
                            `calendarSessionSetup:${data.academicYearId}`,
                            JSON.stringify({
                                saturdayRule: data.saturdayRule,
                                sundayRule: data.sundayRule,
                            })
                        );
                    } catch {
                        // Ignore storage quota errors
                    }
                    toast.success(res.message || 'Holidays generated successfully');
                    onOpenChange(false);
                },
                onError: (err: unknown) => {
                    toast.error(getApiErrorMessage(err, 'Failed to generate holidays'));
                },
            }
        );
    };

    const labelCls = 'text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-foreground';
    const inputCls = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

    const sessionRangeText = resolvedFormSession ? formatSessionMonthRange(resolvedFormSession) : '';

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={(isOpen) => {
                onOpenChange(isOpen);
                if (!isOpen) form.reset();
            }}
            title="Academic Session & Holiday Setup"
            description="Select an academic session and configure recurring weekend holiday rules."
            maxWidth="sm:max-w-[450px]"
            footer={
                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 w-full">
                    <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form="bulk-holiday-form"
                        className="w-full sm:w-auto"
                        disabled={isPending || isSelectedSessionReadOnly || !watchedYearId}
                    >
                        {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Generate Holidays
                    </Button>
                </div>
            }
        >
            <Form {...form}>
                <form id="bulk-holiday-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <FormField
                        control={form.control}
                        name="academicYearId"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel className={labelCls}>Academic Session</FormLabel>
                                <Select
                                    value={field.value}
                                    onValueChange={handleSessionSelect}
                                >
                                    <FormControl>
                                        <SelectTrigger className={cn(inputCls, 'bg-muted/50 border border-border/50')}>
                                            <SelectValue placeholder="Select academic session" />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        {academicYears.map((yr) => (
                                            <SelectItem key={yr.id} value={yr.id}>
                                                <div className="flex items-center gap-2">
                                                    <span>{yr.name}</span>
                                                    {yr.isCurrent && (
                                                        <Badge variant="secondary" className="text-[9px] px-1.5 py-0 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                                            Active
                                                        </Badge>
                                                    )}
                                                </div>
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    {resolvedFormSession && (
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-primary/10 border border-primary/20 text-xs">
                            <div className="flex items-center gap-2">
                                <CalendarDays className="w-4 h-4 text-primary shrink-0" />
                                <span className="font-medium text-foreground">
                                    {sessionRangeText || resolvedFormSession.name}
                                </span>
                            </div>
                            <Badge variant="outline" className="font-mono text-[10px] bg-background">
                                {resolvedFormSession.name}
                            </Badge>
                        </div>
                    )}

                    {isSelectedSessionReadOnly && (
                        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>This session is inactive/read-only. Activate it before generating holidays.</span>
                        </div>
                    )}

                    <FormField
                        control={form.control}
                        name="sundayRule"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel className={labelCls}>Sundays</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl>
                                        <SelectTrigger className={cn(inputCls, 'bg-muted/50 border border-border/50')}>
                                            <SelectValue placeholder="Select Sunday rule" />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        <SelectItem value="ALL">All Sundays are holidays</SelectItem>
                                        <SelectItem value="NONE">No Sunday holidays</SelectItem>
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <FormField
                        control={form.control}
                        name="saturdayRule"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel className={labelCls}>Saturdays</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl>
                                        <SelectTrigger className={cn(inputCls, 'bg-muted/50 border border-border/50')}>
                                            <SelectValue placeholder="Select Saturday rule" />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        <SelectItem value="NONE">No Saturday holidays</SelectItem>
                                        <SelectItem value="ALL">All Saturdays are holidays</SelectItem>
                                        <SelectItem value="SECOND_FOURTH">2nd and 4th Saturday</SelectItem>
                                        <SelectItem value="HALF_DAY">Half-day on all Saturdays</SelectItem>
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                </form>
            </Form>
        </ResponsiveModal>
    );
}
