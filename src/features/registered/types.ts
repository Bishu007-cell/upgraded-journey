export interface Registration {
    id: number;
    fullName: string;
    email: string;
    phoneNumber: string;
    sex: string;
    educationLevel: string;
    educationPlace: string;
    sector?: string;
    age: number;
    createdAt: string;
    template_id?: number;
    template_name?: string;
    [key: string]: unknown;
}

export interface FormTemplate {
    id: number;
    template_name: string;
    group_id?: number | null;
    group_name?: string | null;
}

export interface TemplateGroup {
    id: number;
    group_name: string;
}

export interface FormField {
    id: number;
    field_name: string;
    field_label: string;
    field_type: string;
    is_active: boolean;
    is_filterable?: boolean;
    options?: Array<{ id: number; option_value: string }>;
    number_config?: { suffix?: string } | null | string;
}

export interface Department {
    id: number;
    name: string;
    zone_id: number;
}

export interface Woreda {
    id: number;
    name: string;
    zone_id: number;
}

export interface RegisteredPageState {
    search?: string;
    dynamicFilters?: Record<string, string>;
    templateFilter?: string;
    groupFilter?: string;
    auditStatusFilter?: string;
    woredaFilter?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: string;
    page?: number;
    limit?: number;
    userFilter?: string;
}
