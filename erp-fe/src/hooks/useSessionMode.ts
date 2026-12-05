import { useMemo, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setActiveAcademicYearId } from "@/store/slices/authSlice";
import {
  fetchAcademicYears,
  type AcademicYear,
} from "@/features/school-config/api/academicYearApi";

export interface SessionModeResult {
  selectedSession: AcademicYear | null;
  currentSession: AcademicYear | null;
  selectedAcademicYearId: string | null;
  isPreviousSession: boolean;
  canWrite: boolean;
  switchToCurrentSession: () => void;
}

/**
 * Reusable hook exposing the active/selected academic session state,
 * whether the user is viewing a historical/inactive session (read-only),
 * and a helper to switch back to the current active session.
 */
export function useSessionMode(): SessionModeResult {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const selectedAcademicYearId = useAppSelector(
    (s) => s.auth.activeAcademicYearId
  );
  const { data: sessions = [] } = useQuery({
    queryKey: ["academic-years"],
    queryFn: fetchAcademicYears,
    staleTime: 5 * 60 * 1000,
  });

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

  const switchToCurrentSession = useCallback(() => {
    if (!currentSession) return;
    dispatch(setActiveAcademicYearId(currentSession.id));
    queryClient.invalidateQueries();
  }, [currentSession, dispatch, queryClient]);

  return {
    selectedSession,
    currentSession,
    selectedAcademicYearId: selectedSession?.id ?? selectedAcademicYearId,
    isPreviousSession,
    canWrite: !isPreviousSession,
    switchToCurrentSession,
  };
}
