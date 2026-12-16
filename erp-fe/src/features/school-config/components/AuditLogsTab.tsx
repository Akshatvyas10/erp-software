import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import api from "@/lib/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";

interface AuditLogEntry {
    id: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary?: Record<string, unknown> | null;
    ipAddress?: string | null;
    createdAt: string;
    actor?: {
        userId?: string;
        firstName?: string;
        lastName?: string;
        email?: string;
    } | null;
}

export function AuditLogsTab() {
    const [entityFilter, setEntityFilter] = useState("");
    const [page, setPage] = useState(1);

    const { data, isLoading, isFetching, refetch } = useQuery<{
        logs: AuditLogEntry[];
        pagination: { total: number; page: number; pages: number };
    }>({
        queryKey: ["school-config", "audit-logs", page, entityFilter],
        queryFn: async () => {
            const params = new URLSearchParams({ page: String(page), limit: "25" });
            if (entityFilter.trim()) params.set("entityType", entityFilter.trim());
            const res = await api.get(`/school-config/audit-logs?${params.toString()}`);
            return res.data.data;
        },
    });

    const logs = data?.logs || [];
    const pagination = data?.pagination;

    return (
        <Card className="border-border/60 shadow-sm">
            <CardHeader className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-primary" />
                        Role-Scoped System Audit Logs
                    </CardTitle>
                    <CardDescription className="text-xs">
                        Immutable security &amp; operational audit trail visible only to Admins and Principal.
                    </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                    <Input
                        placeholder="Filter entity (e.g. SalarySlip, SchoolConfig)..."
                        value={entityFilter}
                        onChange={(e) => {
                            setEntityFilter(e.target.value);
                            setPage(1);
                        }}
                        className="h-9 w-56 rounded-xl text-xs"
                    />
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => refetch()}
                        disabled={isFetching}
                        className="h-9 rounded-xl text-xs gap-1.5"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                        Refresh
                    </Button>
                </div>
            </CardHeader>

            <CardContent className="p-0">
                {isLoading ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading audit trail...
                    </div>
                ) : logs.length === 0 ? (
                    <div className="py-12 text-center text-xs text-muted-foreground">
                        No audit log entries match the current filter.
                    </div>
                ) : (
                    <ScrollArea orientation="horizontal" className="w-full">
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-muted/40">
                                    <TableHead className="text-[11px] font-bold uppercase">Timestamp</TableHead>
                                    <TableHead className="text-[11px] font-bold uppercase">Actor</TableHead>
                                    <TableHead className="text-[11px] font-bold uppercase">Action</TableHead>
                                    <TableHead className="text-[11px] font-bold uppercase">Entity</TableHead>
                                    <TableHead className="text-[11px] font-bold uppercase">Details</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {logs.map((log) => (
                                    <TableRow key={log.id} className="text-xs">
                                        <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                                            {format(new Date(log.createdAt), "dd MMM yyyy, HH:mm")}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            {log.actor
                                                ? `${log.actor.firstName || ""} ${log.actor.lastName || ""}`.trim() || log.actor.userId
                                                : "System"}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            <Badge variant="outline" className="font-mono text-[10px]">
                                                {log.action}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-muted-foreground">
                                            {log.entityType}
                                        </TableCell>
                                        <TableCell className="max-w-xs truncate font-mono text-[11px] text-muted-foreground">
                                            {log.summary ? JSON.stringify(log.summary) : "—"}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </ScrollArea>
                )}

                {pagination && pagination.pages > 1 && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border/60 text-xs">
                        <span className="text-muted-foreground">
                            Page {pagination.page} of {pagination.pages} ({pagination.total} entries)
                        </span>
                        <div className="flex gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={page <= 1}
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                            >
                                Previous
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={page >= pagination.pages}
                                onClick={() => setPage((p) => p + 1)}
                            >
                                Next
                            </Button>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
