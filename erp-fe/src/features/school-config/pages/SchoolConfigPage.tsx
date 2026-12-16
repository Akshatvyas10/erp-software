import { useEffect, useState } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getSchoolConfig, updateSchoolConfig, type SchoolBankAccount } from "../api/schoolConfigApi";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/lib/errorUtils";
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollableTabsList } from "@/components/common/ScrollableTabsList";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Building2, Save, MapPin, Building, CreditCard, Mail, Palette, Loader2, School, Layout, Award, BellRing, Hash, CheckCircle2, Circle, ShieldCheck } from "lucide-react";
import { AuditLogsTab } from "../components/AuditLogsTab";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { SchoolBankAccountsCard } from "../components/SchoolBankAccountsCard";
import { EmailServerTab } from "../components/EmailServerTab";
import { NotificationChannelsCard } from "../components/NotificationChannelsCard";
import { NotificationTrackerCard } from "@/features/notifications/components/NotificationTrackerCard";
import { GradingExamRulesTab } from "../components/GradingExamRulesTab";
import { FeeRemindersLateFineTab } from "../components/FeeRemindersLateFineTab";
import { IdNumberingRulesTab } from "../components/IdNumberingRulesTab";
import { ThemeConfigTab } from "../components/ThemeConfigTab";
import { ClassroomConfigTab } from "../components/ClassroomConfigTab";
import { DocumentTemplatesSection } from "../components/templates/DocumentTemplatesSection";

const bankAccountSchema = z.object({
    bankName: z.string().trim().min(1, "Bank name is required"),
    accountHolderName: z.string().trim().min(1, "Account holder name is required"),
    accountNumber: z.string().trim().min(4, "Account number is required"),
    ifscCode: z.string().trim().min(4, "IFSC code is required"),
    branchName: z.string().optional(),
    upiId: z.string().optional(),
    isPrimary: z.boolean().optional(),
});

const formSchema = z.object({
    schoolName: z.string().min(2, "School name is required"),
    tagline: z.string().optional(),
    primaryPhone: z.string().optional(),
    secondaryPhone: z.string().optional(),
    email: z.string().email("Invalid email").optional().or(z.literal("")),
    website: z.string().url("Invalid URL").optional().or(z.literal("")),
    addressLine1: z.string().optional(),
    addressLine2: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    pincode: z.string().optional(),
    country: z.string().optional(),
    boardType: z.enum(["CBSE", "ICSE", "IB", "STATE_BOARD", "OTHER"]).optional(),
    affiliationNumber: z.string().optional(),
    schoolCode: z.string().optional(),
    taxId: z.string().optional(),
    currencySymbol: z.string(),
    timezone: z.string(),
    authorizedSignatoryName: z.string().optional(),
    authorizedSignatoryDesignation: z.string().optional(),
    bankAccounts: z.array(bankAccountSchema).optional(),
});

function extractBankAccounts(bankDetails?: Record<string, unknown> & { accounts?: SchoolBankAccount[] }): SchoolBankAccount[] {
    if (bankDetails && Array.isArray(bankDetails.accounts)) {
        return bankDetails.accounts;
    }
    if (bankDetails && typeof bankDetails.bankName === "string" && bankDetails.bankName.trim()) {
        return [
            {
                bankName: String(bankDetails.bankName || ""),
                accountHolderName: String(bankDetails.accountHolderName || ""),
                accountNumber: String(bankDetails.accountNumber || ""),
                ifscCode: String(bankDetails.ifscCode || ""),
                branchName: String(bankDetails.branchName || ""),
                upiId: String(bankDetails.upiId || ""),
                isPrimary: true,
            },
        ];
    }
    return [];
}

type SchoolConfigFormValues = z.infer<typeof formSchema>;

export default function SchoolConfigPage() {
    const queryClient = useQueryClient();
    const [logoFile, setLogoFile] = useState<File | null>(null);
    const [watermarkFile, setWatermarkFile] = useState<File | null>(null);
    const [signatureFile, setSignatureFile] = useState<File | null>(null);
    const [stampFile, setStampFile] = useState<File | null>(null);
    const [activeTab, setActiveTab] = useState("general");

    const { data: config, isLoading } = useQuery({
        queryKey: ["schoolConfig"],
        queryFn: getSchoolConfig,
    });

    const form = useForm<SchoolConfigFormValues>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            schoolName: "",
            tagline: "",
            primaryPhone: "",
            secondaryPhone: "",
            email: "",
            website: "",
            addressLine1: "",
            addressLine2: "",
            city: "",
            state: "",
            pincode: "",
            country: "",
            boardType: "CBSE",
            affiliationNumber: "",
            schoolCode: "",
            taxId: "",
            currencySymbol: "₹",
            timezone: "Asia/Kolkata",
            authorizedSignatoryName: "",
            authorizedSignatoryDesignation: "",
            bankAccounts: [],
        },
    });

    useEffect(() => {
        if (config) {
            form.reset({
                schoolName: config.schoolName || "",
                tagline: config.tagline || "",
                primaryPhone: config.primaryPhone || "",
                secondaryPhone: config.secondaryPhone || "",
                email: config.email || "",
                website: config.website || "",
                addressLine1: config.addressLine1 || "",
                addressLine2: config.addressLine2 || "",
                city: config.city || "",
                state: config.state || "",
                pincode: config.pincode || "",
                country: config.country || "",
                boardType: config.boardType,
                affiliationNumber: config.affiliationNumber || "",
                schoolCode: config.schoolCode || "",
                taxId: config.taxId || "",
                currencySymbol: config.currencySymbol || "₹",
                timezone: config.timezone || "Asia/Kolkata",
                authorizedSignatoryName: config.authorizedSignatoryName || "",
                authorizedSignatoryDesignation: config.authorizedSignatoryDesignation || "",
                bankAccounts: extractBankAccounts(config.bankDetails),
            });
        }
    }, [config, form]);

    const mutation = useMutation({
        mutationFn: updateSchoolConfig,
        onSuccess: (data) => {
            toast.success("School configuration updated successfully");
            setLogoFile(null);
            setWatermarkFile(null);
            setSignatureFile(null);
            setStampFile(null);
            form.reset({
                ...data,
                bankAccounts: extractBankAccounts(data.bankDetails),
            }); // Resets the form's dirty state to the newly saved data
            queryClient.invalidateQueries({ queryKey: ["schoolConfig"] });
        },
        onError: (error: unknown) => {
            toast.error(getApiErrorMessage(error, "Failed to update configuration"));
        },
    });

    const onSubmit = (values: SchoolConfigFormValues) => {
        const formData = new FormData();
        
        // Append all text values (serialize bankAccounts into bankDetails JSON)
        Object.entries(values).forEach(([key, value]) => {
            if (key === "bankAccounts") {
                formData.append("bankDetails", JSON.stringify({ accounts: value || [] }));
                return;
            }
            if (value !== undefined && value !== null) {
                formData.append(key, value.toString());
            }
        });

        // Append files if selected
        if (logoFile) formData.append("logoUrl", logoFile);
        if (watermarkFile) formData.append("watermarkUrl", watermarkFile);
        if (signatureFile) formData.append("principalSignatureUrl", signatureFile);
        if (stampFile) formData.append("stampUrl", stampFile);

        mutation.mutate(formData);
    };

    const onError = (errors: FieldErrors<SchoolConfigFormValues>) => {
        const errorFields = Object.keys(errors);
        
        const tabMapping: Record<string, string> = {
            schoolName: "general",
            tagline: "general",
            primaryPhone: "contact",
            secondaryPhone: "contact",
            email: "contact",
            website: "contact",
            addressLine1: "contact",
            addressLine2: "contact",
            city: "contact",
            state: "contact",
            pincode: "contact",
            country: "contact",
            boardType: "board",
            affiliationNumber: "board",
            schoolCode: "board",
            taxId: "financial",
            currencySymbol: "financial",
            timezone: "financial",
            bankAccounts: "financial",
        };

        for (const field of errorFields) {
            if (tabMapping[field]) {
                setActiveTab(tabMapping[field]);
                toast.error(`Please fix the errors in the ${tabMapping[field]} section.`);
                break;
            }
        }
    };

    if (isLoading) {
        return (
            <div className="flex justify-center items-center h-full">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
        );
    }

    const API_URL = import.meta.env.VITE_API_URL?.replace('/api', '') || "http://localhost:5000";

    const hasChanges = form.formState.isDirty || logoFile !== null || watermarkFile !== null || signatureFile !== null || stampFile !== null;

    const setupChecklist = [
        { label: "School Identity", done: Boolean(config?.schoolName), tab: "general" },
        { label: "Contact & Address", done: Boolean(config?.email || config?.primaryPhone || config?.addressLine1), tab: "contact" },
        { label: "Board & Affiliation", done: Boolean(config?.boardType || config?.affiliationNumber || config?.schoolCode), tab: "board" },
        { label: "Bank Payout Account", done: Boolean((config?.bankDetails?.accounts?.length || 0) > 0), tab: "financial" },
        { label: "Email / SMS Service", done: Boolean(config?.smtpSettings?.isConfigured || (config?.smsSettings?.provider && config?.smsSettings?.provider !== "LOG")), tab: "email" },
        { label: "Grading & Exam Rules", done: Boolean(config?.gradeScale && (Array.isArray(config.gradeScale) ? config.gradeScale.length > 0 : Object.keys(config.gradeScale).length > 0)), tab: "grading" },
        { label: "Fee Policy & Fine", done: Boolean(config?.feeReminderSettings), tab: "fee-policy" },
        { label: "ID & Numbering Rules", done: Boolean(config?.numberingSettings), tab: "numbering" },
    ];
    const completedCount = setupChecklist.filter((c) => c.done).length;
    const completionPct = Math.round((completedCount / setupChecklist.length) * 100);

    return (
        <div className="p-4 md:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-foreground">School Configuration</h1>
                    <p className="text-muted-foreground mt-1 text-sm md:text-base">
                        Manage your institution's identity, contact details, and core settings.
                    </p>
                </div>
                <Button
                    type="submit"
                    form="school-config-form"
                    disabled={mutation.isPending || !hasChanges}
                    className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm gap-2"
                >
                    {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save Changes
                </Button>
            </div>

            {/* Setup Completion % Card */}
            <Card className="border-border/70 bg-card shadow-xs">
                <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                School Setup Completion
                            </span>
                            <Badge variant={completionPct === 100 ? "default" : "outline"} className="text-xs font-bold">
                                {completionPct}% ({completedCount}/{setupChecklist.length})
                            </Badge>
                        </div>
                        <span className="text-[11px] text-muted-foreground">
                            Click any item below to configure it directly
                        </span>
                    </div>
                    <Progress value={completionPct} className="h-2" />
                    <div className="flex flex-wrap gap-1.5 pt-1">
                        {setupChecklist.map((item) => (
                            <Button
                                key={item.tab}
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setActiveTab(item.tab)}
                                className={`h-auto rounded-full px-2.5 py-1 text-[11px] font-medium gap-1 ${
                                    item.done
                                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
                                        : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                {item.done ? <CheckCircle2 className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
                                {item.label}
                            </Button>
                        ))}
                    </div>
                </CardContent>
            </Card>

            <Form {...form}>
                    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                        <ScrollableTabsList>
                            <TabsList className="inline-flex w-max justify-start flex-nowrap whitespace-nowrap bg-muted/50 p-1 sm:p-1.5 rounded-xl sm:rounded-2xl h-auto border border-border/80 gap-1 sm:gap-1.5 shadow-2xs">
                                <TabsTrigger value="general" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <Building2 className="w-4 h-4 text-primary" /> <span>General</span>
                                </TabsTrigger>
                                <TabsTrigger value="classroom" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <School className="w-4 h-4 text-primary" /> <span>Classroom Config</span>
                                </TabsTrigger>
                                <TabsTrigger value="templates" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <Layout className="w-4 h-4 text-indigo-500" /> <span>Templates</span>
                                </TabsTrigger>
                                <TabsTrigger value="contact" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <MapPin className="w-4 h-4 text-primary" /> <span>Contact</span>
                                </TabsTrigger>
                                <TabsTrigger value="board" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <Building className="w-4 h-4 text-primary" /> <span>Board</span>
                                </TabsTrigger>
                                <TabsTrigger value="financial" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <CreditCard className="w-4 h-4 text-primary" /> <span>Financial</span>
                                </TabsTrigger>
                                <TabsTrigger value="email" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <Mail className="w-4 h-4 text-primary" /> <span>Message Service</span>
                                </TabsTrigger>
                                <TabsTrigger value="theme" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <Palette className="w-4 h-4 text-primary" /> <span>Theme</span>
                                </TabsTrigger>
                                <TabsTrigger value="grading" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <Award className="w-4 h-4 text-primary" /> <span>Grading &amp; Exam Rules</span>
                                </TabsTrigger>
                                <TabsTrigger value="fee-policy" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <BellRing className="w-4 h-4 text-primary" /> <span>Fee Reminders &amp; Late Fine</span>
                                </TabsTrigger>
                                <TabsTrigger value="numbering" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <Hash className="w-4 h-4 text-primary" /> <span>ID &amp; Numbering Rules</span>
                                </TabsTrigger>
                                <TabsTrigger value="audit-logs" className="shrink-0 gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold">
                                    <ShieldCheck className="w-4 h-4 text-primary" /> <span>Audit Logs</span>
                                </TabsTrigger>
                            </TabsList>
                        </ScrollableTabsList>

                        <div className="mt-6">
                            <form id="school-config-form" onSubmit={form.handleSubmit(onSubmit, onError)} className="space-y-6">
                            {/* General Tab */}
                            <TabsContent value="general" className="m-0">
                                <Card className="border-border/60 shadow-sm">
                                    <CardHeader>
                                        <CardTitle>Identity & Branding</CardTitle>
                                        <CardDescription>Primary information about the school and branding assets.</CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-6">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <FormField
                                                control={form.control}
                                                name="schoolName"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>School Name *</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Acme International School" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="tagline"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Tagline / Motto</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Excellence in Education" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-border/60">
                                            {/* Logo Upload */}
                                            <div className="space-y-3">
                                                <FormLabel>School Logo</FormLabel>
                                                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                                                    <div className="h-24 w-24 rounded-xl border-2 border-dashed border-border flex items-center justify-center bg-muted/40 overflow-hidden shrink-0">
                                                        {logoFile ? (
                                                             <img src={URL.createObjectURL(logoFile)} alt="Logo Preview" className="w-full h-full object-contain p-2" />
                                                        ) : config?.logoUrl ? (
                                                            <img src={`${API_URL}${config.logoUrl}`} alt="Current Logo" className="w-full h-full object-contain p-2" />
                                                        ) : (
                                                            <Building2 className="w-8 h-8 text-muted-foreground" />
                                                        )}
                                                    </div>
                                                    <div className="flex-1 space-y-2 w-full">
                                                        <Input 
                                                            type="file" 
                                                            accept="image/png, image/jpeg, image/webp" 
                                                            onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                                                            className="cursor-pointer file:cursor-pointer file:bg-muted file:text-foreground hover:file:bg-muted/80 border-border"
                                                        />
                                                        <p className="text-xs text-muted-foreground">Max 2MB. PNG, JPG, or WebP.</p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Watermark Upload */}
                                            <div className="space-y-3">
                                                <FormLabel>Document Watermark</FormLabel>
                                                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                                                    <div className="h-24 w-24 rounded-xl border-2 border-dashed border-border flex items-center justify-center bg-muted/40 overflow-hidden shrink-0">
                                                        {watermarkFile ? (
                                                            <img src={URL.createObjectURL(watermarkFile)} alt="Watermark Preview" className="w-full h-full object-contain p-2 opacity-50" />
                                                        ) : config?.watermarkUrl ? (
                                                            <img src={`${API_URL}${config.watermarkUrl}`} alt="Current Watermark" className="w-full h-full object-contain p-2 opacity-50" />
                                                        ) : (
                                                            <Building2 className="w-8 h-8 text-muted-foreground opacity-50" />
                                                        )}
                                                    </div>
                                                    <div className="flex-1 space-y-2 w-full">
                                                        <Input 
                                                            type="file" 
                                                            accept="image/png, image/jpeg, image/webp" 
                                                            onChange={(e) => setWatermarkFile(e.target.files?.[0] || null)}
                                                            className="cursor-pointer file:cursor-pointer file:bg-muted file:text-foreground hover:file:bg-muted/80 border-border"
                                                        />
                                                        <p className="text-xs text-muted-foreground">Used for certificates and reports. Max 2MB.</p>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Document Signing Assets Section */}
                                        <div className="pt-6 border-t border-border/60 space-y-4">
                                            <div>
                                                <h3 className="text-sm font-bold text-foreground">Document Signing Assets</h3>
                                                <p className="text-xs text-muted-foreground">
                                                    Upload signature and stamp images used on Student/Teacher ID Cards, Transfer Certificates, and Report Cards.
                                                </p>
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                                <FormField
                                                    control={form.control}
                                                    name="authorizedSignatoryName"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel>Authorized Signatory Name</FormLabel>
                                                            <FormControl>
                                                                <Input placeholder="e.g. Dr. Rajesh Sharma" {...field} />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                                <FormField
                                                    control={form.control}
                                                    name="authorizedSignatoryDesignation"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <FormLabel>Signatory Designation</FormLabel>
                                                            <FormControl>
                                                                <Input placeholder="e.g. Principal / Head of School" {...field} />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                                                {/* Principal Signature Upload */}
                                                <div className="space-y-3">
                                                    <FormLabel>Principal / Signatory Signature</FormLabel>
                                                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                                                        <div className="h-20 w-32 rounded-xl border-2 border-dashed border-border flex items-center justify-center bg-muted/40 overflow-hidden shrink-0">
                                                            {signatureFile ? (
                                                                <img src={URL.createObjectURL(signatureFile)} alt="Signature Preview" className="w-full h-full object-contain p-1.5" />
                                                            ) : config?.principalSignatureUrl ? (
                                                                <img src={`${API_URL}${config.principalSignatureUrl}`} alt="Current Signature" className="w-full h-full object-contain p-1.5" />
                                                            ) : (
                                                                <span className="text-[10px] text-muted-foreground font-mono">No Signature</span>
                                                            )}
                                                        </div>
                                                        <div className="flex-1 space-y-2 w-full">
                                                            <Input 
                                                                type="file" 
                                                                accept="image/png, image/jpeg, image/webp" 
                                                                onChange={(e) => setSignatureFile(e.target.files?.[0] || null)}
                                                                className="cursor-pointer file:cursor-pointer file:bg-muted file:text-foreground hover:file:bg-muted/80 border-border"
                                                            />
                                                            <p className="text-xs text-muted-foreground">Used for ID cards & certificates. Transparent PNG recommended. Max 2MB.</p>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* School Seal / Stamp Upload */}
                                                <div className="space-y-3">
                                                    <FormLabel>School Stamp / Institutional Seal</FormLabel>
                                                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                                                        <div className="h-20 w-24 rounded-xl border-2 border-dashed border-border flex items-center justify-center bg-muted/40 overflow-hidden shrink-0">
                                                            {stampFile ? (
                                                                <img src={URL.createObjectURL(stampFile)} alt="Stamp Preview" className="w-full h-full object-contain p-1.5" />
                                                            ) : config?.stampUrl ? (
                                                                <img src={`${API_URL}${config.stampUrl}`} alt="Current Stamp" className="w-full h-full object-contain p-1.5" />
                                                            ) : (
                                                                <span className="text-[10px] text-muted-foreground font-mono">No Stamp</span>
                                                            )}
                                                        </div>
                                                        <div className="flex-1 space-y-2 w-full">
                                                            <Input 
                                                                type="file" 
                                                                accept="image/png, image/jpeg, image/webp" 
                                                                onChange={(e) => setStampFile(e.target.files?.[0] || null)}
                                                                className="cursor-pointer file:cursor-pointer file:bg-muted file:text-foreground hover:file:bg-muted/80 border-border"
                                                            />
                                                            <p className="text-xs text-muted-foreground">Official round/oval seal stamp. PNG or JPG. Max 2MB.</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </CardContent>
                                </Card>

                            </TabsContent>

                            {/* Contact & Address Tab */}
                            <TabsContent value="contact" className="m-0">
                                <Card className="border-border/60 shadow-sm">
                                    <CardHeader>
                                        <CardTitle>Contact & Location</CardTitle>
                                        <CardDescription>Public contact information and physical address.</CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-6">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <FormField
                                                control={form.control}
                                                name="primaryPhone"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Primary Phone</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="+91 9876543210" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="secondaryPhone"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Secondary Phone</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="+91 9876543211" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="email"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Official Email</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="info@school.com" type="email" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="website"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Website URL</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="https://www.school.com" type="url" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </div>

                                        <div className="pt-4 border-t border-border/60 grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <FormField
                                                control={form.control}
                                                name="addressLine1"
                                                render={({ field }) => (
                                                    <FormItem className="md:col-span-2">
                                                        <FormLabel>Address Line 1</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Building Name, Street" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="addressLine2"
                                                render={({ field }) => (
                                                    <FormItem className="md:col-span-2">
                                                        <FormLabel>Address Line 2</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Locality, Landmark" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="city"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>City</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Mumbai" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="state"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>State</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Maharashtra" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="pincode"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Pincode / Zip</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="400001" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="country"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Country</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="India" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </div>
                                    </CardContent>
                                </Card>

                            </TabsContent>

                            {/* Board Tab */}
                            <TabsContent value="board" className="m-0">
                                <Card className="border-border shadow-sm">
                                    <CardHeader>
                                        <CardTitle>Board & Affiliation</CardTitle>
                                        <CardDescription>Academic board details and registration numbers.</CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-6">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <FormField
                                                control={form.control}
                                                name="boardType"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Board Type</FormLabel>
                                                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                                                            <FormControl>
                                                                <SelectTrigger>
                                                                    <SelectValue placeholder="Select board" />
                                                                </SelectTrigger>
                                                            </FormControl>
                                                            <SelectContent>
                                                                <SelectItem value="CBSE">CBSE</SelectItem>
                                                                <SelectItem value="ICSE">ICSE</SelectItem>
                                                                <SelectItem value="IB">IB</SelectItem>
                                                                <SelectItem value="STATE_BOARD">State Board</SelectItem>
                                                                <SelectItem value="OTHER">Other</SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="affiliationNumber"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Affiliation Number</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="e.g. 1130XXX" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="schoolCode"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>School Code</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="e.g. 450XX" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </div>
                                    </CardContent>
                                </Card>

                            </TabsContent>

                            {/* Financial Tab */}
                            <TabsContent value="financial" className="m-0 space-y-6">
                                <Card className="border-border shadow-sm">
                                    <CardHeader>
                                        <CardTitle>Financial & System Settings</CardTitle>
                                        <CardDescription>Currency, taxes, and localization defaults.</CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-6">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <FormField
                                                control={form.control}
                                                name="taxId"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Tax ID (GSTIN / PAN)</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="e.g. 27AAAAA0000A1Z5" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="currencySymbol"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Currency Symbol</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="₹" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="timezone"
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Timezone</FormLabel>
                                                        <FormControl>
                                                            <Input placeholder="Asia/Kolkata" {...field} />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </div>
                                    </CardContent>
                                </Card>

                                <SchoolBankAccountsCard />
                            </TabsContent>
                            </form>

                            {/* Email Server (SMTP) & Notification Channels Tab */}
                            <TabsContent value="email" className="m-0 space-y-6">
                                <NotificationChannelsCard
                                    smsEnabled={config?.smsEnabled}
                                    emailEnabled={config?.emailEnabled}
                                    smsSettings={config?.smsSettings}
                                    notificationFeatureToggles={config?.notificationFeatureToggles}
                                />
                                <NotificationTrackerCard />
                                <EmailServerTab initialSmtp={config?.smtpSettings} />
                            </TabsContent>

                            {/* Theme Configuration Tab */}
                            <TabsContent value="theme" className="m-0">
                                <ThemeConfigTab />
                            </TabsContent>

                            {/* Document & Certificate Templates Tab */}
                            <TabsContent value="templates" className="m-0">
                                <DocumentTemplatesSection 
                                    schoolName={config?.schoolName} 
                                    logoUrl={config?.logoUrl ? `${API_URL}${config.logoUrl}` : undefined} 
                                    schoolInfo={config ? {
                                        ...config,
                                        logoUrl: config.logoUrl ? `${API_URL}${config.logoUrl}` : undefined,
                                        watermarkUrl: config.watermarkUrl ? `${API_URL}${config.watermarkUrl}` : undefined,
                                        principalSignatureUrl: config.principalSignatureUrl ? `${API_URL}${config.principalSignatureUrl}` : undefined,
                                        stampUrl: config.stampUrl ? `${API_URL}${config.stampUrl}` : undefined,
                                        address: [config.addressLine1, config.addressLine2, config.city, config.state, config.pincode, config.country].filter(Boolean).join(', ')
                                    } : undefined}
                                />
                            </TabsContent>

                            {/* Classroom Configuration Tab */}
                            <TabsContent value="classroom" className="m-0">
                                <ClassroomConfigTab />
                            </TabsContent>

                            {/* Grading & Exam Rules Tab */}
                            <TabsContent value="grading" className="m-0">
                                <GradingExamRulesTab initialGradeScale={config?.gradeScale} />
                            </TabsContent>

                            {/* Fee Reminders & Late Fine Tab */}
                            <TabsContent value="fee-policy" className="m-0">
                                <FeeRemindersLateFineTab
                                    initialPolicy={config?.feeReminderSettings}
                                    currencySymbol={config?.currencySymbol || "₹"}
                                />
                            </TabsContent>

                            {/* ID & Numbering Rules Tab */}
                            <TabsContent value="numbering" className="m-0">
                                <IdNumberingRulesTab initialSettings={config?.numberingSettings} />
                            </TabsContent>

                            {/* Role-Scoped Audit Logs Tab */}
                            <TabsContent value="audit-logs" className="m-0">
                                <AuditLogsTab />
                            </TabsContent>
                        </div>
                    </Tabs>
            </Form>
        </div>
    );
}
