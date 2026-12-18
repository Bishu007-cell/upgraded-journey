import { X, User, Mail, Phone, Calendar, BookOpen, MapPin, Clock, Briefcase, Eye } from 'lucide-react';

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
    createdAt: string;
    [key: string]: any;
}

interface FormField {
    id: number;
    field_name: string;
    field_label: string;
    field_type: string;
    is_active: boolean;
    number_config?: { suffix?: string } | null | string;
}

interface ViewModalProps {
    registration: Registration | null;
    templateFields?: FormField[];
    onClose: () => void;
}

// Helper to convert snake_case to camelCase
const snakeToCamel = (str: string): string => {
    return str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
};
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

const ViewModal = ({ registration, templateFields, onClose }: ViewModalProps) => {
    if (!registration) return null;

    // If no template fields provided, show default fields
    const showDefaultFields = !templateFields || templateFields.length === 0;

    return (
        <div className="fixed inset-0 z-50 bg-primary/50 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200">
            <div className="bg-card text-card-foreground border border-border rounded-xl sm:rounded-2xl shadow-xl w-full max-w-[96vw] sm:max-w-3xl max-h-[92vh] sm:max-h-[88vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                {/* Header */}
                <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-border bg-card text-card-foreground flex items-start justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                        <h2 className="text-base sm:text-lg font-semibold text-foreground flex items-center gap-2">
                            <Eye className="w-4 h-4 sm:w-5 sm:h-5 text-muted-foreground" />
                            Registration Details
                        </h2>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-1 truncate">
                            Viewing details for {registration.fullName}
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-muted-foreground hover:text-foreground hover:bg-muted p-2 rounded-lg transition-colors shrink-0"
                        aria-label="Close details modal"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 custom-scrollbar">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 lg:gap-x-6 gap-y-4 sm:gap-y-5">
                        {showDefaultFields ? (
                            // Default hardcoded fields
                            <>
                                <div className="group">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">
                                        <User className="w-4 h-4" /> Full Name
                                    </label>
                                    <p className="text-sm sm:text-base font-medium text-foreground bg-gray-50 p-2.5 sm:p-3 rounded-lg border border-gray-100 group-hover:border-blue-200 transition-colors">
                                        {registration.fullName || '-'}
                                    </p>
                                </div>

                                <div className="group">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">
                                        <Mail className="w-4 h-4" /> Email
                                    </label>
                                    <p className="text-sm sm:text-base text-foreground bg-gray-50 p-2.5 sm:p-3 rounded-lg border border-gray-100 group-hover:border-blue-200 transition-colors break-all">
                                        {registration.email || '-'}
                                    </p>
                                </div>

                                <div className="group">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">
                                        <Phone className="w-4 h-4" /> Phone Number
                                    </label>
                                    <p className="text-sm sm:text-base text-foreground bg-gray-50 p-2.5 sm:p-3 rounded-lg border border-gray-100 group-hover:border-blue-200 transition-colors">
                                        {registration.phoneNumber || '-'}
                                    </p>
                                </div>

                                <div className="group">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">
                                        <User className="w-4 h-4" /> Sex
                                    </label>
                                    <div className="mt-1">
                                        {registration.sex ? (
                                            <div className={`inline-flex items-center justify-center w-24 h-9 rounded-lg font-semibold text-sm shadow-sm border transition-all ${registration.sex.toLowerCase() === 'male'
                                                    ? 'bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200 text-blue-700'
                                                    : 'bg-gradient-to-br from-pink-50 to-pink-100 border-pink-200 text-pink-700'
                                                }`}>
                                                <svg className="w-4 h-4 mr-1.5" fill="currentColor" viewBox="0 0 20 20">
                                                    <path d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" />
                                                </svg>
                                                {registration.sex.charAt(0).toUpperCase() + registration.sex.slice(1)}
                                            </div>
                                        ) : '-'}
                                    </div>
                                </div>

                                <div className="group">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">
                                        <BookOpen className="w-4 h-4" /> Education Level
                                    </label>
                                    <p className="text-sm sm:text-base text-foreground bg-gray-50 p-2.5 sm:p-3 rounded-lg border border-gray-100 group-hover:border-blue-200 transition-colors capitalize">
                                        {registration.educationLevel || '-'}
                                    </p>
                                </div>

                                <div className="group">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">
                                        <MapPin className="w-4 h-4" /> Education Place
                                    </label>
                                    <p className="text-sm sm:text-base text-foreground bg-gray-50 p-2.5 sm:p-3 rounded-lg border border-gray-100 group-hover:border-blue-200 transition-colors">
                                        {registration.educationPlace || '-'}
                                    </p>
                                </div>

                                <div className="group">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">
                                        <Clock className="w-4 h-4" /> Age
                                    </label>
                                    <p className="text-sm sm:text-base text-foreground bg-gray-50 p-2.5 sm:p-3 rounded-lg border border-gray-100 group-hover:border-blue-200 transition-colors">
                                        {registration.age ? `${registration.age} years` : '-'}
                                    </p>
                                </div>

                                {registration.yearOfService !== undefined && (
                                    <div className="group">
                                        <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">
                                            <Briefcase className="w-4 h-4" /> Years of Service
                                        </label>
                                        <p className="text-sm sm:text-base text-foreground bg-gray-50 p-2.5 sm:p-3 rounded-lg border border-gray-100 group-hover:border-blue-200 transition-colors">
                                            {registration.yearOfService} years
                                        </p>
                                    </div>
                                )}
                            </>
                        ) : (
                            // Dynamic fields based on template
                            templateFields.map((field) => {
                                const fieldValue = registration[snakeToCamel(field.field_name)];
                                const suffix = field.field_type === 'number' ? getNumberSuffix(field) : '';
                                const displayValue = (fieldValue !== undefined && fieldValue !== null)
                                    ? `${fieldValue}${suffix ? ` ${suffix}` : ''}`
                                    : '-';
                                return (
                                    <div key={field.id} className="group">
                                        <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">
                                            {field.field_label}{suffix ? ` (${suffix})` : ''}
                                        </label>

                                        {field.field_name === 'sex' && fieldValue ? (
                                            <div className="mt-1">
                                                <div className={`inline-flex items-center justify-center w-24 h-9 rounded-lg font-semibold text-sm shadow-sm border transition-all ${String(fieldValue).toLowerCase() === 'male'
                                                        ? 'bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200 text-blue-700'
                                                        : 'bg-gradient-to-br from-pink-50 to-pink-100 border-pink-200 text-pink-700'
                                                    }`}>
                                                    <svg className="w-4 h-4 mr-1.5" fill="currentColor" viewBox="0 0 20 20">
                                                        <path d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" />
                                                    </svg>
                                                    {String(fieldValue).charAt(0).toUpperCase() + String(fieldValue).slice(1)}
                                                </div>
                                            </div>
                                        ) : (
                                            <p className="text-sm sm:text-base text-foreground bg-gray-50 p-2.5 sm:p-3 rounded-lg border border-gray-100 group-hover:border-blue-200 transition-colors break-words">
                                                {displayValue}
                                            </p>
                                        )}
                                    </div>
                                );
                            })
                        )}

                        <div className="md:col-span-2 mt-2 pt-3 sm:pt-4 border-t border-gray-100">
                            <label className="flex items-center gap-2 text-sm font-semibold text-muted-foreground mb-2 uppercase tracking-wider">
                                <Calendar className="w-4 h-4" /> Registered On
                            </label>
                            <p className="text-xs sm:text-sm text-foreground font-medium bg-muted/50 p-2.5 sm:p-3 rounded-lg inline-block border border-border">
                                {new Date(registration.createdAt).toLocaleString(undefined, {
                                    weekday: 'long',
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit'
                                })}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="bg-muted/50 border-t border-border px-4 sm:px-6 py-3 sm:py-4 flex justify-end shrink-0">
                    <button
                        onClick={onClose}
                        className="h-9 sm:h-10 px-4 sm:px-6 bg-card text-card-foreground border border-border text-muted-foreground text-sm font-medium rounded-lg hover:bg-muted hover:text-foreground transition-colors shadow-sm"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ViewModal;
