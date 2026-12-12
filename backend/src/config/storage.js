const path = require('path');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

let cachedClient = null;
let cachedKey = '';

function sanitizeFilename(originalname) {
    const base = path.basename(String(originalname || 'upload.bin')).trim();
    const cleaned = base
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    return cleaned || 'upload.bin';
}

function sanitizeFolder(folder) {
    const cleaned = String(folder || 'uploads')
        .replace(/\\/g, '/')
        .replace(/\.\./g, '')
        .replace(/^\/+|\/+$/g, '')
        .replace(/\/+/g, '/');
    return cleaned || 'uploads';
}

function buildStoragePath(folder, originalname, timestamp = Date.now()) {
    const safeFolder = sanitizeFolder(folder);
    const safeFilename = sanitizeFilename(originalname);
    return `${safeFolder}/${timestamp}-${safeFilename}`;
}

function isSupabaseStorageConfigured() {
    return Boolean(
        String(process.env.SUPABASE_URL || '').trim() &&
        String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
    );
}

function getSupabaseClient() {
    const url = String(process.env.SUPABASE_URL || '').trim();
    const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

    if (!url || !serviceRoleKey) {
        const err = new Error(
            'Supabase Storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env.'
        );
        err.statusCode = 500;
        throw err;
    }

    const cacheSignature = `${url}::${serviceRoleKey.length}`;
    if (!cachedClient || cachedKey !== cacheSignature) {
        cachedClient = createClient(url, serviceRoleKey, {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
            },
        });
        cachedKey = cacheSignature;
    }

    return cachedClient;
}

/**
 * Uploads an in-memory file buffer to Supabase Storage and returns its public HTTPS URL.
 */
async function uploadMediaBuffer(
    { buffer, originalname, mimetype, folder = 'uploads' },
    { client: customClient, bucket: customBucket } = {}
) {
    if (!buffer || (!Buffer.isBuffer(buffer) && !(buffer instanceof Uint8Array))) {
        const err = new Error('A valid file buffer is required for media upload.');
        err.statusCode = 400;
        throw err;
    }

    const bucket = String(
        customBucket || process.env.SUPABASE_STORAGE_BUCKET || 'sakhisetu-media'
    ).trim();
    if (!bucket) {
        const err = new Error('SUPABASE_STORAGE_BUCKET is required for media uploads.');
        err.statusCode = 500;
        throw err;
    }

    const client = customClient || getSupabaseClient();
    const objectPath = buildStoragePath(folder, originalname);

    const { error } = await client.storage.from(bucket).upload(objectPath, buffer, {
        contentType: mimetype || 'application/octet-stream',
        upsert: false,
    });

    if (error) {
        const err = new Error(`Supabase Storage upload failed: ${error.message}`);
        err.statusCode = 502;
        throw err;
    }

    const { data } = client.storage.from(bucket).getPublicUrl(objectPath);
    if (!data?.publicUrl) {
        const err = new Error('Failed to generate public HTTPS URL for uploaded file.');
        err.statusCode = 502;
        throw err;
    }

    return data.publicUrl;
}

module.exports = {
    sanitizeFilename,
    sanitizeFolder,
    buildStoragePath,
    isSupabaseStorageConfigured,
    getSupabaseClient,
    uploadMediaBuffer,
};
