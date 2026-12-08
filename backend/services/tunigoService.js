const { getTunigoStateCategory } = require('../utils/tunigoTracking');

const TUNIGO_API_URL =
  process.env.TUNIGO_API_URL || 'https://tunigodelivery.tn/api/v1/post.php';

const TUNIGO_TRACKING_URL =
  process.env.TUNIGO_TRACKING_URL || 'https://tunigodelivery.tn/api/v1/etat.php';

const TUNIGO_GOVERNORATES = [
  'Ariana',
  'Beja',
  'Ben Arous',
  'Bizerte',
  'Gabes',
  'Jendouba',
  'Kairouan',
  'Kasserine',
  'Kebili',
  'LE Kef',
  'Mahdia',
  'Mannouba',
  'Medenine',
  'Monastir',
  'Nabeul',
  'Sfax',
  'Sidi Bouzid',
  'Siliana',
  'Sousse',
  'Tataouine',
  'Tozeur',
  'Tunis',
  'Zaghouan',
];

const GOVERNORATE_LOOKUP = (() => {
  const map = new Map();
  for (const gov of TUNIGO_GOVERNORATES) {
    const key = gov
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    map.set(key, gov);
  }
  map.set('manouba', 'Mannouba');
  map.set('la manouba', 'Mannouba');
  map.set('kef', 'LE Kef');
  map.set('le kef', 'LE Kef');
  return map;
})();

function normalizeGovernorate(value) {
  const raw = String(value || '').trim();
  if (!raw) return 'Monastir';
  const key = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  return GOVERNORATE_LOOKUP.get(key) || raw;
}

function getShipmentToken() {
  return String(process.env.TUNIGO_API_TOKEN || '').trim();
}

function getTrackingToken() {
  return String(process.env.TUNIGO_TRACKING_TOKEN || '').trim();
}

function resolveTrackingCode(order) {
  if (!order) return null;
  return order.tunigo?.trackingCode || order.fiabilo?.trackingCode || order.trackingNumber || null;
}

function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 8) {
    return digits.slice(-8);
  }
  return digits;
}

/**
 * Construit le payload form-data attendu par l'API d'ajout Tunigo Delivery.
 */
function buildShipmentPayload(order) {
  const token = getShipmentToken();
  if (!token) {
    return null;
  }

  const addr = order.shippingAddress || {};
  const nom = `${addr.firstName || ''} ${addr.lastName || ''}`.trim();

  const grouped = {};
  for (const item of order.items || []) {
    const name = item.name || 'Article';
    if (!grouped[name]) {
      grouped[name] = { qty: 0, variants: [] };
    }
    grouped[name].qty += item.quantity;
    const variant = [item.color, item.size].filter(Boolean).join(' ');
    if (variant) {
      for (let i = 0; i < item.quantity; i++) {
        grouped[name].variants.push(variant);
      }
    }
  }

  const designation = Object.entries(grouped)
    .map(([name, { qty, variants }]) => {
      if (variants.length > 0) {
        return `${qty} ${name} : ${variants.join(' / ')}`;
      }
      return `${qty} ${name}`;
    })
    .join(' , ');

  const totalQty = Object.values(grouped).reduce((s, g) => s + g.qty, 0) || 1;
  const opts = order.tunigoOptions || {};

  return {
    prix: String(order.total),
    nom,
    gouvernerat: normalizeGovernorate(addr.governorate),
    ville: addr.city || '',
    adresse: addr.street || '',
    tel: normalizePhone(addr.phone),
    tel2: addr.phone2 ? normalizePhone(addr.phone2) : '',
    designation: designation.slice(0, 250) || 'Commande',
    nb_article: String(totalQty),
    msg: order.notes?.customer || `Commande ${order.orderNumber}`,
    echange: opts.echange ? '1' : '0',
    article: opts.article || '',
    nb_echange: String(opts.nbEchange || 0),
    ouvrir: opts.ouvrir === 'Oui' ? 'Oui' : 'Non',
    fragile: opts.fragile ? '1' : '0',
    type_colis: ['1', '2', '3'].includes(String(opts.typeColis)) ? String(opts.typeColis) : '1',
    token,
  };
}

async function postFormData(url, fields) {
  const body = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    body.append(key, value == null ? '' : String(value));
  });

  const response = await fetch(url, {
    method: 'POST',
    body,
  });

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Réponse Tunigo invalide: ${text.slice(0, 200)}`);
  }

  return data;
}

function sanitizeLabelUrl(rawUrl) {
  if (!rawUrl) return null;
  const cleaned = String(rawUrl).trim().replace(/^:+/, '');
  return cleaned || null;
}

/**
 * Crée un colis sur Tunigo Delivery et retourne son code à barres et le lien BL.
 */
async function createTunigoShipment(order) {
  const payload = buildShipmentPayload(order);
  if (!payload) {
    console.warn('[Tunigo] TUNIGO_API_TOKEN non configuré — envoi ignoré');
    return null;
  }

  const data = await postFormData(TUNIGO_API_URL, payload);

  if (Number(data.status) !== 1) {
    throw new Error(data.status_message || 'Échec de création du colis Tunigo');
  }

  return {
    trackingCode: String(data.status_message || '').trim(),
    labelUrl: sanitizeLabelUrl(data.lien),
  };
}

/**
 * Récupère l'état en temps réel d'un colis via l'API de tracking Tunigo Delivery.
 */
async function trackTunigoShipment(trackingCode) {
  const token = getTrackingToken();
  const code = String(trackingCode || '').trim();

  if (!token) {
    throw new Error('Token de suivi Tunigo non configuré (TUNIGO_TRACKING_TOKEN)');
  }
  if (!code) {
    throw new Error('Code de suivi Tunigo manquant');
  }

  const data = await postFormData(TUNIGO_TRACKING_URL, {
    token,
    code,
  });

  if (Number(data.status) !== 1) {
    throw new Error(data.status_message || 'Suivi Tunigo indisponible');
  }

  const etat = data.etat || 'Inconnu';

  return {
    status: etat,
    reason: data.motif || null,
    previousStatus: data.pre_etat || null,
    previousReason: data.pre_motif || null,
    trackingCode: String(data.status_message || code).trim(),
    category: getTunigoStateCategory(etat),
    raw: data,
  };
}

async function refreshOrderTunigoTracking(order) {
  const code = resolveTrackingCode(order);
  if (!code) {
    return null;
  }

  return trackTunigoShipment(code);
}

let tunigoSyncTimer = null;
let isSyncInProgress = false;

/**
 * Applique le statut de suivi Tunigo à une commande et met à jour automatiquement
 * les statuts (livré avec paiement, retour avec annulation et remise en stock, expédié).
 */
async function applyTunigoTrackingToOrder(order, tracking) {
  const { restoreOrderStock } = require('../utils/stockUtils');
  let orderModified = false;
  let stockRestored = false;

  if (!order || !tracking) return { orderModified, stockRestored };

  if (!order.tunigo) order.tunigo = {};
  if (order.tunigo.status !== tracking.status) {
    order.tunigo.status = tracking.status;
    orderModified = true;
  }
  if (tracking.trackingCode && order.tunigo.trackingCode !== tracking.trackingCode) {
    order.tunigo.trackingCode = tracking.trackingCode;
    orderModified = true;
  }
  order.tunigo.syncedAt = new Date();
  order.tunigo.error = null;

  // 1. Colis livré (delivered) -> Commande livrée et payée (COD)
  if (tracking.category === 'delivered' && order.orderStatus !== 'delivered') {
    order.orderStatus = 'delivered';
    order.deliveredAt = order.deliveredAt || new Date();
    order.paymentStatus = 'paid';
    orderModified = true;
  }
  // 2. Colis retourné ou refusé (return) -> Annulation et remise en stock
  else if (tracking.category === 'return' && order.orderStatus !== 'cancelled') {
    order.orderStatus = 'cancelled';
    order.cancelledAt = order.cancelledAt || new Date();
    order.cancellationReason = `Retour colis Tunigo: ${tracking.reason || tracking.status}`;

    if (order.stockDeducted) {
      try {
        await restoreOrderStock(order);
        order.stockDeducted = false;
        stockRestored = true;
      } catch (stockErr) {
        console.error(`⚠️ Erreur restauration stock commande ${order.orderNumber}:`, stockErr.message);
      }
    }
    orderModified = true;
  }
  // 3. Colis en transit (in_transit) -> Marquer expédié si encore pending ou confirmed
  else if (tracking.category === 'in_transit' && ['pending', 'confirmed'].includes(order.orderStatus)) {
    order.orderStatus = 'shipped';
    order.shippedAt = order.shippedAt || new Date();
    orderModified = true;
  }

  if (orderModified) {
    await order.save();
  }

  return { orderModified, stockRestored };
}

async function attachTunigoTrackingToOrder(order, { live = false } = {}) {
  const code = resolveTrackingCode(order);
  if (!code) {
    return { tunigoTracking: null };
  }

  try {
    const cachedStatus = order.tunigo?.status || order.fiabilo?.status;
    const shouldFetchLive = live || !cachedStatus;
    if (!shouldFetchLive) {
      return {
        tunigoTracking: {
          status: cachedStatus,
          trackingCode: code,
          reason: null,
          category: getTunigoStateCategory(cachedStatus),
          cached: true,
        },
      };
    }

    const tracking = await refreshOrderTunigoTracking(order);
    if (tracking && order._id) {
      const Order = require('../models/Order');
      const freshOrder = await Order.findById(order._id);
      if (freshOrder) {
        const { stockRestored } = await applyTunigoTrackingToOrder(freshOrder, tracking);
        if (stockRestored) {
          const { publishCatalogUpdate } = require('./catalogRealtime');
          publishCatalogUpdate('stock');
        }
      }
    }

    return { tunigoTracking: tracking };
  } catch (error) {
    return {
      tunigoTracking: null,
      tunigoTrackingError: error.message,
    };
  }
}

/**
 * Synchronise les statuts des commandes actives auprès de l'API Tunigo Delivery.
 */
async function syncActiveTunigoOrders({ limit = 50 } = {}) {
  const token = getTrackingToken();
  if (!token) {
    return {
      success: false,
      message: 'Token de suivi Tunigo (TUNIGO_TRACKING_TOKEN) non configuré',
      totalChecked: 0,
    };
  }

  const Order = require('../models/Order');
  const { publishCatalogUpdate } = require('./catalogRealtime');

  const activeOrders = await Order.find({
    $or: [
      { 'tunigo.trackingCode': { $exists: true, $ne: '' } },
      { trackingNumber: { $exists: true, $ne: '' } },
    ],
    orderStatus: { $in: ['pending', 'confirmed', 'processing', 'shipped'] },
  })
    .sort({ 'tunigo.syncedAt': 1, updatedAt: 1 })
    .limit(limit);

  const report = {
    totalChecked: activeOrders.length,
    delivered: 0,
    cancelled: 0,
    inTransit: 0,
    unchanged: 0,
    errors: [],
  };

  if (activeOrders.length === 0) {
    return { success: true, ...report };
  }

  let totalStockRestored = false;

  for (const order of activeOrders) {
    const code = resolveTrackingCode(order);
    if (!code) continue;

    try {
      await new Promise((r) => setTimeout(r, 300));

      const tracking = await trackTunigoShipment(code);
      const prevStatus = order.orderStatus;
      const { stockRestored } = await applyTunigoTrackingToOrder(order, tracking);

      if (stockRestored) totalStockRestored = true;

      if (order.orderStatus === 'delivered' && prevStatus !== 'delivered') {
        report.delivered += 1;
        console.log(`📦 [Tunigo Auto-Sync] Commande ${order.orderNumber} marquée LIVRÉE`);
      } else if (order.orderStatus === 'cancelled' && prevStatus !== 'cancelled') {
        report.cancelled += 1;
        console.log(`📦 [Tunigo Auto-Sync] Commande ${order.orderNumber} marquée ANNULÉE (${tracking.status})`);
      } else if (order.orderStatus === 'shipped' && prevStatus !== 'shipped') {
        report.inTransit += 1;
        console.log(`📦 [Tunigo Auto-Sync] Commande ${order.orderNumber} marquée EXPÉDIÉE`);
      } else {
        report.unchanged += 1;
      }
    } catch (err) {
      report.errors.push({
        orderNumber: order.orderNumber,
        trackingCode: code,
        error: err.message,
      });
      console.warn(`⚠️ [Tunigo Auto-Sync] Commande ${order.orderNumber} (${code}):`, err.message);
    }
  }

  if (totalStockRestored) {
    publishCatalogUpdate('stock');
  }

  return { success: true, ...report };
}

/**
 * Démarre le cron de synchronisation Tunigo périodique.
 */
function startTunigoSyncCron({ intervalMinutes } = {}) {
  const mins = parseInt(intervalMinutes || process.env.TUNIGO_SYNC_INTERVAL_MINUTES || '30', 10);
  if (mins <= 0) {
    console.log('📦 Cron synchronisation Tunigo désactivé');
    return;
  }

  const intervalMs = Math.max(5, mins) * 60 * 1000;

  if (tunigoSyncTimer) {
    clearInterval(tunigoSyncTimer);
  }

  console.log(`📦 Cron synchronisation Tunigo actif (toutes les ${mins} minutes)`);

  tunigoSyncTimer = setInterval(async () => {
    if (isSyncInProgress) return;
    isSyncInProgress = true;
    try {
      console.log('🔄 [Tunigo Cron] Synchronisation des statuts en cours...');
      const result = await syncActiveTunigoOrders({ limit: 50 });
      if (result.totalChecked > 0) {
        console.log(`✅ [Tunigo Cron] Synchronisation terminée: ${result.totalChecked} vérifiées, ${result.delivered} livrées, ${result.cancelled} annulées, ${result.inTransit} expédiées`);
      }
    } catch (cronErr) {
      console.error('⚠️ [Tunigo Cron] Erreur lors de la synchronisation:', cronErr.message);
    } finally {
      isSyncInProgress = false;
    }
  }, intervalMs);

  if (typeof tunigoSyncTimer.unref === 'function') {
    tunigoSyncTimer.unref();
  }
}

function stopTunigoSyncCron() {
  if (tunigoSyncTimer) {
    clearInterval(tunigoSyncTimer);
    tunigoSyncTimer = null;
  }
}

module.exports = {
  TUNIGO_GOVERNORATES,
  normalizeGovernorate,
  buildShipmentPayload,
  createTunigoShipment,
  trackTunigoShipment,
  refreshOrderTunigoTracking,
  attachTunigoTrackingToOrder,
  applyTunigoTrackingToOrder,
  syncActiveTunigoOrders,
  startTunigoSyncCron,
  stopTunigoSyncCron,
  resolveTrackingCode,
  getShipmentToken,
  getTrackingToken,
};

