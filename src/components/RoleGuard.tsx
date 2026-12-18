import React from 'react';

interface RoleGuardProps {
    roles: string[];
    children: React.ReactNode;
    fallback?: React.ReactNode;
}

export const RoleGuard: React.FC<RoleGuardProps> = ({ roles, children, fallback = null }) => {
    const userRole = JSON.parse(localStorage.getItem('auth_user') || '{}').role;

    if (roles.includes(userRole)) {
        return <>{children}</>;
    }

    return <>{fallback}</>;
};

export default RoleGuard;
