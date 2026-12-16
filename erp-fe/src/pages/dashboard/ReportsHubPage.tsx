import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
    Award,
    BarChart3,
    CalendarCheck,
    Download,
    FileSpreadsheet,
    FileText,
    Loader2,
    Receipt,
    Users,
    Wallet,
} from "lucide-react";
import api from "@/lib/api";
import { useSessionMode } from "@/hooks/useSessionMode";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";

type ReportKey =
    | "fee-defaulters"
    | "collection-register"
    | "attendance-register"
    | "strength-category"
    | "exam-toppers";

interface ReportPayload {
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
    summary: Record<string, number | string>;
}

const REPORT_TABS: Array<{ key: ReportKey; label: string; icon: React.ElementType }> = [
    { key: "fee-defaulters", label: "Fee Defaulters", icon: Wallet },
    { key: "collection-register", label: "Collection Register", icon: Receipt },
    { key: "attendance-register", label: "Attendance %", icon: CalendarCheck },
    { key: "strength-category", label: "Strength & Quota", icon: Users },
    { key: "exam-toppers", label: "Exam Toppers", icon: Award },
];

export default function ReportsHubPage() {
    const { selectedAcademicYearId } = useSessionMode();
    const [activeReport, setActiveReport] = useState<ReportKey>("fee-defaulters");
    const [classroomId, setClassroomId] = useState<string>("all");
    const [examId, setExamId] = useState<string>("all");
    const [paymentMode, setPaymentMode] = useState<string>("all");
    const [fromDate, setFromDate] = useState<string>("");
    const [toDate, setToDate] = useState<string>("");
    const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);

    const { data: classrooms = [] } = useQuery<Array<{ id: string; name: string; section: string }>>({
        queryKey: ["reports", "classrooms", selectedAcademicYearId],
        queryFn: async () => {
            const res = await api.get("/classrooms?limit=200");
            return res.data?.data?.classrooms || res.data?.data || [];
        },
    });

    const { data: exams = [] } = useQuery<Array<{ id: string; name: string }>>({
        queryKey: ["reports", "exams", selectedAcademicYearId],
        queryFn: async () => {
            const res = await api.get("/exams?limit=100");
            return res.data?.data?.exams || res.data?.data || [];
        },
        enabled: activeReport === "exam-toppers",
    });

    const queryParams = new URLSearchParams();
    if (classroomId !== "all") queryParams.set("classroomId", classroomId);
    if (examId !== "all" && activeReport === "exam-toppers") queryParams.set("examId", examId);
    if (paymentMode !== "all" && activeReport === "collection-register") queryParams.set("paymentMode", paymentMode);
    if (fromDate) queryParams.set("fromDate", fromDate);
    if (toDate) queryParams.set("toDate", toDate);

    const { data: report, isLoading, isFetching } = useQuery<ReportPayload>({
        queryKey: [
            "reports",
            activeReport,
            selectedAcademicYearId,
            classroomId,
            examId,
            paymentMode,
            fromDate,
            toDate,
        ],
        queryFn: async () => {
            const qs = queryParams.toString();
            const res = await api.get(`/reports/${activeReport}${qs ? `?${qs}` : ""}`);
            return res.data.data;
        },
    });

    const handleExport = async (format: "csv" | "pdf") => {
        try {
            setExporting(format);
            const params = new URLSearchParams(queryParams);
            params.set("format", format);
            const res = await api.get(`/reports/${activeReport}?${params.toString()}`, {
                responseType: "blob",
            });
            const url = window.URL.createObjectURL(new Blob([res.data]));
            const a = document.createElement("a");
            a.href = url;
            a.download = `${activeReport}.${format}`;
            a.click();
            window.URL.revokeObjectURL(url);
            toast.success(`Exported ${format.toUpperCase()} report`);
        } catch (err) {
            toast.error(getApiErrorMessage(err, `Failed to export ${format.toUpperCase()}`));
        } finally {
            setExporting(null);
        }
    };

    const summaryEntries = Object.entries(report?.summary || {});

    return (
        <div className="space-y-6">
            <PageHeader
                title="Reports & Analytics Hub"
                description="Generate session-scoped financial, attendance, strength, and academic performance registers with Excel & PDF export."
            >
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={Boolean(exporting) || isLoading}
                        onClick={() => handleExport("csv")}
                        className="h-9 rounded-xl text-xs font-semibold gap-1.5"
                    >
                        {exporting === "csv" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />}
                        Export Excel (CSV)
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        disabled={Boolean(exporting) || isLoading}
                        onClick={() => handleExport("pdf")}
                        className="h-9 rounded-xl text-xs font-semibold gap-1.5"
                    >
                        {exporting === "pdf" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                        Export PDF
                    </Button>
                </div>
            </PageHeader>

            <Tabs value={activeReport} onValueChange={(v) => setActiveReport(v as ReportKey)}>
                <TabsList className="flex flex-wrap h-auto gap-1 p-1 rounded-2xl bg-muted/60 w-full justify-start">
                    {REPORT_TABS.map((t) => {
                        const Icon = t.icon;
                        return (
                            <TabsTrigger key={t.key} value={t.key} className="rounded-xl text-xs gap-1.5 py-2 px-3">
                                <Icon className="h-3.5 w-3.5" />
                                {t.label}
                            </TabsTrigger>
                        );
                    })}
                </TabsList>
            </Tabs>

            {/* Filters Bar */}
            <Card className="rounded-2xl border-border/70">
                <CardContent className="p-4 flex flex-wrap items-end gap-3">
                    {(activeReport === "fee-defaulters" ||
                        activeReport === "attendance-register" ||
                        activeReport === "exam-toppers") && (
                        <div className="w-full sm:w-52 space-y-1">
                            <label className="text-[11px] font-semibold text-muted-foreground">Class / Section</label>
                            <Select value={classroomId} onValueChange={setClassroomId}>
                                <SelectTrigger className="h-9 rounded-xl text-xs">
                                    <SelectValue placeholder="All Classes" />
                                </SelectTrigger>
                                <SelectContent position="popper">
                                    <SelectItem value="all">All Classes</SelectItem>
                                    {classrooms.map((c) => (
                                        <SelectItem key={c.id} value={c.id}>
                                            {c.name} - {c.section}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    {activeReport === "exam-toppers" && (
                        <div className="w-full sm:w-52 space-y-1">
                            <label className="text-[11px] font-semibold text-muted-foreground">Exam</label>
                            <Select value={examId} onValueChange={setExamId}>
                                <SelectTrigger className="h-9 rounded-xl text-xs">
                                    <SelectValue placeholder="All Exams" />
                                </SelectTrigger>
                                <SelectContent position="popper">
                                    <SelectItem value="all">All Exams</SelectItem>
                                    {exams.map((ex) => (
                                        <SelectItem key={ex.id} value={ex.id}>
                                            {ex.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    {activeReport === "collection-register" && (
                        <div className="w-full sm:w-44 space-y-1">
                            <label className="text-[11px] font-semibold text-muted-foreground">Payment Mode</label>
                            <Select value={paymentMode} onValueChange={setPaymentMode}>
                                <SelectTrigger className="h-9 rounded-xl text-xs">
                                    <SelectValue placeholder="All Modes" />
                                </SelectTrigger>
                                <SelectContent position="popper">
                                    <SelectItem value="all">All Modes</SelectItem>
                                    <SelectItem value="CASH">Cash</SelectItem>
                                    <SelectItem value="UPI">UPI</SelectItem>
                                    <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                                    <SelectItem value="CARD">Card</SelectItem>
                                    <SelectItem value="CHEQUE">Cheque</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    {(activeReport === "collection-register" || activeReport === "attendance-register") && (
                        <>
                            <div className="w-full sm:w-40 space-y-1">
                                <label className="text-[11px] font-semibold text-muted-foreground">From Date</label>
                                <Input
                                    type="date"
                                    value={fromDate}
                                    onChange={(e) => setFromDate(e.target.value)}
                                    className="h-9 rounded-xl text-xs"
                                />
                            </div>
                            <div className="w-full sm:w-40 space-y-1">
                                <label className="text-[11px] font-semibold text-muted-foreground">To Date</label>
                                <Input
                                    type="date"
                                    value={toDate}
                                    onChange={(e) => setToDate(e.target.value)}
                                    className="h-9 rounded-xl text-xs"
                                />
                            </div>
                        </>
                    )}

                    {summaryEntries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                            {summaryEntries.map(([k, v]) => (
                                <Badge key={k} variant="outline" className="rounded-lg px-2.5 py-1 text-xs font-semibold">
                                    <span className="text-muted-foreground mr-1 capitalize">
                                        {k.replace(/([A-Z])/g, " $1")}:
                                    </span>
                                    <span className="text-foreground">
                                        {typeof v === "number" && k.toLowerCase().includes("amount") || k.toLowerCase().includes("collected") || k.toLowerCase().includes("outstanding")
                                            ? `₹${Number(v).toLocaleString("en-IN")}`
                                            : String(v)}
                                    </span>
                                </Badge>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Report Data Table */}
            <Card className="rounded-2xl border-border/70 overflow-hidden">
                <CardHeader className="px-4 py-3 border-b border-border/60 bg-muted/20 flex flex-row items-center justify-between">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <BarChart3 className="h-4 w-4 text-primary" />
                        {report?.title || "Report Preview"}
                    </CardTitle>
                    {isFetching && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                </CardHeader>
                <CardContent className="p-0">
                    {isLoading ? (
                        <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" /> Generating report...
                        </div>
                    ) : !report || report.rows.length === 0 ? (
                        <div className="py-12 text-center space-y-1.5">
                            <Download className="h-6 w-6 mx-auto text-muted-foreground" />
                            <p className="text-sm font-semibold text-foreground">No records found</p>
                            <p className="text-xs text-muted-foreground">Adjust filters or switch academic session.</p>
                        </div>
                    ) : (
                        <ScrollArea orientation="horizontal" className="w-full">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-muted/40">
                                        {report.headers.map((h) => (
                                            <TableHead key={h} className="text-[11px] font-bold uppercase whitespace-nowrap">
                                                {h}
                                            </TableHead>
                                        ))}
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {report.rows.map((row, rIdx) => (
                                        <TableRow key={rIdx} className="text-xs">
                                            {row.map((cell, cIdx) => (
                                                <TableCell key={cIdx} className="whitespace-nowrap">
                                                    {String(cell ?? "—")}
                                                </TableCell>
                                            ))}
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </ScrollArea>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
