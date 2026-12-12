import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = 'sakhisetu-e2e-fallback-jwt-secret';
}

const app = require('../src/server.js');
const db = require('../src/config/db.js');
const { DEMO_PASSWORD } = require('../src/db/seed.js');

const FORBIDDEN_BUYER_KEY_PATTERN =
    /(bank|ifsc|account_no|account_number|acct|phone|mobile|aadhaar|pan_no|member_name|password_hash|billing_address|work_sharing|shared_out_deduction)/i;

function assertNoSensitiveBuyerLeak(obj, currentPath = 'root') {
    if (Array.isArray(obj)) {
        obj.forEach((item, idx) => assertNoSensitiveBuyerLeak(item, `${currentPath}[${idx}]`));
        return;
    }
    if (obj && typeof obj === 'object') {
        for (const [key, val] of Object.entries(obj)) {
            assert.equal(
                FORBIDDEN_BUYER_KEY_PATTERN.test(key),
                false,
                `Found forbidden sensitive key "${key}" at ${currentPath}`
            );
            assertNoSensitiveBuyerLeak(val, `${currentPath}.${key}`);
        }
        return;
    }
    if (typeof obj === 'string') {
        assert.equal(
            /^\+91\d{10}$/.test(obj),
            false,
            `Found phone-like string "${obj}" at ${currentPath}`
        );
    }
}

async function apiJson(baseUrl, urlPath, { method = 'GET', token = null, body = null } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body != null ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = { raw: text };
    }
    return { status: res.status, json };
}

async function openSseCollector(url) {
    const controller = new AbortController();
    const events = [];
    const res = await fetch(url, { signal: controller.signal });
    assert.equal(res.status, 200, `Expected SSE 200 for ${url}, got ${res.status}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const pump = (async () => {
        try {
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const frames = buffer.split('\n\n');
                buffer = frames.pop() || '';
                for (const frame of frames) {
                    const lines = frame.split('\n');
                    let eventName = 'message';
                    let dataLine = '';
                    for (const line of lines) {
                        if (line.startsWith('event:')) eventName = line.slice(6).trim();
                        if (line.startsWith('data:')) dataLine += line.slice(5).trim();
                    }
                    if (dataLine) {
                        try {
                            events.push({ event: eventName, data: JSON.parse(dataLine) });
                        } catch {
                            events.push({ event: eventName, data: dataLine });
                        }
                    }
                }
            }
        } catch (err) {
            if (err?.name !== 'AbortError') throw err;
        }
    })();

    return {
        events,
        async waitForEvent(name, timeoutMs = 4000) {
            const started = Date.now();
            while (Date.now() - started < timeoutMs) {
                const found = events.find((e) => e.event === name);
                if (found) return found;
                await new Promise((r) => setTimeout(r, 40));
            }
            throw new Error(`Timed out waiting for SSE event "${name}". Received: ${events.map((e) => e.event).join(', ')}`);
        },
        async close() {
            controller.abort();
            try {
                await reader.cancel();
            } catch {
                // Ignore reader cancellation
            }
            await pump;
        },
    };
}

let server = null;
let baseUrl = '';
const createdOrderIds = [];

before(async () => {
    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
});

after(async () => {
    for (const orderId of createdOrderIds) {
        try {
            await db.query('DELETE FROM buyer_escrow_transactions WHERE order_id = $1::uuid', [orderId]);
            await db.query('DELETE FROM bulk_orders WHERE id = $1::uuid', [orderId]);
        } catch (err) {
            console.error('[E2E Cleanup Error]', err.message);
        }
    }
    if (server) {
        await new Promise((resolve) => server.close(resolve));
    }
    await db.pool.end();
});

test('End-to-End Buyer <-> Leader <-> SSE flow against live Supabase PostgreSQL', async () => {
    // -------------------------------------------------------------------------
    // 1. Buyer OTP Login (BYR-101 Ananya Borah) -> JWT Issued
    // -------------------------------------------------------------------------
    const otpReq = await apiJson(baseUrl, '/api/buyer/auth/request-otp', {
        method: 'POST',
        body: { phone: '9864011223' },
    });
    assert.equal(otpReq.status, 200);
    assert.equal(otpReq.json.ok, true);
    assert.equal(otpReq.json.demoOtp, '123456');
    assert.equal(otpReq.json.buyer.contact_name, 'Ananya Borah');
    assert.equal(otpReq.json.buyer.kyc_status, 'VERIFIED');

    const otpVerify = await apiJson(baseUrl, '/api/buyer/auth/verify-otp', {
        method: 'POST',
        body: { phone: '+919864011223', otp: '123456' },
    });
    assert.equal(otpVerify.status, 200);
    assert.ok(otpVerify.json.token, 'Expected Buyer JWT token');
    const buyerToken = otpVerify.json.token;
    const buyerId = otpVerify.json.buyer.id;

    // Verify /api/buyer/me works with Bearer JWT
    const meRes = await apiJson(baseUrl, '/api/buyer/me', { token: buyerToken });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json.buyer.id, buyerId);

    // -------------------------------------------------------------------------
    // 2. Live 60 Kamrup SHG Matching -> Rangapara SHG for bamboo/handicrafts + zero PII
    // -------------------------------------------------------------------------
    const targetDeadline = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const matchRes = await apiJson(baseUrl, '/api/buyer/match', {
        method: 'POST',
        token: buyerToken,
        body: {
            title: 'Assam Handcrafted Terracotta & Bamboo Decor Hampers',
            category: 'HANDICRAFTS',
            quantity: 200,
            target_deadline: targetDeadline,
            sample_required: true,
            delivery_geo: {
                lat: 26.1445,
                lng: 91.7362,
                city: 'Guwahati',
                state: 'Assam',
            },
            specifications: {
                description: 'Handcrafted terracotta planters, clay lamps, and bamboo decor gift hampers.',
            },
        },
    });
    assert.equal(matchRes.status, 200);
    assert.equal(matchRes.json.meta.totalEvaluated, 60);
    assert.ok(matchRes.json.results.rankedMatches.length > 0);

    const rangaparaMatch = matchRes.json.results.rankedMatches.find(
        (m) => m.nrlm_shg_code === '04000761121'
    );
    assert.ok(rangaparaMatch, 'Expected Rangapara SHG (04000761121) in ranked HANDICRAFTS matches');
    assert.equal(rangaparaMatch.gid, 'SHG-KAMRUP-01');
    assert.equal(rangaparaMatch.has_live_group, true);

    assertNoSensitiveBuyerLeak(matchRes.json.results);

    // -------------------------------------------------------------------------
    // 3. Leader Login (LDR-101) & Open Dual Cross-Portal SSE Streams
    // -------------------------------------------------------------------------
    const leaderLogin = await apiJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { role: 'leader', id: 'LDR-101', password: DEMO_PASSWORD },
    });
    assert.equal(leaderLogin.status, 200);
    const leaderToken = leaderLogin.json.token;
    assert.equal(leaderLogin.json.user.gid, 'SHG-KAMRUP-01');

    const buyerStream = await openSseCollector(
        `${baseUrl}/api/sync/buyer/stream?token=${encodeURIComponent(buyerToken)}`
    );
    const groupStream = await openSseCollector(
        `${baseUrl}/api/sync/stream/SHG-KAMRUP-01?token=${encodeURIComponent(leaderToken)}`
    );

    try {
        await buyerStream.waitForEvent('CONNECTED');
        await groupStream.waitForEvent('CONNECTED');

        // ---------------------------------------------------------------------
        // 3A. Buyer creates bulk order targeting Rangapara SHG (SHG-KAMRUP-01)
        // ---------------------------------------------------------------------
        const createOrderRes = await apiJson(baseUrl, '/api/buyer/orders', {
            method: 'POST',
            token: buyerToken,
            body: {
                title: 'Guwahati Heritage Terracotta & Clay Lamp Hampers',
                category: 'HANDICRAFTS',
                quantity: 200,
                target_deadline: targetDeadline,
                sample_required: true,
                specifications: {
                    description: 'Terracotta planters with Craftmark provenance tag.',
                    reference_media_urls: [
                        'https://cdn.sakhisetu.in/specs/e2e-swatch-reference.png',
                    ],
                },
                recommendations: matchRes.json.results.rankedMatches.slice(0, 5),
                targetShgIds: [rangaparaMatch.shg_id],
            },
        });
        assert.equal(createOrderRes.status, 201);
        const orderId = createOrderRes.json.order.id;
        createdOrderIds.push(orderId);
        assert.equal(createOrderRes.json.order.status, 'OPEN_FOR_MATCH');
        assert.equal(createOrderRes.json.quotes.length, 1);
        const quoteId = createOrderRes.json.quotes[0].id;

        const reqEvt = await groupStream.waitForEvent('BUYER_ORDER_REQUESTED');
        assert.equal(reqEvt.data.payload.orderId, orderId);

        // ---------------------------------------------------------------------
        // 3B. Leader fetches incoming request & submits itemized quote
        // ---------------------------------------------------------------------
        const leaderReqs = await apiJson(baseUrl, '/api/leader/buyer-requests', {
            token: leaderToken,
        });
        assert.equal(leaderReqs.status, 200);
        const matchingReq = leaderReqs.json.requests.find((r) => r.order_id === orderId);
        assert.ok(matchingReq, 'Leader should see incoming buyer request for Rangapara SHG');
        assert.equal(matchingReq.buyer.contact_name, 'Ananya Borah');
        assert.equal(matchingReq.buyer.phone, undefined);
        assert.equal(matchingReq.buyer.billing_address, undefined);

        const leaderQuoteRes = await apiJson(baseUrl, `/api/leader/buyer-requests/${quoteId}/quote`, {
            method: 'POST',
            token: leaderToken,
            body: {
                material_cost_per_unit: 90,
                labour_cost_per_unit: 55,
                shg_margin_per_unit: 30,
                proposed_delivery_date: targetDeadline,
                notes: 'Handcrafted by Rani Block terracotta artisans.',
            },
        });
        assert.equal(leaderQuoteRes.status, 200);
        assert.equal(Number(leaderQuoteRes.json.quote.unit_price), 175);
        assert.equal(leaderQuoteRes.json.order.status, 'QUOTED');

        const quoteEvt = await buyerStream.waitForEvent('QUOTE_SUBMITTED');
        assert.equal(quoteEvt.data.payload.orderId, orderId);

        // ---------------------------------------------------------------------
        // 3C. Buyer accepts quote
        // ---------------------------------------------------------------------
        const acceptRes = await apiJson(
            baseUrl,
            `/api/buyer/orders/${orderId}/quotes/${quoteId}/accept`,
            { method: 'POST', token: buyerToken }
        );
        assert.equal(acceptRes.status, 200);
        assert.equal(acceptRes.json.order.status, 'SAMPLE_PENDING');
        assert.equal(acceptRes.json.order.assigned_shg_id, rangaparaMatch.shg_id);
        assert.equal(acceptRes.json.order.gid, 'SHG-KAMRUP-01');
        assert.equal(Number(acceptRes.json.order.agreed_unit_price), 175);
        // 200 * 175 = 35000; 5% fee = 1750; total = 36750
        assert.equal(Number(acceptRes.json.order.buyer_fee_amount), 1750);
        assert.equal(Number(acceptRes.json.order.total_buyer_payable), 36750);

        // ---------------------------------------------------------------------
        // 3D. Leader submits sample v1 -> Buyer approves sample
        // ---------------------------------------------------------------------
        const sampleRes = await apiJson(baseUrl, `/api/leader/orders/${orderId}/samples`, {
            method: 'POST',
            token: leaderToken,
            body: {
                sample_media_urls: ['https://cdn.sakhisetu.in/samples/rangapara-v1.jpg'],
                tracking_number: 'DTDC-RANI-101',
                notes: 'Kiln-fired sample batch v1 ready.',
            },
        });
        assert.equal(sampleRes.status, 201);
        assert.equal(sampleRes.json.sample.version_number, 1);
        assert.equal(sampleRes.json.sample.sample_status, 'DISPATCHED');
        const sampleId = sampleRes.json.sample.id;

        const sampleEvt = await buyerStream.waitForEvent('SAMPLE_SUBMITTED');
        assert.equal(sampleEvt.data.payload.sampleId, sampleId);

        const reviewRes = await apiJson(
            baseUrl,
            `/api/buyer/orders/${orderId}/samples/${sampleId}/review`,
            {
                method: 'POST',
                token: buyerToken,
                body: { decision: 'APPROVE', feedback: 'Finish and terracotta glaze approved.' },
            }
        );
        assert.equal(reviewRes.status, 200);
        assert.equal(reviewRes.json.sample.sample_status, 'APPROVED');
        assert.equal(reviewRes.json.order.status, 'ESCROW_PENDING');

        // ---------------------------------------------------------------------
        // 3E. Buyer funds escrow idempotently (no double-charge on duplicate key)
        // ---------------------------------------------------------------------
        const idemKey = `e2e-escrow-${orderId}`;
        const fund1 = await apiJson(baseUrl, `/api/buyer/orders/${orderId}/escrow/fund`, {
            method: 'POST',
            token: buyerToken,
            body: { idempotencyKey: idemKey, paymentMethod: 'RAZORPAY_ESCROW_SIM' },
        });
        assert.equal(fund1.status, 201);
        assert.equal(fund1.json.deduplicated, false);
        assert.equal(fund1.json.escrow.escrow_status, 'FUNDED');
        assert.equal(Number(fund1.json.escrow.total_locked_amount), 36750);
        assert.equal(fund1.json.order.status, 'IN_PRODUCTION');
        assert.equal(fund1.json.order.raw_material_triggered, true);

        const fund2 = await apiJson(baseUrl, `/api/buyer/orders/${orderId}/escrow/fund`, {
            method: 'POST',
            token: buyerToken,
            body: { idempotencyKey: idemKey, paymentMethod: 'RAZORPAY_ESCROW_SIM' },
        });
        assert.equal(fund2.status, 200);
        assert.equal(fund2.json.deduplicated, true);
        assert.equal(fund2.json.escrow.id, fund1.json.escrow.id);

        // ---------------------------------------------------------------------
        // 3F. Leader dispatches order -> Buyer confirms delivery
        // ---------------------------------------------------------------------
        const dispatchRes = await apiJson(baseUrl, `/api/leader/orders/${orderId}/dispatch`, {
            method: 'POST',
            token: leaderToken,
            body: {
                logistics_partner: 'Assam Rural Logistics',
                tracking_number: 'ARL-781131-09',
                qc_passed_units: 200,
            },
        });
        assert.equal(dispatchRes.status, 200);
        assert.equal(dispatchRes.json.order.status, 'DISPATCHED');
        assert.equal(dispatchRes.json.delivery.tracking_number, 'ARL-781131-09');

        const dispatchEvt = await buyerStream.waitForEvent('ORDER_DISPATCHED');
        assert.equal(dispatchEvt.data.payload.orderId, orderId);

        const confirmRes = await apiJson(baseUrl, `/api/buyer/orders/${orderId}/delivery/confirm`, {
            method: 'POST',
            token: buyerToken,
            body: {
                decision: 'ACCEPTED',
                accepted_units: 200,
                signed_delivery_slip_url: 'https://cdn.sakhisetu.in/slips/e2e-signed.pdf',
                buyer_remarks: 'All 200 units received in perfect condition.',
            },
        });
        assert.equal(confirmRes.status, 200);
        assert.equal(confirmRes.json.delivery.buyer_signoff_status, 'ACCEPTED');
        assert.equal(confirmRes.json.order.status, 'DELIVERED');
        assert.equal(confirmRes.json.escrowTransactions[0].escrow_status, 'SETTLED');

        // Confirm GET /api/buyer/orders includes full hydrated state with zero leaked PII
        const ordersListRes = await apiJson(baseUrl, '/api/buyer/orders', { token: buyerToken });
        assert.equal(ordersListRes.status, 200);
        const createdOrderSummary = ordersListRes.json.orders.find((o) => o.id === orderId);
        assert.ok(createdOrderSummary);
        assert.equal(createdOrderSummary.escrow_transactions.length, 1);
        assert.equal(createdOrderSummary.delivery.buyer_signoff_status, 'ACCEPTED');
        assertNoSensitiveBuyerLeak(ordersListRes.json);
    } finally {
        await buyerStream.close();
        await groupStream.close();
    }
});
