import { API_BASE_URL } from '@/services/api';
import { FormField } from './types';

const getTokenOrThrow = () => {
    const token = localStorage.getItem('auth_token');
    if (!token) {
        throw new Error('Authentication token is missing');
    }
    return token;
};

const parseJson = async (response: Response) => {
    const data = await response.json();
    if (!response.ok || !data?.success) {
        const message = data?.error?.message || data?.message || 'Request failed';
        throw new Error(message);
    }
    return data;
};

export const registeredApi = {
    async fetchWoredas(zoneId?: number | null) {
        const token = getTokenOrThrow();
        const query = zoneId ? `?zoneId=${zoneId}` : '';
        const response = await fetch(`${API_BASE_URL}/organization/units${query}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        const data = await parseJson(response);
        return data.data.woredas || [];
    },

    async fetchDepartments(zoneId: number) {
        const token = getTokenOrThrow();
        const response = await fetch(`${API_BASE_URL}/organization/units?zoneId=${zoneId}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        const data = await parseJson(response);
        return data.data.departments || [];
    },

    async fetchUsers() {
        const token = getTokenOrThrow();
        const response = await fetch(`${API_BASE_URL}/admin/users`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        const data = await parseJson(response);
        return data.data || [];
    },

    async fetchTemplates(userFilter: string) {
        const token = getTokenOrThrow();
        const url = userFilter
            ? `${API_BASE_URL}/form-templates?createdBy=${userFilter}`
            : `${API_BASE_URL}/form-templates`;
        const response = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
        });
        const data = await parseJson(response);
        return data.data || [];
    },

    async fetchTemplateGroups(userFilter: string) {
        const token = getTokenOrThrow();
        const url = userFilter
            ? `${API_BASE_URL}/form-templates/groups?createdBy=${userFilter}`
            : `${API_BASE_URL}/form-templates/groups`;
        const response = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
        });
        const data = await parseJson(response);
        return data.data || [];
    },

    async fetchTemplateFields(templateId: string) {
        const token = getTokenOrThrow();
        const response = await fetch(`${API_BASE_URL}/form-templates/${templateId}/fields`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        const data = await parseJson(response);
        const allFields: FormField[] = data.data || [];
        const activeFields = allFields.filter((f) => f.is_active);

        const filterableDropdownIds = activeFields
            .filter((f) => f.is_filterable && f.field_type === 'dropdown')
            .map((f) => f.id);

        let allOptions: Record<number, Array<{ id: number; option_value: string }>> = {};
        if (filterableDropdownIds.length > 0) {
            const optRes = await fetch(`${API_BASE_URL}/form-fields/batch/options?ids=${filterableDropdownIds.join(',')}&t=${Date.now()}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const optData = await parseJson(optRes);
            allOptions = optData.data || {};
        }

        return activeFields.map((field) => ({
            ...field,
            options: allOptions[field.id],
        }));
    },

    async fetchRegistrations(params: URLSearchParams) {
        const token = getTokenOrThrow();
        const response = await fetch(`${API_BASE_URL}/registrations?${params.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        return parseJson(response);
    },

    async bulkDeleteRegistrations(ids: number[]) {
        const token = getTokenOrThrow();
        const response = await fetch(`${API_BASE_URL}/registrations/bulk-delete`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ ids }),
        });
        return parseJson(response);
    },

    async deleteRegistration(id: number) {
        const token = getTokenOrThrow();
        const response = await fetch(`${API_BASE_URL}/registrations/${id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
        });
        return parseJson(response);
    },

    async exportExcel(params: URLSearchParams) {
        const token = getTokenOrThrow();
        const response = await fetch(`${API_BASE_URL}/registrations/export/excel?${params.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
            let message = 'Failed to export Excel data';
            try {
                const data = await response.json();
                message = data?.error?.message || data?.message || message;
            } catch (_error) {
                // ignore
            }
            throw new Error(message);
        }
        return response.blob();
    },

    async exportPdf(params: URLSearchParams) {
        const token = getTokenOrThrow();
        const response = await fetch(`${API_BASE_URL}/registrations/export/pdf?${params.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
            let message = 'Failed to generate PDF report';
            try {
                const data = await response.json();
                message = data?.error?.message || data?.message || message;
            } catch (_error) {
                // ignore
            }
            throw new Error(message);
        }
        return response.blob();
    },

    async shareRegistration(id: number, targetDepartmentId: number) {
        const token = getTokenOrThrow();
        const response = await fetch(`${API_BASE_URL}/registrations/${id}/share`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ targetDepartmentId }),
        });
        return parseJson(response);
    },
};
