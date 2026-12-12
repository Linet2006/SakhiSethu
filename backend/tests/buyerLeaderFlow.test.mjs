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
const cleanupDates = [];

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
    for (const d of cleanupDates) {
        try {
            await db.query(
                'DELETE FROM shg_unavailable_dates WHERE gid = $1 AND unavailable_date = $2::date',
                [d.gid, d.date]
            );
        } catch (err) {
            console.error('[E2E Date Cleanup Error]', err.message);
        }
    }
    for (const orderId of createdOrderIds) {
        try {
            await db.query('DELETE FROM shg_unavailable_dates WHERE order_id = $1::uuid', [orderId]);
            await db.query(
                `UPDATE sakhi_current_status
                 SET current_task_id = NULL, order_code = NULL, assigned_units = 0, completed_units = 0, percent_completed = 0
                 WHERE current_task_id = $1::uuid`,
                [orderId]
            );
            await db.query('DELETE FROM sakhi_history WHERE task_id = $1::uuid', [orderId]);
            await db.query('DELETE FROM votes WHERE order_id = $1::uuid', [orderId]);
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

test('Direct Service Marketplace: Leader Settings, Calendar Block, Service Booking, Majority Vote & Two-Stage UTR Privacy Gate', async () => {
    const [buyerLogin, leaderLogin, sakhi1Login, sakhi2Login] = await Promise.all([
        apiJson(baseUrl, '/api/auth/login', {
            method: 'POST',
            body: { role: 'buyer', id: 'BYR-101', password: DEMO_PASSWORD },
        }),
        apiJson(baseUrl, '/api/auth/login', {
            method: 'POST',
            body: { role: 'leader', id: 'LDR-101', password: DEMO_PASSWORD },
        }),
        apiJson(baseUrl, '/api/auth/login', {
            method: 'POST',
            body: { role: 'sakhi', id: 'SKH-101', password: DEMO_PASSWORD },
        }),
        apiJson(baseUrl, '/api/auth/login', {
            method: 'POST',
            body: { role: 'sakhi', id: 'SKH-102', password: DEMO_PASSWORD },
        }),
    ]);

    assert.equal(buyerLogin.status, 200);
    assert.equal(leaderLogin.status, 200);
    assert.equal(sakhi1Login.status, 200);
    assert.equal(sakhi2Login.status, 200);

    const buyerToken = buyerLogin.json.token;
    const leaderToken = leaderLogin.json.token;
    const sakhi1Token = sakhi1Login.json.token;
    const sakhi2Token = sakhi2Login.json.token;

    // 1. Leader saves pricing/UPI settings & blocks/unblocks a temporary calendar date
    const testBlockedDate = '2099-06-10';
    const bookingDate = '2099-06-15';
    cleanupDates.push({ gid: 'SHG-KAMRUP-01', date: testBlockedDate });
    cleanupDates.push({ gid: 'SHG-KAMRUP-01', date: bookingDate });

    const settingsRes = await apiJson(baseUrl, '/api/leader/group-settings', {
        method: 'PATCH',
        token: leaderToken,
        body: {
            perPersonDailyWage: 550,
            marginPercent: 20,
            travelExpense: 250,
            initialPaymentPercent: 30,
            upiId: 'rangapara.shg@okaxis',
            category: 'service',
        },
    });
    assert.equal(settingsRes.status, 200);
    assert.equal(settingsRes.json.groupSettings.perPersonDailyWage, 550);

    const blockRes = await apiJson(baseUrl, '/api/leader/unavailable-dates', {
        method: 'POST',
        token: leaderToken,
        body: { date: testBlockedDate },
    });
    assert.equal(blockRes.status, 201);

    const unblockRes = await apiJson(baseUrl, `/api/leader/unavailable-dates/${testBlockedDate}`, {
        method: 'DELETE',
        token: leaderToken,
    });
    assert.equal(unblockRes.status, 200);

    // 2. Buyer browses Marketplace & group detail (ZERO private PII leaked)
    const [acctRes, groupsRes, groupDetailRes] = await Promise.all([
        apiJson(baseUrl, '/api/buyer/account', { token: buyerToken }),
        apiJson(baseUrl, '/api/buyer/groups', { token: buyerToken }),
        apiJson(baseUrl, '/api/buyer/groups/SHG-KAMRUP-01', { token: buyerToken }),
    ]);
    assert.equal(acctRes.status, 200);
    assert.equal(acctRes.json.account.id, 'BYR-101');
    assert.equal(groupsRes.status, 200);
    assert.ok(groupsRes.json.groups.some((g) => g.gid === 'SHG-KAMRUP-01'));
    assert.equal(groupDetailRes.status, 200);
    assertNoSensitiveBuyerLeak(groupsRes.json);
    assertNoSensitiveBuyerLeak(groupDetailRes.json);

    // 3. Buyer submits direct service booking -> UPI QR & Leader Phone MUST be hidden until accepted
    const bookingRes = await apiJson(baseUrl, '/api/buyer/orders', {
        method: 'POST',
        token: buyerToken,
        body: {
            gid: 'SHG-KAMRUP-01',
            booked_dates: [bookingDate],
            workers_booked: 2,
            notes: 'E2E Terracotta Artisan Workshop Service',
        },
    });
    assert.equal(bookingRes.status, 201);
    const bookedOrder = bookingRes.json.order;
    createdOrderIds.push(bookedOrder.id);
    assert.equal(bookedOrder.status, 'pending_leader_review');
    // 2 * 1 * 550 = 1100; +20% (220) + 250 = 1570; 30% initial = 471
    assert.equal(Number(bookedOrder.total_price), 1570);
    assert.equal(Number(bookedOrder.initial_amount), 471);

    const payLockedRes = await apiJson(baseUrl, '/api/buyer/payments', { token: buyerToken });
    assert.equal(payLockedRes.status, 200);
    const lockedEntry = payLockedRes.json.payments.find((p) => p.order_id === bookedOrder.order_code);
    assert.ok(lockedEntry);
    assert.equal(lockedEntry.upi_id, null);
    assert.equal(lockedEntry.leader_phone, null);

    // 4. Leader launches order_accept vote -> moves booking to voting_in_progress -> Sakhis vote YES -> Leader accepts
    const voteRes = await apiJson(baseUrl, '/api/leader/votes', {
        method: 'POST',
        token: leaderToken,
        body: {
            orderId: bookedOrder.order_code,
            voteType: 'order_accept',
            question: `Accept service booking ${bookedOrder.order_code}?`,
            language: 'Hindi',
        },
    });
    assert.equal(voteRes.status, 201);
    const voteId = voteRes.json.vote.id;

    // Leader cannot accept before majority passes
    const prematureAccept = await apiJson(baseUrl, `/api/leader/orders/${bookedOrder.order_code}/accept`, {
        method: 'POST',
        token: leaderToken,
    });
    assert.equal(prematureAccept.status, 403);

    const v1 = await apiJson(baseUrl, `/api/sakhi/votes/${voteId}`, {
        method: 'POST',
        token: sakhi1Token,
        body: { choice: 'YES' },
    });
    assert.equal(v1.status, 200);
    const v2 = await apiJson(baseUrl, `/api/sakhi/votes/${voteId}`, {
        method: 'POST',
        token: sakhi2Token,
        body: { choice: 'YES' },
    });
    assert.equal(v2.status, 200);
    assert.equal(v2.json.vote.majorityReached, true);

    const acceptRes = await apiJson(baseUrl, `/api/leader/orders/${bookedOrder.order_code}/accept`, {
        method: 'POST',
        token: leaderToken,
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.json.order.status, 'awaiting_initial_payment');

    // Booking date is now locked on SHG calendar, and UPI ID + Leader phone unlock
    const groupDetailAfter = await apiJson(baseUrl, '/api/buyer/groups/SHG-KAMRUP-01', { token: buyerToken });
    assert.ok(groupDetailAfter.json.unavailable_dates.includes(bookingDate));

    const payUnlockedRes = await apiJson(baseUrl, '/api/buyer/payments', { token: buyerToken });
    const unlockedEntry = payUnlockedRes.json.payments.find((p) => p.order_id === bookedOrder.order_code);
    assert.equal(unlockedEntry.upi_id, 'rangapara.shg@okaxis');
    assert.ok(unlockedEntry.leader_phone);

    // 5. Buyer submits Initial UTR -> Leader verifies -> In Production & Sakhis allocated
    const utrRes = await apiJson(baseUrl, `/api/buyer/orders/${bookedOrder.order_code}/pay`, {
        method: 'POST',
        token: buyerToken,
        body: { paymentStage: 'initial', utr: 'UTR998877665544' },
    });
    assert.equal(utrRes.status, 200);
    assert.equal(utrRes.json.order.status, 'initial_payment_submitted');

    const confirmPayRes = await apiJson(baseUrl, `/api/leader/orders/${bookedOrder.order_code}/confirm-payment`, {
        method: 'POST',
        token: leaderToken,
        body: { paymentStage: 'initial' },
    });
    assert.equal(confirmPayRes.status, 200);
    assert.equal(confirmPayRes.json.order.status, 'in_production');
    assert.equal(Number(confirmPayRes.json.order.amount_paid), 471);
    assert.equal(confirmPayRes.json.allocations.length, 3);
});
