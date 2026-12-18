import process from 'process';

const baseUrl = (process.env.SMOKE_BASE_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const serverUrl = baseUrl.replace(/\/api$/, '');
const email = process.env.SMOKE_ADMIN_EMAIL || 'lema@gmail.com';
const password = process.env.SMOKE_ADMIN_PASSWORD;

if (!password) {
    console.error('SMOKE_ADMIN_PASSWORD is required.');
    console.error('PowerShell: $env:SMOKE_ADMIN_PASSWORD = "your-password"');
    process.exit(1);
}

const checks = [];

const request = async (label, path, options = {}) => {
    const response = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
            Accept: 'application/json',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...(options.headers || {}),
        },
    });
    const text = await response.text();
    let body = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }

    const passed = response.ok;
    checks.push({ label, passed, status: response.status });
    if (!passed) {
        throw new Error(`${label} failed with HTTP ${response.status}: ${body?.error?.message || body?.message || text}`);
    }

    return body;
};

try {
    const healthResponse = await fetch(`${serverUrl}/health`, { headers: { Accept: 'application/json' } });
    const health = await healthResponse.json();
    checks.push({ label: 'health check', passed: healthResponse.ok, status: healthResponse.status });
    if (!healthResponse.ok || health?.success !== true) {
        throw new Error(`health check failed with HTTP ${healthResponse.status}`);
    }

    const login = await request('superadmin login', '/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: email, password }),
    });
    const token = login?.token;
    if (!token) throw new Error('login response did not contain an access token');
    if (login?.user?.role !== 'superadmin') throw new Error('smoke user is not a superadmin');

    const authHeaders = { Authorization: `Bearer ${token}` };
    const me = await request('authenticated user', '/auth/me', { headers: authHeaders });
    if (me?.user?.email !== email) throw new Error('authenticated user email does not match');

    await request('form templates', '/form-templates', { headers: authHeaders });
    await request('organization units', '/admin/org/units', { headers: authHeaders });
    await request('registration statistics', '/registrations/statistics', { headers: authHeaders });

    console.log(`Smoke test passed against ${baseUrl}.`);
    for (const check of checks) console.log(`PASS ${check.label} (${check.status})`);
} catch (error) {
    console.error(`Smoke test failed against ${baseUrl}: ${error.message}`);
    for (const check of checks.filter(({ passed }) => passed)) console.log(`PASS ${check.label} (${check.status})`);
    process.exit(1);
}
