# Frontend Documentation

This document provides a detailed overview of the frontend architecture, components, and state management for the Registration Form Builder application.

## 1. Project Overview

The frontend is built using a modern React stack, focusing on performance, type safety, and a clean UI.

*   **Framework**: React (v18+)
*   **Language**: TypeScript
*   **Build Tool**: Vite
*   **Styling**: Tailwind CSS
*   **UI Components**: shadcn-ui
*   **State/Data Fetching**: React Query (@tanstack/react-query)
*   **Routing**: React Router DOM (v6)

## 2. Architecture & File Structure

```
src/
├── components/          # Reusable UI components and business components
│   ├── ui/              # shadcn-ui primitive components (Button, Input, etc.)
│   ├── DashboardLayout.tsx  # Main application shell
│   ├── DynamicRegistrationForm.tsx # Form builder core logic
│   ├── RegistrationForm.tsx # Public facing registration form
│   └── ...
├── contexts/            # React Context providers
│   └── AuthContext.tsx  # Authentication state and logic
├── hooks/               # Custom React hooks
│   ├── useApiErrorHandler.ts # Centralized error handling
│   └── use-toast.ts     # Toast notification hook
├── pages/               # Page components matched to routes
│   ├── Auth.tsx         # Login/Register page
│   ├── Registered.tsx   # Data management table
│   ├── Register.tsx     # Public registration page
│   ├── Settings.tsx     # User settings
│   └── Statistics.tsx   # Dashboard charts
├── App.tsx              # Root component with routing and providers
└── main.tsx             # Entry point
```

## 3. Key Components

### 3.1. Layout & Routing (`App.tsx`, `DashboardLayout.tsx`)
*   **App.tsx**: Sets up the `QueryClientProvider`, `AuthProvider`, and `BrowserRouter`. It defines the main routes and protects private routes using the `ProtectedRoute` wrapper.
*   **DashboardLayout**: Provides the sidebar navigation, top header, and structure for authenticated pages. It handles user logout and navigation state.

### 3.2. Data Management (`Registered.tsx`)
The `Registered` page is the core data management interface.
*   **Features**:
    *   **Data Table**: Displays registration records with dynamic columns based on selected templates.
    *   **Filtering**: Advanced filtering by Name, Sex, Education, Sector, and Template.
    *   **Sorting**: Server-side sorting.
    *   **Pagination**: Server-side pagination.
    *   **Modals**: Integrates `ViewModal`, `EditModal`, and `DeleteConfirmModal` for CRUD operations.
    *   **Bulk Operations**: Select multiple rows for bulk deletion.
    *   **Export**: Export filtered data to Excel.
*   **Logic**: Uses `useEffect` to fetch data when filters/page change. State is managed locally for filters and selection.

### 3.3. Form System (`DynamicRegistrationForm.tsx`, `RegistrationForm.tsx`)
*   **DynamicRegistrationForm**: Renders form fields based on a JSON configuration (Template). Handles validation and submission logic dynamically.
*   **RegistrationForm**: The wrapper component that renders the appropriate form for end-users to register.

## 4. State Management

### 4.1. Authentication (`AuthContext.tsx`)
*   Manages the `user` object and `isAuthenticated` state.
*   Provides `login`, `register`, and `logout` methods.
*   Persists the JWT token in `localStorage`.

### 4.2. React Query
*   Used for server state management in newer components (moving away from raw `useEffect`/`fetch`).
*   Configured in `App.tsx` with a shared `queryClient`.

## 5. Styling

*   **Tailwind CSS**: Utility-first CSS is used for almost all styling.
*   **shadcn-ui**: Provides accessible, unstyled components that are customized via Tailwind (in `src/components/ui`).
*   **Global Styles**: Defined in `src/index.css`.

## 6. Authentication Flow

1.  User visits `/auth`.
2.  `Auth.tsx` handles Login or Registration.
3.  On success, token is stored in `localStorage`.
4.  `AuthProvider` updates state.
5.  `ProtectedRoute` allows access to private routes (`/`, `/statistics`, etc.).

## 7. Error Handling

*   **useApiErrorHandler**: A custom hook that processes API errors and displays user-friendly toast notifications.
*   **Toaster**: Provides non-blocking success/error alerts.
