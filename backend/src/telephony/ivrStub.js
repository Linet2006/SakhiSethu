/**
 * Clean stub for upcoming Exotel Cloud IVR & DLT SMS integration.
 * Next phase: trigger real Exotel outbound calls (Press 1 YES / Press 2 NO) & DLT SMS.
 */
async function launchVotingCalls({ gid, voteId, question, language, recipients = [] }) {
    return {
        provider: 'exotel-ivr-stub',
        status: 'queued',
        gid,
        voteId,
        question,
        language,
        queuedCalls: recipients.length,
        queuedAt: new Date().toISOString(),
    };
}

async function sendBulkSmsAndVoice({ gid, message, channel = 'SMS + Voice', recipients = [] }) {
    return {
        provider: 'exotel-dlt-stub',
        status: 'queued',
        gid,
        channel,
        messageLength: (message || '').length,
        queuedRecipients: recipients.length,
        queuedAt: new Date().toISOString(),
    };
}

module.exports = {
    launchVotingCalls,
    sendBulkSmsAndVoice,
};
