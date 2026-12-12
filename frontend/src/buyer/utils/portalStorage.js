export const STORAGE_KEY = 'sakhisetu_buyer_portal_v2';
export const STORAGE_VERSION = 2;

export function isBlobUrl(value) {
  return typeof value === 'string' && value.trim().toLowerCase().startsWith('blob:');
}

export function sanitizeMediaAttachments(attachments) {
  if (!Array.isArray(attachments)) return [];
  return attachments
    .filter((item) => item && typeof item === 'object')
    .filter((item) => !isBlobUrl(item.previewUrl) && !isBlobUrl(item.url) && !isBlobUrl(item.storageUrl))
    .map((item) => ({
      id: item.id,
      kind: item.kind,
      name: item.name,
      sizeBytes: item.sizeBytes,
      durationSec: item.durationSec ?? null,
      storageUrl: item.storageUrl || null,
      previewUrl: item.previewUrl || null,
      mimeType: item.mimeType || '',
    }));
}

export function sanitizeSpecsForStorage(specs) {
  if (!specs || typeof specs !== 'object') return null;
  const cleanUrls = Array.isArray(specs.reference_media_urls)
    ? specs.reference_media_urls.filter((url) => typeof url === 'string' && !isBlobUrl(url))
    : [];
  return {
    ...specs,
    reference_media_urls: cleanUrls,
  };
}

export function upsertOrderRecord(orders = [], nextOrder) {
  if (!nextOrder || !nextOrder.id) return Array.isArray(orders) ? orders : [];
  const list = Array.isArray(orders) ? orders : [];
  const existingIndex = list.findIndex((order) => order?.id === nextOrder.id);
  if (existingIndex === -1) {
    return [nextOrder, ...list];
  }
  return list.map((order, idx) => (idx === existingIndex ? nextOrder : order));
}

function sanitizeSpecsMap(specsById) {
  if (!specsById || typeof specsById !== 'object' || Array.isArray(specsById)) return {};
  const result = {};
  for (const [orderId, spec] of Object.entries(specsById)) {
    result[orderId] = sanitizeSpecsForStorage(spec);
  }
  return result;
}

export function serializePortalState(state = {}) {
  const payload = {
    version: STORAGE_VERSION,
    savedAt: new Date().toISOString(),
    buyers: Array.isArray(state.buyers) ? state.buyers : [],
    currentBuyerId: state.currentBuyerId || null,
    activeStep: [1, 2, 3].includes(state.activeStep) ? state.activeStep : 1,
    orderCounter: typeof state.orderCounter === 'number' ? state.orderCounter : 105,
    orders: Array.isArray(state.orders) ? state.orders : [],
    activeOrderId: state.activeOrderId || null,
    isDraftingNewOrder: Boolean(state.isDraftingNewOrder),
    draftOrder: state.draftOrder || null,
    draftSpecs: sanitizeSpecsForStorage(state.draftSpecs),
    mediaAttachments: sanitizeMediaAttachments(state.mediaAttachments),
    orderInputsById: state.orderInputsById && typeof state.orderInputsById === 'object' ? state.orderInputsById : {},
    deliveryGeosById: state.deliveryGeosById && typeof state.deliveryGeosById === 'object' ? state.deliveryGeosById : {},
    orderSpecsById: sanitizeSpecsMap(state.orderSpecsById),
    aiBaselinePrefsById:
      state.aiBaselinePrefsById && typeof state.aiBaselinePrefsById === 'object' ? state.aiBaselinePrefsById : {},
    activePrefsById: state.activePrefsById && typeof state.activePrefsById === 'object' ? state.activePrefsById : {},
    isOverriddenById: state.isOverriddenById && typeof state.isOverriddenById === 'object' ? state.isOverriddenById : {},
    buyerActionsById: state.buyerActionsById && typeof state.buyerActionsById === 'object' ? state.buyerActionsById : {},
    requestedQuotes: Array.isArray(state.requestedQuotes) ? state.requestedQuotes : [],
    orderSamples: Array.isArray(state.orderSamples) ? state.orderSamples : [],
    escrowTransactions: Array.isArray(state.escrowTransactions) ? state.escrowTransactions : [],
    orderDeliveries: Array.isArray(state.orderDeliveries) ? state.orderDeliveries : [],
  };
  return JSON.stringify(payload);
}

export function parseStoredPortalState(rawJson, fallbackBuyers = []) {
  if (!rawJson || typeof rawJson !== 'string') return null;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (parsed.version !== STORAGE_VERSION) return null;

    const buyers = Array.isArray(parsed.buyers) && parsed.buyers.length > 0 ? parsed.buyers : fallbackBuyers;
    const validBuyerIds = new Set(buyers.map((b) => b?.id).filter(Boolean));
    const currentBuyerId =
      parsed.currentBuyerId && validBuyerIds.has(parsed.currentBuyerId) ? parsed.currentBuyerId : null;

    const orders = Array.isArray(parsed.orders)
      ? parsed.orders.filter((o) => o && typeof o === 'object' && o.id)
      : [];
    const validOrderIds = new Set(orders.map((o) => o.id));
    const activeOrderId =
      parsed.activeOrderId && validOrderIds.has(parsed.activeOrderId)
        ? parsed.activeOrderId
        : orders[0]?.id || null;

    let activeStep = [1, 2, 3].includes(parsed.activeStep) ? parsed.activeStep : 1;
    if (activeStep > 1 && !activeOrderId) {
      activeStep = 1;
    }

    return {
      version: STORAGE_VERSION,
      buyers,
      currentBuyerId,
      activeStep,
      orderCounter: typeof parsed.orderCounter === 'number' && parsed.orderCounter >= 100 ? parsed.orderCounter : 105,
      orders,
      activeOrderId,
      isDraftingNewOrder: Boolean(parsed.isDraftingNewOrder),
      draftOrder: parsed.draftOrder && typeof parsed.draftOrder === 'object' ? parsed.draftOrder : null,
      draftSpecs: sanitizeSpecsForStorage(parsed.draftSpecs),
      mediaAttachments: sanitizeMediaAttachments(parsed.mediaAttachments),
      orderInputsById:
        parsed.orderInputsById && typeof parsed.orderInputsById === 'object' && !Array.isArray(parsed.orderInputsById)
          ? parsed.orderInputsById
          : {},
      deliveryGeosById:
        parsed.deliveryGeosById && typeof parsed.deliveryGeosById === 'object' && !Array.isArray(parsed.deliveryGeosById)
          ? parsed.deliveryGeosById
          : {},
      orderSpecsById: sanitizeSpecsMap(parsed.orderSpecsById),
      aiBaselinePrefsById:
        parsed.aiBaselinePrefsById &&
        typeof parsed.aiBaselinePrefsById === 'object' &&
        !Array.isArray(parsed.aiBaselinePrefsById)
          ? parsed.aiBaselinePrefsById
          : {},
      activePrefsById:
        parsed.activePrefsById && typeof parsed.activePrefsById === 'object' && !Array.isArray(parsed.activePrefsById)
          ? parsed.activePrefsById
          : {},
      isOverriddenById:
        parsed.isOverriddenById && typeof parsed.isOverriddenById === 'object' && !Array.isArray(parsed.isOverriddenById)
          ? parsed.isOverriddenById
          : {},
      buyerActionsById:
        parsed.buyerActionsById && typeof parsed.buyerActionsById === 'object' && !Array.isArray(parsed.buyerActionsById)
          ? parsed.buyerActionsById
          : {},
      requestedQuotes: Array.isArray(parsed.requestedQuotes) ? parsed.requestedQuotes : [],
      orderSamples: Array.isArray(parsed.orderSamples) ? parsed.orderSamples : [],
      escrowTransactions: Array.isArray(parsed.escrowTransactions) ? parsed.escrowTransactions : [],
      orderDeliveries: Array.isArray(parsed.orderDeliveries) ? parsed.orderDeliveries : [],
    };
  } catch {
    return null;
  }
}

export function loadPortalState(fallbackBuyers = [], storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return parseStoredPortalState(raw, fallbackBuyers);
  } catch {
    return null;
  }
}

export function savePortalState(state, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    const serialized = serializePortalState(state);
    storage.setItem(STORAGE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export function clearPortalState(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage || typeof storage.removeItem !== 'function') return false;
  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
