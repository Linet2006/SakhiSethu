const db = require('../config/db');
const { emitGroupEvent } = require('../modules/sync/syncService');

function getProvider() {
    const p = String(process.env.TELEPHONY_PROVIDER || 'simulator').toLowerCase().trim();
    if (p === 'twilio' || p === 'exotel') return p;
    return 'simulator';
}

function normalizeIndianPhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 10) return `+91${digits}`;
    if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
    if (String(phone || '').startsWith('+')) return String(phone).trim();
    return digits ? `+${digits}` : '';
}

async function sendSMS({ toPhone, message }) {
    const provider = getProvider();
    const formattedTo = normalizeIndianPhone(toPhone);

    if (provider === 'twilio') {
        const sid = process.env.TWILIO_ACCOUNT_SID;
        const token = process.env.TWILIO_AUTH_TOKEN;
        const from = process.env.TWILIO_PHONE_NUMBER;
        if (!sid || !token || !from) {
            return { provider: 'twilio', status: 'skipped_missing_env', toPhone: formattedTo };
        }

        const auth = Buffer.from(`${sid}:${token}`).toString('base64');
        const body = new URLSearchParams({
            To: formattedTo,
            From: from,
            Body: String(message || '').slice(0, 1600),
        });

        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${auth}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: body.toString(),
        });
        const data = await res.json().catch(() => ({}));
        return {
            provider: 'twilio',
            status: res.ok ? data.status || 'queued' : 'failed',
            sid: data.sid || null,
            toPhone: formattedTo,
        };
    }

    if (provider === 'exotel') {
        const sid = process.env.EXOTEL_SID;
        const apiKey = process.env.EXOTEL_API_KEY;
        const apiToken = process.env.EXOTEL_API_TOKEN;
        const senderId = process.env.EXOTEL_SENDER_ID || 'SAKHIS';
        if (!sid || !apiKey || !apiToken) {
            return { provider: 'exotel', status: 'skipped_missing_env', toPhone: formattedTo };
        }
        const auth = Buffer.from(`${apiKey}:${apiToken}`).toString('base64');
        const body = new URLSearchParams({
            From: senderId,
            To: formattedTo,
            Body: String(message || ''),
        });
        const res = await fetch(`https://api.exotel.com/v1/Accounts/${sid}/Sms/send.json`, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${auth}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: body.toString(),
        });
        return {
            provider: 'exotel',
            status: res.ok ? 'queued' : 'failed',
            toPhone: formattedTo,
        };
    }

    return {
        provider: 'simulator',
        status: 'delivered',
        toPhone: formattedTo,
        queuedAt: new Date().toISOString(),
    };
}

async function placeOutboundIVRCall({ toPhone, callbackUrl, statusCallbackUrl }) {
    const provider = getProvider();
    const formattedTo = normalizeIndianPhone(toPhone);

    if (provider === 'twilio') {
        const sid = process.env.TWILIO_ACCOUNT_SID;
        const token = process.env.TWILIO_AUTH_TOKEN;
        const from = process.env.TWILIO_PHONE_NUMBER;
        if (!sid || !token || !from) {
            return { provider: 'twilio', status: 'skipped_missing_env', toPhone: formattedTo };
        }

        const auth = Buffer.from(`${sid}:${token}`).toString('base64');
        const params = new URLSearchParams({
            To: formattedTo,
            From: from,
            Url: callbackUrl,
        });
        if (statusCallbackUrl) {
            params.set('StatusCallback', statusCallbackUrl);
            params.set('StatusCallbackEvent', 'completed');
        }

        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${auth}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: params.toString(),
        });
        const data = await res.json().catch(() => ({}));
        return {
            provider: 'twilio',
            status: res.ok ? data.status || 'queued' : 'failed',
            callSid: data.sid || null,
            toPhone: formattedTo,
        };
    }

    if (provider === 'exotel') {
        const sid = process.env.EXOTEL_SID;
        const apiKey = process.env.EXOTEL_API_KEY;
        const apiToken = process.env.EXOTEL_API_TOKEN;
        const callerId = process.env.EXOTEL_CALLER_ID;
        if (!sid || !apiKey || !apiToken || !callerId) {
            return { provider: 'exotel', status: 'skipped_missing_env', toPhone: formattedTo };
        }
        const auth = Buffer.from(`${apiKey}:${apiToken}`).toString('base64');
        const body = new URLSearchParams({
            From: formattedTo,
            CallerId: callerId,
            Url: callbackUrl,
        });
        const res = await fetch(`https://api.exotel.com/v1/Accounts/${sid}/Calls/connect.json`, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${auth}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: body.toString(),
        });
        return {
            provider: 'exotel',
            status: res.ok ? 'queued' : 'failed',
            toPhone: formattedTo,
        };
    }

    return {
        provider: 'simulator',
        status: 'ringing',
        callSid: `SIM-${Date.now()}`,
        toPhone: formattedTo,
    };
}

async function sendBulkSmsAndVoice({ gid, message, channel = 'SMS + Voice', recipients = [] }) {
    const provider = getProvider();
    let targets = recipients;
    if (!Array.isArray(targets) || targets.length === 0) {
        const res = await db.query(
            'SELECT u.id, u.phone_number FROM sakhi_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.gid = $1',
            [gid]
        );
        targets = res.rows;
    }

    const deliveries = [];
    for (const r of targets) {
        const phone = r.phone_number || r.phoneNumber || r.phone;
        if (!phone) continue;
        const result = await sendSMS({ toPhone: phone, message });
        deliveries.push({ userId: r.id, ...result });
    }

    return {
        provider,
        channel,
        queuedRecipients: deliveries.length,
        deliveries,
        queuedAt: new Date().toISOString(),
    };
}

async function handleMissedCallRetry({ voteId, userId, gid, phoneNumber, attempt = 1 }) {
    const baseUrl = (process.env.PUBLIC_BACKEND_URL || 'http://localhost:5000').replace(/\/+$/, '');
    if (attempt <= 2) {
        const retryStatus = attempt === 1 ? 'retry_1' : 'retry_2';
        await db.query(
            `UPDATE vote_responses
             SET call_status = $1
             WHERE vote_id = $2 AND user_id = $3 AND choice IS NULL`,
            [retryStatus, voteId, userId]
        );
        emitGroupEvent(gid, 'IVR_STATUS_UPDATED', { voteId, userId, callStatus: retryStatus });

        const callbackUrl = `${baseUrl}/api/telephony/ivr/vote-twiml?voteId=${encodeURIComponent(
            voteId
        )}&userId=${encodeURIComponent(userId)}`;
        const statusCallbackUrl = `${baseUrl}/api/telephony/ivr/status-callback?voteId=${encodeURIComponent(
            voteId
        )}&userId=${encodeURIComponent(userId)}&attempt=${attempt + 1}`;
        await placeOutboundIVRCall({ toPhone: phoneNumber, callbackUrl, statusCallbackUrl });
        return retryStatus;
    }

    await db.query(
        `UPDATE vote_responses
         SET call_status = 'missed_alert_digital_sakhi'
         WHERE vote_id = $1 AND user_id = $2 AND choice IS NULL`,
        [voteId, userId]
    );
    emitGroupEvent(gid, 'IVR_ALERT', {
        voteId,
        userId,
        callStatus: 'missed_alert_digital_sakhi',
        message: `Sakhi ${userId} missed 2 IVR retries — alert Digital Sakhi Buddy.`,
    });
    return 'missed_alert_digital_sakhi';
}

async function launchVotingCalls({ voteId, gid, question, language = 'Hindi', recipients = [] }) {
    const provider = getProvider();
    let targets = recipients;
    if (!Array.isArray(targets) || targets.length === 0) {
        const res = await db.query(
            'SELECT u.id, u.phone_number FROM sakhi_profiles sp JOIN users u ON u.id = sp.user_id WHERE sp.gid = $1',
            [gid]
        );
        targets = res.rows;
    }

    for (const r of targets) {
        await db.query(
            `INSERT INTO vote_responses (vote_id, user_id, choice, channel, call_status)
             VALUES ($1, $2, NULL, 'IVR', 'pending')
             ON CONFLICT (vote_id, user_id) DO NOTHING`,
            [voteId, r.id]
        );
    }

    const baseUrl = (process.env.PUBLIC_BACKEND_URL || 'http://localhost:5000').replace(/\/+$/, '');

    // Non-blocking outbound dispatch queue
    setImmediate(async () => {
        for (const r of targets) {
            if (!r.phone_number) continue;
            try {
                const callbackUrl = `${baseUrl}/api/telephony/ivr/vote-twiml?voteId=${encodeURIComponent(
                    voteId
                )}&userId=${encodeURIComponent(r.id)}`;
                const statusCallbackUrl = `${baseUrl}/api/telephony/ivr/status-callback?voteId=${encodeURIComponent(
                    voteId
                )}&userId=${encodeURIComponent(r.id)}&attempt=1`;
                await placeOutboundIVRCall({
                    toPhone: r.phone_number,
                    callbackUrl,
                    statusCallbackUrl,
                });
                await sendSMS({
                    toPhone: r.phone_number,
                    message: `SakhiSetu Vote (${language}): ${question} — Reply on App or answer the IVR call (Press 1 YES / Press 2 NO).`,
                });
            } catch (err) {
                console.error(`[IVR Dispatch Error for ${r.id}]`, err.message);
            }
        }
    });

    return {
        provider,
        status: 'queued',
        gid,
        voteId,
        language,
        queuedCalls: targets.length,
        queuedAt: new Date().toISOString(),
    };
}

module.exports = {
    getProvider,
    sendSMS,
    placeOutboundIVRCall,
    sendBulkSmsAndVoice,
    launchVotingCalls,
    handleMissedCallRetry,
};
