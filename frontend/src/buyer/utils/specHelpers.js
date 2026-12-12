let attachmentSeq = 0;

export function nextAttachmentId(prefix = 'att') {
  attachmentSeq += 1;
  return `${prefix}-${attachmentSeq}`;
}

export function addDaysIso(days) {
  const dt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return dt.toISOString().split('T')[0];
}

export function sanitizeFilename(name) {
  return String(name || 'attachment')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'attachment';
}

export function buildSpecCdnUrl(orderCode, filename) {
  const code = sanitizeFilename(orderCode || 'draft').toUpperCase();
  return `https://cdn.sakhisetu.in/specs/${code}/${sanitizeFilename(filename)}`;
}
