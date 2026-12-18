import { useState, useEffect } from 'react';
import { Users, UserPlus, Shield, UserCheck, UserX, Edit, Trash2, Activity, Upload, Image as ImageIcon, Save, Loader2, Layout, X, ChevronLeft, ChevronRight, Building2, MapPin, Layers } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import ModernSelect from '@/components/ModernSelect';
import { API_BASE_URL } from '@/services/api';
import { Button } from '@/components/ui/button';
import { HoldToConfirmButton, MagneticButton, ProgressButton, SearchExpand, SkeletonTableRows, TapPillGlide, ToggleSquash } from '@/components/motion';

interface User {
    id: number;
    email: string;
    name: string;
    role: string;
    zone_id?: number | null;
    woreda_id?: number | null;
    department_id?: number | null;
    is_active: boolean;
    last_login: string | null;
    created_at: string;
}

interface UserStats {
    total_users: number;
    active_users: number;
    inactive_users: number;
    superadmins: number;
    admins: number;
    zone_admins?: number;
    woreda_admins?: number;
    regular_users: number;
}

interface Zone {
    id: number;
    name: string;
}

interface Woreda {
    id: number;
    zone_id: number;
    name: string;
}

interface Department {
    id: number;
    zone_id: number;
    name: string;
    logo_url?: string | null;
}

const UserManagement = () => {
    const { t } = useTranslation();
    const { token, user: currentUser } = useAuth();
    const isSuperAdmin = currentUser?.role === 'superadmin';
    const [users, setUsers] = useState<User[]>([]);
    const [stats, setStats] = useState<UserStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [selectedUser, setSelectedUser] = useState<User | null>(null);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [isSaving, setIsSaving] = useState(false);
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        password: '',
        role: 'zone_admin',
        isActive: true,
        zoneId: '',
        woredaId: '',
        departmentId: '',
    });
    const [zones, setZones] = useState<Zone[]>([]);
    const [woredas, setWoredas] = useState<Woreda[]>([]);
    const [departments, setDepartments] = useState<Department[]>([]);
    const [zoneName, setZoneName] = useState('');
    const [woredaName, setWoredaName] = useState('');
    const [woredaZoneId, setWoredaZoneId] = useState('');
    const [departmentName, setDepartmentName] = useState('');
    const [departmentZoneId, setDepartmentZoneId] = useState('');
    const [creatingZone, setCreatingZone] = useState(false);
    const [creatingWoreda, setCreatingWoreda] = useState(false);
    const [creatingDepartment, setCreatingDepartment] = useState(false);
    const [activeTab, setActiveTab] = useState<'users' | 'organization'>('users');
    const [orgUnitTab, setOrgUnitTab] = useState<'zone' | 'woreda' | 'department'>(isSuperAdmin ? 'zone' : 'woreda');
    const [userToDelete, setUserToDelete] = useState<User | null>(null);
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [departmentDraftNames, setDepartmentDraftNames] = useState<Record<number, string>>({});
    const [updatingDepartmentId, setUpdatingDepartmentId] = useState<number | null>(null);
    const [departmentUpdateError, setDepartmentUpdateError] = useState('');

    useEffect(() => {
        fetchUsers();
        fetchStats();
    }, [page, roleFilter, statusFilter, searchTerm]);

    useEffect(() => {
        fetchOrgUnits();
    }, []);

    useEffect(() => {
        setDepartmentDraftNames((prev) => {
            const next: Record<number, string> = { ...prev };
            departments.forEach((d) => {
                if (next[d.id] === undefined) next[d.id] = d.name;
            });
            return next;
        });
    }, [departments]);

    const readFileAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Unable to read file'));
        reader.readAsDataURL(file);
    });

    const updateDepartment = async (departmentId: number, payload: { name?: string; logoUrl?: string | null }) => {
        try {
            setDepartmentUpdateError('');
            setUpdatingDepartmentId(departmentId);

            const response = await fetch(`${API_BASE_URL}/admin/org/departments/${departmentId}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            });
            const data = await response.json();
            if (!data.success) {
                throw new Error(data?.error?.message || 'Failed to update department');
            }
            await fetchOrgUnits();
        } catch (error: any) {
            setDepartmentUpdateError(error?.message || 'Failed to update department');
        } finally {
            setUpdatingDepartmentId(null);
        }
    };

    const fetchUsers = async () => {
        try {
            setLoading(true);
            const params = new URLSearchParams({
                page: page.toString(),
                limit: '20',
                ...(roleFilter && { role: roleFilter }),
                ...(statusFilter && { isActive: statusFilter }),
                ...(searchTerm && { search: searchTerm })
            });

            const response = await fetch(`${API_BASE_URL}/admin/users?${params}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();

            if (data.success) {
                setUsers(data.data);
                setTotalPages(data.pagination.totalPages);
            }
        } catch (error) {
            console.error('Error fetching users:', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchStats = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/admin/users/stats`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();

            if (data.success) {
                setStats(data.data);
            }
        } catch (error) {
            console.error('Error fetching stats:', error);
        }
    };

    const fetchOrgUnits = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/admin/org/units`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            if (data.success) {
                setZones(data.data.zones || []);
                setWoredas(data.data.woredas || []);
                setDepartments(data.data.departments || []);
            }
        } catch (error) {
            console.error('Error fetching organization units:', error);
        }
    };

    const createZone = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!zoneName.trim()) return;

        try {
            setCreatingZone(true);
            const response = await fetch(`${API_BASE_URL}/admin/org/zones`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ name: zoneName.trim() }),
            });
            const data = await response.json();
            if (!data.success) {
                throw new Error(data.error?.message || 'Failed to create zone');
            }
            setZoneName('');
            fetchOrgUnits();
        } catch (error: any) {
            alert(error.message || 'Failed to create zone');
        } finally {
            setCreatingZone(false);
        }
    };

    const createWoreda = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!woredaName.trim()) return;

        try {
            setCreatingWoreda(true);
            const payload: Record<string, any> = { name: woredaName.trim() };
            if (woredaZoneId) {
                payload.zoneId = Number(woredaZoneId);
            }

            const response = await fetch(`${API_BASE_URL}/admin/org/woredas`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            });
            const data = await response.json();
            if (!data.success) {
                throw new Error(data.error?.message || 'Failed to create woreda');
            }
            setWoredaName('');
            setWoredaZoneId('');
            fetchOrgUnits();
        } catch (error: any) {
            alert(error.message || 'Failed to create woreda');
        } finally {
            setCreatingWoreda(false);
        }
    };

    const createDepartment = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!departmentName.trim() || !departmentZoneId) return;

        try {
            setCreatingDepartment(true);
            const response = await fetch(`${API_BASE_URL}/admin/org/departments`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    zoneId: Number(departmentZoneId),
                    name: departmentName.trim(),
                }),
            });
            const data = await response.json();
            if (!data.success) {
                throw new Error(data.error?.message || 'Failed to create department');
            }
            setDepartmentName('');
            setDepartmentZoneId('');
            fetchOrgUnits();
        } catch (error: any) {
            alert(error.message || 'Failed to create department');
        } finally {
            setCreatingDepartment(false);
        }
    };

    const toggleUserStatus = async (userId: number, currentStatus: boolean) => {
        try {
            const response = await fetch(`${API_BASE_URL}/admin/users/${userId}/status`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ isActive: !currentStatus })
            });

            if (response.ok) {
                fetchUsers();
                fetchStats();
            }
        } catch (error) {
            console.error('Error toggling user status:', error);
        }
    };

    const saveUser = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            setIsSaving(true);
            const isEdit = !!selectedUser;
            const url = isEdit
                ? `${API_BASE_URL}/admin/users/${selectedUser.id}`
                : `${API_BASE_URL}/admin/users`;

            const payload: Record<string, unknown> = { ...formData };
            if (formData.role === 'zone_admin') {
                payload.woredaId = '';
            } else if (formData.role === 'admin') {
                payload.woredaId = '';
                if (!isSuperAdmin) {
                    payload.zoneId = '';
                    payload.departmentId = '';
                }
            } else if (formData.role === 'superadmin') {
                payload.zoneId = '';
                payload.woredaId = '';
                payload.departmentId = '';
            } else if (formData.role === 'user') {
                payload.woredaId = '';
            }

            const response = await fetch(url, {
                method: isEdit ? 'PUT' : 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            });

            const data = await response.json();
            if (data.success) {
                setShowCreateModal(false);
                setSelectedUser(null);
                setFormData({ name: '', email: '', password: '', role: 'zone_admin', isActive: true, zoneId: '', woredaId: '', departmentId: '' });
                fetchUsers();
                fetchStats();
            } else {
                alert(data.error?.message || 'Failed to save user');
            }
        } catch (error) {
            console.error('Error saving user:', error);
            alert('An error occurred while saving the user');
        } finally {
            setIsSaving(false);
        }
    };

    const openEditModal = (user: User) => {
        setSelectedUser(user);
        setFormData({
            name: user.name,
            email: user.email,
            password: '', // Don't show password
            role: user.role,
            isActive: user.is_active,
            zoneId: user.zone_id ? String(user.zone_id) : '',
            woredaId: user.woreda_id ? String(user.woreda_id) : '',
            departmentId: user.department_id ? String(user.department_id) : '',
        });
        setShowCreateModal(true);
    };

    const deleteUser = async () => {
        if (!userToDelete) return;

        try {
            setDeleteLoading(true);
            const response = await fetch(`${API_BASE_URL}/admin/users/${userToDelete.id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (response.ok) {
                setDeleteModalOpen(false);
                setUserToDelete(null);
                fetchUsers();
                fetchStats();
            }
        } catch (error) {
            console.error('Error deleting user:', error);
        } finally {
            setDeleteLoading(false);
        }
    };

    const getRoleBadgeColor = (role: string) => {
        switch (role) {
            case 'superadmin': return 'bg-purple-100 text-purple-800 border-purple-200';
            case 'admin': return 'bg-blue-100 text-blue-800 border-blue-200';
            case 'zone_admin': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
            case 'woreda_admin': return 'bg-orange-100 text-orange-800 border-orange-200';
            default: return 'bg-gray-100 text-foreground border-border';
        }
    };

    const canManageUsers = ['superadmin', 'admin'].includes(currentUser?.role || '');

    return (
        <div className="w-full min-h-[calc(100svh-6.5rem)] flex flex-col gap-5 overflow-x-hidden">
            {/* User & Org Studio Header */}
            <div className="surface-panel px-5 py-4 sm:px-6 sm:py-5 space-y-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-primary">
                            <Shield className="h-3.5 w-3.5" />
                            Admin Workspace
                        </span>
                        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                            {t('pages.userManagement.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                            {t('pages.userManagement.subtitle')}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <TapPillGlide<'users' | 'organization'>
                            value={activeTab}
                            onChange={(next) => setActiveTab(next)}
                            items={[
                                { value: 'users', label: t('pages.userManagement.tabUsers'), icon: <Users className="w-4 h-4" /> },
                                { value: 'organization', label: t('pages.userManagement.tabOrganization'), icon: <Building2 className="w-4 h-4" /> },
                            ]}
                        />
                        {activeTab === 'users' && canManageUsers && (
                            <MagneticButton onClick={() => setShowCreateModal(true)}>
                                <UserPlus className="w-4 h-4" />
                                {t('pages.userManagement.createUser')}
                            </MagneticButton>
                        )}
                    </div>
                </div>

                {/* Compact 6-Stat KPI Strip */}
                {activeTab === 'users' && stats && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 border-t border-border/70 pt-4">
                        <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('pages.userManagement.statsTotalUsers')}</p>
                            <p className="mt-0.5 text-xl font-bold text-foreground tabular-nums">{stats.total_users}</p>
                        </div>
                        <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('pages.userManagement.statsActive')}</p>
                            <p className="mt-0.5 text-xl font-bold text-emerald-600 tabular-nums">{stats.active_users}</p>
                        </div>
                        <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('pages.userManagement.statsInactive')}</p>
                            <p className="mt-0.5 text-xl font-bold text-destructive tabular-nums">{stats.inactive_users}</p>
                        </div>
                        <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('pages.userManagement.statsSuperadmins')}</p>
                            <p className="mt-0.5 text-xl font-bold text-primary tabular-nums">{stats.superadmins}</p>
                        </div>
                        <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('pages.userManagement.statsAdmins')}</p>
                            <p className="mt-0.5 text-xl font-bold text-primary tabular-nums">{stats.admins}</p>
                        </div>
                        <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('pages.userManagement.statsRegularUsers')}</p>
                            <p className="mt-0.5 text-xl font-bold text-foreground tabular-nums">{stats.regular_users}</p>
                        </div>
                    </div>
                )}
            </div>

            {/* Filters */}
            {activeTab === 'users' && (
                <div className="surface-panel p-4 sm:p-5">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 items-end">
                        <div className="md:col-span-5">
                            <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                {t('pages.userManagement.searchUsers')}
                            </label>
                            <SearchExpand
                                value={searchTerm}
                                onChange={setSearchTerm}
                                placeholder={t('pages.userManagement.searchUsersPlaceholder')}
                                alwaysOpen
                                expandedWidthClass="w-full"
                            />
                        </div>

                        <div className="md:col-span-3">
                            <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                {t('pages.userManagement.roleLabel')}
                            </label>
                            <ModernSelect
                                value={roleFilter || 'all'}
                                onChange={(val) => setRoleFilter(val === 'all' ? '' : val)}
                                options={[
                                    { id: 'all', label: t('pages.userManagement.allRoles'), icon: <Shield className="w-4 h-4 text-muted-foreground" /> },
                                    { id: 'superadmin', label: t('roles.superadmin'), icon: <Shield className="w-4 h-4 text-primary" /> },
                                    { id: 'admin', label: t('roles.admin'), icon: <Shield className="w-4 h-4 text-primary" /> },
                                    { id: 'zone_admin', label: t('roles.zone_admin'), icon: <Users className="w-4 h-4 text-primary" /> },
                                    { id: 'woreda_admin', label: t('roles.woreda_admin'), icon: <Users className="w-4 h-4 text-primary" /> },
                                    { id: 'user', label: t('roles.user'), icon: <Users className="w-4 h-4 text-muted-foreground" /> }
                                ]}
                                placeholder={t('pages.userManagement.allRoles')}
                            />
                        </div>

                        <div className="md:col-span-3">
                            <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                {t('pages.userManagement.statusLabel')}
                            </label>
                            <ModernSelect
                                value={statusFilter || 'all'}
                                onChange={(val) => setStatusFilter(val === 'all' ? '' : val)}
                                options={[
                                    { id: 'all', label: t('pages.userManagement.allStatus'), icon: <Activity className="w-4 h-4 text-primary" /> },
                                    { id: 'true', label: t('pages.userManagement.active'), icon: <UserCheck className="w-4 h-4 text-emerald-600" /> },
                                    { id: 'false', label: t('pages.userManagement.inactive'), icon: <UserX className="w-4 h-4 text-destructive" /> }
                                ]}
                                placeholder={t('pages.userManagement.allStatus')}
                            />
                        </div>

                        <div className="md:col-span-1 flex items-center justify-end">
                            {(searchTerm || roleFilter || statusFilter) && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="w-full h-10"
                                    onClick={() => {
                                        setSearchTerm('');
                                        setRoleFilter('');
                                        setStatusFilter('');
                                    }}
                                    title={t('pages.userManagement.clearFilter')}
                                >
                                    <X className="w-4 h-4" />
                                </Button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Organization Units Studio */}
            {activeTab === 'organization' && canManageUsers && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Left Rail: Org Summary & Unit Creator */}
                    <aside className="lg:col-span-5 space-y-5 lg:sticky lg:top-6">
                        <div className="surface-panel p-4 grid grid-cols-3 gap-3">
                            <div className="rounded-xl border border-border/70 bg-muted/25 p-3 text-center">
                                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Zones</p>
                                <p className="mt-1 text-xl font-bold text-primary tabular-nums">{zones.length}</p>
                            </div>
                            <div className="rounded-xl border border-border/70 bg-muted/25 p-3 text-center">
                                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Woredas</p>
                                <p className="mt-1 text-xl font-bold text-foreground tabular-nums">{woredas.length}</p>
                            </div>
                            <div className="rounded-xl border border-border/70 bg-muted/25 p-3 text-center">
                                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Depts</p>
                                <p className="mt-1 text-xl font-bold text-foreground tabular-nums">{departments.length}</p>
                            </div>
                        </div>

                        <div className="surface-panel p-5 sm:p-6 space-y-5">
                            <div>
                                <h2 className="text-lg font-bold text-foreground">{t('pages.userManagement.orgUnitsTitle')}</h2>
                                <p className="mt-1 text-xs sm:text-sm text-muted-foreground">{t('pages.userManagement.orgUnitsSubtitle')}</p>
                            </div>

                            {isSuperAdmin && (
                                <TapPillGlide<'zone' | 'woreda' | 'department'>
                                    fullWidth
                                    size="sm"
                                    value={orgUnitTab}
                                    onChange={setOrgUnitTab}
                                    items={[
                                        { value: 'zone', label: 'Zone', icon: <Layers className="w-3.5 h-3.5" /> },
                                        { value: 'woreda', label: 'Woreda', icon: <MapPin className="w-3.5 h-3.5" /> },
                                        { value: 'department', label: 'Department', icon: <Building2 className="w-3.5 h-3.5" /> },
                                    ]}
                                />
                            )}

                            {isSuperAdmin && orgUnitTab === 'zone' && (
                                <form onSubmit={createZone} className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                            {t('pages.userManagement.createZone')}
                                        </label>
                                        <input
                                            type="text"
                                            value={zoneName}
                                            onChange={(e) => setZoneName(e.target.value)}
                                            className="form-input w-full"
                                            placeholder={t('pages.userManagement.zoneNamePlaceholder')}
                                            required
                                        />
                                        <p className="mt-1.5 text-xs text-muted-foreground">Top-level administrative boundary (Superadmin only).</p>
                                    </div>
                                    <ProgressButton
                                        type="submit"
                                        loading={creatingZone}
                                        loadingLabel={t('pages.userManagement.creating')}
                                        className="w-full"
                                    >
                                        {t('pages.userManagement.createZone')}
                                    </ProgressButton>
                                </form>
                            )}

                            {(!isSuperAdmin || orgUnitTab === 'woreda') && (
                                <form onSubmit={createWoreda} className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                            Parent Zone
                                        </label>
                                        <ModernSelect
                                            value={woredaZoneId}
                                            onChange={setWoredaZoneId}
                                            hideIcon
                                            placeholder="Select Zone (optional for scoped admin)"
                                            options={[
                                                { id: '', label: 'Select Zone (optional for scoped admin)' },
                                                ...zones.map((zone) => ({ id: String(zone.id), label: zone.name })),
                                            ]}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                            {t('pages.userManagement.createWoreda')}
                                        </label>
                                        <input
                                            type="text"
                                            value={woredaName}
                                            onChange={(e) => setWoredaName(e.target.value)}
                                            className="form-input w-full"
                                            placeholder={t('pages.userManagement.woredaNamePlaceholder')}
                                            required
                                        />
                                    </div>
                                    <ProgressButton
                                        type="submit"
                                        loading={creatingWoreda}
                                        loadingLabel={t('pages.userManagement.creating')}
                                        className="w-full"
                                    >
                                        {t('pages.userManagement.createWoreda')}
                                    </ProgressButton>
                                </form>
                            )}

                            {isSuperAdmin && orgUnitTab === 'department' && (
                                <form onSubmit={createDepartment} className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                            Parent Zone
                                        </label>
                                        <ModernSelect
                                            value={departmentZoneId}
                                            onChange={setDepartmentZoneId}
                                            hideIcon
                                            placeholder={t('pages.userManagement.selectZone')}
                                            options={[
                                                { id: '', label: t('pages.userManagement.selectZone') },
                                                ...zones.map((zone) => ({ id: String(zone.id), label: zone.name })),
                                            ]}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                            {t('pages.userManagement.createDepartment')}
                                        </label>
                                        <input
                                            type="text"
                                            value={departmentName}
                                            onChange={(e) => setDepartmentName(e.target.value)}
                                            className="form-input w-full"
                                            placeholder={t('pages.userManagement.departmentNamePlaceholder')}
                                            required
                                        />
                                    </div>
                                    <ProgressButton
                                        type="submit"
                                        loading={creatingDepartment}
                                        loadingLabel={t('pages.userManagement.creating')}
                                        className="w-full"
                                    >
                                        {t('pages.userManagement.createDepartment')}
                                    </ProgressButton>
                                </form>
                            )}
                        </div>
                    </aside>

                    {/* Right Main Column: Zone Hierarchy & Departments */}
                    <section className="lg:col-span-7 space-y-5">
                        <div className="surface-panel overflow-hidden">
                            <div className="flex items-center justify-between px-5 py-4 border-b border-border/70 bg-muted/25">
                                <div>
                                    <h3 className="font-semibold text-foreground">Zone Hierarchy</h3>
                                    <p className="text-xs text-muted-foreground">Woredas and departments organized under each zone.</p>
                                </div>
                                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
                                    {zones.length} zones
                                </span>
                            </div>

                            {zones.length === 0 ? (
                                <div className="px-5 py-12 text-center text-sm text-muted-foreground">
                                    No zones created yet. Create a zone on the left to begin.
                                </div>
                            ) : (
                                <div className="divide-y divide-border/70">
                                    {zones.map((zone) => {
                                        const zoneWoredas = woredas.filter((w) => w.zone_id === zone.id);
                                        const zoneDepartments = departments.filter((d) => d.zone_id === zone.id);
                                        return (
                                            <div key={zone.id} className="p-4 sm:p-5 space-y-3 hover:bg-muted/20 transition-colors">
                                                <div className="flex items-center justify-between gap-3">
                                                    <div className="flex items-center gap-2.5">
                                                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                                                            <Layers className="w-3.5 h-3.5" />
                                                            {zone.name}
                                                        </span>
                                                    </div>
                                                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                                        {zoneWoredas.length} woredas · {zoneDepartments.length} depts
                                                    </span>
                                                </div>

                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                                    <div className="rounded-xl border border-border/70 bg-muted/20 p-3">
                                                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                                                            Woredas
                                                        </p>
                                                        {zoneWoredas.length === 0 ? (
                                                            <span className="text-xs text-muted-foreground/70 italic">No woreda assigned</span>
                                                        ) : (
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {zoneWoredas.map((woreda) => (
                                                                    <span
                                                                        key={woreda.id}
                                                                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground"
                                                                    >
                                                                        <MapPin className="w-3 h-3 text-primary" />
                                                                        {woreda.name}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div className="rounded-xl border border-border/70 bg-muted/20 p-3">
                                                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                                                            Departments
                                                        </p>
                                                        {zoneDepartments.length === 0 ? (
                                                            <span className="text-xs text-muted-foreground/70 italic">No department assigned</span>
                                                        ) : (
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {zoneDepartments.map((department) => (
                                                                    <span
                                                                        key={department.id}
                                                                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground"
                                                                    >
                                                                        <Building2 className="w-3 h-3 text-primary" />
                                                                        {department.name}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {isSuperAdmin && (
                            <div className="surface-panel overflow-hidden">
                                <div className="flex flex-col gap-1 border-b border-border/70 bg-muted/25 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <h3 className="font-semibold text-foreground">Departments &amp; Branding</h3>
                                        <p className="text-xs text-muted-foreground">Edit department names and upload a sidebar avatar logo.</p>
                                    </div>
                                    {departmentUpdateError && (
                                        <div className="text-xs font-medium text-destructive">{departmentUpdateError}</div>
                                    )}
                                </div>
                                <div className="divide-y divide-border/70">
                                    {departments.length === 0 ? (
                                        <div className="px-5 py-10 text-center text-sm text-muted-foreground">No departments created yet</div>
                                    ) : (
                                        departments.map((department) => {
                                            const zoneNameForDepartment = zones.find((z) => z.id === department.zone_id)?.name || 'Unknown zone';
                                            const isUpdating = updatingDepartmentId === department.id;
                                            const draftName = departmentDraftNames[department.id] ?? department.name;

                                            return (
                                                <div key={department.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                                                    <div className="flex min-w-0 items-center gap-3 flex-1">
                                                        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted/30">
                                                            {department.logo_url ? (
                                                                <img
                                                                    src={department.logo_url}
                                                                    alt={`${department.name} logo`}
                                                                    className="h-full w-full object-cover"
                                                                    loading="lazy"
                                                                />
                                                            ) : (
                                                                <ImageIcon className="h-5 w-5 text-muted-foreground" />
                                                            )}
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <span className="inline-flex items-center rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                                                                {zoneNameForDepartment}
                                                            </span>
                                                            <div className="mt-2 flex items-center gap-2">
                                                                <input
                                                                    value={draftName}
                                                                    onChange={(e) => setDepartmentDraftNames((prev) => ({ ...prev, [department.id]: e.target.value }))}
                                                                    className="form-input max-w-[320px]"
                                                                />
                                                                <ProgressButton
                                                                    type="button"
                                                                    size="sm"
                                                                    onClick={() => updateDepartment(department.id, { name: draftName })}
                                                                    loading={isUpdating}
                                                                    loadingLabel="Saving..."
                                                                    disabled={isUpdating || !draftName.trim()}
                                                                >
                                                                    <Save className="h-4 w-4" />
                                                                    Save
                                                                </ProgressButton>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-2 shrink-0">
                                                        <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs sm:text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted/50">
                                                            <Upload className="h-4 w-4" />
                                                            Upload logo
                                                            <input
                                                                type="file"
                                                                accept="image/*"
                                                                className="hidden"
                                                                disabled={isUpdating}
                                                                onChange={async (e) => {
                                                                    const file = e.target.files?.[0];
                                                                    e.target.value = '';
                                                                    if (!file) return;
                                                                    if (file.size > 250 * 1024) {
                                                                        setDepartmentUpdateError('Logo too large. Please use an image under 250KB.');
                                                                        return;
                                                                    }
                                                                    const dataUrl = await readFileAsDataUrl(file);
                                                                    await updateDepartment(department.id, { logoUrl: dataUrl });
                                                                }}
                                                            />
                                                        </label>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => updateDepartment(department.id, { logoUrl: null })}
                                                            disabled={isUpdating || !department.logo_url}
                                                        >
                                                            Remove
                                                        </Button>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>
                        )}
                    </section>
                </div>
            )}

            {/* Users Table */}
            {activeTab === 'users' && (
                <div className="surface-panel flex-1 flex flex-col justify-between overflow-hidden">
                <div className="md:hidden divide-y divide-border/70">
                    {loading ? (
                        <div className="p-4">
                            <SkeletonTableRows rows={4} cols={2} />
                        </div>
                    ) : users.length === 0 ? (
                        <div className="px-4 py-12 text-center text-muted-foreground">No users found</div>
                    ) : (
                        users.map((listedUser) => (
                            <div key={listedUser.id} className="p-4 space-y-3">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                                        {(listedUser.name || listedUser.email || 'U').slice(0, 2).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="font-semibold text-foreground truncate">{listedUser.name}</p>
                                        <p className="text-xs text-muted-foreground break-all">{listedUser.email}</p>
                                    </div>
                                </div>
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <span className={`inline-flex items-center justify-center px-2.5 py-1 text-xs font-semibold rounded-full border whitespace-nowrap ${getRoleBadgeColor(listedUser.role)}`}>
                                        {listedUser.role}
                                    </span>
                                    {canManageUsers ? (
                                        <ToggleSquash
                                            size="sm"
                                            checked={listedUser.is_active}
                                            onCheckedChange={() => toggleUserStatus(listedUser.id, listedUser.is_active)}
                                            label={listedUser.is_active ? t('pages.userManagement.active') : t('pages.userManagement.inactive')}
                                        />
                                    ) : (
                                        <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full border ${listedUser.is_active
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-red-50 text-red-700 border-red-200'
                                            }`}>
                                            {listedUser.is_active ? t('pages.userManagement.active') : t('pages.userManagement.inactive')}
                                        </span>
                                    )}
                                </div>
                                <div className="text-xs text-muted-foreground flex items-center justify-between tabular-nums">
                                    <span>Last login: {listedUser.last_login ? new Date(listedUser.last_login).toLocaleDateString() : 'Never'}</span>
                                    <span>Created: {new Date(listedUser.created_at).toLocaleDateString()}</span>
                                </div>
                                {canManageUsers && (
                                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => openEditModal(listedUser)}
                                        >
                                            <Edit className="w-3.5 h-3.5" />
                                            Edit
                                        </Button>
                                        <HoldToConfirmButton
                                            variant="destructive"
                                            size="sm"
                                            holdDurationMs={600}
                                            holdLabel="Hold..."
                                            onConfirm={() => {
                                                setUserToDelete(listedUser);
                                                setDeleteModalOpen(true);
                                            }}
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            Delete
                                        </HoldToConfirmButton>
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>
                <table className="hidden md:table w-full">
                    <thead className="border-b border-border/70 bg-muted/40">
                        <tr>
                            <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">User</th>
                            <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('pages.userManagement.roleLabel')}</th>
                            <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('pages.userManagement.statusLabel')}</th>
                            <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Last Login</th>
                            <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Created</th>
                            <th className="px-6 py-3.5 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                        {loading ? (
                            <tr>
                                <td colSpan={6} className="p-0">
                                    <SkeletonTableRows rows={6} cols={6} />
                                </td>
                            </tr>
                        ) : users.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="px-6 py-16 text-center text-sm text-muted-foreground">
                                    No users found
                                </td>
                            </tr>
                        ) : (
                            users.map((listedUser) => (
                                <tr key={listedUser.id} className="hover:bg-muted/30 transition-colors">
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-3">
                                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                                                {(listedUser.name || listedUser.email || 'U').slice(0, 2).toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="font-semibold text-foreground">{listedUser.name}</div>
                                                <div className="text-xs text-muted-foreground">{listedUser.email}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className={`inline-flex items-center justify-center px-3 py-1 text-xs font-semibold rounded-full border whitespace-nowrap ${getRoleBadgeColor(listedUser.role)}`}>
                                            {listedUser.role}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4">
                                        {canManageUsers ? (
                                            <ToggleSquash
                                                size="sm"
                                                checked={listedUser.is_active}
                                                onCheckedChange={() => toggleUserStatus(listedUser.id, listedUser.is_active)}
                                                label={listedUser.is_active ? t('pages.userManagement.active') : t('pages.userManagement.inactive')}
                                            />
                                        ) : (
                                            <span className={`inline-flex px-2.5 py-1 text-xs font-semibold rounded-full border ${listedUser.is_active
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : 'bg-red-50 text-red-700 border-red-200'
                                                }`}>
                                                {listedUser.is_active ? t('pages.userManagement.active') : t('pages.userManagement.inactive')}
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-muted-foreground tabular-nums">
                                        {listedUser.last_login ? new Date(listedUser.last_login).toLocaleDateString() : 'Never'}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-muted-foreground tabular-nums">
                                        {new Date(listedUser.created_at).toLocaleDateString()}
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        {canManageUsers && (
                                            <div className="inline-flex items-center justify-end gap-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => openEditModal(listedUser)}
                                                >
                                                    <Edit className="w-3.5 h-3.5" />
                                                    Edit
                                                </Button>
                                                <HoldToConfirmButton
                                                    variant="destructive"
                                                    size="sm"
                                                    holdDurationMs={600}
                                                    holdLabel="Hold..."
                                                    onConfirm={() => {
                                                        setUserToDelete(listedUser);
                                                        setDeleteModalOpen(true);
                                                    }}
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                    Delete
                                                </HoldToConfirmButton>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="flex items-center justify-between border-t border-border/70 bg-muted/25 px-6 py-3.5">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={page === 1}
                        >
                            <ChevronLeft className="w-4 h-4" />
                            Previous
                        </Button>
                        <span className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground tabular-nums">
                            Page {page} of {totalPages}
                        </span>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            disabled={page === totalPages}
                        >
                            Next
                            <ChevronRight className="w-4 h-4" />
                        </Button>
                    </div>
                )}
                </div>
            )}
            {/* Create / Edit User Modal */}
            {showCreateModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm">
                    <div className="surface-panel w-full max-w-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
                        <div className="flex items-start justify-between gap-4 border-b border-border/70 bg-muted/30 px-6 py-5">
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    {selectedUser ? <Edit className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold text-foreground">
                                        {selectedUser ? 'Edit User Account' : 'Create New User'}
                                    </h3>
                                    <p className="text-xs text-muted-foreground">
                                        Configure account credentials, role permissions, and organizational scope.
                                    </p>
                                </div>
                            </div>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                    setShowCreateModal(false);
                                    setSelectedUser(null);
                                    setFormData({ name: '', email: '', password: '', role: 'zone_admin', isActive: true, zoneId: '', woredaId: '', departmentId: '' });
                                }}
                            >
                                <X className="w-4 h-4" />
                            </Button>
                        </div>

                        <form onSubmit={saveUser}>
                            <div className="p-6 space-y-6 max-h-[75svh] overflow-y-auto">
                                {/* Account Details */}
                                <div className="space-y-4">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                                        Account Credentials
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-xs font-medium text-muted-foreground mb-1.5">Full Name</label>
                                            <input
                                                type="text"
                                                required
                                                value={formData.name}
                                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                                className="form-input w-full"
                                                placeholder="John Doe"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-muted-foreground mb-1.5">Email Address</label>
                                            <input
                                                type="email"
                                                required
                                                value={formData.email}
                                                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                                className="form-input w-full"
                                                placeholder="john@example.com"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                                        <div>
                                            <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                                                {selectedUser ? 'Password (leave blank to keep)' : 'Password'}
                                            </label>
                                            <input
                                                type="password"
                                                required={!selectedUser}
                                                value={formData.password}
                                                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                                className="form-input w-full"
                                                placeholder="••••••••"
                                            />
                                        </div>
                                        <div className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/25 px-4 h-10">
                                            <span className="text-xs font-medium text-foreground">
                                                {t('pages.userManagement.activeStatus')}
                                            </span>
                                            <ToggleSquash
                                                size="sm"
                                                checked={formData.isActive}
                                                onCheckedChange={(checked) => setFormData({ ...formData, isActive: checked })}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Role & Scope */}
                                <div className="space-y-4 border-t border-border/70 pt-5">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                                        Role &amp; Organizational Scope
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-xs font-medium text-muted-foreground mb-1.5">Role</label>
                                            <ModernSelect
                                                value={formData.role}
                                                onChange={(nextRole) => {
                                                    setFormData({
                                                        ...formData,
                                                        role: nextRole,
                                                        woredaId: nextRole === 'woreda_admin' ? formData.woredaId : '',
                                                        departmentId: ['admin', 'zone_admin', 'woreda_admin', 'user'].includes(nextRole) ? formData.departmentId : '',
                                                    });
                                                }}
                                                hideIcon
                                                options={[
                                                    { id: 'zone_admin', label: 'Zone Admin' },
                                                    { id: 'woreda_admin', label: 'Woreda Admin' },
                                                    { id: 'user', label: 'User' },
                                                    { id: 'admin', label: 'Admin' },
                                                    ...(isSuperAdmin ? [{ id: 'superadmin', label: 'Superadmin' }] : []),
                                                ]}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-muted-foreground mb-1.5">Zone</label>
                                            <ModernSelect
                                                value={formData.zoneId}
                                                onChange={(val) => setFormData({ ...formData, zoneId: val, woredaId: '', departmentId: '' })}
                                                hideIcon
                                                placeholder="Select Zone"
                                                options={[
                                                    { id: '', label: 'Select Zone' },
                                                    ...zones.map((zone) => ({ id: String(zone.id), label: zone.name })),
                                                ]}
                                            />
                                        </div>
                                        {formData.role === 'woreda_admin' && (
                                            <div>
                                                <label className="block text-xs font-medium text-muted-foreground mb-1.5">Woreda</label>
                                                <ModernSelect
                                                    value={formData.woredaId}
                                                    onChange={(val) => setFormData({ ...formData, woredaId: val })}
                                                    disabled={!formData.zoneId}
                                                    hideIcon
                                                    placeholder="Select Woreda"
                                                    options={[
                                                        { id: '', label: 'Select Woreda' },
                                                        ...woredas
                                                            .filter((w) => String(w.zone_id) === String(formData.zoneId))
                                                            .map((woreda) => ({ id: String(woreda.id), label: woreda.name })),
                                                    ]}
                                                />
                                            </div>
                                        )}
                                        {['admin', 'zone_admin', 'woreda_admin', 'user'].includes(formData.role) && (
                                            <div>
                                                <label className="block text-xs font-medium text-muted-foreground mb-1.5">Department</label>
                                                <ModernSelect
                                                    value={formData.departmentId}
                                                    onChange={(val) => setFormData({ ...formData, departmentId: val })}
                                                    disabled={!formData.zoneId}
                                                    hideIcon
                                                    placeholder="Select Department (optional)"
                                                    options={[
                                                        { id: '', label: 'Select Department (optional)' },
                                                        ...departments
                                                            .filter((d) => String(d.zone_id) === String(formData.zoneId))
                                                            .map((department) => ({ id: String(department.id), label: department.name })),
                                                    ]}
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-3 border-t border-border/70 bg-muted/25 px-6 py-4">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => {
                                        setShowCreateModal(false);
                                        setSelectedUser(null);
                                        setFormData({ name: '', email: '', password: '', role: 'zone_admin', isActive: true, zoneId: '', woredaId: '', departmentId: '' });
                                    }}
                                >
                                    Cancel
                                </Button>
                                <ProgressButton
                                    type="submit"
                                    loading={isSaving}
                                    loadingLabel="Saving..."
                                    disabled={isSaving}
                                >
                                    {selectedUser ? 'Update User' : 'Create User'}
                                </ProgressButton>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <DeleteConfirmModal
                isOpen={deleteModalOpen}
                loading={deleteLoading}
                title="Delete User"
                itemName={userToDelete?.name}
                onClose={() => {
                    setDeleteModalOpen(false);
                    setUserToDelete(null);
                }}
                onConfirm={deleteUser}
                message={`Are you sure you want to delete ${userToDelete?.name}? This will permanently remove their account and all associated data.`}
            />
        </div>
    );
};

export default UserManagement;
