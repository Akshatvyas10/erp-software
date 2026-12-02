import { useQuery } from "@tanstack/react-query";
import api from "@/lib/api";
import { StudentClassroomPortalView } from "@/features/classrooms/components/portal/StudentClassroomPortalView";
import { Skeleton } from "@/components/ui/skeleton";
import { School } from "lucide-react";

export default function StudentClassroomPortalPage() {
    const { data: profileData, isLoading, isError } = useQuery({
        queryKey: ["portal", "student", "me"],
        queryFn: async () => {
            const res = await api.get("/portal/student/me");
            return res.data.data;
        },
    });

    const classroomId = profileData?.classroom?.id || profileData?.enrollment?.classroomId;

    if (isLoading) {
        return (
            <div className="space-y-6 text-foreground pb-10">
                <div className="rounded-2xl border border-primary/20 bg-card p-6 shadow-xs">
                    <div className="flex items-center gap-4">
                        <Skeleton className="w-14 h-14 rounded-2xl" />
                        <div className="space-y-2">
                            <Skeleton className="h-6 w-48 rounded-lg" />
                            <Skeleton className="h-4 w-32 rounded-md" />
                        </div>
                    </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <Skeleton key={i} className="h-24 rounded-2xl" />
                    ))}
                </div>
                <Skeleton className="h-80 w-full rounded-2xl" />
            </div>
        );
    }

    if (isError || !classroomId) {
        return (
            <div className="py-20 text-center max-w-md mx-auto space-y-4">
                <div className="w-16 h-16 rounded-3xl bg-primary/10 text-primary flex items-center justify-center mx-auto border border-primary/20 shadow-xs">
                    <School className="w-8 h-8" />
                </div>
                <div className="space-y-1.5">
                    <h3 className="text-xl font-black text-foreground tracking-tight">No Classroom Assigned</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                        You are not currently enrolled in any active classroom section. Please contact your school administrator or academic coordinator to assign your classroom.
                    </p>
                </div>
            </div>
        );
    }

    return <StudentClassroomPortalView classroomId={classroomId} />;
}

