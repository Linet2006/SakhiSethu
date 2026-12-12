import { Database, X } from 'lucide-react';

export default function SchemaInspectorModal({
  isOpen,
  onClose,
  payload,
  orders = [],
  activeOrderId = null,
  onSelectOrder = null,
}) {
  if (!isOpen) return null;

  const activeOrder = orders.find((o) => o.id === activeOrderId) || null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
      <div className="bg-white rounded-2xl border border-earth-200 shadow-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-earth-200 flex items-center justify-between gap-3 bg-earth-50">
          <div className="flex items-center gap-2 min-w-0">
            <Database className="w-4 h-4 text-forest-700 shrink-0" />
            <h3 className="font-display text-base font-semibold text-slate-900 truncate">
              Live SakhiSetu PostgreSQL v2 Payload Inspector
            </h3>
            {activeOrder && (
              <span className="px-2 py-0.5 rounded-md bg-forest-800 text-white font-mono text-[11px] font-semibold shrink-0">
                {activeOrder.order_code}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {orders.length > 1 && onSelectOrder && (
              <select
                aria-label="Inspect order payload"
                value={activeOrderId || ''}
                onChange={(e) => onSelectOrder(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-earth-300 bg-white text-xs font-mono text-slate-800"
              >
                {orders.map((ord) => (
                  <option key={ord.id} value={ord.id}>
                    {ord.order_code} ({ord.status})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-earth-200 text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-3">
          <p className="text-xs text-slate-600">
            Live SQL-aligned records across all 10 tables in <code className="font-mono bg-earth-100 px-1 rounded">schema.sql</code> (v2):{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">buyers</code>,{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">shg_matching_profiles</code>,{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">bulk_orders</code>,{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">order_specifications</code>,{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">order_matching_preferences</code>,{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">order_shg_recommendations</code>,{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">order_quotes</code>,{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">order_samples</code>,{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">buyer_escrow_transactions</code>, and{' '}
            <code className="font-mono bg-earth-100 px-1 rounded">order_deliveries</code>.
          </p>
          <pre className="rounded-xl bg-slate-950 text-emerald-300 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
            {JSON.stringify(payload, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}
