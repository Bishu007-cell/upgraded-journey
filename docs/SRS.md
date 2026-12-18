# Software Requirements Specification (SRS)
## Registration Form Builder (Dynamic Registration + Analytics)

**Document version:** 1.0  
**Project repository:** Dynamic_registration-Supabase-test  
**Date:** 2026-03-11  

---

## 1. Introduction

### 1.1 Purpose
This SRS defines the requirements for a full‑stack web application that enables organizations to:
- Design and manage dynamic registration forms (templates + fields + options).
- Collect and manage registration submissions.
- Perform operational reporting/analytics (statistics dashboards).
- Support administrative governance (users, audit/activity).
- Support domain workflows exposed in the current codebase (e.g., zone audit, woreda submissions, budgeting).

### 1.2 Scope
The system consists of:
- **Frontend:** React (Vite + TypeScript) web app.
- **Backend API:** Node.js + Express REST API.
- **Database:** Configurable provider (MySQL or PostgreSQL/Supabase mode).

Primary value: reduce time/cost to create forms and safely manage collected data with export/import and analytics.

### 1.3 Definitions, Acronyms, Abbreviations
- **SRS:** Software Requirements Specification
- **JWT:** JSON Web Token
- **RBAC:** Role-Based Access Control
- **Template:** A saved form definition used to render dynamic fields
- **Registration:** A submitted instance of a template’s form data
- **Woreda/Zone:** Domain entities present in the project’s modules/routes

### 1.4 References
- `README.md`
- `FRONTEND_DOCS.md`
- `backend/README.md`
- Backend routes entrypoint: `backend/src/app.js`

### 1.5 Overview
Sections include product description, users, functional requirements, non‑functional requirements, interfaces, and acceptance criteria.

---

## 2. Overall Description

### 2.1 Product Perspective
The product is a web-based system with:
- SPA frontend consuming a REST API.
- Backend performing auth, validation, business logic, and database access.
- Relational database for persistence (provider selected via configuration).

### 2.2 Product Functions (High Level)
- Authentication: register/login/logout, refresh tokens, password reset (where supported).
- Dynamic form management: templates, fields, selectable options.
- Data collection: a public/accessible registration page that renders templates.
- Submission management: view/search/filter/sort/paginate, edit, delete, bulk delete.
- Bulk file workflows: Excel template download, Excel upload, export results to Excel.
- Analytics/statistics dashboard.
- Administrative features: user management, system activity/audit.
- Domain modules: organization/departments, zone audit, woreda submissions, reliability scoring, budgeting (per existing routes/pages).

### 2.3 User Classes and Characteristics
- **Public User / Registrant**
  - Can view and submit a registration form (no admin access).
- **Authenticated Staff / Operator**
  - Can manage registrations and related domain workflows.
- **Administrator**
  - Can manage users/roles, view system activity, configure organization settings.
- **Auditor / Reviewer** (if enabled via roles)
  - Reviews submissions/audit records; may have read-only and approval actions.

### 2.4 Operating Environment
- Client: modern browsers (latest Chrome/Edge/Firefox/Safari).
- Server: Node.js 18+.
- Database: MySQL 8+ or PostgreSQL (including Supabase/PgBouncer setups).

### 2.5 Design and Implementation Constraints
- REST API over HTTP(S); JSON payloads.
- JWT auth for protected endpoints; refresh token support.
- Input validation with Joi (backend).
- Provider differences between MySQL and PostgreSQL must be handled at the query layer.

### 2.6 Assumptions and Dependencies
- A database is provisioned and migrations are applied for the chosen provider.
- SMTP/email provider may be required if password reset/notifications are enabled.
- File storage for uploads is available (local `backend/uploads/` or equivalent).
- Frontend and backend are deployed with correct CORS configuration.

---

## 3. System Features and Functional Requirements

> Notes:
> - “SHALL” denotes a mandatory requirement.
> - Requirements are grouped by module.

### 3.1 Authentication & Authorization
**FR-AUTH-01** The system SHALL allow a user to register with email and password (where enabled).  
**FR-AUTH-02** The system SHALL allow a user to log in and receive an access token (JWT) and refresh token.  
**FR-AUTH-03** The system SHALL allow a user to refresh an access token using a valid refresh token.  
**FR-AUTH-04** The system SHALL allow a user to log out and invalidate refresh tokens (server-side or via token rotation strategy).  
**FR-AUTH-05** The system SHALL protect private routes/pages behind authentication.  
**FR-AUTH-06** The system SHALL enforce role-based access for administrative operations (e.g., user management).  

### 3.2 Form Templates (Dynamic Form Builder)
**FR-TPL-01** The system SHALL allow authorized users to create a form template with metadata (name, description, grouping/scope if applicable).  
**FR-TPL-02** The system SHALL allow authorized users to update, view, list, and delete templates.  
**FR-TPL-03** The system SHALL allow templates to define an ordered set of fields with types, labels, constraints, and optional conditional logic (if supported).  
**FR-TPL-04** The system SHALL validate template definitions before saving (e.g., required keys, unique field identifiers).  

### 3.3 Form Fields & Options
**FR-FIELD-01** The system SHALL allow authorized users to manage reusable form field definitions (where applicable).  
**FR-OPT-01** The system SHALL allow authorized users to manage reusable option sets (e.g., select lists).  
**FR-OPT-02** The system SHALL allow templates to reference option sets for select-like field types.  

### 3.4 Public Registration (Submission)
**FR-REG-01** The system SHALL render a registration form dynamically from a selected template.  
**FR-REG-02** The system SHALL validate required fields and field constraints before submission.  
**FR-REG-03** The system SHALL persist a successful registration submission and return a success response.  
**FR-REG-04** The system SHALL protect against malformed submissions (type mismatch, missing required data).  

### 3.5 Registration Management (Back Office)
**FR-MGMT-01** The system SHALL display registrations in a tabular interface with pagination.  
**FR-MGMT-02** The system SHALL support search across key fields.  
**FR-MGMT-03** The system SHALL support filtering by attributes used in the app (e.g., sex, education, sector, template) when configured.  
**FR-MGMT-04** The system SHALL support server-side sorting on supported fields.  
**FR-MGMT-05** The system SHALL allow authorized users to view a registration in detail.  
**FR-MGMT-06** The system SHALL allow authorized users to edit a registration and persist changes.  
**FR-MGMT-07** The system SHALL allow authorized users to delete a registration.  
**FR-MGMT-08** The system SHALL support bulk delete of selected registrations for authorized users.  

### 3.6 Import/Export (Excel)
**FR-IO-01** The system SHALL provide a downloadable Excel template for bulk uploads.  
**FR-IO-02** The system SHALL allow authorized users to upload an Excel file for bulk registration creation/update according to the supported schema.  
**FR-IO-03** The system SHALL validate uploaded rows and report row-level errors without crashing.  
**FR-IO-04** The system SHALL allow authorized users to export filtered registrations to Excel.  
**FR-IO-05** The system SHALL store upload history and outcomes (success/fail counts, timestamps) where enabled.  

### 3.7 Dashboards & Statistics
**FR-STAT-01** The system SHALL compute and display summary metrics (counts and breakdowns) for registrations.  
**FR-STAT-02** The system SHALL support charts/visualizations for trend and distribution analysis.  
**FR-STAT-03** The system SHALL restrict access to dashboards to authenticated users.  

### 3.8 Organization & Department Management
**FR-ORG-01** The system SHALL allow authorized users to view and update organization details.  
**FR-ORG-02** The system SHALL allow authorized users to manage departments.  
**FR-ORG-03** The system SHALL support an optional department `logo_url` value.  

### 3.9 Administrative & Audit/Activity
**FR-ADMIN-01** The system SHALL allow administrators to manage users (create/update/disable, assign roles).  
**FR-ADMIN-02** The system SHALL record and expose system activity logs for administrative review.  

### 3.10 Domain Modules (as currently present)
These modules exist in current routes/pages; detailed requirements should be confirmed with stakeholders.

**FR-DOM-01** The system SHALL support zone audit workflows (create/view/submit/review as implemented).  
**FR-DOM-02** The system SHALL support woreda submissions workflows (create/view/submit/review as implemented).  
**FR-DOM-03** The system SHALL support zone reliability views/metrics (read and reporting).  
**FR-DOM-04** The system SHALL support budgeting workflows (create/update/calculate/reporting as implemented).  

---

## 4. External Interface Requirements

### 4.1 User Interfaces
- Responsive web UI with:
  - Auth screens (login/register/reset password).
  - Dashboard layout for authenticated users.
  - Template builder/manager screens.
  - Registration form (public-facing or semi-public).
  - Data table for registrations with modals for view/edit/delete.
  - Analytics/statistics charts.
  - Admin screens for user management and activity logs.

### 4.2 Software Interfaces (API)
- REST API under a configured prefix (commonly `/api`).
- JSON request/response format.
- Protected endpoints require `Authorization: Bearer <token>`.
- File upload endpoints accept `multipart/form-data`.

### 4.3 Database Interfaces
The backend SHALL support:
- MySQL provider using `mysql2` pooling.
- PostgreSQL provider (including Supabase mode) using `pg` pooling and compatible SQL.

### 4.4 Communications Interfaces
- HTTPS in production deployments.
- CORS configured to allow specified origins and Vercel preview domains.

---

## 5. Non-Functional Requirements

### 5.1 Security
**NFR-SEC-01** Passwords SHALL be stored as salted cryptographic hashes (bcrypt).  
**NFR-SEC-02** JWT secrets SHALL be configurable and strong in production.  
**NFR-SEC-03** The system SHALL enforce rate limiting on the API.  
**NFR-SEC-04** The system SHALL validate all inputs server-side.  
**NFR-SEC-05** The system SHOULD log security-relevant events (failed login, permission denials).  

### 5.2 Performance
**NFR-PERF-01** List endpoints SHALL support pagination to avoid unbounded responses.  
**NFR-PERF-02** Common filters/sorts SHOULD be supported by database indexes.  
**NFR-PERF-03** Bulk import/export SHOULD provide progress/error reporting suitable for large datasets.  

### 5.3 Availability & Reliability
**NFR-REL-01** The backend SHALL expose a health endpoint (e.g., `/health`).  
**NFR-REL-02** The system SHALL use structured logging for production troubleshooting.  

### 5.4 Usability
**NFR-UX-01** The UI SHALL provide clear feedback for success/failure (toasts, inline errors).  
**NFR-UX-02** Forms SHOULD be accessible (keyboard navigation and readable labels).  

### 5.5 Maintainability
**NFR-MNT-01** The system SHALL separate concerns by modules (routes/controllers/services/models).  
**NFR-MNT-02** The system SHOULD keep template definitions versionable and auditable over time.  

### 5.6 Portability
**NFR-PORT-01** The backend SHALL run on Linux-based hosting and local developer machines.  
**NFR-PORT-02** The database provider SHALL be selectable by configuration.  

---

## 6. Data Requirements (Logical)

### 6.1 Core Entities (Conceptual)
- **User**: id, name, email, password hash, role(s), status, timestamps.
- **Template**: id, name, configuration JSON, status, scope/grouping, timestamps.
- **Field/Option**: reusable definitions for templates.
- **Registration**: id, template reference, submitted data (structured), derived/searchable columns, timestamps.
- **Upload History**: upload metadata, results, error summary.
- **Organization/Department**: metadata; department may include `logo_url`.
- **Activity/Audit logs**: actor, action, entity, timestamps, payload summary.

### 6.2 Data Retention
- Operational logs and audit data SHOULD have a defined retention period by deployment policy.
- Uploaded files SHOULD be stored temporarily unless configured for long-term storage.

---

## 7. Acceptance Criteria (Minimum)
- Users can authenticate and access protected pages.
- Admins can create/edit templates and publish them for use.
- Public or permitted users can submit a registration against a template.
- Operators can list/search/filter/sort/paginate registrations.
- Operators can edit/delete and bulk delete registrations with confirmation.
- Operators can export filtered data to Excel.
- Operators can upload Excel to bulk-create registrations with validation feedback.
- Dashboards show summary statistics without exposing unauthorized data.
- CORS, rate limiting, and validation are active and do not block legitimate usage.

---

## 8. Out of Scope (For This Version)
These may be added later if needed:
- Native mobile applications.
- Offline-first data collection.
- Multi-region replication and disaster recovery automation.
- Custom report designer beyond provided dashboards.

