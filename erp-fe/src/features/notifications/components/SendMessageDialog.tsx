import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { CalendarIcon, Clock, Loader2, Mail, MessageSquare, Send, User } from "lucide-react";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Form,
    FormControl,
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
import { cn } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { useClassrooms } from "@/hooks/useClassrooms";
import { useSessionMode } from "@/hooks/useSessionMode";
import { getSchoolConfig } from "@/features/school-config/api/schoolConfigApi";
import { sendOrScheduleNotification } from "../api/notificationsApi";

const messageSchema = z.object({
    title: z.string().min(2, "Subject / title is required").max(200),
    message: z.string().min(2, "Message body is required").max(2000),
    targetAudience: z.enum(["ALL", "STUDENTS", "STAFF", "CLASS"]).optional(),
    targetClassId: z.string().uuid().optional().or(z.literal("")),
    sendEmail: z.boolean(),
    sendSms: z.boolean(),
    scheduleMode: z.enum(["NOW", "SCHEDULED"]),
    scheduleDate: z.date().optional(),
    scheduleTime: z.string().optional(),
    isUrgent: z.boolean(),
});

type MessageFormValues = z.infer<typeof messageSchema>;

export interface SingleStudentTarget {
    id: string;
    name: string;
    admissionNumber?: string;
    email?: string | null;
    phone?: string | null;
}

interface SendMessageDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    mode: "single" | "bulk";
    student?: SingleStudentTarget | null;
}

export function SendMessageDialog({
    open,
    onOpenChange,
    mode,
    student,
}: SendMessageDialogProps) {
    const queryClient = useQueryClient();
    const { isReadOnly, selectedAcademicYearId } = useSessionMode();
    const { data: classrooms } = useClassrooms();
    const [calendarOpen, setCalendarOpen] = useState(false);

    const { data: schoolConfig } = useQuery({
        queryKey: ["schoolConfig"],
        queryFn: getSchoolConfig,
        staleTime: 5 * 60 * 1000,
    });

    const isGlobalEmailOn = schoolConfig?.emailEnabled !== false;
    const isGlobalSmsOn = schoolConfig?.smsEnabled ?? false;

    const form = useForm<MessageFormValues>({
        resolver: zodResolver(messageSchema),
        defaultValues: {
            title: "",
            message: "",
            targetAudience: "ALL",
            targetClassId: "",
            sendEmail: isGlobalEmailOn,
            sendSms: false,
            scheduleMode: "NOW",
            scheduleDate: new Date(),
            scheduleTime: "10:00",
            isUrgent: false,
        },
    });

    useEffect(() => {
        if (open) {
            form.reset({
                title: "",
                message: "",
                targetAudience: "ALL",
                targetClassId: "",
                sendEmail: isGlobalEmailOn,
                sendSms: false,
                scheduleMode: "NOW",
                scheduleDate: new Date(),
                scheduleTime: "10:00",
                isUrgent: false,
            });
        }
    }, [open, isGlobalEmailOn, form]);

    const watchSendEmail = useWatch({ control: form.control, name: "sendEmail" });
    const watchSendSms = useWatch({ control: form.control, name: "sendSms" });
    const watchScheduleMode = useWatch({ control: form.control, name: "scheduleMode" });
    const watchDate = useWatch({ control: form.control, name: "scheduleDate" });
    const watchTime = useWatch({ control: form.control, name: "scheduleTime" });
    const watchAudience = useWatch({ control: form.control, name: "targetAudience" });
    const watchUrgent = useWatch({ control: form.control, name: "isUrgent" });

    const activeChannels: string[] = [];
    if (isGlobalEmailOn && watchSendEmail) activeChannels.push("Email");
    if (isGlobalSmsOn && watchSendSms) activeChannels.push("SMS");
    const channelLabel = activeChannels.length > 0 ? activeChannels.join(" + ") : "None";

    const scheduleHour = watchTime ? Number.parseInt(watchTime.split(":")[0] || "10", 10) : new Date().getHours();
    const isQuietHours =
        isGlobalSmsOn &&
        watchSendSms &&
        !watchUrgent &&
        (watchScheduleMode === "SCHEDULED" ? scheduleHour >= 21 || scheduleHour < 8 : new Date().getHours() >= 21 || new Date().getHours() < 8);

    const mutation = useMutation({
        mutationFn: (values: MessageFormValues) => {
            let scheduledIso: string | null = null;
            if (values.scheduleMode === "SCHEDULED" && values.scheduleDate) {
                const [hh, mm] = (values.scheduleTime || "10:00").split(":").map(Number);
                const dt = new Date(values.scheduleDate);
                dt.setHours(Number.isFinite(hh) ? hh : 10, Number.isFinite(mm) ? mm : 0, 0, 0);
                scheduledIso = dt.toISOString();
            }

            return sendOrScheduleNotification({
                title: values.title.trim(),
                message: values.message.trim(),
                featureKey: "CALENDAR_EVENTS",
                sendEmail: Boolean(values.sendEmail && isGlobalEmailOn),
                sendSms: Boolean(values.sendSms && isGlobalSmsOn),
                mode: mode === "single" ? "SINGLE_STUDENT" : "BULK",
                studentId: mode === "single" ? student?.id || null : null,
                targetAudience: mode === "bulk" ? values.targetAudience || "ALL" : undefined,
                targetClassId:
                    mode === "bulk" && values.targetAudience === "CLASS" && values.targetClassId
                        ? values.targetClassId
                        : null,
                recipientSummary:
                    mode === "single"
                        ? `${student?.name || "Student"}${student?.admissionNumber ? ` (${student.admissionNumber})` : ""}`
                        : values.targetAudience || "ALL",
                scheduledFor: scheduledIso,
                isUrgent: values.isUrgent,
            });
        },
        onSuccess: (res) => {
            toast.success(
                res.job.status === "SCHEDULED"
                    ? `Scheduled via ${res.job.channels}`
                    : `Dispatched via ${res.job.channels}`
            );
            queryClient.invalidateQueries({ queryKey: ["notifications", selectedAcademicYearId] });
            onOpenChange(false);
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, "Failed to send or schedule message"));
        },
    });

    const timingSummary =
        watchScheduleMode === "SCHEDULED" && watchDate
            ? `Scheduled for ${format(watchDate, "dd MMM yyyy")} at ${watchTime || "10:00"} IST`
            : "Immediate Delivery";

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={onOpenChange}
            title={mode === "single" ? "Message Student / Parent" : "Send / Schedule Broadcast"}
            description={
                mode === "single"
                    ? "Send an immediate or scheduled Email/SMS to this student's guardian."
                    : "Send or schedule an Email/SMS announcement to a targeted audience."
            }
            contentClassName="sm:max-w-[540px]"
            footer={
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form="send-message-form"
                        disabled={isReadOnly || mutation.isPending || activeChannels.length === 0}
                    >
                        {mutation.isPending ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                            <Send className="mr-2 h-4 w-4" />
                        )}
                        {watchScheduleMode === "SCHEDULED" ? "Schedule Message" : "Send Now"}
                    </Button>
                </div>
            }
        >
            <Form {...form}>
                <form
                    id="send-message-form"
                    onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
                    className="space-y-4"
                >
                    {mode === "single" ? (
                        <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                                <User className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1 text-xs">
                                <p className="truncate font-semibold text-sm">{student?.name || "Selected Student"}</p>
                                <p className="truncate text-muted-foreground">
                                    {student?.admissionNumber ? `Adm: ${student.admissionNumber} • ` : ""}
                                    {student?.phone || "No Phone"} • {student?.email || "No Email"}
                                </p>
                            </div>
                            <Badge variant="outline" className="shrink-0 text-[10px]">
                                Single Student
                            </Badge>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <FormField
                                control={form.control}
                                name="targetAudience"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Target Audience</FormLabel>
                                        <Select onValueChange={field.onChange} value={field.value}>
                                            <FormControl>
                                                <SelectTrigger>
                                                    <SelectValue placeholder="Select audience" />
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent>
                                                <SelectItem value="ALL">All School (Students + Staff)</SelectItem>
                                                <SelectItem value="STUDENTS">All Students / Parents</SelectItem>
                                                <SelectItem value="STAFF">All Staff / Teachers</SelectItem>
                                                <SelectItem value="CLASS">Specific Class</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            {watchAudience === "CLASS" && (
                                <FormField
                                    control={form.control}
                                    name="targetClassId"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Select Class</FormLabel>
                                            <Select onValueChange={field.onChange} value={field.value || ""}>
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Choose class" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {classrooms?.map((c) => (
                                                        <SelectItem key={c.id} value={c.id}>
                                                            {c.name} - {c.section}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            )}
                        </div>
                    )}

                    <FormField
                        control={form.control}
                        name="title"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Title / Subject</FormLabel>
                                <FormControl>
                                    <Input placeholder="e.g. Fee Reminder / Holiday Notice" {...field} />
                                </FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <FormField
                        control={form.control}
                        name="message"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Message</FormLabel>
                                <FormControl>
                                    <Textarea rows={3} placeholder="Write your message..." {...field} />
                                </FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <FormField
                            control={form.control}
                            name="sendEmail"
                            render={({ field }) => (
                                <FormItem className="flex items-center justify-between rounded-lg border p-3">
                                    <div className="flex items-center gap-2">
                                        <Mail className="h-4 w-4 text-primary" />
                                        <FormLabel className="text-sm font-medium">Send Email</FormLabel>
                                    </div>
                                    <FormControl>
                                        <Switch
                                            checked={Boolean(field.value && isGlobalEmailOn)}
                                            onCheckedChange={field.onChange}
                                            disabled={!isGlobalEmailOn}
                                        />
                                    </FormControl>
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control}
                            name="sendSms"
                            render={({ field }) => (
                                <FormItem className="flex items-center justify-between rounded-lg border p-3">
                                    <div className="space-y-0.5">
                                        <div className="flex items-center gap-2">
                                            <MessageSquare className="h-4 w-4 text-primary" />
                                            <FormLabel className="text-sm font-medium">Send SMS</FormLabel>
                                        </div>
                                        {!isGlobalSmsOn && (
                                            <p className="text-[11px] text-muted-foreground">
                                                SMS is OFF in School Config
                                            </p>
                                        )}
                                    </div>
                                    <FormControl>
                                        <Switch
                                            checked={Boolean(field.value && isGlobalSmsOn)}
                                            onCheckedChange={field.onChange}
                                            disabled={!isGlobalSmsOn}
                                        />
                                    </FormControl>
                                </FormItem>
                            )}
                        />
                    </div>

                    <div className="space-y-3 rounded-lg border p-3">
                        <FormField
                            control={form.control}
                            name="scheduleMode"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                        <Clock className="h-3.5 w-3.5" />
                                        Delivery Timing (IST)
                                    </FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value}>
                                        <FormControl>
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            <SelectItem value="NOW">Send Immediately</SelectItem>
                                            <SelectItem value="SCHEDULED">Schedule Date &amp; Time</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </FormItem>
                            )}
                        />

                        {watchScheduleMode === "SCHEDULED" && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <FormField
                                    control={form.control}
                                    name="scheduleDate"
                                    render={({ field }) => (
                                        <FormItem className="flex flex-col">
                                            <FormLabel className="text-xs">Date</FormLabel>
                                            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                                                <PopoverTrigger asChild>
                                                    <FormControl>
                                                        <Button
                                                            variant="outline"
                                                            className={cn(
                                                                "w-full justify-start text-left font-normal",
                                                                !field.value && "text-muted-foreground"
                                                            )}
                                                        >
                                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                                            {field.value ? format(field.value, "dd MMM yyyy") : "Pick date"}
                                                        </Button>
                                                    </FormControl>
                                                </PopoverTrigger>
                                                <PopoverContent className="w-auto p-0" align="start">
                                                    <Calendar
                                                        mode="single"
                                                        selected={field.value}
                                                        onSelect={(d) => {
                                                            field.onChange(d);
                                                            setCalendarOpen(false);
                                                        }}
                                                        disabled={(d) => d < new Date(new Date().setHours(0, 0, 0, 0))}
                                                    />
                                                </PopoverContent>
                                            </Popover>
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="scheduleTime"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="text-xs">Time (IST)</FormLabel>
                                            <FormControl>
                                                <Input type="time" {...field} />
                                            </FormControl>
                                        </FormItem>
                                    )}
                                />
                            </div>
                        )}
                    </div>

                    {isQuietHours && (
                        <Alert variant="destructive">
                            <AlertDescription className="text-xs">
                                Quiet Hours Notice (9 PM – 8 AM IST): Non-urgent promotional/general SMS should be scheduled during daytime hours.
                            </AlertDescription>
                        </Alert>
                    )}

                    <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs">
                        <div>
                            <span className="font-medium">Channel: </span>
                            <span className="font-semibold text-primary">{channelLabel}</span>
                        </div>
                        <div>
                            <span className="font-medium">Timing: </span>
                            <span className="text-muted-foreground">{timingSummary}</span>
                        </div>
                    </div>
                </form>
            </Form>
        </ResponsiveModal>
    );
}
