import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/lib/api";

export interface PortalChildSummary {
    id: string;
    studentId?: string;
    admissionNumber?: string;
    firstName: string;
    lastName: string;
    email?: string;
    profilePhotoUrl?: string | null;
    classroom?: {
        id: string;
        name: string;
        section: string;
    } | null;
    rollNumber?: string | null;
    attendancePct: number;
    pendingFees: number;
}

const STORAGE_KEY = "erp_active_child_id";

export function usePortalChildren() {
    const qc = useQueryClient();
    const [activeChildId, setActiveChildId] = useState<string>(() =>
        typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) || "" : ""
    );

    const { data: children = [], isLoading } = useQuery<PortalChildSummary[]>({
        queryKey: ["portal", "parent", "children"],
        queryFn: async () => {
            const res = await api.get("/portal/parent/children");
            return res.data?.data?.children || [];
        },
        staleTime: 30_000,
    });

    useEffect(() => {
        if (children.length === 0) return;
        const exists = children.some((c) => c.id === activeChildId);
        if (!exists) {
            const firstId = children[0].id;
            localStorage.setItem(STORAGE_KEY, firstId);
            setActiveChildId(firstId);
            qc.invalidateQueries({ queryKey: ["portal", "student"] });
            qc.invalidateQueries({ queryKey: ["fees"] });
        }
    }, [children, activeChildId, qc]);

    const selectChild = (childId: string) => {
        if (!childId || childId === activeChildId) return;
        const target = children.find((c) => c.id === childId);
        localStorage.setItem(STORAGE_KEY, childId);
        setActiveChildId(childId);
        qc.invalidateQueries({ queryKey: ["portal", "student"] });
        qc.invalidateQueries({ queryKey: ["fees"] });
        if (target) {
            toast.success(`Switched to ${target.firstName} ${target.lastName}`);
        }
    };

    const activeChild = children.find((c) => c.id === activeChildId) || children[0] || null;

    return {
        children,
        activeChild,
        activeChildId: activeChild?.id || activeChildId,
        selectChild,
        isLoading,
    };
}
