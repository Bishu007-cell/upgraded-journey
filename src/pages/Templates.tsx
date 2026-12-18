import { useState, useEffect, FormEvent, useCallback, useMemo } from 'react';
import { User, Lock, Settings as SettingsIcon, Plus, Trash2, Edit2, Check, X, FileText, Mail, Activity, Share2, FolderOpen, SlidersHorizontal, ArrowUp, ArrowDown, ChevronsUp, ChevronsDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import ModernSelect from '@/components/ModernSelect';
import { API_BASE_URL } from '@/services/api';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import {
    HoldToConfirmButton,
    MagneticButton,
    OriginAwareMenu,
    ProgressButton,
    SearchExpand,
    SkeletonCardGrid,
    SkeletonHandoff,
    TapPillGlide,
    ToggleSquash,
} from '@/components/motion';

interface FormTemplate {
    id: number;
    template_name: string;
    description: string;
    is_active: boolean;
    is_default: boolean;
    include_system_fields: boolean;
    approval_frequency?: 'ONCE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
    required_approvals_per_period?: number;
    submission_days?: string[] | string | null;
    submission_months?: number[] | string | null;
    approval_status?: 'PENDING' | 'APPROVED' | 'REJECTED';
    approval_note?: string | null;
    approved_at?: string | null;
    approved_by?: number | null;
    approved_by_name?: string | null;
    created_at: string;
    zone_id?: number | null;
    woreda_id?: number | null;
    created_by?: number | null;
    created_by_name?: string | null;
    created_by_role?: string | null;
    creator_department_name?: string | null;
    zone_name?: string | null;
    woreda_name?: string | null;
    shared_count?: number;
    shared_with?: string | null;
    group_id?: number | null;
    group_name?: string | null;
}
interface TemplateGroup {
    id: number;
    group_name: string;
    description?: string | null;
    created_by?: number | null;
    created_by_name?: string | null;
    is_active?: boolean;
}
interface TemplateShareEntry {
    id: number;
    target_zone_id: number;
    target_department_id: number | null;
    zone_name: string;
    department_name: string | null;
}

interface FormField {
    id: number;
    field_name: string;
    field_label: string;
    field_type: string;
    description: string;
    is_system_field: boolean;
    created_by?: number | null;
    is_active?: boolean;
    is_required?: boolean;
    is_filterable?: boolean;
    is_statistical?: boolean;
    statistics_mode?: 'avg' | 'sum' | 'both';
    visualization_type?: 'bar' | 'pie' | 'progress';
    display_order?: number;
    options?: Array<{ id: number; option_value: string }>;
    number_config?: {
        suffix?: string;
        ranges?: Array<{ min: number; max: number }>;
    } | null;
    template_id?: number | null;
    zone_id?: number | null;
    woreda_id?: number | null;
    department_id?: number | null;
    created_at?: string;
}

interface Department {
    id: number;
    name: string;
    zone_id: number;
}

interface Zone {
    id: number;
    name: string;
}

interface Woreda {
    id: number;
    name: string;
    zone_id: number;
}

interface UserOption {
    id: number;
    name?: string;
    email?: string;
}

const MEASUREMENT_SUFFIX_PRESETS = [
    'kg',
    'g',
    'quintal',
    'ton',
    'liter',
    'ml',
    'm3',
    'cm3',
    'm2',
    'm',
    'cm',
    'mm',
    'km',
    'kWh',
    '%',
    'ha',
    'hectare',
    'acre',
    'sqm',
    'sq m',
    'km2',
    'sq km',
    'ft2',
    'sq ft',
    'yd2',
    'sq yd',
    'in2',
    'sq in',
    'mi2',
    'sq mi',
    'L',
    'gal',
    'lb',
    'oz',
    '°C',
    '°F',
];

const CURRENCY_SUFFIX_PRESETS = [
    'Birr',
    'USD',
    'EUR',
    'GBP',
    'KES',
    'ETB',
    'Dollar',
    'Euro',
];

const WEEKDAY_OPTIONS = [
    { value: 'MON', label: 'Mon' },
    { value: 'TUE', label: 'Tue' },
    { value: 'WED', label: 'Wed' },
    { value: 'THU', label: 'Thu' },
    { value: 'FRI', label: 'Fri' },
    { value: 'SAT', label: 'Sat' },
    { value: 'SUN', label: 'Sun' },
];

const MONTH_OPTIONS = [
    { value: 1, label: 'Jan' }, { value: 2, label: 'Feb' }, { value: 3, label: 'Mar' }, { value: 4, label: 'Apr' },
    { value: 5, label: 'May' }, { value: 6, label: 'Jun' }, { value: 7, label: 'Jul' }, { value: 8, label: 'Aug' },
    { value: 9, label: 'Sep' }, { value: 10, label: 'Oct' }, { value: 11, label: 'Nov' }, { value: 12, label: 'Dec' },
];

const parseStringList = (raw: unknown): string[] => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map((v) => String(v)).filter(Boolean);
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed.map((v) => String(v)).filter(Boolean) : [];
        } catch (_error) {
            return [];
        }
    }
    return [];
};

const parseNumberList = (raw: unknown): number[] => {
    if (!raw) return [];
    const list = Array.isArray(raw) ? raw : (() => {
        if (typeof raw === 'string') {
            try {
                const parsed = JSON.parse(raw);
                return Array.isArray(parsed) ? parsed : [];
            } catch (_error) {
                return [];
            }
        }
        return [];
    })();
    return list.map((v) => Number(v)).filter((v) => Number.isInteger(v) && v >= 1 && v <= 12);
};

const Templates = () => {
    const { t } = useTranslation();
    const { user } = useAuth();
    const { handleError, handleSuccess } = useApiErrorHandler();
    const [showManageGroups, setShowManageGroups] = useState(false);

    // Templates state
    const [templates, setTemplates] = useState<FormTemplate[]>([]);
    const [showAddTemplate, setShowAddTemplate] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState<FormTemplate | null>(null);
    const [showFormTypeModal, setShowFormTypeModal] = useState(false);
    const [formTypeDraft, setFormTypeDraft] = useState({
        approvalFrequency: 'ONCE' as 'ONCE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY',
        requiredApprovalsPerPeriod: 1,
        submissionDays: [] as string[],
        submissionMonths: [] as number[],
    });
    const [newTemplate, setNewTemplate] = useState({
        name: '',
        description: '',
        groupId: '',
        includeSystemFields: true,
        copyCustomFields: false,
        sourceTemplateId: '',
        orgUnitValue: '',
        approvalFrequency: 'ONCE' as 'ONCE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY',
        requiredApprovalsPerPeriod: 1,
        submissionDays: [] as string[],
        submissionMonths: [] as number[],
    });
    const [selectedTemplate, setSelectedTemplate] = useState<FormTemplate | null>(null);
    const [templateFields, setTemplateFields] = useState<FormField[]>([]);
    const [showFieldConfig, setShowFieldConfig] = useState(false);
    const [configFieldTab, setConfigFieldTab] = useState<'all' | 'system' | 'custom'>('all');
    const [activeConfigFieldId, setActiveConfigFieldId] = useState<number | null>(null);
    const [loading, setLoading] = useState(false);

    // Custom field state
    const [showAddField, setShowAddField] = useState(false);
    const [newField, setNewField] = useState({
        fieldLabel: '',
        fieldType: 'text',
        numberMode: 'default' as 'default' | 'children',
        description: '',
        options: [''],
        childFields: [
            { name: '', suffixType: '', suffixValue: '' },
            { name: '', suffixType: '', suffixValue: '' },
        ],
        numberSuffix: '',
        numberRanges: [{ min: '', max: '' }],
    });

    // Edit field options state
    const [editingField, setEditingField] = useState<FormField | null>(null);
    const [showEditOptions, setShowEditOptions] = useState(false);
    const [showEditNumberGroup, setShowEditNumberGroup] = useState(false);
    const [editingNumberGroup, setEditingNumberGroup] = useState<{
        parentLabel: string;
        description: string;
        children: Array<{ id: number; childLabel: string }>;
    } | null>(null);
    const [newOption, setNewOption] = useState('');
    const [optionToDelete, setOptionToDelete] = useState<number | null>(null);
    const [templateToDelete, setTemplateToDelete] = useState<{ id: number; name: string } | null>(null);
    const [fieldToDelete, setFieldToDelete] = useState<{ id: number; name: string; template_id?: number | null } | null>(null);
    const [shareTemplateTarget, setShareTemplateTarget] = useState<{ templateId: number; templateName: string } | null>(null);
    const [shareZoneId, setShareZoneId] = useState('');
    const [shareDepartmentId, setShareDepartmentId] = useState('');
    const [sharedInfoTemplate, setSharedInfoTemplate] = useState<{ id: number; name: string; sharedWith: string; createdBy?: number | null } | null>(null);
    const [templateShareEntries, setTemplateShareEntries] = useState<TemplateShareEntry[]>([]);
    const [loadingTemplateShares, setLoadingTemplateShares] = useState(false);
    const [departments, setDepartments] = useState<Department[]>([]);
    const [zones, setZones] = useState<Zone[]>([]);
    const [woredas, setWoredas] = useState<Woreda[]>([]);

    // New filter states
    const [templateSearch, setTemplateSearch] = useState('');
    const [templateGroupSearch, setTemplateGroupSearch] = useState('');
    const [templateStatusFilter, setTemplateStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
    const [selectedTemplateUser, setSelectedTemplateUser] = useState('');
    const [templatePage, setTemplatePage] = useState(1);
    const [templateGroupPage, setTemplateGroupPage] = useState(1);
    const [users, setUsers] = useState<UserOption[]>([]);
    const [templateGroups, setTemplateGroups] = useState<TemplateGroup[]>([]);
    const ALL_TEMPLATE_GROUP_FILTER = '__all__';
    const [selectedTemplateGroupFilter, setSelectedTemplateGroupFilter] = useState(ALL_TEMPLATE_GROUP_FILTER);
    const [showAddTemplateGroup, setShowAddTemplateGroup] = useState(false);
    const [newTemplateGroup, setNewTemplateGroup] = useState({ name: '', description: '' });
    const [editingTemplateGroup, setEditingTemplateGroup] = useState<TemplateGroup | null>(null);
    const [showEditTemplateGroup, setShowEditTemplateGroup] = useState(false);

    const isSuperAdmin = user?.role === 'superadmin';
    const isWoredaAdmin = user?.role === 'woreda_admin';
    const canShareTemplates = ['woreda_admin', 'admin', 'superadmin'].includes(user?.role || '');
    const canManageTemplateShares = ['woreda_admin', 'zone_admin', 'admin', 'superadmin'].includes(user?.role || '');

    // Fetch users if superadmin
    const fetchUsers = useCallback(async () => {
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/admin/users`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();
            if (data.success) {
                setUsers(data.data);
            }
        } catch (error) {
            console.error('Failed to load users:', error);
        }
    }, []);

    const fetchOrganizationUnits = useCallback(async () => {
        try {
            const token = localStorage.getItem('auth_token');
            const zoneParam = user?.zoneId ? `?zoneId=${user.zoneId}` : '';
            const response = await fetch(`${API_BASE_URL}/organization/units${zoneParam}`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();
            if (data.success) {
                setZones(data.data.zones || []);
                setWoredas(data.data.woredas || []);
                setDepartments(data.data.departments || []);
            }
        } catch (error) {
            console.error('Failed to load organization units:', error);
        }
    }, [user?.zoneId]);

    useEffect(() => {
        if (isSuperAdmin) {
            fetchUsers();
        }
    }, [isSuperAdmin, fetchUsers]);

    useEffect(() => {
        fetchOrganizationUnits();
    }, [fetchOrganizationUnits]);

    // Sync editingField with templateFields when templateFields updates
    useEffect(() => {
        if (editingField) {
            const updatedField = templateFields.find(f => f.id === editingField.id);
            if (updatedField) {
                setEditingField(updatedField);
            }
        }
    }, [templateFields, editingField]);

    useEffect(() => {
        if (!showAddTemplate || newTemplate.orgUnitValue) return;

        if (user?.woredaId) {
            setNewTemplate(prev => ({ ...prev, orgUnitValue: `woreda:${user.woredaId}` }));
            return;
        }
        if (user?.zoneId) {
            setNewTemplate(prev => ({ ...prev, orgUnitValue: `zone:${user.zoneId}` }));
        }
    }, [showAddTemplate, user?.zoneId, user?.woredaId, newTemplate.orgUnitValue]);

    const fetchTemplates = useCallback(async () => {
        try {
            const token = localStorage.getItem('auth_token');
            // Use selectedTemplateUser if superadmin, otherwise backend handles it
            const queryParams = new URLSearchParams();
            if (isSuperAdmin && selectedTemplateUser) {
                queryParams.append('createdBy', selectedTemplateUser);
            }

            const paramsStr = queryParams.toString() ? `?${queryParams.toString()}` : '';
            const response = await fetch(`${API_BASE_URL}/form-templates${paramsStr}`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();
            if (data.success) setTemplates(data.data);
        } catch (error: unknown) {
            handleError(error, 'Failed to load templates');
        }
    }, [isSuperAdmin, selectedTemplateUser, handleError]);

    const fetchTemplateGroups = useCallback(async () => {
        try {
            const token = localStorage.getItem('auth_token');
            const queryParams = new URLSearchParams();
            if (isSuperAdmin && selectedTemplateUser) {
                queryParams.append('createdBy', selectedTemplateUser);
            }
            const paramsStr = queryParams.toString() ? `?${queryParams.toString()}` : '';
            const response = await fetch(`${API_BASE_URL}/form-templates/groups${paramsStr}`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();
            if (data.success) setTemplateGroups(data.data || []);
        } catch (error: unknown) {
            handleError(error, 'Failed to load template groups');
            setTemplateGroups([]);
        }
    }, [isSuperAdmin, selectedTemplateUser, handleError]);

    useEffect(() => {
        fetchTemplates();
        fetchTemplateGroups();
    }, [fetchTemplates, fetchTemplateGroups]);

    const createTemplate = async (e: FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const [orgUnitType, orgUnitIdRaw] = (newTemplate.orgUnitValue || '').split(':');
            const orgUnitId = Number(orgUnitIdRaw);
            if (!orgUnitType || Number.isNaN(orgUnitId) || orgUnitId <= 0) {
                handleError({ message: 'Please select organization unit for this template' }, 'Validation Error');
                return;
            }

            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    templateName: newTemplate.name,
                    description: newTemplate.description,
                    groupId: newTemplate.groupId ? Number(newTemplate.groupId) : null,
                    isActive: true,
                    includeSystemFields: newTemplate.includeSystemFields,
                    approvalFrequency: newTemplate.approvalFrequency,
                    requiredApprovalsPerPeriod: Number(newTemplate.requiredApprovalsPerPeriod || 1),
                    submissionDays: newTemplate.submissionDays,
                    submissionMonths: newTemplate.submissionMonths,
                    copyCustomFieldsFrom: newTemplate.copyCustomFields ? newTemplate.sourceTemplateId : null,
                    zoneId: orgUnitType === 'zone' ? orgUnitId : null,
                    woredaId: orgUnitType === 'woreda' ? orgUnitId : null,
                }),
            });
            const data = await response.json();
            if (data.success) {
                handleSuccess('Template created successfully');
                setNewTemplate({
                    name: '',
                    description: '',
                    groupId: '',
                    includeSystemFields: true,
                    copyCustomFields: false,
                    sourceTemplateId: '',
                    orgUnitValue: '',
                    approvalFrequency: 'ONCE',
                    requiredApprovalsPerPeriod: 1,
                    submissionDays: [],
                    submissionMonths: [],
                });
                setShowAddTemplate(false);
                fetchTemplates();
            } else {
                const isConflict = response.status === 409;
                handleError(
                    data,
                    isConflict
                        ? 'A template with this name already exists in this organization unit.'
                        : (data?.error?.message || 'Failed to create template')
                );
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to create template');
        } finally {
            setLoading(false);
        }
    };

    const createTemplateGroup = async (e: FormEvent) => {
        e.preventDefault();
        if (!newTemplateGroup.name.trim()) {
            handleError({ message: 'Group name is required' }, 'Validation Error');
            return;
        }
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/groups`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    groupName: newTemplateGroup.name.trim(),
                    description: newTemplateGroup.description.trim() || null,
                }),
            });
            const data = await response.json();
            if (!data.success) {
                throw new Error(data?.error?.message || 'Failed to create template group');
            }
            handleSuccess('Template group created successfully');
            setNewTemplateGroup({ name: '', description: '' });
            setShowAddTemplateGroup(false);
            fetchTemplateGroups();
        } catch (error: unknown) {
            handleError(error, 'Failed to create template group');
        } finally {
            setLoading(false);
        }
    };

    const openEditTemplateGroup = (group: TemplateGroup) => {
        setEditingTemplateGroup(group);
        setShowEditTemplateGroup(true);
    };

    const saveTemplateGroup = async (e: FormEvent) => {
        e.preventDefault();
        if (!editingTemplateGroup) return;
        const groupName = String(editingTemplateGroup.group_name || '').trim();
        if (!groupName) {
            handleError({ message: 'Group name is required' }, 'Validation Error');
            return;
        }
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/groups/${editingTemplateGroup.id}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    groupName,
                    description: editingTemplateGroup.description || null,
                    isActive: editingTemplateGroup.is_active !== false,
                }),
            });
            const data = await response.json();
            if (!data.success) throw new Error(data?.error?.message || 'Failed to update group');
            handleSuccess('Template group updated successfully');
            setShowEditTemplateGroup(false);
            setEditingTemplateGroup(null);
            fetchTemplateGroups();
        } catch (error: unknown) {
            handleError(error, 'Failed to update template group');
        } finally {
            setLoading(false);
        }
    };

    const toggleTemplateGroupActive = async (group: TemplateGroup) => {
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/groups/${group.id}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    groupName: group.group_name,
                    description: group.description || null,
                    isActive: !(group.is_active !== false),
                }),
            });
            const data = await response.json();
            if (!data.success) throw new Error(data?.error?.message || 'Failed to update group');
            if ((group.is_active !== false) && selectedTemplateGroupFilter === String(group.id)) {
                setSelectedTemplateGroupFilter(ALL_TEMPLATE_GROUP_FILTER);
            }
            fetchTemplateGroups();
            handleSuccess(`Group ${(group.is_active !== false) ? 'deactivated' : 'activated'} successfully`);
        } catch (error: unknown) {
            handleError(error, 'Failed to update template group');
        } finally {
            setLoading(false);
        }
    };

    const toggleTemplateActive = async (template: FormTemplate) => {
        if (template.approval_status && template.approval_status !== 'APPROVED') {
            handleError({ message: 'This template is pending admin approval and cannot be activated yet.' }, 'Action Blocked');
            return;
        }
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/${template.id}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    templateName: template.template_name,
                    description: template.description,
                    isActive: !template.is_active,
                }),
            });
            const data = await response.json();
            if (data.success) {
                handleSuccess(`Template ${!template.is_active ? 'activated' : 'deactivated'}`);
                fetchTemplates();
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to update template');
        } finally {
            setLoading(false);
        }
    };

    const approveTemplateForUse = async (template: FormTemplate) => {
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/${template.id}/approve`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ note: 'Approved by admin for use' }),
            });
            const data = await response.json();
            if (data.success) {
                handleSuccess('Template approved and activated');
                fetchTemplates();
            } else {
                handleError(data, data.error?.message || 'Failed to approve template');
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to approve template');
        } finally {
            setLoading(false);
        }
    };

    const rejectTemplateForUse = async (template: FormTemplate) => {
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/${template.id}/reject`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ note: 'Rejected by admin' }),
            });
            const data = await response.json();
            if (data.success) {
                handleSuccess('Template rejected');
                fetchTemplates();
            } else {
                handleError(data, data.error?.message || 'Failed to reject template');
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to reject template');
        } finally {
            setLoading(false);
        }
    };

    const openFormTypeEditor = (template: FormTemplate) => {
        setEditingTemplate(template);
        setFormTypeDraft({
            approvalFrequency: (template.approval_frequency || 'ONCE') as 'ONCE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY',
            requiredApprovalsPerPeriod: Number(template.required_approvals_per_period || 1),
            submissionDays: parseStringList(template.submission_days).map((v) => v.toUpperCase()),
            submissionMonths: parseNumberList(template.submission_months),
        });
        setShowFormTypeModal(true);
    };

    const saveFormTypeEditor = async (e: FormEvent) => {
        e.preventDefault();
        if (!editingTemplate) return;
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/${editingTemplate.id}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    templateName: editingTemplate.template_name,
                    description: editingTemplate.description,
                    isActive: editingTemplate.is_active,
                    approvalFrequency: formTypeDraft.approvalFrequency,
                    requiredApprovalsPerPeriod: Number(formTypeDraft.requiredApprovalsPerPeriod || 1),
                    submissionDays: formTypeDraft.submissionDays,
                    submissionMonths: formTypeDraft.submissionMonths,
                }),
            });
            const data = await response.json();
            if (data.success) {
                handleSuccess('Form type policy updated successfully');
                setShowFormTypeModal(false);
                setEditingTemplate(null);
                fetchTemplates();
            } else {
                handleError(data, data.error?.message || 'Failed to update form type policy');
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to update form type policy');
        } finally {
            setLoading(false);
        }
    };

    const deleteTemplate = async (id: number, name: string) => {
        // Just set the state to open the modal
        setTemplateToDelete({ id, name });
    };

    const shareTemplateToDepartment = async () => {
        if (!shareTemplateTarget || !shareDepartmentId || !shareZoneId) return;

        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/${shareTemplateTarget.templateId}/share`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    targetZoneId: Number(shareZoneId),
                    targetDepartmentId: Number(shareDepartmentId),
                }),
            });
            const data = await response.json();
            if (data.success) {
                handleSuccess('Template shared to department successfully');
                setShareTemplateTarget(null);
                setShareZoneId('');
                setShareDepartmentId('');
            } else {
                handleError(data, data.error?.message || 'Failed to share template');
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to share template');
        } finally {
            setLoading(false);
        }
    };

    const openTemplateShares = async (template: FormTemplate) => {
        setSharedInfoTemplate({
            id: template.id,
            name: template.template_name,
            sharedWith: template.shared_with || '',
            createdBy: template.created_by ?? null,
        });
        setLoadingTemplateShares(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/${template.id}/shares`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();
            if (data.success) {
                setTemplateShareEntries(data.data || []);
            } else {
                setTemplateShareEntries([]);
            }
        } catch (_error) {
            setTemplateShareEntries([]);
        } finally {
            setLoadingTemplateShares(false);
        }
    };

    const removeTemplateShareEntry = async (entry: TemplateShareEntry) => {
        if (!sharedInfoTemplate) return;
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/${sharedInfoTemplate.id}/share`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    targetZoneId: entry.target_zone_id,
                    targetDepartmentId: entry.target_department_id,
                }),
            });
            const data = await response.json();
            if (data.success) {
                setTemplateShareEntries(prev => prev.filter((s) => s.id !== entry.id));
                handleSuccess('Share removed successfully');
                fetchTemplates();
            } else {
                handleError(data, data.error?.message || 'Failed to remove share');
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to remove share');
        } finally {
            setLoading(false);
        }
    };

    const confirmDeleteTemplate = async () => {
        if (!templateToDelete) return;

        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/${templateToDelete.id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();
            if (data.success) {
                handleSuccess('Template deleted successfully');
                fetchTemplates();
            } else {
                handleError(data, data.error?.message || 'Failed to delete template');
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to delete template');
        } finally {
            setTemplateToDelete(null);
            setLoading(false);
        }
    };

    const openFieldConfig = async (template: FormTemplate) => {
        setSelectedTemplate(template);
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-templates/${template.id}/fields?t=${Date.now()}`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            const data = await response.json();
            if (data.success) {
                const fields: FormField[] = data.data;
                const dropdownFieldIds = fields
                    .filter(f => f.field_type === 'dropdown')
                    .map(f => f.id);

                let allOptions: Record<number, Array<{ id: number; option_value: string }>> = {};
                if (dropdownFieldIds.length > 0) {
                    const optionsResponse = await fetch(
                        `${API_BASE_URL}/form-fields/batch/options?ids=${dropdownFieldIds.join(',')}&t=${Date.now()}`,
                        { headers: { 'Authorization': `Bearer ${token}` } }
                    );
                    const optionsData = await optionsResponse.json();
                    if (optionsData.success) {
                        allOptions = optionsData.data;
                    }
                }

                const fieldsWithOpts = fields.map(field => ({
                    ...field,
                    id: Number(field.id),
                    display_order: field.display_order !== undefined && field.display_order !== null
                        ? Number(field.display_order)
                        : field.display_order,
                    options: allOptions[field.id] || (field.field_type === 'dropdown' ? [] : undefined)
                }));

                setTemplateFields(fieldsWithOpts);
                setConfigFieldTab('all');
                setActiveConfigFieldId(fieldsWithOpts[0]?.id ?? null);
                setShowFieldConfig(true);
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to load field configuration');
        } finally {
            setLoading(false);
        }
    };

    const openEditOptions = (field: FormField) => {
        setEditingField(field);
        setShowEditOptions(true);
    };

    const getNumberGroupMeta = (field?: FormField): { parentLabel: string; childLabel: string } | null => {
        const label = String(field?.field_label || '').trim();
        if (!field || field.field_type !== 'number') return null;
        if (!/\s[-–—]\s/.test(label)) return null;
        const parts = label.split(/\s*[-–—]\s*/);
        if (parts.length < 2) return null;
        const parentLabel = String(parts[0] || '').trim();
        const childLabel = String(parts.slice(1).join(' - ') || '').trim();
        if (!parentLabel || !childLabel) return null;
        return { parentLabel, childLabel };
    };

    const openEditNumberGroup = (field: FormField) => {
        const groupMeta = getNumberGroupMeta(field);
        if (!groupMeta) return;
        const parentLabel = groupMeta.parentLabel;
        const children = templateFields
            .filter((f) => getNumberGroupMeta(f)?.parentLabel === parentLabel)
            .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
            .map((f) => ({ id: f.id, childLabel: getNumberGroupMeta(f)?.childLabel || '' }))
            .filter((f) => !!f.childLabel);
        setEditingNumberGroup({
            parentLabel,
            description: field.description || '',
            children,
        });
        setShowEditNumberGroup(true);
    };

    const saveNumberGroupEdit = async () => {
        if (!editingNumberGroup || !selectedTemplate) return;
        if (!editingNumberGroup.parentLabel.trim()) {
            handleError({ message: 'Parent field name is required.' }, 'Validation Error');
            return;
        }
        if (editingNumberGroup.children.some(c => !c.childLabel.trim())) {
            handleError({ message: 'All child field names are required.' }, 'Validation Error');
            return;
        }

        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            await Promise.all(editingNumberGroup.children.map(async (child) => {
                const response = await fetch(`${API_BASE_URL}/form-fields/${child.id}`, {
                    method: 'PUT',
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        fieldLabel: `${editingNumberGroup.parentLabel.trim()} - ${child.childLabel.trim()}`,
                        fieldType: 'number',
                        description: editingNumberGroup.description || '',
                    }),
                });
                if (!response.ok) {
                    const data = await response.json().catch(() => ({}));
                    throw new Error(data?.error?.message || `Failed updating child field ${child.id}`);
                }
            }));

            setTemplateFields((prev) =>
                prev.map((f) => {
                    const child = editingNumberGroup.children.find((c) => c.id === f.id);
                    if (!child) return f;
                    return {
                        ...f,
                        field_label: `${editingNumberGroup.parentLabel.trim()} - ${child.childLabel.trim()}`,
                        description: editingNumberGroup.description || '',
                    };
                })
            );
            handleSuccess('Parent field and child fields updated successfully');
            setShowEditNumberGroup(false);
            setEditingNumberGroup(null);
        } catch (error: unknown) {
            handleError(error, 'Failed to update parent field group');
        } finally {
            setLoading(false);
        }
    };

    const addOptionToField = async () => {
        if (!editingField || !newOption.trim()) return;

        try {
            const token = localStorage.getItem('auth_token');
            const updatedOptions = [...(editingField.options || []), { id: 0, option_value: newOption }];

            // Optimistic update
            setEditingField(prev => prev ? { ...prev, options: updatedOptions } : null);
            setNewOption(''); // Clear input immediately

            const response = await fetch(`${API_BASE_URL}/form-fields/${editingField.id}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    fieldLabel: editingField.field_label,
                    fieldType: editingField.field_type,
                    description: editingField.description,
                    options: updatedOptions.map(o => o.option_value),
                }),
            });

            const data = await response.json();
            if (data.success) {
                handleSuccess('Option added successfully');
                // Update templateFields locally to avoid reloading and losing unsaved toggles
                setTemplateFields(prev => prev.map(f =>
                    f.id === editingField.id ? { ...f, options: updatedOptions } : f
                ));
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to add option');
        }
    };

    const deleteOptionFromField = async () => {
        if (!editingField || optionToDelete === null) return;

        const optionId = optionToDelete;
        setOptionToDelete(null); // Close modal immediately

        // Optimistic update
        setEditingField(prev => prev ? {
            ...prev,
            options: prev.options?.filter(o => o.id !== optionId)
        } : null);

        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE_URL}/form-fields/options/${optionId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` },
            });

            const data = await response.json();
            if (data.success) {
                handleSuccess('Option deleted successfully');
                // Update templateFields locally to avoid reloading and losing unsaved toggles
                setTemplateFields(prev => prev.map(f =>
                    f.id === editingField.id ? {
                        ...f,
                        options: f.options?.filter(o => o.id !== optionId)
                    } : f
                ));
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to delete option');
        }
    };

    const getNumberParentLabel = (field?: FormField): string | null => {
        return getNumberGroupMeta(field)?.parentLabel || null;
    };

    const getGroupedTargetIds = (fieldId: number): number[] => {
        const normalizedFieldId = Number(fieldId);
        const targetField = templateFields.find((f) => Number(f.id) === normalizedFieldId);
        const parentLabel = getNumberParentLabel(targetField);
        if (!parentLabel) return [normalizedFieldId];

        return templateFields
            .filter((f) => getNumberParentLabel(f) === parentLabel)
            .map((f) => Number(f.id));
    };

    const toggleFieldActive = (fieldId: number, newValue: boolean) => {
        const targetIds = getGroupedTargetIds(fieldId);
        setTemplateFields(fields =>
            fields.map(f => targetIds.includes(Number(f.id)) ? { ...f, is_active: newValue } : f)
        );
    };

    const toggleFieldRequired = (fieldId: number, newValue: boolean) => {
        const targetIds = getGroupedTargetIds(fieldId);
        setTemplateFields(fields =>
            fields.map(f => targetIds.includes(Number(f.id)) ? { ...f, is_required: newValue } : f)
        );
    };

    const toggleFieldFilterable = (fieldId: number, newValue: boolean) => {
        const targetIds = getGroupedTargetIds(fieldId);
        setTemplateFields(fields =>
            fields.map(f => targetIds.includes(Number(f.id)) ? { ...f, is_filterable: newValue } : f)
        );
    };

    const toggleFieldStatistical = (fieldId: number, newValue: boolean) => {
        const targetIds = getGroupedTargetIds(fieldId);
        setTemplateFields(fields =>
            fields.map(f => targetIds.includes(Number(f.id)) ? { ...f, is_statistical: newValue } : f)
        );
    };

    const updateFieldStatisticsMode = (fieldId: number, mode: 'avg' | 'sum' | 'both') => {
        const targetIds = getGroupedTargetIds(fieldId);
        setTemplateFields(fields =>
            fields.map(f => targetIds.includes(Number(f.id)) ? { ...f, statistics_mode: mode } : f)
        );
    };

    const updateFieldVisualizationType = (fieldId: number, type: 'bar' | 'pie' | 'progress') => {
        const targetIds = getGroupedTargetIds(fieldId);
        setTemplateFields(fields =>
            fields.map(f => targetIds.includes(Number(f.id)) ? { ...f, visualization_type: type } : f)
        );
    };

    const removeSystemFieldFromTemplate = (fieldId: number) => {
        const targetField = templateFields.find(f => f.id === fieldId);
        if (!targetField || !targetField.is_system_field) return;

        setTemplateFields(fields =>
            fields.map(f => f.id === fieldId ? {
                ...f,
                is_active: false,
                is_required: false,
                is_filterable: false,
                is_statistical: false,
            } : f)
        );
        handleSuccess(`Removed "${targetField.field_label}" from this template. Save to apply.`);
    };

    const toParentDisplayLabel = (field: FormField) => {
        return getNumberGroupMeta(field)?.parentLabel || field.field_label;
    };

    const getVisibleConfigFields = (fields: FormField[]) => {
        const sorted = [...fields].sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
        const seenNumberParents = new Set<string>();
        return sorted.filter((field) => {
            const parent = getNumberGroupMeta(field)?.parentLabel;
            if (!parent) return true;
            if (seenNumberParents.has(parent)) return false;
            seenNumberParents.add(parent);
            return true;
        });
    };

    const reorderFields = (fields: FormField[], movedFieldId: number, targetIndex: number) => {
        const movedFieldObj = fields.find(f => f.id === movedFieldId);
        if (!movedFieldObj) return fields;

        const isSystem = !!movedFieldObj.is_system_field;
        const otherFields = fields.filter(f => !!f.is_system_field !== isSystem);
        const categoryFields = fields
            .filter(f => !!f.is_system_field === isSystem)
            .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));

        const currentIndex = categoryFields.findIndex(f => f.id === movedFieldId);
        if (currentIndex === -1) return fields;

        const [movedField] = categoryFields.splice(currentIndex, 1);
        categoryFields.splice(Math.max(0, Math.min(targetIndex, categoryFields.length)), 0, movedField);

        // Re-index sequentially
        const updatedCategoryFields = categoryFields.map((f, index) => ({
            ...f,
            display_order: index + 1
        }));

        return [...otherFields, ...updatedCategoryFields];
    };

    const moveField = (field: FormField, direction: 'up' | 'down') => {
        const isSystem = !!field.is_system_field;
        const categoryFields = templateFields
            .filter(f => !!f.is_system_field === isSystem)
            .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));

        const currentIndex = categoryFields.findIndex(f => f.id === field.id);
        const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;

        if (targetIndex < 0 || targetIndex >= categoryFields.length) return;

        setTemplateFields(prev => reorderFields(prev, field.id, targetIndex));
    };

    const moveFieldToExtreme = (field: FormField, extreme: 'top' | 'bottom') => {
        const isSystem = !!field.is_system_field;
        const categoryFieldsCount = templateFields.filter(f => !!f.is_system_field === isSystem).length;
        const targetIndex = extreme === 'top' ? 0 : categoryFieldsCount - 1;

        setTemplateFields(prev => reorderFields(prev, field.id, targetIndex));
    };

    const updateDisplayOrder = (field: FormField, newOrder: number) => {
        // Human-friendly 1-based index to 0-based array index
        const targetIndex = Math.max(0, newOrder - 1);
        setTemplateFields(prev => reorderFields(prev, field.id, targetIndex));
    };

    const saveFieldConfig = async () => {
        if (!selectedTemplate) return;

        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(
                `${API_BASE_URL}/form-templates/${selectedTemplate.id}/fields/bulk`,
                {
                    method: 'PUT',
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        fields: templateFields.map(f => ({
                            fieldId: f.id,
                            isActive: f.is_active,
                            isRequired: f.is_required,
                            isFilterable: f.is_filterable,
                            isStatistical: f.is_statistical,
                            statisticsMode: f.statistics_mode || 'avg',
                            visualizationType: f.visualization_type || 'bar',
                            displayOrder: f.display_order
                        }))
                    }),
                }
            );
            const data = await response.json();
            if (data.success) {
                handleSuccess('Configuration saved successfully');
                setShowFieldConfig(false);
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to save configuration');
        } finally {
            setLoading(false);
        }
    };

    const createCustomField = async (e: FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const token = localStorage.getItem('auth_token');
            const childFields = newField.childFields
                .map((child) => ({
                    name: child.name.trim(),
                    suffix: child.suffixValue.trim(),
                }))
                .filter((child) => !!child.name);
            const parsedRanges = newField.numberRanges
                .map((r) => ({ min: Number(r.min), max: Number(r.max) }))
                .filter((r) => Number.isFinite(r.min) && Number.isFinite(r.max) && r.min <= r.max);
            const numberConfig = {
                ...(newField.numberSuffix.trim() ? { suffix: newField.numberSuffix.trim() } : {}),
                ...(parsedRanges.length ? { ranges: parsedRanges } : {}),
            };
            const numberConfigPayload = Object.keys(numberConfig).length > 0 ? numberConfig : null;

            if (newField.fieldType === 'number' && newField.numberMode === 'children' && childFields.length < 2) {
                handleError({ message: 'Please provide at least 2 child field names for Number type.' }, 'Validation Error');
                return;
            }

            const fieldPayloads = newField.fieldType === 'number' && newField.numberMode === 'children'
                ? childFields.map((child) => ({
                    fieldLabel: `${newField.fieldLabel} - ${child.name}`,
                    fieldType: 'number',
                    description: newField.description,
                    options: [],
                    templateId: selectedTemplate?.id,
                    numberConfig: (() => {
                        const childNumberConfig = {
                            ...(child.suffix ? { suffix: child.suffix } : {}),
                            ...(parsedRanges.length ? { ranges: parsedRanges } : {}),
                        };
                        return Object.keys(childNumberConfig).length > 0 ? childNumberConfig : null;
                    })(),
                }))
                : [{
                    fieldLabel: newField.fieldLabel,
                    fieldType: newField.fieldType,
                    description: newField.description,
                    options: newField.fieldType === 'dropdown' ? newField.options.filter(o => o.trim()) : [],
                    templateId: selectedTemplate?.id,
                    ...(newField.fieldType === 'number' && newField.numberMode === 'default' ? { numberConfig: numberConfigPayload } : {}),
                }];

            const createdFields: FormField[] = [];

            for (const payload of fieldPayloads) {
                const response = await fetch(`${API_BASE_URL}/form-fields`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(payload),
                });
                const data = await response.json();

                if (!data.success) {
                    throw new Error(data.error?.message || data.message || 'Failed to create field');
                }

                const fieldId = data.data.id;
                const fieldResponse = await fetch(`${API_BASE_URL}/form-fields/${fieldId}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                const fieldData = await fieldResponse.json();

                if (fieldData.success) {
                    createdFields.push(fieldData.data);
                }
            }

            if (createdFields.length > 0) {
                setTemplateFields(prev => [
                    ...prev,
                    ...createdFields.map<FormField>((createdField, index) => ({
                        ...createdField,
                        id: Number(createdField.id),
                        is_active: false,
                        is_required: false,
                        is_filterable: false,
                        is_statistical: true,
                        statistics_mode: 'avg' as const,
                        visualization_type: 'bar' as const,
                        display_order: prev.length + index + 1,
                    }))
                ]);
            }

            handleSuccess(
                newField.fieldType === 'number' && newField.numberMode === 'children'
                    ? `${createdFields.length} number child fields created successfully`
                    : 'Custom field created successfully'
            );

            setNewField({
                fieldLabel: '',
                fieldType: 'text',
                numberMode: 'default',
                description: '',
                options: [''],
                childFields: [
                    { name: '', suffixType: '', suffixValue: '' },
                    { name: '', suffixType: '', suffixValue: '' },
                ],
                numberSuffix: '',
                numberRanges: [{ min: '', max: '' }],
            });
            setShowAddField(false);
        } catch (error: unknown) {
            handleError(error, 'Failed to create field');
        } finally {
            setLoading(false);
        }
    };

    const deleteCustomField = async () => {
        if (!fieldToDelete || !selectedTemplate) return;

        try {
            setLoading(true);
            const token = localStorage.getItem('auth_token');

            // Check if this is the origin template
            const isOriginTemplate = fieldToDelete.template_id === selectedTemplate.id;

            let url = `${API_BASE_URL}/form-fields/${fieldToDelete.id}`;
            const method = 'DELETE';

            if (!isOriginTemplate && !isSuperAdmin) {
                // If not origin template and not superadmin, just remove from this template
                url = `${API_BASE_URL}/form-templates/${selectedTemplate.id}/fields/${fieldToDelete.id}`;
            } else if (isSuperAdmin && !isOriginTemplate) {
                // Even superadmin might want to just unbind if they are in a different template context?
                // But user said: "only the the templet the custom field was belongs to have the ablity to delete the cutom field in the other templates the user only can clear the specific custom field"
                // So we follow this rule.
                url = `${API_BASE_URL}/form-templates/${selectedTemplate.id}/fields/${fieldToDelete.id}`;
            }

            const response = await fetch(url, {
                method: method,
                headers: { 'Authorization': `Bearer ${token}` }
            });

            const data = await response.json();
            if (data.success) {
                handleSuccess(isOriginTemplate ? 'Custom field deleted globally' : 'Field removed from template');
                // Remove from local state
                setTemplateFields(prev => prev.filter(f => f.id !== fieldToDelete.id));
                setFieldToDelete(null);
            } else {
                handleError(new Error(data.error?.message || 'Failed to process request'), 'Error');
            }
        } catch (error: unknown) {
            handleError(error, 'Failed to update custom fields');
        } finally {
            setLoading(false);
        }
    };

    const handleProfileUpdate = async (e: FormEvent) => {
        e.preventDefault();
        setProfileLoading(true);
        try {
            await new Promise(resolve => setTimeout(resolve, 1000));
            handleSuccess('Profile updated successfully');
        } catch (error: unknown) {
            handleError(error, 'Failed to update profile');
        } finally {
            setProfileLoading(false);
        }
    };

    const handlePasswordChange = async (e: FormEvent) => {
        e.preventDefault();
        if (passwordData.newPassword !== passwordData.confirmPassword) {
            handleError({ message: 'Passwords do not match' }, 'Validation Error');
            return;
        }
        if (passwordData.newPassword.length < 6) {
            handleError({ message: 'Password must be at least 6 characters' }, 'Validation Error');
            return;
        }
        setPasswordLoading(true);
        try {
            await new Promise(resolve => setTimeout(resolve, 1000));
            handleSuccess('Password changed successfully');
            setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
        } catch (error: unknown) {
            handleError(error, 'Failed to change password');
        } finally {
            setPasswordLoading(false);
        }
    };

    const templateOwnerOptions = (() => {
        if (user?.role === 'zone_admin') {
            return zones
                .filter(z => z.id === user.zoneId)
                .map(z => ({ value: `zone:${z.id}`, label: `Zone: ${z.name}` }));
        }

        if (user?.role === 'woreda_admin') {
            return woredas
                .filter(w => w.id === user.woredaId)
                .map(w => ({ value: `woreda:${w.id}`, label: `Woreda: ${w.name}` }));
        }

        return [
            ...zones.map(z => ({ value: `zone:${z.id}`, label: `Zone: ${z.name}` })),
            ...woredas.map(w => ({ value: `woreda:${w.id}`, label: `Woreda: ${w.name}` })),
        ];
    })();

    const templatesPerPage = 9;
    const templateGroupsPerPage = 12;
    const groupedTemplateCounts = useMemo(() => {
        const counts = new Map<string, number>();
        templates.forEach((t) => {
            const key = t.group_id ? String(t.group_id) : 'ungrouped';
            counts.set(key, (counts.get(key) || 0) + 1);
        });
        return counts;
    }, [templates]);
    const filteredTemplateGroups = templateGroups.filter((group) => {
        const q = templateGroupSearch.trim().toLowerCase();
        if (!q) return true;
        return (
            group.group_name.toLowerCase().includes(q) ||
            (group.description || '').toLowerCase().includes(q) ||
            (group.created_by_name || '').toLowerCase().includes(q)
        );
    });
    const totalTemplateGroupPages = Math.max(1, Math.ceil(filteredTemplateGroups.length / templateGroupsPerPage));
    const paginatedTemplateGroups = filteredTemplateGroups.slice(
        (templateGroupPage - 1) * templateGroupsPerPage,
        templateGroupPage * templateGroupsPerPage
    );
    const isGroupFocused = selectedTemplateGroupFilter !== ALL_TEMPLATE_GROUP_FILTER && !!selectedTemplateGroupFilter;
    const selectedTemplateGroup = useMemo(
        () => templateGroups.find((group) => String(group.id) === selectedTemplateGroupFilter),
        [templateGroups, selectedTemplateGroupFilter]
    );
    const filteredTemplates = templates.filter((t) => {
        const matchesSearch = t.template_name.toLowerCase().includes(templateSearch.toLowerCase()) ||
            (t.description && t.description.toLowerCase().includes(templateSearch.toLowerCase())) ||
            (t.created_by_name && t.created_by_name.toLowerCase().includes(templateSearch.toLowerCase()));
        const matchesStatus = templateStatusFilter === 'all' ||
            (templateStatusFilter === 'active' && t.is_active) ||
            (templateStatusFilter === 'inactive' && !t.is_active);
        const matchesGroup = selectedTemplateGroupFilter === ALL_TEMPLATE_GROUP_FILTER || !selectedTemplateGroupFilter
            ? true
            : selectedTemplateGroupFilter === 'ungrouped'
                ? !t.group_id
                : Number(t.group_id || 0) === Number(selectedTemplateGroupFilter);
        return matchesSearch && matchesStatus && matchesGroup;
    });
    const totalTemplatePages = Math.max(1, Math.ceil(filteredTemplates.length / templatesPerPage));
    const paginatedTemplates = filteredTemplates.slice(
        (templatePage - 1) * templatesPerPage,
        templatePage * templatesPerPage
    );

    useEffect(() => {
        setTemplatePage(1);
    }, [templateSearch, templateStatusFilter, selectedTemplateGroupFilter, selectedTemplateUser, templates.length]);

    useEffect(() => {
        if (templatePage > totalTemplatePages) {
            setTemplatePage(totalTemplatePages);
        }
    }, [templatePage, totalTemplatePages]);

    useEffect(() => {
        if (templateGroupPage > totalTemplateGroupPages) {
            setTemplateGroupPage(totalTemplateGroupPages);
        }
    }, [templateGroupPage, totalTemplateGroupPages]);

    useEffect(() => {
        setTemplateGroupPage(1);
    }, [templateGroupSearch]);

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            {/* Top Action Bar (No redundant hero banner) */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <p className="text-sm text-muted-foreground">
                        {t('pages.settings.templates.subtitle')}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setShowManageGroups(true)}
                    >
                        <FolderOpen className="w-4 h-4" />
                        Manage Groups ({templateGroups.length})
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setShowAddTemplateGroup(true)}
                    >
                        <Plus className="w-4 h-4" />
                        {t('pages.settings.templates.newGroup')}
                    </Button>
                    <MagneticButton size="sm" onClick={() => setShowAddTemplate(true)}>
                        <Plus className="w-4 h-4" />
                        {t('pages.settings.templates.newTemplate')}
                    </MagneticButton>
                </div>
            </div>

            {/* Redesigned Unified Filter Toolbar (Includes Group Filter) */}
            <div className="surface-panel p-4 space-y-3.5">
                <div className="flex flex-wrap items-center gap-3">
                    <SearchExpand
                        value={templateSearch}
                        onChange={setTemplateSearch}
                        placeholder={t('pages.settings.templates.filters.searchTemplatesPlaceholder')}
                        alwaysOpen
                        expandedWidthClass="w-full sm:w-64 lg:w-72"
                    />

                    <div className="w-full sm:w-52">
                        <ModernSelect
                            value={selectedTemplateGroupFilter}
                            onChange={(val) => {
                                setSelectedTemplateGroupFilter(val || ALL_TEMPLATE_GROUP_FILTER);
                                setTemplatePage(1);
                            }}
                            options={[
                                { id: ALL_TEMPLATE_GROUP_FILTER, label: `All Groups (${templates.length})`, icon: <FolderOpen className="w-4 h-4 text-blue-600" /> },
                                ...templateGroups.map((g) => ({
                                    id: String(g.id),
                                    label: `${g.group_name} (${groupedTemplateCounts.get(String(g.id)) || 0})`,
                                })),
                                { id: 'ungrouped', label: `Ungrouped (${groupedTemplateCounts.get('ungrouped') || 0})` },
                            ]}
                            placeholder="All Groups"
                            className="h-10 rounded-xl"
                        />
                    </div>

                    {isSuperAdmin && (
                        <div className="w-full sm:w-48">
                            <ModernSelect
                                value={selectedTemplateUser || 'all'}
                                onChange={(val) => setSelectedTemplateUser(val === 'all' ? '' : val)}
                                options={[
                                    { id: 'all', label: t('pages.registered.filters.allUsers'), icon: <User className="w-4 h-4 text-blue-600" /> },
                                    ...users.map((u) => ({ id: u.id.toString(), label: u.name || u.email, icon: <User className="w-4 h-4 text-muted-foreground" /> })),
                                ]}
                                placeholder={t('pages.registered.filters.allUsers')}
                                className="h-10 rounded-xl"
                            />
                        </div>
                    )}

                    <TapPillGlide
                        size="sm"
                        value={templateStatusFilter}
                        onChange={(next) => setTemplateStatusFilter(next as 'all' | 'active' | 'inactive')}
                        items={[
                            { value: 'all', label: 'All' },
                            { value: 'active', label: 'Active' },
                            { value: 'inactive', label: 'Inactive' },
                        ]}
                    />

                    <div className="ml-auto flex items-center gap-2">
                        {(templateSearch || templateGroupSearch || templateStatusFilter !== 'all' || selectedTemplateGroupFilter !== ALL_TEMPLATE_GROUP_FILTER || selectedTemplateUser) && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                    setTemplateSearch('');
                                    setTemplateGroupSearch('');
                                    setTemplateStatusFilter('all');
                                    setSelectedTemplateGroupFilter(ALL_TEMPLATE_GROUP_FILTER);
                                    setSelectedTemplateUser('');
                                }}
                            >
                                <X className="w-3.5 h-3.5" />
                                Clear
                            </Button>
                        )}
                    </div>
                </div>

                {/* Compact Group Quick-Filter Strip */}
                {templateGroups.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-border/60">
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedTemplateGroupFilter(ALL_TEMPLATE_GROUP_FILTER);
                                setTemplatePage(1);
                            }}
                            className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                                selectedTemplateGroupFilter === ALL_TEMPLATE_GROUP_FILTER
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                            }`}
                        >
                            All ({templates.length})
                        </button>
                        {templateGroups.map((group) => {
                            const active = selectedTemplateGroupFilter === String(group.id);
                            const count = groupedTemplateCounts.get(String(group.id)) || 0;
                            return (
                                <button
                                    key={group.id}
                                    type="button"
                                    onClick={() => {
                                        setSelectedTemplateGroupFilter(String(group.id));
                                        setTemplatePage(1);
                                    }}
                                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                                        active
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                                    }`}
                                >
                                    <span>{group.group_name}</span>
                                    <span className={`text-[10px] ${active ? 'text-blue-100' : 'opacity-70'}`}>
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedTemplateGroupFilter('ungrouped');
                                setTemplatePage(1);
                            }}
                            className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                                selectedTemplateGroupFilter === 'ungrouped'
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                            }`}
                        >
                            Ungrouped ({groupedTemplateCounts.get('ungrouped') || 0})
                        </button>
                    </div>
                )}
            </div>

            {/* Templates Listing (Immediate, Grid or List) */}
            {filteredTemplates.length === 0 ? (
                <div className="surface-panel border-dashed p-8 sm:p-12 text-center">
                    <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center mb-3">
                        <FileText className="w-7 h-7 text-blue-600 dark:text-blue-400" />
                    </div>
                    <h3 className="text-lg font-semibold text-foreground">No templates found</h3>
                    <p className="text-sm text-muted-foreground mt-1">Try adjusting your filters or create a new template.</p>
                </div>
            ) : (
                        <SkeletonHandoff loading={loading && templates.length === 0} skeleton={<SkeletonCardGrid count={4} />}>
                            <div className="table-shell overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead className="bg-muted/40 border-b border-border/70">
                                            <tr>
                                                <th className="h-11 px-4 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Template</th>
                                                <th className="h-11 px-4 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Policy</th>
                                                <th className="h-11 px-4 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Scope / Creator</th>
                                                <th className="h-11 px-4 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                                                <th className="h-11 px-4 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/60">
                                            {paginatedTemplates.map((template) => {
                                                const isHigherRoleTemplate = ['zone_admin', 'woreda_admin'].includes(user?.role || '')
                                                    && ['admin', 'superadmin'].includes(template.created_by_role || '');
                                                const isShareRestrictedForWoredaAdmin = (user?.role === 'woreda_admin')
                                                    && ['zone_admin', 'admin', 'superadmin'].includes(template.created_by_role || '');
                                                const isDefaultTemplate = !!template.is_default;
                                                const canDeleteTemplate = !isDefaultTemplate && !isHigherRoleTemplate;
                                                const canConfigureTemplate = !isHigherRoleTemplate;
                                                const canEditFormTypePolicy = ['admin', 'zone_admin', 'superadmin'].includes(user?.role || '') && canConfigureTemplate;
                                                const needsAdminApproval = template.created_by_role === 'woreda_admin' && template.approval_status !== 'APPROVED';

                                                return (
                                                    <tr key={`list-${template.id}`} className="hover:bg-muted/35 transition-colors">
                                                        <td className="px-4 py-3.5">
                                                            <div className="flex items-center gap-3 min-w-0">
                                                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
                                                                    <FileText className="h-4 w-4" />
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <p className="font-semibold text-foreground truncate">{template.template_name}</p>
                                                                    <p className="text-xs text-muted-foreground truncate max-w-[260px]">
                                                                        {template.description || 'No description'}
                                                                    </p>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-3.5 text-xs text-muted-foreground">
                                                            <span className="font-medium text-foreground">{template.approval_frequency || 'ONCE'}</span>
                                                            <span className="mx-1.5">•</span>
                                                            <span>Req: {Number(template.required_approvals_per_period || 1)}</span>
                                                        </td>
                                                        <td className="px-4 py-3.5 text-xs text-muted-foreground">
                                                            {template.created_by_name || 'System'}
                                                            {template.woreda_name ? ` • ${template.woreda_name}` : template.zone_name ? ` • ${template.zone_name}` : ''}
                                                        </td>
                                                        <td className="px-4 py-3.5">
                                                            <ToggleSquash
                                                                size="sm"
                                                                checked={Boolean(template.is_active)}
                                                                onCheckedChange={() => toggleTemplateActive(template)}
                                                                disabled={loading || !!needsAdminApproval}
                                                                aria-label={template.is_active ? 'Deactivate' : 'Activate'}
                                                            />
                                                        </td>
                                                        <td className="px-4 py-3.5">
                                                            <div className="flex items-center justify-end gap-1">
                                                                {canConfigureTemplate && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                                                                        onClick={() => openFieldConfig(template)}
                                                                        title="Configure Fields"
                                                                    >
                                                                        <SlidersHorizontal className="w-4 h-4" />
                                                                    </Button>
                                                                )}
                                                                {canShareTemplates && !isShareRestrictedForWoredaAdmin && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                                                                        onClick={() => {
                                                                            setShareTemplateTarget({ templateId: template.id, templateName: template.template_name });
                                                                            setShareZoneId(user?.role === 'woreda_admin' && user?.zoneId ? String(user.zoneId) : '');
                                                                            setShareDepartmentId('');
                                                                        }}
                                                                        title="Share Template"
                                                                    >
                                                                        <Share2 className="w-4 h-4" />
                                                                    </Button>
                                                                )}
                                                                {canEditFormTypePolicy && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                                                                        onClick={() => openFormTypeEditor(template)}
                                                                        title="Edit Form Type Policy"
                                                                    >
                                                                        <Edit2 className="w-4 h-4" />
                                                                    </Button>
                                                                )}
                                                                {canDeleteTemplate && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-8 w-8 rounded-lg text-destructive/80 hover:text-destructive hover:bg-destructive/10"
                                                                        onClick={() => deleteTemplate(template.id, template.template_name)}
                                                                        title="Delete Template"
                                                                    >
                                                                        <Trash2 className="w-4 h-4" />
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            {totalTemplatePages > 1 && (
                                <div className="mt-4 surface-panel p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
                                    <p className="text-xs text-muted-foreground">
                                        Showing {(templatePage - 1) * templatesPerPage + 1}-
                                        {Math.min(templatePage * templatesPerPage, filteredTemplates.length)} of {filteredTemplates.length}
                                    </p>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setTemplatePage((prev) => Math.max(1, prev - 1))}
                                            disabled={templatePage <= 1}
                                        >
                                            Previous
                                        </Button>
                                        <span className="text-xs font-medium text-muted-foreground">
                                            Page {templatePage} / {totalTemplatePages}
                                        </span>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setTemplatePage((prev) => Math.min(totalTemplatePages, prev + 1))}
                                            disabled={templatePage >= totalTemplatePages}
                                        >
                                            Next
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </SkeletonHandoff>
                    )}

            {/* Manage Groups Modal */}
            {showManageGroups && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
                    <div className="surface-panel flex w-full max-w-2xl max-h-[85vh] flex-col overflow-hidden shadow-2xl animate-origin-menu">
                        <div className="flex items-center justify-between border-b border-border bg-muted/40 px-6 py-4">
                            <div>
                                <h3 className="text-lg font-semibold text-foreground">{t('pages.settings.templates.groups.title')}</h3>
                                <p className="text-xs text-muted-foreground mt-0.5">Create, edit, or toggle active status for template groups.</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    size="sm"
                                    onClick={() => {
                                        setShowManageGroups(false);
                                        setShowAddTemplateGroup(true);
                                    }}
                                >
                                    <Plus className="w-4 h-4" />
                                    {t('pages.settings.templates.newGroup')}
                                </Button>
                                <button
                                    type="button"
                                    onClick={() => setShowManageGroups(false)}
                                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                        <div className="p-4 border-b border-border">
                            <SearchExpand
                                value={templateGroupSearch}
                                onChange={setTemplateGroupSearch}
                                placeholder={t('pages.settings.templates.groups.searchGroupsPlaceholder')}
                                alwaysOpen
                                expandedWidthClass="w-full"
                            />
                        </div>
                        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                            {filteredTemplateGroups.length === 0 ? (
                                <p className="py-8 text-center text-sm text-muted-foreground">No template groups found.</p>
                            ) : (
                                filteredTemplateGroups.map((group) => {
                                    const active = group.is_active !== false;
                                    const count = groupedTemplateCounts.get(String(group.id)) || 0;
                                    const canEditGroup = isSuperAdmin || user?.role === 'admin' || Number(group.created_by) === Number(user?.id);
                                    return (
                                        <div key={group.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 p-3.5">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <p className="font-semibold text-sm text-foreground truncate">{group.group_name}</p>
                                                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                                        {count} templates
                                                    </span>
                                                </div>
                                                <p className="text-xs text-muted-foreground truncate mt-0.5">
                                                    {group.description || 'No description'}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                {canEditGroup && (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => {
                                                            setShowManageGroups(false);
                                                            openEditTemplateGroup(group);
                                                        }}
                                                    >
                                                        <Edit2 className="w-3.5 h-3.5" />
                                                        Edit
                                                    </Button>
                                                )}
                                                <ToggleSquash
                                                    size="sm"
                                                    checked={active}
                                                    onCheckedChange={() => toggleTemplateGroupActive(group)}
                                                    aria-label={active ? 'Deactivate group' : 'Activate group'}
                                                />
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Template Group Modal */}
            {showEditTemplateGroup && editingTemplateGroup && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
                    <div className="surface-panel w-full max-w-md p-6 shadow-2xl animate-origin-menu">
                        <h3 className="mb-1 text-xl font-semibold text-foreground">Edit Template Group</h3>
                        <p className="mb-4 text-sm text-muted-foreground">Update group name and description.</p>
                        <form onSubmit={saveTemplateGroup} className="space-y-4">
                            <div>
                                <label className="form-label">{t('pages.settings.templates.modals.groupName')} *</label>
                                <input
                                    type="text"
                                    value={editingTemplateGroup.group_name}
                                    onChange={(e) => setEditingTemplateGroup((prev) => prev ? ({ ...prev, group_name: e.target.value }) : prev)}
                                    className="form-input"
                                    required
                                />
                            </div>
                            <div>
                                <label className="form-label">{t('pages.settings.templates.modals.description')}</label>
                                <textarea
                                    value={editingTemplateGroup.description || ''}
                                    onChange={(e) => setEditingTemplateGroup((prev) => prev ? ({ ...prev, description: e.target.value }) : prev)}
                                    className="form-input"
                                    rows={3}
                                />
                            </div>
                            <div className="flex gap-3 pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="flex-1"
                                    onClick={() => {
                                        setShowEditTemplateGroup(false);
                                        setEditingTemplateGroup(null);
                                    }}
                                >
                                    {t('common.cancel')}
                                </Button>
                                <ProgressButton type="submit" loading={loading} loadingLabel={t('pages.settings.profile.saving')} className="flex-1">
                                    {t('common.save')}
                                </ProgressButton>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showFormTypeModal && editingTemplate && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
                    <div className="surface-panel w-full max-w-md p-6 shadow-2xl animate-origin-menu">
                        <h3 className="text-xl font-semibold mb-1">Edit Form Type Policy</h3>
                        <p className="text-sm text-muted-foreground mb-4">{editingTemplate.template_name}</p>
                        <form onSubmit={saveFormTypeEditor} className="space-y-4">
                            <div>
                                <label className="form-label">Approval Frequency</label>
                                <ModernSelect
                                    value={formTypeDraft.approvalFrequency}
                                    onChange={(val) => setFormTypeDraft((prev) => ({ ...prev, approvalFrequency: val as 'ONCE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' }))}
                                    hideIcon
                                    options={[
                                        { id: 'ONCE', label: 'ONCE' },
                                        { id: 'WEEKLY', label: 'WEEKLY' },
                                        { id: 'MONTHLY', label: 'MONTHLY' },
                                        { id: 'YEARLY', label: 'YEARLY' },
                                    ]}
                                />
                            </div>
                            <div>
                                <label className="form-label">Required Approvals Per Period</label>
                                <input
                                    type="number"
                                    min={1}
                                    value={formTypeDraft.requiredApprovalsPerPeriod}
                                    onChange={(e) => setFormTypeDraft((prev) => ({ ...prev, requiredApprovalsPerPeriod: Number(e.target.value || 1) }))}
                                    className="form-input"
                                    required
                                />
                            </div>
                            {formTypeDraft.requiredApprovalsPerPeriod > 1 && ['WEEKLY', 'MONTHLY'].includes(formTypeDraft.approvalFrequency) && (
                                <div>
                                    <label className="form-label">Allowed Submission Days</label>
                                    <div className="mt-2 grid grid-cols-4 gap-2">
                                        {WEEKDAY_OPTIONS.map((day) => {
                                            const selected = formTypeDraft.submissionDays.includes(day.value);
                                            return (
                                                <button
                                                    key={day.value}
                                                    type="button"
                                                    onClick={() => setFormTypeDraft((prev) => ({
                                                        ...prev,
                                                        submissionDays: selected
                                                            ? prev.submissionDays.filter((d) => d !== day.value)
                                                            : [...prev.submissionDays, day.value],
                                                    }))}
                                                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium ${selected ? 'bg-primary text-primary-foreground border-slate-900' : 'bg-card text-card-foreground text-muted-foreground border-border'}`}
                                                >
                                                    {day.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                            {formTypeDraft.requiredApprovalsPerPeriod > 1 && formTypeDraft.approvalFrequency === 'YEARLY' && (
                                <div>
                                    <label className="form-label">Allowed Submission Months</label>
                                    <div className="mt-2 grid grid-cols-4 gap-2">
                                        {MONTH_OPTIONS.map((month) => {
                                            const selected = formTypeDraft.submissionMonths.includes(month.value);
                                            return (
                                                <button
                                                    key={month.value}
                                                    type="button"
                                                    onClick={() => setFormTypeDraft((prev) => ({
                                                        ...prev,
                                                        submissionMonths: selected
                                                            ? prev.submissionMonths.filter((m) => m !== month.value)
                                                            : [...prev.submissionMonths, month.value].sort((a, b) => a - b),
                                                    }))}
                                                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium ${selected ? 'bg-primary text-primary-foreground border-slate-900' : 'bg-card text-card-foreground text-muted-foreground border-border'}`}
                                                >
                                                    {month.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                            <div className="flex justify-end gap-2 pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => { setShowFormTypeModal(false); setEditingTemplate(null); }}
                                >
                                    {t('common.cancel')}
                                </Button>
                                <ProgressButton
                                    type="submit"
                                    loading={loading}
                                    loadingLabel={t('pages.settings.profile.saving')}
                                >
                                    {t('common.save')}
                                </ProgressButton>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {showAddTemplateGroup && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
                    <div className="surface-panel w-full max-w-md p-6 shadow-2xl animate-origin-menu">
                        <h3 className="mb-1 text-xl font-semibold text-foreground">{t('pages.settings.templates.modals.createGroupTitle')}</h3>
                        <p className="mb-4 text-sm text-muted-foreground">{t('pages.settings.templates.modals.createGroupSubtitle')}</p>
                        <form onSubmit={createTemplateGroup} className="space-y-4">
                            <div>
                                <label className="form-label">{t('pages.settings.templates.modals.groupName')} *</label>
                                <input
                                    type="text"
                                    value={newTemplateGroup.name}
                                    onChange={(e) => setNewTemplateGroup((prev) => ({ ...prev, name: e.target.value }))}
                                    className="form-input rounded-xl border-border bg-muted/50 focus:border-slate-400 focus:bg-card text-card-foreground focus:ring-2 focus:ring-slate-200"
                                    required
                                />
                            </div>
                            <div>
                                <label className="form-label">{t('pages.settings.templates.modals.description')}</label>
                                <textarea
                                    value={newTemplateGroup.description}
                                    onChange={(e) => setNewTemplateGroup((prev) => ({ ...prev, description: e.target.value }))}
                                    className="form-input rounded-xl border-border bg-muted/50 focus:border-slate-400 focus:bg-card text-card-foreground focus:ring-2 focus:ring-slate-200"
                                    rows={3}
                                />
                            </div>
                            <div className="flex gap-3 pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="flex-1"
                                    onClick={() => {
                                        setShowAddTemplateGroup(false);
                                        setNewTemplateGroup({ name: '', description: '' });
                                    }}
                                >
                                    {t('common.cancel')}
                                </Button>
                                <ProgressButton
                                    type="submit"
                                    loading={loading}
                                    loadingLabel={t('common.creating')}
                                    className="flex-1"
                                >
                                    {t('pages.settings.templates.modals.createGroup')}
                                </ProgressButton>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {/* Add Template Modal — Upgraded Studio Layout */}
            {showAddTemplate && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="surface-panel flex w-full max-w-3xl max-h-[90vh] flex-col overflow-hidden shadow-2xl animate-origin-menu">
                        {/* Header */}
                        <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/40 px-6 py-4 shrink-0">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                                    <FileText className="h-5 w-5" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-lg font-bold text-foreground truncate">
                                        {t('pages.settings.templates.modals.addTemplateTitle')}
                                    </h3>
                                    <p className="text-xs text-muted-foreground truncate">
                                        {t('pages.settings.templates.modals.addTemplateSubtitle')}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowAddTemplate(false);
                                    setNewTemplate({
                                        name: '',
                                        description: '',
                                        groupId: '',
                                        includeSystemFields: true,
                                        copyCustomFields: false,
                                        sourceTemplateId: '',
                                        orgUnitValue: '',
                                        approvalFrequency: 'ONCE',
                                        requiredApprovalsPerPeriod: 1,
                                        submissionDays: [],
                                        submissionMonths: [],
                                    });
                                }}
                                className="rounded-xl p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={createTemplate} className="flex flex-1 flex-col min-h-0">
                            <div className="flex-1 overflow-y-auto p-6">
                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                                    {/* Left Column: Core Details & Ownership */}
                                    <div className="lg:col-span-6 space-y-4">
                                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                            Template Details
                                        </p>

                                        <div>
                                            <label className="form-label">{t('pages.settings.templates.modals.templateName')} *</label>
                                            <input
                                                type="text"
                                                value={newTemplate.name}
                                                onChange={(e) => setNewTemplate({ ...newTemplate, name: e.target.value })}
                                                className="form-input"
                                                required
                                                placeholder="e.g., Employee Registration"
                                            />
                                        </div>

                                        <div>
                                            <label className="form-label">{t('pages.settings.templates.modals.description')}</label>
                                            <textarea
                                                value={newTemplate.description}
                                                onChange={(e) => setNewTemplate({ ...newTemplate, description: e.target.value })}
                                                className="form-input min-h-[92px]"
                                                rows={3}
                                                placeholder="Brief description of this form template"
                                            />
                                        </div>

                                        <div>
                                            <label className="form-label">{t('pages.settings.templates.modals.organizationUnit')} *</label>
                                            <ModernSelect
                                                value={newTemplate.orgUnitValue}
                                                onChange={(val) => setNewTemplate({ ...newTemplate, orgUnitValue: val })}
                                                hideIcon
                                                placeholder={t('pages.settings.templates.modals.selectOrgUnit')}
                                                options={[
                                                    { id: '', label: t('pages.settings.templates.modals.selectOrgUnit') },
                                                    ...templateOwnerOptions.map((opt) => ({ id: opt.value, label: opt.label })),
                                                ]}
                                            />
                                        </div>

                                        <div>
                                            <label className="form-label">Template Group</label>
                                            <ModernSelect
                                                value={newTemplate.groupId}
                                                onChange={(val) => setNewTemplate({ ...newTemplate, groupId: val })}
                                                hideIcon
                                                placeholder="Ungrouped"
                                                options={[
                                                    { id: '', label: 'Ungrouped' },
                                                    ...templateGroups.map((group) => ({ id: String(group.id), label: group.group_name })),
                                                ]}
                                            />
                                        </div>
                                    </div>

                                    {/* Right Column: Approval Policy & Field Setup */}
                                    <div className="lg:col-span-6 space-y-4">
                                        {['admin', 'zone_admin', 'superadmin'].includes(user?.role || '') && (
                                            <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-3.5">
                                                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                                    Approval Policy
                                                </p>
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div>
                                                        <label className="form-label text-xs">Frequency *</label>
                                                        <ModernSelect
                                                            value={newTemplate.approvalFrequency}
                                                            onChange={(val) => setNewTemplate({ ...newTemplate, approvalFrequency: val as 'ONCE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' })}
                                                            hideIcon
                                                            size="sm"
                                                            options={[
                                                                { id: 'ONCE', label: 'Once' },
                                                                { id: 'WEEKLY', label: 'Per Week' },
                                                                { id: 'MONTHLY', label: 'Per Month' },
                                                                { id: 'YEARLY', label: 'Per Year' },
                                                            ]}
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="form-label text-xs">Required Approvals *</label>
                                                        <input
                                                            type="number"
                                                            min={1}
                                                            value={newTemplate.requiredApprovalsPerPeriod}
                                                            onChange={(e) => setNewTemplate({ ...newTemplate, requiredApprovalsPerPeriod: Number(e.target.value || 1) })}
                                                            className="form-input h-9 text-xs"
                                                            required
                                                        />
                                                    </div>
                                                </div>

                                                {newTemplate.requiredApprovalsPerPeriod > 1 && ['WEEKLY', 'MONTHLY'].includes(newTemplate.approvalFrequency) && (
                                                    <div>
                                                        <label className="form-label text-xs">Allowed Submission Days</label>
                                                        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                                                            {WEEKDAY_OPTIONS.map((day) => {
                                                                const selected = newTemplate.submissionDays.includes(day.value);
                                                                return (
                                                                    <button
                                                                        key={day.value}
                                                                        type="button"
                                                                        onClick={() => setNewTemplate((prev) => ({
                                                                            ...prev,
                                                                            submissionDays: selected
                                                                                ? prev.submissionDays.filter((d) => d !== day.value)
                                                                                : [...prev.submissionDays, day.value],
                                                                        }))}
                                                                        className={`rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                                                                            selected
                                                                                ? 'bg-blue-600 text-white border-blue-600'
                                                                                : 'bg-card text-muted-foreground border-border hover:text-foreground'
                                                                        }`}
                                                                    >
                                                                        {day.label}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}

                                                {newTemplate.requiredApprovalsPerPeriod > 1 && newTemplate.approvalFrequency === 'YEARLY' && (
                                                    <div>
                                                        <label className="form-label text-xs">Allowed Submission Months</label>
                                                        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                                                            {MONTH_OPTIONS.map((month) => {
                                                                const selected = newTemplate.submissionMonths.includes(month.value);
                                                                return (
                                                                    <button
                                                                        key={month.value}
                                                                        type="button"
                                                                        onClick={() => setNewTemplate((prev) => ({
                                                                            ...prev,
                                                                            submissionMonths: selected
                                                                                ? prev.submissionMonths.filter((m) => m !== month.value)
                                                                                : [...prev.submissionMonths, month.value].sort((a, b) => a - b),
                                                                        }))}
                                                                        className={`rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                                                                            selected
                                                                                ? 'bg-blue-600 text-white border-blue-600'
                                                                                : 'bg-card text-muted-foreground border-border hover:text-foreground'
                                                                        }`}
                                                                    >
                                                                        {month.label}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-3">
                                            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                                Initial Field Setup
                                            </p>

                                            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
                                                <div>
                                                    <p className="text-sm font-medium text-foreground">Include System Fields</p>
                                                    <p className="text-xs text-muted-foreground">Default Name, Email, Phone fields</p>
                                                </div>
                                                <ToggleSquash
                                                    size="sm"
                                                    checked={newTemplate.includeSystemFields}
                                                    onCheckedChange={(checked) => setNewTemplate({ ...newTemplate, includeSystemFields: checked })}
                                                    aria-label="Include System Fields"
                                                />
                                            </div>

                                            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
                                                <div>
                                                    <p className="text-sm font-medium text-foreground">Copy Custom Fields</p>
                                                    <p className="text-xs text-muted-foreground">Reuse fields from an existing template</p>
                                                </div>
                                                <ToggleSquash
                                                    size="sm"
                                                    checked={newTemplate.copyCustomFields}
                                                    onCheckedChange={(checked) =>
                                                        setNewTemplate({
                                                            ...newTemplate,
                                                            copyCustomFields: checked,
                                                            sourceTemplateId: checked ? newTemplate.sourceTemplateId : '',
                                                        })
                                                    }
                                                    aria-label="Copy Custom Fields"
                                                />
                                            </div>

                                            {newTemplate.copyCustomFields && (
                                                <div>
                                                    <label className="form-label text-xs">Source Template *</label>
                                                    <ModernSelect
                                                        value={newTemplate.sourceTemplateId}
                                                        onChange={(val) => setNewTemplate({ ...newTemplate, sourceTemplateId: val })}
                                                        hideIcon
                                                        size="sm"
                                                        placeholder="-- Select a template --"
                                                        options={[
                                                            { id: '', label: '-- Select a template --' },
                                                            ...templates.filter(t => t.id !== selectedTemplate?.id).map(t => ({ id: String(t.id), label: t.template_name })),
                                                        ]}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Sticky Footer */}
                            <div className="flex items-center justify-end gap-2.5 border-t border-border bg-muted/30 px-6 py-4 shrink-0">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => {
                                        setShowAddTemplate(false);
                                        setNewTemplate({
                                            name: '',
                                            description: '',
                                            groupId: '',
                                            includeSystemFields: true,
                                            copyCustomFields: false,
                                            sourceTemplateId: '',
                                            orgUnitValue: '',
                                            approvalFrequency: 'ONCE',
                                            requiredApprovalsPerPeriod: 1,
                                            submissionDays: [],
                                            submissionMonths: [],
                                        });
                                    }}
                                >
                                    Cancel
                                </Button>
                                <ProgressButton
                                    type="submit"
                                    loading={loading}
                                    loadingLabel="Creating..."
                                >
                                    Create Template
                                </ProgressButton>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Field Configuration Modal */}
            {/* Field Configuration Modal — Redesigned Split-Pane Studio */}
            {showFieldConfig && selectedTemplate && (() => {
                const systemList = getVisibleConfigFields(templateFields.filter(f => !!(f.is_system_field) && !!(f.is_active)));
                const customList = getVisibleConfigFields(templateFields.filter(f => !(f.is_system_field)));
                const visibleList = configFieldTab === 'system'
                    ? systemList
                    : configFieldTab === 'custom'
                        ? customList
                        : [...systemList, ...customList];
                const activeField = visibleList.find(f => f.id === activeConfigFieldId) || visibleList[0] || null;

                return (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="surface-panel shadow-2xl w-full max-w-5xl h-[90vh] sm:h-[85vh] flex flex-col overflow-hidden animate-origin-menu">
                        {/* Header */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 px-5 py-4 shrink-0">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                                    <SlidersHorizontal className="h-5 w-5" />
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <h3 className="text-base sm:text-lg font-bold text-foreground truncate">Configure Fields</h3>
                                        <span className="rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                                            {systemList.length + customList.length} fields
                                        </span>
                                    </div>
                                    <p className="truncate text-xs text-muted-foreground">{selectedTemplate.template_name}</p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <TapPillGlide
                                    size="sm"
                                    value={configFieldTab}
                                    onChange={(next) => setConfigFieldTab(next as 'all' | 'system' | 'custom')}
                                    items={[
                                        { value: 'all', label: `All (${systemList.length + customList.length})` },
                                        { value: 'system', label: `System (${systemList.length})` },
                                        { value: 'custom', label: `Custom (${customList.length})` },
                                    ]}
                                />
                                <Button size="sm" onClick={() => setShowAddField(true)}>
                                    <Plus className="w-4 h-4" />
                                    <span className="hidden sm:inline">Add Field</span>
                                </Button>
                                <button
                                    type="button"
                                    onClick={() => setShowFieldConfig(false)}
                                    className="rounded-xl p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        {/* Split-Pane Body */}
                        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
                            {/* Left Pane: Field List */}
                            <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-border overflow-y-auto p-3 sm:p-4 space-y-2 bg-muted/20">
                                {visibleList.length === 0 ? (
                                    <div className="flex flex-col items-center justify-center py-12 px-4 text-center rounded-2xl border border-dashed border-border bg-card/50">
                                        <FileText className="w-8 h-8 text-muted-foreground/50 mb-2" />
                                        <p className="text-sm font-medium text-foreground">No fields in this view</p>
                                        <p className="text-xs text-muted-foreground mt-1">Create a custom field to get started.</p>
                                        <Button size="sm" variant="outline" className="mt-4" onClick={() => setShowAddField(true)}>
                                            <Plus className="w-3.5 h-3.5" />
                                            Add Custom Field
                                        </Button>
                                    </div>
                                ) : (
                                    visibleList.map((field) => {
                                        const isSelected = activeField?.id === field.id;
                                        return (
                                            <div
                                                key={field.id}
                                                role="button"
                                                tabIndex={0}
                                                onClick={() => setActiveConfigFieldId(field.id)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        setActiveConfigFieldId(field.id);
                                                    }
                                                }}
                                                className={`group flex items-center justify-between gap-2.5 rounded-xl border p-3 transition-all cursor-pointer ${
                                                    isSelected
                                                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 shadow-sm'
                                                        : 'border-border bg-card hover:bg-muted/50'
                                                }`}
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                                                        isSelected ? 'bg-blue-600 text-white' : 'bg-muted text-muted-foreground'
                                                    }`}>
                                                        {field.display_order ?? '-'}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="text-sm font-semibold text-foreground truncate">
                                                            {toParentDisplayLabel(field)}
                                                        </p>
                                                        <div className="flex items-center gap-1.5 mt-0.5">
                                                            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                                                {field.field_type}
                                                            </span>
                                                            {field.is_system_field ? (
                                                                <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                                                                    • <Lock className="w-2.5 h-2.5" /> System
                                                                </span>
                                                            ) : (
                                                                <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">
                                                                    • Custom
                                                                </span>
                                                            )}
                                                            {field.is_required && (
                                                                <span className="text-[10px] text-destructive font-semibold">• Req</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                                    <button
                                                        type="button"
                                                        onClick={() => moveField(field, 'up')}
                                                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                                                        title="Move Up"
                                                    >
                                                        <ArrowUp className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => moveField(field, 'down')}
                                                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                                                        title="Move Down"
                                                    >
                                                        <ArrowDown className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            {/* Right Pane: Field Inspector */}
                            <div className="lg:col-span-7 overflow-y-auto p-5 sm:p-6">
                                {!activeField ? (
                                    <div className="flex h-full flex-col items-center justify-center text-center py-12 text-muted-foreground">
                                        <SlidersHorizontal className="w-10 h-10 opacity-30 mb-3" />
                                        <p className="text-sm font-medium text-foreground">Select a field to configure</p>
                                        <p className="text-xs mt-1">Click any field on the left to adjust its order, validation, and analytics.</p>
                                    </div>
                                ) : (
                                    <div className="space-y-6">
                                        {/* Field Title & Danger Action */}
                                        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                                    <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                                        {activeField.field_type}
                                                    </span>
                                                    <span className="rounded-md bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                                                        {activeField.is_system_field ? 'System Field' : 'Custom Field'}
                                                    </span>
                                                </div>
                                                <h4 className="text-lg font-bold text-foreground truncate">{toParentDisplayLabel(activeField)}</h4>
                                                {activeField.description && (
                                                    <p className="text-xs text-muted-foreground mt-1">{activeField.description}</p>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                                {activeField.is_system_field ? (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => removeSystemFieldFromTemplate(activeField.id)}
                                                        className="text-amber-600 border-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                                                    >
                                                        <X className="w-3.5 h-3.5" />
                                                        Unlink
                                                    </Button>
                                                ) : (activeField.created_by === user?.id || isSuperAdmin) ? (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => setFieldToDelete({
                                                            id: activeField.id,
                                                            name: activeField.field_label,
                                                            template_id: activeField.template_id
                                                        })}
                                                        className="text-destructive border-destructive/30 hover:bg-destructive/10"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                        {activeField.template_id === selectedTemplate.id ? 'Delete' : 'Remove'}
                                                    </Button>
                                                ) : null}
                                            </div>
                                        </div>

                                        {/* Order Controls */}
                                        <div className="rounded-xl border border-border bg-muted/25 p-4 flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <p className="text-sm font-semibold text-foreground">Display Order</p>
                                                <p className="text-xs text-muted-foreground">Position of this field in the form.</p>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => moveFieldToExtreme(activeField, 'top')} title="Move to Top">
                                                    <ChevronsUp className="w-4 h-4" />
                                                </Button>
                                                <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => moveField(activeField, 'up')} title="Move Up">
                                                    <ArrowUp className="w-4 h-4" />
                                                </Button>
                                                <input
                                                    type="number"
                                                    value={activeField.display_order ?? ''}
                                                    onChange={(e) => {
                                                        if (e.target.value === '') return;
                                                        const nextOrder = parseInt(e.target.value, 10);
                                                        if (!Number.isNaN(nextOrder)) updateDisplayOrder(activeField, nextOrder);
                                                    }}
                                                    className="h-8 w-14 rounded-lg border border-input bg-background text-center text-xs font-bold focus:outline-none focus:ring-2 focus:ring-ring/30"
                                                />
                                                <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => moveField(activeField, 'down')} title="Move Down">
                                                    <ArrowDown className="w-4 h-4" />
                                                </Button>
                                                <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => moveFieldToExtreme(activeField, 'bottom')} title="Move to Bottom">
                                                    <ChevronsDown className="w-4 h-4" />
                                                </Button>
                                            </div>
                                        </div>

                                        {/* Behavior Toggles Grid */}
                                        <div>
                                            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Field Behavior</p>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div className="flex items-center justify-between rounded-xl border border-border bg-card p-3.5">
                                                    <div>
                                                        <p className="text-sm font-medium text-foreground">Active</p>
                                                        <p className="text-xs text-muted-foreground">Visible on the form</p>
                                                    </div>
                                                    <ToggleSquash
                                                        size="sm"
                                                        checked={!!(activeField.is_active)}
                                                        onCheckedChange={(checked) => toggleFieldActive(activeField.id, checked)}
                                                        aria-label="Toggle visibility"
                                                    />
                                                </div>

                                                <div className="flex items-center justify-between rounded-xl border border-border bg-card p-3.5">
                                                    <div>
                                                        <p className="text-sm font-medium text-foreground">Required</p>
                                                        <p className="text-xs text-muted-foreground">Must be filled to submit</p>
                                                    </div>
                                                    <ToggleSquash
                                                        size="sm"
                                                        checked={!!(activeField.is_required)}
                                                        onCheckedChange={(checked) => toggleFieldRequired(activeField.id, checked)}
                                                        aria-label="Toggle requirement"
                                                    />
                                                </div>

                                                <div className="flex items-center justify-between rounded-xl border border-border bg-card p-3.5">
                                                    <div>
                                                        <p className="text-sm font-medium text-foreground">Filterable</p>
                                                        <p className="text-xs text-muted-foreground">Show in data filters</p>
                                                    </div>
                                                    <ToggleSquash
                                                        size="sm"
                                                        checked={!!(activeField.is_filterable)}
                                                        onCheckedChange={(checked) => toggleFieldFilterable(activeField.id, checked)}
                                                        aria-label="Toggle filterable"
                                                    />
                                                </div>

                                                <div className="flex items-center justify-between rounded-xl border border-border bg-card p-3.5">
                                                    <div>
                                                        <p className="text-sm font-medium text-foreground">Statistics</p>
                                                        <p className="text-xs text-muted-foreground">Include in analytics charts</p>
                                                    </div>
                                                    <ToggleSquash
                                                        size="sm"
                                                        checked={!!(activeField.is_statistical ?? true)}
                                                        onCheckedChange={(checked) => toggleFieldStatistical(activeField.id, checked)}
                                                        aria-label="Toggle statistics visibility"
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        {/* Analytics & Options */}
                                        {((['dropdown', 'number', 'text'].includes(activeField.field_type) && !!(activeField.is_statistical ?? true)) ||
                                            activeField.field_type === 'dropdown' ||
                                            (activeField.field_type === 'number' && activeField.field_label.includes(' - '))) && (
                                            <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-3">
                                                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Analytics & Options</p>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    {activeField.field_type === 'number' && !!(activeField.is_statistical ?? true) && (
                                                        <div>
                                                            <label className="form-label text-xs">Calculation Mode</label>
                                                            <ModernSelect
                                                                value={activeField.statistics_mode || 'avg'}
                                                                onChange={(val) => updateFieldStatisticsMode(activeField.id, val as 'avg' | 'sum' | 'both')}
                                                                hideIcon
                                                                size="sm"
                                                                options={[
                                                                    { id: 'avg', label: 'Average (Avg)' },
                                                                    { id: 'sum', label: 'Total (Sum)' },
                                                                    { id: 'both', label: 'Both (Avg & Total)' },
                                                                ]}
                                                            />
                                                        </div>
                                                    )}
                                                    {['dropdown', 'number', 'text'].includes(activeField.field_type) && !!(activeField.is_statistical ?? true) && (
                                                        <div>
                                                            <label className="form-label text-xs">Chart Visualization</label>
                                                            <ModernSelect
                                                                value={activeField.visualization_type || (activeField.field_name === 'sex' ? 'pie' : activeField.field_name === 'education_place' ? 'progress' : 'bar')}
                                                                onChange={(val) => updateFieldVisualizationType(activeField.id, val as 'bar' | 'pie' | 'progress')}
                                                                hideIcon
                                                                size="sm"
                                                                options={[
                                                                    { id: 'bar', label: 'Bar Chart' },
                                                                    { id: 'pie', label: 'Pie Chart' },
                                                                    { id: 'progress', label: 'Progress Bars' },
                                                                ]}
                                                            />
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="flex flex-wrap gap-2 pt-1">
                                                    {activeField.field_type === 'dropdown' && (
                                                        <Button variant="outline" size="sm" onClick={() => openEditOptions(activeField)}>
                                                            <Edit2 className="w-3.5 h-3.5" />
                                                            Manage Options ({activeField.options?.length || 0})
                                                        </Button>
                                                    )}
                                                    {activeField.field_type === 'number' && activeField.field_label.includes(' - ') && (
                                                        <Button variant="outline" size="sm" onClick={() => openEditNumberGroup(activeField)}>
                                                            <Edit2 className="w-3.5 h-3.5" />
                                                            Edit Parent Group
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/30 px-6 py-4 shrink-0">
                            <p className="text-xs text-muted-foreground hidden sm:block">
                                Changes to field toggles & order are saved with your configuration.
                            </p>
                            <div className="flex items-center gap-2 ml-auto">
                                <Button variant="outline" onClick={() => setShowFieldConfig(false)}>
                                    Close
                                </Button>
                                <ProgressButton
                                    onClick={saveFieldConfig}
                                    loading={loading}
                                    loadingLabel="Saving..."
                                >
                                    Save & Done
                                </ProgressButton>
                            </div>
                        </div>
                    </div>
                </div>
                );
            })()}

            {/* Share Template Modal */}
            {shareTemplateTarget && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
                    <div className="surface-panel flex w-full max-w-2xl max-h-[90vh] flex-col overflow-hidden shadow-2xl animate-origin-menu">
                        <div className="shrink-0 border-b border-border bg-muted/50 px-6 py-5">
                            <div className="flex items-start justify-between gap-4">
                                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-card-foreground text-muted-foreground">
                                    <FileText className="h-5 w-5" />
                                </div>
                                <button
                                    onClick={() => {
                                        setShareTemplateTarget(null);
                                        setShareZoneId('');
                                        setShareDepartmentId('');
                                    }}
                                    className="rounded-full p-1 text-slate-400 transition-colors hover:bg-accent hover:text-muted-foreground"
                                    aria-label="Close"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                            <div>
                                <h3 className="mt-3 text-xl font-semibold text-foreground">Share Template</h3>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    Share <span className="font-medium text-muted-foreground">{shareTemplateTarget.templateName}</span> to a zone department.
                                </p>
                                <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-border bg-card text-card-foreground px-3 py-1 text-xs font-medium text-muted-foreground">
                                    <Activity className="h-3.5 w-3.5" />
                                    Template access is scoped by zone and department
                                </div>
                            </div>
                        </div>

                        <div className="flex-1 space-y-4 overflow-y-auto p-6 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                            {(user?.role === 'admin' || user?.role === 'superadmin') && (
                                <div className="rounded-xl border border-border bg-muted/50 p-4">
                                    <label className="form-label text-muted-foreground">Zone *</label>
                                    <ModernSelect
                                        value={shareZoneId}
                                        onChange={(val) => {
                                            setShareZoneId(val);
                                            setShareDepartmentId('');
                                        }}
                                        hideIcon
                                        className="mt-1"
                                        placeholder="Select zone"
                                        options={[
                                            { id: '', label: 'Select zone' },
                                            ...zones.map((zone) => ({ id: String(zone.id), label: zone.name })),
                                        ]}
                                    />
                                </div>
                            )}

                            <div className="rounded-xl border border-border bg-muted/50 p-4">
                                <label className="form-label text-muted-foreground">Department *</label>
                                <ModernSelect
                                    value={shareDepartmentId}
                                    onChange={setShareDepartmentId}
                                    disabled={!shareZoneId}
                                    hideIcon
                                    className="mt-1"
                                    placeholder="Select department"
                                    options={[
                                        { id: '', label: 'Select department' },
                                        ...departments
                                            .filter((department) => String(department.zone_id) === String(shareZoneId))
                                            .map((department) => ({ id: String(department.id), label: department.name })),
                                    ]}
                                />
                                {!shareZoneId && (
                                    <p className="text-xs text-muted-foreground mt-2">Select a zone first to view departments.</p>
                                )}
                            </div>
                        </div>

                        <div className="shrink-0 border-t border-border bg-card text-card-foreground px-6 py-4">
                            <div className="flex gap-3">
                                <button
                                    onClick={() => {
                                        setShareTemplateTarget(null);
                                        setShareZoneId('');
                                        setShareDepartmentId('');
                                    }}
                                    className="flex-1 rounded-xl border border-border bg-card text-card-foreground px-4 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={shareTemplateToDepartment}
                                    disabled={!shareZoneId || !shareDepartmentId || loading}
                                    className="flex-1 rounded-xl border border-slate-900 bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                    {loading ? 'Sharing...' : 'Share'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Shared Info Modal */}
            {sharedInfoTemplate && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
                    <div className="surface-panel flex w-full max-w-2xl flex-col overflow-hidden shadow-2xl animate-origin-menu">
                        <div className="shrink-0 border-b border-border px-6 py-4">
                            <h3 className="text-xl font-semibold text-foreground">Shared Template</h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                                <span className="font-medium text-muted-foreground">{sharedInfoTemplate.name}</span> is shared with:
                            </p>
                        </div>

                        <div className="max-h-72 overflow-y-auto px-6 py-4">
                            {loadingTemplateShares ? (
                                <div className="rounded-xl border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
                                    Loading...
                                </div>
                            ) : templateShareEntries.length > 0 ? (
                                <div className="space-y-2 rounded-xl border border-border bg-muted/50 p-3">
                                    {templateShareEntries.map((entry) => (
                                        <div key={entry.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card text-card-foreground p-2.5">
                                            <span className="text-sm text-muted-foreground">
                                                {entry.zone_name}{entry.department_name ? ` / ${entry.department_name}` : ''}
                                            </span>
                                            {((isSuperAdmin || user?.role === 'admin')
                                                || (['zone_admin', 'woreda_admin'].includes(user?.role || '') && Number(sharedInfoTemplate?.createdBy) === Number(user?.id))) && (
                                                    <button
                                                        onClick={() => removeTemplateShareEntry(entry)}
                                                        className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60"
                                                        disabled={loading}
                                                    >
                                                        Remove
                                                    </button>
                                                )}
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="rounded-xl border border-border bg-muted/50 p-3 text-sm text-muted-foreground whitespace-pre-wrap">
                                    {sharedInfoTemplate.sharedWith || 'No departments found'}
                                </div>
                            )}
                        </div>

                        <div className="shrink-0 border-t border-border bg-card text-card-foreground px-6 py-4">
                            <div className="flex justify-end">
                                <button
                                    onClick={() => {
                                        setSharedInfoTemplate(null);
                                        setTemplateShareEntries([]);
                                    }}
                                    className="rounded-xl border border-border bg-card text-card-foreground px-4 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted"
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Add Custom Field Modal */}
            {showAddField && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
                    <div className="surface-panel flex max-h-[78vh] w-full max-w-2xl flex-col overflow-hidden shadow-2xl animate-origin-menu">
                        <style>{`
                            .scrollbar-hide::-webkit-scrollbar { display: none; }
                            .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
                        `}</style>
                        <div className="border-b border-border bg-muted/50 px-6 py-4">
                            <h3 className="text-xl font-semibold text-foreground">Add Custom Field</h3>
                            <p className="mt-1 text-sm text-muted-foreground">Configure field type and options without expanding modal height.</p>
                        </div>
                        <form onSubmit={createCustomField} className="flex min-h-0 flex-1 flex-col">
                            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5 scrollbar-hide">
                                <div>
                                    <label className="form-label">Field Label *</label>
                                    <input
                                        type="text"
                                        value={newField.fieldLabel}
                                        onChange={(e) => setNewField({ ...newField, fieldLabel: e.target.value })}
                                        className="form-input rounded-xl border-border bg-muted/50 focus:border-slate-400 focus:bg-card text-card-foreground focus:ring-2 focus:ring-slate-200"
                                        required
                                        placeholder="e.g., Department"
                                    />
                                </div>
                                <div>
                                    <label className="form-label">Field Type *</label>
                                    <ModernSelect
                                        value={newField.fieldType}
                                        onChange={(val) => setNewField({ ...newField, fieldType: val, numberMode: 'default' })}
                                        hideIcon
                                        options={[
                                            { id: 'text', label: 'Text' },
                                            { id: 'dropdown', label: 'Dropdown' },
                                            { id: 'number', label: 'Number' },
                                            { id: 'email', label: 'Email' },
                                            { id: 'date', label: 'Date' },
                                        ]}
                                    />
                                </div>
                                <div>
                                    <label className="form-label">Description</label>
                                    <textarea
                                        value={newField.description}
                                        onChange={(e) => setNewField({ ...newField, description: e.target.value })}
                                        className="form-input rounded-xl border-border bg-muted/50 focus:border-slate-400 focus:bg-card text-card-foreground focus:ring-2 focus:ring-slate-200"
                                        rows={2}
                                        placeholder="Help text for this field"
                                    />
                                </div>
                                {newField.fieldType === 'dropdown' && (
                                    <div>
                                        <label className="form-label">Options *</label>
                                        {newField.options.map((option, index) => (
                                            <div key={index} className="flex gap-2 mb-2">
                                                <input
                                                    type="text"
                                                    value={option}
                                                    onChange={(e) => {
                                                        const newOptions = [...newField.options];
                                                        newOptions[index] = e.target.value;
                                                        setNewField({ ...newField, options: newOptions });
                                                    }}
                                                    className="form-input flex-1 rounded-xl border-border bg-muted/50 focus:border-slate-400 focus:bg-card text-card-foreground focus:ring-2 focus:ring-slate-200"
                                                    placeholder={`Option ${index + 1}`}
                                                />
                                                {newField.options.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const newOptions = newField.options.filter((_, i) => i !== index);
                                                            setNewField({ ...newField, options: newOptions });
                                                        }}
                                                        className="text-red-600 hover:text-red-800"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                        <button
                                            type="button"
                                            onClick={() => setNewField({ ...newField, options: [...newField.options, ''] })}
                                            className="mt-2 w-full rounded-xl border border-border bg-card text-card-foreground px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted"
                                        >
                                            <Plus className="w-4 h-4 inline mr-1" />
                                            Add Option
                                        </button>
                                    </div>
                                )}
                                {newField.fieldType === 'number' && (
                                    <div>
                                        <label className="form-label">Number Field Mode *</label>
                                        <ModernSelect
                                            value={newField.numberMode}
                                            onChange={(val) => setNewField({ ...newField, numberMode: val as 'default' | 'children' })}
                                            hideIcon
                                            options={[
                                                { id: 'default', label: 'Default Number Field' },
                                                { id: 'children', label: 'Number With Child Fields' },
                                            ]}
                                        />
                                        {newField.numberMode === 'children' && (
                                            <>
                                                <label className="form-label mt-3">Child Field Names *</label>
                                                <p className="text-xs text-muted-foreground mb-2">
                                                    Add at least 2 child fields. Each child can have its own optional suffix.
                                                </p>
                                                {newField.childFields.map((child, index) => (
                                                    <div key={index} className="flex gap-2 mb-2">
                                                        <input
                                                            type="text"
                                                            value={child.name}
                                                            onChange={(e) => {
                                                                const updatedChildren = [...newField.childFields];
                                                                updatedChildren[index] = { ...updatedChildren[index], name: e.target.value };
                                                                setNewField({ ...newField, childFields: updatedChildren });
                                                            }}
                                                            className="form-input flex-1"
                                                            placeholder={`Child field ${index + 1} (e.g., Male)`}
                                                            required
                                                        />
                                                        <ModernSelect
                                                            value={child.suffixType}
                                                            onChange={(val) => {
                                                                const updatedChildren = [...newField.childFields];
                                                                updatedChildren[index] = {
                                                                    ...updatedChildren[index],
                                                                    suffixType: val,
                                                                    suffixValue: '',
                                                                };
                                                                setNewField({ ...newField, childFields: updatedChildren });
                                                            }}
                                                            hideIcon
                                                            className="w-36 shrink-0"
                                                            placeholder="Suffix Type"
                                                            options={[
                                                                { id: '', label: 'Suffix Type' },
                                                                { id: 'measurement', label: 'Measurement' },
                                                                { id: 'currency', label: 'Currency' },
                                                            ]}
                                                        />
                                                        <ModernSelect
                                                            value={child.suffixValue}
                                                            onChange={(val) => {
                                                                const updatedChildren = [...newField.childFields];
                                                                updatedChildren[index] = { ...updatedChildren[index], suffixValue: val };
                                                                setNewField({ ...newField, childFields: updatedChildren });
                                                            }}
                                                            disabled={!child.suffixType}
                                                            hideIcon
                                                            className="w-36 shrink-0"
                                                            placeholder="Select Suffix"
                                                            options={[
                                                                { id: '', label: 'Select Suffix' },
                                                                ...(child.suffixType === 'measurement'
                                                                    ? MEASUREMENT_SUFFIX_PRESETS
                                                                    : child.suffixType === 'currency'
                                                                        ? CURRENCY_SUFFIX_PRESETS
                                                                        : []).map((suffix) => ({ id: suffix, label: suffix })),
                                                            ]}
                                                        />
                                                        {newField.childFields.length > 2 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const updatedChildren = newField.childFields.filter((_, i) => i !== index);
                                                                    setNewField({ ...newField, childFields: updatedChildren });
                                                                }}
                                                                className="text-red-600 hover:text-red-800"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        )}
                                                    </div>
                                                ))}
                                                <button
                                                    type="button"
                                                    onClick={() => setNewField({ ...newField, childFields: [...newField.childFields, { name: '', suffixType: '', suffixValue: '' }] })}
                                                    className="mt-2 w-full rounded-xl border border-border bg-card text-card-foreground px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted"
                                                >
                                                    <Plus className="w-4 h-4 inline mr-1" />
                                                    Add Child Field
                                                </button>
                                            </>
                                        )}
                                        {newField.numberMode === 'default' && (
                                            <>
                                                <label className="form-label mt-3">Number Suffix (Optional)</label>
                                                <input
                                                    type="text"
                                                    value={newField.numberSuffix}
                                                    onChange={(e) => setNewField({ ...newField, numberSuffix: e.target.value })}
                                                    className="form-input rounded-xl border-border bg-muted/50 focus:border-slate-400 focus:bg-card text-card-foreground focus:ring-2 focus:ring-slate-200"
                                                    list="number-suffix-presets"
                                                    placeholder="e.g., years, kg, %, cm"
                                                />
                                                <datalist id="number-suffix-presets">
                                                    {[...MEASUREMENT_SUFFIX_PRESETS, ...CURRENCY_SUFFIX_PRESETS].map((suffix) => (
                                                        <option key={suffix} value={suffix} />
                                                    ))}
                                                </datalist>
                                                <div className="mt-2">
                                                    <p className="text-xs font-medium text-muted-foreground mb-1">Measurement Presets</p>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {MEASUREMENT_SUFFIX_PRESETS.map((suffix) => (
                                                            <button
                                                                key={`m-${suffix}`}
                                                                type="button"
                                                                onClick={() => setNewField({ ...newField, numberSuffix: suffix })}
                                                                className="rounded-full border border-border bg-card text-card-foreground px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted"
                                                            >
                                                                {suffix}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                                <div className="mt-2">
                                                    <p className="text-xs font-medium text-muted-foreground mb-1">Currency Presets</p>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {CURRENCY_SUFFIX_PRESETS.map((suffix) => (
                                                            <button
                                                                key={`c-${suffix}`}
                                                                type="button"
                                                                onClick={() => setNewField({ ...newField, numberSuffix: suffix })}
                                                                className="rounded-full border border-border bg-card text-card-foreground px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted"
                                                            >
                                                                {suffix}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                                <label className="form-label mt-3">Custom Ranges (Optional)</label>
                                                <p className="text-xs text-muted-foreground mb-2">
                                                    Define ranges for statistics buckets. Example: 0-5, 6-10, 11-15.
                                                </p>
                                                {newField.numberRanges.map((range, index) => (
                                                    <div key={index} className="flex gap-2 mb-2 items-center">
                                                        <input
                                                            type="number"
                                                            value={range.min}
                                                            onChange={(e) => {
                                                                const updated = [...newField.numberRanges];
                                                                updated[index] = { ...updated[index], min: e.target.value };
                                                                setNewField({ ...newField, numberRanges: updated });
                                                            }}
                                                            className="form-input flex-1 rounded-xl border-border bg-muted/50 focus:border-slate-400 focus:bg-card text-card-foreground focus:ring-2 focus:ring-slate-200"
                                                            placeholder="Min"
                                                        />
                                                        <span className="text-muted-foreground text-sm">to</span>
                                                        <input
                                                            type="number"
                                                            value={range.max}
                                                            onChange={(e) => {
                                                                const updated = [...newField.numberRanges];
                                                                updated[index] = { ...updated[index], max: e.target.value };
                                                                setNewField({ ...newField, numberRanges: updated });
                                                            }}
                                                            className="form-input flex-1 rounded-xl border-border bg-muted/50 focus:border-slate-400 focus:bg-card text-card-foreground focus:ring-2 focus:ring-slate-200"
                                                            placeholder="Max"
                                                        />
                                                        {newField.numberRanges.length > 1 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const updated = newField.numberRanges.filter((_, i) => i !== index);
                                                                    setNewField({ ...newField, numberRanges: updated });
                                                                }}
                                                                className="text-red-600 hover:text-red-800"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        )}
                                                    </div>
                                                ))}
                                                <button
                                                    type="button"
                                                    onClick={() => setNewField({ ...newField, numberRanges: [...newField.numberRanges, { min: '', max: '' }] })}
                                                    className="mt-2 w-full rounded-xl border border-border bg-card text-card-foreground px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted"
                                                >
                                                    <Plus className="w-4 h-4 inline mr-1" />
                                                    Add Range
                                                </button>
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>
                            <div className="shrink-0 flex gap-3 border-t border-border bg-card text-card-foreground px-6 py-4">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowAddField(false);
                                        setNewField({
                                            fieldLabel: '',
                                            fieldType: 'text',
                                            numberMode: 'default',
                                            description: '',
                                            options: [''],
                                            childFields: [
                                                { name: '', suffixType: '', suffixValue: '' },
                                                { name: '', suffixType: '', suffixValue: '' },
                                            ],
                                            numberSuffix: '',
                                            numberRanges: [{ min: '', max: '' }],
                                        });
                                    }}
                                    className="flex-1 rounded-xl border border-border bg-card text-card-foreground px-4 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="flex-1 rounded-xl border border-slate-900 bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                                >
                                    {loading ? 'Creating...' : 'Create Field'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Edit Number Group Modal */}
            {showEditNumberGroup && editingNumberGroup && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[70] p-4">
                    <div className="surface-panel w-full max-w-2xl max-h-[90vh] shadow-2xl overflow-hidden flex flex-col animate-origin-menu">
                        <div className="shrink-0 flex items-start justify-between gap-4 px-6 py-5 border-b border-border bg-muted/50">
                            <div>
                                <h3 className="text-xl font-semibold text-foreground">Edit Parent Field Group</h3>
                                <p className="text-sm text-muted-foreground mt-1">Update the parent label and child field names together.</p>
                            </div>
                            <button
                                onClick={() => {
                                    setShowEditNumberGroup(false);
                                    setEditingNumberGroup(null);
                                }}
                                className="text-slate-400 hover:text-muted-foreground transition-colors"
                                aria-label="Close"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden p-6 space-y-5">
                            <div className="rounded-xl border border-border bg-muted/50/70 p-4">
                                <label className="form-label text-muted-foreground">Parent Field Name *</label>
                                <input
                                    type="text"
                                    value={editingNumberGroup.parentLabel}
                                    onChange={(e) => setEditingNumberGroup(prev => prev ? { ...prev, parentLabel: e.target.value } : prev)}
                                    className="form-input mt-1 border-border focus:border-slate-500 focus:ring-slate-200"
                                    placeholder="Parent field name"
                                />
                            </div>

                            <div className="rounded-xl border border-border bg-muted/50/70 p-4">
                                <label className="form-label text-muted-foreground">Description</label>
                                <textarea
                                    value={editingNumberGroup.description}
                                    onChange={(e) => setEditingNumberGroup(prev => prev ? { ...prev, description: e.target.value } : prev)}
                                    className="form-input mt-1 border-border focus:border-slate-500 focus:ring-slate-200"
                                    rows={2}
                                    placeholder="Description for all child fields"
                                />
                            </div>

                            <div className="rounded-xl border border-border bg-card text-card-foreground p-4">
                                <div className="flex items-center justify-between mb-3">
                                    <label className="form-label text-muted-foreground">Child Fields</label>
                                    <span className="text-xs font-medium text-muted-foreground">{editingNumberGroup.children.length} fields</span>
                                </div>
                                <div className="space-y-2 max-h-64 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden pr-1">
                                    {editingNumberGroup.children.map((child, index) => (
                                        <div key={child.id} className="flex items-center gap-2">
                                            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-muted text-xs font-semibold text-muted-foreground">
                                                {index + 1}
                                            </span>
                                            <input
                                                type="text"
                                                value={child.childLabel}
                                                onChange={(e) => setEditingNumberGroup(prev => prev ? {
                                                    ...prev,
                                                    children: prev.children.map((c) => c.id === child.id ? { ...c, childLabel: e.target.value } : c)
                                                } : prev)}
                                                className="form-input flex-1 border-border focus:border-slate-500 focus:ring-slate-200"
                                                placeholder={`Child ${index + 1}`}
                                            />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="shrink-0 px-6 py-4 border-t border-border bg-card text-card-foreground flex gap-3">
                            <button
                                onClick={() => {
                                    setShowEditNumberGroup(false);
                                    setEditingNumberGroup(null);
                                }}
                                className="flex-1 rounded-xl border border-border bg-card text-card-foreground px-4 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={saveNumberGroupEdit}
                                disabled={loading}
                                className="flex-1 rounded-xl border border-slate-900 bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {loading ? 'Saving...' : 'Update Group'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Field Options Modal */}
            {showEditOptions && editingField && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[70] p-4">
                    <div className="surface-panel w-full max-w-2xl p-6 shadow-2xl animate-origin-menu">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-xl font-semibold">Edit Options - {editingField.field_label}</h3>
                            <button
                                onClick={() => {
                                    setShowEditOptions(false);
                                    setEditingField(null);
                                    setNewOption('');
                                }}
                                className="text-muted-foreground hover:text-foreground"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="space-y-4">
                            {/* Existing Options */}
                            <div>
                                <label className="form-label">Current Options</label>
                                <div className="space-y-2 max-h-64 overflow-y-auto">
                                    {editingField.options && editingField.options.length > 0 ? (
                                        editingField.options.map((option) => (
                                            <div
                                                key={option.id}
                                                className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
                                            >
                                                <span className="font-medium">{option.option_value}</span>
                                                <button
                                                    onClick={() => setOptionToDelete(option.id)}
                                                    disabled={editingField.options!.length <= 1}
                                                    className="text-red-600 hover:text-red-800 disabled:opacity-50 disabled:cursor-not-allowed"
                                                    title={editingField.options!.length <= 1 ? 'At least one option required' : 'Delete'}
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        ))
                                    ) : (
                                        <p className="text-sm text-muted-foreground text-center py-4">
                                            No options yet
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* Add New Option */}
                            <div>
                                <label className="form-label">Add New Option</label>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={newOption}
                                        onChange={(e) => setNewOption(e.target.value)}
                                        placeholder="Enter option value..."
                                        className="form-input flex-1"
                                        onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), addOptionToField())}
                                    />
                                    <button
                                        onClick={addOptionToField}
                                        disabled={!newOption.trim()}
                                        className="btn-primary flex items-center gap-1"
                                    >
                                        <Plus className="w-4 h-4" />
                                        Add
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="mt-6">
                            <button
                                onClick={() => {
                                    setShowEditOptions(false);
                                    setEditingField(null);
                                    setNewOption('');
                                }}
                                className="w-full rounded-xl border border-slate-900 bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Option Confirmation Modal */}
            <DeleteConfirmModal
                isOpen={optionToDelete !== null}
                onClose={() => setOptionToDelete(null)}
                onConfirm={deleteOptionFromField}
                title="Delete Option?"
                message="Are you sure you want to delete this option? This action cannot be undone."
            />

            <DeleteConfirmModal
                isOpen={templateToDelete !== null}
                onClose={() => setTemplateToDelete(null)}
                onConfirm={confirmDeleteTemplate}
                title="Delete Template?"
                itemName={templateToDelete?.name}
                loading={loading}
            />

            {/* Delete/Remove Custom Field Confirmation Modal */}
            <DeleteConfirmModal
                isOpen={fieldToDelete !== null}
                onClose={() => setFieldToDelete(null)}
                onConfirm={deleteCustomField}
                title={fieldToDelete?.template_id === selectedTemplate?.id ? "Delete Custom Field Permanent?" : "Remove Field from Template?"}
                itemName={fieldToDelete?.name + (fieldToDelete?.template_id !== selectedTemplate?.id ? " (unlinking)" : "")}
                loading={loading}
            />
        </div>
    );
};

export default Templates;
