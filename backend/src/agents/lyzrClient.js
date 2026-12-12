const DEFAULT_LYZR_URL = 'https://agent-prod.studio.lyzr.ai/v3/inference/chat/';

function makeConfigError(message) {
    const err = new Error(message);
    err.statusCode = 503;
    return err;
}

/**
 * Extracts an optional ACTION_JSON:{...} directive from an agent reply.
 */
function parseActionJson(rawText) {
    const text = String(rawText || '');
    const match = text.match(/ACTION_JSON:\s*(\{[\s\S]*?\})(?:\s*$|\n)/i);
    if (!match) {
        return { cleanReply: text.trim(), action: null };
    }

    let action = null;
    try {
        action = JSON.parse(match[1]);
    } catch {
        action = null;
    }

    const cleanReply = text.replace(match[0], '').trim();
    return { cleanReply, action };
}

/**
 * Calls Lyzr AI Inference API with a live PostgreSQL context snapshot.
 * Never fabricates fallback replies if API key or agent ID is missing.
 */
async function callLyzrAgent({
    agentIdEnvKey,
    userId,
    sessionId,
    userMessage,
    contextSnapshot,
    systemInstruction,
}) {
    const apiKey = (process.env.LYZR_API_KEY || '').trim();
    const apiUrl = (process.env.LYZR_API_URL || DEFAULT_LYZR_URL).trim();
    const agentId = (process.env[agentIdEnvKey] || '').trim();

    if (!apiKey) {
        throw makeConfigError(
            'Lyzr AI is not configured: add LYZR_API_KEY to backend/.env.'
        );
    }
    if (!agentId) {
        throw makeConfigError(
            `Lyzr AI agent is not configured: add ${agentIdEnvKey} to backend/.env.`
        );
    }

    const promptMessage = [
        systemInstruction ? `[INSTRUCTIONS]\n${systemInstruction}` : '',
        `[LIVE POSTGRESQL CONTEXT]\n${JSON.stringify(contextSnapshot)}`,
        `[USER MESSAGE]\n${userMessage}`,
    ]
        .filter(Boolean)
        .join('\n\n');

    const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
        },
        body: JSON.stringify({
            user_id: String(userId || 'sakhisetu-user'),
            agent_id: agentId,
            session_id: String(sessionId || `${userId}-${agentId}`),
            message: promptMessage,
        }),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const err = new Error(
            data?.detail || data?.error || data?.message || `Lyzr API failed (${response.status}).`
        );
        err.statusCode = response.status >= 500 ? 502 : response.status;
        throw err;
    }

    const rawReply =
        data?.response ||
        data?.message ||
        data?.data?.response ||
        data?.output ||
        (typeof data === 'string' ? data : '');

    return parseActionJson(rawReply);
}

module.exports = {
    callLyzrAgent,
    parseActionJson,
};
