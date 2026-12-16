import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, CalendarPlus, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import queryKeys from "@/lib/queryKeys";
import {
    findOverlappingSession,
    formatSessionMonthRange,
    suggestNextSessionDates,
} from "@/utils/academicSession";
import { DatePicker } from "@/components/common/DatePicker";

import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
    Form,
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { useAppDispatch } from "@/store/hooks";
import { setActiveAcademicYearId } from "@/store/slices/authSlice";
import { createAcademicYear, type AcademicYear } from "../api/academicYearApi";

const createSessionSchema = z
    .object({
        name: z.string().trim().min(4, "Session name is required (e.g. 2027-2028)").max(30),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        activate: z.boolean(),
        carryForwardClassrooms: z.boolean(),
        sourceAcademicYearId: z.string().optional(),
    })
    .refine((d) => !d.startDate || !d.endDate || new Date(d.endDate) > new Date(d.startDate), {
        message: "End date must be after start date",
        path: ["endDate"],
    })
    .refine((d) => !d.carryForwardClassrooms || Boolean(d.sourceAcademicYearId), {
        message: "Select a source session to carry forward classrooms",
        path: ["sourceAcademicYearId"],
    });

type CreateSessionValues = z.infer<typeof createSessionSchema>;

interface CreateSessionModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    existingYears: AcademicYear[];
}

export function CreateSessionModal({
    open,
    onOpenChange,
    existingYears,
}: CreateSessionModalProps) {
    const queryClient = useQueryClient();
    const dispatch = useAppDispatch();
    const [submitError, setSubmitError] = useState<string | null>(null);
    const defaults = useMemo(() => suggestNextSessionDates(existingYears), [existingYears]);

    const form = useForm<CreateSessionValues>({
        resolver: zodResolver(createSessionSchema),
        defaultValues: {
            name: defaults.name,
            startDate: defaults.startDate,
            endDate: defaults.endDate,
            activate: false,
            carryForwardClassrooms: false,
            sourceAcademicYearId: defaults.defaultSourceId,
        },
    });

    useEffect(() => {
        if (open) {
            setSubmitError(null);
            form.reset({
                name: defaults.name,
                startDate: defaults.startDate,
                endDate: defaults.endDate,
                activate: false,
                carryForwardClassrooms: false,
                sourceAcademicYearId: defaults.defaultSourceId,
            });
        }
    }, [open, defaults, form]);

    const watchedStartDate = useWatch({ control: form.control, name: "startDate" });
    const watchedEndDate = useWatch({ control: form.control, name: "endDate" });
    const effectiveStart = watchedStartDate || defaults.startDate;
    const effectiveEnd = watchedEndDate || defaults.endDate;

    const overlappingSession = useMemo(
        () => findOverlappingSession(effectiveStart, effectiveEnd, existingYears),
        [effectiveStart, effectiveEnd, existingYears]
    );

    const sessionPreviewRange = useMemo(
        () =>
            effectiveStart && effectiveEnd
                ? formatSessionMonthRange({ startDate: effectiveStart, endDate: effectiveEnd })
                : "",
        [effectiveStart, effectiveEnd]
    );

    const carryForward = useWatch({ control: form.control, name: "carryForwardClassrooms" });

    const createMutation = useMutation({
        mutationFn: (values: CreateSessionValues) => {
            const startDateVal = values.startDate || defaults.startDate;
            const endDateVal = values.endDate || defaults.endDate;
            const conflict = findOverlappingSession(startDateVal, endDateVal, existingYears);
            if (conflict) {
                throw new Error(
                    `Selected dates overlap with existing session "${conflict.name}" (${conflict.startDate} to ${conflict.endDate}).`
                );
            }
            return createAcademicYear({
                name: values.name,
                startDate: startDateVal,
                endDate: endDateVal,
                activate: values.activate,
                carryForwardClassrooms: values.carryForwardClassrooms,
                sourceAcademicYearId: values.carryForwardClassrooms ? values.sourceAcademicYearId : null,
            });
        },
        onSuccess: (created) => {
            setSubmitError(null);
            queryClient.invalidateQueries({ queryKey: ["academicYears"] });
            queryClient.invalidateQueries({ queryKey: ["academic-years"] });
            queryClient.invalidateQueries({ queryKey: ["currentAcademicYear"] });
            queryClient.invalidateQueries({ queryKey: ["classrooms"] });
            queryClient.invalidateQueries({ queryKey: queryKeys.fees.all });
            if (created.isCurrent) {
                dispatch(setActiveAcademicYearId(created.id));
            }
            toast.success(`Academic session ${created.name} created successfully.`);
            form.reset();
            onOpenChange(false);
        },
        onError: (err: unknown) => {
            const msg = getApiErrorMessage(err, "Failed to create academic session");
            setSubmitError(msg);
            toast.error(msg);
        },
    });

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={onOpenChange}
            title="Create Academic Session"
            description="Define a new academic session and optionally carry forward classroom structure."
            maxWidth="sm:max-w-md"
            footer={
                <div className="flex justify-end gap-2 w-full">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={createMutation.isPending}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form="create-session-form"
                        disabled={createMutation.isPending || Boolean(overlappingSession)}
                        className="gap-2"
                    >
                        {createMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                            <CalendarPlus className="h-4 w-4" />
                        )}
                        Create Session
                    </Button>
                </div>
            }
        >
            <Form {...form}>
                <form
                    id="create-session-form"
                    onSubmit={form.handleSubmit((v) => createMutation.mutate(v))}
                    className="space-y-4 py-2"
                >
                    <FormField
                        control={form.control}
                        name="name"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel className="text-xs font-semibold">Session Name *</FormLabel>
                                <FormControl>
                                    <Input placeholder="e.g. 2027-2028" {...field} />
                                </FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <FormField
                            control={form.control}
                            name="startDate"
                            render={({ field }) => (
                                <FormItem className="flex flex-col">
                                    <FormLabel className="text-xs font-semibold">Start Date *</FormLabel>
                                    <FormControl>
                                        <DatePicker
                                            value={field.value || ""}
                                            onChange={(val) => {
                                                setSubmitError(null);
                                                field.onChange(val);
                                            }}
                                            placeholder="Pick start date"
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="endDate"
                            render={({ field }) => (
                                <FormItem className="flex flex-col">
                                    <FormLabel className="text-xs font-semibold">End Date *</FormLabel>
                                    <FormControl>
                                        <DatePicker
                                            value={field.value || ""}
                                            onChange={(val) => {
                                                setSubmitError(null);
                                                field.onChange(val);
                                            }}
                                            placeholder="Pick end date"
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </div>

                    {overlappingSession && (
                        <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                            <span>
                                Overlap detected with session <strong>{overlappingSession.name}</strong> (
                                {overlappingSession.startDate} to {overlappingSession.endDate}). Please choose a
                                non-overlapping date range.
                            </span>
                        </div>
                    )}

                    {submitError && !overlappingSession && (
                        <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                            <span>{submitError}</span>
                        </div>
                    )}

                    {sessionPreviewRange && (
                        <p className="text-[11px] text-muted-foreground bg-muted/40 border border-border/60 rounded-lg px-2.5 py-1.5">
                            Session Months: <strong className="text-foreground">{sessionPreviewRange}</strong>
                        </p>
                    )}

                    <FormField
                        control={form.control}
                        name="activate"
                        render={({ field }) => (
                            <FormItem className="flex items-center justify-between rounded-xl border border-border/60 p-3 bg-muted/20">
                                <div>
                                    <FormLabel className="text-xs font-semibold">Set as Active Session</FormLabel>
                                    <FormDescription className="text-[11px]">
                                        Immediately switch the school's current session to this year.
                                    </FormDescription>
                                </div>
                                <FormControl>
                                    <Switch checked={field.value} onCheckedChange={field.onChange} />
                                </FormControl>
                            </FormItem>
                        )}
                    />

                    {existingYears.length > 0 && (
                        <>
                            <FormField
                                control={form.control}
                                name="carryForwardClassrooms"
                                render={({ field }) => (
                                    <FormItem className="flex items-center justify-between rounded-xl border border-border/60 p-3 bg-muted/20">
                                        <div>
                                            <FormLabel className="text-xs font-semibold">Carry Forward Classrooms</FormLabel>
                                            <FormDescription className="text-[11px]">
                                                Copy class/section structure without copying students or fees.
                                            </FormDescription>
                                        </div>
                                        <FormControl>
                                            <Switch checked={field.value} onCheckedChange={field.onChange} />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />

                            {carryForward && (
                                <FormField
                                    control={form.control}
                                    name="sourceAcademicYearId"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="text-xs font-semibold">Source Session *</FormLabel>
                                            <Select value={field.value} onValueChange={field.onChange}>
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Select source session" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {existingYears.map((y) => (
                                                        <SelectItem key={y.id} value={y.id}>
                                                            {y.name} {y.isCurrent ? "(Active)" : ""}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            )}
                        </>
                    )}
                </form>
            </Form>
        </ResponsiveModal>
    );
}
