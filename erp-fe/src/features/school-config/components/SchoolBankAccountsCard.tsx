import { useFieldArray, useFormContext } from "react-hook-form";
import { toast } from "sonner";
import { Landmark, Plus, Star, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form";

export function SchoolBankAccountsCard() {
    const { control, setValue, watch, trigger } = useFormContext();
    const { fields, append, remove } = useFieldArray({
        control,
        name: "bankAccounts",
    });

    const handleAddBank = async () => {
        if (fields.length > 0) {
            const lastIdx = fields.length - 1;
            const isValid = await trigger([
                `bankAccounts.${lastIdx}.bankName`,
                `bankAccounts.${lastIdx}.accountHolderName`,
                `bankAccounts.${lastIdx}.accountNumber`,
                `bankAccounts.${lastIdx}.ifscCode`,
            ]);
            if (!isValid) {
                toast.error("Please complete the current bank account details before adding another.");
                return;
            }
        }
        append({
            bankName: "",
            accountHolderName: "",
            accountNumber: "",
            ifscCode: "",
            branchName: "",
            upiId: "",
            isPrimary: fields.length === 0,
        });
    };

    return (
        <Card className="border-border shadow-sm rounded-xl">
            <CardHeader className="pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                            <Landmark className="h-5 w-5" />
                        </div>
                        <div>
                            <CardTitle className="text-base font-bold text-foreground">School Bank Accounts</CardTitle>
                            <CardDescription className="text-xs text-muted-foreground">
                                Add one or more institutional bank accounts for fee collection, invoices, and settlements.
                            </CardDescription>
                        </div>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="rounded-xl border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 font-semibold"
                        onClick={handleAddBank}
                    >
                        <Plus className="mr-1.5 h-3.5 w-3.5" />
                        Add Bank Account
                    </Button>
                </div>
            </CardHeader>

            <CardContent className="space-y-4">
                {fields.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 py-8 text-center text-xs text-muted-foreground">
                        No school bank accounts added yet. Click &ldquo;Add Bank Account&rdquo; to add your primary or secondary bank accounts.
                    </div>
                ) : (
                    fields.map((fieldItem, index) => {
                        const isPrimary = Boolean(watch(`bankAccounts.${index}.isPrimary`));
                        return (
                            <div
                                key={fieldItem.id}
                                className="space-y-4 rounded-xl border border-border/80 bg-muted/30 p-4"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-bold text-foreground">
                                            Bank Account #{index + 1}
                                        </span>
                                        {isPrimary && (
                                            <Badge variant="outline" className="bg-primary/15 text-primary border-primary/25 text-[10px] font-semibold">
                                                Primary
                                            </Badge>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        {!isPrimary && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="h-7 text-xs"
                                                onClick={() => {
                                                    fields.forEach((_, i) => {
                                                        setValue(`bankAccounts.${i}.isPrimary`, i === index, {
                                                            shouldDirty: true,
                                                        });
                                                    });
                                                }}
                                            >
                                                <Star className="mr-1 h-3 w-3" />
                                                Set Primary
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-7 w-7 text-destructive hover:text-destructive"
                                            onClick={() => remove(index)}
                                            aria-label="Remove bank account"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                    <FormField
                                        control={control}
                                        name={`bankAccounts.${index}.bankName`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">Bank Name</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="e.g. State Bank of India" {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={control}
                                        name={`bankAccounts.${index}.accountHolderName`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">Account Holder Name</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="e.g. Acme Public School Trust" {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={control}
                                        name={`bankAccounts.${index}.accountNumber`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">Account Number</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="e.g. 123456789012" {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={control}
                                        name={`bankAccounts.${index}.ifscCode`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">IFSC Code</FormLabel>
                                                <FormControl>
                                                    <Input
                                                        placeholder="e.g. SBIN0001234"
                                                        {...field}
                                                        onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={control}
                                        name={`bankAccounts.${index}.branchName`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">Branch Name (Optional)</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="e.g. Main Branch" {...field} value={field.value ?? ""} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={control}
                                        name={`bankAccounts.${index}.upiId`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-xs">UPI ID (Optional)</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="e.g. school@sbi" {...field} value={field.value ?? ""} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </div>
                            </div>
                        );
                    })
                )}
            </CardContent>
        </Card>
    );
}
