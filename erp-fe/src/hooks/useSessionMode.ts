import { useMemo, useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAppDispatch, useAppSelector, usePermissions } from "@/store/hooks";
import { setActiveAcademicYearId } from "@/store/slices/authSlice";
import { getApiErrorMessage } from "@/lib/errorUtils";
import {
  activateAcademicYear,
  fetchAcademicYears,
  type AcademicYear,
} from "@/features/school-config/api/academicYearApi";

export interface SessionModeResult {
  selectedSession: AcademicYear | null;
  currentSession: AcademicYear | null;
  selectedAcademicYearId: string | null;
  isPreviousSession: boolean;
  isActiveSession: boolean;
  isReadOnly: boolean;
  canWrite: boolean;
  canActivateSession: boolean;
  isActivating: boolean;
  switchToCurrentSession: () => void;
  activateSelectedSession: (creds: { identifier: string; password: string }) => void;
}

/**
 * Reusable hook exposing the active/selected academic session state,
 * whether the user is viewing a non-active session (read-only),
 * and helpers to switch back or activate the viewed session.
 */
export function useSessionMode(): SessionModeResult {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const { can, roles = [] } = usePermissions();
  const selectedAcademicYearId = useAppSelector(
    (s) => s.auth.activeAcademicYearId
  );
  const { data: sessions = [] } = useQuery({
    queryKey: ["academic-years"],
    queryFn: fetchAcademicYears,
    staleTime: 5 * 60 * 1000,
  });

  const canActivateSession = useMemo(() => {
    const isAdminOrSuper = roles.some((r) =>
      ["admin", "super_admin", "super admin"].includes(String(r).toLowerCase())
    );
    return isAdminOrSuper || can("academic_session", "status_update");
  }, [roles, can]);

  const currentSession = useMemo(
    () => sessions.find((s) => s.isCurrent) ?? null,
    [sessions]
  );

  const selectedSession = useMemo(() => {
    if (!sessions.length) return null;
    if (selectedAcademicYearId) {
      const matched = sessions.find((s) => s.id === selectedAcademicYearId);
      if (matched) return matched;
    }
    return currentSession ?? sessions[0] ?? null;
  }, [sessions, selectedAcademicYearId, currentSession]);

  const isPreviousSession = useMemo(() => {
    if (!selectedSession) return false;
    return (
      !selectedSession.isCurrent ||
      selectedSession.status === "COMPLETED"
    );
  }, [selectedSession]);

  const activateMutation = useMutation({
    mutationFn: ({ id, creds }: { id: string; creds: { identifier: string; password: string } }) =>
      activateAcademicYear(id, creds),
    onSuccess: (updated) => {
      dispatch(setActiveAcademicYearId(updated.id));
      queryClient.invalidateQueries({ queryKey: ["academic-years"] });
      queryClient.invalidateQueries({ queryKey: ["academicYears"] });
      queryClient.invalidateQueries();
      toast.success(`Academic session ${updated.name} is now active.`);
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, "Failed to activate session"));
    },
  });

  const switchToCurrentSession = useCallback(() => {
    if (!currentSession) return;
    dispatch(setActiveAcademicYearId(currentSession.id));
    queryClient.invalidateQueries();
  }, [currentSession, dispatch, queryClient]);

  const activateSelectedSession = useCallback(
    (creds: { identifier: string; password: string }) => {
      if (!selectedSession || selectedSession.isCurrent) return;
      activateMutation.mutate({ id: selectedSession.id, creds });
    },
    [selectedSession, activateMutation]
  );

  return {
    selectedSession,
    currentSession,
    selectedAcademicYearId: selectedSession?.id ?? selectedAcademicYearId,
    isPreviousSession,
    isActiveSession: !isPreviousSession,
    isReadOnly: isPreviousSession,
    canWrite: !isPreviousSession,
    canActivateSession,
    isActivating: activateMutation.isPending,
    switchToCurrentSession,
    activateSelectedSession,
  };
}
