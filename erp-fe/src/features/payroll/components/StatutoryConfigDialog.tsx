import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Save, ShieldCheck } from "lucide-react";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errorUtils";
import { ResponsiveModal } from "@/components/common/ResponsiveModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
    Form,
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form";

const statutorySchema = z.object({
    pfEnabled: z.boolean(),
    pfPercent: z.coerce.number().min(0).max(50),
    pfWageCap: z.coerce.number().min(0).max(500000),
    esiEnabled: z.boolean(),
    esiPercent: z.coerce.number().min(0).max(20),
    esiGrossCeiling: z.coerce.number().min(0).max(500000),
    ptEnabled: z.boolean(),
    ptAmount: z.coerce.number().min(0).max(10000),
    ptMinGross: z.coerce.number().min(0).max(500000),
    tdsEnabled: z.boolean(),
    tdsPercent: z.coerce.number().min(0).max(50),
});

type StatutoryFormValues = z.infer<typeof statutorySchema>;

interface StatutoryConfigDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function StatutoryConfigDialog({ open, onOpenChange }: StatutoryConfigDialogProps) {
    const qc = useQueryClient();

    const { data: config } = useQuery<StatutoryFormValues>({
        queryKey: ["salary-statutory-config"],
        queryFn: async () => {
            const { data } = await api.get("/salary/statutory-config");
            return data.data;
        },
        enabled: open,
    });

    const form = useForm<StatutoryFormValues>({
        resolver: zodResolver(statutorySchema) as never,
        defaultValues: {
            pfEnabled: false,
            pfPercent: 12,
            pfWageCap: 15000,
            esiEnabled: false,
            esiPercent: 0.75,
            esiGrossCeiling: 21000,
            ptEnabled: false,
            ptAmount: 200,
            ptMinGross: 15000,
            tdsEnabled: false,
            tdsPercent: 0,
        },
    });

    useEffect(() => {
        if (config && open) {
            form.reset(config);
        }
    }, [config, open, form]);

    const mutation = useMutation({
        mutationFn: async (values: StatutoryFormValues) => {
            const { data } = await api.put("/salary/statutory-config", values);
            return data.data;
        },
        onSuccess: () => {
            toast.success("Statutory deduction rules saved");
            qc.invalidateQueries({ queryKey: ["salary-statutory-config"] });
            onOpenChange(false);
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Failed to save statutory rules")),
    });

    const pfOn = useWatch({ control: form.control, name: "pfEnabled" });
    const esiOn = useWatch({ control: form.control, name: "esiEnabled" });
    const ptOn = useWatch({ control: form.control, name: "ptEnabled" });
    const tdsOn = useWatch({ control: form.control, name: "tdsEnabled" });

    return (
        <ResponsiveModal
            open={open}
            onOpenChange={onOpenChange}
            title="Indian Statutory Deductions Setup"
            description="Configure PF, ESI, Professional Tax, and TDS rules automatically applied during salary slip generation."
            contentClassName="sm:max-w-[560px]"
            footer={
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button type="submit" form="statutory-config-form" disabled={mutation.isPending}>
                        {mutation.isPending ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                            <Save className="mr-2 h-4 w-4" />
                        )}
                        Save Statutory Rules
                    </Button>
                </div>
            }
        >
            <Form {...form}>
                <form
                    id="statutory-config-form"
                    onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
                    className="space-y-4"
                >
                    {/* PF */}
                    <div className="space-y-3 rounded-lg border p-3.5">
                        <FormField
                            control={form.control}
                            name="pfEnabled"
                            render={({ field }) => (
                                <FormItem className="flex items-center justify-between space-y-0">
                                    <div>
                                        <FormLabel className="flex items-center gap-1.5 text-sm font-semibold">
                                            <ShieldCheck className="h-4 w-4 text-primary" />
                                            Provident Fund (EPF)
                                        </FormLabel>
                                        <FormDescription className="text-xs">
                                            Employee PF deduction capped at wage ceiling.
                                        </FormDescription>
                                    </div>
                                    <FormControl>
                                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                                    </FormControl>
                                </FormItem>
                            )}
                        />
                        {pfOn && (
                            <div className="grid grid-cols-2 gap-3 pt-1">
                                <FormField
                                    control={form.control}
                                    name="pfPercent"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="text-xs">PF Rate (%)</FormLabel>
                                            <FormControl>
                                                <Input type="number" step="0.1" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="pfWageCap"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="text-xs">Wage Cap (₹)</FormLabel>
                                            <FormControl>
                                                <Input type="number" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>
                        )}
                    </div>

                    {/* ESI */}
                    <div className="space-y-3 rounded-lg border p-3.5">
                        <FormField
                            control={form.control}
                            name="esiEnabled"
                            render={({ field }) => (
                                <FormItem className="flex items-center justify-between space-y-0">
                                    <div>
                                        <FormLabel className="text-sm font-semibold">
                                            Employee State Insurance (ESI)
                                        </FormLabel>
                                        <FormDescription className="text-xs">
                                            Applied when gross salary is at or below the ESI ceiling.
                                        </FormDescription>
                                    </div>
                                    <FormControl>
                                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                                    </FormControl>
                                </FormItem>
                            )}
                        />
                        {esiOn && (
                            <div className="grid grid-cols-2 gap-3 pt-1">
                                <FormField
                                    control={form.control}
                                    name="esiPercent"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="text-xs">ESI Rate (%)</FormLabel>
                                            <FormControl>
                                                <Input type="number" step="0.05" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="esiGrossCeiling"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="text-xs">Gross Ceiling (₹)</FormLabel>
                                            <FormControl>
                                                <Input type="number" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>
                        )}
                    </div>

                    {/* Professional Tax */}
                    <div className="space-y-3 rounded-lg border p-3.5">
                        <FormField
                            control={form.control}
                            name="ptEnabled"
                            render={({ field }) => (
                                <FormItem className="flex items-center justify-between space-y-0">
                                    <div>
                                        <FormLabel className="text-sm font-semibold">Professional Tax (PT)</FormLabel>
                                        <FormDescription className="text-xs">
                                            Flat monthly state tax when gross meets minimum threshold.
                                        </FormDescription>
                                    </div>
                                    <FormControl>
                                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                                    </FormControl>
                                </FormItem>
                            )}
                        />
                        {ptOn && (
                            <div className="grid grid-cols-2 gap-3 pt-1">
                                <FormField
                                    control={form.control}
                                    name="ptAmount"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="text-xs">Fixed PT Amount (₹)</FormLabel>
                                            <FormControl>
                                                <Input type="number" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="ptMinGross"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="text-xs">Min Gross Threshold (₹)</FormLabel>
                                            <FormControl>
                                                <Input type="number" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>
                        )}
                    </div>

                    {/* TDS */}
                    <div className="space-y-3 rounded-lg border p-3.5">
                        <FormField
                            control={form.control}
                            name="tdsEnabled"
                            render={({ field }) => (
                                <FormItem className="flex items-center justify-between space-y-0">
                                    <div>
                                        <FormLabel className="text-sm font-semibold">TDS (Income Tax)</FormLabel>
                                        <FormDescription className="text-xs">
                                            Flat percentage TDS deduction on monthly gross pay.
                                        </FormDescription>
                                    </div>
                                    <FormControl>
                                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                                    </FormControl>
                                </FormItem>
                            )}
                        />
                        {tdsOn && (
                            <FormField
                                control={form.control}
                                name="tdsPercent"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel className="text-xs">TDS Rate (%)</FormLabel>
                                        <FormControl>
                                            <Input type="number" step="0.1" {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        )}
                    </div>
                </form>
            </Form>
        </ResponsiveModal>
    );
}
