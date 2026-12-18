import React, { useState, useEffect, FormEvent } from 'react';
import { User, Mail, Phone, GraduationCap, Building2, Briefcase, Calendar, FileText, Upload, Download, Loader2, Layout, ArrowRight, CheckCircle2, FolderOpen, Layers, RotateCcw, FileSpreadsheet, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { useToast } from '@/components/ui/use-toast';
import ModernSelect from '@/components/ModernSelect';
import { Button } from '@/components/ui/button';
import { API_BASE_URL } from '@/services/api';
import { ProgressButton, TapPillGlide, SkeletonCardGrid, SkeletonHandoff } from '@/components/motion';

interface FormField {
    id: number;
    field_name: string;
    field_label: string;
    field_type: string;
    description: string;
    is_required: boolean;
    options?: Array<{ id: number; option_value: string }>;
    number_config?: { suffix?: string } | null | string;
}

interface FormTemplate {
    id: number;
    template_name: string;
    description: string;
    is_default?: boolean;
    group_id?: number | null;
    group_name?: string | null;
}

interface TemplateGroup {
    id: number;
    group_name: string;
}

const sanitizeFieldLabel = (label: string): string => label.replace(/\s0$/, '').trim();
const getNumberSuffix = (field: FormField): string => {
    const raw = field.number_config;
    if (!raw) return '';
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            return typeof parsed?.suffix === 'string' ? parsed.suffix.trim() : '';
        } catch (_err) {
            return '';
        }
    }
    return typeof raw.suffix === 'string' ? raw.suffix.trim() : '';
};

const DynamicRegistrationForm = () => {
    const { t } = useTranslation();
    const { handleError, handleSuccess } = useApiErrorHandler();
    const { toast } = useToast();

    const [template, setTemplate] = useState<FormTemplate | null>(null);
    const [selectedGroupId, setSelectedGroupId] = useState<string>('');
    const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
    const [templates, setTemplates] = useState<FormTemplate[]>([]);
    const [fields, setFields] = useState<FormField[]>([]);
    const [formData, setFormData] = useState<Record<string, any>>({});
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    // Bulk upload state
    const [showBulkUpload, setShowBulkUpload] = useState(false);
    const [bulkFile, setBulkFile] = useState<File | null>(null);
    const [bulkGroupId, setBulkGroupId] = useState<string>('');
    const [bulkTemplateId, setBulkTemplateId] = useState<string>('');
    const [bulkUploading, setBulkUploading] = useState(false);
    const [bulkUploadProgress, setBulkUploadProgress] = useState(0);
    const [templateGroups, setTemplateGroups] = useState<TemplateGroup[]>([]);
    const filteredTemplates = templates.filter((tmpl) => selectedGroupId && Number(tmpl.group_id || 0) === Number(selectedGroupId));

    useEffect(() => {
        fetchTemplateGroups();
        fetchTemplates();
    }, []);

    useEffect(() => {
        if (!template?.id) {
            setFields([]);
            setFormData({});
            return;
        }
        fetchActiveFields(template.id);
    }, [template?.id]);

    const fetchTemplates = async () => {
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/active`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();

            if (data.success && data.data.length > 0) {
                setTemplates(data.data);
                // Require explicit group -> template selection before rendering fields.
                setTemplate(null);
            }
        } catch (error: any) {
            handleError(error, t('pages.register.errors.loadTemplates'));
        } finally {
            setLoading(false);
        }
    };

    const fetchTemplateGroups = async () => {
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/groups`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();
            if (data.success) {
                setTemplateGroups(Array.isArray(data.data) ? data.data : []);
            } else {
                setTemplateGroups([]);
            }
        } catch (_error: any) {
            setTemplateGroups([]);
        }
    };

    const handleTemplateChange = (templateId: string) => {
        setSelectedTemplateId(templateId);
        const selectedTemplate = templates.find((t) => String(t.id) === String(templateId));
        if (!selectedTemplate) {
            setTemplate(null);
            setFields([]);
            setFormData({});
            return;
        }
        setTemplate(selectedTemplate);
        fetchActiveFields(selectedTemplate.id);
    };

    const fetchActiveFields = async (templateId: number) => {
        try {
            const token = localStorage.getItem('auth_token');
            const fieldsResponse = await fetch(
                `${API_BASE_URL}/form-templates/${templateId}/fields`,
                { headers: { 'Authorization': `Bearer ${token}` } }
            );
            const fieldsData = await fieldsResponse.json();

            if (fieldsData.success) {
                const activeFields = fieldsData.data.filter((f: any) => f.is_active === true || f.is_active === 1);

                for (const field of activeFields) {
                    if (field.field_type === 'dropdown') {
                        const optionsResponse = await fetch(
                            `${API_BASE_URL}/form-fields/${field.id}`,
                            { headers: { 'Authorization': `Bearer ${token}` } }
                        );
                        const optionsData = await optionsResponse.json();
                        if (optionsData.success && optionsData.data.options) {
                            field.options = optionsData.data.options;
                        }
                    }
                }

                setFields(activeFields);

                const initialData: Record<string, any> = {};
                activeFields.forEach((field: FormField) => {
                    initialData[field.field_name] = '';
                });
                setFormData(initialData);
            }
        } catch (error: any) {
            handleError(error, t('pages.register.errors.loadFieldConfig'));
        }
    };

    const handleBulkUpload = async () => {
        if (!bulkFile || (!bulkTemplateId && !bulkGroupId)) {
            handleError({ message: t('pages.register.validation.selectGroupTemplateFile') }, 'Validation Error');
            return;
        }

        setBulkUploading(true);
        setBulkUploadProgress(8);
        const progressTimer = window.setInterval(() => {
            setBulkUploadProgress((prev) => (prev >= 90 ? prev : prev + 7));
        }, 350);
        try {
            const token = localStorage.getItem('auth_token');
            const formData = new FormData();
            formData.append('file', bulkFile);
            if (bulkTemplateId) formData.append('templateId', bulkTemplateId);
            if (bulkGroupId) formData.append('groupId', bulkGroupId);
            formData.append('async', 'true');

            const response = await fetch(`${API_BASE_URL}/upload/bulk?async=1`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                },
                body: formData,
            });

            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data?.error?.message || 'Failed to queue bulk upload');
            }
            const jobId = data?.data?.jobId;
            if (!jobId) {
                throw new Error('Bulk upload job was not queued');
            }

            let finalData: any = null;
            for (let i = 0; i < 240; i += 1) {
                await new Promise((resolve) => setTimeout(resolve, 500));
                const jr = await fetch(`${API_BASE_URL}/upload/jobs/${jobId}`, {
                    method: 'GET',
                    headers: {
                        'Authorization': `Bearer ${token}`,
                    },
                });
                const jd = await jr.json();
                if (!jr.ok || !jd.success) throw new Error(jd?.error?.message || 'Failed to check upload status');
                const status = String(jd?.data?.status || '');
                if (status === 'DONE') {
                    finalData = { success: true, summary: jd?.data?.summary || {} };
                    break;
                }
                if (status === 'FAILED') {
                    throw new Error(jd?.data?.error || 'Bulk upload failed');
                }
            }
            if (!finalData?.success) throw new Error('Bulk upload timed out');

            if (finalData.success) {
                setBulkUploadProgress(100);
                const { summary } = finalData;
                let message = `Bulk upload completed:\n✅ ${summary.processed} processed\n`;

                if (summary.duplicates > 0) {
                    message += `⚠️ ${summary.duplicates} duplicates\n`;
                    // Add first few duplicate details
                    if (summary.duplicateEntries && summary.duplicateEntries.length > 0) {
                        message += '\nDuplicate details:\n';
                        summary.duplicateEntries.slice(0, 3).forEach((dup: any) => {
                            message += `• Row ${dup.row}: ${dup.message}\n`;
                        });
                        if (summary.duplicateEntries.length > 3) {
                            message += `... and ${summary.duplicateEntries.length - 3} more\n`;
                        }
                    }
                }

                if (summary.failed > 0) {
                    message += `❌ ${summary.failed} failed\n`;
                    // Add first few error details
                    if (summary.errors && summary.errors.length > 0) {
                        message += '\nError details:\n';
                        summary.errors.slice(0, 3).forEach((err: any) => {
                            message += `• Row ${err.row}: ${err.error}\n`;
                        });
                        if (summary.errors.length > 3) {
                            message += `... and ${summary.errors.length - 3} more\n`;
                        }
                    }
                }

                if (Array.isArray(summary.sheetStats) && summary.sheetStats.length > 0) {
                    message += '\nSheet summary:\n';
                    summary.sheetStats.forEach((sheet: any) => {
                        message += `• ${sheet.sheetName}: ${sheet.processed}/${sheet.total} processed`;
                        if (sheet.duplicates > 0) message += `, ${sheet.duplicates} duplicates`;
                        if (sheet.failed > 0) message += `, ${sheet.failed} failed`;
                        message += '\n';
                    });
                }

                toast({
                    title: summary.processed > 0 ? t('pages.register.toasts.bulkCompleted') : t('pages.register.toasts.bulkIssues'),
                    description: message,
                    variant: summary.failed > 0 ? 'destructive' : 'default',
                    className: summary.processed > 0 && summary.failed === 0 ? 'bg-green-50 border-green-200' : '',
                });

                // Reset bulk upload form
                setBulkFile(null);
                const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
                if (fileInput) fileInput.value = '';
                setBulkGroupId('');
                setBulkTemplateId('');
                setShowBulkUpload(false);
            }
        } catch (error: any) {
            handleError(error, t('pages.register.errors.uploadFile'));
        } finally {
            window.clearInterval(progressTimer);
            setBulkUploading(false);
            window.setTimeout(() => setBulkUploadProgress(0), 500);
        }
    };

    const downloadExcelTemplate = async () => {
        if (!bulkTemplateId && !bulkGroupId) {
            handleError({ message: t('pages.register.validation.selectTemplateOrGroupFirst') }, 'Validation Error');
            return;
        }

        try {
            const token = localStorage.getItem('auth_token');
            if (!bulkTemplateId && bulkGroupId) {
                const response = await fetch(`${API_BASE_URL}/form-templates/export/group-templates?groupId=${encodeURIComponent(bulkGroupId)}`, {
                    headers: {
                        'Authorization': `Bearer ${token}`,
                    },
                });
                if (!response.ok) {
                    const data = await response.json().catch(() => ({}));
                    throw new Error(data?.error?.message || 'Failed to download grouped templates');
                }
                const blob = await response.blob();
                const link = document.createElement('a');
                const url = URL.createObjectURL(blob);
                link.setAttribute('href', url);
                link.setAttribute('download', `group_${bulkGroupId}_templates.xlsx`);
                link.style.visibility = 'hidden';
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                handleSuccess(t('pages.register.success.groupWorkbookDownloaded'));
                return;
            }

            const response = await fetch(`${API_BASE_URL}/form-templates/export/template?templateId=${encodeURIComponent(bulkTemplateId)}`, {
                headers: {
                    'Authorization': `Bearer ${token}`,
                },
            });
            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data?.error?.message || 'Failed to download template');
            }
            const blob = await response.blob();
            const link = document.createElement('a');
            const url = URL.createObjectURL(blob);

            const selectedTemplate = templates.find(t => t.id === parseInt(bulkTemplateId));
            const templateName = selectedTemplate?.template_name || 'template';

            link.setAttribute('href', url);
            link.setAttribute('download', `${templateName.replace(/\s+/g, '_')}_template.xlsx`);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            handleSuccess(t('pages.register.success.templateDownloaded'));
        } catch (error: any) {
            handleError(error, t('pages.register.errors.downloadTemplate'));
        }
    };

    const handleInputChange = (fieldName: string, value: any) => {
        setFormData(prev => ({ ...prev, [fieldName]: value }));
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!template?.id) {
            handleError({ message: t('pages.register.validation.selectGroupAndTemplateFirst') }, 'Validation Error');
            return;
        }

        // Validate required fields
        const missingFields = fields
            .filter(f => f.is_required && !formData[f.field_name])
            .map(f => f.field_label);

        if (missingFields.length > 0) {
            handleError(
                { message: t('pages.register.validation.fillIn', { fields: missingFields.join(', ') }) },
                'Validation Error'
            );
            return;
        }

        setSubmitting(true);
        try {
            const token = localStorage.getItem('auth_token');

            // Prepare submission data
            const submissionData: Record<string, any> = {
                templateId: template?.id,
            };

            // Map form data to expected format
            fields.forEach(field => {
                const value = formData[field.field_name];
                if (field.field_type === 'number') {
                    submissionData[field.field_name] = value ? Number(value) : null;
                } else {
                    submissionData[field.field_name] = value || null;
                }
            });

            const response = await fetch(`${API_BASE_URL}/registrations`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(submissionData),
            });

            const data = await response.json();

            if (data.success) {
                // Check if it's a duplicate
                if (data.isDuplicate) {
                    toast({
                        variant: 'destructive',
                        title: t('pages.register.toasts.duplicateTitle'),
                        description: data.reason || t('pages.register.toasts.duplicateDesc'),
                    });
                } else {
                    handleSuccess(t('pages.register.success.registrationSubmitted'));

                    // Reset form
                    const resetData: Record<string, any> = {};
                    fields.forEach(field => {
                        resetData[field.field_name] = '';
                    });
                    setFormData(resetData);
                }
            }
        } catch (error: any) {
            handleError(error, t('pages.register.errors.submitRegistration'));
        } finally {
            setSubmitting(false);
        }
    };

    const renderField = (field: FormField) => {
        const fieldValue = formData[field.field_name] || '';
        const displayLabel = sanitizeFieldLabel(field.field_label);
        const selectPlaceholder = t('pages.register.placeholders.select', { label: displayLabel });
        const enterPlaceholder = t('pages.register.placeholders.enter', { label: displayLabel.toLowerCase() });

        const fieldIcon = {
            full_name: <User className="w-5 h-5" />,
            email: <Mail className="w-5 h-5" />,
            phone_number: <Phone className="w-5 h-5" />,
            education_level: <GraduationCap className="w-5 h-5" />,
            education_place: <Building2 className="w-5 h-5" />,
            sector: <Briefcase className="w-5 h-5" />,
            age: <Calendar className="w-5 h-5" />,
            year_of_service: <Calendar className="w-5 h-5" />,
        }[field.field_name] || <User className="w-5 h-5" />;

        switch (field.field_type) {
            case 'dropdown':
                return (
                    <div key={field.id} className="form-field">
                        <label className="form-label">
                            {displayLabel} {!!field.is_required && <span className="text-red-500">*</span>}
                        </label>
                        <ModernSelect
                            value={fieldValue}
                            onChange={(val) => handleInputChange(field.field_name, val)}
                            options={field.options?.map((option) => ({
                                id: option.option_value,
                                label: option.option_value
                            })) || []}
                            placeholder={selectPlaceholder}
                            icon={fieldIcon}
                        />
                        {field.description && (
                            <p className="text-sm text-muted-foreground mt-1">{field.description}</p>
                        )}
                    </div>
                );

            case 'number': {
                const suffix = getNumberSuffix(field);
                return (
                    <div key={field.id} className="form-field">
                        <label className="form-label">
                            {displayLabel}{suffix ? ` (${suffix})` : ''} {!!field.is_required && <span className="text-red-500">*</span>}
                        </label>
                        <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted-foreground">
                                {fieldIcon}
                            </div>
                            <input
                                type="number"
                                value={fieldValue}
                                onChange={(e) => handleInputChange(field.field_name, e.target.value)}
                                className={`form-input pl-10 ${suffix ? 'pr-12' : ''}`}
                                required={!!field.is_required}
                                placeholder={enterPlaceholder}
                            />
                            {suffix && (
                                <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none text-xs font-medium text-muted-foreground">
                                    {suffix}
                                </div>
                            )}
                        </div>
                        {field.description && (
                            <p className="text-sm text-muted-foreground mt-1">{field.description}</p>
                        )}
                    </div>
                );
            }

            case 'email':
                return (
                    <div key={field.id} className="form-field">
                        <label className="form-label">
                            {displayLabel} {!!field.is_required && <span className="text-red-500">*</span>}
                        </label>
                        <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted-foreground">
                                <Mail className="w-5 h-5" />
                            </div>
                            <input
                                type="email"
                                value={fieldValue}
                                onChange={(e) => handleInputChange(field.field_name, e.target.value)}
                                className="form-input pl-10"
                                required={!!field.is_required}
                                placeholder={enterPlaceholder}
                            />
                        </div>
                        {field.description && (
                            <p className="text-sm text-muted-foreground mt-1">{field.description}</p>
                        )}
                    </div>
                );

            case 'date':
                return (
                    <div key={field.id} className="form-field">
                        <label className="form-label">
                            {displayLabel} {!!field.is_required && <span className="text-red-500">*</span>}
                        </label>
                        <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted-foreground">
                                <Calendar className="w-5 h-5" />
                            </div>
                            <input
                                type="date"
                                value={fieldValue}
                                onChange={(e) => handleInputChange(field.field_name, e.target.value)}
                                className="form-input pl-10"
                                required={!!field.is_required}
                            />
                        </div>
                        {field.description && (
                            <p className="text-sm text-muted-foreground mt-1">{field.description}</p>
                        )}
                    </div>
                );

            case 'text':
            default:
                return (
                    <div key={field.id} className="form-field">
                        <label className="form-label">
                            {displayLabel} {!!field.is_required && <span className="text-red-500">*</span>}
                        </label>
                        <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted-foreground">
                                {fieldIcon}
                            </div>
                            <input
                                type="text"
                                value={fieldValue}
                                onChange={(e) => handleInputChange(field.field_name, e.target.value)}
                                className="form-input pl-10"
                                required={!!field.is_required}
                                placeholder={`Enter ${displayLabel.toLowerCase()}`}
                            />
                        </div>
                        {field.description && (
                            <p className="text-sm text-muted-foreground mt-1">{field.description}</p>
                        )}
                    </div>
                );
        }
    };

    const getNumberGroupMeta = (field: FormField) => {
        if (field.field_type !== 'number') return null;
        const parts = sanitizeFieldLabel(field.field_label).split(' - ');
        if (parts.length < 2) return null;

        const parentLabel = parts[0].trim();
        const childLabel = parts.slice(1).join(' - ').trim();

        if (!parentLabel || !childLabel) return null;
        return { parentLabel, childLabel };
    };

    const renderFields = () => {
        const parentCounts: Record<string, number> = {};

        fields.forEach((field) => {
            const meta = getNumberGroupMeta(field);
            if (meta) {
                parentCounts[meta.parentLabel] = (parentCounts[meta.parentLabel] || 0) + 1;
            }
        });

        const renderedParents = new Set<string>();
        const elements: React.ReactNode[] = [];

        fields.forEach((field) => {
            const meta = getNumberGroupMeta(field);

            if (!meta || (parentCounts[meta.parentLabel] || 0) < 2) {
                elements.push(renderField(field));
                return;
            }

            if (renderedParents.has(meta.parentLabel)) {
                return;
            }

            renderedParents.add(meta.parentLabel);

            const childFields = fields.filter((f) => {
                const childMeta = getNumberGroupMeta(f);
                return childMeta?.parentLabel === meta.parentLabel;
            });

            const hasRequiredChild = childFields.some((f) => f.is_required);
            const description = childFields.find((f) => f.description)?.description;

            elements.push(
                <div key={`group-${meta.parentLabel}`} className="form-field md:col-span-2">
                    <label className="form-label">
                        {meta.parentLabel} {!!hasRequiredChild && <span className="text-red-500">*</span>}
                    </label>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {childFields.map((childField) => {
                            const childMeta = getNumberGroupMeta(childField);
                            const childValue = formData[childField.field_name] || '';
                            const childSuffix = getNumberSuffix(childField);

                            return (
                                <div key={childField.id}>
                                    <label className="block text-sm font-medium text-muted-foreground mb-1">
                                        {childMeta?.childLabel || childField.field_label}{childSuffix ? ` (${childSuffix})` : ''}
                                        {!!childField.is_required && <span className="text-red-500"> *</span>}
                                    </label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            value={childValue}
                                            onChange={(e) => handleInputChange(childField.field_name, e.target.value)}
                                            className={`form-input ${childSuffix ? 'pr-12' : ''}`}
                                            required={!!childField.is_required}
                                            placeholder={t('pages.register.placeholders.enter', { label: (childMeta?.childLabel?.toLowerCase() || t('pages.register.placeholders.enterValue')).toString() })}
                                        />
                                        {childSuffix && (
                                            <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none text-xs font-medium text-muted-foreground">
                                                {childSuffix}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    {description && (
                        <p className="text-sm text-muted-foreground mt-1">{description}</p>
                    )}
                </div>
            );
        });

        return elements;
    };

    if (loading) {
        return (
            <div className="w-full space-y-5 py-2">
                <div className="surface-panel p-5 sm:p-6">
                    <div className="flex items-center justify-between gap-4">
                        <div className="space-y-2">
                            <div className="h-4 w-36 rounded-md bg-muted animate-pulse" />
                            <div className="h-7 w-64 rounded-md bg-muted animate-pulse" />
                        </div>
                        <div className="h-10 w-52 rounded-xl bg-muted animate-pulse" />
                    </div>
                </div>
                <SkeletonCardGrid count={4} />
            </div>
        );
    }

    const activeFields = fields.filter((f) => f.is_active !== false);
    const filledCount = activeFields.filter((f) => {
        const val = formData[f.field_name];
        return val !== undefined && val !== null && String(val).trim() !== '';
    }).length;
    const requiredFields = activeFields.filter((f) => f.is_required);
    const requiredFilledCount = requiredFields.filter((f) => {
        const val = formData[f.field_name];
        return val !== undefined && val !== null && String(val).trim() !== '';
    }).length;
    const completionPct = activeFields.length > 0 ? Math.round((filledCount / activeFields.length) * 100) : 0;

    return (
        <div className="w-full min-h-[calc(100svh-4rem)] flex flex-col gap-4 overflow-x-hidden">
            {/* Studio Header Bar */}
            <div className="surface-panel px-5 py-4 sm:px-6 sm:py-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                            <Layers className="h-3.5 w-3.5" />
                            Registration Studio
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                            <span
                                className={`h-2 w-2 rounded-full ${
                                    showBulkUpload
                                        ? 'bg-primary'
                                        : template
                                        ? 'bg-emerald-500'
                                        : 'bg-amber-500'
                                }`}
                            />
                            {showBulkUpload
                                ? 'Bulk Excel Import'
                                : template
                                ? 'Form ready'
                                : 'Choose a form to begin'}
                        </span>
                    </div>
                    <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                        {showBulkUpload ? t('pages.register.bulk.title') : 'Build a new entry'}
                    </h1>
                </div>

                <div className="flex items-center justify-start lg:justify-end">
                    <TapPillGlide<'single' | 'bulk'>
                        value={showBulkUpload ? 'bulk' : 'single'}
                        onChange={(mode) => setShowBulkUpload(mode === 'bulk')}
                        items={[
                            {
                                value: 'single',
                                label: 'Single Entry',
                                icon: <FileText className="h-4 w-4" />,
                            },
                            {
                                value: 'bulk',
                                label: 'Bulk Import',
                                icon: <FileSpreadsheet className="h-4 w-4" />,
                            },
                        ]}
                    />
                </div>
            </div>

            {!showBulkUpload ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 items-start">
                    {/* Left Studio Rail: Group, Template & Completion */}
                    <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-6">
                        <div className="surface-panel p-5 space-y-5">
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
                                            1
                                        </span>
                                        {t('pages.register.selectors.selectGroup')}
                                    </label>
                                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                        {templateGroups.length} groups
                                    </span>
                                </div>
                                <ModernSelect
                                    value={selectedGroupId || 'none'}
                                    onChange={(val) => {
                                        const nextGroup = val === 'none' ? '' : String(val);
                                        setSelectedGroupId(nextGroup);
                                        setSelectedTemplateId('');
                                        setTemplate(null);
                                        setFields([]);
                                        setFormData({});
                                    }}
                                    options={[
                                        { id: 'none', label: t('pages.register.selectors.selectGroupFirst') },
                                        ...templateGroups.map((group) => ({ id: String(group.id), label: group.group_name })),
                                    ]}
                                    placeholder={t('pages.register.selectors.selectGroupPlaceholder')}
                                    icon={<Layout className="w-4 h-4" />}
                                />

                                {templateGroups.length > 0 && (
                                    <div className="mt-3 flex flex-wrap gap-1.5">
                                        {templateGroups.map((group) => {
                                            const active = String(group.id) === String(selectedGroupId);
                                            return (
                                                <button
                                                    key={group.id}
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedGroupId(String(group.id));
                                                        setSelectedTemplateId('');
                                                        setTemplate(null);
                                                        setFields([]);
                                                        setFormData({});
                                                    }}
                                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                                        active
                                                            ? 'border-primary bg-primary/10 text-primary'
                                                            : 'border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                                                    }`}
                                                >
                                                    <FolderOpen className="h-3.5 w-3.5" />
                                                    <span className="truncate max-w-[140px]">{group.group_name}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            <div className="border-t border-border/70 pt-4">
                                <div className="flex items-center justify-between mb-2">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
                                            2
                                        </span>
                                        {t('pages.register.selectors.selectRegistrationType')}
                                    </label>
                                    {selectedGroupId && (
                                        <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                            {filteredTemplates.length} forms
                                        </span>
                                    )}
                                </div>
                                <ModernSelect
                                    value={selectedTemplateId || 'none'}
                                    onChange={(val) => handleTemplateChange(val === 'none' ? '' : String(val))}
                                    options={[
                                        {
                                            id: 'none',
                                            label: selectedGroupId
                                                ? t('pages.register.selectors.selectTemplate')
                                                : t('pages.register.selectors.selectGroupFirst'),
                                        },
                                        ...filteredTemplates.map((tmpl) => ({
                                            id: String(tmpl.id),
                                            label: tmpl.template_name + (tmpl.is_default ? t('pages.register.selectors.defaultSuffix') : ''),
                                        })),
                                    ]}
                                    placeholder={
                                        selectedGroupId
                                            ? t('pages.register.selectors.selectTemplatePlaceholder')
                                            : t('pages.register.selectors.selectGroupFirst')
                                    }
                                    icon={<FileText className="w-4 h-4" />}
                                />

                                {selectedGroupId && filteredTemplates.length > 0 && (
                                    <div className="mt-3 space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                                        {filteredTemplates.map((tmpl) => {
                                            const active = String(tmpl.id) === String(selectedTemplateId);
                                            return (
                                                <button
                                                    key={tmpl.id}
                                                    type="button"
                                                    onClick={() => handleTemplateChange(String(tmpl.id))}
                                                    className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                                        active
                                                            ? 'border-primary bg-primary/10 text-foreground shadow-sm'
                                                            : 'border-border/80 bg-background/70 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                                                    }`}
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <p className="font-medium truncate">
                                                            {tmpl.template_name}
                                                        </p>
                                                        {tmpl.description && (
                                                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                                                                {tmpl.description}
                                                            </p>
                                                        )}
                                                    </div>
                                                    {active ? (
                                                        <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                                                    ) : (
                                                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0" />
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                                    {t('pages.register.selectors.instruction')}
                                </p>
                            </div>
                        </div>

                        {/* Live Completion Card */}
                        <div className="surface-panel p-5 space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-semibold text-foreground">Form Completion</span>
                                <span className="text-sm font-bold text-primary tabular-nums">{completionPct}%</span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-primary transition-all duration-300"
                                    style={{ width: `${completionPct}%` }}
                                />
                            </div>
                            <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                                <span>
                                    {filledCount} / {activeFields.length} fields filled
                                </span>
                                <span>
                                    {requiredFilledCount} / {requiredFields.length} required
                                </span>
                            </div>
                        </div>
                    </aside>

                    {/* Right Main Form Canvas */}
                    <section className="lg:col-span-8 surface-panel p-5 sm:p-7 flex flex-col justify-between min-h-[540px]">
                        <div className="mb-6 flex flex-col gap-3 border-b border-border/70 pb-5 sm:flex-row sm:items-start sm:justify-between">
                            <div className="border-l-4 border-primary pl-4">
                                <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                                    {template?.template_name || t('pages.register.selectors.defaultFormTitle')}
                                </h2>
                                {template?.description ? (
                                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{template.description}</p>
                                ) : (
                                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                                        {template
                                            ? 'Complete the fields below and submit to create a new registration record.'
                                            : 'Select a template group and form on the left to load its dynamic fields.'}
                                    </p>
                                )}
                            </div>
                            {template && (
                                <span className="inline-flex items-center self-start rounded-lg bg-muted/70 px-3 py-1.5 text-xs font-semibold text-foreground tabular-nums">
                                    {activeFields.length} active fields
                                </span>
                            )}
                        </div>

                        <form onSubmit={handleSubmit} className="flex-1 flex flex-col justify-between gap-6">
                            {template ? (
                                <SkeletonHandoff loading={false}>
                                    <div className="dynamic-fields-grid grid grid-cols-1 gap-x-5 gap-y-5 md:grid-cols-2">
                                        {renderFields()}
                                    </div>
                                </SkeletonHandoff>
                            ) : (
                                <div className="flex-1 flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 px-6 py-16 text-center">
                                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                        <FileText className="h-6 w-6" />
                                    </div>
                                    <p className="text-base font-semibold text-foreground">No form selected yet</p>
                                    <p className="mt-1 max-w-md text-sm text-muted-foreground">
                                        {t('pages.register.selectors.emptyState')}
                                    </p>
                                </div>
                            )}

                            <div className="mt-4 flex flex-col gap-3 border-t border-border/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
                                <div className="text-xs leading-5 text-muted-foreground">
                                    <span className="font-semibold text-foreground">Required fields</span> are marked with an asterisk (*).
                                </div>
                                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
                                    {template && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => setFormData({})}
                                            disabled={submitting || filledCount === 0}
                                        >
                                            <RotateCcw className="h-4 w-4" />
                                            Reset
                                        </Button>
                                    )}
                                    <ProgressButton
                                        type="submit"
                                        loading={submitting}
                                        loadingLabel={t('pages.register.actions.submitting')}
                                        disabled={!template}
                                        size="lg"
                                        className="w-full sm:w-auto"
                                    >
                                        {t('pages.register.actions.submit')} <ArrowRight className="h-4 w-4" />
                                    </ProgressButton>
                                </div>
                            </div>
                        </form>
                    </section>
                </div>
            ) : (
                /* Bulk Upload Studio View */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 items-start">
                    <aside className="lg:col-span-5 surface-panel p-5 sm:p-6 space-y-5">
                        <div>
                            <h2 className="text-lg font-semibold text-foreground">1. Choose target template</h2>
                            <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
                                {t('pages.register.bulk.subtitle')}
                            </p>
                        </div>

                        <div className="space-y-3">
                            <ModernSelect
                                value={bulkGroupId}
                                onChange={(value) => {
                                    setBulkGroupId(value);
                                    setBulkTemplateId('');
                                }}
                                hideIcon
                                placeholder={t('pages.register.bulk.chooseGroup')}
                                options={[
                                    { id: '', label: t('pages.register.bulk.chooseGroup') },
                                    ...templateGroups.map((group) => ({ id: String(group.id), label: group.group_name })),
                                ]}
                            />
                            <ModernSelect
                                value={bulkTemplateId}
                                onChange={setBulkTemplateId}
                                disabled={!bulkGroupId}
                                hideIcon
                                placeholder={bulkGroupId ? t('pages.register.bulk.chooseTemplate') : t('pages.register.bulk.selectGroupFirstDots')}
                                options={[
                                    { id: '', label: bulkGroupId ? t('pages.register.bulk.chooseTemplate') : t('pages.register.bulk.selectGroupFirstDots') },
                                    ...templates
                                        .filter((tmpl) => Number(tmpl.group_id || 0) === Number(bulkGroupId))
                                        .map((tmpl) => ({ id: String(tmpl.id), label: tmpl.template_name })),
                                ]}
                            />
                        </div>

                        {(bulkGroupId || bulkTemplateId) && (
                            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex items-start gap-3">
                                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
                                    <Download className="w-4 h-4" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h4 className="text-sm font-semibold text-foreground">{t('pages.register.bulk.downloadTitle')}</h4>
                                    <p className="text-xs text-muted-foreground mt-1 mb-3">
                                        {bulkTemplateId
                                            ? t('pages.register.bulk.downloadOneTemplate')
                                            : t('pages.register.bulk.downloadGroupWorkbook')}
                                    </p>
                                    <Button type="button" size="sm" onClick={downloadExcelTemplate}>
                                        <Download className="w-3.5 h-3.5" />
                                        {t('pages.register.bulk.download')}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </aside>

                    <section className="lg:col-span-7 surface-panel p-5 sm:p-7 space-y-5">
                        <div>
                            <h2 className="text-lg font-semibold text-foreground">2. Upload completed spreadsheet</h2>
                            <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
                                {t('pages.register.bulk.step2')}
                            </p>
                        </div>

                        <div className="upload-zone relative cursor-pointer p-8 sm:p-10 text-center">
                            <input
                                type="file"
                                accept=".xlsx,.xls,.csv"
                                onChange={(e) => setBulkFile(e.target.files?.[0] || null)}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                            />
                            <div className="space-y-3 pointer-events-none">
                                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    {bulkFile ? <Check className="w-6 h-6" /> : <Upload className="w-6 h-6" />}
                                </div>
                                <p className="text-sm font-semibold text-foreground">
                                    {bulkFile ? bulkFile.name : t('pages.register.bulk.clickToUpload')}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    {t('pages.register.bulk.fileTypes')}
                                </p>
                            </div>
                        </div>

                        {bulkFile && (
                            <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs sm:text-sm text-emerald-700">
                                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                                {t('pages.register.bulk.readyToUpload', { fileName: bulkFile.name })}
                            </div>
                        )}

                        {bulkUploading && (
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                                    <span>{t('pages.register.bulk.uploadingProcessing')}</span>
                                    <span>{Math.round(bulkUploadProgress)}%</span>
                                </div>
                                <div className="h-2 rounded-full bg-muted overflow-hidden">
                                    <div
                                        className="h-full bg-primary transition-all duration-300"
                                        style={{ width: `${Math.max(6, bulkUploadProgress)}%` }}
                                    />
                                </div>
                            </div>
                        )}

                        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 border-t border-border/70 pt-5">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    setShowBulkUpload(false);
                                    setBulkFile(null);
                                    setBulkGroupId('');
                                    setBulkTemplateId('');
                                }}
                            >
                                {t('common.cancel')}
                            </Button>
                            <ProgressButton
                                type="button"
                                onClick={handleBulkUpload}
                                loading={bulkUploading}
                                progress={bulkUploadProgress}
                                loadingLabel={t('pages.register.bulk.processing')}
                                disabled={bulkUploading || !bulkFile || (!bulkTemplateId && !bulkGroupId)}
                            >
                                <Upload className="w-4 h-4" />
                                {t('pages.register.bulk.uploadProcess')}
                            </ProgressButton>
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
};

export default DynamicRegistrationForm;
