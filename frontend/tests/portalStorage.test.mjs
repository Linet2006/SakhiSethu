import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STORAGE_KEY,
  clearPortalState,
  loadPortalState,
  parseStoredPortalState,
  savePortalState,
  serializePortalState,
  upsertOrderRecord,
} from '../src/buyer/utils/portalStorage.js';
import { INITIAL_BUYERS } from '../src/buyer/data/mockDatabase.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

test('Multi-order upsertOrderRecord preserves existing orders while adding and updating', () => {
  const ord1 = { id: 'ord-1', order_code: 'ORD-105', status: 'SETTLED', title: 'Millet Hampers' };
  const ord2 = { id: 'ord-2', order_code: 'ORD-106', status: 'IN_PRODUCTION', title: 'Cotton Uniforms' };
  const ord3 = { id: 'ord-3', order_code: 'ORD-107', status: 'OPEN_FOR_MATCH', title: 'Festive Terracotta' };

  let orders = upsertOrderRecord([], ord1);
  orders = upsertOrderRecord(orders, ord2);
  orders = upsertOrderRecord(orders, ord3);

  assert.equal(orders.length, 3);
  assert.deepEqual(
    orders.map((o) => o.order_code),
    ['ORD-107', 'ORD-106', 'ORD-105']
  );

  // Update ORD-106 status without disturbing ORD-105 or ORD-107
  orders = upsertOrderRecord(orders, { ...ord2, status: 'DISPATCHED' });
  assert.equal(orders.length, 3);
  assert.equal(orders.find((o) => o.id === 'ord-2').status, 'DISPATCHED');
  assert.equal(orders.find((o) => o.id === 'ord-1').status, 'SETTLED');
  assert.equal(orders.find((o) => o.id === 'ord-3').status, 'OPEN_FOR_MATCH');
});

test('Storage serialization & hydration preserves multi-order session and strips expired blob URLs', () => {
  const editedBuyer = {
    ...INITIAL_BUYERS[0],
    contact_name: 'Ananya Borah (Updated)',
    billing_address: {
      street: '101 Zoo Road Corporate Park',
      city: 'Guwahati',
      district: 'Kamrup',
      state: 'Assam',
      pincode: '781005',
    },
  };

  const stateToSave = {
    buyers: [editedBuyer, INITIAL_BUYERS[1]],
    currentBuyerId: editedBuyer.id,
    activeStep: 3,
    orderCounter: 108,
    orders: [
      { id: 'ord-1', order_code: 'ORD-105', buyer_id: editedBuyer.id, status: 'SETTLED', title: 'Pitha Hampers' },
      { id: 'ord-2', order_code: 'ORD-106', buyer_id: editedBuyer.id, status: 'OPEN_FOR_MATCH', title: 'Silk Stole Batch' },
    ],
    activeOrderId: 'ord-2',
    isDraftingNewOrder: false,
    mediaAttachments: [
      { id: 'att-blob', kind: 'image', name: 'temp-swatch.png', previewUrl: 'blob:http://localhost:5173/abc-123' },
      { id: 'att-clean', kind: 'image', name: 'saved-swatch.png', previewUrl: 'https://cdn.sakhisetu.in/specs/ORD-106/saved-swatch.png' },
    ],
    orderSpecsById: {
      'ord-2': {
        description: 'Pure silk border finish',
        reference_media_urls: [
          'blob:http://localhost:5173/leaked-blob',
          'https://cdn.sakhisetu.in/specs/ORD-106/saved-swatch.png',
        ],
      },
    },
  };

  const memoryStorage = createMemoryStorage();
  const ok = savePortalState(stateToSave, memoryStorage);
  assert.equal(ok, true);

  const hydrated = loadPortalState(INITIAL_BUYERS, memoryStorage);
  assert.ok(hydrated);
  assert.equal(hydrated.currentBuyerId, editedBuyer.id);
  assert.equal(hydrated.activeStep, 3);
  assert.equal(hydrated.orders.length, 2);
  assert.equal(hydrated.activeOrderId, 'ord-2');
  assert.equal(hydrated.buyers[0].contact_name, 'Ananya Borah (Updated)');
  assert.equal(hydrated.mediaAttachments.length, 1);
  assert.equal(hydrated.mediaAttachments[0].id, 'att-clean');
  assert.deepEqual(hydrated.orderSpecsById['ord-2'].reference_media_urls, [
    'https://cdn.sakhisetu.in/specs/ORD-106/saved-swatch.png',
  ]);

  clearPortalState(memoryStorage);
  assert.equal(memoryStorage.getItem(STORAGE_KEY), null);
});

test('parseStoredPortalState recovers gracefully from corrupted JSON and mismatched versions', () => {
  assert.equal(parseStoredPortalState('{broken-json', INITIAL_BUYERS), null);
  assert.equal(parseStoredPortalState('[]', INITIAL_BUYERS), null);
  assert.equal(
    parseStoredPortalState(JSON.stringify({ version: 99, currentBuyerId: INITIAL_BUYERS[0].id }), INITIAL_BUYERS),
    null
  );

  // Even if activeStep was 2 while orders is empty, hydration clamps activeStep safely back to 1
  const emptyOrdersPayload = serializePortalState({
    buyers: INITIAL_BUYERS,
    currentBuyerId: INITIAL_BUYERS[0].id,
    activeStep: 2,
    orders: [],
    activeOrderId: 'non-existent-id',
  });
  const parsed = parseStoredPortalState(emptyOrdersPayload, INITIAL_BUYERS);
  assert.ok(parsed);
  assert.equal(parsed.activeStep, 1);
  assert.equal(parsed.activeOrderId, null);
});
