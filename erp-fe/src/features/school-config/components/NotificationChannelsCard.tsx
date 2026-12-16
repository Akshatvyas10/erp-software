import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, MessageSquare, Mail, Save, Send, Settings2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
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
import { getApiErrorMessage } from "@/lib/errorUtils";
import {
    testSmsConnection,
    updateNotificationSettings,
    type NotificationFeatureToggles,
    type SmsSettings,
} from "../api/schoolConfigApi";

const FEATURE_META: Array<{ key: string; label: string }> = [
    { key: "CALENDAR_EVENTS", label: "Calendar & Holiday Notices" },
    { key: "FEE_RECEIPT", label: "Fee Payment Receipts" },
    { key: "FEE_REMINDER", label: "Fee Due Reminders" },
    { key: "STUDENT_ABSENCE", label: "Student Absence Alerts" },
    { key: "LEAVE_STATUS", label: "Leave Approvals & Rejections" },
    { key: "ADMISSION_STATUS", label: "Admission Updates" },
    { key: "EXAM_PUBLISH", label: "Exam Schedule & Results" },
    { key: "HOMEWORK_ASSIGNED", label: "Homework Assigned" },
    { key: "SALARY_SLIP", label: "Monthly Salary Slip" },
    { key: "AUTH_OTP_RESET", label: "Login OTP & Password Reset" },
    { key: "WELCOME_CREDENTIALS", label: "Welcome / Login Details" },
    { key: "REQUEST_ACCESS", label: "Access Request Alerts" },
];

const DEFAULT_FEATURE_TOGGLES: NotificationFeatureToggles = {
    CALENDAR_EVENTS: { email: true, sms: false },
    FEE_RECEIPT: { email: true, sms: true },
    FEE_REMINDER: { email: true, sms: true },
    STUDENT_ABSENCE: { email: true, sms: true },
    LEAVE_STATUS: { email: true, sms: true },
    ADMISSION_STATUS: { email: true, sms: true },
    EXAM_PUBLISH: { email: true, sms: false },
    HOMEWORK_ASSIGNED: { email: true, sms: false },
    SALARY_SLIP: { email: true, sms: false },
    AUTH_OTP_RESET: { email: true, sms: true },
    WELCOME_CREDENTIALS: { email: true, sms: false },
    REQUEST_ACCESS: { email: true, sms: false },
};

const notificationSchema = z.object({
    smsEnabled: z.boolean(),
    emailEnabled: z.boolean(),
    provider: z.enum(["LOG", "MSG91", "TWILIO"]),
    senderId: z.string().max(20, "Sender ID must be 20 characters or fewer").optional(),
    baseUrl: z.string().max(255).optional(),
    apiKey: z.string().max(255).optional(),
    dltEntityId: z.string().max(60).optional(),
    dltTemplates: z.record(z.string(), z.string().max(60)).optional(),
    featureToggles: z.record(
        z.string(),
        z.object({
            email: z.boolean(),
            sms: z.boolean(),
        })
    ),
});

type NotificationFormValues = z.infer<typeof notificationSchema>;

interface NotificationChannelsCardProps {
    smsEnabled?: boolean;
    emailEnabled?: boolean;
    smsSettings?: SmsSettings;
    notificationFeatureToggles?: NotificationFeatureToggles;
}

export function NotificationChannelsCard({
    smsEnabled = false,
    emailEnabled = true,
    smsSettings,
    notificationFeatureToggles,
}: NotificationChannelsCardProps) {
    const queryClient = useQueryClient();
    const [testPhone, setTestPhone] = useState("");

    const form = useForm<NotificationFormValues>({
        resolver: zodResolver(notificationSchema),
        defaultValues: {
            smsEnabled,
            emailEnabled,
            provider: smsSettings?.provider || "LOG",
            senderId: smsSettings?.senderId || "",
            baseUrl: smsSettings?.baseUrl || "",
            apiKey: smsSettings?.apiKey || "",
            dltEntityId: smsSettings?.dltEntityId || "",
            dltTemplates: smsSettings?.dltTemplates || {},
            featureToggles: {
                ...DEFAULT_FEATURE_TOGGLES,
                ...(notificationFeatureToggles || {}),
            },
        },
    });

    useEffect(() => {
        form.reset({
            smsEnabled,
            emailEnabled,
            provider: smsSettings?.provider || "LOG",
            senderId: smsSettings?.senderId || "",
            baseUrl: smsSettings?.baseUrl || "",
            apiKey: smsSettings?.apiKey || "",
            dltEntityId: smsSettings?.dltEntityId || "",
            dltTemplates: smsSettings?.dltTemplates || {},
            featureToggles: {
                ...DEFAULT_FEATURE_TOGGLES,
                ...(notificationFeatureToggles || {}),
            },
        });
    }, [smsEnabled, emailEnabled, smsSettings, notificationFeatureToggles, form]);

    const mutation = useMutation({
        mutationFn: (values: NotificationFormValues) =>
            updateNotificationSettings({
                smsEnabled: values.smsEnabled,
                emailEnabled: values.emailEnabled,
                smsSettings: {
                    provider: values.provider,
                    senderId: values.senderId?.trim() || "",
                    baseUrl: values.baseUrl?.trim() || "",
                    apiKey: values.apiKey?.trim() || "",
                    dltEntityId: values.dltEntityId?.trim() || "",
                    dltTemplates: values.dltTemplates || {},
                },
                notificationFeatureToggles: values.featureToggles,
            }),
        onSuccess: () => {
            toast.success("Message service settings saved");
            queryClient.invalidateQueries({ queryKey: ["schoolConfig"] });
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, "Failed to save message service settings"));
        },
    });

    const testSmsMutation = useMutation({
        mutationFn: (phone: string) => testSmsConnection(phone),
        onSuccess: (res) => {
            toast.success(`Test SMS (${res.provider}) processed for ${res.to}`);
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, "Failed to send test SMS"));
        },
    });

    const isSmsOn = form.watch("smsEnabled");
    const isEmailOn = form.watch("emailEnabled");

    return (
        <Card className="border-border/60 shadow-sm">
            <CardHeader className="pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <CardTitle className="text-base font-semibold">Message Service</CardTitle>
                        <CardDescription className="text-xs">
                            Turn Email &amp; SMS on or off, choose which features send messages, and set up your SMS provider.
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Badge variant={isEmailOn ? "default" : "secondary"} className="text-[11px]">
                            Email: {isEmailOn ? "ON" : "OFF"}
                        </Badge>
                        <Badge variant={isSmsOn ? "default" : "secondary"} className="text-[11px]">
                            SMS: {isSmsOn ? "ON" : "OFF"}
                        </Badge>
                    </div>
                </div>
            </CardHeader>

            <CardContent>
                <Form {...form}>
                    <form
                        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
                        className="space-y-6"
                    >
                        {/* Step 1: Main On/Off Switches */}
                        <div className="space-y-2.5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                1. Main Switches
                            </p>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <FormField
                                    control={form.control}
                                    name="emailEnabled"
                                    render={({ field }) => (
                                        <FormItem className="flex items-center justify-between rounded-lg border p-3.5">
                                            <div className="flex items-center gap-2.5">
                                                <Mail className="h-4 w-4 text-primary" />
                                                <div>
                                                    <FormLabel className="text-sm font-medium">Email</FormLabel>
                                                    <p className="text-xs text-muted-foreground">Send automated emails</p>
                                                </div>
                                            </div>
                                            <FormControl>
                                                <Switch checked={field.value} onCheckedChange={field.onChange} />
                                            </FormControl>
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="smsEnabled"
                                    render={({ field }) => (
                                        <FormItem className="flex items-center justify-between rounded-lg border p-3.5">
                                            <div className="flex items-center gap-2.5">
                                                <MessageSquare className="h-4 w-4 text-primary" />
                                                <div>
                                                    <FormLabel className="text-sm font-medium">SMS</FormLabel>
                                                    <p className="text-xs text-muted-foreground">Send automated SMS</p>
                                                </div>
                                            </div>
                                            <FormControl>
                                                <Switch checked={field.value} onCheckedChange={field.onChange} />
                                            </FormControl>
                                        </FormItem>
                                    )}
                                />
                            </div>
                        </div>

                        {/* Step 2: Per-Feature Controls */}
                        <div className="space-y-2.5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                2. Choose What Sends Messages
                            </p>
                            <div className="divide-y rounded-lg border">
                                <div className="flex items-center justify-between bg-muted/40 px-3.5 py-2 text-xs font-medium text-muted-foreground">
                                    <span className="flex-1">Feature</span>
                                    <div className="flex shrink-0 items-center gap-4">
                                        <span className="w-14 text-center">Email</span>
                                        <span className="w-14 text-center">SMS</span>
                                    </div>
                                </div>
                                {FEATURE_META.map((feat) => (
                                    <div
                                        key={feat.key}
                                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
                                    >
                                        <span className="min-w-0 flex-1 truncate pr-2 font-medium">{feat.label}</span>
                                        <div className="flex shrink-0 items-center gap-4">
                                            <div className="flex w-14 justify-center">
                                                <FormField
                                                    control={form.control}
                                                    name={`featureToggles.${feat.key}.email`}
                                                    render={({ field }) => (
                                                        <FormItem className="space-y-0">
                                                            <FormControl>
                                                                <Switch
                                                                    checked={Boolean(field.value)}
                                                                    onCheckedChange={field.onChange}
                                                                    disabled={!isEmailOn}
                                                                />
                                                            </FormControl>
                                                        </FormItem>
                                                    )}
                                                />
                                            </div>
                                            <div className="flex w-14 justify-center">
                                                <FormField
                                                    control={form.control}
                                                    name={`featureToggles.${feat.key}.sms`}
                                                    render={({ field }) => (
                                                        <FormItem className="space-y-0">
                                                            <FormControl>
                                                                <Switch
                                                                    checked={Boolean(field.value)}
                                                                    onCheckedChange={field.onChange}
                                                                    disabled={!isSmsOn}
                                                                />
                                                            </FormControl>
                                                        </FormItem>
                                                    )}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Step 3: SMS Provider Setup (Only when SMS is ON) */}
                        {isSmsOn && (
                            <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                                <div className="flex items-center gap-2">
                                    <Settings2 className="h-4 w-4 text-primary" />
                                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                        3. SMS Provider Setup
                                    </p>
                                    {smsSettings?.isConfigured && (
                                        <Badge variant="outline" className="text-[10px]">
                                            Key Saved
                                        </Badge>
                                    )}
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                    <FormField
                                        control={form.control}
                                        name="provider"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">Provider</FormLabel>
                                                <Select onValueChange={field.onChange} value={field.value}>
                                                    <FormControl>
                                                        <SelectTrigger>
                                                            <SelectValue placeholder="Select provider" />
                                                        </SelectTrigger>
                                                    </FormControl>
                                                    <SelectContent>
                                                        <SelectItem value="LOG">Test Mode (Server Log)</SelectItem>
                                                        <SelectItem value="MSG91">MSG91</SelectItem>
                                                        <SelectItem value="TWILIO">Twilio</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={form.control}
                                        name="senderId"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">Sender ID</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="e.g. SCHERP" maxLength={20} {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={form.control}
                                        name="dltEntityId"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">DLT Entity ID (Optional)</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="1701..." maxLength={60} {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={form.control}
                                        name="baseUrl"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">API URL (Optional)</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="https://control.msg91.com/api/v5/flow/" {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={form.control}
                                        name="apiKey"
                                        render={({ field }) => (
                                            <FormItem className="sm:col-span-2">
                                                <FormLabel className="text-xs">API Key / Token</FormLabel>
                                                <FormControl>
                                                    <Input type="password" placeholder="Leave blank to keep existing" {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </div>

                                <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center">
                                    <Input
                                        className="h-8 text-xs sm:max-w-xs"
                                        placeholder="Test mobile (e.g. 9876543210)"
                                        value={testPhone}
                                        onChange={(e) => setTestPhone(e.target.value)}
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={testSmsMutation.isPending || !testPhone.trim()}
                                        onClick={() => testSmsMutation.mutate(testPhone.trim())}
                                    >
                                        {testSmsMutation.isPending ? (
                                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                            <Send className="mr-1.5 h-3.5 w-3.5" />
                                        )}
                                        Send Test SMS
                                    </Button>
                                </div>
                            </div>
                        )}

                        <div className="flex justify-end">
                            <Button type="submit" size="sm" disabled={mutation.isPending}>
                                {mutation.isPending ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <Save className="mr-2 h-4 w-4" />
                                )}
                                Save Settings
                            </Button>
                        </div>
                    </form>
                </Form>
            </CardContent>
        </Card>
    );
}
