import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setActiveAcademicYearId } from "@/store/slices/authSlice";
import { activateAcademicYear } from "../api/academicYearApi";

const activateSchema = z.object({
    identifier: z.string().trim().min(1, "User ID or Email is required"),
    password: z.string().min(1, "Password is required"),
});

type ActivateFormValues = z.infer<typeof activateSchema>;

interface ActivateSessionConfirmDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    sessionId: string | null;
    sessionName?: string;
    canActivate: boolean;
}

export function ActivateSessionConfirmDialog({
    open,
    onOpenChange,
    sessionId,
    sessionName,
    canActivate,
}: ActivateSessionConfirmDialogProps) {
    const dispatch = useAppDispatch();
    const queryClient = useQueryClient();
    const currentUser = useAppSelector((state) => state.auth.user);

    const form = useForm<ActivateFormValues>({
        resolver: zodResolver(activateSchema),
        defaultValues: {
            identifier: "",
            password: "",
        },
    });

    useEffect(() => {
        if (open) {
            form.reset({
                identifier: currentUser?.email || currentUser?.userId || "",
                password: "",
            });
        }
    }, [open, currentUser?.email, currentUser?.userId, form]);

    const activateMutation = useMutation({
        mutationFn: (values: ActivateFormValues) => {
            if (!sessionId) throw new Error("No session selected");
            return activateAcademicYear(sessionId, {
                identifier: values.identifier.trim(),
                password: values.password,
            });
        },
        onSuccess: (updated) => {
            dispatch(setActiveAcademicYearId(updated.id));
            queryClient.invalidateQueries({ queryKey: ["academic-years"] });
            queryClient.invalidateQueries({ queryKey: ["academicYears"] });
            queryClient.invalidateQueries();
            toast.success(`Academic session ${updated.name} is now active.`);
            onOpenChange(false);
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, "Failed to activate academic session"));
        },
    });

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={onOpenChange}
            title="Confirm Academic Session Activation"
            description={
                sessionName
                    ? `Verify your credentials to activate session "${sessionName}".`
                    : "Verify your credentials to activate this academic session."
            }
            contentClassName="sm:max-w-[440px]"
            footer={
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={activateMutation.isPending}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form="activate-session-form"
                        disabled={!canActivate || activateMutation.isPending}
                    >
                        {activateMutation.isPending ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                            <ShieldCheck className="mr-2 h-4 w-4" />
                        )}
                        Confirm &amp; Activate
                    </Button>
                </div>
            }
        >
            <div className="space-y-4">
                {!canActivate ? (
                    <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription className="text-xs">
                            You do not have permission (academic_session:status_update) to activate an academic session.
                        </AlertDescription>
                    </Alert>
                ) : (
                    <Alert>
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription className="text-xs">
                            Activating <strong>{sessionName || "this session"}</strong> will make it the live session school-wide and mark all other sessions as read-only.
                        </AlertDescription>
                    </Alert>
                )}

                <Form {...form}>
                    <form
                        id="activate-session-form"
                        onSubmit={form.handleSubmit((v) => activateMutation.mutate(v))}
                        className="space-y-3"
                    >
                        <FormField
                            control={form.control}
                            name="identifier"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Your User ID or Email</FormLabel>
                                    <FormControl>
                                        <Input
                                            placeholder="Enter your User ID or Email"
                                            autoComplete="username"
                                            disabled={!canActivate}
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control}
                            name="password"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Confirm Password</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="password"
                                            placeholder="Enter your password"
                                            autoComplete="current-password"
                                            disabled={!canActivate}
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </form>
                </Form>
            </div>
        </ResponsiveModal>
    );
}
