import { useState, FormEvent } from 'react';
import { X, Edit2, Save, User, Mail, Phone, MapPin, Briefcase, Hash, BookOpen } from 'lucide-react';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { API_BASE_URL } from '@/services/api';
import ModernSelect from '@/components/ModernSelect';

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
    [key: string]: any;
}

interface FormField {
    id: number;
    field_name: string;
    field_label: string;
    field_type: string;
    is_active: boolean;
    is_required?: boolean;
    options?: Array<{ id: number; option_value: string }>;
    number_config?: { suffix?: string } | null | string;
}

interface EditModalProps {
    registration: Registration | null;
    templateFields?: FormField[];
    onClose: () => void;
    onSuccess: () => void;
}

const snakeToCamel = (str: string): string => str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());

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

const EditModal = ({ registration, templateFields, onClose, onSuccess }: EditModalProps) => {
    const [formData, setFormData] = useState(registration || ({} as Registration));
    const [loading, setLoading] = useState(false);
    const { handleError, handleSuccess } = useApiErrorHandler();

    if (!registration) return null;

    const showDefaultFields = !templateFields || templateFields.length === 0;
    const activeTemplateFields = (templateFields || []).filter((f) => f.is_active);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setLoading(true);

        try {
            const token = localStorage.getItem('auth_token');
            const payload: any = {};

            if (showDefaultFields) {
                payload.fullName = formData.fullName;
                payload.email = formData.email;
                payload.phoneNumber = formData.phoneNumber;
                payload.sex = formData.sex;
                payload.educationLevel = formData.educationLevel;
                payload.educationPlace = formData.educationPlace;
                payload.age = Number(formData.age);
                if (formData.yearOfService !== undefined) payload.yearOfService = Number(formData.yearOfService);
            } else {
                activeTemplateFields.forEach((field) => {
                    const camelFieldName = snakeToCamel(field.field_name);
                    const value = formData[camelFieldName];
                    const fieldType = String(field.field_type || '').toLowerCase();

                    if (fieldType === 'number') {
                        payload[camelFieldName] = value === '' || value === null || value === undefined ? null : Number(value);
                    } else if (fieldType === 'checkbox' || fieldType === 'boolean') {
                        payload[camelFieldName] = Boolean(value);
                    } else {
                        payload[camelFieldName] = value;
                    }
                });
            }

            const response = await fetch(`${API_BASE_URL}/registrations/${registration.id}`, {
                method: 'PUT',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload),
            });

            const data = await response.json();
            if (data.success) {
                handleSuccess('Registration updated successfully');
                onSuccess();
                onClose();
            }
        } catch (error: any) {
            handleError(error, 'Failed to update registration');
        } finally {
            setLoading(false);
        }
    };

    const renderFieldInput = (field: FormField) => {
        const camelFieldName = snakeToCamel(field.field_name);
        const value = formData[camelFieldName];
        const fieldType = String(field.field_type || '').toLowerCase();
        const isRequired = Boolean(field.is_required);
        const commonClass = 'w-full h-10 rounded-lg border border-border px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-slate-200 focus:border-slate-500';

        const label = (
            <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                {field.field_label}
                {isRequired ? ' *' : ''}
            </label>
        );

        if (fieldType === 'dropdown' || fieldType === 'select') {
            return (
                <div key={field.id} className="space-y-1">
                    {label}
                    <ModernSelect
                        value={value || ''}
                        onChange={(val) => setFormData({ ...formData, [camelFieldName]: val })}
                        hideIcon
                        placeholder="Select..."
                        options={[
                            { id: '', label: 'Select...' },
                            ...(field.options || []).map((o) => ({ id: o.option_value, label: o.option_value })),
                        ]}
                    />
                </div>
            );
        }

        if (fieldType === 'number') {
            const suffix = getNumberSuffix(field);
            return (
                <div key={field.id} className="space-y-1">
                    <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                        {field.field_label}
                        {suffix ? ` (${suffix})` : ''}
                        {isRequired ? ' *' : ''}
                    </label>
                    <div className="relative">
                        <input
                            type="number"
                            value={value || ''}
                            onChange={(e) => setFormData({ ...formData, [camelFieldName]: e.target.value })}
                            className={`${commonClass} ${suffix ? 'pr-12' : ''}`}
                            required={isRequired}
                        />
                        {suffix && <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none text-xs font-medium text-muted-foreground">{suffix}</div>}
                    </div>
                </div>
            );
        }

        if (fieldType === 'textarea') {
            return (
                <div key={field.id} className="space-y-1 md:col-span-2">
                    {label}
                    <textarea
                        value={String(value || '')}
                        onChange={(e) => setFormData({ ...formData, [camelFieldName]: e.target.value })}
                        className="w-full min-h-[96px] rounded-lg border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-slate-200 focus:border-slate-500"
                        required={isRequired}
                    />
                </div>
            );
        }

        if (fieldType === 'checkbox' || fieldType === 'boolean') {
            return (
                <div key={field.id} className="space-y-1">
                    <label className="inline-flex items-center gap-2 text-sm text-muted-foreground mt-6">
                        <input
                            type="checkbox"
                            checked={Boolean(value)}
                            onChange={(e) => setFormData({ ...formData, [camelFieldName]: e.target.checked })}
                            className="h-4 w-4 rounded border-border text-muted-foreground focus:ring-slate-400"
                        />
                        <span>{field.field_label}</span>
                    </label>
                </div>
            );
        }

        const inputType = fieldType === 'email' || fieldType === 'tel' || fieldType === 'date' ? fieldType : 'text';
        return (
            <div key={field.id} className="space-y-1">
                {label}
                <input
                    type={inputType}
                    value={value || ''}
                    onChange={(e) => setFormData({ ...formData, [camelFieldName]: e.target.value })}
                    className={commonClass}
                    required={isRequired}
                />
            </div>
        );
    };

    return (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-card text-card-foreground rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-border">
                <div className="p-5 sm:p-6 border-b border-border bg-muted/50 flex items-center justify-between shrink-0">
                    <div className="text-foreground">
                        <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2">
                            <Edit2 className="w-5 h-5 text-muted-foreground" />
                            Edit Registration
                        </h2>
                        <p className="text-muted-foreground text-sm mt-1">Updating details for {registration.fullName}</p>
                    </div>
                    <button onClick={onClose} className="text-muted-foreground hover:text-foreground hover:bg-accent p-2 rounded-full transition-colors">
                        <X className="w-6 h-6" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                    <form id="edit-form" onSubmit={handleSubmit} className="space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {showDefaultFields ? (
                                <>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-2"><User className="w-3.5 h-3.5" /> Full Name *</label>
                                        <input type="text" value={formData.fullName} onChange={(e) => setFormData({ ...formData, fullName: e.target.value })} className="w-full h-10 rounded-lg border border-border px-3 text-sm" required />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-2"><Mail className="w-3.5 h-3.5" /> Email *</label>
                                        <input type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="w-full h-10 rounded-lg border border-border px-3 text-sm" required />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-2"><Phone className="w-3.5 h-3.5" /> Phone Number *</label>
                                        <input type="tel" value={formData.phoneNumber} onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })} className="w-full h-10 rounded-lg border border-border px-3 text-sm" required />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-2"><User className="w-3.5 h-3.5" /> Sex *</label>
                                        <ModernSelect
                                            value={formData.sex}
                                            onChange={(val) => setFormData({ ...formData, sex: val })}
                                            hideIcon
                                            placeholder="Select..."
                                            options={[
                                                { id: '', label: 'Select...' },
                                                { id: 'male', label: 'Male' },
                                                { id: 'female', label: 'Female' },
                                            ]}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-2"><BookOpen className="w-3.5 h-3.5" /> Education Level *</label>
                                        <ModernSelect
                                            value={formData.educationLevel}
                                            onChange={(val) => setFormData({ ...formData, educationLevel: val })}
                                            hideIcon
                                            placeholder="Select..."
                                            options={[
                                                { id: '', label: 'Select...' },
                                                { id: 'degree', label: 'Degree' },
                                                { id: 'masters', label: 'Masters' },
                                                { id: 'phd', label: 'PhD' },
                                            ]}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-2"><MapPin className="w-3.5 h-3.5" /> Education Place *</label>
                                        <input type="text" value={formData.educationPlace} onChange={(e) => setFormData({ ...formData, educationPlace: e.target.value })} className="w-full h-10 rounded-lg border border-border px-3 text-sm" required />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-2"><Hash className="w-3.5 h-3.5" /> Age *</label>
                                        <input type="number" min="1" value={formData.age} onChange={(e) => setFormData({ ...formData, age: Number(e.target.value) })} className="w-full h-10 rounded-lg border border-border px-3 text-sm" required />
                                    </div>
                                    {formData.yearOfService !== undefined && (
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-medium text-muted-foreground flex items-center gap-2"><Briefcase className="w-3.5 h-3.5" /> Years of Service</label>
                                            <input type="number" min="0" value={formData.yearOfService} onChange={(e) => setFormData({ ...formData, yearOfService: Number(e.target.value) })} className="w-full h-10 rounded-lg border border-border px-3 text-sm" />
                                        </div>
                                    )}
                                </>
                            ) : (
                                activeTemplateFields.map((field) => renderFieldInput(field))
                            )}
                        </div>
                    </form>
                </div>

                <div className="bg-muted/50 border-t border-border p-4 sm:p-5 flex justify-end gap-2.5 shrink-0">
                    <button type="button" onClick={onClose} className="h-10 px-4 bg-card text-card-foreground border border-border text-muted-foreground font-medium rounded-lg hover:bg-muted" disabled={loading}>
                        Cancel
                    </button>
                    <button type="submit" form="edit-form" className="h-10 inline-flex items-center gap-2 px-4 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-60" disabled={loading}>
                        {loading ? (
                            <>
                                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                Saving...
                            </>
                        ) : (
                            <>
                                <Save className="w-4 h-4" />
                                Save Changes
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default EditModal;
