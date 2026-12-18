// API Configuration
const rawApiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
export const API_BASE_URL = rawApiBaseUrl.replace(/\/+$/, '');

// Helper function to handle API responses
const handleResponse = async (response: Response) => {
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error?.message || 'An error occurred');
    }

    return data;
};

// Helper function to get auth headers
const getAuthHeaders = (token?: string) => {
    const headers: HeadersInit = {
        'Content-Type': 'application/json',
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
};

// Authentication API
export const authAPI = {
    register: async (email: string, password: string, name: string) => {
        const response = await fetch(`${API_BASE_URL}/auth/register`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ email, password, name }),
        });
        return handleResponse(response);
    },

    requestSignupOtp: async (contact: string, password: string, name: string, channel: 'email' | 'sms' = 'email') => {
        const response = await fetch(`${API_BASE_URL}/auth/register/request-otp`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(channel === 'sms' ? { phoneNumber: contact, password, name, channel } : { email: contact, password, name, channel }),
        });
        return handleResponse(response);
    },

    verifySignupOtp: async (verificationId: number, otpCode: string) => {
        const response = await fetch(`${API_BASE_URL}/auth/register/verify-otp`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ verificationId, otpCode }),
        });
        return handleResponse(response);
    },

    login: async (identifier: string, password: string) => {
        const response = await fetch(`${API_BASE_URL}/auth/login`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ identifier, password }),
        });
        return handleResponse(response);
    },

    getMe: async (token: string) => {
        const response = await fetch(`${API_BASE_URL}/auth/me`, {
            method: 'GET',
            headers: getAuthHeaders(token),
        });
        return handleResponse(response);
    },

    refreshToken: async (refreshToken: string) => {
        const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ refreshToken }),
        });
        return handleResponse(response);
    },

    logout: async (token: string, refreshToken: string) => {
        const response = await fetch(`${API_BASE_URL}/auth/logout`, {
            method: 'POST',
            headers: getAuthHeaders(token),
            body: JSON.stringify({ refreshToken }),
        });
        return handleResponse(response);
    },

    forgotPassword: async (email: string) => {
        const response = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ email }),
        });
        return handleResponse(response);
    },

    validateResetToken: async (token: string) => {
        const query = new URLSearchParams({ token }).toString();
        const response = await fetch(`${API_BASE_URL}/auth/reset-password/validate?${query}`, {
            method: 'GET',
            headers: getAuthHeaders(),
        });
        return handleResponse(response);
    },

    resetPassword: async (token: string, newPassword: string) => {
        const response = await fetch(`${API_BASE_URL}/auth/reset-password`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ token, newPassword }),
        });
        return handleResponse(response);
    },
};

// Registration API
export interface RegistrationData {
    fullName: string;
    email: string;
    phoneNumber: string;
    sex: string;
    educationLevel: string;
    educationPlace: string;
    age: number;
    yearOfService: number;
}

export const registrationAPI = {
    create: async (token: string, data: RegistrationData) => {
        const response = await fetch(`${API_BASE_URL}/registrations`, {
            method: 'POST',
            headers: getAuthHeaders(token),
            body: JSON.stringify(data),
        });
        return handleResponse(response);
    },

    getAll: async (token: string, params?: {
        page?: number;
        limit?: number;
        search?: string;
        sortBy?: string;
        order?: string;
    }) => {
        const queryParams = new URLSearchParams();
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        if (params?.search) queryParams.append('search', params.search);
        if (params?.sortBy) queryParams.append('sortBy', params.sortBy);
        if (params?.order) queryParams.append('order', params.order);

        const response = await fetch(
            `${API_BASE_URL}/registrations?${queryParams.toString()}`,
            {
                method: 'GET',
                headers: getAuthHeaders(token),
            }
        );
        return handleResponse(response);
    },

    getById: async (token: string, id: number) => {
        const response = await fetch(`${API_BASE_URL}/registrations/${id}`, {
            method: 'GET',
            headers: getAuthHeaders(token),
        });
        return handleResponse(response);
    },

    update: async (token: string, id: number, data: Partial<RegistrationData>) => {
        const response = await fetch(`${API_BASE_URL}/registrations/${id}`, {
            method: 'PUT',
            headers: getAuthHeaders(token),
            body: JSON.stringify(data),
        });
        return handleResponse(response);
    },

    delete: async (token: string, id: number) => {
        const response = await fetch(`${API_BASE_URL}/registrations/${id}`, {
            method: 'DELETE',
            headers: getAuthHeaders(token),
        });
        return handleResponse(response);
    },

    exportToExcel: async (token: string, search?: string) => {
        const queryParams = new URLSearchParams();
        if (search) queryParams.append('search', search);

        const response = await fetch(
            `${API_BASE_URL}/registrations/export/excel?${queryParams.toString()}`,
            {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                },
            }
        );

        if (!response.ok) {
            throw new Error('Export failed');
        }

        return response.blob();
    },
};

// Upload API
export const uploadAPI = {
    bulkUpload: async (token: string, file: File) => {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('async', 'true');

        const response = await fetch(`${API_BASE_URL}/upload/bulk?async=1`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
            },
            body: formData,
        });
        const queued = await handleResponse(response);
        const jobId = queued?.data?.jobId;
        if (!jobId) throw new Error('Bulk upload job was not queued');

        for (let i = 0; i < 240; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 500));
            const jobRes = await fetch(`${API_BASE_URL}/upload/jobs/${jobId}`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`,
                },
            });
            const jobData = await handleResponse(jobRes);
            const status = String(jobData?.data?.status || '');
            if (status === 'DONE') {
                return {
                    success: true,
                    message: 'Bulk upload completed',
                    summary: jobData?.data?.summary || null,
                };
            }
            if (status === 'FAILED') {
                throw new Error(jobData?.data?.error || 'Bulk upload job failed');
            }
        }
        throw new Error('Bulk upload timed out');
    },

    downloadTemplate: async (token: string) => {
        const response = await fetch(`${API_BASE_URL}/upload/template`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
            },
        });

        if (!response.ok) {
            throw new Error('Template download failed');
        }

        return response.blob();
    },
};
