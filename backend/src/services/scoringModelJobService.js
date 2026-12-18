import crypto from 'crypto';

const jobs = new Map();
const TTL_MS = 10 * 60 * 1000;

const now = () => Date.now();

const cleanup = () => {
    const t = now();
    for (const [id, job] of jobs.entries()) {
        if (t - job.updatedAt > TTL_MS) jobs.delete(id);
    }
};

export const createScoringModelJob = (runner) => {
    cleanup();
    const id = crypto.randomUUID();
    jobs.set(id, {
        id,
        status: 'PENDING',
        result: null,
        error: null,
        createdAt: now(),
        updatedAt: now(),
    });

    setImmediate(async () => {
        const job = jobs.get(id);
        if (!job) return;
        job.status = 'RUNNING';
        job.updatedAt = now();
        try {
            const result = await runner();
            job.status = 'DONE';
            job.result = result || null;
            job.updatedAt = now();
        } catch (error) {
            job.status = 'FAILED';
            job.error = error?.message || 'Job failed';
            job.updatedAt = now();
        }
    });

    return id;
};

export const getScoringModelJob = (id) => {
    cleanup();
    return jobs.get(id) || null;
};

