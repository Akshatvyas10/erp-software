import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Hash, Loader2, RefreshCw, Save } from "lucide-react";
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
import { updateNumberingSettings, type NumberingSettings } from "../api/schoolConfigApi";

const numberingRuleSchema = z.object({
    format: z
        .string()
        .trim()
        .min(3, "Format is required")
        .max(60, "Max 60 characters")
        .refine((v) => v.includes("{SEQ}"), { message: "Must include {SEQ}" }),
    padding: z.coerce.number().int().min(1).max(8),
});

const numberingSchema = z.object({
    sequenceReset: z.enum(["YEARLY", "CONTINUOUS"]),
    academicYearAutoRollover: z.boolean(),
    admission: numberingRuleSchema,
    employee: numberingRuleSchema,
    invoice: numberingRuleSchema,
    receipt: numberingRuleSchema,
    certificate: numberingRuleSchema,
});

type NumberingFormValues = z.infer<typeof numberingSchema>;

const DEFAULT_NUMBERING: NumberingFormValues = {
    sequenceReset: "YEARLY",
    academicYearAutoRollover: false,
    admission: { format: "ADM-{YEAR}-{SEQ}", padding: 4 },
    employee: { format: "EMP-{YEAR}-{SEQ}", padding: 4 },
    invoice: { format: "INV-{SESSION}-{SEQ}", padding: 4 },
    receipt: { format: "RCP-{SESSION}-{SEQ}", padding: 4 },
    certificate: { format: "CERT-{YEAR}-{SEQ}", padding: 4 },
};

const PLACEHOLDERS = ["{YEAR}", "{SESSION}", "{MONTH}", "{SEQ}"] as const;

const NUMBER_FIELDS: Array<{
    key: "admission" | "employee" | "invoice" | "receipt" | "certificate";
    label: string;
    example: string;
}> = [
    { key: "admission", label: "Admission Number", example: "ADM-2026-0001 or ADM/{YEAR}/{SEQ}" },
    { key: "employee", label: "Employee / Staff ID", example: "EMP-2026-0001" },
    { key: "invoice", label: "Invoice Number", example: "INV-2026-27-0001" },
    { key: "receipt", label: "Receipt Number", example: "RCP-2026-27-0001" },
    { key: "certificate", label: "Certificate Number (Optional)", example: "CERT-2026-0001" },
];

function renderPreview(formatStr: string, padding: number): string {
    const now = new Date();
    const year = String(now.getFullYear());
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const nextYearShort = String((now.getFullYear() + 1) % 100).padStart(2, "0");
    const session = `${year}-${nextYearShort}`;
    const seq = "1".padStart(Math.min(Math.max(Number(padding) || 4, 1), 8), "0");

    return (formatStr || "{SEQ}")
        .replace(/\{YEAR\}/g, year)
        .replace(/\{SESSION\}/g, session)
        .replace(/\{MONTH\}/g, month)
        .replace(/\{SEQ\}/g, seq);
}

interface IdNumberingRulesTabProps {
    initialSettings?: NumberingSettings | null;
}

export function IdNumberingRulesTab({ initialSettings }: IdNumberingRulesTabProps) {
    const queryClient = useQueryClient();

    const mergeInitial = (raw?: NumberingSettings | null): NumberingFormValues => ({
        sequenceReset: raw?.sequenceReset || "YEARLY",
        academicYearAutoRollover: Boolean(raw?.academicYearAutoRollover),
        admission: raw?.admission || DEFAULT_NUMBERING.admission,
        employee: raw?.employee || DEFAULT_NUMBERING.employee,
        invoice: raw?.invoice || DEFAULT_NUMBERING.invoice,
        receipt: raw?.receipt || DEFAULT_NUMBERING.receipt,
        certificate: raw?.certificate || DEFAULT_NUMBERING.certificate,
    });

    const form = useForm<NumberingFormValues>({
        resolver: zodResolver(numberingSchema) as never,
        defaultValues: mergeInitial(initialSettings),
    });

    useEffect(() => {
        form.reset(mergeInitial(initialSettings));
    }, [initialSettings, form]);

    const mutation = useMutation({
        mutationFn: (values: NumberingFormValues) => updateNumberingSettings(values),
        onSuccess: () => {
            toast.success("ID & numbering rules saved");
            queryClient.invalidateQueries({ queryKey: ["schoolConfig"] });
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to save numbering rules")),
    });

    const watchedValues = useWatch({ control: form.control });

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-6">
                {/* Sequence & Academic Year Rollover */}
                <Card className="border-border/80 shadow-sm">
                    <CardHeader className="pb-4">
                        <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <RefreshCw className="h-4.5 w-4.5" />
                            </div>
                            <div>
                                <CardTitle className="text-base font-semibold">
                                    Sequence Reset &amp; Session Rollover
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    Control whether sequence counters reset every academic year and configure rollover behavior.
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <FormField
                            control={form.control}
                            name="sequenceReset"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-xs">Sequence Counter Mode</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value}>
                                        <FormControl>
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            <SelectItem value="YEARLY">Reset Yearly (Every Academic Session)</SelectItem>
                                            <SelectItem value="CONTINUOUS">Keep Continuous (Never Reset)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <FormDescription className="text-[11px]">
                                        Yearly reset restarts {"{SEQ}"} from 0001 when a new academic session begins.
                                    </FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control}
                            name="academicYearAutoRollover"
                            render={({ field }) => (
                                <FormItem className="flex items-center justify-between rounded-lg border p-3.5">
                                    <div className="space-y-0.5 pr-3">
                                        <FormLabel className="text-sm font-medium">
                                            Academic Year Auto-Rollover
                                        </FormLabel>
                                        <FormDescription className="text-xs">
                                            Automatically roll over sequence counters &amp; numbering prefixes on new session activation.
                                        </FormDescription>
                                    </div>
                                    <FormControl>
                                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                                    </FormControl>
                                </FormItem>
                            )}
                        />
                    </CardContent>
                </Card>

                {/* Prefix & Format Rules */}
                <Card className="border-border/80 shadow-sm">
                    <CardHeader className="pb-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <Hash className="h-4.5 w-4.5" />
                                </div>
                                <div>
                                    <CardTitle className="text-base font-semibold">ID &amp; Document Formats</CardTitle>
                                    <CardDescription className="text-xs">
                                        Supported placeholders: {"{YEAR}"}, {"{SESSION}"}, {"{MONTH}"}, and {"{SEQ}"} (required).
                                    </CardDescription>
                                </div>
                            </div>
                        </div>
                    </CardHeader>

                    <CardContent className="space-y-4">
                        {NUMBER_FIELDS.map((item) => {
                            const current = watchedValues?.[item.key];
                            const preview = renderPreview(current?.format || "", current?.padding ?? 4);
                            return (
                                <div
                                    key={item.key}
                                    className="space-y-3 rounded-lg border bg-muted/20 p-4"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <p className="text-sm font-semibold">{item.label}</p>
                                            <p className="text-[11px] text-muted-foreground">
                                                Example: {item.example}
                                            </p>
                                        </div>
                                        <Badge variant="outline" className="font-mono text-xs">
                                            Preview: {preview}
                                        </Badge>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
                                        <FormField
                                            control={form.control}
                                            name={`${item.key}.format`}
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel className="text-xs">Format Template</FormLabel>
                                                    <FormControl>
                                                        <Input placeholder={item.example} {...field} />
                                                    </FormControl>
                                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                                        {PLACEHOLDERS.map((ph) => (
                                                            <Button
                                                                key={ph}
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                className="h-6 px-2 font-mono text-[10px]"
                                                                onClick={() =>
                                                                    form.setValue(
                                                                        `${item.key}.format`,
                                                                        `${field.value || ""}${ph}`,
                                                                        { shouldValidate: true }
                                                                    )
                                                                }
                                                            >
                                                                +{ph}
                                                            </Button>
                                                        ))}
                                                    </div>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />

                                        <FormField
                                            control={form.control}
                                            name={`${item.key}.padding`}
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel className="text-xs">Sequence Digits</FormLabel>
                                                    <FormControl>
                                                        <Input type="number" min={1} max={8} {...field} />
                                                    </FormControl>
                                                    <FormDescription className="text-[11px]">
                                                        4 → 0001
                                                    </FormDescription>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                    </div>
                                </div>
                            );
                        })}

                        <div className="flex justify-end pt-2">
                            <Button type="submit" size="sm" disabled={mutation.isPending}>
                                {mutation.isPending ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <Save className="mr-2 h-4 w-4" />
                                )}
                                Save ID &amp; Numbering Rules
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>
        </Form>
    );
}
