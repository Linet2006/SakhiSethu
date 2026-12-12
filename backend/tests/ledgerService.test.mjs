import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const {
    transferWorkShare,
    calculatePayoutBatch,
    releasePayoutBatch,
} = require('../src/ledger/ledgerService.js');
const {
    DEMO_PASSWORD,
    loadKamrupProfiles,
    buildSeedData,
    seedDatabase,
} = require('../src/db/seed.js');
const { initDb, SCHEMA_PATH } = require('../src/db/initDb.js');
const { isLocalDatabaseUrl, buildPoolConfig } = require('../src/config/db.js');
const { buildStoragePath, uploadMediaBuffer } = require('../src/config/storage.js');
const {
    MAX_DOC_IMAGE_BYTES,
    MAX_AV_MEDIA_BYTES,
    enforceMediaSizeLimits,
} = require('../src/middleware/upload.js');
const leaderRoutes = require('../src/modules/leader/leaderRoutes.js');
require('../src/modules/sakhi/sakhiRoutes.js');
require('../src/modules/auth/authRoutes.js');

const ORDER_A_ID = '11111111-1111-4111-8111-111111111111';
const ORDER_B_ID = '22222222-2222-4222-8222-222222222222';
const GID = 'SHG-KAMRUP-01';

function createMockLedgerContext() {
    const state = {
        queries: [],
        members: [
            { id: 'SKH-101', name: 'Bina Das', assigned_units: 100, completed_units: 60, percent_completed: 60 },
            { id: 'SKH-102', name: 'Rupa Rabha', assigned_units: 100, completed_units: 60, percent_completed: 60 },
            { id: 'SKH-103', name: 'Junali Boro', assigned_units: 100, completed_units: 60, percent_completed: 60 },
        ],
        statuses: [
            {
                user_id: 'SKH-101',
                gid: GID,
                current_task_id: ORDER_B_ID,
                order_code: 'ORD-B',
                assigned_units: 100,
                completed_units: 40,
                percent_completed: 40,
                sharing: false,
            },
            {
                user_id: 'SKH-102',
                gid: GID,
                current_task_id: ORDER_B_ID,
                order_code: 'ORD-B',
                assigned_units: 100,
                completed_units: 50,
                percent_completed: 50,
                sharing: false,
            },
            {
                user_id: 'SKH-103',
                gid: GID,
                current_task_id: ORDER_B_ID,
                order_code: 'ORD-B',
                assigned_units: 100,
                completed_units: 50,
                percent_completed: 50,
                sharing: false,
            },
        ],
        workShares: [
            {
                share_id: 1,
                gid: GID,
                from_id: 'SKH-101',
                to_id: 'SKH-102',
                shared_task_id: ORDER_A_ID,
                order_code: 'ORD-A',
                amount_of_work_shared: 30,
                money_value_of_share: 600,
                percent_task_completed: 57.14,
                idempotency_key: 'share-order-a-1',
            },
            {
                share_id: 2,
                gid: GID,
                from_id: 'SKH-102',
                to_id: 'SKH-103',
                shared_task_id: ORDER_B_ID,
                order_code: 'ORD-B',
                amount_of_work_shared: 10,
                money_value_of_share: 250,
                percent_task_completed: 55.56,
                idempotency_key: 'share-order-b-1',
            },
        ],
        payoutBatches: [],
        ledgerTransactions: [],
        votes: [],
        historyUpdates: [],
        txSeq: 1,
    };

    const client = {
        async query(sql, params = []) {
            const normSql = sql.replace(/\s+/g, ' ').trim();
            state.queries.push({ sql: normSql, params });

            // work_sharing queries
            if (normSql.startsWith('SELECT * FROM work_sharing WHERE idempotency_key = $1')) {
                return { rows: state.workShares.filter((w) => w.idempotency_key === params[0]) };
            }
            if (normSql.includes('FROM work_sharing WHERE gid = $1 AND shared_task_id = $2')) {
                return {
                    rows: state.workShares.filter(
                        (w) => w.gid === params[0] && w.shared_task_id === params[1]
                    ),
                };
            }
            if (normSql.startsWith('SELECT from_id, to_id, money_value_of_share FROM work_sharing WHERE gid = $1')) {
                return { rows: state.workShares.filter((w) => w.gid === params[0]) };
            }
            if (normSql.startsWith('INSERT INTO work_sharing')) {
                const row = {
                    share_id: state.workShares.length + 1,
                    gid: params[0],
                    from_id: params[1],
                    to_id: params[2],
                    shared_task_id: params[3],
                    order_code: params[4],
                    amount_of_work_shared: params[5],
                    money_value_of_share: params[6],
                    percent_task_completed: params[7],
                    idempotency_key: params[8],
                };
                state.workShares.push(row);
                return { rows: [row] };
            }

            // sakhi_current_status queries
            if (normSql.includes('FROM sakhi_current_status WHERE gid = $1 AND user_id = ANY')) {
                return {
                    rows: state.statuses
                        .filter((s) => s.gid === params[0] && params[1].includes(s.user_id))
                        .sort((a, b) => a.user_id.localeCompare(b.user_id)),
                };
            }
            if (normSql.startsWith('UPDATE sakhi_current_status SET assigned_units = $1, percent_completed = $2')) {
                const row = state.statuses.find((s) => s.user_id === params[2]);
                if (row) {
                    row.assigned_units = params[0];
                    row.percent_completed = params[1];
                    row.sharing = true;
                }
                return { rows: row ? [row] : [] };
            }
            if (normSql.startsWith('UPDATE sakhi_current_status SET assigned_units = $1, current_task_id')) {
                const row = state.statuses.find((s) => s.user_id === params[4]);
                if (row) {
                    row.assigned_units = params[0];
                    row.current_task_id = row.current_task_id || params[1];
                    row.order_code = row.order_code || params[2];
                    row.percent_completed = params[3];
                }
                return { rows: row ? [row] : [] };
            }

            // payout_batches & members queries
            if (normSql.startsWith('SELECT * FROM payout_batches WHERE idempotency_key = $1')) {
                return { rows: state.payoutBatches.filter((b) => b.idempotency_key === params[0]) };
            }
            if (normSql.startsWith('SELECT * FROM payout_batches WHERE batch_id = $1 AND gid = $2')) {
                return {
                    rows: state.payoutBatches.filter(
                        (b) => b.batch_id === params[0] && b.gid === params[1]
                    ),
                };
            }
            if (normSql.startsWith('SELECT * FROM payout_batches WHERE batch_id = $1')) {
                return { rows: state.payoutBatches.filter((b) => b.batch_id === params[0]) };
            }
            if (normSql.includes('FROM sakhi_profiles sp JOIN users u')) {
                return { rows: state.members };
            }
            if (normSql.startsWith('INSERT INTO payout_batches')) {
                const batch = {
                    batch_id: params[0],
                    gid: params[1],
                    order_id: params[2],
                    order_code: params[3],
                    split_policy: params[4],
                    total_pool: params[5],
                    vote_id: params[6],
                    status: params[7],
                    idempotency_key: params[8],
                    created_by: params[9],
                    released_at: null,
                };
                state.payoutBatches.push(batch);
                return { rows: [batch] };
            }
            if (normSql.startsWith('INSERT INTO ledger_transactions')) {
                const tx = {
                    tx_id: state.txSeq++,
                    batch_id: params[0],
                    gid: params[1],
                    order_id: params[2],
                    user_id: params[3],
                    gross_amount: params[4],
                    shared_out_deduction: params[5],
                    shared_in_credit: params[6],
                    net_payable: params[7],
                    status: 'pending',
                    idempotency_key: params[8],
                };
                state.ledgerTransactions.push(tx);
                return { rows: [tx] };
            }
            if (normSql.startsWith('SELECT * FROM ledger_transactions WHERE batch_id = $1')) {
                return { rows: state.ledgerTransactions.filter((t) => t.batch_id === params[0]) };
            }
            if (normSql.startsWith('SELECT * FROM votes WHERE vote_id = $1 AND gid = $2')) {
                return {
                    rows: state.votes.filter((v) => v.vote_id === params[0] && v.gid === params[1]),
                };
            }
            if (normSql.startsWith("UPDATE ledger_transactions SET status = 'released' WHERE batch_id = $1")) {
                const updated = state.ledgerTransactions
                    .filter((t) => t.batch_id === params[0])
                    .map((t) => {
                        t.status = 'released';
                        return t;
                    });
                return { rows: updated };
            }
            if (normSql.startsWith('UPDATE sakhi_history SET payment_status')) {
                state.historyUpdates.push({
                    money_earned: params[0],
                    user_id: params[1],
                    task_id: params[2],
                });
                return { rows: [] };
            }
            if (normSql.startsWith("UPDATE payout_batches SET status = 'released'")) {
                const batch = state.payoutBatches.find((b) => b.batch_id === params[0]);
                if (batch) {
                    batch.status = 'released';
                    batch.released_at = new Date().toISOString();
                }
                return { rows: batch ? [batch] : [] };
            }

            throw new Error(`Unexpected SQL in mock ledger client: ${normSql}`);
        },
    };

    const withTx = async (fn) => fn(client);
    return { state, withTx };
}

test('schema.sql unifies all 10 Buyer v2 tables and Supply-Side tables on PostgreSQL 15+ without PostGIS', () => {
    const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');

    // No PostGIS dependency; geo columns use JSONB
    assert.equal(/CREATE\s+EXTENSION[^;]*postgis/i.test(schema), false, 'Must not require PostGIS extension');
    assert.equal(/GEOGRAPHY\s*\(/i.test(schema), false, 'Must not use GEOGRAPHY columns');
    assert.match(schema, /base_geo\s+JSONB\s+NOT\s+NULL/i);
    assert.match(schema, /delivery_geo\s+JSONB/i);

    // Unified bulk_orders replaces separate legacy orders table
    assert.equal(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+orders\s*\(/i.test(schema), false);
    assert.match(schema, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+bulk_orders\s*\(/i);

    const requiredTables = [
        'users',
        'buyers',
        'shg_matching_profiles',
        'shg_groups',
        'sakhi_profiles',
        'seller_profiles',
        'bulk_orders',
        'order_specifications',
        'order_matching_preferences',
        'order_shg_recommendations',
        'order_quotes',
        'order_samples',
        'buyer_escrow_transactions',
        'order_deliveries',
        'sakhi_current_status',
        'work_sharing',
        'votes',
        'vote_responses',
        'sakhi_history',
        'payout_batches',
        'ledger_transactions',
        'spoken_minutes',
        'broadcast_messages',
    ];
    for (const table of requiredTables) {
        const pattern = new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+${table}\\s*\\(`, 'i');
        assert.match(schema, pattern, `Missing table ${table} in schema.sql`);
    }

    // Supply-side order foreign keys reference bulk_orders(id) UUID
    assert.match(schema, /current_task_id\s+UUID\s+REFERENCES\s+bulk_orders\(id\)/i);
    assert.match(schema, /shared_task_id\s+UUID\s+NOT\s+NULL\s+REFERENCES\s+bulk_orders\(id\)/i);
    assert.match(schema, /order_id\s+UUID\s+REFERENCES\s+bulk_orders\(id\)/i);
    assert.match(schema, /task_id\s+UUID\s+NOT\s+NULL\s+REFERENCES\s+bulk_orders\(id\)/i);

    // Privacy check: zero banking/IFSC/phone columns on shg_matching_profiles
    const shgMatch = schema.match(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+shg_matching_profiles\s*\(([\s\S]*?)\);/i);
    assert.ok(shgMatch, 'shg_matching_profiles definition not found');
    const shgBlock = shgMatch[1];
    assert.equal(/\b(bank|ifsc|account_no|account_number|phone|mobile|aadhaar|pan)\b/i.test(shgBlock), false);
});

test('initDb executes schema.sql cleanly against an executor', async () => {
    const executedSql = [];
    await initDb({
        async query(sql) {
            executedSql.push(sql);
            return { rows: [] };
        },
    });
    assert.equal(executedSql.length, 1);
    assert.match(executedSql[0], /CREATE TABLE IF NOT EXISTS bulk_orders/i);
});

test('seed.js builds 60 privacy-safe Kamrup SHGs, 3 demo Buyers, and 2 linked Leader+Sakhi groups', async () => {
    const profiles = await loadKamrupProfiles();
    assert.equal(profiles.length, 60);

    const { shgProfiles, demoBuyers, demoGroups } = buildSeedData(profiles);
    assert.equal(shgProfiles.length, 60);
    assert.equal(demoBuyers.length, 3);
    assert.equal(demoGroups.length, 2);

    // Buyer checks
    assert.deepEqual(
        demoBuyers.map((b) => [b.userId, b.contact_name, b.kyc_status]),
        [
            ['BYR-101', 'Ananya Borah', 'VERIFIED'],
            ['BYR-102', 'Meera Deshmukh', 'VERIFIED'],
            ['BYR-103', 'Aarav Rathore', 'PENDING'],
        ]
    );

    // Linked Group 1: Rangapara SHG (HANDICRAFTS, Rani Block)
    const g1 = demoGroups[0];
    assert.equal(g1.gid, 'SHG-KAMRUP-01');
    assert.equal(g1.nrlm_shg_code, '04000761121');
    assert.match(g1.group_name, /Rangapara SHG/i);
    assert.equal(g1.leader.id, 'LDR-101');
    assert.deepEqual(
        g1.sakhis.map((s) => s.id),
        ['SKH-101', 'SKH-102', 'SKH-103']
    );

    // Linked Group 2: Top Kamrup FOOD SHG
    const g2 = demoGroups[1];
    assert.equal(g2.gid, 'SHG-KAMRUP-02');
    assert.equal(g2.leader.id, 'LDR-201');
    assert.deepEqual(
        g2.sakhis.map((s) => s.id),
        ['SKH-201', 'SKH-202', 'SKH-203']
    );
    const linkedFood = shgProfiles.find((s) => s.shg_id === g2.shg_id);
    assert.equal(linkedFood.primary_category, 'FOOD');

    // Verify idempotent seedDatabase executes cleanly with ON CONFLICT upserts
    const executedStatements = [];
    const summary = await seedDatabase(async (fn) =>
        fn({
            async query(sql) {
                executedStatements.push(sql.replace(/\s+/g, ' ').trim());
                return { rows: [] };
            },
        })
    );
    assert.equal(summary.shgCount, 60);
    assert.equal(summary.buyerCount, 3);
    assert.equal(summary.groupCount, 2);
    assert.ok(DEMO_PASSWORD.length >= 6);
    assert.ok(executedStatements.every((s) => /ON CONFLICT/i.test(s)));
});

test('calculatePayoutBatch filters work_sharing strictly by gid AND shared_task_id so Order A never bleeds into Order B', async () => {
    const { state, withTx } = createMockLedgerContext();

    // Calculate payout for Order B (only SKH-102 -> SKH-103 ₹250 should apply; Order A's ₹600 must NOT bleed)
    const resB = await calculatePayoutBatch(
        {
            gid: GID,
            orderId: ORDER_B_ID,
            orderCode: 'ORD-B',
            splitPolicy: 'equal',
            totalPool: 3000,
            createdBy: 'LDR-101',
            idempotencyKey: 'batch-order-b-1',
        },
        { withTx }
    );

    assert.equal(resB.deduplicated, false);
    assert.equal(resB.batch.order_id, ORDER_B_ID);
    assert.equal(resB.transactions.length, 3);

    const shareQuery = state.queries.find((q) => q.sql.includes('FROM work_sharing'));
    assert.ok(shareQuery, 'Expected work_sharing query to execute');
    assert.match(shareQuery.sql, /WHERE gid = \$1 AND shared_task_id = \$2/);
    assert.deepEqual(shareQuery.params, [GID, ORDER_B_ID]);

    const tx101 = resB.transactions.find((t) => t.user_id === 'SKH-101');
    const tx102 = resB.transactions.find((t) => t.user_id === 'SKH-102');
    const tx103 = resB.transactions.find((t) => t.user_id === 'SKH-103');

    assert.equal(tx101.gross_amount, 1000);
    assert.equal(tx101.shared_out_deduction, 0);
    assert.equal(tx101.shared_in_credit, 0);
    assert.equal(tx101.net_payable, 1000);

    assert.equal(tx102.gross_amount, 1000);
    assert.equal(tx102.shared_out_deduction, 250);
    assert.equal(tx102.shared_in_credit, 0);
    assert.equal(tx102.net_payable, 750);

    assert.equal(tx103.gross_amount, 1000);
    assert.equal(tx103.shared_out_deduction, 0);
    assert.equal(tx103.shared_in_credit, 250);
    assert.equal(tx103.net_payable, 1250);

    // Repeating with the same idempotencyKey deduplicates cleanly
    const resBDup = await calculatePayoutBatch(
        {
            gid: GID,
            orderId: ORDER_B_ID,
            orderCode: 'ORD-B',
            splitPolicy: 'equal',
            totalPool: 3000,
            createdBy: 'LDR-101',
            idempotencyKey: 'batch-order-b-1',
        },
        { withTx }
    );
    assert.equal(resBDup.deduplicated, true);
    assert.equal(state.payoutBatches.length, 1);

    // Batch without orderId must not leak shares from Order A or Order B
    const resNoOrder = await calculatePayoutBatch(
        {
            gid: GID,
            orderId: null,
            splitPolicy: 'equal',
            totalPool: 3000,
            createdBy: 'LDR-101',
            idempotencyKey: 'batch-no-order',
        },
        { withTx }
    );
    for (const tx of resNoOrder.transactions) {
        assert.equal(tx.shared_out_deduction, 0);
        assert.equal(tx.shared_in_credit, 0);
        assert.equal(tx.net_payable, 1000);
    }
});

test('transferWorkShare and releasePayoutBatch enforce atomic locking, idempotency, and majority vote gate with UUID orders', async () => {
    const { state, withTx } = createMockLedgerContext();

    // Transfer 15 units on Order B from SKH-101 to SKH-103
    const shareRes = await transferWorkShare(
        {
            gid: GID,
            fromId: 'SKH-101',
            toId: 'SKH-103',
            sharedTaskId: ORDER_B_ID,
            orderCode: 'ORD-B',
            amountOfWorkShared: 15,
            moneyValueOfShare: 300,
            idempotencyKey: 'share-order-b-2',
        },
        { withTx }
    );
    assert.equal(shareRes.deduplicated, false);
    assert.equal(state.statuses.find((s) => s.user_id === 'SKH-101').assigned_units, 85);
    assert.equal(state.statuses.find((s) => s.user_id === 'SKH-103').assigned_units, 115);

    // Duplicate idempotencyKey returns existing row without mutating assigned_units again
    const dupShare = await transferWorkShare(
        {
            gid: GID,
            fromId: 'SKH-101',
            toId: 'SKH-103',
            sharedTaskId: ORDER_B_ID,
            orderCode: 'ORD-B',
            amountOfWorkShared: 15,
            moneyValueOfShare: 300,
            idempotencyKey: 'share-order-b-2',
        },
        { withTx }
    );
    assert.equal(dupShare.deduplicated, true);
    assert.equal(state.statuses.find((s) => s.user_id === 'SKH-101').assigned_units, 85);

    // Calculate batch linked to an active (unpassed) vote -> release must be blocked (403)
    state.votes.push({
        vote_id: 'VOT-PAY-1',
        gid: GID,
        order_id: ORDER_B_ID,
        vote_type: 'payout_release',
        status: 'active',
    });

    const batchRes = await calculatePayoutBatch(
        {
            gid: GID,
            orderId: ORDER_B_ID,
            orderCode: 'ORD-B',
            splitPolicy: 'equal',
            totalPool: 3000,
            voteId: 'VOT-PAY-1',
            createdBy: 'LDR-101',
            idempotencyKey: 'batch-gated-1',
        },
        { withTx }
    );

    await assert.rejects(
        () => releasePayoutBatch({ gid: GID, batchId: batchRes.batch.batch_id }, { withTx }),
        (err) => err.statusCode === 403
    );

    // Pass the payout vote -> release succeeds and updates sakhi_history with UUID order_id
    state.votes[0].status = 'passed';
    const released = await releasePayoutBatch({ gid: GID, batchId: batchRes.batch.batch_id }, { withTx });
    assert.equal(released.alreadyReleased, false);
    assert.equal(released.batch.status, 'released');
    assert.equal(state.historyUpdates.length, 3);
    assert.ok(state.historyUpdates.every((h) => h.task_id === ORDER_B_ID));
});

test('leaderRoutes normalizes legacy UI stages and uppercase bulk_orders statuses cleanly', () => {
    assert.equal(leaderRoutes.normalizeBulkOrderStatus('Sample Sign-Off'), 'SAMPLE_PENDING');
    assert.equal(leaderRoutes.normalizeBulkOrderStatus('Majority Vote'), 'SHG_VOTING');
    assert.equal(leaderRoutes.normalizeBulkOrderStatus('Material Dispatched'), 'IN_PRODUCTION');
    assert.equal(leaderRoutes.normalizeBulkOrderStatus('10-Point QC'), 'QUALITY_GATE');
    assert.equal(leaderRoutes.normalizeBulkOrderStatus('Dispatched'), 'DISPATCHED');
    assert.equal(leaderRoutes.normalizeBulkOrderStatus('Settled'), 'SETTLED');
    assert.equal(leaderRoutes.normalizeBulkOrderStatus('IN_PRODUCTION'), 'IN_PRODUCTION');
    assert.equal(leaderRoutes.normalizeBulkOrderStatus('UNKNOWN_STAGE'), null);
});

test('db.js enables SSL with rejectUnauthorized: false only for non-local DATABASE_URL', () => {
    assert.equal(isLocalDatabaseUrl('postgresql://postgres:postgres@localhost:5432/sakhisetu'), true);
    assert.equal(isLocalDatabaseUrl('postgresql://postgres:postgres@127.0.0.1:5432/sakhisetu'), true);
    assert.equal(
        isLocalDatabaseUrl('postgresql://postgres.ref:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres'),
        false
    );

    const localCfg = buildPoolConfig('postgresql://postgres:postgres@localhost:5432/sakhisetu');
    assert.equal(localCfg.ssl, undefined);

    const cloudCfg = buildPoolConfig('postgresql://postgres.ref:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres');
    assert.deepEqual(cloudCfg.ssl, { rejectUnauthorized: false });
});

test('storage.js uploads buffer under folder/timestamp-safeFilename and returns public HTTPS URL', async () => {
    const objectPath = buildStoragePath('/order-specs/', 'Sample Swatch (v1).png', 1700000000000);
    assert.equal(objectPath, 'order-specs/1700000000000-Sample-Swatch-v1-.png');

    let uploadedArgs = null;
    const fakeClient = {
        storage: {
            from(bucket) {
                return {
                    async upload(pathArg, bufArg, opts) {
                        uploadedArgs = { bucket, pathArg, bufArg, opts };
                        return { data: { path: pathArg }, error: null };
                    },
                    getPublicUrl(pathArg) {
                        return {
                            data: {
                                publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${pathArg}`,
                            },
                        };
                    },
                };
            },
        },
    };

    const url = await uploadMediaBuffer(
        {
            buffer: Buffer.from('hello-sakhisetu'),
            originalname: 'My Swatch Photo.png',
            mimetype: 'image/png',
            folder: 'buyer-specs',
        },
        { client: fakeClient, bucket: 'sakhisetu-media' }
    );

    assert.equal(uploadedArgs.bucket, 'sakhisetu-media');
    assert.match(uploadedArgs.pathArg, /^buyer-specs\/\d+-My-Swatch-Photo\.png$/);
    assert.equal(uploadedArgs.opts.contentType, 'image/png');
    assert.match(url, /^https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/sakhisetu-media\/buyer-specs\/\d+-My-Swatch-Photo\.png$/);
});

test('upload.js enforces 5 MB limit for images/PDFs and 15 MB limit for audio/video', () => {
    assert.equal(MAX_DOC_IMAGE_BYTES, 5 * 1024 * 1024);
    assert.equal(MAX_AV_MEDIA_BYTES, 15 * 1024 * 1024);

    // Oversized PDF (6 MB) should be rejected with 400
    let statusCode = null;
    let payload = null;
    let nextCalled = false;
    enforceMediaSizeLimits(
        { file: { originalname: 'spec.pdf', mimetype: 'application/pdf', size: 6 * 1024 * 1024 } },
        {
            status(code) {
                statusCode = code;
                return {
                    json(body) {
                        payload = body;
                    },
                };
            },
        },
        () => {
            nextCalled = true;
        }
    );
    assert.equal(statusCode, 400);
    assert.equal(nextCalled, false);
    assert.match(payload.error, /5 MB/);

    // 10 MB video should pass
    nextCalled = false;
    enforceMediaSizeLimits(
        { file: { originalname: 'demo.mp4', mimetype: 'video/mp4', size: 10 * 1024 * 1024 } },
        { status() { throw new Error('Should not error'); } },
        () => {
            nextCalled = true;
        }
    );
    assert.equal(nextCalled, true);
});
