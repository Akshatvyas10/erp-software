import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, Clock, Loader2, Save, ShieldAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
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
import { updateFeePolicySettings, type FeePolicySettings } from "../api/schoolConfigApi";

const feePolicySchema = z
    .object({
        enabled: z.boolean(),
        startDaysBeforeDue: z.coerce.number().int().min(0, "Must be 0 or more").max(60, "Max 60 days"),
        maxRemindersPerDay: z.coerce.number().int().min(1, "Min 1").max(10, "Max 10"),
        channels: z.enum(["EMAIL", "SMS", "BOTH"]),
        remindBeforeExam: z.boolean(),
        lateFine: z.object({
            enabled: z.boolean(),
            graceDays: z.coerce.number().int().min(0, "Must be 0 or more").max(60, "Max 60 days"),
            fineType: z.enum(["FIXED", "PERCENTAGE"]),
            fineValue: z.coerce.number().min(0, "Must be >= 0").max(100000),
            maxCap: z.union([z.coerce.number().min(0).max(1000000), z.literal(""), z.null()]).optional(),
            applyScope: z.enum(["PER_INSTALLMENT", "TOTAL_PENDING"]),
        }),
    })
    .superRefine((val, ctx) => {
        if (val.lateFine.fineType === "PERCENTAGE" && val.lateFine.fineValue > 100) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Percentage fine cannot exceed 100%",
                path: ["lateFine", "fineValue"],
            });
        }
    });

type FeePolicyFormValues = z.infer<typeof feePolicySchema>;

function normalizeInitialPolicy(raw?: FeePolicySettings | null): FeePolicyFormValues {
    const startDays =
        raw?.startDaysBeforeDue ??
        (Array.isArray(raw?.daysBeforeDue) && raw.daysBeforeDue.length > 0
            ? Math.max(...raw.daysBeforeDue)
            : 7);

    return {
        enabled: Boolean(raw?.enabled),
        startDaysBeforeDue: startDays,
        maxRemindersPerDay: raw?.maxRemindersPerDay ?? 1,
        channels: raw?.channels || "BOTH",
        remindBeforeExam: Boolean(raw?.remindBeforeExam),
        lateFine: {
            enabled: Boolean(raw?.lateFine?.enabled),
            graceDays: raw?.lateFine?.graceDays ?? 5,
            fineType: raw?.lateFine?.fineType || "FIXED",
            fineValue: raw?.lateFine?.fineValue ?? 50,
            maxCap: raw?.lateFine?.maxCap ?? "",
            applyScope: raw?.lateFine?.applyScope || "PER_INSTALLMENT",
        },
    };
}

interface FeeRemindersLateFineTabProps {
    initialPolicy?: FeePolicySettings | null;
    currencySymbol?: string;
}

export function FeeRemindersLateFineTab({
    initialPolicy,
    currencySymbol = "₹",
}: FeeRemindersLateFineTabProps) {
    const queryClient = useQueryClient();

    const form = useForm<FeePolicyFormValues>({
        resolver: zodResolver(feePolicySchema) as never,
        defaultValues: normalizeInitialPolicy(initialPolicy),
    });

    useEffect(() => {
        form.reset(normalizeInitialPolicy(initialPolicy));
    }, [initialPolicy, form]);

    const mutation = useMutation({
        mutationFn: (values: FeePolicyFormValues) =>
            updateFeePolicySettings({
                enabled: values.enabled,
                startDaysBeforeDue: Number(values.startDaysBeforeDue),
                maxRemindersPerDay: Number(values.maxRemindersPerDay),
                channels: values.channels,
                remindBeforeExam: values.remindBeforeExam,
                lateFine: {
                    enabled: values.lateFine.enabled,
                    graceDays: Number(values.lateFine.graceDays),
                    fineType: values.lateFine.fineType,
                    fineValue: Number(values.lateFine.fineValue),
                    maxCap:
                        values.lateFine.maxCap === "" ||
                        values.lateFine.maxCap === null ||
                        values.lateFine.maxCap === undefined
                            ? null
                            : Number(values.lateFine.maxCap),
                    applyScope: values.lateFine.applyScope,
                },
            }),
        onSuccess: () => {
            toast.success("Fee reminder & late fine policy saved");
            queryClient.invalidateQueries({ queryKey: ["schoolConfig"] });
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, "Failed to save fee policy"));
        },
    });

    const remindersEnabled = useWatch({ control: form.control, name: "enabled" });
    const startDays = useWatch({ control: form.control, name: "startDaysBeforeDue" }) ?? 7;
    const maxPerDay = useWatch({ control: form.control, name: "maxRemindersPerDay" }) ?? 1;
    const channels = useWatch({ control: form.control, name: "channels" }) || "BOTH";
    const lateFine = useWatch({ control: form.control, name: "lateFine" });

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-6">
                {/* Current Policy Summary Card */}
                <Card className="border-primary/25 bg-primary/[0.04] shadow-sm">
                    <CardHeader className="pb-3">
                        <CardTitle className="text-sm font-semibold">Current Policy Summary</CardTitle>
                        <CardDescription className="text-xs">
                            Live overview of your active automated fee reminder schedule and late fine rules.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-lg border bg-card p-3">
                            <p className="text-[11px] font-medium text-muted-foreground">Auto Reminders</p>
                            <div className="mt-1 flex items-center gap-2">
                                <Badge variant={remindersEnabled ? "default" : "secondary"}>
                                    {remindersEnabled ? "ENABLED" : "DISABLED"}
                                </Badge>
                                <span className="text-xs text-muted-foreground">
                                    {channels === "BOTH" ? "Email + SMS" : channels}
                                </span>
                            </div>
                        </div>

                        <div className="rounded-lg border bg-card p-3">
                            <p className="text-[11px] font-medium text-muted-foreground">Reminder Cadence</p>
                            <p className="mt-1 text-sm font-semibold">
                                {startDays} day(s) before due
                            </p>
                            <p className="text-[11px] text-muted-foreground">Max {maxPerDay} / day per student</p>
                        </div>

                        <div className="rounded-lg border bg-card p-3">
                            <p className="text-[11px] font-medium text-muted-foreground">Late Fine Policy</p>
                            <div className="mt-1 flex items-center gap-2">
                                <Badge variant={lateFine?.enabled ? "destructive" : "secondary"}>
                                    {lateFine?.enabled ? "ACTIVE" : "OFF"}
                                </Badge>
                                <span className="text-xs font-semibold">
                                    {lateFine?.fineType === "PERCENTAGE"
                                        ? `${lateFine?.fineValue ?? 0}%`
                                        : `${currencySymbol}${lateFine?.fineValue ?? 0}`}
                                </span>
                            </div>
                        </div>

                        <div className="rounded-lg border bg-card p-3">
                            <p className="text-[11px] font-medium text-muted-foreground">Grace &amp; Scope</p>
                            <p className="mt-1 text-sm font-semibold">
                                {lateFine?.graceDays ?? 0} grace day(s)
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                                {lateFine?.applyScope === "TOTAL_PENDING" ? "On Total Pending" : "Per Installment"}
                            </p>
                        </div>
                    </CardContent>
                </Card>

                {/* Fee Reminder Settings */}
                <Card className="border-border/80 shadow-sm">
                    <CardHeader className="pb-4">
                        <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <BellRing className="h-4.5 w-4.5" />
                            </div>
                            <div>
                                <CardTitle className="text-base font-semibold">Fee Reminder Automation</CardTitle>
                                <CardDescription className="text-xs">
                                    Configure when and how automated fee due reminders are sent by the daily scheduler.
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <FormField
                                control={form.control}
                                name="enabled"
                                render={({ field }) => (
                                    <FormItem className="flex items-center justify-between rounded-lg border p-3.5">
                                        <div className="space-y-0.5 pr-3">
                                            <FormLabel className="text-sm font-medium">
                                                Enable Automatic Fee Reminders
                                            </FormLabel>
                                            <FormDescription className="text-xs">
                                                Daily 8:00 AM IST scheduler sends reminders for upcoming &amp; overdue dues.
                                            </FormDescription>
                                        </div>
                                        <FormControl>
                                            <Switch checked={field.value} onCheckedChange={field.onChange} />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="remindBeforeExam"
                                render={({ field }) => (
                                    <FormItem className="flex items-center justify-between rounded-lg border p-3.5">
                                        <div className="space-y-0.5 pr-3">
                                            <FormLabel className="text-sm font-medium">
                                                Remind Before Exams
                                            </FormLabel>
                                            <FormDescription className="text-xs">
                                                Notify parents with pending dues ahead of scheduled examinations.
                                            </FormDescription>
                                        </div>
                                        <FormControl>
                                            <Switch checked={field.value} onCheckedChange={field.onChange} />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <FormField
                                control={form.control}
                                name="startDaysBeforeDue"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="text-xs">Days Before Due Date</FormLabel>
                                        <FormControl>
                                            <Input type="number" min={0} max={60} {...field} />
                                        </FormControl>
                                        <FormDescription className="text-[11px]">
                                            Start sending reminders this many days before the due date.
                                        </FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="maxRemindersPerDay"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="text-xs">Max Reminders Per Day</FormLabel>
                                        <FormControl>
                                            <Input type="number" min={1} max={10} {...field} />
                                        </FormControl>
                                        <FormDescription className="text-[11px]">
                                            Prevents spamming parents on the same day.
                                        </FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="channels"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="text-xs">Reminder Channels</FormLabel>
                                        <Select onValueChange={field.onChange} value={field.value}>
                                            <FormControl>
                                                <SelectTrigger>
                                                    <SelectValue placeholder="Select channels" />
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent>
                                                <SelectItem value="BOTH">Email + SMS (Both)</SelectItem>
                                                <SelectItem value="EMAIL">Email Only</SelectItem>
                                                <SelectItem value="SMS">SMS Only</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <FormDescription className="text-[11px]">
                                            Respects global Message Service toggles.
                                        </FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </div>
                    </CardContent>
                </Card>

                {/* Late Fine Policy */}
                <Card className="border-border/80 shadow-sm">
                    <CardHeader className="pb-4">
                        <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                <ShieldAlert className="h-4.5 w-4.5" />
                            </div>
                            <div>
                                <CardTitle className="text-base font-semibold">Late Fine Policy</CardTitle>
                                <CardDescription className="text-xs">
                                    Define grace period, fine calculation method, maximum cap, and application scope.
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <FormField
                            control={form.control}
                            name="lateFine.enabled"
                            render={({ field }) => (
                                <FormItem className="flex items-center justify-between rounded-lg border p-3.5">
                                    <div className="space-y-0.5 pr-3">
                                        <FormLabel className="text-sm font-medium">
                                            Enable Late Fine Calculation
                                        </FormLabel>
                                        <FormDescription className="text-xs">
                                            Automatically apply late fee penalties once the grace period expires.
                                        </FormDescription>
                                    </div>
                                    <FormControl>
                                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                                    </FormControl>
                                </FormItem>
                            )}
                        />

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            <FormField
                                control={form.control}
                                name="lateFine.graceDays"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="flex items-center gap-1.5 text-xs">
                                            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                                            Grace Days After Due Date
                                        </FormLabel>
                                        <FormControl>
                                            <Input
                                                type="number"
                                                min={0}
                                                max={60}
                                                disabled={!lateFine?.enabled}
                                                {...field}
                                            />
                                        </FormControl>
                                        <FormDescription className="text-[11px]">
                                            No fine is charged during these days after the due date.
                                        </FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="lateFine.fineType"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="text-xs">Late Fine Type</FormLabel>
                                        <Select
                                            onValueChange={field.onChange}
                                            value={field.value}
                                            disabled={!lateFine?.enabled}
                                        >
                                            <FormControl>
                                                <SelectTrigger>
                                                    <SelectValue />
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent>
                                                <SelectItem value="FIXED">Fixed Amount ({currencySymbol})</SelectItem>
                                                <SelectItem value="PERCENTAGE">Percentage of Fee (%)</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="lateFine.fineValue"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="text-xs">
                                            Late Fine Value ({lateFine?.fineType === "PERCENTAGE" ? "%" : currencySymbol})
                                        </FormLabel>
                                        <FormControl>
                                            <Input
                                                type="number"
                                                min={0}
                                                step="0.01"
                                                disabled={!lateFine?.enabled}
                                                {...field}
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="lateFine.maxCap"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="text-xs">
                                            Maximum Late Fine Cap ({currencySymbol}, Optional)
                                        </FormLabel>
                                        <FormControl>
                                            <Input
                                                type="number"
                                                min={0}
                                                placeholder="No cap"
                                                disabled={!lateFine?.enabled}
                                                {...field}
                                                value={field.value ?? ""}
                                            />
                                        </FormControl>
                                        <FormDescription className="text-[11px]">
                                            Upper limit on total late fine per invoice/installment.
                                        </FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="lateFine.applyScope"
                                render={({ field }) => (
                                    <FormItem className="sm:col-span-2">
                                        <FormLabel className="text-xs">Apply Late Fine Scope</FormLabel>
                                        <Select
                                            onValueChange={field.onChange}
                                            value={field.value}
                                            disabled={!lateFine?.enabled}
                                        >
                                            <FormControl>
                                                <SelectTrigger>
                                                    <SelectValue />
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent>
                                                <SelectItem value="PER_INSTALLMENT">
                                                    Per Overdue Installment
                                                </SelectItem>
                                                <SelectItem value="TOTAL_PENDING">
                                                    On Total Pending Balance
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <FormDescription className="text-[11px]">
                                            Choose whether the fine is calculated per overdue installment or once on total pending dues.
                                        </FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </div>

                        <div className="flex justify-end pt-2">
                            <Button type="submit" size="sm" disabled={mutation.isPending}>
                                {mutation.isPending ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <Save className="mr-2 h-4 w-4" />
                                )}
                                Save Fee Policy
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </Form>
    );
}
