import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMyStudentIdCard,
  getMyCorrectionConfig,
  getMyCorrectionHistory,
  submitMyCorrectionRequest,
  type ProfileCorrectionRequestItem,
} from '@/features/portal/api/idCardApi';
import { StudentIdCardView } from '@/features/portal/components/StudentIdCardView';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ShieldCheck,
  AlertCircle,
  Clock,
  CheckCircle2,
  XCircle,
  Lock,
  Edit3,
  RefreshCw,
  FileText,
  UserCheck,
  History,
  Info,
  Calendar as CalendarIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { getApiErrorMessage } from '@/lib/errorUtils';

export default function StudentIdCardPage() {
  const queryClient = useQueryClient();

  // Dialog & Form State
  const [isCorrectionDialogOpen, setIsCorrectionDialogOpen] = useState(false);
  const [selectedField, setSelectedField] = useState<string>('bloodGroup');
  const [correctionValues, setCorrectionValues] = useState<Record<string, string>>({});
  const [correctionReason, setCorrectionReason] = useState<string>('');

  // 1. Fetch student's verified ID card data
  const {
    data: idCardResponse,
    isLoading: isLoadingCard,
    isError: isCardError,
    error: cardError,
    refetch: refetchCard,
  } = useQuery({
    queryKey: ['student-portal', 'my-id-card'],
    queryFn: getMyStudentIdCard,
    staleTime: 1000 * 60 * 15,
    gcTime: 1000 * 60 * 60,
  });

  // 2. Fetch correction config (permissions, allowed editable fields, locked fields)
  const {
    data: configData,
    isLoading: isLoadingConfig,
  } = useQuery({
    queryKey: ['student-portal', 'profile-corrections', 'config'],
    queryFn: getMyCorrectionConfig,
    staleTime: 1000 * 60 * 30,
  });

  // 3. Fetch correction history timeline
  const {
    data: correctionHistory = [],
    isLoading: isLoadingHistory,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['student-portal', 'profile-corrections', 'history'],
    queryFn: getMyCorrectionHistory,
    staleTime: 1000 * 60 * 5,
  });

  // 4. Mutation to submit correction request
  const submitMutation = useMutation({
    mutationFn: submitMyCorrectionRequest,
    onSuccess: () => {
      toast.success('Correction request submitted successfully! Administration will review your update.');
      setIsCorrectionDialogOpen(false);
      setCorrectionValues({});
      setCorrectionReason('');
      queryClient.invalidateQueries({ queryKey: ['student-portal', 'profile-corrections', 'history'] });
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, 'Failed to submit correction request'));
    },
  });

  const card = idCardResponse?.card;
  const canEdit = configData?.canRequestCorrection ?? false;

  const allowedFields = configData?.allowedFields || [
    { key: 'bloodGroup', label: 'Blood Group', description: 'Emergency medical identification' },
    { key: 'emergencyContact', label: 'Emergency Contact Phone', description: 'Primary contact for medical alerts' },
    { key: 'currentAddress', label: 'Residential Address', description: 'Official registered address for transport' },
    { key: 'medicalNotes', label: 'Medical Notes & Allergies', description: 'Special dietary or medical instructions' },
    { key: 'dob', label: 'Date of Birth', description: 'Birthdate adjustment' },
  ];

  const lockedFields = configData?.lockedFields || [
    { key: 'admissionNumber', label: 'Admission Number', reason: 'Fixed statutory ledger identifier' },
    { key: 'rollNumber', label: 'Roll Number', reason: 'Assigned automatically per classroom section register' },
    { key: 'className', label: 'Class / Grade', reason: 'Controlled by annual academic promotion engine' },
    { key: 'section', label: 'Class Section', reason: 'Controlled by institutional administration' },
    { key: 'academicYear', label: 'Academic Session', reason: 'System academic session parameter' },
    { key: 'fullName', label: 'Legal Student Name', reason: 'Requires formal administrative Gazette re-verification' },
  ];

  const getCurrentValueOfField = (fieldKey: string): string => {
    if (!card) return '';
    switch (fieldKey) {
      case 'bloodGroup':
        return card.bloodGroup || '';
      case 'emergencyContact':
        return card.emergencyContact || '';
      case 'currentAddress':
        return card.address || '';
      case 'dob':
        return card.dob || '';
      default:
        return '';
    }
  };

  const handleOpenCorrection = (initialField?: string) => {
    if (!canEdit) {
      toast.error('Profile correction requests are currently locked for your account by administration.');
      return;
    }
    const targetField = initialField || selectedField;
    setSelectedField(targetField);
    const currentVal = getCurrentValueOfField(targetField);
    setCorrectionValues((prev) => ({ ...prev, [targetField]: prev[targetField] || currentVal }));
    setIsCorrectionDialogOpen(true);
  };

  const handleFieldChange = (key: string, val: string) => {
    setCorrectionValues((prev) => ({ ...prev, [key]: val }));
  };

  const handleSubmitCorrection = () => {
    const val = correctionValues[selectedField]?.trim();
    const currentVal = getCurrentValueOfField(selectedField).trim();

    if (!val) {
      toast.error('Please enter the requested corrected value.');
      return;
    }

    if (val.toLowerCase() === currentVal.toLowerCase()) {
      toast.error('The requested value is identical to the current master value. Please enter a different value.');
      return;
    }

    if (!correctionReason.trim()) {
      toast.error('Please provide a specific reason explaining why this data needs correction.');
      return;
    }

    submitMutation.mutate({
      changes: {
        [selectedField]: val,
      },
      reason: correctionReason.trim(),
    });
  };

  const getStatusBadge = (status: ProfileCorrectionRequestItem['status']) => {
    switch (status) {
      case 'APPROVED':
        return (
          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1 text-xs font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5" /> Approved & Synced
          </Badge>
        );
      case 'REJECTED':
        return (
          <Badge className="bg-destructive/15 text-destructive border-destructive/30 gap-1 text-xs font-semibold">
            <XCircle className="w-3.5 h-3.5" /> Declined
          </Badge>
        );
      case 'PENDING':
      default:
        return (
          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 gap-1 text-xs font-semibold">
            <Clock className="w-3.5 h-3.5 text-amber-500 animate-spin" style={{ animationDuration: '3s' }} /> Awaiting Review
          </Badge>
        );
    }
  };

  return (
    <div className="space-y-6 w-full max-w-7xl mx-auto px-2 sm:px-4">
      {/* Page Header */}
      <PageHeader
        title="My ID Card"
        description="Official institutional digital ID card synchronized with student master records, complete with data verification and correction request workflow."
      >
        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={() => handleOpenCorrection()}
            disabled={!canEdit || !card}
            className="gap-2 shadow-xs"
          >
            <Edit3 className="w-4 h-4" />
            <span>Request Data Correction</span>
          </Button>
        </div>
      </PageHeader>

      {/* Permission Locked Banner if disabled */}
      {!canEdit && !isLoadingConfig && (
        <Card className="border-amber-500/30 bg-amber-500/10">
          <CardContent className="p-4 flex items-start gap-3 text-amber-900 dark:text-amber-200">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="text-xs space-y-1">
              <p className="font-semibold text-sm">Self-Service Profile Correction Is Disabled</p>
              <p className="opacity-90 leading-relaxed">
                Administrative policy has temporarily locked student self-correction requests. To correct any information shown on your ID card, please contact the campus administrative desk directly.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Loading Skeleton */}
      {isLoadingCard && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 flex flex-col items-center">
            <Skeleton className="h-[280px] w-full max-w-[420px] rounded-2xl" />
          </div>
          <div className="lg:col-span-5 space-y-4 w-full">
            <Skeleton className="h-44 w-full rounded-xl" />
            <Skeleton className="h-56 w-full rounded-xl" />
          </div>
        </div>
      )}

      {/* Error State */}
      {isCardError && !isLoadingCard && (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-6">
            <EmptyState
              icon={AlertCircle}
              title="Unable to Load Student ID Card"
              description={
                (cardError && typeof cardError === 'object' && 'response' in cardError
                  ? (cardError as { response?: { data?: { message?: string } } }).response?.data?.message
                  : undefined) ||
                'Could not retrieve student credentials. Ensure your student enrollment is active for the current academic session.'
              }
              actionLabel="Retry Fetch"
              onAction={() => refetchCard()}
            />
          </CardContent>
        </Card>
      )}

      {/* Empty State */}
      {!isLoadingCard && !isCardError && !card && (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={UserCheck}
              title="No Active Student Profile Found"
              description="Your account is not linked to an active student enrollment record for this academic year."
            />
          </CardContent>
        </Card>
      )}

      {/* Main Content View */}
      {!isLoadingCard && !isCardError && card && (
        <div className="space-y-6">
          {/* Top Grid: ID Card Component on Left, Data Sync & Master Record on Right */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: CR80 ID Card Display */}
            <div className="lg:col-span-7 flex flex-col items-center justify-center p-4 sm:p-6 bg-muted/20 border border-border/60 rounded-2xl shadow-xs">
              <div className="w-full flex items-center justify-between pb-3 mb-2 border-b border-border/50 text-xs">
                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 gap-1 font-semibold text-xs py-0.5">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified Digital ID
                </Badge>
                <span className="text-muted-foreground font-medium text-[11px]">
                  CR80 Landscape (85.6 × 54mm)
                </span>
              </div>

              {/* Exact Card Component matching Teachers Portal */}
              <div className="w-full py-2 flex justify-center">
                <StudentIdCardView card={card} template={idCardResponse?.template} />
              </div>

              <p className="text-xs text-muted-foreground text-center mt-3 max-w-md">
                Official digital photo identity card cryptographically linked with institutional enrollment parameters.
              </p>
            </div>

            {/* Right: Interactive Sync Prompt & Master Data Inspection */}
            <div className="lg:col-span-5 space-y-4">
              {/* Question: "Do you want to sync / correct this data?" */}
              <Card className="border-primary/30 bg-primary/5 shadow-xs">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm sm:text-base flex items-center gap-2 text-primary font-bold">
                      <RefreshCw className="w-4 h-4" />
                      Do you want to sync / correct this data?
                    </CardTitle>
                    <Badge variant="outline" className="border-primary/40 text-primary text-[10px]">
                      Live Master Record
                    </Badge>
                  </div>
                  <CardDescription className="text-xs text-muted-foreground">
                    If any detail printed on your ID card is inaccurate or outdated, submit a correction request for administrative sync.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 pt-0">
                  <div className="p-3 bg-background rounded-lg border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-foreground">Discrepancy in credentials?</p>
                      <p className="text-[11px] text-muted-foreground">Submit corrected details directly to the administration</p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => handleOpenCorrection()}
                      disabled={!canEdit}
                      className="gap-1.5 shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Sync / Correct</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Master Record Data Details */}
              <Card className="border-border/60 shadow-xs">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-bold flex items-center gap-2">
                    <FileText className="w-4 h-4 text-primary" />
                    Current Synced Student Master Record
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Values currently registered in the school database used to generate this ID card.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs pt-0">
                  {/* Allowed / Editable Fields */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold text-primary uppercase tracking-wider flex items-center gap-1">
                        <Edit3 className="w-3 h-3" /> Editable Fields (Self-Service)
                      </p>
                      <span className="text-[10px] text-muted-foreground">Tap icon to edit</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {/* Blood Group */}
                      <div className="p-2.5 rounded-lg bg-muted/30 border border-border/50 flex flex-col justify-between">
                        <span className="text-muted-foreground text-[11px]">Blood Group</span>
                        <div className="flex items-center justify-between mt-1">
                          <span className="font-semibold text-foreground">{card.bloodGroup || 'Not Specified'}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-primary"
                            onClick={() => handleOpenCorrection('bloodGroup')}
                            disabled={!canEdit}
                            title="Edit Blood Group"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Emergency Contact */}
                      <div className="p-2.5 rounded-lg bg-muted/30 border border-border/50 flex flex-col justify-between">
                        <span className="text-muted-foreground text-[11px]">Emergency Contact</span>
                        <div className="flex items-center justify-between mt-1">
                          <span className="font-semibold text-foreground font-mono truncate max-w-[120px]" title={card.emergencyContact}>
                            {card.emergencyContact || 'Not Specified'}
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-primary"
                            onClick={() => handleOpenCorrection('emergencyContact')}
                            disabled={!canEdit}
                            title="Edit Emergency Contact"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Date of Birth */}
                      <div className="p-2.5 rounded-lg bg-muted/30 border border-border/50 flex flex-col justify-between">
                        <span className="text-muted-foreground text-[11px]">Date of Birth</span>
                        <div className="flex items-center justify-between mt-1">
                          <span className="font-semibold text-foreground">{card.dob || 'Not Specified'}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-primary"
                            onClick={() => handleOpenCorrection('dob')}
                            disabled={!canEdit}
                            title="Edit DOB"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Address */}
                      <div className="col-span-1 sm:col-span-2 p-2.5 rounded-lg bg-muted/30 border border-border/50 flex flex-col justify-between">
                        <span className="text-muted-foreground text-[11px]">Residential Address</span>
                        <div className="flex items-start justify-between mt-1">
                          <span className="font-semibold text-foreground text-[11px] leading-snug line-clamp-2">
                            {card.address || 'Address not registered'}
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 shrink-0 ml-1 text-muted-foreground hover:text-primary"
                            onClick={() => handleOpenCorrection('currentAddress')}
                            disabled={!canEdit}
                            title="Edit Address"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* System Locked Fields */}
                  <div className="pt-2 border-t border-border/40 space-y-2">
                    <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Protected Administrative Fields (Locked)
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="p-2 rounded-md bg-muted/15 border border-dashed border-border/60">
                        <span className="text-muted-foreground">Full Legal Name:</span>
                        <p className="font-medium text-foreground truncate">{card.fullName}</p>
                      </div>
                      <div className="p-2 rounded-md bg-muted/15 border border-dashed border-border/60">
                        <span className="text-muted-foreground">Admission No:</span>
                        <p className="font-medium text-foreground font-mono">{card.admissionNumber}</p>
                      </div>
                      <div className="p-2 rounded-md bg-muted/15 border border-dashed border-border/60">
                        <span className="text-muted-foreground">Roll No:</span>
                        <p className="font-medium text-foreground">{card.rollNumber || 'N/A'}</p>
                      </div>
                      <div className="p-2 rounded-md bg-muted/15 border border-dashed border-border/60">
                        <span className="text-muted-foreground">Class & Section:</span>
                        <p className="font-medium text-foreground">{card.className} - {card.section}</p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Change History Timeline Section */}
          <Card className="border-border/60 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/40">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2">
                    <History className="w-4.5 h-4.5 text-primary" />
                    Correction Request History & Change Log
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Immutable log of all profile correction requests, administrator reviews, and synced updates.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => refetchHistory()}
                  disabled={isLoadingHistory}
                  className="gap-1.5 text-xs self-start sm:self-auto"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`} />
                  <span>Refresh Log</span>
                </Button>
              </div>
            </CardHeader>

            <CardContent className="pt-4">
              {isLoadingHistory ? (
                <div className="space-y-3">
                  <Skeleton className="h-16 w-full rounded-lg" />
                  <Skeleton className="h-16 w-full rounded-lg" />
                </div>
              ) : correctionHistory.length === 0 ? (
                <div className="text-center py-8 px-4 text-muted-foreground">
                  <CheckCircle2 className="w-10 h-10 mx-auto text-muted-foreground/30 mb-2" />
                  <p className="text-sm font-semibold text-foreground">No correction requests submitted</p>
                  <p className="text-xs max-w-sm mx-auto mt-1">
                    Your digital student ID card data matches the approved school master record. If you spot any incorrect details, use the button above to request a correction.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {correctionHistory.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 sm:p-4 rounded-xl border border-border/60 bg-muted/10 space-y-3 text-xs transition-colors hover:bg-muted/20"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2.5">
                        <div className="flex items-center gap-2">
                          {getStatusBadge(item.status)}
                          <span className="text-[11px] text-muted-foreground">
                            Submitted on {new Date(item.createdAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        {item.reviewedAt && (
                          <span className="text-[11px] text-muted-foreground">
                            Reviewed on {new Date(item.reviewedAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        )}
                      </div>

                      {/* Changed Fields Summary */}
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold text-foreground/80">Requested Field Changes:</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {Object.entries(item.requestedChanges || {}).map(([key, change]) => (
                            <div key={key} className="p-2 rounded-lg bg-background border border-border/50">
                              <span className="font-semibold text-primary capitalize text-[11px]">
                                {key.replace(/([A-Z])/g, ' $1')}:
                              </span>
                              <div className="flex items-center gap-2 mt-1 text-[11px]">
                                <span className="line-through text-muted-foreground">
                                  {change.currentValue || '(blank)'}
                                </span>
                                <span className="text-muted-foreground">→</span>
                                <span className="font-semibold text-foreground">
                                  {change.requestedValue}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Reason */}
                      <div className="text-[11px] text-muted-foreground bg-muted/30 p-2.5 rounded-lg border border-border/40">
                        <strong className="text-foreground/90 font-medium">Reason: </strong>
                        {item.reason}
                      </div>

                      {/* Reviewer Note if available */}
                      {item.reviewerNote && (
                        <div className="text-[11px] p-2.5 rounded-lg border border-primary/20 bg-primary/5 text-primary">
                          <strong className="font-semibold">Administrator Note: </strong>
                          {item.reviewerNote}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Interactive Correction Request Dialog (Exclusive Shadcn/ui) */}
      <Dialog open={isCorrectionDialogOpen} onOpenChange={setIsCorrectionDialogOpen}>
        <DialogContent className="w-[95vw] max-w-[500px] p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Edit3 className="w-5 h-5 text-primary" />
              Request Data Correction
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select which field is incorrect, enter the updated value, and provide a clear reason for the administrative review.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Field Selector with Shadcn Select */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Select Field to Correct *</Label>
              <Select
                value={selectedField}
                onValueChange={(key) => {
                  setSelectedField(key);
                  const currentVal = getCurrentValueOfField(key);
                  setCorrectionValues((prev) => ({ ...prev, [key]: prev[key] || currentVal }));
                }}
              >
                <SelectTrigger className="w-full h-9 text-xs">
                  <SelectValue placeholder="Select field to correct" />
                </SelectTrigger>
                <SelectContent>
                  {allowedFields.map((f) => (
                    <SelectItem key={f.key} value={f.key} className="text-xs">
                      <div className="flex flex-col text-left">
                        <span className="font-medium text-foreground">{f.label}</span>
                        {f.description && (
                          <span className="text-[11px] text-muted-foreground">{f.description}</span>
                        )}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Current vs Requested Value */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-muted/30 border border-border/50">
              <div>
                <Label className="text-[11px] text-muted-foreground">Current Master Value</Label>
                <div className="mt-1 font-semibold text-foreground text-xs p-2 bg-background rounded-md border border-border/40 truncate">
                  {getCurrentValueOfField(selectedField) || '<Blank / Not Specified>'}
                </div>
              </div>

              <div>
                <Label className="text-[11px] font-semibold text-primary">Requested Value *</Label>
                {selectedField === 'dob' ? (
                  /* Specialized Shadcn Popover + Calendar Date Picker */
                  <div className="mt-1">
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full h-8 px-2.5 text-xs justify-start font-normal text-left bg-background border-input"
                        >
                          <CalendarIcon className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                          {correctionValues[selectedField] ? (
                            <span className="font-semibold text-foreground">
                              {new Date(correctionValues[selectedField]).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Select birth date</span>
                          )}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 z-60" align="start">
                        <Calendar
                          mode="single"
                          selected={correctionValues[selectedField] ? new Date(correctionValues[selectedField]) : undefined}
                          onSelect={(date) => {
                            if (date) {
                              const yyyy = date.getFullYear();
                              const mm = String(date.getMonth() + 1).padStart(2, '0');
                              const dd = String(date.getDate()).padStart(2, '0');
                              handleFieldChange(selectedField, `${yyyy}-${mm}-${dd}`);
                            }
                          }}
                          disabled={(date) => date > new Date() || date < new Date('1990-01-01')}
                          captionLayout="dropdown"
                          startMonth={new Date(1995, 0)}
                          endMonth={new Date()}
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                ) : selectedField === 'bloodGroup' ? (
                  /* Specialized Shadcn Select for Blood Group */
                  <div className="mt-1">
                    <Select
                      value={correctionValues[selectedField] || ''}
                      onValueChange={(val) => handleFieldChange(selectedField, val)}
                    >
                      <SelectTrigger className="w-full h-8 text-xs bg-background">
                        <SelectValue placeholder="Select blood group" />
                      </SelectTrigger>
                      <SelectContent className="z-60">
                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                          <SelectItem key={bg} value={bg} className="text-xs font-semibold">
                            {bg}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  /* Standard Shadcn Input for text fields like emergency contact or address */
                  <Input
                    className="mt-1 h-8 text-xs font-semibold bg-background"
                    placeholder={
                      selectedField === 'emergencyContact'
                        ? 'e.g. 9876543210'
                        : 'Enter corrected value'
                    }
                    value={correctionValues[selectedField] || ''}
                    onChange={(e) => handleFieldChange(selectedField, e.target.value)}
                  />
                )}
              </div>
            </div>

            {/* Reason */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Reason for Correction *</Label>
              <Textarea
                placeholder="Explain why this data is incorrect and requires updating..."
                rows={3}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                className="text-xs resize-none"
              />
            </div>

            {/* Protected Fields Notice */}
            <div className="p-2.5 rounded-lg border border-border/60 bg-muted/15 flex items-start gap-2 text-[11px] text-muted-foreground">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary" />
              <span>
                <strong>Institutional Protected Fields ({lockedFields.length}):</strong> Admission Number, Section, and Legal Name cannot be self-edited here and require physical office verification.
              </span>
            </div>
          </div>

          <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCorrectionDialogOpen(false)}
              disabled={submitMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSubmitCorrection}
              disabled={submitMutation.isPending}
              className="gap-1.5"
            >
              {submitMutation.isPending && <Clock className="w-3.5 h-3.5 animate-spin" />}
              Submit Correction Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
