import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateQuoteFinancials,
  createQuoteFromMatch,
  requestQuoteRevision,
  acceptQuoteAndLockOrder,
  simulateSampleDispatch,
  requestSampleRevision,
  approveSample,
  rejectSample,
  approveShgMajorityVote,
  lockEscrowFunds,
  advanceToQualityGate,
  dispatchOrder,
  markOrderDelivered,
  submitDeliverySignOff,
} from '../src/buyer/utils/orderLifecycle.js';
import { formatShgDisplayName } from '../src/buyer/data/mockDatabase.js';

function makeSampleOrder(overrides = {}) {
  return {
    id: 'ord-001',
    order_code: 'ORD-201',
    buyer_id: 'b-001',
    assigned_shg_id: null,
    title: 'Assam Millet Pitha & Roasted Snack Corporate Hampers',
    category: 'FOOD',
    quantity: 800,
    target_deadline: '2026-12-28',
    sample_required: true,
    agreed_unit_price: null,
    buyer_fee_percent: 5.0,
    buyer_fee_amount: null,
    total_buyer_payable: null,
    status: 'QUOTED',
    created_at: '2026-12-08T00:00:00Z',
    updated_at: '2026-12-08T00:00:00Z',
    ...overrides,
  };
}

function makeShg(id, name, band = { min: 100, max: 140 }) {
  return {
    shg_id: id,
    shg_name: name,
    block: 'Sualkuchi',
    district: 'Kamrup',
    state: 'Assam',
    active_members: 11,
    estimated_unit_price_band: band,
  };
}

test('formatShgDisplayName cleans prefixes and normalizes SHG/CLF/VO/ASG acronyms', () => {
  assert.equal(formatShgDisplayName('Mr/Ms Asha Shg'), 'Asha SHG');
  assert.equal(formatShgDisplayName('M/S Makadhuj Jaan-Juri Mahila Asg'), 'Makadhuj Jaan-Juri Mahila ASG');
  assert.equal(formatShgDisplayName('Sukanya Clf'), 'Sukanya CLF');
  assert.equal(formatShgDisplayName('Maauri Vo'), 'Maauri VO');
});

test('Quote acceptance accurately calculates unit_price, 5% buyer_fee_amount, total_buyer_payable, locks bulk_orders, and expires competing quotes', () => {
  const order = makeSampleOrder({ quantity: 800 });
  const shg1 = makeShg('shg-1', 'Basanti SHG', { min: 100, max: 140 }); // mid 120
  const shg2 = makeShg('shg-2', 'Sauji SHG', { min: 120, max: 160 }); // mid 140

  const q1 = createQuoteFromMatch({ order, shg: shg1 });
  const q2 = createQuoteFromMatch({ order, shg: shg2 });
  assert.equal(q1.unit_price, 120);
  assert.equal(q1.order_value_amount, 96000);
  assert.equal(q1.buyer_fee_amount, 4800);
  assert.equal(q1.total_buyer_payable, 100800);

  // Test revision before acceptance
  const revisedQuotes = requestQuoteRevision({
    quotes: [q1, q2],
    quoteId: q1.id,
    buyerNotes: 'Please optimize margin slightly',
  });
  const revQ1 = revisedQuotes.find((q) => q.id === q1.id);
  assert.equal(revQ1.quote_status, 'REVISED');
  assert.ok(revQ1.unit_price <= q1.unit_price);

  const expectedFin = calculateQuoteFinancials({
    material_cost_per_unit: revQ1.material_cost_per_unit,
    labour_cost_per_unit: revQ1.labour_cost_per_unit,
    shg_margin_per_unit: revQ1.shg_margin_per_unit,
    quantity: order.quantity,
  });

  const accepted = acceptQuoteAndLockOrder({
    order,
    quotes: revisedQuotes,
    quoteId: q1.id,
  });

  assert.equal(accepted.order.assigned_shg_id, 'shg-1');
  assert.equal(accepted.order.agreed_unit_price, expectedFin.unit_price);
  assert.equal(accepted.order.buyer_fee_percent, 5.0);
  assert.equal(accepted.order.buyer_fee_amount, expectedFin.buyer_fee_amount);
  assert.equal(accepted.order.total_buyer_payable, expectedFin.total_buyer_payable);
  assert.equal(accepted.order.status, 'SAMPLE_PENDING');

  const finalQ1 = accepted.quotes.find((q) => q.id === q1.id);
  const finalQ2 = accepted.quotes.find((q) => q.id === q2.id);
  assert.equal(finalQ1.quote_status, 'ACCEPTED');
  assert.equal(finalQ2.quote_status, 'EXPIRED');
  assert.equal(accepted.samples.length, 1);
  assert.equal(accepted.samples[0].version_number, 1);
  assert.equal(accepted.samples[0].status, 'REQUESTED');
});

test('Sample revision increments version_number and preserves feedback, while sample approval unlocks SHG_VOTING', () => {
  const order = makeSampleOrder({ quantity: 500 });
  const shg = makeShg('shg-1', 'Basanti SHG');
  const q1 = createQuoteFromMatch({ order, shg });

  let state = acceptQuoteAndLockOrder({ order, quotes: [q1], quoteId: q1.id });
  const v1Id = state.samples[0].id;

  // Dispatch v1
  state = simulateSampleDispatch({ order: state.order, samples: state.samples, sampleId: v1Id });
  assert.equal(state.samples[0].status, 'DISPATCHED');
  assert.ok(state.samples[0].courier_tracking_id.includes('ORD-201'));

  // Request revision on v1 -> creates v2 REQUESTED
  state = requestSampleRevision({
    order: state.order,
    samples: state.samples,
    sampleId: v1Id,
    buyerFeedback: 'Use thicker kraft pouch seal.',
  });
  assert.equal(state.samples.length, 2);
  assert.equal(state.samples[0].status, 'REVISION_NEEDED');
  assert.equal(state.samples[0].buyer_feedback, 'Use thicker kraft pouch seal.');
  assert.equal(state.samples[1].version_number, 2);
  assert.equal(state.samples[1].status, 'REQUESTED');
  assert.equal(state.order.status, 'SAMPLE_PENDING');

  // Dispatch and approve v2 -> advances order to SHG_VOTING
  const v2Id = state.samples[1].id;
  state = simulateSampleDispatch({ order: state.order, samples: state.samples, sampleId: v2Id });
  state = approveSample({ order: state.order, samples: state.samples, sampleId: v2Id });
  assert.equal(state.samples[1].status, 'APPROVED');
  assert.ok(state.samples[1].reviewed_at);
  assert.equal(state.order.status, 'SHG_VOTING');

  // Also test rejectSample resets a dispatched order back to OPEN_FOR_MATCH
  let rejState = acceptQuoteAndLockOrder({ order, quotes: [q1], quoteId: q1.id });
  rejState = simulateSampleDispatch({
    order: rejState.order,
    samples: rejState.samples,
    sampleId: rejState.samples[0].id,
  });
  rejState = rejectSample({
    order: rejState.order,
    samples: rejState.samples,
    sampleId: rejState.samples[0].id,
  });
  assert.equal(rejState.samples[0].status, 'REJECTED');
  assert.equal(rejState.order.status, 'OPEN_FOR_MATCH');
  assert.equal(rejState.order.assigned_shg_id, null);
});

test('Escrow locking enforces VERIFIED KYC and idempotency_key (rejects PENDING KYC and prevents duplicate transactions)', () => {
  const order = makeSampleOrder({ sample_required: false });
  const shg = makeShg('shg-99', 'Kamrup Textile SHG', { min: 200, max: 200 });
  const q = createQuoteFromMatch({ order, shg });

  const accepted = acceptQuoteAndLockOrder({ order, quotes: [q], quoteId: q.id });
  assert.equal(accepted.order.status, 'SHG_VOTING');

  const votedOrder = approveShgMajorityVote({ order: accepted.order });
  assert.equal(votedOrder.status, 'ESCROW_PENDING');

  const pendingBuyer = { id: 'b-pending', kyc_status: 'PENDING' };
  assert.throws(
    () =>
      lockEscrowFunds({
        order: votedOrder,
        buyer: pendingBuyer,
        existingTransactions: [],
      }),
    /KYC verification is required/
  );

  const verifiedBuyer = { id: 'b-verified', kyc_status: 'VERIFIED' };
  const firstLock = lockEscrowFunds({
    order: votedOrder,
    buyer: verifiedBuyer,
    existingTransactions: [],
  });
  assert.equal(firstLock.duplicatePrevented, false);
  assert.equal(firstLock.escrowTransactions.length, 1);
  assert.equal(firstLock.transaction.escrow_status, 'FUNDED');
  assert.equal(firstLock.order.status, 'IN_PRODUCTION');

  // Re-invoking with the same idempotency_key must not create a duplicate row
  const secondLock = lockEscrowFunds({
    order: votedOrder,
    buyer: verifiedBuyer,
    existingTransactions: firstLock.escrowTransactions,
  });
  assert.equal(secondLock.duplicatePrevented, true);
  assert.equal(secondLock.escrowTransactions.length, 1);
});

test('Delivery acceptance transitions order_deliveries to ACCEPTED and settles escrow (SETTLED), while PARTIAL_DISPUTE moves escrow and order to DISPUTED', () => {
  const order = makeSampleOrder({ sample_required: false, quantity: 400 });
  const shg = makeShg('shg-10', 'Hajo Craft SHG', { min: 250, max: 250 });
  const q = createQuoteFromMatch({ order, shg });
  const verifiedBuyer = { id: 'b-verified', kyc_status: 'VERIFIED' };

  const accepted = acceptQuoteAndLockOrder({ order, quotes: [q], quoteId: q.id });
  const voted = approveShgMajorityVote({ order: accepted.order });
  const funded = lockEscrowFunds({ order: voted, buyer: verifiedBuyer, existingTransactions: [] });
  const qced = advanceToQualityGate({ order: funded.order, deliveries: [] });
  const dispatched = dispatchOrder({ order: qced.order, deliveries: qced.deliveries });
  const delivered = markOrderDelivered({ order: dispatched.order, deliveries: dispatched.deliveries });

  assert.equal(delivered.order.status, 'DELIVERED');

  // Path 1: Accept delivery -> SETTLED
  const settled = submitDeliverySignOff({
    order: delivered.order,
    deliveries: delivered.deliveries,
    escrowTransactions: funded.escrowTransactions,
    action: 'ACCEPT',
    acceptedUnits: 400,
    buyerRemarks: 'All 400 units verified.',
  });
  assert.equal(settled.deliveries[0].buyer_signoff_status, 'ACCEPTED');
  assert.equal(settled.deliveries[0].accepted_units, 400);
  assert.ok(settled.deliveries[0].signed_slip_url.includes('ORD-201-signed-delivery.pdf'));
  assert.equal(settled.escrowTransactions[0].escrow_status, 'SETTLED');
  assert.ok(settled.escrowTransactions[0].settled_at);
  assert.equal(settled.order.status, 'SETTLED');

  // Path 2: Partial dispute -> DISPUTED
  const disputed = submitDeliverySignOff({
    order: delivered.order,
    deliveries: delivered.deliveries,
    escrowTransactions: funded.escrowTransactions,
    action: 'PARTIAL_DISPUTE',
    acceptedUnits: 385,
    buyerRemarks: '15 units damaged in transit.',
  });
  assert.equal(disputed.deliveries[0].buyer_signoff_status, 'PARTIAL_DISPUTE');
  assert.equal(disputed.deliveries[0].accepted_units, 385);
  assert.equal(disputed.escrowTransactions[0].escrow_status, 'DISPUTED');
  assert.equal(disputed.order.status, 'DISPUTED');
});
