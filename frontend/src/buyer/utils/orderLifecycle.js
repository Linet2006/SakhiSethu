/**
 * SakhiSetu End-to-End Order Lifecycle State Machine (Tables 7 to 10)
 * Pure functions aligned 100% with schema.sql (v2):
 * - Table 7: order_quotes (True-Cost breakdown + revision + acceptance)
 * - Table 8: order_samples (Pre-escrow multi-version sample approval gate)
 * - Table 9: buyer_escrow_transactions (KYC-gated idempotent RBI-partner escrow)
 * - Table 10: order_deliveries (Aggregated batch production, 10-point QC & final sign-off)
 */

export const BUYER_FACILITATION_FEE_PERCENT = 5.0;

function round2(val) {
  return Number((Number(val) || 0).toFixed(2));
}

function makeUuidFallback(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function calculateQuoteFinancials({
  material_cost_per_unit,
  labour_cost_per_unit,
  shg_margin_per_unit,
  quantity,
  buyer_fee_percent = BUYER_FACILITATION_FEE_PERCENT,
}) {
  const mat = round2(material_cost_per_unit);
  const lab = round2(labour_cost_per_unit);
  const mar = round2(shg_margin_per_unit);
  const unit_price = round2(mat + lab + mar);
  const qty = Math.max(1, Number(quantity) || 1);
  const order_value_amount = round2(unit_price * qty);
  const buyer_fee_amount = round2(order_value_amount * (buyer_fee_percent / 100));
  const total_buyer_payable = round2(order_value_amount + buyer_fee_amount);

  return {
    material_cost_per_unit: mat,
    labour_cost_per_unit: lab,
    shg_margin_per_unit: mar,
    unit_price,
    order_value_amount,
    buyer_fee_percent: round2(buyer_fee_percent),
    buyer_fee_amount,
    total_buyer_payable,
  };
}

export function createQuoteFromMatch({ order, shg, nowIso = new Date().toISOString() }) {
  const estMid = Math.round(
    ((shg.estimated_unit_price_band?.min || 150) + (shg.estimated_unit_price_band?.max || 220)) / 2
  );
  const material = Math.round(estMid * 0.56);
  const labour = Math.round(estMid * 0.3);
  const margin = Math.max(1, estMid - material - labour);

  const financials = calculateQuoteFinancials({
    material_cost_per_unit: material,
    labour_cost_per_unit: labour,
    shg_margin_per_unit: margin,
    quantity: order.quantity,
  });

  return {
    id: makeUuidFallback('qt'),
    order_id: order.id,
    order_code: order.order_code,
    shg_id: shg.shg_id,
    shg_name: shg.shg_name,
    block: shg.block || null,
    district: shg.district,
    state: shg.state,
    active_members: shg.active_members ?? null,
    quantity: order.quantity,
    ...financials,
    proposed_delivery_date: order.target_deadline,
    quote_status: 'SENT',
    buyer_notes: null,
    created_at: nowIso,
  };
}

export function requestQuoteRevision({ quotes, quoteId, buyerNotes }) {
  const cleanNote = String(buyerNotes || '').trim();
  return quotes.map((q) => {
    if (q.id !== quoteId) return q;
    if (q.quote_status !== 'SENT' && q.quote_status !== 'REVISED') return q;

    // Simulate realistic SHG counter-proposal: reduce SHG margin slightly while preserving artisan labour wages
    const adjustedMaterial =
      q.material_cost_per_unit > 25 ? round2(q.material_cost_per_unit * 0.97) : q.material_cost_per_unit;
    const adjustedMargin = Math.max(5, round2(q.shg_margin_per_unit * 0.9));
    const financials = calculateQuoteFinancials({
      material_cost_per_unit: adjustedMaterial,
      labour_cost_per_unit: q.labour_cost_per_unit,
      shg_margin_per_unit: adjustedMargin,
      quantity: q.quantity,
    });

    return {
      ...q,
      ...financials,
      quote_status: 'REVISED',
      buyer_notes: cleanNote
        ? `${cleanNote} — SHG revised material/margin (artisan labour ₹${q.labour_cost_per_unit}/unit preserved).`
        : `SHG revised quote (artisan labour ₹${q.labour_cost_per_unit}/unit preserved).`,
    };
  });
}

export function rejectQuote({ quotes, quoteId }) {
  return quotes.map((q) =>
    q.id === quoteId && (q.quote_status === 'SENT' || q.quote_status === 'REVISED')
      ? { ...q, quote_status: 'REJECTED' }
      : q
  );
}

export function acceptQuoteAndLockOrder({
  order,
  quotes,
  quoteId,
  samples = [],
  nowIso = new Date().toISOString(),
}) {
  const target = quotes.find((q) => q.id === quoteId);
  if (!target || (target.quote_status !== 'SENT' && target.quote_status !== 'REVISED')) {
    throw new Error('Only SENT or REVISED quotes can be accepted.');
  }

  const financials = calculateQuoteFinancials({
    material_cost_per_unit: target.material_cost_per_unit,
    labour_cost_per_unit: target.labour_cost_per_unit,
    shg_margin_per_unit: target.shg_margin_per_unit,
    quantity: order.quantity,
  });

  const updatedQuotes = quotes.map((q) => {
    if (q.order_id !== order.id) return q;
    if (q.id === quoteId) {
      return { ...q, ...financials, quote_status: 'ACCEPTED' };
    }
    if (q.quote_status === 'SENT' || q.quote_status === 'REVISED') {
      return { ...q, quote_status: 'EXPIRED' };
    }
    return q;
  });

  const updatedOrder = {
    ...order,
    assigned_shg_id: target.shg_id,
    agreed_unit_price: financials.unit_price,
    buyer_fee_percent: financials.buyer_fee_percent,
    buyer_fee_amount: financials.buyer_fee_amount,
    total_buyer_payable: financials.total_buyer_payable,
    status: order.sample_required ? 'SAMPLE_PENDING' : 'SHG_VOTING',
    updated_at: nowIso,
  };

  let updatedSamples = [...samples];
  if (order.sample_required) {
    const existingForOrder = updatedSamples.filter(
      (s) => s.order_id === order.id && s.shg_id === target.shg_id
    );
    const nextVersion = existingForOrder.length + 1;
    updatedSamples = [
      ...updatedSamples,
      {
        id: makeUuidFallback('smp'),
        order_id: order.id,
        shg_id: target.shg_id,
        version_number: nextVersion,
        sample_media_urls: [],
        courier_tracking_id: null,
        status: 'REQUESTED',
        buyer_feedback: null,
        reviewed_at: null,
        created_at: nowIso,
      },
    ];
  }

  return {
    order: updatedOrder,
    quotes: updatedQuotes,
    samples: updatedSamples,
  };
}

export function simulateSampleDispatch({
  order,
  samples,
  sampleId,
  nowIso = new Date().toISOString(),
}) {
  const updatedSamples = samples.map((s) => {
    if (s.id !== sampleId || s.status !== 'REQUESTED') return s;
    const vTag = `v${s.version_number}`;
    return {
      ...s,
      status: 'DISPATCHED',
      courier_tracking_id: `INDPOST-${order.order_code}-${vTag.toUpperCase()}`,
      sample_media_urls: [
        `https://cdn.sakhisetu.in/samples/${order.order_code}-${vTag}-front.jpg`,
        `https://cdn.sakhisetu.in/samples/${order.order_code}-${vTag}-finish.jpg`,
      ],
      created_at: s.created_at || nowIso,
    };
  });
  return { order, samples: updatedSamples };
}

export function approveSample({
  order,
  samples,
  sampleId,
  buyerFeedback = null,
  nowIso = new Date().toISOString(),
}) {
  const target = samples.find((s) => s.id === sampleId);
  if (!target || target.status !== 'DISPATCHED') {
    throw new Error('Sample must be DISPATCHED before approval.');
  }

  const updatedSamples = samples.map((s) =>
    s.id === sampleId
      ? {
          ...s,
          status: 'APPROVED',
          buyer_feedback: buyerFeedback ? String(buyerFeedback).trim() : s.buyer_feedback,
          reviewed_at: nowIso,
        }
      : s
  );

  // Enforces Schema v2 sequence: SAMPLE_APPROVED -> SHG_VOTING
  const updatedOrder = {
    ...order,
    status: 'SHG_VOTING',
    updated_at: nowIso,
  };

  return { order: updatedOrder, samples: updatedSamples };
}

export function requestSampleRevision({
  order,
  samples,
  sampleId,
  buyerFeedback,
  nowIso = new Date().toISOString(),
}) {
  const cleanFeedback = String(buyerFeedback || '').trim();
  if (!cleanFeedback) {
    throw new Error('Feedback is required when requesting a sample revision.');
  }
  const target = samples.find((s) => s.id === sampleId);
  if (!target || target.status !== 'DISPATCHED') {
    throw new Error('Only a DISPATCHED sample can be sent back for revision.');
  }

  const updatedSamples = [
    ...samples.map((s) =>
      s.id === sampleId
        ? {
            ...s,
            status: 'REVISION_NEEDED',
            buyer_feedback: cleanFeedback,
            reviewed_at: nowIso,
          }
        : s
    ),
    {
      id: makeUuidFallback('smp'),
      order_id: order.id,
      shg_id: target.shg_id,
      version_number: target.version_number + 1,
      sample_media_urls: [],
      courier_tracking_id: null,
      status: 'REQUESTED',
      buyer_feedback: null,
      reviewed_at: null,
      created_at: nowIso,
    },
  ];

  const updatedOrder = {
    ...order,
    status: 'SAMPLE_PENDING',
    updated_at: nowIso,
  };

  return { order: updatedOrder, samples: updatedSamples };
}

export function rejectSample({
  order,
  samples,
  sampleId,
  buyerFeedback = null,
  nowIso = new Date().toISOString(),
}) {
  const target = samples.find((s) => s.id === sampleId);
  if (!target || target.status !== 'DISPATCHED') {
    throw new Error('Only a DISPATCHED sample can be rejected.');
  }

  const updatedSamples = samples.map((s) =>
    s.id === sampleId
      ? {
          ...s,
          status: 'REJECTED',
          buyer_feedback: buyerFeedback ? String(buyerFeedback).trim() : 'Sample rejected by buyer.',
          reviewed_at: nowIso,
        }
      : s
  );

  // Release order back to OPEN_FOR_MATCH so buyer can select another SHG in Step 2
  const updatedOrder = {
    ...order,
    assigned_shg_id: null,
    agreed_unit_price: null,
    buyer_fee_amount: null,
    total_buyer_payable: null,
    status: 'OPEN_FOR_MATCH',
    updated_at: nowIso,
  };

  return { order: updatedOrder, samples: updatedSamples };
}

export function approveShgMajorityVote({ order, nowIso = new Date().toISOString() }) {
  if (order.status !== 'SHG_VOTING') {
    throw new Error('Order must be in SHG_VOTING status for majority approval.');
  }
  return {
    ...order,
    status: 'ESCROW_PENDING',
    updated_at: nowIso,
  };
}

export function buildEscrowIdempotencyKey({ orderCode, shgId }) {
  const shortShg = String(shgId || 'shg').slice(0, 8);
  return `escrow-${orderCode}-${shortShg}`;
}

export function lockEscrowFunds({
  order,
  buyer,
  existingTransactions = [],
  paymentPartner = 'RBI-Authorised Escrow Partner',
  nowIso = new Date().toISOString(),
}) {
  if (!buyer || buyer.kyc_status !== 'VERIFIED') {
    throw new Error('KYC verification is required before locking funds in escrow.');
  }

  const idempotencyKey = buildEscrowIdempotencyKey({
    orderCode: order.order_code,
    shgId: order.assigned_shg_id,
  });

  // Idempotency guard: never create duplicate rows for the same idempotency_key
  const existingTx = existingTransactions.find((tx) => tx.idempotency_key === idempotencyKey);
  if (existingTx) {
    return {
      order: order.status === 'ESCROW_PENDING' ? { ...order, status: 'IN_PRODUCTION', updated_at: nowIso } : order,
      escrowTransactions: existingTransactions,
      transaction: existingTx,
      duplicatePrevented: true,
    };
  }

  if (order.status !== 'ESCROW_PENDING') {
    throw new Error('Order must be in ESCROW_PENDING status to lock funds.');
  }

  const orderValueAmount = round2((order.agreed_unit_price || 0) * order.quantity);
  const facilitationFeeAmount = round2(order.buyer_fee_amount ?? orderValueAmount * 0.05);
  const totalLockedAmount = round2(order.total_buyer_payable ?? orderValueAmount + facilitationFeeAmount);

  const newTx = {
    id: makeUuidFallback('esc'),
    order_id: order.id,
    buyer_id: buyer.id,
    idempotency_key: idempotencyKey,
    payment_partner: paymentPartner,
    partner_escrow_ref: `RBI-ESC-${order.order_code}-${Date.now().toString().slice(-6)}`,
    order_value_amount: orderValueAmount,
    facilitation_fee_amount: facilitationFeeAmount,
    total_locked_amount: totalLockedAmount,
    escrow_status: 'FUNDED',
    funded_at: nowIso,
    settled_at: null,
    created_at: nowIso,
  };

  const updatedOrder = {
    ...order,
    status: 'IN_PRODUCTION',
    updated_at: nowIso,
  };

  return {
    order: updatedOrder,
    escrowTransactions: [newTx, ...existingTransactions],
    transaction: newTx,
    duplicatePrevented: false,
  };
}

export function advanceToQualityGate({
  order,
  deliveries = [],
  nowIso = new Date().toISOString(),
}) {
  if (order.status !== 'IN_PRODUCTION') {
    throw new Error('Order must be IN_PRODUCTION to advance to 10-point QC.');
  }
  const existing = deliveries.find((d) => d.order_id === order.id);
  const qcRecord = existing
    ? {
        ...existing,
        qc_report_id: existing.qc_report_id || makeUuidFallback('qc'),
        qc_passed_units: order.quantity,
      }
    : {
        id: makeUuidFallback('del'),
        order_id: order.id,
        qc_report_id: makeUuidFallback('qc'),
        qc_passed_units: order.quantity,
        dispatched_units: 0,
        logistics_partner: null,
        tracking_number: null,
        dispatched_at: null,
        delivered_at: null,
        accepted_units: null,
        signed_slip_url: null,
        buyer_signoff_status: 'PENDING',
        buyer_remarks: null,
      };

  const updatedDeliveries = existing
    ? deliveries.map((d) => (d.order_id === order.id ? qcRecord : d))
    : [qcRecord, ...deliveries];

  return {
    order: { ...order, status: 'QUALITY_GATE', updated_at: nowIso },
    deliveries: updatedDeliveries,
  };
}

export function dispatchOrder({
  order,
  deliveries = [],
  logisticsPartner = 'India Post Business Parcel',
  nowIso = new Date().toISOString(),
}) {
  if (order.status !== 'QUALITY_GATE') {
    throw new Error('Order must complete QUALITY_GATE before dispatch.');
  }
  const existing = deliveries.find((d) => d.order_id === order.id);
  const qcUnits = existing?.qc_passed_units || order.quantity;
  const updatedRecord = {
    ...(existing || {
      id: makeUuidFallback('del'),
      order_id: order.id,
      qc_report_id: makeUuidFallback('qc'),
      qc_passed_units: qcUnits,
      delivered_at: null,
      accepted_units: null,
      signed_slip_url: null,
      buyer_signoff_status: 'PENDING',
      buyer_remarks: null,
    }),
    dispatched_units: qcUnits,
    logistics_partner: logisticsPartner,
    tracking_number: `TRK-${order.order_code}-8421`,
    dispatched_at: nowIso,
  };

  const updatedDeliveries = existing
    ? deliveries.map((d) => (d.order_id === order.id ? updatedRecord : d))
    : [updatedRecord, ...deliveries];

  return {
    order: { ...order, status: 'DISPATCHED', updated_at: nowIso },
    deliveries: updatedDeliveries,
  };
}

export function markOrderDelivered({
  order,
  deliveries = [],
  nowIso = new Date().toISOString(),
}) {
  if (order.status !== 'DISPATCHED') {
    throw new Error('Order must be DISPATCHED before marking delivered.');
  }
  const updatedDeliveries = deliveries.map((d) =>
    d.order_id === order.id
      ? {
          ...d,
          delivered_at: nowIso,
          accepted_units: d.accepted_units ?? d.dispatched_units,
        }
      : d
  );

  return {
    order: { ...order, status: 'DELIVERED', updated_at: nowIso },
    deliveries: updatedDeliveries,
  };
}

export function submitDeliverySignOff({
  order,
  deliveries = [],
  escrowTransactions = [],
  action,
  acceptedUnits,
  buyerRemarks = null,
  nowIso = new Date().toISOString(),
}) {
  if (order.status !== 'DELIVERED') {
    throw new Error('Order must be DELIVERED before final buyer sign-off.');
  }
  const delivery = deliveries.find((d) => d.order_id === order.id);
  if (!delivery) {
    throw new Error('Delivery record not found for this order.');
  }

  const signedSlipUrl = `https://cdn.sakhisetu.in/slips/${order.order_code}-signed-delivery.pdf`;
  const cleanRemarks = buyerRemarks ? String(buyerRemarks).trim() : null;

  if (action === 'ACCEPT') {
    const finalAccepted = Number(
      acceptedUnits != null && acceptedUnits !== '' ? acceptedUnits : delivery.dispatched_units
    );
    const updatedDeliveries = deliveries.map((d) =>
      d.order_id === order.id
        ? {
            ...d,
            accepted_units: finalAccepted,
            signed_slip_url: signedSlipUrl,
            buyer_signoff_status: 'ACCEPTED',
            buyer_remarks: cleanRemarks,
          }
        : d
    );

    // RELEASE_TRIGGERED -> SETTLED
    const updatedEscrow = escrowTransactions.map((tx) =>
      tx.order_id === order.id
        ? {
            ...tx,
            escrow_status: 'SETTLED',
            settled_at: nowIso,
          }
        : tx
    );

    return {
      order: { ...order, status: 'SETTLED', updated_at: nowIso },
      deliveries: updatedDeliveries,
      escrowTransactions: updatedEscrow,
    };
  }

  if (action === 'PARTIAL_DISPUTE') {
    const defaultDisputedAccepted = Math.max(0, (delivery.dispatched_units || order.quantity) - 10);
    const finalAccepted = Number(
      acceptedUnits != null && acceptedUnits !== '' ? acceptedUnits : defaultDisputedAccepted
    );
    const updatedDeliveries = deliveries.map((d) =>
      d.order_id === order.id
        ? {
            ...d,
            accepted_units: finalAccepted,
            signed_slip_url: signedSlipUrl,
            buyer_signoff_status: 'PARTIAL_DISPUTE',
            buyer_remarks: cleanRemarks || 'Partial unit discrepancy flagged on delivery inspection.',
          }
        : d
    );

    const updatedEscrow = escrowTransactions.map((tx) =>
      tx.order_id === order.id
        ? {
            ...tx,
            escrow_status: 'DISPUTED',
          }
        : tx
    );

    return {
      order: { ...order, status: 'DISPUTED', updated_at: nowIso },
      deliveries: updatedDeliveries,
      escrowTransactions: updatedEscrow,
    };
  }

  throw new Error('Unsupported delivery sign-off action.');
}
