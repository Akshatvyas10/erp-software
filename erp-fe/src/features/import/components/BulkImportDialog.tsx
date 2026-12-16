import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
    AlertTriangle,
    CheckCircle2,
    Download,
    FileSpreadsheet,
    Loader2,
    Upload,
} from "lucide-react";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";

export type BulkImportType = "students" | "teachers" | "opening_fees";

interface ImportErrorItem {
    row: number;
    identifier: string;
    message: string;
}

interface ImportResult {
    dryRun: boolean;
    importType: BulkImportType;
    totalRows: number;
    validCount: number;
    errorCount: number;
    importedCount: number;
    errors: ImportErrorItem[];
    errorCsv: string;
}

const LABELS: Record<BulkImportType, { title: string; subtitle: string; columnsHint: string; queryKeys: string[][] }> = {
    students: {
        title: "Bulk Import Students (CSV)",
        subtitle: "Validate and import student profiles, user accounts, and classroom enrollments.",
        columnsHint: "firstName, lastName, email, admissionNumber, gender, dateOfBirth, guardianName, guardianPhone, classroomCode, rollNumber, quota",
        queryKeys: [["students"], ["dashboard"]],
    },
    teachers: {
        title: "Bulk Import Staff & Teachers (CSV)",
        subtitle: "Validate and import faculty profiles, designations, and salary structures.",
        columnsHint: "firstName, lastName, email, employeeNumber, department, designation, employmentType, salaryType, fixedMonthlySalary, hourlyRate, phone",
        queryKeys: [["teachers"], ["dashboard"]],
    },
    opening_fees: {
        title: "Bulk Import Opening Fee Balances (CSV)",
        subtitle: "Validate and import carried-forward opening fee invoices for the active session.",
        columnsHint: "admissionNumber, title, amount, dueDate (YYYY-MM-DD), paidAmount, remarks",
        queryKeys: [["fees"], ["dashboard"]],
    },
};

interface BulkImportDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    importType: BulkImportType;
}

export function BulkImportDialog({ open, onOpenChange, importType }: BulkImportDialogProps) {
    const qc = useQueryClient();
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const [fileName, setFileName] = useState("");
    const [csvText, setCsvText] = useState("");
    const [result, setResult] = useState<ImportResult | null>(null);
    const [downloadingTemplate, setDownloadingTemplate] = useState(false);

    const meta = LABELS[importType];

    const resetState = () => {
        setFileName("");
        setCsvText("");
        setResult(null);
    };

    const handleClose = (nextOpen: boolean) => {
        if (!nextOpen) resetState();
        onOpenChange(nextOpen);
    };

    const handleFileSelect = async (file: File | undefined) => {
        if (!file) return;
        if (!file.name.toLowerCase().endsWith(".csv")) {
            toast.error("Please upload a .csv file (save Excel sheets as CSV UTF-8).");
            return;
        }
        const text = await file.text();
        setFileName(file.name);
        setCsvText(text);
        setResult(null);
    };

    const handleDownloadTemplate = async () => {
        try {
            setDownloadingTemplate(true);
            const res = await api.get(`/bulk-import/template/${importType}`, { responseType: "blob" });
            const url = window.URL.createObjectURL(new Blob([res.data]));
            const a = document.createElement("a");
            a.href = url;
            a.download = `${importType}_template.csv`;
            a.click();
            window.URL.revokeObjectURL(url);
            toast.success("Template CSV downloaded");
        } catch (err) {
            toast.error(getApiErrorMessage(err, "Failed to download template"));
        } finally {
            setDownloadingTemplate(false);
        }
    };

    const handleDownloadErrors = () => {
        if (!result?.errorCsv) return;
        const blob = new Blob([result.errorCsv], { type: "text/csv;charset=utf-8;" });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${importType}_import_errors.csv`;
        a.click();
        window.URL.revokeObjectURL(url);
    };

    const dryRunMutation = useMutation({
        mutationFn: async () => {
            const res = await api.post(`/bulk-import/${importType}`, { csvText, dryRun: true });
            return res.data.data as ImportResult;
        },
        onSuccess: (data) => {
            setResult(data);
            if (data.errorCount === 0) {
                toast.success(`All ${data.validCount} rows passed validation!`);
            } else {
                toast.warning(`${data.validCount} valid, ${data.errorCount} row(s) have errors.`);
            }
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Validation failed")),
    });

    const commitMutation = useMutation({
        mutationFn: async () => {
            const res = await api.post(`/bulk-import/${importType}`, { csvText, dryRun: false });
            return res.data.data as ImportResult;
        },
        onSuccess: (data) => {
            setResult(data);
            toast.success(`Successfully imported ${data.importedCount} record(s)!`);
            meta.queryKeys.forEach((qk) => qc.invalidateQueries({ queryKey: qk }));
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Bulk import failed")),
    });

    const isBusy = dryRunMutation.isPending || commitMutation.isPending;

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={handleClose}
            title={
                <span className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-primary shrink-0" />
                    <span>{meta.title}</span>
                </span>
            }
            description={meta.subtitle}
            maxWidth="sm:max-w-2xl"
            footer={
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleDownloadTemplate}
                        disabled={downloadingTemplate}
                        className="rounded-xl text-xs gap-1.5"
                    >
                        {downloadingTemplate ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                        Download Template CSV
                    </Button>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                        <Button type="button" variant="ghost" size="sm" onClick={() => handleClose(false)} className="rounded-xl text-xs">
                            Close
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!csvText || isBusy}
                            onClick={() => dryRunMutation.mutate()}
                            className="rounded-xl text-xs font-semibold"
                        >
                            {dryRunMutation.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                            1. Validate (Dry Run)
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={!result || !result.dryRun || result.validCount === 0 || isBusy}
                            onClick={() => commitMutation.mutate()}
                            className="rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                            {commitMutation.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                            2. Import {result?.validCount ? `(${result.validCount})` : ""}
                        </Button>
                    </div>
                </div>
            }
        >
            <div className="space-y-4 text-xs">
                <div className="rounded-xl border border-border/70 bg-muted/30 p-3 space-y-1">
                    <p className="font-semibold text-foreground">Expected CSV Columns</p>
                    <p className="font-mono text-[11px] text-muted-foreground break-words">{meta.columnsHint}</p>
                </div>

                <div
                    onClick={() => fileInputRef.current?.click()}
                    className="cursor-pointer rounded-2xl border-2 border-dashed border-border hover:border-primary/60 bg-muted/20 p-6 text-center transition-colors space-y-2"
                >
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,text/csv"
                        className="hidden"
                        onChange={(e) => handleFileSelect(e.target.files?.[0])}
                    />
                    <Upload className="h-7 w-7 mx-auto text-primary" />
                    <p className="font-semibold text-sm text-foreground">
                        {fileName ? `Selected: ${fileName}` : "Click to choose a CSV file"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                        Max 500 rows per batch. Export your Excel sheet as CSV (UTF-8) before uploading.
                    </p>
                </div>

                {result && (
                    <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-2.5">
                            <div className="rounded-xl border border-border/70 bg-card p-3 text-center">
                                <p className="text-[10px] uppercase font-bold text-muted-foreground">Total Rows</p>
                                <p className="text-lg font-extrabold text-foreground">{result.totalRows}</p>
                            </div>
                            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-center">
                                <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">
                                    {result.dryRun ? "Valid Rows" : "Imported"}
                                </p>
                                <p className="text-lg font-extrabold text-emerald-600">
                                    {result.dryRun ? result.validCount : result.importedCount}
                                </p>
                            </div>
                            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-center">
                                <p className="text-[10px] uppercase font-bold text-rose-700 dark:text-rose-400">Errors</p>
                                <p className="text-lg font-extrabold text-rose-600">{result.errorCount}</p>
                            </div>
                        </div>

                        {!result.dryRun && (
                            <Alert className="border-emerald-500/30 bg-emerald-500/10">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                <AlertDescription className="text-xs text-emerald-700 dark:text-emerald-300">
                                    Successfully imported <strong>{result.importedCount}</strong> record(s) into the database.
                                </AlertDescription>
                            </Alert>
                        )}

                        {result.errors.length > 0 && (
                            <div className="rounded-xl border border-rose-500/30 bg-card overflow-hidden">
                                <div className="flex items-center justify-between px-3 py-2 bg-rose-500/10 border-b border-rose-500/20">
                                    <span className="font-semibold text-rose-600 flex items-center gap-1.5">
                                        <AlertTriangle className="h-3.5 w-3.5" />
                                        Validation Errors ({result.errors.length})
                                    </span>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleDownloadErrors}
                                        className="h-7 rounded-lg text-[11px] gap-1"
                                    >
                                        <Download className="h-3 w-3" /> Error Report CSV
                                    </Button>
                                </div>
                                <div className="max-h-44 overflow-y-auto divide-y divide-border/50">
                                    {result.errors.map((err, i) => (
                                        <div key={`${err.row}-${i}`} className="px-3 py-2 flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <Badge variant="outline" className="text-[10px] mr-1.5">
                                                    Row {err.row}
                                                </Badge>
                                                <span className="font-mono font-semibold text-foreground">{err.identifier}</span>
                                                <p className="text-[11px] text-rose-600 mt-0.5">{err.message}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </ResponsiveModal>
    );
}
