import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errorUtils";
import type { Teacher, Pagination } from "@/types/erp";
import type { DocumentTemplateItem } from "@/features/school-config/api/documentTemplateApi";
import { usePermissions } from "@/store/hooks";
import { useSessionMode } from "@/hooks/useSessionMode";
import PermissionGate from "@/components/auth/PermissionGate";

// Reusable Components
import { DataTable, type Column } from "@/components/common/DataTable";
import { PageHeader } from "@/components/common/PageHeader";
import { TeacherForm, type TeacherFormValues } from "@/components/teachers/TeacherForm";

// UI Components
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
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

import {
    Plus,
    Search,
    Trash2,
    Eye,
    Edit2,
    BookOpen,
    RefreshCw,
    Loader2,
    Activity,
    Users,
    CreditCard
} from "lucide-react";
import { toast } from "sonner";
import AccessDenied from "@/components/auth/AccessDenied";
import { motion } from "framer-motion";
import { TeacherWorkloadMatrix } from "@/features/teachers/components/TeacherWorkloadMatrix";
import { BulkIdCardPrintDialog } from "@/features/school-config/components/templates/BulkIdCardPrintDialog";
import { useGenerateTeacherCards, type TeacherCardItem } from "@/features/school-config/api/idCardApi";
import { useDebounce } from "@/hooks/use-debounce";
import { BulkImportDialog } from "@/features/import/components/BulkImportDialog";
import { Upload } from "lucide-react";

import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

const fetchTeachers = async (page: number, search: string, status: string, employmentType: string) => {
    const params = new URLSearchParams({ page: String(page), limit: "15" });
    if (search) params.set("search", search);
    if (status && status !== "all") params.set("status", status);
    if (employmentType && employmentType !== "all") params.set("employmentType", employmentType);
    const { data } = await api.get(`/teachers?${params}`);
    return data.data as { teachers: Teacher[]; pagination: Pagination };
};

export default function TeachersPage() {
    const { can } = usePermissions();
    const { isReadOnly } = useSessionMode();
    const navigate = useNavigate();
    const qc = useQueryClient();

    const [activeTab, setActiveTab] = useState<"directory" | "workload">("directory");
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const debouncedSearch = useDebounce(search, 300);
    const [statusFilter, setStatusFilter] = useState("all");
    const [employmentTypeFilter, setEmploymentTypeFilter] = useState("all");
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [bulkImportOpen, setBulkImportOpen] = useState(false);
    const [teacherToEdit, setTeacherToEdit] = useState<Teacher | null>(null);
    const [teacherToDelete, setTeacherToDelete] = useState<string | null>(null);

    // ID Card Generation States
    const [idCardDialogOpen, setIdCardDialogOpen] = useState(false);
    const [generatedIdCardPayload, setGeneratedIdCardPayload] = useState<{
        template: DocumentTemplateItem | null;
        cards: TeacherCardItem[];
    }>({ template: null, cards: [] });

    const generateTeacherCardsMutation = useGenerateTeacherCards();

    const handleGenerateTeacherCards = async (targetTeacherId?: string) => {
        try {
            toast.loading(targetTeacherId ? "Generating Faculty ID Card..." : "Generating All Faculty ID Cards...", { id: "tch-id-gen" });
            const payload = targetTeacherId
                ? { teacherIds: [targetTeacherId] }
                : { teacherIds: teachersList.map((t: Teacher) => t.id) };

            const res = await generateTeacherCardsMutation.mutateAsync(payload);
            setGeneratedIdCardPayload({
                template: res.template,
                cards: res.cards as TeacherCardItem[]
            });
            setIdCardDialogOpen(true);
            toast.success(`Loaded ${res.total} Faculty ID Card${res.total > 1 ? "s" : ""}!`, { id: "tch-id-gen" });
        } catch (err: unknown) {
            toast.error(getApiErrorMessage(err, "Failed to generate faculty ID cards"), { id: "tch-id-gen" });
        }
    };

    const { data, isLoading, isFetching, refetch } = useQuery({
        queryKey: ["teachers", page, debouncedSearch, statusFilter, employmentTypeFilter],
        queryFn: () => fetchTeachers(page, debouncedSearch, statusFilter, employmentTypeFilter),
        enabled: can("teachers", "read"),
        staleTime: 60_000,
    });

    const updateTeacher = useMutation({
        mutationFn: async ({ id, values, subjects, photoFile }: { id: string; values: TeacherFormValues; subjects: string[]; photoFile?: File }) => {
            const formData = new FormData();
            Object.entries(values).forEach(([key, val]) => {
                if (val !== undefined && val !== null && val !== '') {
                    formData.append(key, String(val));
                }
            });
            formData.append("subjects", JSON.stringify(subjects));
            if (photoFile) {
                formData.append("profilePhoto", photoFile);
            }
            return api.put(`/teachers/${id}`, formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });
        },
        onSuccess: () => {
            toast.success("Teacher profile updated successfully");
            setTeacherToEdit(null);
            qc.invalidateQueries({ queryKey: ["teachers"] });
        },
        onError: (err: unknown) => {
            toast.error(getApiErrorMessage(err, "Failed to update teacher profile"));
        }
    });

    const createTeacher = useMutation({
        mutationFn: async (params: { values: TeacherFormValues; subjects: string[]; photoFile?: File }) => {
            const formData = new FormData();
            const { values, subjects, photoFile } = params;

            Object.entries(values).forEach(([key, val]) => {
                if (val !== undefined && val !== null && val !== '') {
                    formData.append(key, String(val));
                }
            });

            formData.append("subjects", JSON.stringify(subjects));

            if (photoFile) {
                formData.append("profilePhoto", photoFile);
            }

            return api.post("/teachers", formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });
        },
        onSuccess: () => {
            toast.success("Teacher profile created successfully with welcome credentials");
            setIsCreateOpen(false);
            qc.invalidateQueries({ queryKey: ["teachers"] });
        },
        onError: (err: unknown) => {
            toast.error(getApiErrorMessage(err, "Failed to create teacher profile"));
        },
    });


    const deleteTeacher = useMutation({
        mutationFn: (id: string) => api.delete(`/teachers/${id}`),
        onSuccess: () => {
            toast.success("Teacher profile deleted successfully");
            setTeacherToDelete(null);
            qc.invalidateQueries({ queryKey: ["teachers"] });
        },
        onError: (err: unknown) => {
            toast.error(getApiErrorMessage(err, "Failed to delete teacher profile"));
        },
    });

    if (!can("teachers", "read")) return <AccessDenied />;

    const teachersList = data?.teachers ?? [];
    const pagination = data?.pagination ?? { total: 0, page: 1, limit: 15, pages: 1 };

    const columns: Column<Teacher>[] = [
        {
            header: "Teacher Profile",
            cell: (teacher) => (
                <div
                    className="flex items-center gap-3 cursor-pointer"
                    onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/dashboard/teachers/${teacher.id}`);
                    }}
                >
                    <Avatar className="h-9 w-9 border border-primary/20 shadow-xs shrink-0">
                        <AvatarFallback className="bg-primary/10 text-primary text-xs font-bold">
                            {teacher.account.firstName[0]?.toUpperCase()}{teacher.account.lastName[0]?.toUpperCase()}
                        </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                        <p className="font-semibold text-sm tracking-tight text-foreground hover:text-primary transition-colors truncate">
                            {teacher.account.firstName} {teacher.account.lastName}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">{teacher.account.email}</p>
                    </div>
                </div>
            ),
        },
        {
            header: "Teacher ID",
            cell: (teacher) => <span className="font-mono text-xs text-muted-foreground">{teacher.teacherId}</span>,
            mobileHide: true,
        },
        {
            header: "Designation",
            cell: (teacher) => (
                <span className="text-xs text-muted-foreground">
                    {teacher.designationName ?? teacher.designation ?? "—"}
                </span>
            ),
            mobileHide: true,
        },
        {
            header: "Subjects",
            cell: (teacher) => (
                <div className="flex flex-wrap gap-1">
                    {(teacher.subjects ?? []).slice(0, 3).map((s) => (
                        <Badge
                            key={s}
                            variant="secondary"
                            className="text-[10px] bg-primary/10 text-primary border border-primary/20 px-1.5 py-0 rounded-md"
                        >
                            {s}
                        </Badge>
                    ))}
                    {(teacher.subjects ?? []).length > 3 && (
                        <span className="text-[10px] text-muted-foreground">+{teacher.subjects.length - 3}</span>
                    )}
                </div>
            ),
        },
        {
            header: "Status",
            cell: (teacher) => (
                <Badge
                    variant="outline"
                    className={`font-semibold text-[11px] px-2.5 py-0.5 rounded-full ${
                        teacher.account.isActive
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                            : "bg-destructive/10 text-destructive border-destructive/20"
                    }`}
                >
                    {teacher.account.isActive ? "Active" : "Inactive"}
                </Badge>
            ),
        },
        {
            header: "Actions",
            className: "text-right",
            cell: (teacher) => (
                <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <Button
                        size="icon-xs"
                        variant="ghost"
                        className="h-8 w-8 text-muted-foreground hover:text-primary"
                        onClick={() => navigate(`/dashboard/teachers/${teacher.id}`)}
                    >
                        <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                        size="icon-xs"
                        variant="ghost"
                        className="h-8 w-8 text-muted-foreground hover:text-primary hover:bg-primary/10"
                        onClick={() => handleGenerateTeacherCards(teacher.id)}
                        title="Generate Faculty ID Card"
                    >
                        <CreditCard className="h-4 w-4 text-primary" />
                    </Button>
                    {!isReadOnly && (
                        <>
                            <PermissionGate resource="teachers" action="update">
                                <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    className="h-8 w-8 text-muted-foreground hover:text-purple-600 hover:bg-purple-500/10"
                                    onClick={() => setTeacherToEdit(teacher)}
                                    title="Edit Faculty"
                                >
                                    <Edit2 className="h-4 w-4" />
                                </Button>
                            </PermissionGate>
                            <PermissionGate resource="teachers" action="delete">
                                <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                    onClick={() => setTeacherToDelete(teacher.id)}
                                    title="Delete Faculty"
                                >
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </PermissionGate>
                        </>
                    )}
                </div>
            ),
        },
    ];

    const renderMobileCard = (teacher: Teacher) => (
        <div className="flex items-center justify-between gap-3">
            <div
                className="flex items-center gap-3 min-w-0 cursor-pointer"
                onClick={() => navigate(`/dashboard/teachers/${teacher.id}`)}
            >
                <Avatar className="h-10 w-10 border border-primary/20 shrink-0">
                    <AvatarFallback className="bg-primary/10 text-primary text-xs font-bold">
                        {teacher.account.firstName[0]?.toUpperCase()}{teacher.account.lastName[0]?.toUpperCase()}
                    </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                    <p className="font-bold text-sm text-foreground truncate">
                        {teacher.account.firstName} {teacher.account.lastName}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                        {teacher.designationName ?? teacher.designation ?? "Faculty"} • {teacher.teacherId}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                        <Badge
                            variant="outline"
                            className={`text-[10px] px-2 py-0.2 rounded-full ${
                                teacher.account.isActive
                                    ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                                    : "bg-destructive/10 text-destructive border-destructive/20"
                            }`}
                        >
                            {teacher.account.isActive ? "Active" : "Inactive"}
                        </Badge>
                    </div>
                </div>
            </div>

            <Button
                variant="ghost"
                size="icon-xs"
                className="h-8 w-8 shrink-0"
                onClick={() => navigate(`/dashboard/teachers/${teacher.id}`)}
            >
                <Eye className="h-4 w-4 text-muted-foreground" />
            </Button>
        </div>
    );

    return (
        <motion.div
            className="space-y-6 text-foreground"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
        >
            <PageHeader title="Teachers Management" description="Manage teaching staff, workload analytics, and institutional profiles.">
                <div className="flex items-center gap-1.5 bg-muted/60 dark:bg-muted/30 p-1 rounded-xl border border-border/80">
                    <Button
                        variant={activeTab === "directory" ? "default" : "ghost"}
                        size="sm"
                        className="h-8 px-3 rounded-lg text-xs font-bold gap-1.5"
                        onClick={() => setActiveTab("directory")}
                    >
                        <Users className="w-3.5 h-3.5" /> Directory
                    </Button>
                    <Button
                        variant={activeTab === "workload" ? "default" : "ghost"}
                        size="sm"
                        className="h-8 px-3 rounded-lg text-xs font-bold gap-1.5"
                        onClick={() => setActiveTab("workload")}
                    >
                        <Activity className="w-3.5 h-3.5" /> Workload Matrix
                    </Button>
                </div>

                <Button
                    variant="outline"
                    size="icon"
                    className="h-10 w-10 rounded-xl"
                    onClick={() => refetch()}
                    disabled={isFetching}
                >
                    <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin text-primary" : "text-muted-foreground"}`} />
                </Button>
                <Button
                    variant="outline"
                    className="gap-2 h-10 px-3.5 rounded-xl font-semibold border-border/80 hover:bg-muted"
                    onClick={() => handleGenerateTeacherCards()}
                    disabled={generateTeacherCardsMutation.isPending || teachersList.length === 0}
                    title="Generate Faculty ID Cards"
                >
                    <CreditCard className="h-4 w-4 text-primary" /> Faculty ID Cards
                </Button>
                {!isReadOnly && (
                    <PermissionGate resource="teachers" action="create">
                        <Button
                            variant="outline"
                            className="gap-2 h-10 px-3.5 rounded-xl font-semibold border-border/80 hover:bg-muted"
                            onClick={() => setBulkImportOpen(true)}
                        >
                            <Upload className="h-4 w-4" /> Bulk Import
                        </Button>
                        <Button
                            className="gap-2 h-10 px-4 rounded-xl font-semibold shadow-sm"
                            onClick={() => setIsCreateOpen(true)}
                        >
                            <Plus className="h-4 w-4" /> New Teacher
                        </Button>
                        <ResponsiveModal
                            open={isCreateOpen}
                            onOpenChange={setIsCreateOpen}
                            maxWidth="sm:max-w-2xl md:max-w-4xl"
                            contentClassName="p-0 overflow-hidden"
                        >
                            <TeacherForm
                                onSubmit={(values: TeacherFormValues, subjects: string[], photoFile?: File) =>
                                    createTeacher.mutate({ values, subjects, photoFile })
                                }
                                onCancel={() => setIsCreateOpen(false)}
                                isSubmitting={createTeacher.isPending}
                            />
                        </ResponsiveModal>
                    </PermissionGate>
                )}
            </PageHeader>

            {activeTab === "workload" ? (
                <TeacherWorkloadMatrix />
            ) : (
                <>
                    {/* Filter Bar */}
                    <Card className="p-4 border-border/60 bg-card rounded-2xl shadow-xs">
                        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                            <div className="flex flex-col sm:flex-row gap-3 items-center flex-1">
                                <div className="relative w-full sm:w-72">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        placeholder="Search by name, ID or email..."
                                        className="pl-9 h-10 bg-muted/40 border-border/60 rounded-xl text-sm"
                                        value={search}
                                        onChange={(e) => {
                                            setSearch(e.target.value);
                                            setPage(1);
                                        }}
                                    />
                                </div>

                                {/* Status Filter */}
                                <div className="w-full sm:w-44">
                                    <Select
                                        value={statusFilter}
                                        onValueChange={(val) => {
                                            setStatusFilter(val);
                                            setPage(1);
                                        }}
                                    >
                                        <SelectTrigger className="h-10 bg-muted/40 border-border/60 rounded-xl text-sm">
                                            <SelectValue placeholder="Status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All Statuses</SelectItem>
                                            <SelectItem value="active">Active Only</SelectItem>
                                            <SelectItem value="inactive">Inactive Only</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {/* Employment Type Filter */}
                                <div className="w-full sm:w-48">
                                    <Select
                                        value={employmentTypeFilter}
                                        onValueChange={(val) => {
                                            setEmploymentTypeFilter(val);
                                            setPage(1);
                                        }}
                                    >
                                        <SelectTrigger className="h-10 bg-muted/40 border-border/60 rounded-xl text-sm">
                                            <SelectValue placeholder="Employment Type" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All Types</SelectItem>
                                            <SelectItem value="full_time">Full Time</SelectItem>
                                            <SelectItem value="part_time">Part Time</SelectItem>
                                            <SelectItem value="double_shift">Double Shift</SelectItem>
                                            <SelectItem value="casual">Casual</SelectItem>
                                            <SelectItem value="hourly">Hourly</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 self-end md:self-auto text-xs text-muted-foreground">
                                <span className="font-semibold text-foreground">{pagination.total}</span> total teachers found
                            </div>
                        </div>
                    </Card>

                    {/* Generic DataTable */}
                    <DataTable
                        columns={columns}
                        data={teachersList}
                        keyExtractor={(t) => t.id}
                        isLoading={isLoading}
                        pagination={{
                            page: pagination.page,
                            totalPages: pagination.pages,
                            total: pagination.total,
                            limit: pagination.limit,
                            onPageChange: (newPage) => setPage(newPage),
                        }}
                        emptyTitle="No teachers found"
                        emptyDescription="No teacher profiles match your search filter."
                        emptyIcon={BookOpen}
                        emptyActionLabel={!isReadOnly && can("teachers", "create") ? "Add New Teacher" : undefined}
                        onEmptyAction={() => setIsCreateOpen(true)}
                        renderMobileCard={renderMobileCard}
                    />
                </>
            )}

            {/* Edit Teacher Wizard Modal */}
            <ResponsiveModal
                open={!!teacherToEdit}
                onOpenChange={(open) => !open && setTeacherToEdit(null)}
                maxWidth="sm:max-w-2xl md:max-w-4xl"
                contentClassName="p-0 overflow-hidden"
            >
                {teacherToEdit && (
                    <TeacherForm
                        isEditMode
                        initialData={{
                            userId: teacherToEdit.account?.userId || "",
                            email: teacherToEdit.account?.email || "",
                            password: "",
                            firstName: teacherToEdit.account?.firstName || "",
                            lastName: teacherToEdit.account?.lastName || "",
                            gender: teacherToEdit.account?.gender || undefined,
                            dob: teacherToEdit.account?.dob || "",
                            phone: teacherToEdit.phone || teacherToEdit.account?.phone || "",
                            isActive: teacherToEdit.account?.isActive,
                            employeeNumber: teacherToEdit.employeeNumber ?? "",
                            teacherId: teacherToEdit.teacherId,
                            department: teacherToEdit.department ?? "none",
                            designation: teacherToEdit.designation ?? "",
                            employmentType: teacherToEdit.employmentType || "full_time",
                            qualification: teacherToEdit.qualification ?? "",
                            joiningDate: teacherToEdit.joiningDate ?? "",
                            dailyWorkingHours: teacherToEdit.dailyWorkingHours !== undefined && teacherToEdit.dailyWorkingHours !== null ? String(teacherToEdit.dailyWorkingHours) : "8",
                            salaryType: teacherToEdit.salaryType || "fixed_monthly",
                            fixedMonthlySalary: teacherToEdit.fixedMonthlySalary !== undefined && teacherToEdit.fixedMonthlySalary !== null ? String(teacherToEdit.fixedMonthlySalary) : "",
                            hourlyRate: teacherToEdit.hourlyRate !== undefined && teacherToEdit.hourlyRate !== null ? String(teacherToEdit.hourlyRate) : "",
                            casualLeaveBalance: teacherToEdit.casualLeaveBalance !== undefined && teacherToEdit.casualLeaveBalance !== null ? String(teacherToEdit.casualLeaveBalance) : "12",
                            sickLeaveBalance: teacherToEdit.sickLeaveBalance !== undefined && teacherToEdit.sickLeaveBalance !== null ? String(teacherToEdit.sickLeaveBalance) : "10",
                            aadhaarNo: teacherToEdit.aadhaarNo || "",
                            panNo: teacherToEdit.panNo || "",
                            accountHolderName: teacherToEdit.accountHolderName || "",
                            bankName: teacherToEdit.bankName || "",
                            accountNumber: teacherToEdit.accountNumber || "",
                            ifscCode: teacherToEdit.ifscCode || "",
                            bankBranch: teacherToEdit.bankBranch || "",
                            currentAddress: teacherToEdit.currentAddress || "",
                            permanentAddress: teacherToEdit.permanentAddress || "",
                            emergencyContactName: teacherToEdit.emergencyContactName || "",
                            emergencyContactPhone: teacherToEdit.emergencyContactPhone || "",
                            profilePhotoUrl: teacherToEdit.profilePhotoUrl || "",
                        }}
                        initialSubjects={teacherToEdit.subjects ?? []}
                        onSubmit={(values, subjects, photoFile) => {
                            updateTeacher.mutate({ id: teacherToEdit.id, values, subjects, photoFile });
                        }}
                        onCancel={() => setTeacherToEdit(null)}
                        isSubmitting={updateTeacher.isPending}
                    />
                )}
            </ResponsiveModal>

            {/* Delete Modal */}
            <AlertDialog open={!!teacherToDelete} onOpenChange={(v) => !v && setTeacherToDelete(null)}>
                <AlertDialogContent className="w-[95vw] sm:max-w-lg mx-auto rounded-3xl p-6 border-border shadow-2xl bg-background">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-xl font-bold text-foreground">Delete Teacher Profile?</AlertDialogTitle>
                        <AlertDialogDescription className="text-muted-foreground mt-2">
                            This will permanently delete the teacher profile and unassign them from active classrooms.
                            This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="mt-6 gap-3">
                        <AlertDialogCancel className="h-11 rounded-xl font-semibold">Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => teacherToDelete && deleteTeacher.mutate(teacherToDelete)}
                            className="h-11 rounded-xl font-bold bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {deleteTeacher.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete Teacher"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Faculty ID Card Generation Modal */}
            <BulkIdCardPrintDialog
                open={idCardDialogOpen}
                onOpenChange={setIdCardDialogOpen}
                title="Faculty & Staff • ID Badges"
                description="Preview and print official faculty identification badges."
                template={generatedIdCardPayload.template}
                cards={generatedIdCardPayload.cards}
                isLoading={generateTeacherCardsMutation.isPending}
                documentType="TEACHER_ID_CARD"
            />
            <BulkImportDialog
                open={bulkImportOpen}
                onOpenChange={setBulkImportOpen}
                importType="teachers"
            />
        </motion.div>
    );
}
