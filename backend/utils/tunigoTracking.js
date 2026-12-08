const TUNIGO_DELIVERED_STATES = new Set([
  'livre',
  'livre paye',
]);

const TUNIGO_IN_TRANSIT_STATES = new Set([
  'en cours',
  'au depot',
  'au magasin',
  'a enlever',
  'enleve',
  'echange',
]);

const TUNIGO_RETURN_STATES = new Set([
  'retour expediteur',
  'retour inter agence',
  'retour depot',
  'retour au depot',
  'retour paye',
  'retour definitif',
  'retour recu',
  'retour recu paye',
]);

const TUNIGO_PROBLEM_STATES = new Set([
  'non recu',
  'supprime',
  'a verifier',
  'inconnu',
]);

/**
 * Normalise un libellé d'état Tunigo (minuscules, sans accents).
 */
function normalizeTunigoState(state) {
  return String(state || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Classe un état retourné par l'API Tunigo Delivery dans une catégorie standard.
 */
function getTunigoStateCategory(state) {
  const normalized = normalizeTunigoState(state);
  if (TUNIGO_DELIVERED_STATES.has(normalized)) return 'delivered';
  if (TUNIGO_RETURN_STATES.has(normalized)) return 'return';
  if (TUNIGO_IN_TRANSIT_STATES.has(normalized)) return 'in_transit';
  if (TUNIGO_PROBLEM_STATES.has(normalized)) return 'problem';
  if (normalized === 'en attente') return 'pending';
  return 'unknown';
}

module.exports = {
  getTunigoStateCategory,
  normalizeTunigoState,
};

