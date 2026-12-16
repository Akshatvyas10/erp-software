import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, KeyRound, Link2, Loader2, Plus, Trash2, Users } from "lucide-react";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { useDebounce } from "@/hooks/use-debounce";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

interface SiblingLinkItem {
    id: string;
    relation: string;
    sibling?: {
        id: string;
        studentId?: string;
        admissionNumber?: string;
        account?: {
            firstName?: string;
            lastName?: string;
        };
        classroomEnrollments?: Array<{
            classroom?: { name?: string; section?: string };
        }>;
    };
}

interface SearchStudentOption {
    id: string;
    admissionNumber?: string;
    account?: { firstName?: string; lastName?: string };
}

interface StudentSiblingsCardProps {
    studentId: string;
    canEdit: boolean;
}

export function StudentSiblingsCard({ studentId, canEdit }: StudentSiblingsCardProps) {
    const qc = useQueryClient();
    const [open, setOpen] = useState(false);
    const [parentOpen, setParentOpen] = useState(false);
    const [parentEmail, setParentEmail] = useState("");
    const [parentPassword, setParentPassword] = useState("");
    const [parentFirstName, setParentFirstName] = useState("");
    const [search, setSearch] = useState("");
    const [selectedSiblingId, setSelectedSiblingId] = useState("");
    const [relation, setRelation] = useState("Sibling");
    const debouncedSearch = useDebounce(search, 300);

    const { data: siblings = [], isLoading } = useQuery<SiblingLinkItem[]>({
        queryKey: ["students", studentId, "siblings"],
        queryFn: async () => {
            const res = await api.get(`/students/${studentId}/siblings`);
            return res.data?.data?.siblings || [];
        },
        enabled: Boolean(studentId),
    });

    const { data: candidates = [] } = useQuery<SearchStudentOption[]>({
        queryKey: ["students", "sibling-search", debouncedSearch],
        queryFn: async () => {
            const res = await api.get("/students", {
                params: { limit: 20, ...(debouncedSearch ? { search: debouncedSearch } : {}) },
            });
            const list: SearchStudentOption[] = res.data?.data?.students || [];
            return list.filter((s) => s.id !== studentId);
        },
        enabled: open,
    });

    const linkMutation = useMutation({
        mutationFn: async () => {
            await api.post(`/students/${studentId}/siblings`, {
                siblingId: selectedSiblingId,
                relation,
            });
        },
        onSuccess: () => {
            toast.success("Sibling linked to profile");
            qc.invalidateQueries({ queryKey: ["students", studentId, "siblings"] });
            setOpen(false);
            setSelectedSiblingId("");
            setSearch("");
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to link sibling")),
    });

    const unlinkMutation = useMutation({
        mutationFn: async (siblingId: string) => {
            await api.delete(`/students/${studentId}/siblings/${siblingId}`);
        },
        onSuccess: () => {
            toast.success("Sibling unlinked");
            qc.invalidateQueries({ queryKey: ["students", studentId, "siblings"] });
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to unlink sibling")),
    });

    const parentAccountMutation = useMutation({
        mutationFn: async () => {
            const res = await api.post(`/students/${studentId}/parent-account`, {
                email: parentEmail.trim(),
                password: parentPassword || undefined,
                firstName: parentFirstName.trim() || undefined,
            });
            return res.data;
        },
        onSuccess: (res) => {
            const d = res?.data;
            toast.success(
                `${res?.message || "Parent portal access ready"} (${d?.linkedStudentsCount || 1} child/children linked)`
            );
            setParentOpen(false);
            setParentEmail("");
            setParentPassword("");
            setParentFirstName("");
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to setup parent account")),
    });

    return (
        <div className="rounded-2xl border border-border/70 bg-card shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-border/60 bg-muted/30 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <Link2 className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-bold text-foreground">Linked Siblings</h3>
                    <Badge variant="outline" className="text-[10px]">
                        {siblings.length}
                    </Badge>
                </div>
                {canEdit && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setParentOpen(true)}
                            className="h-7 rounded-lg text-xs gap-1"
                        >
                            <KeyRound className="h-3.5 w-3.5" /> Parent Login
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setOpen(true)}
                            className="h-7 rounded-lg text-xs gap-1"
                        >
                            <Plus className="h-3.5 w-3.5" /> Link Sibling
                        </Button>
                    </div>
                )}
            </div>

            <div className="p-4">
                {isLoading ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading siblings...
                    </div>
                ) : siblings.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No siblings linked to this student profile.</p>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {siblings.map((item) => {
                            const sib = item.sibling;
                            if (!sib) return null;
                            const name = `${sib.account?.firstName || ""} ${sib.account?.lastName || ""}`.trim() || "Student";
                            const room = sib.classroomEnrollments?.[0]?.classroom;
                            return (
                                <div
                                    key={item.id}
                                    className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/20 p-3 text-xs"
                                >
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                            <Link
                                                to={`/dashboard/students/${sib.id}`}
                                                className="font-bold text-foreground hover:text-primary truncate inline-flex items-center gap-1"
                                            >
                                                {name}
                                                <ExternalLink className="h-3 w-3 shrink-0" />
                                            </Link>
                                            <Badge variant="outline" className="text-[10px] shrink-0">
                                                {item.relation}
                                            </Badge>
                                        </div>
                                        <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                                            {sib.admissionNumber || sib.studentId || "—"}
                                            {room ? ` • ${room.name} (${room.section})` : ""}
                                        </p>
                                    </div>
                                    {canEdit && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            disabled={unlinkMutation.isPending}
                                            onClick={() => unlinkMutation.mutate(sib.id)}
                                            className="h-7 w-7 text-rose-600 hover:bg-rose-500/10 shrink-0"
                                            title="Unlink Sibling"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <ResponsiveModal
                open={open}
                onOpenChange={setOpen}
                title={
                    <span className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-primary" />
                        <span>Link Sibling</span>
                    </span>
                }
                description="Search and link an existing student as a sibling (creates a bidirectional link)."
                maxWidth="sm:max-w-md"
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={!selectedSiblingId || linkMutation.isPending}
                            onClick={() => linkMutation.mutate()}
                        >
                            {linkMutation.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                            Link Sibling
                        </Button>
                    </div>
                }
            >
                <div className="space-y-3 text-xs">
                    <div className="space-y-1">
                        <label className="font-semibold">Search Student</label>
                        <Input
                            placeholder="Type name or admission number..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>
                    <div className="space-y-1">
                        <label className="font-semibold">Select Sibling</label>
                        <Select value={selectedSiblingId} onValueChange={setSelectedSiblingId}>
                            <SelectTrigger><SelectValue placeholder="Choose student..." /></SelectTrigger>
                            <SelectContent position="popper">
                                {candidates.map((c) => (
                                    <SelectItem key={c.id} value={c.id}>
                                        {c.account?.firstName} {c.account?.lastName} ({c.admissionNumber || "No Adm#"})
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1">
                        <label className="font-semibold">Relation</label>
                        <Select value={relation} onValueChange={setRelation}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent position="popper">
                                <SelectItem value="Brother">Brother</SelectItem>
                                <SelectItem value="Sister">Sister</SelectItem>
                                <SelectItem value="Twin">Twin</SelectItem>
                                <SelectItem value="Sibling">Sibling</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>
            </ResponsiveModal>

            <ResponsiveModal
                open={parentOpen}
                onOpenChange={setParentOpen}
                title={
                    <span className="flex items-center gap-2">
                        <KeyRound className="h-4 w-4 text-primary" />
                        <span>Create / Link Parent Login</span>
                    </span>
                }
                description="Grant Parent Portal access for this student and all linked siblings."
                maxWidth="sm:max-w-md"
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setParentOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={!parentEmail.trim() || parentAccountMutation.isPending}
                            onClick={() => parentAccountMutation.mutate()}
                        >
                            {parentAccountMutation.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                            Save Parent Access
                        </Button>
                    </div>
                }
            >
                <div className="space-y-3 text-xs">
                    <div className="space-y-1">
                        <label className="font-semibold">Parent Email</label>
                        <Input
                            type="email"
                            placeholder="parent@example.com"
                            value={parentEmail}
                            onChange={(e) => setParentEmail(e.target.value)}
                        />
                    </div>
                    <div className="space-y-1">
                        <label className="font-semibold">Parent Name (for new account)</label>
                        <Input
                            placeholder="e.g. Rajesh Sharma"
                            value={parentFirstName}
                            onChange={(e) => setParentFirstName(e.target.value)}
                        />
                    </div>
                    <div className="space-y-1">
                        <label className="font-semibold">Password (min 6 chars, required for new account)</label>
                        <Input
                            type="password"
                            placeholder="••••••••"
                            value={parentPassword}
                            onChange={(e) => setParentPassword(e.target.value)}
                        />
                    </div>
                </div>
            </ResponsiveModal>
        </div>
    );
}
