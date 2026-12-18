import { useCallback } from 'react';
import { useToast } from '@/components/ui/use-toast';

interface ApiError {
    message: string;
    code?: string;
    details?: Array<{ field: string; message: string }>;
}

export const useApiErrorHandler = () => {
    const { toast } = useToast();

    const handleError = useCallback((error: unknown, defaultMessage = 'An error occurred') => {
        console.error('API Error:', error);

        // Check if it's a network error
        if (error instanceof Error && error.message === 'Failed to fetch') {
            toast({
                variant: 'destructive',
                title: 'Connection Error',
                description: 'Unable to connect to the server. Please check your internet connection.',
            });
            return;
        }

        // Parse error response
        let errorMessage = defaultMessage;
        let errorTitle = 'Error';
        let errorDetails: string[] = [];

        if (
            typeof error === 'object' &&
            error !== null &&
            'error' in error &&
            typeof (error as { error?: unknown }).error === 'object' &&
            (error as { error?: unknown }).error !== null
        ) {
            const apiError: ApiError = (error as { error: ApiError }).error;
            errorMessage = apiError.message || defaultMessage;

            // Handle specific error codes
            switch (apiError.code) {
                case 'DUPLICATE_ENTRY':
                    errorTitle = 'Duplicate Entry';
                    errorMessage = 'A record with this information already exists in the database.';
                    break;
                case 'VALIDATION_ERROR':
                    errorTitle = 'Validation Error';
                    if (apiError.details && apiError.details.length > 0) {
                        errorDetails = apiError.details.map(d => `${d.field}: ${d.message}`);
                    }
                    break;
                case 'INVALID_TOKEN':
                case 'TOKEN_EXPIRED':
                    errorTitle = 'Session Expired';
                    errorMessage = 'Your session has expired. Please login again.';
                    // Clear auth data
                    localStorage.removeItem('auth_token');
                    localStorage.removeItem('auth_refresh_token');
                    localStorage.removeItem('auth_user');
                    setTimeout(() => {
                        window.location.href = '/auth';
                    }, 2000);
                    break;
                case 'RATE_LIMIT_EXCEEDED':
                    errorTitle = 'Too Many Requests';
                    errorMessage = 'You have made too many requests. Please try again later.';
                    break;
                case 'FILE_TOO_LARGE':
                    errorTitle = 'File Too Large';
                    errorMessage = 'The uploaded file exceeds the maximum size limit (5MB).';
                    break;
                case 'NOT_FOUND':
                    errorTitle = 'Not Found';
                    errorMessage = 'The requested resource was not found.';
                    break;
            }
        } else if (typeof error === 'string') {
            errorMessage = error;
        } else if (error instanceof Error) {
            errorMessage = error.message;
        }

        // Show toast notification
        toast({
            variant: 'destructive',
            title: errorTitle,
            description: errorDetails.length > 0
                ? `${errorMessage}\n\n${errorDetails.join('\n')}`
                : errorMessage,
        });
    }, [toast]);

    const handleSuccess = useCallback((message: string, title = 'Success') => {
        toast({
            variant: 'success',
            title,
            description: message,
        });
    }, [toast]);

    return { handleError, handleSuccess };
};
