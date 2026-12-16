import React, { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import { toast } from "sonner";
import type { Classroom, Subject, Homework } from "@/types/erp";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { CalendarIcon, Loader2, Save, Send } from "lucide-react";
import { cn } from "@/lib/utils";

const homeworkSchema = z.object({
    title: z.string().min(1, "Title is required").max(150, "Title must not exceed 150 characters"),
    description: z.string().optional(),
    dueDate: z.string().refine(v => !isNaN(Date.parse(v)), { message: "Invalid date format" }),
    subjectId: z.string().uuid("Please select a valid subject"),
    classId: z.string().uuid("Please select a valid classroom"),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"])
});

type HomeworkFormValues = z.infer<typeof homeworkSchema>;

interface HomeworkFormDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    homeworkId?: string | null;
    defaultClassId?: string;
    defaultSubjectId?: string;
}

export default function HomeworkFormDialog({ open, onOpenChange, homeworkId, defaultClassId, defaultSubjectId }: HomeworkFormDialogProps) {
    const isEdit = !!homeworkId;
    const qc = useQueryClient();
    const [isDueDateOpen, setIsDueDateOpen] = React.useState(false);
    const [defaultTomorrowStr] = React.useState(
        () => new Date(Date.now() + 86400000).toISOString().split('T')[0]
    );

    const form = useForm<HomeworkFormValues>({
        resolver: zodResolver(homeworkSchema),
        defaultValues: {
            title: "",
            description: "",
            dueDate: defaultTomorrowStr,
            subjectId: defaultSubjectId || "",
            classId: defaultClassId || "",
            status: "DRAFT"
        }
    });

    const { data: classrooms = [] } = useQuery<Classroom[]>({
        queryKey: ["classrooms"],
        queryFn: async () => {
            const res = await api.get("/classrooms");
            return res.data?.data?.classrooms || [];
        },
        enabled: open
    });

    const { data: subjects = [] } = useQuery<Subject[]>({
        queryKey: ["subjects"],
        queryFn: async () => {
            const res = await api.get("/subjects");
            return res.data?.data?.subjects || [];
        },
        enabled: open
    });

    const { data: responseData, isLoading: isFetching } = useQuery<{ homework: Homework }>({
        queryKey: ["homework", homeworkId],
        queryFn: async () => {
            const res = await api.get(`/homeworks/${homeworkId}`);
            return res.data;
        },
        enabled: isEdit && open,
        staleTime: 0
    });

    const homework = responseData?.homework;

    useEffect(() => {
        if (open) {
            if (homework && isEdit) {
                form.reset({
                    title: homework.title || "",
                    description: homework.description || "",
                    dueDate: (() => {
                        if (!homework.dueDate) return new Date(Date.now() + 86400000).toISOString().split('T')[0];
                        const d = new Date(homework.dueDate);
                        return isNaN(d.getTime()) ? new Date(Date.now() + 86400000).toISOString().split('T')[0] : d.toISOString().split('T')[0];
                    })(),
                    subjectId: homework.subjectId || "",
                    classId: homework.classroomId || "",
                    status: homework.status || "DRAFT"
                });
            } else if (!isEdit) {
                form.reset({
                    title: "",
                    description: "",
                    dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
                    subjectId: defaultSubjectId || "",
                    classId: defaultClassId || "",
                    status: "DRAFT"
                });
            }
        }
    }, [homework, isEdit, form, open, defaultClassId, defaultSubjectId]);

    const mutation = useMutation({
        mutationFn: async (values: HomeworkFormValues) => {
            if (isEdit) {
                const res = await api.put(`/homeworks/${homeworkId}`, values);
                return res.data;
            } else {
                const res = await api.post("/homeworks", values);
                return res.data;
            }
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["homeworks"] });
            qc.invalidateQueries({ queryKey: ["homework", homeworkId] });
            toast.success(isEdit ? "Homework updated" : "Homework assigned successfully");
            onOpenChange(false);
        },
        onError: (err: unknown) => {
            const e = err as { response?: { data?: { message?: string; errors?: Array<{ message?: string }> } } };
            const detailMsg = e.response?.data?.errors?.[0]?.message || e.response?.data?.message || "Failed to save homework";
            toast.error(detailMsg);
        }
    });

    const onSubmit = (values: HomeworkFormValues) => {
        mutation.mutate(values);
    };

    const watchedStatus = useWatch({ control: form.control, name: "status" });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex flex-col w-[calc(100%-1.5rem)] max-w-[600px] sm:max-w-[600px] max-h-[90dvh] sm:max-h-[85vh] p-0 overflow-hidden border border-border/80 shadow-2xl rounded-2xl bg-card gap-0">
                <DialogHeader className="shrink-0 border-b px-4 py-3.5 sm:px-6 sm:py-4 bg-muted/30">
                    <DialogTitle className="text-xl md:text-2xl font-extrabold tracking-tight text-primary">
                        {isEdit ? "Edit Homework" : "Assign New Homework"}
                    </DialogTitle>
                </DialogHeader>

                <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 custom-scrollbar">
                {isEdit && isFetching ? (
                    <div className="flex justify-center py-10">
                        <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
                    </div>
                ) : (
                    <Form {...form}>
                        <form id="homework-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                            <FormField
                                control={form.control}
                                name="title"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="font-semibold text-purple-950 dark:text-purple-300">Title</FormLabel>
                                        <FormControl>
                                            <Input placeholder="e.g. Chapter 4 Math Exercises" className="h-10 rounded-xl bg-muted/50 border-none" {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField
                                    control={form.control}
                                    name="subjectId"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="font-semibold text-purple-950 dark:text-purple-300">Subject</FormLabel>
                                            <Select onValueChange={field.onChange} defaultValue={field.value} value={field.value}>
                                                <FormControl>
                                                    <SelectTrigger className="h-10 rounded-xl bg-muted/50 border-none">
                                                        <SelectValue placeholder="Select a subject" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {subjects.map(s => (
                                                        <SelectItem key={s.id} value={s.id}>{s.name} ({s.code})</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="classId"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="font-semibold text-purple-950 dark:text-purple-300">Classroom</FormLabel>
                                            <Select onValueChange={field.onChange} defaultValue={field.value} value={field.value}>
                                                <FormControl>
                                                    <SelectTrigger className="h-10 rounded-xl bg-muted/50 border-none">
                                                        <SelectValue placeholder="Select a class" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {classrooms.map(c => (
                                                        <SelectItem key={c.id} value={c.id}>{c.name} - {c.section}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <FormField
                                        control={form.control}
                                        name="dueDate"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="font-semibold text-purple-950 dark:text-purple-300">Due Date</FormLabel>
                                                <Popover modal={true} open={isDueDateOpen} onOpenChange={setIsDueDateOpen}>
                                                    <PopoverTrigger asChild>
                                                        <FormControl>
                                                            <Button
                                                                type="button"
                                                                variant={"outline"}
                                                                className={cn(
                                                                    "w-full h-10 rounded-lg bg-muted/50 border border-border/60 justify-start text-left font-normal focus-visible:ring-1 focus-visible:ring-ring",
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
                                                                    setIsDueDateOpen(false);
                                                                }
                                                            }}
                                                            disabled={(date) => date < new Date(new Date().setHours(0,0,0,0))}
                                                        />
                                                    </PopoverContent>
                                                </Popover>
                                                <FormMessage />
                                            </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="status"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="font-semibold text-purple-950 dark:text-purple-300">Status</FormLabel>
                                            <Select onValueChange={field.onChange} defaultValue={field.value} value={field.value}>
                                                <FormControl>
                                                    <SelectTrigger className="h-10 rounded-xl bg-muted/50 border-none">
                                                        <SelectValue placeholder="Select status" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    <SelectItem value="DRAFT">Draft</SelectItem>
                                                    <SelectItem value="PUBLISHED">Published (Assign to Students)</SelectItem>
                                                    <SelectItem value="ARCHIVED">Archived</SelectItem>
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>

                            <FormField
                                control={form.control}
                                name="description"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="font-semibold text-purple-950 dark:text-purple-300">Instructions / Description</FormLabel>
                                        <FormControl>
                                            <Textarea 
                                                placeholder="Provide detailed instructions for the assignment..." 
                                                className="min-h-[120px] rounded-xl bg-muted/50 border-none resize-y" 
                                                {...field} 
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                        </form>
                    </Form>
                )}
                </div>

                {!(isEdit && isFetching) && (
                    <div className="shrink-0 border-t bg-background px-4 py-3 sm:px-6 sm:py-4 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="w-full sm:w-auto h-10 px-6 rounded-xl font-semibold"
                            onClick={() => onOpenChange(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            form="homework-form"
                            variant="primary"
                            className="w-full sm:w-auto h-10 px-6 rounded-xl font-semibold gap-2 transition-all hover:scale-[1.02] active:scale-[0.98]"
                            disabled={mutation.isPending}
                        >
                            {mutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : watchedStatus === "PUBLISHED" ? (
                                <><Send className="h-4 w-4" /> Publish</>
                            ) : (
                                <><Save className="h-4 w-4" /> Save as Draft</>
                            )}
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
