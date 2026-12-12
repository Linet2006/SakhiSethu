/**
 * In-memory SSE subscriber registries keyed by Group ID (gid) and Buyer ID (buyerId).
 * Broadcasts real-time events across Buyer, Leader, and Sakhi portals.
 */
const subscribersByGroup = new Map();
const subscribersByBuyer = new Map();

function addSubscriberToMap(registry, key, res) {
    if (!key) return () => {};
    if (!registry.has(key)) {
        registry.set(key, new Set());
    }
    const set = registry.get(key);
    set.add(res);

    return () => {
        set.delete(res);
        if (set.size === 0) {
            registry.delete(key);
        }
    };
}

function broadcastToRegistry(registry, key, metaKey, eventName, payload = {}) {
    if (!key) return;
    const set = registry.get(key);
    if (!set || set.size === 0) return;

    const data = JSON.stringify({
        type: eventName,
        [metaKey]: key,
        payload,
        timestamp: new Date().toISOString(),
    });

    for (const res of set) {
        try {
            res.write(`event: ${eventName}\n`);
            res.write(`data: ${data}\n\n`);
        } catch {
            set.delete(res);
        }
    }
}

function addSubscriber(gid, res) {
    return addSubscriberToMap(subscribersByGroup, gid, res);
}

function addBuyerSubscriber(buyerId, res) {
    return addSubscriberToMap(subscribersByBuyer, buyerId, res);
}

function emitGroupEvent(gid, eventType, payload = {}) {
    broadcastToRegistry(subscribersByGroup, gid, 'gid', eventType, payload);
}

function broadcastToGroup(gid, eventName, payload = {}) {
    emitGroupEvent(gid, eventName, payload);
}

function broadcastToBuyer(buyerId, eventName, payload = {}) {
    broadcastToRegistry(subscribersByBuyer, buyerId, 'buyerId', eventName, payload);
}

module.exports = {
    addSubscriber,
    addBuyerSubscriber,
    emitGroupEvent,
    broadcastToGroup,
    broadcastToBuyer,
};
