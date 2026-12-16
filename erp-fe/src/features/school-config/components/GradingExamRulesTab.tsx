import { useEffect, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
    ArrowDown,
    ArrowUp,
    Award,
    CheckCircle2,
    Eye,
    Loader2,
    Plus,
    RotateCcw,
    Save,
    Trash2,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { getApiErrorMessage } from "@/lib/errorUtils";
import {
    updateGradeScaleSettings,
    type GradeBand,
    type GradeScaleConfig,
    type RoundingRule,
} from "../api/schoolConfigApi";

const DEFAULT_CBSE_BANDS: GradeBand[] = [
    { grade: "A1", minPercentage: 91, maxPercentage: 100, gradePoint: 10, remarks: "Outstanding" },
    { grade: "A2", minPercentage: 81, maxPercentage: 90, gradePoint: 9, remarks: "Excellent" },
    { grade: "B1", minPercentage: 71, maxPercentage: 80, gradePoint: 8, remarks: "Very Good" },
    { grade: "B2", minPercentage: 61, maxPercentage: 70, gradePoint: 7, remarks: "Good" },
    { grade: "C1", minPercentage: 51, maxPercentage: 60, gradePoint: 6, remarks: "Above Average" },
    { grade: "C2", minPercentage: 41, maxPercentage: 50, gradePoint: 5, remarks: "Average" },
    { grade: "D", minPercentage: 33, maxPercentage: 40, gradePoint: 4, remarks: "Pass" },
    { grade: "E", minPercentage: 0, maxPercentage: 32, gradePoint: 0, remarks: "Needs Improvement" },
];

const gradeBandSchema = z
    .object({
        grade: z.string().trim().min(1, "Required").max(15),
        minPercentage: z.coerce.number().min(0, ">= 0").max(100, "<= 100"),
        maxPercentage: z.coerce.number().min(0, ">= 0").max(100, "<= 100"),
        gradePoint: z.union([z.coerce.number().min(0).max(100), z.literal(""), z.null()]).optional(),
        remarks: z.string().max(120).optional(),
    })
    .refine((b) => b.minPercentage < b.maxPercentage, {
        message: "Min % must be < Max %",
        path: ["minPercentage"],
    });

const gradeScaleFormSchema = z
    .object({
        passingPercentage: z.coerce.number().min(0).max(100),
        graceMarksAllowed: z.boolean(),
        maxGraceMarks: z.coerce.number().min(0).max(50),
        roundingRule: z.enum(["NONE", "ROUND_UP", "ROUND_NEAREST", "ROUND_DOWN"]),
        bands: z.array(gradeBandSchema).min(1, "Add at least one grade band"),
    })
    .superRefine((data, ctx) => {
        const sorted = [...data.bands].sort((a, b) => a.minPercentage - b.minPercentage);
        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i].minPercentage <= sorted[i - 1].maxPercentage) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: `Overlap detected between "${sorted[i - 1].grade}" (${sorted[i - 1].minPercentage}–${sorted[i - 1].maxPercentage}%) and "${sorted[i].grade}" (${sorted[i].minPercentage}–${sorted[i].maxPercentage}%).`,
                    path: ["bands"],
                });
                break;
            }
        }
    });

type GradeScaleFormValues = z.infer<typeof gradeScaleFormSchema>;

function normalizeInitialConfig(raw?: GradeScaleConfig | GradeBand[] | null): GradeScaleFormValues {
    if (Array.isArray(raw) && raw.length > 0) {
        return {
            passingPercentage: 33,
            graceMarksAllowed: false,
            maxGraceMarks: 0,
            roundingRule: "ROUND_NEAREST",
            bands: raw.map((b) => ({
                grade: b.grade,
                minPercentage: b.minPercentage,
                maxPercentage: b.maxPercentage ?? 100,
                gradePoint: b.gradePoint ?? "",
                remarks: b.remarks ?? "",
            })),
        };
    }
    if (raw && !Array.isArray(raw) && "bands" in raw && Array.isArray(raw.bands) && raw.bands.length > 0) {
        return {
            passingPercentage: raw.passingPercentage ?? 33,
            graceMarksAllowed: Boolean(raw.graceMarksAllowed),
            maxGraceMarks: raw.maxGraceMarks ?? 0,
            roundingRule: raw.roundingRule || "ROUND_NEAREST",
            bands: raw.bands.map((b) => ({
                grade: b.grade,
                minPercentage: b.minPercentage,
                maxPercentage: b.maxPercentage,
                gradePoint: b.gradePoint ?? "",
                remarks: b.remarks ?? "",
            })),
        };
    }
    return {
        passingPercentage: 33,
        graceMarksAllowed: false,
        maxGraceMarks: 0,
        roundingRule: "ROUND_NEAREST",
        bands: DEFAULT_CBSE_BANDS,
    };
}

function applyRoundingPreview(pct: number, rule: RoundingRule): number {
    if (rule === "ROUND_UP") return Math.ceil(pct);
    if (rule === "ROUND_DOWN") return Math.floor(pct);
    if (rule === "ROUND_NEAREST") return Math.round(pct);
    return Number(pct.toFixed(2));
}

interface GradingExamRulesTabProps {
    initialGradeScale?: GradeScaleConfig | GradeBand[] | null;
}

export function GradingExamRulesTab({ initialGradeScale }: GradingExamRulesTabProps) {
    const queryClient = useQueryClient();
    const [sampleScore, setSampleScore] = useState("84.6");

    const form = useForm<GradeScaleFormValues>({
        resolver: zodResolver(gradeScaleFormSchema) as never,
        defaultValues: normalizeInitialConfig(initialGradeScale),
    });

    const { fields, append, remove, move } = useFieldArray({
        control: form.control,
        name: "bands",
    });

    useEffect(() => {
        form.reset(normalizeInitialConfig(initialGradeScale));
    }, [initialGradeScale, form]);

    const mutation = useMutation({
        mutationFn: (values: GradeScaleFormValues) =>
            updateGradeScaleSettings({
                passingPercentage: Number(values.passingPercentage),
                graceMarksAllowed: Boolean(values.graceMarksAllowed),
                maxGraceMarks: values.graceMarksAllowed ? Number(values.maxGraceMarks || 0) : 0,
                roundingRule: values.roundingRule,
                bands: values.bands.map((b) => ({
                    grade: b.grade.trim(),
                    minPercentage: Number(b.minPercentage),
                    maxPercentage: Number(b.maxPercentage),
                    gradePoint:
                        b.gradePoint === "" || b.gradePoint === null || b.gradePoint === undefined
                            ? null
                            : Number(b.gradePoint),
                    remarks: b.remarks?.trim() || "",
                })),
            }),
        onSuccess: () => {
            toast.success("Grading scale & exam rules saved");
            queryClient.invalidateQueries({ queryKey: ["schoolConfig"] });
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, "Failed to save grading & exam rules"));
        },
    });

    const graceAllowed = useWatch({ control: form.control, name: "graceMarksAllowed" });
    const watchedBands = useWatch({ control: form.control, name: "bands" }) || [];
    const watchedPassing = useWatch({ control: form.control, name: "passingPercentage" }) ?? 33;
    const watchedRounding = useWatch({ control: form.control, name: "roundingRule" }) || "ROUND_NEAREST";

    const rawSample = Number.parseFloat(sampleScore);
    const roundedSample = Number.isFinite(rawSample) ? applyRoundingPreview(rawSample, watchedRounding) : null;
    const matchedBand =
        roundedSample !== null
            ? [...watchedBands]
                  .sort((a, b) => Number(b.minPercentage) - Number(a.minPercentage))
                  .find((b) => roundedSample >= Number(b.minPercentage) && roundedSample <= Number(b.maxPercentage))
            : null;
    const samplePassed = roundedSample !== null ? roundedSample >= Number(watchedPassing) : false;

    const bandsRootError = form.formState.errors.bands?.message || form.formState.errors.bands?.root?.message;

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-6">
                {/* 1. Exam & Passing Rules */}
                <Card className="border-border/80 shadow-sm">
                    <CardHeader className="pb-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <Award className="h-4.5 w-4.5" />
                                </div>
                                <div>
                                    <CardTitle className="text-base font-semibold">Exam &amp; Passing Rules</CardTitle>
                                    <CardDescription className="text-xs">
                                        Configure minimum passing percentage, grace marks policy, and score rounding.
                                    </CardDescription>
                                </div>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <FormField
                            control={form.control}
                            name="passingPercentage"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-xs">Passing Percentage (%)</FormLabel>
                                    <FormControl>
                                        <Input type="number" min={0} max={100} step="0.5" {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control}
                            name="roundingRule"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-xs">Percentage Rounding Rule</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value}>
                                        <FormControl>
                                            <SelectTrigger>
                                                <SelectValue placeholder="Select rounding" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            <SelectItem value="ROUND_NEAREST">Round to Nearest (e.g. 84.6 → 85)</SelectItem>
                                            <SelectItem value="ROUND_UP">Round Up (e.g. 84.1 → 85)</SelectItem>
                                            <SelectItem value="ROUND_DOWN">Round Down (e.g. 84.9 → 84)</SelectItem>
                                            <SelectItem value="NONE">Exact (2 Decimals)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control}
                            name="graceMarksAllowed"
                            render={({ field }) => (
                                <FormItem className="flex items-center justify-between rounded-lg border p-3">
                                    <div className="space-y-0.5 pr-2">
                                        <FormLabel className="text-xs font-medium">Allow Grace Marks</FormLabel>
                                        <FormDescription className="text-[11px]">
                                            Permit grace marks for borderline cases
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
                            name="maxGraceMarks"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-xs">Max Grace Marks Allowed</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="number"
                                            min={0}
                                            max={50}
                                            disabled={!graceAllowed}
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </CardContent>
                </Card>

                {/* 2. Grade Bands Editor */}
                <Card className="border-border/80 shadow-sm">
                    <CardHeader className="pb-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <CardTitle className="text-base font-semibold">Grading Scale Bands</CardTitle>
                                <CardDescription className="text-xs">
                                    Add, edit, reorder, or delete grade bands. Percentage ranges must not overlap.
                                </CardDescription>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        form.setValue("bands", DEFAULT_CBSE_BANDS, { shouldValidate: true })
                                    }
                                >
                                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                                    Reset CBSE Default
                                </Button>
                                <Button
                                    type="button"
                                    variant="default"
                                    size="sm"
                                    onClick={() =>
                                        append({
                                            grade: "",
                                            minPercentage: 0,
                                            maxPercentage: 10,
                                            gradePoint: "",
                                            remarks: "",
                                        })
                                    }
                                >
                                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                                    Add Grade Band
                                </Button>
                            </div>
                        </div>
                    </CardHeader>

                    <CardContent className="space-y-4">
                        {bandsRootError && (
                            <Alert variant="destructive">
                                <AlertDescription className="text-xs">{String(bandsRootError)}</AlertDescription>
                            </Alert>
                        )}

                        <div className="space-y-2.5">
                            {fields.map((fieldItem, index) => (
                                <div
                                    key={fieldItem.id}
                                    className="grid grid-cols-1 gap-2.5 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-[90px_100px_100px_100px_1fr_auto] lg:items-end"
                                >
                                    <FormField
                                        control={form.control}
                                        name={`bands.${index}.grade`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-[11px]">Grade</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="A1" {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={form.control}
                                        name={`bands.${index}.minPercentage`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-[11px]">Min %</FormLabel>
                                                <FormControl>
                                                    <Input type="number" min={0} max={100} step="0.01" {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={form.control}
                                        name={`bands.${index}.maxPercentage`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-[11px]">Max %</FormLabel>
                                                <FormControl>
                                                    <Input type="number" min={0} max={100} step="0.01" {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={form.control}
                                        name={`bands.${index}.gradePoint`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-[11px]">Point (Opt.)</FormLabel>
                                                <FormControl>
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        max={100}
                                                        step="0.1"
                                                        placeholder="10"
                                                        {...field}
                                                        value={field.value ?? ""}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={form.control}
                                        name={`bands.${index}.remarks`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-[11px]">Remarks / Description</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="Outstanding" {...field} value={field.value ?? ""} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <div className="sm:col-span-2 lg:col-span-1 flex items-center justify-end gap-1.5 pt-1 lg:pt-0 shrink-0">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            className="h-9 w-9 bg-background"
                                            disabled={index === 0}
                                            onClick={() => move(index, index - 1)}
                                            aria-label="Move band up"
                                            title="Move up"
                                        >
                                            <ArrowUp className="h-4 w-4" />
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            className="h-9 w-9 bg-background"
                                            disabled={index === fields.length - 1}
                                            onClick={() => move(index, index + 1)}
                                            aria-label="Move band down"
                                            title="Move down"
                                        >
                                            <ArrowDown className="h-4 w-4" />
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            className="h-9 w-9 bg-background text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive hover:border-destructive/50"
                                            disabled={fields.length <= 1}
                                            onClick={() => remove(index)}
                                            aria-label="Delete band"
                                            title="Delete band"
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="flex justify-end pt-2">
                            <Button type="submit" size="sm" className="w-full sm:w-auto" disabled={mutation.isPending}>
                                {mutation.isPending ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <Save className="mr-2 h-4 w-4" />
                                )}
                                Save Grading &amp; Exam Rules
                            </Button>
                        </div>
                    </CardContent>
                </Card>

                {/* 3. Live Preview */}
                <Card className="border-border/80 shadow-sm">
                    <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                                <Eye className="h-4 w-4 text-primary" />
                                <CardTitle className="text-base font-semibold">Live Grading Scale Preview</CardTitle>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="text-muted-foreground">Test Score %:</span>
                                <Input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="0.1"
                                    value={sampleScore}
                                    onChange={(e) => setSampleScore(e.target.value)}
                                    className="h-8 w-24 text-xs"
                                />
                                {roundedSample !== null && (
                                    <div className="flex items-center gap-1.5">
                                        <Badge variant="outline">Rounded: {roundedSample}%</Badge>
                                        <Badge variant="default">
                                            Grade: {matchedBand?.grade || "—"}
                                        </Badge>
                                        <Badge variant={samplePassed ? "secondary" : "destructive"}>
                                            {samplePassed ? (
                                                <span className="flex items-center gap-1">
                                                    <CheckCircle2 className="h-3 w-3" /> PASSED
                                                </span>
                                            ) : (
                                                "FAILED"
                                            )}
                                        </Badge>
                                    </div>
                                )}
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Grade</TableHead>
                                    <TableHead>Percentage Range</TableHead>
                                    <TableHead>Grade Point</TableHead>
                                    <TableHead>Remarks</TableHead>
                                    <TableHead>Pass Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {[...watchedBands]
                                    .sort((a, b) => Number(b.minPercentage) - Number(a.minPercentage))
                                    .map((band, i) => {
                                        const isPassBand = Number(band.maxPercentage) >= Number(watchedPassing);
                                        return (
                                            <TableRow key={`${band.grade}-${i}`}>
                                                <TableCell className="font-semibold">{band.grade || "—"}</TableCell>
                                                <TableCell className="font-mono text-xs">
                                                    {band.minPercentage}% – {band.maxPercentage}%
                                                </TableCell>
                                                <TableCell>{band.gradePoint !== "" && band.gradePoint !== null && band.gradePoint !== undefined ? band.gradePoint : "—"}</TableCell>
                                                <TableCell className="text-muted-foreground">{band.remarks || "—"}</TableCell>
                                                <TableCell>
                                                    <Badge variant={isPassBand ? "secondary" : "destructive"} className="text-[10px]">
                                                        {isPassBand ? "PASS" : "FAIL"}
                                                    </Badge>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </form>
        </Form>
    );
}
