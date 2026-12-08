const test = require('node:test');
const assert = require('node:assert/strict');

const { getTunigoStateCategory } = require('../utils/tunigoTracking');
const {
  normalizeGovernorate,
  buildShipmentPayload,
  createTunigoShipment,
  trackTunigoShipment,
} = require('../services/tunigoService');

test('getTunigoStateCategory classe les états Tunigo Delivery', () => {
  assert.equal(getTunigoStateCategory('En attente'), 'pending');
  assert.equal(getTunigoStateCategory('En cours'), 'in_transit');
  assert.equal(getTunigoStateCategory('Au depot'), 'in_transit');
  assert.equal(getTunigoStateCategory('A enlever'), 'in_transit');
  assert.equal(getTunigoStateCategory('Enleve'), 'in_transit');
  assert.equal(getTunigoStateCategory('Echange'), 'in_transit');
  assert.equal(getTunigoStateCategory('Livre'), 'delivered');
  assert.equal(getTunigoStateCategory('Livre paye'), 'delivered');
  assert.equal(getTunigoStateCategory('Retour expediteur'), 'return');
  assert.equal(getTunigoStateCategory('Retour Inter Agence'), 'return');
  assert.equal(getTunigoStateCategory('Retour depot'), 'return');
  assert.equal(getTunigoStateCategory('Retour paye'), 'return');
  assert.equal(getTunigoStateCategory('Retour definitif'), 'return');
  assert.equal(getTunigoStateCategory('Retour recu paye'), 'return');
  assert.equal(getTunigoStateCategory('Non Recu'), 'problem');
  assert.equal(getTunigoStateCategory('Supprime'), 'problem');
  assert.equal(getTunigoStateCategory('A verifier'), 'problem');
  assert.equal(getTunigoStateCategory('Inconnu'), 'problem');
});

test('normalizeGovernorate aligne les variantes vers la liste Tunigo', () => {
  assert.equal(normalizeGovernorate('Le Kef'), 'LE Kef');
  assert.equal(normalizeGovernorate('Manouba'), 'Mannouba');
  assert.equal(normalizeGovernorate('Béja'), 'Beja');
  assert.equal(normalizeGovernorate('Médenine'), 'Medenine');
  assert.equal(normalizeGovernorate('Sousse'), 'Sousse');
});

test('buildShipmentPayload construit tous les champs Tunigo attendus', () => {
  const prevToken = process.env.TUNIGO_API_TOKEN;
  process.env.TUNIGO_API_TOKEN = 'test-add-token';
  try {
    const payload = buildShipmentPayload({
      orderNumber: 'ORD-1001',
      total: 48,
      shippingAddress: {
        firstName: 'Amine',
        lastName: 'Ben Ali',
        governorate: 'Le Kef',
        city: 'Kef Ouest',
        street: 'Rue Habib Bourguiba',
        phone: '+216 55 44 55 44',
        phone2: '22 33 44 55',
      },
      tunigoOptions: {
        typeColis: '2',
        ouvrir: 'Oui',
        fragile: true,
      },
      items: [
        { name: 'Robe', quantity: 2, color: 'Noir', size: 'M' },
      ],
      notes: { customer: 'Appeler avant livraison' },
    });

    assert.equal(payload.token, 'test-add-token');
    assert.equal(payload.nom, 'Amine Ben Ali');
    assert.equal(payload.gouvernerat, 'LE Kef');
    assert.equal(payload.ville, 'Kef Ouest');
    assert.equal(payload.adresse, 'Rue Habib Bourguiba');
    assert.equal(payload.tel, '55445544');
    assert.equal(payload.tel2, '22334455');
    assert.equal(payload.prix, '48');
    assert.equal(payload.nb_article, '2');
    assert.equal(payload.echange, '0');
    assert.equal(payload.ouvrir, 'Oui');
    assert.equal(payload.fragile, '1');
    assert.equal(payload.type_colis, '2');
  } finally {
    if (prevToken === undefined) delete process.env.TUNIGO_API_TOKEN;
    else process.env.TUNIGO_API_TOKEN = prevToken;
  }
});

test('createTunigoShipment et trackTunigoShipment appellent post.php et etat.php', async () => {
  const prevAdd = process.env.TUNIGO_API_TOKEN;
  const prevTrack = process.env.TUNIGO_TRACKING_TOKEN;
  const prevFetch = global.fetch;

  process.env.TUNIGO_API_TOKEN = 'add-token';
  process.env.TUNIGO_TRACKING_TOKEN = 'track-token';

  const calls = [];
  global.fetch = async (url, options) => {
    const entries = Object.fromEntries(options.body.entries());
    calls.push({ url, entries });

    if (url.endsWith('/post.php')) {
      return {
        text: async () => JSON.stringify({
          status: 1,
          lien: 'https://tunigodelivery.tn/print/imprimer.php?id=29&code=549596605561',
          status_message: '549596605561',
        }),
      };
    }

    return {
      text: async () => JSON.stringify({
        status: 1,
        etat: 'En cours',
        motif: '',
        pre_etat: 'En attente',
        pre_motif: '',
        status_message: '549596605561',
      }),
    };
  };

  try {
    const shipment = await createTunigoShipment({
      orderNumber: 'ORD-2002',
      total: 18,
      shippingAddress: {
        firstName: 'Sami',
        lastName: 'Trabelsi',
        governorate: 'Sousse',
        city: 'Akouda',
        street: 'Cité olympique',
        phone: '55445544',
      },
      items: [{ name: 'T-shirt', quantity: 1 }],
    });

    assert.equal(shipment.trackingCode, '549596605561');
    assert.equal(shipment.labelUrl, 'https://tunigodelivery.tn/print/imprimer.php?id=29&code=549596605561');
    assert.equal(calls[0].url, 'https://tunigodelivery.tn/api/v1/post.php');
    assert.equal(calls[0].entries.token, 'add-token');

    const tracking = await trackTunigoShipment('549596605561');
    assert.equal(tracking.status, 'En cours');
    assert.equal(tracking.category, 'in_transit');
    assert.equal(calls[1].url, 'https://tunigodelivery.tn/api/v1/etat.php');
    assert.equal(calls[1].entries.token, 'track-token');
    assert.equal(calls[1].entries.code, '549596605561');
  } finally {
    global.fetch = prevFetch;
    if (prevAdd === undefined) delete process.env.TUNIGO_API_TOKEN;
    else process.env.TUNIGO_API_TOKEN = prevAdd;
    if (prevTrack === undefined) delete process.env.TUNIGO_TRACKING_TOKEN;
    else process.env.TUNIGO_TRACKING_TOKEN = prevTrack;
  }
});

