import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, getApiBaseUrl, getStoredToken, getStoredUser } from '../api/client';

const GroupSyncContext = createContext(null);

export function GroupSyncProvider({ children }) {
    const [groupInfo, setGroupInfo] = useState(null);
    const [members, setMembers] = useState([]);
    const [activeOrder, setActiveOrder] = useState(null);
    const [orders, setOrders] = useState([]);
    const [activeVote, setActiveVote] = useState(null);
    const [sharedWork, setSharedWork] = useState([]);
    const [announcements, setAnnouncements] = useState([]);
    const [payoutBatch, setPayoutBatch] = useState(null);
    const [spokenMinutes, setSpokenMinutes] = useState([]);
    const [buyerRequests, setBuyerRequests] = useState([]);
    const [unavailableDates, setUnavailableDates] = useState([]);

    // Sakhi-specific synced slices
    const [personalData, setPersonalData] = useState(null);
    const [currentStatus, setCurrentStatus] = useState(null);
    const [history, setHistory] = useState([]);
    const [payouts, setPayouts] = useState([]);
    const [totalEarnings, setTotalEarnings] = useState(0);
    const [peers, setPeers] = useState([]);
    const [authTick, setAuthTick] = useState(0);

    useEffect(() => {
        const handleAuthChange = () => {
            setAuthTick((t) => t + 1);
        };
        window.addEventListener('sakhisetu-auth-changed', handleAuthChange);
        window.addEventListener('storage', handleAuthChange);
        return () => {
            window.removeEventListener('sakhisetu-auth-changed', handleAuthChange);
            window.removeEventListener('storage', handleAuthChange);
        };
    }, []);

    const refreshDashboard = useCallback(async () => {
        const token = getStoredToken();
        const user = getStoredUser();
        if (!token || !user) {
            setGroupInfo(null);
            setMembers([]);
            setOrders([]);
            setActiveOrder(null);
            setActiveVote(null);
            setSharedWork([]);
            setPayoutBatch(null);
            setSpokenMinutes([]);
            setAnnouncements([]);
            setBuyerRequests([]);
            setUnavailableDates([]);
            setPersonalData(null);
            setCurrentStatus(null);
            setHistory([]);
            setPayouts([]);
            setTotalEarnings(0);
            setPeers([]);
            return;
        }

        try {
            if (user.role === 'leader') {
                const [data, buyerReqRes] = await Promise.all([
                    apiRequest('/leader/dashboard'),
                    apiRequest('/leader/buyer-requests').catch(() => ({ requests: [] })),
                ]);
                setGroupInfo(data.groupInfo || null);
                setMembers(data.members || []);
                setOrders(data.orders || []);
                setActiveOrder(data.activeOrder || null);
                setActiveVote(data.activeVote || null);
                setSharedWork(data.sharedWork || []);
                setPayoutBatch(data.payoutBatch || null);
                setSpokenMinutes(data.spokenMinutes || []);
                setAnnouncements(data.announcements || []);
                setUnavailableDates(data.unavailableDates || []);
                setBuyerRequests(Array.isArray(buyerReqRes?.requests) ? buyerReqRes.requests : []);
            } else if (user.role === 'sakhi') {
                const data = await apiRequest('/sakhi/dashboard');
                setPersonalData(data.personalData || null);
                setGroupInfo(data.groupInfo || null);
                setActiveOrder(data.activeOrder || null);
                setCurrentStatus(data.currentStatus || null);
                setActiveVote(data.activeVote || null);
                setSharedWork(data.sharedWork || []);
                setHistory(data.history || []);
                setPayouts(data.payouts || []);
                setTotalEarnings(Number(data.totalEarnings || 0));
                setPeers(data.peers || []);
                setAnnouncements(data.announcements || []);
            }
        } catch (err) {
            console.error('[Dashboard Sync Error]', err.message);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        refreshDashboard();

        const token = getStoredToken();
        const user = getStoredUser();
        if (!token || !user?.gid) return undefined;

        const streamUrl = `${getApiBaseUrl()}/sync/stream/${encodeURIComponent(
            user.gid
        )}?token=${encodeURIComponent(token)}`;
        const eventSource = new EventSource(streamUrl);

        const syncEvents = [
            'PROGRESS_UPDATED',
            'VOTE_STARTED',
            'VOTE_CAST',
            'WORK_SHARED',
            'ORDER_UPDATED',
            'PAYOUT_RELEASED',
            'PAYOUT_SENT',
            'ORDER_SETTLED',
            'BROADCAST_SENT',
            'IVR_STATUS_UPDATED',
            'IVR_ALERT',
            'BUYER_ORDER_REQUESTED',
            'QUOTE_SUBMITTED',
            'QUOTE_ACCEPTED',
            'QUOTE_REJECTED',
            'SAMPLE_SUBMITTED',
            'SAMPLE_REVIEWED',
            'ESCROW_FUNDED',
            'ORDER_DISPATCHED',
            'DELIVERY_CONFIRMED',
            'ORDER_ACCEPTED',
            'PAYMENT_SUBMITTED',
            'PAYMENT_VERIFIED',
            'GROUP_SETTINGS_UPDATED',
            'CALENDAR_UPDATED',
            'GROUP_RATED',
        ];

        const handler = () => {
            refreshDashboard();
        };

        syncEvents.forEach((evt) => eventSource.addEventListener(evt, handler));

        return () => {
            syncEvents.forEach((evt) => eventSource.removeEventListener(evt, handler));
            eventSource.close();
        };
    }, [refreshDashboard, authTick]);

    const startVote = useCallback(
        async ({ orderRef = '', language = 'Hindi', question = '', voteType = 'order_accept' }) => {
            const cleanQuestion = String(question || '').trim();
            if (!cleanQuestion) return null;
            const res = await apiRequest('/leader/votes', {
                method: 'POST',
                body: {
                    orderId: orderRef || activeOrder?.orderId || null,
                    voteType,
                    question: cleanQuestion,
                    language,
                },
            });
            setActiveVote(res.vote);
            return res.vote;
        },
        [activeOrder?.orderId]
    );

    const castSakhiVote = useCallback(
        async ({ vote }) => {
            if (!activeVote?.id || (vote !== 'YES' && vote !== 'NO')) return null;
            const res = await apiRequest(`/sakhi/votes/${encodeURIComponent(activeVote.id)}`, {
                method: 'POST',
                body: { choice: vote, channel: 'App' },
            });
            setActiveVote(res.vote);
            return res.vote;
        },
        [activeVote]
    );

    const updateMemberProgress = useCallback(
        async ({ completedUnits, percentCompleted, remainingDuration, lastUpdateChannel = 'App' }) => {
            const res = await apiRequest('/sakhi/progress', {
                method: 'PATCH',
                body: { completedUnits, percentCompleted, remainingDuration, lastUpdateChannel },
            });
            await refreshDashboard();
            return res.currentStatus;
        },
        [refreshDashboard]
    );

    const recordPeerShare = useCallback(
        async ({ toId, sharedTaskId, amountOfWorkShared, moneyValueOfShare, idempotencyKey }) => {
            const res = await apiRequest('/sakhi/share-work', {
                method: 'POST',
                body: { toId, sharedTaskId, amountOfWorkShared, moneyValueOfShare, idempotencyKey },
            });
            await refreshDashboard();
            return res.share;
        },
        [refreshDashboard]
    );

    const createOrder = useCallback(
        async ({ title, taskType, quantity, materialCost, labourCost, marginPercent }) => {
            const res = await apiRequest('/leader/orders', {
                method: 'POST',
                body: { title, taskType, quantity, materialCost, labourCost, marginPercent },
            });
            await refreshDashboard();
            return res.order;
        },
        [refreshDashboard]
    );

    const updateBuyerOrderStatus = useCallback(
        async ({ stage, status, deliveryStatus, orderId }) => {
            const targetId = orderId || activeOrder?.orderId;
            if (!targetId) return null;
            const res = await apiRequest(`/leader/orders/${encodeURIComponent(targetId)}/status`, {
                method: 'PATCH',
                body: { status: status || stage, stage, deliveryStatus },
            });
            await refreshDashboard();
            return res.order;
        },
        [activeOrder?.orderId, refreshDashboard]
    );

    const allocateOrder = useCallback(
        async (orderId) => {
            const targetId = orderId || activeOrder?.orderId;
            if (!targetId) return null;
            const res = await apiRequest(`/leader/orders/${encodeURIComponent(targetId)}/allocate`, {
                method: 'POST',
            });
            await refreshDashboard();
            return res;
        },
        [activeOrder?.orderId, refreshDashboard]
    );

    const saveQcChecklist = useCallback(
        async ({ orderId, qcChecklist, qcPassed }) => {
            const targetId = orderId || activeOrder?.orderId;
            if (!targetId) return null;
            const res = await apiRequest(`/leader/orders/${encodeURIComponent(targetId)}/qc`, {
                method: 'PATCH',
                body: { qcChecklist, qcPassed },
            });
            await refreshDashboard();
            return res.order;
        },
        [activeOrder?.orderId, refreshDashboard]
    );

    const triggerRawMaterials = useCallback(
        async (orderId) => {
            const targetId = orderId || activeOrder?.orderId;
            if (!targetId) return null;
            const res = await apiRequest(
                `/leader/orders/${encodeURIComponent(targetId)}/trigger-materials`,
                { method: 'POST' }
            );
            await refreshDashboard();
            return res.order;
        },
        [activeOrder?.orderId, refreshDashboard]
    );

    const broadcastMessage = useCallback(
        async ({ title, message, channel = 'SMS + Voice', targetIds = [] }) => {
            const res = await apiRequest('/leader/comms/broadcast', {
                method: 'POST',
                body: { title, message, channel, targetIds },
            });
            await refreshDashboard();
            return res.broadcast;
        },
        [refreshDashboard]
    );

    const addSpokenMinute = useCallback(
        async ({ transcript, discardRawAudio = true, language = 'Hindi' }) => {
            const res = await apiRequest('/leader/comms/minutes', {
                method: 'POST',
                body: { transcript, discardRawAudio, language },
            });
            await refreshDashboard();
            return res.minute;
        },
        [refreshDashboard]
    );

    const requestPayoutVote = useCallback(
        async ({ splitPolicy = 'Piece-Rate', totalPool = 0 }) => {
            const policy = splitPolicy === 'Equal Split' ? 'equal' : 'piece_rate';
            const vote = await startVote({
                orderRef: activeOrder?.orderId || null,
                voteType: 'payout_release',
                question: `Approve ${splitPolicy} UPI Escrow Payout (₹${Number(totalPool || 0).toLocaleString(
                    'en-IN'
                )})`,
                language: 'Hindi',
            });
            const calc = await apiRequest('/leader/payouts/calculate', {
                method: 'POST',
                body: {
                    orderId: activeOrder?.orderId || null,
                    splitPolicy: policy,
                    totalPool: Number(totalPool) || 0,
                    voteId: vote?.id || null,
                },
            });
            await refreshDashboard();
            return calc;
        },
        [activeOrder?.orderId, refreshDashboard, startVote]
    );

    const releaseUpiEscrowPayout = useCallback(
        async (batchId) => {
            const targetBatch = batchId || payoutBatch?.id;
            if (!targetBatch) return false;
            await apiRequest(`/leader/payouts/${encodeURIComponent(targetBatch)}/release`, {
                method: 'POST',
            });
            await refreshDashboard();
            return true;
        },
        [payoutBatch?.id, refreshDashboard]
    );

    const distributePayoutBatch = useCallback(
        async (batchId) => {
            const targetBatch = batchId || payoutBatch?.id;
            if (!targetBatch) return null;
            const res = await apiRequest(`/leader/payouts/${encodeURIComponent(targetBatch)}/distribute`, {
                method: 'POST',
            });
            await refreshDashboard();
            return res;
        },
        [payoutBatch?.id, refreshDashboard]
    );

    const confirmPayoutReceived = useCallback(
        async (payoutId) => {
            const res = await apiRequest(
                `/sakhi/payouts/${encodeURIComponent(payoutId)}/confirm-received`,
                { method: 'POST' }
            );
            await refreshDashboard();
            return res;
        },
        [refreshDashboard]
    );

    const submitBuyerRequestQuote = useCallback(
        async (
            quoteId,
            { material_cost_per_unit, labour_cost_per_unit, shg_margin_per_unit, proposed_delivery_date, notes }
        ) => {
            const res = await apiRequest(`/leader/buyer-requests/${encodeURIComponent(quoteId)}/quote`, {
                method: 'POST',
                body: {
                    material_cost_per_unit,
                    labour_cost_per_unit,
                    shg_margin_per_unit,
                    proposed_delivery_date,
                    notes,
                },
            });
            await refreshDashboard();
            return res;
        },
        [refreshDashboard]
    );

    const submitBuyerSample = useCallback(
        async (orderId, { file, tracking_number, notes }) => {
            const formData = new FormData();
            if (file) {
                formData.append('samplePhoto', file);
            }
            if (tracking_number) {
                formData.append('tracking_number', tracking_number);
            }
            if (notes) {
                formData.append('notes', notes);
            }
            const res = await apiRequest(`/leader/orders/${encodeURIComponent(orderId)}/samples`, {
                method: 'POST',
                body: formData,
            });
            await refreshDashboard();
            return res;
        },
        [refreshDashboard]
    );

    const dispatchBuyerOrder = useCallback(
        async (orderId, { logistics_partner, tracking_number, qc_passed_units }) => {
            const res = await apiRequest(`/leader/orders/${encodeURIComponent(orderId)}/dispatch`, {
                method: 'POST',
                body: {
                    logistics_partner,
                    tracking_number,
                    qc_passed_units,
                },
            });
            await refreshDashboard();
            return res;
        },
        [refreshDashboard]
    );

    const updateGroupSettings = useCallback(
        async (payload) => {
            const res = await apiRequest('/leader/group-settings', {
                method: 'PATCH',
                body: payload,
            });
            await refreshDashboard();
            return res.groupSettings;
        },
        [refreshDashboard]
    );

    const uploadGroupMedia = useCallback(
        async (formData) => {
            const res = await apiRequest('/leader/group-settings/upload', {
                method: 'POST',
                body: formData,
            });
            await refreshDashboard();
            return res;
        },
        [refreshDashboard]
    );

    const blockUnavailableDate = useCallback(
        async (date) => {
            const res = await apiRequest('/leader/unavailable-dates', {
                method: 'POST',
                body: { date },
            });
            await refreshDashboard();
            return res.date;
        },
        [refreshDashboard]
    );

    const unblockUnavailableDate = useCallback(
        async (date) => {
            const res = await apiRequest(`/leader/unavailable-dates/${encodeURIComponent(date)}`, {
                method: 'DELETE',
            });
            await refreshDashboard();
            return res;
        },
        [refreshDashboard]
    );

    const acceptBuyerOrder = useCallback(
        async (orderId) => {
            const res = await apiRequest(`/leader/orders/${encodeURIComponent(orderId)}/accept`, {
                method: 'POST',
            });
            await refreshDashboard();
            return res.order;
        },
        [refreshDashboard]
    );

    const confirmOrderPayment = useCallback(
        async (orderId, paymentStage) => {
            const res = await apiRequest(`/leader/orders/${encodeURIComponent(orderId)}/confirm-payment`, {
                method: 'POST',
                body: { paymentStage },
            });
            await refreshDashboard();
            return res.order;
        },
        [refreshDashboard]
    );

    const value = useMemo(
        () => ({
            groupInfo,
            members,
            orders,
            unavailableDates,
            activeOrder,
            activeVote,
            sharedWork,
            announcements,
            payoutBatch,
            spokenMinutes,
            buyerRequests,
            personalData,
            currentStatus,
            history,
            payouts,
            totalEarnings,
            peers,
            refreshDashboard,
            startVote,
            castSakhiVote,
            updateMemberProgress,
            recordPeerShare,
            createOrder,
            updateBuyerOrderStatus,
            allocateOrder,
            saveQcChecklist,
            triggerRawMaterials,
            broadcastMessage,
            addSpokenMinute,
            requestPayoutVote,
            releaseUpiEscrowPayout,
            distributePayoutBatch,
            confirmPayoutReceived,
            submitBuyerRequestQuote,
            submitBuyerSample,
            dispatchBuyerOrder,
            updateGroupSettings,
            uploadGroupMedia,
            blockUnavailableDate,
            unblockUnavailableDate,
            acceptBuyerOrder,
            confirmOrderPayment,
        }),
        [
            groupInfo,
            members,
            orders,
            unavailableDates,
            activeOrder,
            activeVote,
            sharedWork,
            announcements,
            payoutBatch,
            spokenMinutes,
            buyerRequests,
            personalData,
            currentStatus,
            history,
            payouts,
            totalEarnings,
            peers,
            refreshDashboard,
            startVote,
            castSakhiVote,
            updateMemberProgress,
            recordPeerShare,
            createOrder,
            updateBuyerOrderStatus,
            allocateOrder,
            saveQcChecklist,
            triggerRawMaterials,
            broadcastMessage,
            addSpokenMinute,
            requestPayoutVote,
            releaseUpiEscrowPayout,
            distributePayoutBatch,
            confirmPayoutReceived,
            submitBuyerRequestQuote,
            submitBuyerSample,
            dispatchBuyerOrder,
            updateGroupSettings,
            uploadGroupMedia,
            blockUnavailableDate,
            unblockUnavailableDate,
            acceptBuyerOrder,
            confirmOrderPayment,
        ]
    );

    return <GroupSyncContext.Provider value={value}>{children}</GroupSyncContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useGroupSync() {
    const context = useContext(GroupSyncContext);
    if (!context) {
        throw new Error('useGroupSync must be used within a GroupSyncProvider');
    }
    return context;
}
