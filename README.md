# Registration Form Builder

> A powerful, full-stack application for creating dynamic registration forms, managing submissions, and visualizing data.

## 🚀 Key Features

*   **Dynamic Form Builder**: Create custom forms with various field types without writing code.
*   **Robust Registration Management**:
    *   View, Edit, and Delete registrations.
    *   Advanced filtering (Sex, Education, Sector) and search.
    *   Server-side pagination and sorting.
    *   Bulk delete capabilities.
*   **Data Export/Import**:
    *   Export filtered data to Excel.
    *   Bulk upload registrations via Excel templates.
*   **Dashboard & Analytics**: Visual statistics of registration data.
*   **Secure Authentication**: JWT-based auth with refresh tokens and role-based access.
*   **Modern UI**: Responsive design built with React, Tailwind CSS, and shadcn-ui.

## 🛠️ Technologies

### Frontend
*   **React** (Vite + TypeScript)
*   **Tailwind CSS** & **shadcn-ui**
*   **React Query** & **React Router**
*   [Read Frontend Documentation](./FRONTEND_DOCS.md)

### Backend
*   **Node.js** & **Express**
*   **MySQL** (Data Persistence)
*   **JWT** (Authentication)
*   [Read Backend Documentation](./backend/README.md)

## 🏁 Quick Start

### Prerequisites
*   Node.js (v18+)
*   MySQL Server
*   Git

### 1. Backend Setup

```bash
cd backend

# Install dependencies
npm install

# Configure Environment
cp .env.example .env
# Edit .env and set your MySQL credentials and JWT secrets

# Run Database Migrations
# (See backend/README.md for detailed migration SQL)

# Start Server
npm run dev
```

### 2. Frontend Setup

```bash
# In the root directory
npm install

# Start Development Server
npm run dev
```

Visit `http://localhost:5173` to view the application.

## 📂 Project Structure

```
├── backend/            # Express.js API & Database logic
├── src/                # React Frontend Source
│   ├── components/     # Reusable UI components
│   ├── pages/          # Application views
│   └── ...
├── FRONTEND_DOCS.md    # Detailed frontend documentation
└── README.md           # This file
```

## 📄 License
ISC
