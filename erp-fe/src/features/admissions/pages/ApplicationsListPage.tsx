import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useListApplications, useListForms, useToggleFormStatus, useBulkToggleFormStatus, useCollectAdmissionFee, useConvertApplicationOneClick } from '../api/admissionApi';
import { ProcessApplicationModal } from '../components/ProcessApplicationModal';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { CopyLinkButton } from '../components/CopyLinkButton';
import type { AdmissionApplication, AdmissionForm } from '../../../types/erp';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Search, AlertCircle, Plus } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from "../../../components/ui/alert";
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import { getApiErrorMessage } from '@/lib/errorUtils';
import { useSessionMode } from '@/hooks/useSessionMode';

export function ApplicationsListPage() {
    const { isReadOnly } = useSessionMode();
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [searchTerm, setSearchTerm] = useState('');

    // Modal state
    const [modalOpen, setModalOpen] = useState(false);
    const [selectedApp, setSelectedApp] = useState<AdmissionApplication | null>(null);

    // Form selection & actions
    const [selectedFormIds, setSelectedFormIds] = useState<string[]>([]);
    const toggleFormStatusMutation = useToggleFormStatus();
    const bulkToggleFormStatusMutation = useBulkToggleFormStatus();
    const collectFeeMutation = useCollectAdmissionFee();
    const convertOneClickMutation = useConvertApplicationOneClick();

    const [feeModalApp, setFeeModalApp] = useState<(AdmissionApplication & { admissionFeeStatus?: string; admissionFeeAmount?: number | string }) | null>(null);
    const [feeAmount, setFeeAmount] = useState('1000');
    const [feeMode, setFeeMode] = useState('CASH');
    const [feeRef, setFeeRef] = useState('');

    const [convertModalApp, setConvertModalApp] = useState<(AdmissionApplication & { admissionFeeStatus?: string; admissionFeeAmount?: number | string }) | null>(null);
    const [convertInvoiceAmount, setConvertInvoiceAmount] = useState('');

    // Filter params
    const queryParams = {
        ...(statusFilter !== 'all' && { status: statusFilter }),
    };

    const { data, isLoading, error } = useListApplications(queryParams);
    const applications: AdmissionApplication[] = Array.isArray(data?.data) ? data.data : (data?.data?.applications || []);

    const { data: formsData, isLoading: isLoadingForms } = useListForms();
    const forms: AdmissionForm[] = formsData?.data?.forms || [];

    const filteredApplications = applications.filter(app => {
        if (!searchTerm) return true;
        const searchLower = searchTerm.toLowerCase();
        return (
            app.studentFirstName.toLowerCase().includes(searchLower) ||
            app.studentLastName.toLowerCase().includes(searchLower) ||
            app.parentEmail.toLowerCase().includes(searchLower)
        );
    });

    const handleToggleFormStatus = (formId: string) => {
        toggleFormStatusMutation.mutate(formId, {
            onSuccess: () => {
                toast.success('Form status updated');
                setSelectedFormIds(prev => prev.filter(id => id !== formId));
            },
            onError: (err: unknown) => {
                toast.error(getApiErrorMessage(err, 'Failed to update form status'));
            }
        });
    };

    const handleBulkToggleFormStatus = (isActive: boolean) => {
        if (selectedFormIds.length === 0) return;
        bulkToggleFormStatusMutation.mutate({ ids: selectedFormIds, isActive }, {
            onSuccess: () => {
                toast.success(`Forms ${isActive ? 'activated' : 'deactivated'} successfully`);
                setSelectedFormIds([]);
            },
            onError: (err: unknown) => {
                toast.error(getApiErrorMessage(err, 'Failed to update forms'));
            }
        });
    };

    const handleSelectForm = (id: string, checked: boolean) => {
        if (checked) {
            setSelectedFormIds(prev => [...prev, id]);
        } else {
            setSelectedFormIds(prev => prev.filter(formId => formId !== id));
        }
    };

    const handleSelectAllForms = (checked: boolean) => {
        if (checked) {
            setSelectedFormIds(forms.map((f) => f.id));
        } else {
            setSelectedFormIds([]);
        }
    };

    const openProcessModal = (app: AdmissionApplication) => {
        setSelectedApp(app);
        setModalOpen(true);
    };

    const getStatusBadge = (status: string) => {
        switch (status) {
            case 'Admitted': return <Badge className="bg-green-500 hover:bg-green-600">Admitted</Badge>;
            case 'Rejected': return <Badge variant="destructive">Rejected</Badge>;
            default: return <Badge variant="secondary" className="bg-yellow-100 text-yellow-800 hover:bg-yellow-200">Pending</Badge>;
        }
    };

    return (
        <div className="container mx-auto py-8">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Admission Applications</h1>
                    <p className="text-muted-foreground mt-1">
                        Review and manage incoming student admission applications.
                    </p>
                </div>
                {!isReadOnly && (
                    <Button asChild>
                        <Link to="/dashboard/admissions/generate">
                            <Plus className="mr-2 h-4 w-4" />
                            Generate Form
                        </Link>
                    </Button>
                )}
            </div>

            <Tabs defaultValue="applications" className="space-y-6">
                <TabsList>
                    <TabsTrigger value="applications">Applications</TabsTrigger>
                    <TabsTrigger value="forms">Generated Links</TabsTrigger>
                </TabsList>
                
                <TabsContent value="applications" className="space-y-6">
                    <Card className="mb-6">
                <CardContent className="pt-6 pb-4">
                    <div className="flex flex-col md:flex-row gap-4 items-end">
                        <div className="space-y-2 w-full md:w-1/3">
                            <label className="text-sm font-medium">Search</label>
                            <div className="relative">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Search by name or email..."
                                    className="pl-8"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </div>
                        </div>
                        <div className="space-y-2 w-full md:w-48">
                            <label className="text-sm font-medium">Status</label>
                            <Select value={statusFilter} onValueChange={setStatusFilter}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Filter by status" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Applications</SelectItem>
                                    <SelectItem value="Pending">Pending</SelectItem>
                                    <SelectItem value="Admitted">Admitted</SelectItem>
                                    <SelectItem value="Rejected">Rejected</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardContent className="p-0">
                    {isLoading ? (
                        <div className="p-6 space-y-4">
                            {[...Array(5)].map((_, i) => (
                                <div key={i} className="flex items-center space-x-4">
                                    <Skeleton className="h-12 w-full" />
                                </div>
                            ))}
                        </div>
                    ) : error ? (
                        <div className="p-6">
                            <Alert variant="destructive">
                                <AlertCircle className="h-4 w-4" />
                                <AlertTitle>Error</AlertTitle>
                                <AlertDescription>
                                    {getApiErrorMessage(error, 'Failed to load applications. Please try again.')}
                                </AlertDescription>
                            </Alert>
                        </div>
                    ) : filteredApplications.length === 0 ? (
                        <div className="flex justify-center items-center h-64 text-muted-foreground">
                            <p>No applications found matching your criteria.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader className="text-xs text-muted-foreground uppercase bg-muted/50">
                                    <TableRow>
                                        <TableHead className="px-6 py-4 font-medium">Student Name</TableHead>
                                        <TableHead className="px-6 py-4 font-medium">Class / Section</TableHead>
                                        <TableHead className="px-6 py-4 font-medium">Parent Contact</TableHead>
                                        <TableHead className="px-6 py-4 font-medium">Applied On</TableHead>
                                        <TableHead className="px-6 py-4 font-medium">Status</TableHead>
                                        <TableHead className="px-6 py-4 font-medium text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredApplications.map((app) => (
                                        <TableRow key={app.id} className="hover:bg-muted/30 transition-colors">
                                            <TableCell className="px-6 py-4 font-medium">
                                                {app.studentFirstName} {app.studentLastName}
                                                <div className="text-xs text-muted-foreground mt-1 font-normal">
                                                    DOB: {new Date(app.dateOfBirth).toLocaleDateString()}
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-6 py-4">
                                                {app.form?.classroom?.name || 'Unknown'} - {app.form?.classroom?.section || 'N/A'}
                                            </TableCell>
                                            <TableCell className="px-6 py-4">
                                                <div className="flex flex-col gap-1">
                                                    <span className="font-medium">{app.fatherName}</span>
                                                    <span className="text-xs text-muted-foreground">{app.primaryContactNumber}</span>
                                                    <span className="text-xs text-muted-foreground">{app.parentEmail}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-6 py-4 whitespace-nowrap">
                                                {new Date(app.createdAt).toLocaleDateString()}
                                            </TableCell>
                                            <TableCell className="px-6 py-4">
                                                <div className="flex flex-col gap-1 items-start">
                                                    {getStatusBadge(app.status)}
                                                    {(app as AdmissionApplication & { admissionFeeStatus?: string; admissionFeeAmount?: number | string }).admissionFeeStatus === 'PAID' ? (
                                                        <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-600 bg-emerald-500/10">
                                                            Fee Paid (₹{Number((app as AdmissionApplication & { admissionFeeAmount?: number | string }).admissionFeeAmount || 0).toLocaleString('en-IN')})
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="outline" className="text-[10px] border-amber-500/30 text-amber-600">
                                                            Fee Pending
                                                        </Badge>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-6 py-4 text-right">
                                                {!isReadOnly && app.status === 'Pending' && (
                                                    <div className="flex flex-wrap justify-end gap-2">
                                                        {(app as AdmissionApplication & { admissionFeeStatus?: string }).admissionFeeStatus !== 'PAID' && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={() => {
                                                                    setFeeModalApp(app);
                                                                    setFeeAmount('1000');
                                                                    setFeeMode('CASH');
                                                                    setFeeRef('');
                                                                }}
                                                            >
                                                                Collect Fee
                                                            </Button>
                                                        )}
                                                        <Button
                                                            size="sm"
                                                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                                            onClick={() => {
                                                                setConvertModalApp(app);
                                                                const existingAmt = Number((app as AdmissionApplication & { admissionFeeAmount?: number | string }).admissionFeeAmount || 0);
                                                                setConvertInvoiceAmount(existingAmt > 0 ? String(existingAmt) : '1500');
                                                            }}
                                                        >
                                                            One-Click Convert
                                                        </Button>
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="text-purple-600 border-purple-200 hover:text-purple-700 hover:bg-purple-50"
                                                            onClick={() => openProcessModal(app)}
                                                        >
                                                            Review
                                                        </Button>
                                                    </div>
                                                )}
                                                {app.status !== 'Pending' && (
                                                    <Button variant="ghost" size="sm">View Details</Button>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </CardContent>
            </Card>
            </TabsContent>

            <TabsContent value="forms">
                <Card>
                    <CardContent className="p-0">
                        {isLoadingForms ? (
                            <div className="p-6 space-y-4">
                                {[...Array(3)].map((_, i) => (
                                    <Skeleton key={i} className="h-12 w-full" />
                                ))}
                            </div>
                        ) : forms.length === 0 ? (
                            <div className="flex justify-center items-center h-64 text-muted-foreground">
                                <p>No generated forms found.</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                {!isReadOnly && selectedFormIds.length > 0 && (
                                    <div className="bg-muted/30 p-3 border-b flex items-center justify-between">
                                        <span className="text-sm font-medium">{selectedFormIds.length} forms selected</span>
                                        <div className="flex gap-2">
                                            <Button size="sm" onClick={() => handleBulkToggleFormStatus(true)} disabled={bulkToggleFormStatusMutation.isPending}>
                                                Activate Selected
                                            </Button>
                                            <Button size="sm" variant="destructive" onClick={() => handleBulkToggleFormStatus(false)} disabled={bulkToggleFormStatusMutation.isPending}>
                                                Deactivate Selected
                                            </Button>
                                        </div>
                                    </div>
                                )}
                                <Table>
                                    <TableHeader className="text-xs text-muted-foreground uppercase bg-muted/50">
                                        <TableRow>
                                            {!isReadOnly && (
                                                <TableHead className="px-6 py-4 font-medium w-12">
                                                    <Checkbox 
                                                        checked={selectedFormIds.length === forms.length && forms.length > 0}
                                                        onCheckedChange={(checked) => handleSelectAllForms(!!checked)}
                                                    />
                                                </TableHead>
                                            )}
                                            <TableHead className="px-6 py-4 font-medium">Classroom</TableHead>
                                            <TableHead className="px-6 py-4 font-medium">Created On</TableHead>
                                            <TableHead className="px-6 py-4 font-medium">Expires On</TableHead>
                                            <TableHead className="px-6 py-4 font-medium">Status</TableHead>
                                            <TableHead className="px-6 py-4 font-medium text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {forms.map((form) => {
                                            const isExpired = form.expiresAt ? new Date(form.expiresAt) < new Date() : false;
                                            const isActive = form.isActive && !isExpired;
                                            const publicUrl = `${window.location.origin}/public/admissions/${form.token}`;
                                            return (
                                                <TableRow key={form.id} className="hover:bg-muted/30 transition-colors">
                                                    {!isReadOnly && (
                                                        <TableCell className="px-6 py-4">
                                                            <Checkbox 
                                                                checked={selectedFormIds.includes(form.id)}
                                                                onCheckedChange={(checked) => handleSelectForm(form.id, !!checked)}
                                                            />
                                                        </TableCell>
                                                    )}
                                                    <TableCell className="px-6 py-4 font-medium">
                                                        {form.classroom?.name} {form.classroom?.section}
                                                        <div className="text-xs text-muted-foreground mt-1 font-normal">
                                                            {form.classroom?.academicYear}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="px-6 py-4 whitespace-nowrap">
                                                        {new Date(form.createdAt).toLocaleDateString()}
                                                    </TableCell>
                                                    <TableCell className="px-6 py-4 whitespace-nowrap">
                                                        {form.expiresAt ? new Date(form.expiresAt).toLocaleDateString() : 'Never'}
                                                    </TableCell>
                                                    <TableCell className="px-6 py-4">
                                                        {isActive ? (
                                                            <Badge className="bg-green-500 hover:bg-green-600">Active</Badge>
                                                        ) : (
                                                            <Badge variant="destructive">Inactive</Badge>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="px-6 py-4 flex justify-end gap-2">
                                                        {!isReadOnly && (
                                                            <Button 
                                                                variant="outline" 
                                                                size="sm"
                                                                onClick={() => handleToggleFormStatus(form.id)}
                                                                disabled={toggleFormStatusMutation.isPending || isExpired}
                                                            >
                                                                {form.isActive ? 'Deactivate' : 'Activate'}
                                                            </Button>
                                                        )}
                                                        {isActive && (
                                                            <CopyLinkButton link={publicUrl} variant="outline" />
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </TabsContent>
            </Tabs>

            {/* Modal */}
            <ProcessApplicationModal 
                isOpen={modalOpen} 
                onClose={() => setModalOpen(false)} 
                application={selectedApp} 
            />

            {/* Collect Admission Fee Modal */}
            <ResponsiveModal
                open={Boolean(feeModalApp)}
                onOpenChange={(open) => !open && setFeeModalApp(null)}
                title="Collect Admission Fee"
                description={feeModalApp ? `${feeModalApp.studentFirstName} ${feeModalApp.studentLastName}` : undefined}
                maxWidth="sm:max-w-md"
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setFeeModalApp(null)}>
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={collectFeeMutation.isPending || Number(feeAmount) <= 0}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                            onClick={() => {
                                if (!feeModalApp) return;
                                collectFeeMutation.mutate(
                                    {
                                        applicationId: feeModalApp.id,
                                        amount: Number(feeAmount),
                                        paymentMode: feeMode,
                                        referenceNumber: feeRef || undefined,
                                    },
                                    {
                                        onSuccess: () => {
                                            toast.success('Admission fee collected!');
                                            setFeeModalApp(null);
                                        },
                                        onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to collect fee')),
                                    }
                                );
                            }}
                        >
                            {collectFeeMutation.isPending ? 'Saving...' : 'Confirm Fee Payment'}
                        </Button>
                    </div>
                }
            >
                <div className="space-y-3 text-xs">
                    <div className="space-y-1">
                        <label className="font-semibold">Amount (₹)</label>
                        <Input type="number" value={feeAmount} onChange={(e) => setFeeAmount(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                        <label className="font-semibold">Payment Mode</label>
                        <Select value={feeMode} onValueChange={setFeeMode}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent position="popper">
                                <SelectItem value="CASH">Cash</SelectItem>
                                <SelectItem value="UPI">UPI</SelectItem>
                                <SelectItem value="CARD">Card</SelectItem>
                                <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1">
                        <label className="font-semibold">Reference / UTR (Optional)</label>
                        <Input placeholder="e.g. UPI-992104" value={feeRef} onChange={(e) => setFeeRef(e.target.value)} />
                    </div>
                </div>
            </ResponsiveModal>

            {/* One-Click Convert Modal */}
            <ResponsiveModal
                open={Boolean(convertModalApp)}
                onOpenChange={(open) => !open && setConvertModalApp(null)}
                title="One-Click Admission Conversion"
                description={convertModalApp ? `Convert ${convertModalApp.studentFirstName} ${convertModalApp.studentLastName} to an active Student` : undefined}
                maxWidth="sm:max-w-md"
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setConvertModalApp(null)}>
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={convertOneClickMutation.isPending}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                            onClick={() => {
                                if (!convertModalApp) return;
                                convertOneClickMutation.mutate(
                                    {
                                        applicationId: convertModalApp.id,
                                        invoiceAmount: Number(convertInvoiceAmount || 0) || undefined,
                                    },
                                    {
                                        onSuccess: (res) => {
                                            const d = res?.data;
                                            toast.success(
                                                `Admitted! Adm No: ${d?.admissionNumber || ''}, Roll No: ${d?.rollNumber || ''}${d?.invoice?.invoiceNumber ? `, Invoice: ${d.invoice.invoiceNumber}` : ''}`
                                            );
                                            setConvertModalApp(null);
                                        },
                                        onError: (err) => toast.error(getApiErrorMessage(err, 'Conversion failed')),
                                    }
                                );
                            }}
                        >
                            {convertOneClickMutation.isPending ? 'Converting...' : 'Convert to Student'}
                        </Button>
                    </div>
                }
            >
                <div className="space-y-3 text-xs">
                    <div className="rounded-xl border border-border/70 bg-muted/30 p-3 space-y-1">
                        <p className="font-semibold text-foreground">This one-click action will automatically:</p>
                        <ul className="list-disc pl-4 text-muted-foreground space-y-0.5">
                            <li>Create Student &amp; User login credentials</li>
                            <li>Generate Admission Number &amp; assign next Classroom Roll Number</li>
                            <li>Generate Admission Fee Invoice in the active academic session</li>
                        </ul>
                    </div>
                    <div className="space-y-1">
                        <label className="font-semibold">Admission Invoice Amount (₹, 0 to skip)</label>
                        <Input
                            type="number"
                            value={convertInvoiceAmount}
                            onChange={(e) => setConvertInvoiceAmount(e.target.value)}
                        />
                    </div>
                </div>
            </ResponsiveModal>
        </div>
    );
}
