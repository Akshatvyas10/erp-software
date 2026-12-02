import { useEffect, useRef, useState } from "react";
import { useForm, useWatch, type Control, type FieldErrors, type FieldPath, type FieldValues, type UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Eye, EyeOff, UploadCloud, X, ImageIcon, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/lib/errorUtils";

import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
    Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from "@/components/ui/form";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

import api from "@/lib/api";
import type { Student, Classroom } from "@/types/erp";

// ─── Constants ────────────────────────────────────────────────────────────────
const API_BASE = import.meta.env.VITE_API_URL?.replace(/\/api$/, "") ?? "http://localhost:5000";
const MAX_PHOTO_BYTES = 1 * 1024 * 1024; // 1 MB
const ALLOWED_TYPES = ["image/jpeg", "image/jpg", "image/png"];
const TAB_ORDER = ["account", "academic", "guardian", "logistics"] as const;
type TabKey = (typeof TAB_ORDER)[number];
const TAB_LABELS: Record<TabKey, string> = {
    account: "Account", academic: "Academic", guardian: "Guardian", logistics: "Logistics",
};
const inputCls = "h-9 bg-muted/50 border border-border/60 focus-visible:ring-1 focus-visible:ring-ring rounded-lg";
const sectionHd = "text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-3 mt-1";

const phoneRegex = /^[+]?[(]?[0-9]{3}[)]?[-\s.]?[0-9]{3}[-\s.]?[0-9]{4,6}$/;

// ─── Zod schema ───────────────────────────────────────────────────────────────
const admissionSchema = z.object({
    firstName: z.string().trim().min(1, "First name is required").max(100, "Max 100 characters"),
    lastName: z.string().trim().min(1, "Last name is required").max(100, "Max 100 characters"),
    email: z.string().trim().min(1, "Email is required").email("Invalid email address"),
    password: z.string().optional().or(z.literal("")),
    gender: z.string().min(1, "Gender selection is required"),
    dateOfBirth: z.string().min(1, "Date of birth is required")
        .refine((val) => !isNaN(Date.parse(val)), "Invalid date format")
        .refine((val) => new Date(val) <= new Date(), "Date of birth cannot be in the future"),
    religion: z.string().optional().or(z.literal("")),
    caste: z.string().optional().or(z.literal("")),
    motherTongue: z.string().optional().or(z.literal("")),
    admissionNumber: z.string().trim().max(50, "Max 50 characters").optional().or(z.literal("")),
    rollNumber: z.string().trim().max(20, "Max 20 characters").optional().or(z.literal("")),
    classroomId: z.string().uuid("Invalid classroom ID").optional().or(z.literal("")),
    previousSchoolDetails: z.string().max(500, "Max 500 characters").optional().or(z.literal("")),
    status: z.enum(["ACTIVE", "SUSPENDED", "GRADUATED", "TRANSFERRED"]).optional(),
    guardianName: z.string().trim().min(1, "Guardian name is required").max(200, "Max 200 characters"),
    guardianRelationship: z.string().trim().min(1, "Guardian relationship is required").max(50, "Max 50 characters"),
    guardianPhone: z.string().trim().min(1, "Guardian phone is required").regex(phoneRegex, "Valid 10-15 digit phone number required"),
    guardianEmail: z.string().trim().email("Invalid guardian email").optional().or(z.literal("")),
    permanentAddress: z.string().trim().min(5, "Permanent address must be at least 5 characters").max(1000, "Max 1000 characters"),
    currentAddress: z.string().trim().max(1000, "Max 1000 characters").optional().or(z.literal("")),
    sameAddress: z.boolean().optional(),
    governmentId: z.string().trim().max(50, "Max 50 characters").optional().or(z.literal("")),
    bloodGroup: z.string().max(5).optional().or(z.literal("")),
    transportationMode: z.enum(["SCHOOL_BUS", "PRIVATE_TRANSPORT", "WALKER"]).optional(),
    feeQuota: z.enum(["REGULAR", "STAFF_CHILD", "SCHOLARSHIP_HALF", "SCHOLARSHIP_FULL"]).optional(),
    medicalNotes: z.string().max(1000, "Max 1000 characters").optional().or(z.literal("")),
    bankAccountNumber: z.string().optional().or(z.literal("")),
    bankIfscCode: z.string().optional().or(z.literal("")),
    bankName: z.string().optional().or(z.literal("")),
    bankBranch: z.string().optional().or(z.literal("")),
    bankMicrNumber: z.string().optional().or(z.literal("")),
    customFields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null(), z.undefined()])).optional(),
});

type AdmissionFormValues = z.infer<typeof admissionSchema>;

export interface AdmissionCustomField {
    name: string;
    label: string;
    type: string;
    required?: boolean;
    options?: string[];
}

export interface AdmissionFormConfig {
    customFields?: AdmissionCustomField[];
}

// ─── Props ────────────────────────────────────────────────────────────────────
export interface SharedAdmissionFormProps {
    isEdit: boolean;
    editTarget?: Student | null;
    isPublic?: boolean;
    initialClassroomId?: string;
    formConfig?: AdmissionFormConfig;
    onCancel?: () => void;
    onSubmitSuccess: (data: FormData) => Promise<void>;
    renderCustomFooter?: (props: { isSubmitting: boolean, form: UseFormReturn<AdmissionFormValues> }) => React.ReactNode;
}

// ─── Photo upload sub-component ───────────────────────────────────────────────
interface PhotoPickerProps {
    currentUrl: string | null;
    file: File | null;
    onFile: (f: File | null) => void;
    error: string | null;
}

function PhotoPicker({ currentUrl, file, onFile, error }: PhotoPickerProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const previewUrl = file ? URL.createObjectURL(file) : (currentUrl ? `${API_BASE}${currentUrl}` : null);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (!ALLOWED_TYPES.includes(f.type)) {
            toast.error("Only JPEG or PNG images are accepted");
            return;
        }
        if (f.size > MAX_PHOTO_BYTES) {
            toast.error("Photo must be under 1 MB");
            return;
        }
        onFile(f);
    };

    return (
        <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Profile Photo <span className="normal-case font-normal">(JPEG/PNG · max 1 MB)</span>
            </p>
            <div className="flex items-center gap-4">
                {/* Preview circle */}
                <div className="h-16 w-16 rounded-full shrink-0 border-2 border-purple-200 dark:border-purple-500/30
                                bg-purple-600/5 dark:bg-purple-500/10 overflow-hidden flex items-center justify-center">
                    {previewUrl
                        ? <img src={previewUrl} alt="Preview" className="h-full w-full object-cover" />
                        : <ImageIcon className="h-7 w-7 text-purple-400/50" />
                    }
                </div>
                <div className="flex flex-col gap-1.5">
                    <Button
                        type="button" variant="outline" size="sm"
                        onClick={() => inputRef.current?.click()}
                        className="gap-2 h-8 text-xs font-semibold rounded-lg border-primary/30 text-primary hover:bg-primary/5"
                    >
                        <UploadCloud className="h-3.5 w-3.5" />
                        {file ? "Change Photo" : "Upload Photo"}
                    </Button>
                    {file && (
                        <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px] font-mono border-border/60 bg-muted/60 max-w-[160px] truncate">
                                {file.name}
                            </Badge>
                            <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove photo" onClick={() => { onFile(null); if (inputRef.current) inputRef.current.value = ""; }}
                                className="h-5 w-5 text-destructive/70 hover:text-destructive hover:bg-destructive/10">
                                <X className="h-3 w-3" />
                            </Button>
                        </div>
                    )}
                </div>
            </div>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={handleChange} />
            {error && <p className="text-[11px] text-destructive font-medium">{error}</p>}
        </div>
    );
}

// ─── Document picker sub-component ──────────────────────────────────────────────
interface DocumentPickerProps {
    label: string;
    currentUrl: string | null;
    file: File | null;
    onFile: (f: File | null) => void;
}

function DocumentPicker({ label, currentUrl, file, onFile }: DocumentPickerProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (f.size > 5 * 1024 * 1024) {
            toast.error("Document must be under 5 MB");
            return;
        }
        onFile(f);
    };
    return (
        <div className="flex flex-col gap-1.5 p-3 rounded-xl border border-border/60 bg-muted/20">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
            <div className="flex items-center gap-2">
                <Button
                    type="button" variant="outline" size="sm"
                    onClick={() => inputRef.current?.click()}
                    className="h-8 text-xs font-semibold rounded-lg text-purple-700 dark:text-purple-400 bg-background"
                >
                    <UploadCloud className="h-3.5 w-3.5 mr-2" />
                    {file ? "Change File" : currentUrl ? "Update File" : "Upload"}
                </Button>
                {file ? (
                    <Badge variant="outline" className="text-[10px] font-mono truncate max-w-[120px] bg-background">{file.name}</Badge>
                ) : currentUrl ? (
                    <Badge variant="outline" className="text-[10px] text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30">Uploaded</Badge>
                ) : null}
                {file && (
                    <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove file" onClick={() => { onFile(null); if (inputRef.current) inputRef.current.value = ""; }}
                        className="h-5 w-5 text-destructive/70 hover:text-destructive hover:bg-destructive/10">
                        <X className="h-3 w-3" />
                    </Button>
                )}
            </div>
            <input ref={inputRef} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={handleChange} />
        </div>
    );
}

// ─── Main form component ────────────────────────────────────────────────────
export function SharedAdmissionForm(props: SharedAdmissionFormProps) {
    return <SharedAdmissionFormInner key={props.editTarget?.id ?? "new"} {...props} />;
}

function SharedAdmissionFormInner({
    isEdit, editTarget, isPublic, initialClassroomId, formConfig, onCancel, onSubmitSuccess, renderCustomFooter
}: SharedAdmissionFormProps) {
    const [showPassword, setShowPassword] = useState(false);
    const [activeTab, setActiveTab] = useState<TabKey>("account");
    const [photoFile, setPhotoFile] = useState<File | null>(null);
    const [tcFile, setTcFile] = useState<File | null>(null);
    const [birthCertFile, setBirthCertFile] = useState<File | null>(null);
    const [idProofFile, setIdProofFile] = useState<File | null>(null);
    const [isDobOpen, setIsDobOpen] = useState(false);

    const form = useForm<AdmissionFormValues>({
        resolver: zodResolver(admissionSchema),
        mode: "onTouched",
        defaultValues: buildDefaults(editTarget),
    });

    // Fetch active classrooms for the selector
    const { data: classrooms = [] } = useQuery<Classroom[]>({
        queryKey: ["classrooms-active"],
        queryFn: async () => {
            const { data } = await api.get("/classrooms?status=ACTIVE&limit=100");
            return data.data.classrooms as Classroom[];
        },
        enabled: !isPublic,
        staleTime: 120_000,
    });

    // "Same address" sync
    const [
        sameAddress,
        permAddress,
        watchedGender,
        watchedReligion,
        watchedCaste,
        watchedClassroomId,
        watchedAdmissionNumber,
        watchedStatus,
        watchedGuardianRelationship,
        watchedBloodGroup,
        watchedTransportationMode,
        watchedFeeQuota,
        watchedCustomFields,
    ] = useWatch({
        control: form.control,
        name: [
            "sameAddress",
            "permanentAddress",
            "gender",
            "religion",
            "caste",
            "classroomId",
            "admissionNumber",
            "status",
            "guardianRelationship",
            "bloodGroup",
            "transportationMode",
            "feeQuota",
            "customFields",
        ],
    });
    useEffect(() => {
        if (sameAddress) form.setValue("currentAddress", permAddress ?? "");
    }, [sameAddress, permAddress, form]);

    const fieldsByTab: Record<TabKey, FieldPath<AdmissionFormValues>[]> = {
        account: ["firstName", "lastName", "email", "password", "gender", "religion", "caste", "motherTongue", "status"],
        academic: ["dateOfBirth", "admissionNumber", "rollNumber", "classroomId", "previousSchoolDetails"],
        guardian: ["guardianName", "guardianRelationship", "guardianPhone", "guardianEmail", "permanentAddress", "currentAddress", "sameAddress"],
        logistics: ["governmentId", "bloodGroup", "transportationMode", "feeQuota", "medicalNotes", "bankAccountNumber", "bankIfscCode", "bankName", "bankBranch", "bankMicrNumber"],
    };

    const handleNext = async () => {
        const fields = fieldsByTab[activeTab];
        const isValid = await form.trigger(fields);

        if (activeTab === "account" && !isEdit && !isPublic) {
            const pwd = form.getValues("password");
            if (!pwd || pwd.length < 8) {
                form.setError("password", { message: "Min. 8 characters" });
                return;
            }
        }

        if (isValid) {
            const idx = TAB_ORDER.indexOf(activeTab);
            if (idx < TAB_ORDER.length - 1) {
                setActiveTab(TAB_ORDER[idx + 1]);
            }
        }
    };

    const handlePrev = () => {
        const idx = TAB_ORDER.indexOf(activeTab);
        if (idx > 0) {
            setActiveTab(TAB_ORDER[idx - 1]);
        }
    };

    const onSubmit = async (values: AdmissionFormValues) => {
        // Client-side photo guard
        if (!isEdit && !photoFile) {
            // Photo is optional — allowed to proceed
        }

        try {
            // Build multipart FormData
            const fd = new FormData();

            // Append files if present
            if (photoFile) fd.append("profilePhoto", photoFile);
            if (tcFile) fd.append("transferCertificate", tcFile);
            if (birthCertFile) fd.append("birthCertificate", birthCertFile);
            if (idProofFile) fd.append("nationalIdProof", idProofFile);

            // Helper: append only defined, non-empty values
            const app = (key: string, val: string | undefined) => {
                if (val !== undefined && val !== "") fd.append(key, val);
            };

            fd.append("firstName", values.firstName);
            fd.append("lastName", values.lastName);
            fd.append("email", values.email);

            if (!isEdit && !isPublic) {
                if (!values.password || values.password.length < 8) {
                    form.setError("password", { message: "Min. 8 characters" });
                    setActiveTab("account");
                    return;
                }
                fd.append("password", values.password!);
            }

            app("gender", values.gender);
            app("religion", values.religion);
            app("caste", values.caste);
            app("motherTongue", values.motherTongue);
            app("rollNumber", values.rollNumber);
            if (isEdit) {
                app("admissionNumber", values.admissionNumber);
            }
            app("classroomId", values.classroomId || initialClassroomId);
            app("previousSchoolDetails", values.previousSchoolDetails);
            app("dateOfBirth", values.dateOfBirth);
            app("status", values.status ?? (isEdit ? undefined : "ACTIVE"));
            app("guardianName", values.guardianName);
            app("guardianRelationship", values.guardianRelationship);
            app("guardianPhone", values.guardianPhone);
            app("guardianEmail", values.guardianEmail);
            app("permanentAddress", values.permanentAddress);
            app("currentAddress", values.currentAddress);
            app("governmentId", values.governmentId);
            app("bloodGroup", values.bloodGroup);
            app("transportationMode", values.transportationMode);
            app("feeQuota", values.feeQuota ?? (isEdit ? undefined : "REGULAR"));
            app("medicalNotes", values.medicalNotes);
            app("bankAccountNumber", values.bankAccountNumber);
            app("bankIfscCode", values.bankIfscCode);
            app("bankName", values.bankName);
            app("bankBranch", values.bankBranch);
            app("bankMicrNumber", values.bankMicrNumber);

            // Validate and append custom fields
            if (formConfig?.customFields) {
                let hasError = false;
                const customFieldsVal = form.getValues("customFields") || {};
                
                for (const cf of formConfig.customFields) {
                    const val = customFieldsVal[cf.name];
                    if (cf.required && (val === undefined || val === null || val === "")) {
                        form.setError(`customFields.${cf.name}` as FieldPath<AdmissionFormValues>, { message: "This field is required" });
                        hasError = true;
                    }
                }
                
                if (hasError) {
                    setActiveTab("logistics");
                    return;
                }
                
                fd.append("customFieldResponses", JSON.stringify(customFieldsVal));
            }

            await onSubmitSuccess(fd);
        } catch (err: unknown) {
            toast.error(getApiErrorMessage(err, "Operation failed"));
        }
    };

    const onFormError = (errors: FieldErrors<AdmissionFormValues>) => {
        const errorFields = Object.keys(errors);
        if (errorFields.length > 0) {
            const firstErrorField = errorFields[0] as FieldPath<AdmissionFormValues>;

            let tabToActivate: TabKey = "logistics"; // default for customFields or unknown fields

            for (const tab of TAB_ORDER) {
                if (fieldsByTab[tab]?.includes(firstErrorField)) {
                    tabToActivate = tab;
                    break;
                }
            }

            setActiveTab(tabToActivate);
            toast.error(`Please fix the errors in the ${TAB_LABELS[tabToActivate]} section.`);
        }
    };

    return (
        <div className="flex flex-col h-full flex-1 min-h-0 bg-background">
            <Form {...form}>
                    <form id="admission-form" onSubmit={form.handleSubmit(onSubmit, onFormError)}
                        className="flex flex-col flex-1 overflow-hidden">
                        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)}
                            className="flex flex-col flex-1 overflow-hidden">
                            <div className="mx-6 mt-6 mb-2 flex items-center justify-between border border-border/80 p-4 rounded-2xl bg-muted/30 shrink-0">
                                {TAB_ORDER.map((tab, idx) => {
                                    const isActive = tab === activeTab;
                                    const isCompleted = TAB_ORDER.indexOf(activeTab) > idx;
                                    return (
                                        <div key={tab} 
                                            className="flex items-center flex-1 last:flex-initial cursor-pointer"
                                            onClick={() => setActiveTab(tab)}
                                        >
                                            <div className="flex items-center gap-2">
                                                <div className={`h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-all duration-200
                                                    ${isCompleted
                                                        ? "bg-primary text-primary-foreground"
                                                        : isActive
                                                            ? "bg-primary text-primary-foreground ring-4 ring-primary/15"
                                                            : "bg-muted text-muted-foreground"
                                                    }`}
                                                >
                                                    {isCompleted ? "✓" : idx + 1}
                                                </div>
                                                <span className={`text-xs font-semibold transition-colors duration-200
                                                    ${isActive ? "text-primary font-bold" : "text-muted-foreground"}
                                                `}>
                                                    {TAB_LABELS[tab]}
                                                </span>
                                            </div>
                                            {idx < TAB_ORDER.length - 1 && (
                                                <div className={`flex-1 h-[2px] mx-4 rounded transition-colors duration-200
                                                    ${isCompleted ? "bg-primary" : "bg-border"}
                                                `} />
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            <ScrollArea className="flex-1 min-h-0 w-full">
                                <div className="px-6 py-5">
                                    {/* ── TAB 1: Account ── */}
                                    <TabsContent value="account" className="mt-0 space-y-4">
                                        <p className={sectionHd}>Identity & Login</p>
                                        <PhotoPicker
                                            currentUrl={editTarget?.profilePhotoUrl ?? null}
                                            file={photoFile}
                                            onFile={setPhotoFile}
                                            error={null}
                                        />
                                        <div className="grid grid-cols-2 gap-3">
                                            <FField control={form.control} name="firstName" label="First Name *">
                                                <Input placeholder="e.g. Ananya" className={inputCls} />
                                            </FField>
                                            <FField control={form.control} name="lastName" label="Last Name *">
                                                <Input placeholder="e.g. Sharma" className={inputCls} />
                                            </FField>
                                        </div>
                                        <FField control={form.control} name="email" label="Email Address *">
                                            <Input type="email" placeholder="student@school.edu" className={inputCls} />
                                        </FField>
                                        {!isEdit && !isPublic && (
                                            <FField control={form.control} name="password" label="Login Password *">
                                                <div className="relative">
                                                    <Input type={showPassword ? "text" : "password"}
                                                        placeholder="Min. 8 characters"
                                                        className={`${inputCls} pr-10`} />
                                                    <Button type="button" variant="ghost" size="icon-xs"
                                                        aria-label={showPassword ? "Hide password" : "Show password"}
                                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground hover:bg-transparent"
                                                        onClick={() => setShowPassword(v => !v)}>
                                                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                                    </Button>
                                                </div>
                                            </FField>
                                        )}
                                        <FField control={form.control} name="gender" label="Gender *">
                                            <Select onValueChange={v => form.setValue("gender", v)} value={watchedGender ?? ""}>
                                                <SelectTrigger className={inputCls}><SelectValue placeholder="Select…" /></SelectTrigger>
                                                <SelectContent>
                                                    {["Male", "Female", "Other", "Prefer not to say"].map(g => (
                                                        <SelectItem key={g} value={g}>{g}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </FField>
                                        <div className="grid grid-cols-2 gap-3">
                                            <FField control={form.control} name="religion" label="Religion">
                                                <Select onValueChange={v => form.setValue("religion", v)} value={watchedReligion ?? ""}>
                                                    <SelectTrigger className={inputCls}><SelectValue placeholder="Select…" /></SelectTrigger>
                                                    <SelectContent>
                                                        {["Hindu", "Muslim", "Christian", "Sikh", "Jain", "Buddhist", "Other"].map(r => (
                                                            <SelectItem key={r} value={r}>{r}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </FField>
                                            <FField control={form.control} name="caste" label="Caste / Category">
                                                <Select onValueChange={v => form.setValue("caste", v)} value={watchedCaste ?? ""}>
                                                    <SelectTrigger className={inputCls}><SelectValue placeholder="Select…" /></SelectTrigger>
                                                    <SelectContent>
                                                        {["General", "OBC", "SC", "ST", "EWS", "Other"].map(c => (
                                                            <SelectItem key={c} value={c}>{c}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </FField>
                                        </div>
                                        <FField control={form.control} name="motherTongue" label="Mother Tongue">
                                            <Input placeholder="e.g. Hindi, English…" className={inputCls} />
                                        </FField>
                                    </TabsContent>

                                    <TabsContent value="academic" className="mt-0 space-y-4">
                                        <p className={sectionHd}>Academic Placement</p>
                                        {!isPublic && (
                                            <>
                                                <FField control={form.control} name="classroomId" label="Assign to Classroom (optional)">
                                                    <Select onValueChange={v => form.setValue("classroomId", v === "__none__" ? "" : v)}
                                                        value={watchedClassroomId || "__none__"}>
                                                    <SelectTrigger className={inputCls}><SelectValue placeholder="No classroom" /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="__none__">— No classroom</SelectItem>
                                                        {classrooms.map(c => (
                                                            <SelectItem key={c.id} value={c.id}>
                                                                {c.name} – {c.section} · {c.academicYear}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </FField>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                                                <div>
                                                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                                                        Admission Number
                                                    </label>
                                                    {isEdit ? (
                                                        <Input
                                                            disabled
                                                            value={watchedAdmissionNumber || "Auto-assigned"}
                                                            className={`${inputCls} bg-muted/50 cursor-not-allowed font-mono text-xs`}
                                                        />
                                                    ) : (
                                                        <div className="flex items-center h-9 px-3 rounded-md border border-dashed border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                                                            <Sparkles className="h-3.5 w-3.5 mr-2 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                                            Auto-generated by ERP upon enrolment
                                                        </div>
                                                    )}
                                                </div>
                                                <FField control={form.control} name="rollNumber" label="Roll Number in Class (Optional)">
                                                    <Input placeholder="e.g. 101" className={inputCls} />
                                                </FField>
                                            </div>
                                        </>
                                    )}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        <FormField
                                            control={form.control}
                                            name="dateOfBirth"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Date of Birth *</FormLabel>
                                                    <Popover modal={true} open={isDobOpen} onOpenChange={setIsDobOpen}>
                                                        <PopoverTrigger asChild>
                                                            <FormControl>
                                                                <Button
                                                                    type="button"
                                                                    variant={"outline"}
                                                                    className={cn(
                                                                        "w-full h-9 rounded-lg bg-muted/50 border border-border/60 justify-start text-left font-normal focus-visible:ring-1 focus-visible:ring-ring",
                                                                        !field.value && "text-muted-foreground"
                                                                    )}
                                                                >
                                                                    {field.value ? format(new Date(field.value), "PPP") : <span>Pick a date</span>}
                                                                    <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                                                </Button>
                                                            </FormControl>
                                                        </PopoverTrigger>
                                                        <PopoverContent className="w-auto p-0" align="start">
                                                            <Calendar
                                                                mode="single"
                                                                selected={field.value ? new Date(field.value) : undefined}
                                                                onSelect={(date) => {
                                                                    if (date) {
                                                                        field.onChange(format(date, "yyyy-MM-dd"));
                                                                        setIsDobOpen(false);
                                                                    }
                                                                }}
                                                                disabled={(date) => date > new Date() || date < new Date("1900-01-01")}
                                                            />
                                                        </PopoverContent>
                                                    </Popover>
                                                    <FormMessage className="text-[11px]" />
                                                </FormItem>
                                            )}
                                        />
                                    </div>
                                    <FField control={form.control} name="previousSchoolDetails" label="Previous School Details">
                                        <Textarea placeholder="School name, class completed, transfer reason…"
                                            className="bg-muted/50 border border-border/60 focus-visible:ring-1 focus-visible:ring-ring rounded-lg resize-none min-h-[80px]" />
                                    </FField>
                                    {!isPublic && (
                                        <FField control={form.control} name="status" label="Student Status">
                                            <Select onValueChange={v => form.setValue("status", v as NonNullable<AdmissionFormValues["status"]>)} value={watchedStatus ?? "ACTIVE"}>
                                                <SelectTrigger className={inputCls}><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    {["ACTIVE", "SUSPENDED", "GRADUATED", "TRANSFERRED"].map(s => (
                                                        <SelectItem key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </FField>
                                    )}
                                </TabsContent>

                                {/* ── TAB 3: Guardian ── */}
                                <TabsContent value="guardian" className="mt-0 space-y-4">
                                    <p className={sectionHd}>Guardian / Parent Contact</p>
                                    <div className="grid grid-cols-2 gap-3">
                                        <FField control={form.control} name="guardianName" label="Guardian Name *">
                                            <Input placeholder="e.g. Rajesh Sharma" className={inputCls} />
                                        </FField>
                                        <FField control={form.control} name="guardianRelationship" label="Relationship *">
                                            <Select onValueChange={v => form.setValue("guardianRelationship", v)} value={watchedGuardianRelationship ?? ""}>
                                                <SelectTrigger className={inputCls}><SelectValue placeholder="Select…" /></SelectTrigger>
                                                <SelectContent>
                                                    {["Father", "Mother", "Guardian", "Sibling", "Other"].map(r => (
                                                        <SelectItem key={r} value={r}>{r}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </FField>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <FField control={form.control} name="guardianPhone" label="Phone Number *">
                                            <Input placeholder="+91 98765 43210" className={inputCls} />
                                        </FField>
                                        <FField control={form.control} name="guardianEmail" label="Guardian Email">
                                            <Input type="email" placeholder="guardian@email.com" className={inputCls} />
                                        </FField>
                                    </div>
                                    <FField control={form.control} name="permanentAddress" label="Permanent Address *">
                                        <Textarea placeholder="Full permanent address (min 5 characters)…"
                                            className="bg-muted/50 border border-border/60 focus-visible:ring-1 focus-visible:ring-ring rounded-lg resize-none min-h-[70px]" />
                                    </FField>
                                    <FormField control={form.control} name="sameAddress"
                                        render={({ field }) => (
                                            <FormItem className="flex items-center gap-2 space-y-0">
                                                <FormControl>
                                                    <Checkbox checked={field.value ?? false} onCheckedChange={field.onChange} />
                                                </FormControl>
                                                <FormLabel className="text-xs font-semibold text-muted-foreground cursor-pointer">
                                                    Current address same as permanent
                                                </FormLabel>
                                            </FormItem>
                                        )}
                                    />
                                    <FField control={form.control} name="currentAddress" label="Current Address">
                                        <Textarea placeholder="Current / correspondence address…" disabled={sameAddress ?? false}
                                            className="bg-muted/50 border border-border/60 focus-visible:ring-1 focus-visible:ring-ring rounded-lg resize-none min-h-[70px] disabled:opacity-60" />
                                    </FField>
                                </TabsContent>

                                {/* ── TAB 4: Logistics ── */}
                                <TabsContent value="logistics" className="mt-0 space-y-4">
                                    <p className={sectionHd}>Identification & Compliance</p>
                                    <div className="grid grid-cols-2 gap-3">
                                        <FField control={form.control} name="governmentId" label="Government ID">
                                            <Input placeholder="Aadhaar / passport no." className={inputCls} />
                                        </FField>
                                        <FField control={form.control} name="bloodGroup" label="Blood Group">
                                            <Select onValueChange={v => form.setValue("bloodGroup", v)} value={watchedBloodGroup ?? ""}>
                                                <SelectTrigger className={inputCls}><SelectValue placeholder="Select…" /></SelectTrigger>
                                                <SelectContent>
                                                    {["A+", "A−", "B+", "B−", "AB+", "AB−", "O+", "O−"].map(bg => (
                                                        <SelectItem key={bg} value={bg}>{bg}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </FField>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <FField control={form.control} name="transportationMode" label="Transportation Mode">
                                            <Select onValueChange={v => form.setValue("transportationMode", v as NonNullable<AdmissionFormValues["transportationMode"]>)} value={watchedTransportationMode ?? ""}>
                                                <SelectTrigger className={inputCls}><SelectValue placeholder="Select…" /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="SCHOOL_BUS">School Bus</SelectItem>
                                                    <SelectItem value="PRIVATE_TRANSPORT">Private Transport</SelectItem>
                                                    <SelectItem value="WALKER">Walker</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </FField>
                                        <FField control={form.control} name="feeQuota" label="Fee Quota">
                                            <Select onValueChange={v => form.setValue("feeQuota", v as NonNullable<AdmissionFormValues["feeQuota"]>)} value={watchedFeeQuota ?? "REGULAR"}>
                                                <SelectTrigger className={inputCls}><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="REGULAR">Regular</SelectItem>
                                                    <SelectItem value="STAFF_CHILD">Staff Child</SelectItem>
                                                    <SelectItem value="SCHOLARSHIP_HALF">Scholarship (50%)</SelectItem>
                                                    <SelectItem value="SCHOLARSHIP_FULL">Scholarship (Full)</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </FField>
                                    </div>
                                    <FField control={form.control} name="medicalNotes" label="Medical Notes">
                                        <Textarea placeholder="Allergies, conditions, medications or special needs…"
                                            className="bg-muted/50 border border-border/60 focus-visible:ring-1 focus-visible:ring-ring rounded-lg resize-none min-h-[80px]" />
                                    </FField>

                                    <div className="pt-2">
                                        <p className={sectionHd}>Uploaded Documents</p>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                        <DocumentPicker 
                                            label="Transfer Certificate (TC)" 
                                            currentUrl={editTarget?.transferCertificateUrl ?? null} 
                                            file={tcFile} onFile={setTcFile} 
                                        />
                                        <DocumentPicker 
                                            label="Birth Certificate" 
                                            currentUrl={editTarget?.birthCertificateUrl ?? null} 
                                            file={birthCertFile} onFile={setBirthCertFile} 
                                        />
                                        <DocumentPicker 
                                            label="Aadhar / ID Proof" 
                                            currentUrl={editTarget?.nationalIdProofUrl ?? null} 
                                            file={idProofFile} onFile={setIdProofFile} 
                                        />
                                    </div>

                                    <div className="pt-2">
                                        <p className={sectionHd}>Bank & Disbursement Details (Optional)</p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <FField control={form.control} name="bankAccountNumber" label="Account Number">
                                            <Input placeholder="e.g. 1234567890" className={inputCls} />
                                        </FField>
                                        <FField control={form.control} name="bankIfscCode" label="IFSC Code">
                                            <Input placeholder="e.g. HDFC0001234" className={inputCls} />
                                        </FField>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <FField control={form.control} name="bankName" label="Bank Name">
                                            <Input placeholder="e.g. HDFC Bank" className={inputCls} />
                                        </FField>
                                        <FField control={form.control} name="bankBranch" label="Branch">
                                            <Input placeholder="e.g. MG Road, Bangalore" className={inputCls} />
                                        </FField>
                                    </div>
                                    <FField control={form.control} name="bankMicrNumber" label="MICR Number">
                                        <Input placeholder="e.g. 110002034" className={inputCls} />
                                    </FField>

                                    {formConfig?.customFields && formConfig.customFields.length > 0 && (
                                        <>
                                            <div className="pt-2">
                                                <p className={sectionHd}>Additional Information (Custom Fields)</p>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                {formConfig.customFields.map((field) => {
                                                    const fieldPath = `customFields.${field.name}` as FieldPath<AdmissionFormValues>;
                                                    const currentCustomVal = watchedCustomFields?.[field.name];
                                                    return (
                                                    <FField key={field.name} control={form.control} name={fieldPath} label={`${field.label} ${field.required ? '*' : ''}`}>
                                                        {field.type === 'textarea' ? (
                                                            <Textarea placeholder={field.label} className="bg-muted/50 border border-border/60 focus-visible:ring-1 focus-visible:ring-ring rounded-lg resize-none min-h-[80px]" />
                                                        ) : field.type === 'dropdown' ? (
                                                            <Select onValueChange={v => form.setValue(fieldPath, v)} value={typeof currentCustomVal === 'string' ? currentCustomVal : ""}>
                                                                <SelectTrigger className={inputCls}><SelectValue placeholder="Select…" /></SelectTrigger>
                                                                <SelectContent>
                                                                    {field.options?.map((opt) => (
                                                                        <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                                                    ))}
                                                                </SelectContent>
                                                            </Select>
                                                        ) : field.type === 'checkbox' ? (
                                                            <div className="flex items-center h-9">
                                                                <Checkbox 
                                                                    checked={Boolean(currentCustomVal)}
                                                                    onCheckedChange={(c) => form.setValue(fieldPath, Boolean(c))}
                                                                />
                                                            </div>
                                                        ) : (
                                                            <Input type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'email' ? 'email' : 'text'} placeholder={field.label} className={inputCls} />
                                                        )}
                                                    </FField>
                                                    );
                                                })}
                                            </div>
                                        </>
                                    )}
                                </TabsContent>
                                </div>
                            </ScrollArea>

                            {/* Footer */}
                            <div className="px-6 py-4 bg-muted/40 dark:bg-purple-950/10 border-t border-border
                                            flex justify-between items-center gap-3 shrink-0">
                                <TabNavButtons active={activeTab} onNext={handleNext} onPrev={handlePrev} />
                                <div className="flex gap-2">
                                    {onCancel && (
                                        <Button type="button" variant="outline"
                                            className="border-border/80 bg-background hover:bg-muted font-medium rounded-xl"
                                            onClick={onCancel}>Cancel</Button>
                                    )}
                                    {activeTab === "logistics" && (
                                        renderCustomFooter 
                                            ? renderCustomFooter({ isSubmitting: form.formState.isSubmitting, form })
                                            : (
                                                <Button type="submit" form="admission-form"
                                                    className="gap-2 h-10 px-6 bg-purple-700 hover:bg-purple-800 dark:bg-purple-600
                                                               dark:hover:bg-purple-500 text-white rounded-xl font-semibold shadow-md">
                                                    {form.formState.isSubmitting
                                                        ? <Loader2 className="h-4 w-4 animate-spin" />
                                                        : isEdit ? "Save Changes" : "Enroll Student"}
                                                </Button>
                                            )
                                    )}
                                </div>
                            </div>
                        </Tabs>
                    </form>
            </Form>
        </div>
    );
}

// ─── Helper components ────────────────────────────────────────────────────────
function TabNavButtons({
    active,
    onNext,
    onPrev,
}: {
    active: string;
    onNext: () => void;
    onPrev: () => void;
}) {
    const idx = TAB_ORDER.indexOf(active as typeof TAB_ORDER[number]);
    const prev = TAB_ORDER[idx - 1];
    const next = TAB_ORDER[idx + 1];
    return (
        <div className="flex gap-2">
            {prev && (
                <Button type="button" variant="outline" size="sm"
                    className="h-9 rounded-xl border-border/80 font-medium text-xs"
                    onClick={onPrev}>
                    ← {TAB_LABELS[prev]}
                </Button>
            )}
            {next && (
                <Button type="button" variant="outline" size="sm"
                    className="h-9 rounded-xl border-primary/30 text-primary font-semibold text-xs hover:bg-primary/5"
                    onClick={onNext}>
                    {TAB_LABELS[next]} →
                </Button>
            )}
        </div>
    );
}

function FField<T extends FieldValues>({
    control, name, label, children,
}: { control: Control<T>; name: FieldPath<T>; label: string; children: React.ReactElement }) {
    return (
        <FormField control={control} name={name} render={({ field }) => (
            <FormItem>
                <FormLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {label}
                </FormLabel>
                <FormControl>
                    {(() => {
                        const child = children as React.ReactElement<Record<string, unknown>>;
                        return { ...child, props: { ...child.props, ...field } } as React.ReactElement;
                    })()}
                </FormControl>
                <FormMessage className="text-[11px]" />
            </FormItem>
        )} />
    );
}

function buildDefaults(s: Student | null | undefined): AdmissionFormValues {
    if (!s) return {
        firstName: "", lastName: "", email: "", password: "", gender: "",
        religion: "", caste: "", motherTongue: "",
        rollNumber: "", classroomId: "",
        dateOfBirth: "", previousSchoolDetails: "", status: "ACTIVE",
        guardianName: "", guardianRelationship: "", guardianPhone: "", guardianEmail: "",
        permanentAddress: "", currentAddress: "", sameAddress: false,
        governmentId: "", bloodGroup: "", transportationMode: "WALKER",
        feeQuota: "REGULAR", medicalNotes: "",
        bankAccountNumber: "", bankIfscCode: "", bankName: "", bankBranch: "", bankMicrNumber: "",
        customFields: {},
    };
    const currentClassroomId = s.classroomEnrollments?.[0]?.classroomId ?? "";
    const currentRollNumber = s.classroomEnrollments?.[0]?.rollNumber ?? "";
    return {
        firstName: s.account.firstName,
        lastName: s.account.lastName,
        email: s.account.email,
        password: "",
        gender: s.gender ?? "",
        religion: s.religion ?? "",
        caste: s.caste ?? "",
        motherTongue: s.motherTongue ?? "",
        admissionNumber: s.admissionNumber || "",
        rollNumber: currentRollNumber,
        classroomId: currentClassroomId,
        dateOfBirth: s.dateOfBirth ?? "",
        previousSchoolDetails: s.previousSchoolDetails ?? "",
        status: s.status,
        guardianName: s.guardianName ?? "",
        guardianRelationship: s.guardianRelationship ?? "",
        guardianPhone: s.guardianPhone ?? "",
        guardianEmail: s.guardianEmail ?? "",
        permanentAddress: s.permanentAddress ?? "",
        currentAddress: s.currentAddress ?? "",
        sameAddress: false,
        governmentId: s.governmentId ?? "",
        bloodGroup: s.bloodGroup ?? "",
        transportationMode: s.transportationMode ?? "WALKER",
        feeQuota: s.feeQuota ?? "REGULAR",
        medicalNotes: s.medicalNotes ?? "",
        bankAccountNumber: s.bankAccountNumber ?? "",
        bankIfscCode: s.bankIfscCode ?? "",
        bankName: s.bankName ?? "",
        bankBranch: s.bankBranch ?? "",
        bankMicrNumber: s.bankMicrNumber ?? "",
        customFields: s.customFieldResponses || {},
    };
}
