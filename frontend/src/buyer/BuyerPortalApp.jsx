import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Database,
  Home,
  LogOut,
  MapPin,
  Phone,
  SlidersHorizontal,
  Store,
  User,
  X,
} from 'lucide-react';
import {
  CITY_COORDINATES,
  INITIAL_BUYERS,
  SHG_MATCHING_PROFILES,
} from './data/mockDatabase';
import {
  evaluateAndRankSHGs,
  inferOrderPreferences,
} from './engine/matchingEngine';
import {
  acceptBuyerQuote,
  clearBuyerToken,
  confirmBuyerDelivery,
  createBuyerOrder,
  fetchBuyerOrders,
  fetchLiveShgs,
  fundBuyerEscrow,
  getBuyerProfile,
  getBuyerToken,
  matchLiveShgs,
  rejectBuyerQuote,
  reviewBuyerSample,
  subscribeBuyerEvents,
  updateBuyerProfile,
} from './api/buyerApi';
import {
  clearPortalState,
  loadPortalState,
  savePortalState,
} from './utils/portalStorage';
import OtpLoginView from './components/OtpLoginView';
import OrderComposer from './components/OrderComposer';
import { addDaysIso } from './utils/specHelpers';
import AiIntelligenceHeader from './components/AiIntelligenceHeader';
import TweakBar from './components/TweakBar';
import ShgRecommendationList from './components/ShgRecommendationList';
import QuotesAndOrdersView from './components/QuotesAndOrdersView';
import SchemaInspectorModal from './components/SchemaInspectorModal';
import BuyerProfileDrawer from './components/BuyerProfileDrawer';
import { BuyerAIAssistant } from './marketplace/BuyerOrdersAndPayments';

function normalizeServerOrdersState(serverOrders = [], defaultGeo = null) {
  const flatOrders = [];
  const nextQuotes = [];
  const nextSamples = [];
  const nextEscrows = [];
  const nextDeliveries = [];
  const nextSpecsById = {};
  const nextInputsById = {};
  const nextGeosById = {};
  const nextPrefsById = {};
  const nextAiPrefsById = {};

  for (const ord of serverOrders) {
    if (ord.order_type === 'service_booking') {
      continue;
    }
    const cleanOrder = {
      ...ord,
      isPersisted: true,
    };
    flatOrders.push(cleanOrder);

    if (ord.specification) {
      nextSpecsById[ord.id] = ord.specification;
    }

    const geo = ord.preferences?.delivery_geo || defaultGeo || CITY_COORDINATES[0];
    nextGeosById[ord.id] = geo;
    nextInputsById[ord.id] = {
      title: ord.title,
      category: ord.category,
      quantity: ord.quantity,
      target_deadline: ord.target_deadline
        ? String(ord.target_deadline).slice(0, 10)
        : addDaysIso(14),
      sample_required: ord.sample_required !== false,
      requires_in_person_sample: Boolean(ord.preferences?.requires_in_person_sample),
      target_max_unit_price: ord.preferences?.target_max_unit_price ?? null,
    };

    if (ord.preferences) {
      nextPrefsById[ord.id] = ord.preferences;
      nextAiPrefsById[ord.id] = ord.preferences;
    }

    if (Array.isArray(ord.quotes)) {
      nextQuotes.push(...ord.quotes);
    }
    if (Array.isArray(ord.samples)) {
      nextSamples.push(...ord.samples);
    }
    if (Array.isArray(ord.escrow_transactions)) {
      nextEscrows.push(...ord.escrow_transactions);
    }
    if (ord.delivery) {
      nextDeliveries.push(ord.delivery);
    }
  }

  return {
    flatOrders,
    nextQuotes,
    nextSamples,
    nextEscrows,
    nextDeliveries,
    nextSpecsById,
    nextInputsById,
    nextGeosById,
    nextPrefsById,
    nextAiPrefsById,
  };
}

function createInitialOrderDraft(buyer) {
  const defaultCityIdx = Math.max(
    0,
    CITY_COORDINATES.findIndex((c) => c.city === buyer?.shipping_address?.city)
  );
  return {
    title: 'Assam Millet Pitha & Roasted Snack Corporate Hampers',
    category: 'FOOD',
    quantity: 800,
    targetDeadline: addDaysIso(12),
    sampleRequired: true,
    requiresInPersonSample: false,
    targetMaxUnitPrice: '150',
    deliveryCityIdx: defaultCityIdx,
  };
}

function createEmptySpecsDraft() {
  return {
    description: '',
    bhashiniSimulatedTag: false,
  };
}

export default function BuyerPortalApp() {
  const [hydrated] = useState(() => loadPortalState(INITIAL_BUYERS));
  const [authToken, setAuthToken] = useState(() => getBuyerToken());
  const [liveShgs, setLiveShgs] = useState(SHG_MATCHING_PROFILES);

  const [buyers, setBuyers] = useState(() => hydrated?.buyers || INITIAL_BUYERS);
  const [currentBuyer, setCurrentBuyer] = useState(() => {
    if (!getBuyerToken() || !hydrated?.currentBuyerId) return null;
    const pool = hydrated.buyers || INITIAL_BUYERS;
    return pool.find((b) => b.id === hydrated.currentBuyerId) || null;
  });

  // 3-step navigation: 1 = Order Details, 2 = AI Matches, 3 = Quotes & Orders
  const [activeStep, setActiveStep] = useState(() => hydrated?.activeStep || 1);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Multi-order state + per-order engine & UI maps
  const [orders, setOrders] = useState(() => hydrated?.orders || []);
  const [activeOrderId, setActiveOrderId] = useState(() => hydrated?.activeOrderId || null);
  const [isDraftingNewOrder, setIsDraftingNewOrder] = useState(() =>
    hydrated?.orders?.length ? Boolean(hydrated?.isDraftingNewOrder) : true
  );
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [actionBannerError, setActionBannerError] = useState('');
  const [liveMatchByOrderId, setLiveMatchByOrderId] = useState({});
  const matchSeqRef = useRef(0);

  // Preserved draft state for Step 1 (so "Edit Order" keeps form inputs & media previews)
  const [draftOrder, setDraftOrder] = useState(() => {
    if (hydrated?.draftOrder) return hydrated.draftOrder;
    const initialBuyer = hydrated?.currentBuyerId
      ? (hydrated.buyers || INITIAL_BUYERS).find((b) => b.id === hydrated.currentBuyerId) || null
      : null;
    return createInitialOrderDraft(initialBuyer);
  });
  const [draftSpecs, setDraftSpecs] = useState(
    () => hydrated?.draftSpecs || createEmptySpecsDraft()
  );
  const [mediaAttachments, setMediaAttachments] = useState(() => hydrated?.mediaAttachments || []);
  const activeObjectUrlsRef = useRef(new Set());

  const [orderInputsById, setOrderInputsById] = useState(() => hydrated?.orderInputsById || {});
  const [deliveryGeosById, setDeliveryGeosById] = useState(() => hydrated?.deliveryGeosById || {});
  const [orderSpecsById, setOrderSpecsById] = useState(() => hydrated?.orderSpecsById || {});
  const [aiBaselinePrefsById, setAiBaselinePrefsById] = useState(
    () => hydrated?.aiBaselinePrefsById || {}
  );
  const [activePrefsById, setActivePrefsById] = useState(() => hydrated?.activePrefsById || {});
  const [isOverriddenById, setIsOverriddenById] = useState(() => hydrated?.isOverriddenById || {});
  const [buyerActionsById, setBuyerActionsById] = useState(() => hydrated?.buyerActionsById || {});

  // Relational tables across all buyer orders (Tables 7 to 10)
  const [requestedQuotes, setRequestedQuotes] = useState(() => hydrated?.requestedQuotes || []);
  const [orderSamples, setOrderSamples] = useState(() => hydrated?.orderSamples || []);
  const [escrowTransactions, setEscrowTransactions] = useState(
    () => hydrated?.escrowTransactions || []
  );
  const [orderDeliveries, setOrderDeliveries] = useState(() => hydrated?.orderDeliveries || []);

  const [showSchemaModal, setShowSchemaModal] = useState(false);
  const navigate = useNavigate();
  const [showProfileDrawer, setShowProfileDrawer] = useState(false);
  const [orderCounter, setOrderCounter] = useState(() => hydrated?.orderCounter || 105);

  // Bottom-right quote & SSE toast notification
  const [quoteToast, setQuoteToast] = useState(null);
  const toastTimerRef = useRef(null);
  const buyerShippingRef = useRef(currentBuyer?.shipping_address || CITY_COORDINATES[0]);

  useEffect(() => {
    if (currentBuyer?.shipping_address) {
      buyerShippingRef.current = currentBuyer.shipping_address;
    }
  }, [currentBuyer?.shipping_address]);

  const showToast = useCallback((shgName, message = null, targetStep = 3) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setQuoteToast({ shgName, message, targetStep });
    toastTimerRef.current = setTimeout(() => {
      setQuoteToast(null);
    }, 6500);
  }, []);

  const syncOrdersFromServer = useCallback(
    async (preferredOrderId = null) => {
      if (!getBuyerToken()) return [];
      const data = await fetchBuyerOrders();
      const serverOrders = Array.isArray(data?.orders) ? data.orders : [];
      const normalized = normalizeServerOrdersState(
        serverOrders,
        buyerShippingRef.current || CITY_COORDINATES[0]
      );

      setOrders((prev) => {
        const unsavedDrafts = prev.filter((o) => o.isPersisted === false);
        return [...normalized.flatOrders, ...unsavedDrafts];
      });
      setRequestedQuotes(normalized.nextQuotes);
      setOrderSamples(normalized.nextSamples);
      setEscrowTransactions(normalized.nextEscrows);
      setOrderDeliveries(normalized.nextDeliveries);
      setOrderSpecsById((prev) => ({ ...prev, ...normalized.nextSpecsById }));
      setOrderInputsById((prev) => ({ ...prev, ...normalized.nextInputsById }));
      setDeliveryGeosById((prev) => ({ ...prev, ...normalized.nextGeosById }));
      setActivePrefsById((prev) => ({ ...prev, ...normalized.nextPrefsById }));
      setAiBaselinePrefsById((prev) => ({ ...prev, ...normalized.nextAiPrefsById }));

      if (preferredOrderId) {
        setActiveOrderId(preferredOrderId);
      } else {
        setActiveOrderId((prevId) => {
          if (prevId && normalized.flatOrders.some((o) => o.id === prevId)) {
            return prevId;
          }
          return normalized.flatOrders[0]?.id || prevId;
        });
      }
      return serverOrders;
    },
    []
  );

  // Hydrate Buyer profile, live SHGs, and orders when JWT exists
  useEffect(() => {
    if (!authToken) return undefined;
    let active = true;

    (async () => {
      try {
        const [meRes, shgsRes] = await Promise.all([
          getBuyerProfile(),
          fetchLiveShgs().catch(() => null),
        ]);
        if (!active) return;

        if (meRes?.buyer) {
          setCurrentBuyer(meRes.buyer);
          setBuyers((prev) => {
            const exists = prev.some((b) => b.id === meRes.buyer.id);
            return exists
              ? prev.map((b) => (b.id === meRes.buyer.id ? meRes.buyer : b))
              : [meRes.buyer, ...prev];
          });
        }
        if (shgsRes?.shgs?.length) {
          setLiveShgs(shgsRes.shgs);
        }
        await syncOrdersFromServer();
      } catch (err) {
        if (!active) return;
        if (err?.status === 401) {
          clearBuyerToken();
          setAuthToken(null);
          setCurrentBuyer(null);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [authToken, syncOrdersFromServer]);

  // Subscribe to real-time Buyer SSE events (/api/sync/buyer/stream)
  useEffect(() => {
    if (!authToken || !currentBuyer) return undefined;

    const unsubscribe = subscribeBuyerEvents(authToken, (eventType, payload) => {
      if (eventType === 'CONNECTED') return;

      syncOrdersFromServer().catch(() => {});

      if (eventType === 'QUOTE_SUBMITTED') {
        showToast(
          payload.shgName || 'SHG Work Leader',
          `Itemized quote received (${payload.orderCode || 'Order'} • ₹${payload.unitPrice ?? ''}/unit)`,
          3
        );
      } else if (eventType === 'SAMPLE_SUBMITTED') {
        showToast(
          payload.orderCode || 'Sample Upload',
          `Sample v${payload.versionNumber || 1} proof uploaded for review`,
          3
        );
      } else if (eventType === 'ORDER_DISPATCHED') {
        showToast(
          payload.orderCode || 'Dispatch Update',
          `Order dispatched via ${payload.logisticsPartner || 'Logistics'}${payload.trackingNumber ? ` (${payload.trackingNumber})` : ''}`,
          3
        );
      } else if (eventType === 'DELIVERY_CONFIRMED') {
        showToast(
          payload.orderCode || 'Delivery Settled',
          `Delivery confirmation recorded (${payload.signoffStatus || 'ACCEPTED'})`,
          3
        );
      }
    });

    return () => {
      unsubscribe();
    };
  }, [authToken, currentBuyer, syncOrdersFromServer, showToast]);

  const registerObjectUrl = (blob) => {
    const url = URL.createObjectURL(blob);
    activeObjectUrlsRef.current.add(url);
    return url;
  };

  const revokeObjectUrl = (url) => {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
      activeObjectUrlsRef.current.delete(url);
    }
  };

  const revokeAllObjectUrls = () => {
    activeObjectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    activeObjectUrlsRef.current.clear();
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      revokeAllObjectUrls();
    };
  }, []);

  // Auto-persist full portal state to localStorage (safely serialized)
  useEffect(() => {
    savePortalState({
      buyers,
      currentBuyerId: currentBuyer?.id || null,
      activeStep,
      orderCounter,
      orders,
      activeOrderId,
      isDraftingNewOrder,
      draftOrder,
      draftSpecs,
      mediaAttachments,
      orderInputsById,
      deliveryGeosById,
      orderSpecsById,
      aiBaselinePrefsById,
      activePrefsById,
      isOverriddenById,
      buyerActionsById,
      requestedQuotes,
      orderSamples,
      escrowTransactions,
      orderDeliveries,
    });
  }, [
    buyers,
    currentBuyer,
    activeStep,
    orderCounter,
    orders,
    activeOrderId,
    isDraftingNewOrder,
    draftOrder,
    draftSpecs,
    mediaAttachments,
    orderInputsById,
    deliveryGeosById,
    orderSpecsById,
    aiBaselinePrefsById,
    activePrefsById,
    isOverriddenById,
    buyerActionsById,
    requestedQuotes,
    orderSamples,
    escrowTransactions,
    orderDeliveries,
  ]);

  const buyerOrders = useMemo(
    () => (currentBuyer ? orders.filter((o) => o.buyer_id === currentBuyer.id) : []),
    [orders, currentBuyer]
  );

  const activeOrder = useMemo(() => {
    if (buyerOrders.length === 0) return null;
    return buyerOrders.find((o) => o.id === activeOrderId) || buyerOrders[0];
  }, [buyerOrders, activeOrderId]);

  const activeOrderInput = activeOrder ? orderInputsById[activeOrder.id] || null : null;
  const activeDeliveryGeo = activeOrder ? deliveryGeosById[activeOrder.id] || null : null;
  const activeSpecs = activeOrder ? orderSpecsById[activeOrder.id] ?? null : null;
  const aiBaselinePreferences = activeOrder ? aiBaselinePrefsById[activeOrder.id] || null : null;
  const activePreferences = activeOrder ? activePrefsById[activeOrder.id] || null : null;
  const isOverridden = activeOrder ? Boolean(isOverriddenById[activeOrder.id]) : false;
  const buyerActions = useMemo(
    () => (activeOrder ? buyerActionsById[activeOrder.id] || {} : {}),
    [activeOrder, buyerActionsById]
  );

  const buyerOrderIds = useMemo(() => new Set(buyerOrders.map((o) => o.id)), [buyerOrders]);
  const buyerRequestedQuotes = useMemo(
    () => requestedQuotes.filter((q) => buyerOrderIds.has(q.order_id)),
    [requestedQuotes, buyerOrderIds]
  );

  const goToStep = (stepNumber) => {
    setActiveStep(stepNumber);
    if (typeof window !== 'undefined' && window.scrollTo) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleLoginSuccess = async (buyer, isNew, token = null) => {
    const resolvedToken = token || getBuyerToken();
    if (isNew) {
      setBuyers((prev) => {
        const exists = prev.some((b) => b.id === buyer.id);
        return exists ? prev.map((b) => (b.id === buyer.id ? buyer : b)) : [...prev, buyer];
      });
    }
    setCurrentBuyer(buyer);
    if (resolvedToken) {
      setAuthToken(resolvedToken);
    }
    setIsDraftingNewOrder(true);
    setDraftOrder(createInitialOrderDraft(buyer));
    setDraftSpecs(createEmptySpecsDraft());
    setActionBannerError('');
    setActiveStep(1);
    if (resolvedToken) {
      syncOrdersFromServer().catch(() => {});
    }
  };

  const handleLogout = () => {
    clearBuyerToken();
    setAuthToken(null);
    revokeAllObjectUrls();
    setMediaAttachments([]);
    setCurrentBuyer(null);
    setShowProfileDrawer(false);
    setQuoteToast(null);
    setActionBannerError('');
    setActiveStep(1);
  };

  const handleResetDemo = () => {
    clearBuyerToken();
    setAuthToken(null);
    revokeAllObjectUrls();
    clearPortalState();
    setBuyers(INITIAL_BUYERS);
    setLiveShgs(SHG_MATCHING_PROFILES);
    setCurrentBuyer(null);
    setOrders([]);
    setActiveOrderId(null);
    setIsDraftingNewOrder(true);
    setDraftOrder(createInitialOrderDraft(null));
    setDraftSpecs(createEmptySpecsDraft());
    setMediaAttachments([]);
    setOrderInputsById({});
    setDeliveryGeosById({});
    setOrderSpecsById({});
    setAiBaselinePrefsById({});
    setActivePrefsById({});
    setIsOverriddenById({});
    setBuyerActionsById({});
    setLiveMatchByOrderId({});
    setRequestedQuotes([]);
    setOrderSamples([]);
    setEscrowTransactions([]);
    setOrderDeliveries([]);
    setOrderCounter(105);
    setShowProfileDrawer(false);
    setShowSchemaModal(false);
    setQuoteToast(null);
    setActionBannerError('');
    setActiveStep(1);
  };

  const handleSaveBuyerProfile = async (updatedBuyer) => {
    const res = await updateBuyerProfile({
      contact_name: updatedBuyer.contact_name,
      shipping_address: updatedBuyer.shipping_address,
      billing_address: updatedBuyer.billing_address,
    });
    const stamped = res?.buyer || { ...updatedBuyer, updated_at: new Date().toISOString() };
    setCurrentBuyer(stamped);
    setBuyers((prev) => prev.map((b) => (b.id === stamped.id ? stamped : b)));
  };

  const handleStartNewOrder = () => {
    revokeAllObjectUrls();
    setMediaAttachments([]);
    setDraftOrder(createInitialOrderDraft(currentBuyer));
    setDraftSpecs(createEmptySpecsDraft());
    setIsDraftingNewOrder(true);
    goToStep(1);
  };

  const handleEditOrderFromStep2 = () => {
    if (activeOrder && activeOrderInput) {
      setDraftOrder(activeOrderInput);
      setDraftSpecs({
        description: activeSpecs?.description || '',
        bhashiniSimulatedTag: false,
      });
      setIsDraftingNewOrder(false);
    }
    goToStep(1);
  };

  const handleSelectOrder = (orderId) => {
    setActiveOrderId(orderId);
    setIsDraftingNewOrder(false);
  };

  const handlePlaceOrder = async ({ order, deliveryGeo, specifications, submitDirectly = false }) => {
    setActionBannerError('');
    setIsSubmittingOrder(true);
    try {
      const matchResp = await matchLiveShgs({
        order,
        delivery_geo: deliveryGeo,
        specifications,
        preferences: null,
      });

      const rankedMatches = matchResp?.results?.rankedMatches || [];
      const effectivePrefs =
        matchResp?.preferences || inferOrderPreferences(order, deliveryGeo, specifications);

      if (submitDirectly) {
        const liveTargets = rankedMatches.filter((m) => m.has_live_group);
        const targetShgIds = (liveTargets.length > 0 ? liveTargets.slice(0, 1) : rankedMatches.slice(0, 1)).map(
          (m) => m.shg_id
        );
        const created = await createBuyerOrder({
          title: order.title,
          category: order.category,
          quantity: order.quantity,
          target_deadline: order.target_deadline,
          sample_required: order.sample_required,
          target_max_unit_price: order.target_max_unit_price ?? null,
          delivery_geo: deliveryGeo,
          specifications,
          preferences: effectivePrefs,
          recommendations: rankedMatches.slice(0, 15),
          targetShgIds,
        });
        const newId = created?.order?.id;
        setOrders((prev) => prev.filter((o) => o.isPersisted !== false));
        setIsDraftingNewOrder(false);
        await syncOrdersFromServer(newId);
        showToast(
          created?.order?.order_code || 'Bulk Order Submitted',
          `Order saved in PostgreSQL & quote request dispatched${targetShgIds.length ? '' : ''}.`,
          3
        );
        goToStep(3);
        return;
      }

      const nowIso = new Date().toISOString();
      const canEditDraft =
        !isDraftingNewOrder && activeOrder && activeOrder.isPersisted === false;
      const draftId = canEditDraft
        ? activeOrder.id
        : `draft-${Date.now()}`;
      const orderCode = canEditDraft ? activeOrder.order_code : `ORD-${orderCounter}`;
      if (!canEditDraft) {
        setOrderCounter((c) => c + 1);
      }

      const draftOrderRecord = {
        id: draftId,
        order_code: orderCode,
        buyer_id: currentBuyer.id,
        assigned_shg_id: null,
        title: order.title,
        category: order.category,
        quantity: order.quantity,
        target_deadline: order.target_deadline,
        sample_required: order.sample_required,
        agreed_unit_price: null,
        buyer_fee_percent: 5.0,
        buyer_fee_amount: null,
        total_buyer_payable: null,
        status: 'OPEN_FOR_MATCH',
        isPersisted: false,
        created_at: nowIso,
        updated_at: nowIso,
      };

      setOrders((prev) => [
        draftOrderRecord,
        ...prev.filter((o) => o.id !== draftId && o.isPersisted !== false),
      ]);
      setActiveOrderId(draftId);
      setIsDraftingNewOrder(false);
      setOrderInputsById((prev) => ({ ...prev, [draftId]: order }));
      setDeliveryGeosById((prev) => ({ ...prev, [draftId]: deliveryGeo }));
      setOrderSpecsById((prev) => ({ ...prev, [draftId]: specifications }));
      setAiBaselinePrefsById((prev) => ({ ...prev, [draftId]: effectivePrefs }));
      setActivePrefsById((prev) => ({ ...prev, [draftId]: effectivePrefs }));
      setIsOverriddenById((prev) => ({ ...prev, [draftId]: false }));
      setLiveMatchByOrderId((prev) => ({ ...prev, [draftId]: matchResp?.results || null }));
      if (!canEditDraft) {
        setBuyerActionsById((prev) => ({ ...prev, [draftId]: {} }));
      }
      setShowMobileFilters(false);
      goToStep(2);
    } catch (err) {
      setActionBannerError(err.message || 'Failed to match or create order.');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const runLiveRematch = (orderObj, orderInputObj, deliveryGeoObj, specsObj, prefsObj) => {
    const seq = ++matchSeqRef.current;
    matchLiveShgs({
      order: orderInputObj || {
        title: orderObj.title,
        category: orderObj.category,
        quantity: orderObj.quantity,
        target_deadline: orderObj.target_deadline,
        sample_required: orderObj.sample_required,
        target_max_unit_price: prefsObj?.target_max_unit_price ?? null,
      },
      delivery_geo: deliveryGeoObj,
      specifications: specsObj,
      preferences: prefsObj,
    })
      .then((res) => {
        if (seq !== matchSeqRef.current) return;
        if (res?.results) {
          setLiveMatchByOrderId((prev) => ({ ...prev, [orderObj.id]: res.results }));
        }
      })
      .catch(() => {
        // Keep optimistic local matching fallback if offline
      });
  };

  const handleSpecificationsLiveChange = (nextSpecs) => {
    if (isDraftingNewOrder || !activeOrder || !activeOrderInput) return;
    setOrderSpecsById((prev) => {
      if (JSON.stringify(prev[activeOrder.id]) === JSON.stringify(nextSpecs)) return prev;
      return { ...prev, [activeOrder.id]: nextSpecs };
    });
    const nextInferred = inferOrderPreferences(activeOrderInput, activeDeliveryGeo, nextSpecs);
    setAiBaselinePrefsById((prev) => ({ ...prev, [activeOrder.id]: nextInferred }));
    if (!isOverridden) {
      setActivePrefsById((prev) => ({ ...prev, [activeOrder.id]: nextInferred }));
    }
  };

  const handlePreferencesOverride = (nextPrefs) => {
    if (!activeOrder) return;
    setActivePrefsById((prev) => ({ ...prev, [activeOrder.id]: nextPrefs }));
    setIsOverriddenById((prev) => ({ ...prev, [activeOrder.id]: true }));
    runLiveRematch(activeOrder, activeOrderInput, activeDeliveryGeo, activeSpecs, nextPrefs);
  };

  const handleResetToAi = () => {
    if (activeOrder && aiBaselinePreferences) {
      setActivePrefsById((prev) => ({ ...prev, [activeOrder.id]: aiBaselinePreferences }));
      setIsOverriddenById((prev) => ({ ...prev, [activeOrder.id]: false }));
      runLiveRematch(
        activeOrder,
        activeOrderInput,
        activeDeliveryGeo,
        activeSpecs,
        aiBaselinePreferences
      );
    }
  };

  const matchingResult = useMemo(() => {
    if (!activeOrder || !activePreferences) return null;
    if (liveMatchByOrderId[activeOrder.id]) {
      return liveMatchByOrderId[activeOrder.id];
    }
    return evaluateAndRankSHGs({
      order: activeOrder,
      preferences: activePreferences,
      shgProfiles: liveShgs,
      specifications: activeSpecs,
    });
  }, [activeOrder, activePreferences, activeSpecs, liveMatchByOrderId, liveShgs]);

  const qualifiedVisibleCount = useMemo(() => {
    if (!matchingResult) return 0;
    return matchingResult.rankedMatches.filter(
      (m) => buyerActions[m.shg_id] !== 'DISMISSED'
    ).length;
  }, [matchingResult, buyerActions]);

  const handleBuyerAction = async (shg, action) => {
    if (!activeOrder) return;
    setBuyerActionsById((prev) => ({
      ...prev,
      [activeOrder.id]: {
        ...(prev[activeOrder.id] || {}),
        [shg.shg_id]: action,
      },
    }));

    if (action === 'REQUESTED_QUOTE') {
      setActionBannerError('');
      setIsSubmittingOrder(true);
      try {
        const existingQuote =
          activeOrder.isPersisted !== false &&
          requestedQuotes.find(
            (q) => q.order_id === activeOrder.id && q.shg_id === shg.shg_id
          );
        if (existingQuote) {
          goToStep(3);
          return;
        }

        const shortlistedIds = Object.entries(buyerActions)
          .filter(([, act]) => act === 'SHORTLISTED')
          .map(([id]) => id);
        const targetShgIds = Array.from(new Set([...shortlistedIds, shg.shg_id]));

        const created = await createBuyerOrder({
          title: activeOrder.title,
          category: activeOrder.category,
          quantity: activeOrder.quantity,
          target_deadline: activeOrder.target_deadline,
          sample_required: activeOrder.sample_required,
          target_max_unit_price: activeOrderInput?.target_max_unit_price ?? null,
          delivery_geo: activeDeliveryGeo,
          specifications: activeSpecs,
          preferences: activePreferences,
          recommendations: (matchingResult?.rankedMatches || []).slice(0, 15),
          targetShgIds,
        });

        const persistedOrderId = created?.order?.id;
        setOrders((prev) => prev.filter((o) => o.isPersisted !== false));
        await syncOrdersFromServer(persistedOrderId);
        showToast(
          shg.shg_name,
          `Order ${created?.order?.order_code || ''} saved & quote sent`,
          3
        );
        goToStep(3);
      } catch (err) {
        setActionBannerError(err.message || 'Failed to create order & request quote.');
      } finally {
        setIsSubmittingOrder(false);
      }
    }
  };

  const handleRejectQuote = async (quoteId) => {
    if (!activeOrder) return;
    await rejectBuyerQuote(activeOrder.id, quoteId);
    await syncOrdersFromServer(activeOrder.id);
  };

  const handleAcceptQuote = async (quoteId) => {
    if (!activeOrder) return;
    await acceptBuyerQuote(activeOrder.id, quoteId);
    await syncOrdersFromServer(activeOrder.id);
  };

  const handleApproveSample = async (sampleId) => {
    if (!activeOrder) return;
    await reviewBuyerSample(activeOrder.id, sampleId, {
      decision: 'APPROVE',
      feedback: null,
    });
    await syncOrdersFromServer(activeOrder.id);
  };

  const handleRequestSampleRevision = async (sampleId, buyerFeedback) => {
    if (!activeOrder) return;
    await reviewBuyerSample(activeOrder.id, sampleId, {
      decision: 'REVISION_REQUESTED',
      feedback: buyerFeedback,
    });
    await syncOrdersFromServer(activeOrder.id);
  };

  const handleRejectSample = async (sampleId) => {
    if (!activeOrder) return;
    await reviewBuyerSample(activeOrder.id, sampleId, {
      decision: 'REJECT',
      feedback: 'Sample rejected by buyer.',
    });
    await syncOrdersFromServer(activeOrder.id);
  };

  const handleSimulateKycVerified = async () => {
    if (!currentBuyer) return;
    const res = await updateBuyerProfile({ kyc_status: 'VERIFIED' });
    const updatedBuyer = res?.buyer || {
      ...currentBuyer,
      kyc_status: 'VERIFIED',
      updated_at: new Date().toISOString(),
    };
    setCurrentBuyer(updatedBuyer);
    setBuyers((prev) => prev.map((b) => (b.id === updatedBuyer.id ? updatedBuyer : b)));
  };

  const handleLockEscrowFunds = async () => {
    if (!activeOrder || !currentBuyer) return;
    const idempotencyKey = `escrow-${activeOrder.order_code}-${activeOrder.assigned_shg_id || activeOrder.id}`;
    await fundBuyerEscrow(activeOrder.id, {
      idempotencyKey,
      paymentMethod: 'RBI_ESCROW_UPI_NEFT',
    });
    await syncOrdersFromServer(activeOrder.id);
  };

  const handleSubmitDeliverySignOff = async (action, acceptedUnits, buyerRemarks, slipFile = null) => {
    if (!activeOrder) return;
    const signoffStatus =
      action === 'ACCEPT' || action === 'ACCEPTED'
        ? 'ACCEPTED'
        : action === 'REJECT' || action === 'REJECTED'
          ? 'REJECTED'
          : 'PARTIAL_DISPUTE';
    await confirmBuyerDelivery(activeOrder.id, {
      signoffStatus,
      acceptedUnits,
      file: slipFile || undefined,
      notes: buyerRemarks,
    });
    await syncOrdersFromServer(activeOrder.id);
  };

  const handlePromoteSuggestedCert = (cert) => {
    if (!activePreferences) return;
    const current = activePreferences.required_certifications || [];
    if (current.some((c) => c.toLowerCase() === cert.toLowerCase())) return;
    handlePreferencesOverride({
      ...activePreferences,
      required_certifications: [...current, cert],
    });
  };

  if (authToken && !currentBuyer) {
    return (
      <div className="min-h-screen bg-earth-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-earth-200 px-6 py-5 shadow-sm text-center space-y-2">
          <div className="w-8 h-8 rounded-xl bg-forest-800 text-saffron-300 flex items-center justify-center font-display font-bold mx-auto">
            S
          </div>
          <p className="text-sm font-semibold text-slate-900">Connecting to Buyer Portal...</p>
          <p className="text-xs text-slate-500">Loading your orders and verified Kamrup SHG directory</p>
        </div>
      </div>
    );
  }

  if (!currentBuyer) {
    return <OtpLoginView buyers={buyers} onLoginSuccess={handleLoginSuccess} />;
  }

  const schemaPayload = activeOrder
    ? {
        buyers: [
          {
            id: currentBuyer.id,
            contact_name: currentBuyer.contact_name,
            phone: currentBuyer.phone,
            shipping_address: currentBuyer.shipping_address,
            billing_address: currentBuyer.billing_address,
            kyc_status: currentBuyer.kyc_status,
            created_at: currentBuyer.created_at,
            updated_at: currentBuyer.updated_at,
          },
        ],
        shg_matching_profiles: (matchingResult?.rankedMatches || []).map((m) => ({
          shg_id: m.shg_id,
          primary_category: m.primary_category,
          specialties: m.specialties,
          base_geo: m.base_geo,
          district: m.district,
          state: m.state,
          cluster_federation_id: m.cluster_federation_id,
          price_tier: m.price_tier,
          avg_quality_score: m.avg_quality_score,
          defect_rate_pct: m.defect_rate_pct,
          on_time_delivery_pct: m.on_time_delivery_pct,
          completed_orders_count: m.completed_orders_count,
          monthly_unit_capacity: m.monthly_unit_capacity,
          current_available_capacity: m.current_available_capacity,
          certifications: m.certifications,
          is_active: m.is_active,
          updated_at: m.updated_at,
        })),
        bulk_orders: [activeOrder],
        order_specifications: activeSpecs,
        order_matching_preferences: activePreferences
          ? {
              order_id: activeOrder.id,
              priority_mode: activePreferences.priority_mode,
              weight_quality: activePreferences.weight_quality,
              weight_cost: activePreferences.weight_cost,
              weight_speed: activePreferences.weight_speed,
              weight_proximity: activePreferences.weight_proximity,
              target_max_unit_price: activePreferences.target_max_unit_price,
              is_perishable_or_fragile: activePreferences.is_perishable_or_fragile,
              requires_in_person_sample: activePreferences.requires_in_person_sample,
              required_certifications: activePreferences.required_certifications,
              location_rule: activePreferences.location_rule,
              delivery_geo: activePreferences.delivery_geo,
              max_distance_km: activePreferences.max_distance_km,
              preferred_districts: activePreferences.preferred_districts,
              preferred_states: activePreferences.preferred_states,
            }
          : null,
        order_shg_recommendations: (matchingResult?.rankedMatches || []).map((m) => ({
          order_id: activeOrder.id,
          shg_id: m.shg_id,
          rank_position: m.rank_position,
          overall_match_score: m.overall_match_score,
          distance_km: m.distance_km,
          est_transit_days: m.est_transit_days,
          buyer_action: buyerActions[m.shg_id] || 'SHOWN',
          match_reasons: m.match_reasons,
        })),
        order_quotes: requestedQuotes
          .filter((q) => q.order_id === activeOrder.id)
          .map((q) => ({
            id: q.id,
            order_id: q.order_id,
            shg_id: q.shg_id,
            material_cost_per_unit: q.material_cost_per_unit,
            labour_cost_per_unit: q.labour_cost_per_unit,
            shg_margin_per_unit: q.shg_margin_per_unit,
            unit_price: q.unit_price,
            proposed_delivery_date: q.proposed_delivery_date,
            quote_status: q.quote_status,
            buyer_notes: q.buyer_notes,
            created_at: q.created_at,
          })),
        order_samples: orderSamples
          .filter((s) => s.order_id === activeOrder.id)
          .map((s) => ({
            id: s.id,
            order_id: s.order_id,
            shg_id: s.shg_id,
            version_number: s.version_number,
            sample_media_urls: s.sample_media_urls,
            courier_tracking_id: s.courier_tracking_id,
            status: s.sample_status || s.status,
            buyer_feedback: s.buyer_feedback,
            reviewed_at: s.reviewed_at,
            created_at: s.created_at,
          })),
        buyer_escrow_transactions: escrowTransactions
          .filter((tx) => tx.order_id === activeOrder.id)
          .map((tx) => ({
            id: tx.id,
            order_id: tx.order_id,
            buyer_id: tx.buyer_id,
            idempotency_key: tx.idempotency_key,
            payment_partner: tx.payment_partner,
            partner_escrow_ref: tx.partner_escrow_ref,
            order_value_amount: tx.order_value_amount,
            facilitation_fee_amount: tx.facilitation_fee_amount,
            total_locked_amount: tx.total_locked_amount,
            escrow_status: tx.escrow_status,
            funded_at: tx.funded_at,
            settled_at: tx.settled_at,
            created_at: tx.created_at,
          })),
        order_deliveries: orderDeliveries
          .filter((d) => d.order_id === activeOrder.id)
          .map((d) => ({
            id: d.id,
            order_id: d.order_id,
            qc_report_id: d.qc_report_id,
            qc_passed_units: d.qc_passed_units,
            dispatched_units: d.dispatched_units,
            logistics_partner: d.logistics_partner,
            tracking_number: d.tracking_number,
            dispatched_at: d.dispatched_at,
            delivered_at: d.delivered_at,
            accepted_units: d.accepted_units,
            signed_slip_url: d.signed_delivery_slip_url || d.signed_slip_url,
            buyer_signoff_status: d.buyer_signoff_status,
            buyer_remarks: d.buyer_remarks,
          })),
      }
    : {
        buyers: [currentBuyer],
        shg_matching_profiles: [],
        bulk_orders: [],
        order_specifications: null,
        order_matching_preferences: null,
        order_shg_recommendations: [],
        order_quotes: [],
        order_samples: [],
        buyer_escrow_transactions: [],
        order_deliveries: [],
      };

  const steps = [
    {
      num: 1,
      label: 'Order Details',
      disabled: false,
      badge: null,
    },
    {
      num: 2,
      label: 'AI Matches',
      disabled: !activeOrder,
      badge: activeOrder ? qualifiedVisibleCount : null,
      disabledHint: 'Submit an order in Step 1 first',
    },
    {
      num: 3,
      label: 'Quotes & Orders',
      disabled: false,
      badge: buyerRequestedQuotes.length,
    },
    {
      num: 4,
      label: 'AI Discovery',
      disabled: false,
      badge: 'AI',
    },
  ];

  return (
    <div className="min-h-screen bg-earth-50 flex flex-col">
      {/* Slim Top Header + 3-Step Workspace Stepper */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-earth-200 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Left: Brand + Pilot Badge */}
          <Link
            to="/"
            title="Back to SakhiSetu Home"
            className="flex items-center gap-2.5 shrink-0 hover:opacity-90 transition"
          >
            <div className="w-8 h-8 rounded-xl bg-forest-800 text-saffron-300 flex items-center justify-center font-display font-bold text-base">
              S
            </div>
            <div className="hidden sm:block">
              <div className="font-display font-bold text-slate-900 leading-none text-sm flex items-center gap-2">
                SakhiSetu
                <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-full bg-forest-50 border border-forest-200 text-[10px] font-sans font-semibold text-forest-800">
                  Kamrup, Assam NRLM Pilot (60 Verified SHGs)
                </span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Buyer Portal</div>
            </div>
          </Link>

          {/* Center: Desktop 3-Step Navigation Bar */}
          <nav aria-label="Buyer workspace steps" className="hidden md:flex items-center gap-1.5 bg-earth-50 border border-earth-200 rounded-xl p-1">
            {steps.map((s) => {
              const isCurrent = activeStep === s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  disabled={s.disabled}
                  title={s.disabled ? s.disabledHint : undefined}
                  onClick={() => !s.disabled && goToStep(s.num)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    isCurrent
                      ? 'bg-forest-800 text-white shadow-sm'
                      : s.disabled
                        ? 'text-slate-400 cursor-not-allowed'
                        : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                      isCurrent
                        ? 'bg-saffron-500 text-white'
                        : s.disabled
                          ? 'bg-earth-200 text-slate-400'
                          : 'bg-earth-200 text-slate-700'
                    }`}
                  >
                    {s.num}
                  </span>
                  <span>{s.label}</span>
                  {s.badge !== null && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                        isCurrent
                          ? 'bg-white/20 text-white'
                          : 'bg-forest-100 text-forest-800'
                      }`}
                    >
                      {s.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Portal Navigation + Dev SQL Button + Profile + Logout */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/buyer/marketplace"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-saffron-300 bg-saffron-50 hover:bg-saffron-100 text-[11px] font-semibold text-saffron-900 transition"
            >
              <Store className="w-3 h-3 text-saffron-700" />
              <span className="hidden lg:inline">Service Marketplace</span>
              <span className="lg:hidden">Book SHG</span>
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-earth-200/80 hover:bg-earth-50 text-[11px] font-medium text-slate-600 hover:text-slate-900 transition"
            >
              <Home className="w-3 h-3 text-forest-700" />
              <span>Home</span>
            </Link>
            <Link
              to="/auth"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-earth-200/80 hover:bg-earth-50 text-[11px] font-medium text-slate-600 hover:text-slate-900 transition"
            >
              Switch Portal
            </Link>
            <button
              type="button"
              onClick={() => setShowSchemaModal(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-earth-200/80 hover:bg-earth-50 text-[11px] font-medium text-slate-500 hover:text-slate-800 transition"
            >
              <Database className="w-3 h-3 text-slate-400" />
              View SQL Payload (Dev)
            </button>

            <div className="flex items-center gap-2 pl-2.5 border-l border-earth-200">
              <button
                type="button"
                onClick={() => setShowProfileDrawer(true)}
                title="Open Buyer Profile, Shipping/Billing Addresses & KYC"
                className="flex items-center gap-2 rounded-xl px-2.5 py-1 hover:bg-earth-50 border border-transparent hover:border-earth-200 transition text-right"
              >
                <div className="w-7 h-7 rounded-lg bg-forest-50 border border-forest-200 flex items-center justify-center sm:hidden">
                  <User className="w-3.5 h-3.5 text-forest-800" />
                </div>
                <div className="hidden sm:block">
                  <div className="text-xs font-semibold text-slate-900 flex items-center justify-end gap-1.5">
                    {currentBuyer.contact_name}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        currentBuyer.kyc_status === 'VERIFIED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      KYC {currentBuyer.kyc_status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-end gap-2 tabular-nums">
                    <span className="inline-flex items-center gap-0.5">
                      <Phone className="w-3 h-3" /> {currentBuyer.phone}
                    </span>
                    <span className="inline-flex items-center gap-0.5">
                      <MapPin className="w-3 h-3" /> {currentBuyer.shipping_address?.city}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
              </button>

              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="p-2 rounded-xl border border-earth-200 hover:bg-earth-100 text-slate-600"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile 3-Step Strip */}
        <div className="md:hidden border-t border-earth-100 px-3 py-1.5 flex items-center gap-1 bg-earth-50/80 overflow-x-auto">
          {steps.map((s) => {
            const isCurrent = activeStep === s.num;
            return (
              <button
                key={`mob-${s.num}`}
                type="button"
                disabled={s.disabled}
                onClick={() => !s.disabled && goToStep(s.num)}
                className={`flex-1 whitespace-nowrap px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
                  isCurrent
                    ? 'bg-forest-800 text-white'
                    : s.disabled
                      ? 'text-slate-400'
                      : 'text-slate-700 bg-white border border-earth-200'
                }`}
              >
                <span>{s.num}. {s.label}</span>
                {s.badge !== null && (
                  <span className="px-1.5 rounded-full bg-black/15 text-[10px] tabular-nums">
                    {s.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Active Workspace Body (Renders Only the Active Step) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {actionBannerError && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 font-medium flex items-center justify-between gap-3">
            <span>{actionBannerError}</span>
            <button
              type="button"
              onClick={() => setActionBannerError('')}
              className="text-red-500 hover:text-red-800 shrink-0"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {activeStep === 1 && (
          <OrderComposer
            draftOrder={draftOrder}
            onUpdateDraftOrder={setDraftOrder}
            draftSpecs={draftSpecs}
            onUpdateDraftSpecs={setDraftSpecs}
            mediaAttachments={mediaAttachments}
            onUpdateMediaAttachments={setMediaAttachments}
            onRegisterObjectUrl={registerObjectUrl}
            onRevokeObjectUrl={revokeObjectUrl}
            nextOrderCode={`ORD-${orderCounter}`}
            activeOrderCode={isDraftingNewOrder ? null : activeOrder?.order_code || null}
            onPlaceOrder={handlePlaceOrder}
            onSpecificationsLiveChange={handleSpecificationsLiveChange}
            isSubmittingOrder={isSubmittingOrder}
          />
        )}

        {activeStep === 2 && activeOrder && activePreferences && matchingResult && (
          <div className="space-y-4">
            <AiIntelligenceHeader
              order={activeOrder}
              preferences={activePreferences}
              isOverridden={isOverridden}
              onEditOrder={handleEditOrderFromStep2}
              onPromoteSuggestedCert={handlePromoteSuggestedCert}
              matchedCount={matchingResult.rankedMatches.length}
              totalEvaluated={matchingResult.totalEvaluated}
            />

            {/* Mobile Filters & Preferences Collapsible Toggle */}
            <div className="lg:hidden">
              <button
                type="button"
                onClick={() => setShowMobileFilters((s) => !s)}
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-earth-200 shadow-sm text-xs font-semibold text-slate-800 flex items-center justify-between"
              >
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-saffron-600" />
                  Filters &amp; Preferences
                </span>
                <span className="text-forest-700">
                  {showMobileFilters ? 'Hide' : 'Customize'}
                </span>
              </button>
              {showMobileFilters && (
                <div className="mt-3">
                  <TweakBar
                    preferences={activePreferences}
                    isOverridden={isOverridden}
                    onChangePreferences={handlePreferencesOverride}
                    onReset={handleResetToAi}
                  />
                </div>
              )}
            </div>

            {/* 12-Col Split Layout: 4 cols sticky left sidebar + 8 cols right results */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="hidden lg:block lg:col-span-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto pr-0.5">
                <TweakBar
                  preferences={activePreferences}
                  isOverridden={isOverridden}
                  onChangePreferences={handlePreferencesOverride}
                  onReset={handleResetToAi}
                />
              </div>

              <div className="lg:col-span-8">
                <ShgRecommendationList
                  rankedMatches={matchingResult.rankedMatches}
                  filteredOut={matchingResult.filteredOut}
                  buyerActions={buyerActions}
                  orderQuantity={activeOrder.quantity}
                  buyerKycStatus={currentBuyer.kyc_status}
                  onBuyerAction={handleBuyerAction}
                  onSwitchToAnywhere={() =>
                    handlePreferencesOverride({
                      ...activePreferences,
                      location_rule: 'ANYWHERE',
                      max_distance_km: null,
                      preferred_states: [],
                      preferred_districts: [],
                    })
                  }
                  onRelaxFilters={() =>
                    handlePreferencesOverride({
                      ...activePreferences,
                      location_rule: 'PREFER_NEARBY',
                      max_distance_km: 1200,
                    })
                  }
                />
              </div>
            </div>
          </div>
        )}

        {activeStep === 3 && (
          <QuotesAndOrdersView
            buyer={currentBuyer}
            orders={buyerOrders}
            activeOrder={activeOrder}
            shgProfiles={liveShgs}
            requestedQuotes={buyerRequestedQuotes}
            orderSamples={orderSamples}
            escrowTransactions={escrowTransactions}
            orderDeliveries={orderDeliveries}
            onSelectOrder={handleSelectOrder}
            onNewOrder={handleStartNewOrder}
            onBrowseMatches={() => goToStep(2)}
            onGoToOrderDetails={() => goToStep(1)}
            onRejectQuote={handleRejectQuote}
            onAcceptQuote={handleAcceptQuote}
            onApproveSample={handleApproveSample}
            onRequestSampleRevision={handleRequestSampleRevision}
            onRejectSample={handleRejectSample}
            onSimulateKycVerified={handleSimulateKycVerified}
            onLockEscrowFunds={handleLockEscrowFunds}
            onSubmitDeliverySignOff={handleSubmitDeliverySignOff}
          />
        )}

        {activeStep === 4 && (
          <BuyerAIAssistant
            onSelectShg={(g) => {
              if (g?.gid) {
                navigate(`/buyer/marketplace/group/${g.gid}`);
                return;
              }
              if (g?.primary_category) {
                setIsDraftingNewOrder(true);
                setDraftOrder((prev) => ({
                  ...prev,
                  category: g.primary_category,
                  title: g.shg_name ? `Bulk Order Inquiry — ${g.shg_name}` : prev.title,
                }));
              }
              goToStep(1);
            }}
          />
        )}
      </main>

      {/* Bottom-Right Quote & SSE Toast Notification */}
      {quoteToast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 max-w-sm bg-forest-900 text-white rounded-2xl border border-forest-700 shadow-xl px-4 py-3 flex items-center gap-3 print:hidden"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="text-xs flex-1 min-w-0">
            <div className="font-semibold truncate">
              {quoteToast.message ? quoteToast.shgName : `Quote requested from ${quoteToast.shgName}`}
            </div>
            {quoteToast.message && (
              <div className="text-[11px] text-forest-200 mt-0.5 line-clamp-2">
                {quoteToast.message}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                const nextStep = quoteToast.targetStep || 3;
                setQuoteToast(null);
                goToStep(nextStep);
              }}
              className="mt-1 inline-flex items-center gap-1 text-saffron-300 hover:text-saffron-200 font-semibold"
            >
              View Quote &amp; Orders <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setQuoteToast(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded-lg hover:bg-white/10 text-forest-200 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <BuyerProfileDrawer
        isOpen={showProfileDrawer}
        onClose={() => setShowProfileDrawer(false)}
        buyer={currentBuyer}
        onSaveProfile={handleSaveBuyerProfile}
        onVerifyKyc={handleSimulateKycVerified}
        onResetDemo={handleResetDemo}
      />

      <SchemaInspectorModal
        isOpen={showSchemaModal}
        onClose={() => setShowSchemaModal(false)}
        payload={schemaPayload}
        orders={buyerOrders}
        activeOrderId={activeOrder?.id || null}
        onSelectOrder={handleSelectOrder}
      />
    </div>
  );
}
