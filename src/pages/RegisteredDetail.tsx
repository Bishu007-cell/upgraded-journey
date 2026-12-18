import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    ChevronLeft, Edit2, Trash2, Calendar,
    Clock, Activity, Landmark,
    Shield, Printer, Download
} from 'lucide-react';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import EditModal from '@/components/EditModal';
import { API_BASE_URL } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import {
    HoldToConfirmButton,
    LiquidHeart,
    ProgressButton,
    SkeletonCardGrid,
    VelocityTilt,
} from '@/components/motion';

interface Registration {
    id: number;
    fullName: string;
    email: string;
    phoneNumber: string;
    sex: string;
    educationLevel: string;
    educationPlace: string;
    age: number;
    yearOfService?: number;
    sector?: string;
    templateId?: number;
    templateName?: string;
    createdAt: string;
    updatedAt: string;
    [key: string]: any;
}

interface FormField {
    id: number;
    field_name: string;
    field_label: string;
    field_type: string;
    is_active: boolean;
}

// Helper to convert snake_case to camelCase
const snakeToCamel = (str: string): string => {
    return str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
};

const RegisteredDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [registration, setRegistration] = useState<Registration | null>(null);
    const [templateFields, setTemplateFields] = useState<FormField[]>([]);
    const [loading, setLoading] = useState(true);
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [editModalOpen, setEditModalOpen] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [pdfLoading, setPdfLoading] = useState(false);
    const [expandedFields, setExpandedFields] = useState<Record<string, boolean>>({});
    const [resolvedTemplateName, setResolvedTemplateName] = useState<string>('');
    const [bookmarked, setBookmarked] = useState(false);
    const { user } = useAuth();
    const { handleError, handleSuccess } = useApiErrorHandler();

    useEffect(() => {
        fetchData();
    }, [id]);

    useEffect(() => {
        setExpandedFields({});
    }, [id]);

    const fetchData = async () => {
        try {
            setLoading(true);
            setResolvedTemplateName('');
            const token = localStorage.getItem('auth_token');
            if (!token) return;

            // Fetch registration
            const response = await fetch(`${API_BASE_URL}/registrations/${id}`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();

            if (data.success) {
                setRegistration(data.data);
                const directTemplateName = String(
                    data.data.templateName ||
                    data.data.template_name ||
                    data.data.template ||
                    ''
                ).trim();
                if (directTemplateName) {
                    setResolvedTemplateName(directTemplateName);
                }

                // Fetch fields if there's a template
                if (data.data.templateId) {
                    if (!directTemplateName) {
                        try {
                            const templateResponse = await fetch(`${API_BASE_URL}/form-templates/${data.data.templateId}`, {
                                headers: { 'Authorization': `Bearer ${token}` },
                            });
                            const templateData = await templateResponse.json();
                            if (templateData?.success) {
                                const fetchedName = String(
                                    templateData?.data?.template_name ||
                                    templateData?.data?.templateName ||
                                    ''
                                ).trim();
                                if (fetchedName) {
                                    setResolvedTemplateName(fetchedName);
                                }
                            }
                        } catch {
                            // Keep UI stable; fields/details can still render even if template lookup fails.
                        }
                    }

                    const fieldsResponse = await fetch(`${API_BASE_URL}/form-templates/${data.data.templateId}/fields`, {
                        headers: { 'Authorization': `Bearer ${token}` },
                    });
                    const fieldsData = await fieldsResponse.json();
                    if (fieldsData.success) {
                        setTemplateFields(fieldsData.data.filter((f: any) => f.is_active));
                    }
                } else {
                    setTemplateFields([]);
                }
            }
        } catch (error: any) {
            handleError(error, 'Failed to load registration details');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async () => {
        setDeleteLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/registrations/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();
            if (data.success) {
                handleSuccess('Registration deleted successfully');
                navigate('/registered');
            }
        } catch (error: any) {
            handleError(error, 'Failed to delete registration');
        } finally {
            setDeleteLoading(false);
        }
    };

    const handleExportPdf = async () => {
        try {
            setPdfLoading(true);
            const token = localStorage.getItem('auth_token');
            if (!registration) return;

            const resolvedFullName = String(registration.fullName || registration.full_name || registration.name || '').trim();
            const registrationId = Number(registration.id);

            if (!Number.isFinite(registrationId) || registrationId <= 0) {
                throw new Error('Unable to determine registration id for PDF export');
            }

            const response = await fetch(`${API_BASE_URL}/registrations/export/pdf?registrationId=${registrationId}`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            if (!response.ok) {
                throw new Error('Failed to generate PDF report');
            }

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const safeName = (resolvedFullName || `registration_${registration.id || 'record'}`).replace(/\s+/g, '_');
            a.download = `${safeName}_${Date.now()}.pdf`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);

            handleSuccess('PDF Report generated successfully');
        } catch (error: any) {
            handleError(error, 'Failed to generate PDF report');
        } finally {
            setPdfLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="space-y-6">
                <div className="surface-panel p-5 h-16 animate-pulse" />
                <SkeletonCardGrid count={4} />
            </div>
        );
    }

    if (!registration) {
        return (
            <div className="text-center py-20">
                <Shield className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <h2 className="text-2xl font-bold text-foreground">Registration Not Found</h2>
                <p className="text-muted-foreground mt-2">The record you're looking for doesn't exist or you don't have access.</p>
                <button
                    onClick={() => navigate('/registered')}
                    className="mt-6 px-6 py-2 bg-blue-600 text-primary-foreground rounded-lg hover:bg-blue-700 transition-all"
                >
                    Back to List
                </button>
            </div>
        );
    }

    const isWoredaAdmin = user?.role === 'woreda_admin';
    const canEdit = !isWoredaAdmin || String((registration as any).auditStatus || '').toUpperCase() === 'PENDING';

    const fallbackFields: FormField[] = [
        { id: -1, field_name: 'full_name', field_label: 'Full Name', field_type: 'text', is_active: true },
        { id: -2, field_name: 'email', field_label: 'Email', field_type: 'email', is_active: true },
        { id: -3, field_name: 'phone_number', field_label: 'Phone Number', field_type: 'text', is_active: true },
        { id: -4, field_name: 'sex', field_label: 'Sex', field_type: 'dropdown', is_active: true },
        { id: -5, field_name: 'education_level', field_label: 'Education Level', field_type: 'text', is_active: true },
        { id: -6, field_name: 'education_place', field_label: 'Education Place', field_type: 'text', is_active: true },
        { id: -7, field_name: 'sector', field_label: 'Sector', field_type: 'dropdown', is_active: true },
        { id: -8, field_name: 'age', field_label: 'Age', field_type: 'number', is_active: true },
        { id: -9, field_name: 'year_of_service', field_label: 'Years of Service', field_type: 'number', is_active: true },
    ];

    const resolvedFields = templateFields.length > 0 ? templateFields : fallbackFields;
    const fieldsToShow = resolvedFields;
    const templateDisplayName =
        String(
            resolvedTemplateName ||
            registration.templateName ||
            registration.template_name ||
            registration.template ||
            ''
        ).trim() || 'Template';

    const fieldEntries = fieldsToShow.map((field) => {
        const value = registration[snakeToCamel(field.field_name)];
        return { field, value };
    });

    const getParentChildMeta = (field: FormField) => {
        if (field.field_type?.toLowerCase() !== 'number' || !field.field_label.includes(' - ')) return null;
        const [parentRaw, ...childParts] = field.field_label.split(' - ');
        const parent = parentRaw?.trim();
        const child = childParts.join(' - ').trim();
        if (!parent || !child) return null;
        return { parent, child };
    };

    const groupedParentFields = new Map<string, Array<{ field: FormField; value: unknown; child: string }>>();
    const orderedSections: Array<
        | { type: 'standalone'; field: FormField; value: unknown }
        | { type: 'group'; parent: string; children: Array<{ field: FormField; value: unknown; child: string }> }
    > = [];
    const addedGroupParents = new Set<string>();

    fieldEntries.forEach(({ field, value }) => {
        const relation = getParentChildMeta(field);
        if (!relation) {
            orderedSections.push({ type: 'standalone', field, value });
            return;
        }
        if (!groupedParentFields.has(relation.parent)) {
            groupedParentFields.set(relation.parent, []);
        }
        groupedParentFields.get(relation.parent)?.push({ field, value, child: relation.child });
        if (!addedGroupParents.has(relation.parent)) {
            const children = groupedParentFields.get(relation.parent) || [];
            orderedSections.push({ type: 'group', parent: relation.parent, children });
            addedGroupParents.add(relation.parent);
        }
    });

    const filledFieldsCount = fieldEntries.filter(({ value }) => value !== undefined && value !== null && String(value).trim() !== '').length;

    const toggleFieldExpansion = (fieldKey: string) => {
        setExpandedFields((prev) => ({
            ...prev,
            [fieldKey]: !prev[fieldKey],
        }));
    };

    const renderDynamicValue = (field: FormField, value: unknown, fieldKey: string) => {
        if (value === undefined || value === null || String(value).trim() === '') {
            return <p className="text-lg font-bold text-foreground">-</p>;
        }

        const fieldType = field.field_type?.toLowerCase();
        const rawValue = String(value);

        if (fieldType === 'email') {
            return (
                <a href={`mailto:${rawValue}`} className="text-lg font-bold text-blue-700 hover:text-blue-900 underline break-all">
                    {rawValue}
                </a>
            );
        }

        if (fieldType === 'dropdown') {
            return (
                <span className="inline-flex px-3 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold text-sm border border-blue-200">
                    {rawValue}
                </span>
            );
        }

        if (fieldType === 'number' || fieldType === 'numbers') {
            const numericValue = Number(value);
            const display = Number.isFinite(numericValue) ? numericValue.toLocaleString() : rawValue;
            return <p className="text-lg font-bold text-foreground">{display}</p>;
        }

        const isExpanded = !!expandedFields[fieldKey];
        const shouldShowToggle = rawValue.length > 220 || rawValue.split('\n').length > 5;

        return (
            <div>
                <p
                    className="text-lg font-bold text-foreground break-words whitespace-pre-wrap"
                    style={isExpanded ? undefined : {
                        display: '-webkit-box',
                        WebkitLineClamp: 5,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                    }}
                >
                    {rawValue}
                </p>
                {shouldShowToggle && (
                    <button
                        type="button"
                        onClick={() => toggleFieldExpansion(fieldKey)}
                        className="mt-2 text-sm font-semibold text-blue-600 hover:text-blue-800"
                    >
                        {isExpanded ? 'Read less' : 'Read more'}
                    </button>
                )}
            </div>
        );
    };

    return (
        <div className="w-full space-y-6 animate-skeleton-handoff">
            <div className="surface-panel p-4 md:p-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate('/registered')}
                        className="group w-fit"
                    >
                        <ChevronLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                        Back to Registrations
                    </Button>
                    <div className="flex flex-wrap items-center gap-2">
                        <LiquidHeart
                            liked={bookmarked}
                            onToggle={setBookmarked}
                            aria-label="Bookmark registration"
                        />
                        <ProgressButton
                            size="sm"
                            onClick={handleExportPdf}
                            loading={pdfLoading}
                            loadingLabel="Generating..."
                        >
                            <Download className="w-4 h-4" />
                            Export PDF
                        </ProgressButton>
                        <Button
                            variant="outline"
                            size="icon"
                            onClick={() => window.print()}
                            title="Print"
                        >
                            <Printer className="w-4 h-4" />
                        </Button>
                        {canEdit && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setEditModalOpen(true)}
                            >
                                <Edit2 className="w-4 h-4" />
                                Edit
                            </Button>
                        )}
                        <HoldToConfirmButton
                            size="sm"
                            variant="destructive"
                            onConfirm={() => setDeleteModalOpen(true)}
                            holdDurationMs={700}
                            holdLabel="Keep holding..."
                        >
                            <Trash2 className="w-4 h-4" />
                            Hold to Delete
                        </HoldToConfirmButton>
                    </div>
                </div>
            </div>

            <VelocityTilt maxTilt={3} className="surface-panel p-6 md:p-7">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Registration Detail</p>
                        <p className="text-sm text-muted-foreground mt-2">
                            Template: <span className="font-medium text-foreground">{templateDisplayName}</span>
                        </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3 min-w-[240px]">
                        <div className="rounded-xl border border-border bg-muted/50 p-3">
                            <p className="text-xs text-muted-foreground">Filled Fields</p>
                            <p className="text-xl font-semibold text-foreground mt-1">{filledFieldsCount}<span className="text-sm text-muted-foreground">/{fieldEntries.length}</span></p>
                        </div>
                        <div className="rounded-xl border border-border bg-muted/50 p-3">
                            <p className="text-xs text-muted-foreground">Created</p>
                            <p className="text-sm font-semibold text-foreground mt-1">{new Date(registration.createdAt).toLocaleDateString()}</p>
                            <p className="text-xs text-muted-foreground">{new Date(registration.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                        </div>
                    </div>
                </div>
            </VelocityTilt>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2">
                    <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden">
                        <div className="px-6 py-4 border-b border-border bg-muted/50">
                            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                                <Activity className="w-4 h-4 text-muted-foreground" />
                                Form Fields
                            </h3>
                        </div>
                        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                            {fieldEntries.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No dynamic fields available for this registration.</p>
                            ) : (
                                <>
                                    {orderedSections.map((section, index) => {
                                        if (section.type === 'group') {
                                            return (
                                                <div key={`parent-${section.parent}-${index}`} className="rounded-xl border border-border p-4 bg-muted/50 md:col-span-2">
                                                    <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                                                        {section.parent}
                                                        <span className="ml-2 text-[10px] text-slate-400">(number group)</span>
                                                    </p>
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                        {section.children.map(({ field, value, child }) => {
                                                            const numericValue = Number(value);
                                                            const displayValue = Number.isFinite(numericValue)
                                                                ? numericValue.toLocaleString()
                                                                : (value === undefined || value === null || String(value).trim() === '' ? '-' : String(value));
                                                            return (
                                                                <div key={field.id} className="rounded-lg border border-border bg-card text-card-foreground px-3 py-2">
                                                                    <p className="text-xs font-medium text-muted-foreground">{child}</p>
                                                                    <p className="text-sm font-semibold text-foreground mt-0.5">{displayValue}</p>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        }

                                        const { field, value } = section;
                                        const fieldKey = `${field.id}-${field.field_name}`;
                                        return (
                                            <div key={field.id} className="rounded-xl border border-border p-4 bg-card text-card-foreground">
                                                <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                                                    {field.field_label}
                                                    <span className="ml-2 text-[10px] text-slate-400">({field.field_type})</span>
                                                </p>
                                                {renderDynamicValue(field, value, fieldKey)}
                                            </div>
                                        );
                                    })}
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <div className="space-y-6">
                    <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm p-5">
                        <h3 className="text-sm font-semibold text-foreground mb-4">Record Info</h3>
                        <div className="space-y-4">
                            <div className="flex items-start gap-3">
                                <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center">
                                    <Calendar className="w-4 h-4 text-muted-foreground" />
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">Submitted</p>
                                    <p className="text-sm font-medium text-foreground">{new Date(registration.createdAt).toLocaleString()}</p>
                                </div>
                            </div>
                            <div className="flex items-start gap-3">
                                <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center">
                                    <Clock className="w-4 h-4 text-muted-foreground" />
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">Last Updated</p>
                                    <p className="text-sm font-medium text-foreground">{new Date(registration.updatedAt).toLocaleString()}</p>
                                </div>
                            </div>
                        </div>
                        <button
                            onClick={handleExportPdf}
                            disabled={pdfLoading}
                            className="w-full mt-5 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 text-sm font-medium transition-colors disabled:opacity-60"
                        >
                            <Download className={`w-4 h-4 ${pdfLoading ? 'animate-bounce' : ''}`} />
                            {pdfLoading ? 'Generating PDF...' : 'Download PDF'}
                        </button>
                    </div>

                    <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm p-5">
                        <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                            <Landmark className="w-4 h-4 text-muted-foreground" />
                            System Log
                        </h3>
                        <div className="space-y-3">
                            <div className="rounded-lg border border-border p-3 bg-muted/50">
                                <p className="text-xs font-semibold text-muted-foreground">Registration Created</p>
                                <p className="text-xs text-muted-foreground mt-1">Initial submission accepted by system.</p>
                            </div>
                            <div className="rounded-lg border border-border p-3 bg-muted/50">
                                <p className="text-xs font-semibold text-muted-foreground">Template Verified</p>
                                <p className="text-xs text-muted-foreground mt-1">Validated under template {registration.templateId || '-'}.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Modals */}
            <DeleteConfirmModal
                isOpen={deleteModalOpen}
                onClose={() => setDeleteModalOpen(false)}
                onConfirm={handleDelete}
                itemName={registration.fullName}
                loading={deleteLoading}
            />

            {editModalOpen && (
                <EditModal
                    registration={registration}
                    templateFields={templateFields}
                    onClose={() => setEditModalOpen(false)}
                    onSuccess={() => {
                        setEditModalOpen(false);
                        fetchData();
                    }}
                />
            )}
        </div>
    );
};

export default RegisteredDetail;
