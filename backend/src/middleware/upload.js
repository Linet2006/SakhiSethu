const multer = require('multer');

const MAX_DOC_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB for images, PDFs, and spreadsheets
const MAX_AV_MEDIA_BYTES = 15 * 1024 * 1024; // 15 MB for videos and audio

const EXCEL_EXT_REGEX = /\.(xlsx|xls)$/i;

const IMAGE_PDF_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
]);

const AV_MEDIA_MIME_TYPES = new Set([
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
]);

const storage = multer.memoryStorage();

function excelFileFilter(_req, file, cb) {
    if (!EXCEL_EXT_REGEX.test(file.originalname || '')) {
        return cb(new Error('Only Excel files (.xlsx or .xls) are allowed.'));
    }
    return cb(null, true);
}

function imagePdfFileFilter(_req, file, cb) {
    if (!IMAGE_PDF_MIME_TYPES.has((file.mimetype || '').toLowerCase())) {
        return cb(new Error('Only JPG, PNG, WebP images or PDF files are allowed.'));
    }
    return cb(null, true);
}

function avMediaFileFilter(_req, file, cb) {
    if (!AV_MEDIA_MIME_TYPES.has((file.mimetype || '').toLowerCase())) {
        return cb(new Error('Only MP4/WebM/MOV videos or MP3/WAV/OGG/WebM/M4A audio files are allowed.'));
    }
    return cb(null, true);
}

function mixedMediaFileFilter(_req, file, cb) {
    const mime = (file.mimetype || '').toLowerCase();
    if (!IMAGE_PDF_MIME_TYPES.has(mime) && !AV_MEDIA_MIME_TYPES.has(mime)) {
        return cb(new Error('Unsupported media file type. Allowed: images, PDF, audio, and video.'));
    }
    return cb(null, true);
}

function isImageOrPdfMime(mimetype) {
    return IMAGE_PDF_MIME_TYPES.has(String(mimetype || '').toLowerCase());
}

function enforceMediaSizeLimits(req, res, next) {
    const files = [];
    if (req.file) files.push(req.file);
    if (Array.isArray(req.files)) {
        files.push(...req.files);
    } else if (req.files && typeof req.files === 'object') {
        for (const group of Object.values(req.files)) {
            if (Array.isArray(group)) files.push(...group);
        }
    }

    for (const file of files) {
        const size = file.size ?? file.buffer?.length ?? 0;
        const limit = isImageOrPdfMime(file.mimetype) ? MAX_DOC_IMAGE_BYTES : MAX_AV_MEDIA_BYTES;
        if (size > limit) {
            const limitMb = Math.round(limit / (1024 * 1024));
            return res.status(400).json({
                error: `File "${file.originalname}" exceeds the ${limitMb} MB size limit.`,
            });
        }
    }
    return next();
}

const uploadExcel = multer({
    storage,
    fileFilter: excelFileFilter,
    limits: {
        fileSize: MAX_DOC_IMAGE_BYTES,
    },
});

const uploadImageOrPdf = multer({
    storage,
    fileFilter: imagePdfFileFilter,
    limits: {
        fileSize: MAX_DOC_IMAGE_BYTES,
    },
});

const uploadAudioVideo = multer({
    storage,
    fileFilter: avMediaFileFilter,
    limits: {
        fileSize: MAX_AV_MEDIA_BYTES,
    },
});

const uploadMedia = multer({
    storage,
    fileFilter: mixedMediaFileFilter,
    limits: {
        fileSize: MAX_AV_MEDIA_BYTES,
    },
});

module.exports = {
    MAX_DOC_IMAGE_BYTES,
    MAX_AV_MEDIA_BYTES,
    isImageOrPdfMime,
    enforceMediaSizeLimits,
    uploadExcel,
    uploadImageOrPdf,
    uploadAudioVideo,
    uploadMedia,
};
