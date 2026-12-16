import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { Loader2, Plus, RefreshCw, Trash2, Clock, CheckCircle2, Send, AlertTriangle } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { useSessionMode } from "@/hooks/useSessionMode";
import {
    deleteNotification,
    getNotifications,
    retryNotification,
    type NotificationJob,
    type NotificationStatus,
} from "../api/notificationsApi";
import { SendMessageDialog } from "./SendMessageDialog";

const STATUS_BADGE: Record<NotificationStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
    SCHEDULED: { label: "Scheduled", variant: "outline" },
    QUEUED: { label: "Remaining (Queued)", variant: "secondary" },
    PROCESSING: { label: "Processing", variant: "secondary" },
    SENT: { label: "Sent", variant: "default" },
    PARTIAL: { label: "Partial", variant: "outline" },
    FAILED: { label: "Failed", variant: "destructive" },
    CANCELED: { label: "Canceled", variant: "secondary" },
};

export function NotificationTrackerCard() {
    const queryClient = useQueryClient();
    const { isReadOnly, selectedAcademicYearId } = useSessionMode();
    const [tab, setTab] = useState<"scheduled" | "remaining" | "sent" | "failed">("scheduled");
    const [channelFilter, setChannelFilter] = useState<string>("all");
    const [composeOpen, setComposeOpen] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<NotificationJob | null>(null);

    const { data, isLoading, refetch, isFetching } = useQuery({
        queryKey: ["notifications", selectedAcademicYearId, tab, channelFilter],
        queryFn: () =>
            getNotifications({
                tab,
                ...(channelFilter !== "all" ? { channel: channelFilter } : {}),
                limit: 30,
            }),
        refetchInterval: tab === "remaining" ? 15_000 : false,
    });

    const deleteMutation = useMutation({
        mutationFn: (id: string) => deleteNotification(id),
        onSuccess: () => {
            toast.success("Message removed");
            setDeleteTarget(null);
            queryClient.invalidateQueries({ queryKey: ["notifications", selectedAcademicYearId] });
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to delete message")),
    });

    const retryMutation = useMutation({
        mutationFn: (id: string) => retryNotification(id),
        onSuccess: () => {
            toast.success("Message re-queued for delivery");
            queryClient.invalidateQueries({ queryKey: ["notifications", selectedAcademicYearId] });
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to retry message")),
    });

    const items = data?.items || [];

    return (
        <Card className="border-border/60 shadow-sm">
            <CardHeader className="pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <CardTitle className="text-base font-semibold">
                            Scheduled, Remaining &amp; Sent Messages
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Track scheduled broadcasts, queued deliveries, sent outcomes, and cancel or delete items.
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => refetch()}
                            disabled={isFetching}
                        >
                            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                            Refresh
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={isReadOnly}
                            onClick={() => setComposeOpen(true)}
                        >
                            <Plus className="mr-1.5 h-3.5 w-3.5" />
                            Send / Schedule
                        </Button>
                    </div>
                </div>
            </CardHeader>

            <CardContent className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                        <TabsList className="grid w-full grid-cols-4 sm:w-[460px]">
                            <TabsTrigger value="scheduled" className="gap-1 text-xs">
                                <Clock className="h-3.5 w-3.5" />
                                Scheduled
                            </TabsTrigger>
                            <TabsTrigger value="remaining" className="gap-1 text-xs">
                                <Send className="h-3.5 w-3.5" />
                                Queued
                            </TabsTrigger>
                            <TabsTrigger value="sent" className="gap-1 text-xs">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Sent
                            </TabsTrigger>
                            <TabsTrigger value="failed" className="gap-1 text-xs">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Failed
                            </TabsTrigger>
                        </TabsList>
                    </Tabs>

                    <Select value={channelFilter} onValueChange={setChannelFilter}>
                        <SelectTrigger className="w-full sm:w-36 h-9 rounded-xl text-xs">
                            <SelectValue placeholder="All Channels" />
                        </SelectTrigger>
                        <SelectContent position="popper">
                            <SelectItem value="all">All Channels</SelectItem>
                            <SelectItem value="EMAIL">Email Only</SelectItem>
                            <SelectItem value="SMS">SMS Only</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                {isLoading ? (
                    <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Loading messages...
                    </div>
                ) : items.length === 0 ? (
                    <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                        No {tab} messages found for this academic session.
                    </div>
                ) : (
                    <div className="divide-y rounded-lg border">
                        {items.map((item) => {
                            const badge = STATUS_BADGE[item.status] || { label: item.status, variant: "secondary" as const };
                            return (
                                <div
                                    key={item.id}
                                    className="flex flex-col justify-between gap-3 p-3.5 sm:flex-row sm:items-center"
                                >
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="truncate text-sm font-semibold">{item.title}</span>
                                            <Badge variant={badge.variant} className="text-[10px]">
                                                {badge.label}
                                            </Badge>
                                            <Badge variant="outline" className="text-[10px]">
                                                {item.channels}
                                            </Badge>
                                            <Badge variant="secondary" className="text-[10px]">
                                                {item.mode === "SINGLE_STUDENT" ? "Single Student" : item.recipientSummary || item.targetAudience}
                                            </Badge>
                                        </div>
                                        <p className="line-clamp-1 text-xs text-muted-foreground">{item.message}</p>
                                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                                            {item.scheduledFor && (
                                                <span>
                                                    Scheduled: {format(new Date(item.scheduledFor), "dd MMM yyyy, hh:mm a")}
                                                </span>
                                            )}
                                            {item.sentAt && (
                                                <span>
                                                    Sent: {format(new Date(item.sentAt), "dd MMM yyyy, hh:mm a")}
                                                </span>
                                            )}
                                            {item.totalRecipients > 0 && (
                                                <span>
                                                    Email: {item.channelStats?.emailSent ?? 0} sent • SMS: {item.channelStats?.smsSent ?? 0} sent
                                                    {item.failedCount > 0 ? ` • Failed: ${item.failedCount}` : ""}
                                                </span>
                                            )}
                                            {item.errorSummary && (
                                                <span className="text-destructive">{item.errorSummary}</span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex shrink-0 items-center gap-2">
                                        {(item.status === "FAILED" || item.status === "PARTIAL") && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={isReadOnly || retryMutation.isPending}
                                                onClick={() => retryMutation.mutate(item.id)}
                                            >
                                                <RefreshCw className="mr-1 h-3.5 w-3.5" />
                                                Retry
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="text-destructive hover:text-destructive"
                                            disabled={isReadOnly || deleteMutation.isPending}
                                            onClick={() => setDeleteTarget(item)}
                                        >
                                            <Trash2 className="mr-1 h-3.5 w-3.5" />
                                            Delete
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </CardContent>

            <SendMessageDialog
                open={composeOpen}
                onOpenChange={setComposeOpen}
                mode="bulk"
            />

            <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete / Cancel Message?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {deleteTarget?.status === "SCHEDULED" || deleteTarget?.status === "QUEUED"
                                ? "This will cancel the pending scheduled delivery and remove the record."
                                : "This will permanently delete this notification log record."}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Keep</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
                        >
                            Confirm Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Card>
    );
}
