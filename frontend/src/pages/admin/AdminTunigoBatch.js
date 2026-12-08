import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftIcon,
  ClipboardDocumentListIcon,
  PlusIcon,
  TrashIcon,
  PaperAirplaneIcon,
  PrinterIcon,
  DocumentDuplicateIcon,
  SparklesIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  TruckIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'react-toastify';
import api from '../../services/api';
import { TUNIGO_GOVERNORATES, DEFAULT_GOVERNORATE } from '../../constants/tunisiaGovernorates';
import { parseMessengerBatch } from '../../utils/messengerOrderParser';

const STORAGE_KEY_ROWS = 'delta_tunigo_batch_rows_v1';
const STORAGE_KEY_DEFAULTS = 'delta_tunigo_batch_defaults_v1';
const STORAGE_KEY_PASTE = 'delta_tunigo_batch_paste_v1';

const DEFAULT_SETTINGS = {
  gouvernerat: DEFAULT_GOVERNORATE,
  type_colis: '1',
  ouvrir: 'Non',
  fragile: false,
  defaultDesignation: '',
  defaultPrix: '',
};

function createRowId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeEmptyRow(defaults, overrides = {}) {
  return {
    clientRowId: createRowId(),
    nom: '',
    tel: '',
    tel2: '',
    gouvernerat: defaults.gouvernerat || DEFAULT_GOVERNORATE,
    ville: '',
    adresse: '',
    designation: defaults.defaultDesignation || '',
    nb_article: '1',
    prix: defaults.defaultPrix || '',
    msg: '',
    type_colis: defaults.type_colis || '1',
    ouvrir: defaults.ouvrir || 'Non',
    fragile: Boolean(defaults.fragile),
    status: 'draft', // 'draft' | 'sent' | 'error'
    orderNumber: '',
    trackingCode: '',
    labelUrl: '',
    error: '',
    ...overrides,
  };
}

function normalizePhoneDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 8) return digits.slice(-8);
  return digits;
}

function getRowValidationErrors(row) {
  const missing = [];
  if (!String(row.nom || '').trim()) missing.push('Nom');
  if (normalizePhoneDigits(row.tel).length !== 8) missing.push('Tél (8 chiffres)');
  if (!String(row.adresse || '').trim() && !String(row.ville || '').trim()) {
    missing.push('Adresse/Ville');
  }
  if (!String(row.designation || '').trim()) missing.push('Produit');
  const prixNum = Number(String(row.prix || '').replace(',', '.'));
  if (row.prix === '' || !Number.isFinite(prixNum) || prixNum < 0) missing.push('Prix');
  return missing;
}

function loadFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

const SAMPLE_PASTE = `Amira Trabelsi
55 44 55 44
Sousse - Akouda
Cité olympique en face pharmacie
Robe noire taille M
65 dt

---

Mohamed Ben Salah
Tel: 22 33 44 55
Tunis, La Marsa, Avenue Habib Bourguiba
2x Ensemble beige L - 110 dt
Note: Appeler avant livraison`;

const AdminTunigoBatch = () => {
  const [defaults, setDefaults] = useState(() => ({
    ...DEFAULT_SETTINGS,
    ...loadFromStorage(STORAGE_KEY_DEFAULTS, {}),
  }));
  const [rows, setRows] = useState(() => {
    const saved = loadFromStorage(STORAGE_KEY_ROWS, []);
    return Array.isArray(saved) ? saved : [];
  });
  const [pasteText, setPasteText] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_PASTE) || '';
    } catch {
      return '';
    }
  });
  const [products, setProducts] = useState([]);
  const [sendingBatch, setSendingBatch] = useState(false);
  const [sendingRowId, setSendingRowId] = useState(null);
  const [lastSavedAt, setLastSavedAt] = useState(() => new Date());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ROWS, JSON.stringify(rows));
      setLastSavedAt(new Date());
    } catch {
      // Ignore storage quota errors
    }
  }, [rows]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DEFAULTS, JSON.stringify(defaults));
    } catch {
      // Ignore storage quota errors
    }
  }, [defaults]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PASTE, pasteText);
    } catch {
      // Ignore storage quota errors
    }
  }, [pasteText]);

  useEffect(() => {
    let active = true;
    api
      .get('/products', { params: { limit: 100 } })
      .then(({ data }) => {
        if (active && Array.isArray(data?.products)) {
          setProducts(data.products);
        }
      })
      .catch(() => {
        // Facultatif : la saisie libre fonctionne même sans catalogue
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    let ready = 0;
    let incomplete = 0;
    let sent = 0;
    let errors = 0;

    for (const row of rows) {
      if (row.status === 'sent') {
        sent += 1;
      } else if (row.status === 'error') {
        errors += 1;
        if (getRowValidationErrors(row).length === 0) ready += 1;
      } else if (getRowValidationErrors(row).length === 0) {
        ready += 1;
      } else {
        incomplete += 1;
      }
    }

    return { total: rows.length, ready, incomplete, sent, errors };
  }, [rows]);

  const handleExtractPaste = () => {
    if (!pasteText.trim()) {
      toast.info('Collez d\'abord un ou plusieurs messages Messenger.');
      return;
    }

    const parsedList = parseMessengerBatch(pasteText);
    const newRows = parsedList.map((parsed) => {
      const gov = TUNIGO_GOVERNORATES.includes(parsed.gouvernerat)
        ? parsed.gouvernerat
        : defaults.gouvernerat || DEFAULT_GOVERNORATE;

      return makeEmptyRow(defaults, {
        nom: parsed.nom || '',
        tel: parsed.tel || '',
        tel2: parsed.tel2 || '',
        gouvernerat: gov,
        ville: parsed.ville || '',
        adresse: parsed.adresse || '',
        designation: parsed.designation || defaults.defaultDesignation || '',
        nb_article: parsed.nb_article || '1',
        prix: parsed.prix || defaults.defaultPrix || '',
        msg: parsed.msg || '',
      });
    });

    setRows((prev) => [...prev, ...newRows]);
    setPasteText('');
    toast.success(`${newRows.length} commande(s) ajoutée(s) au tableau`);
  };

  const handlePasteKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleExtractPaste();
    }
  };

  const handleAddEmptyRow = () => {
    setRows((prev) => [...prev, makeEmptyRow(defaults)]);
  };

  const handleUpdateRow = (clientRowId, field, value) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.clientRowId !== clientRowId) return row;
        return {
          ...row,
          [field]: value,
          ...(row.status === 'error' ? { status: 'draft', error: '' } : {}),
        };
      })
    );
  };

  const handleDuplicateRow = (row) => {
    const copy = makeEmptyRow(defaults, {
      nom: row.nom,
      tel: row.tel,
      tel2: row.tel2,
      gouvernerat: row.gouvernerat,
      ville: row.ville,
      adresse: row.adresse,
      designation: row.designation,
      nb_article: row.nb_article,
      prix: row.prix,
      msg: row.msg,
      type_colis: row.type_colis,
      ouvrir: row.ouvrir,
      fragile: row.fragile,
    });
    setRows((prev) => [...prev, copy]);
  };

  const handleRemoveRow = (clientRowId) => {
    setRows((prev) => prev.filter((r) => r.clientRowId !== clientRowId));
  };

  const buildOrderPayload = (row) => ({
    clientRowId: row.clientRowId,
    nom: row.nom,
    tel: normalizePhoneDigits(row.tel),
    tel2: row.tel2 ? normalizePhoneDigits(row.tel2) : '',
    gouvernerat: row.gouvernerat || DEFAULT_GOVERNORATE,
    ville: row.ville,
    adresse: row.adresse,
    designation: row.designation,
    nb_article: Math.max(1, parseInt(row.nb_article || '1', 10) || 1),
    prix: Number(String(row.prix || '0').replace(',', '.')),
    msg: row.msg,
    type_colis: row.type_colis || '1',
    ouvrir: row.ouvrir || 'Non',
    fragile: Boolean(row.fragile),
  });

  const applyServerResults = (results = []) => {
    const byId = new Map(results.map((r) => [r.clientRowId, r]));
    setRows((prev) =>
      prev.map((row) => {
        const res = byId.get(row.clientRowId);
        if (!res) return row;
        if (res.ok) {
          return {
            ...row,
            status: 'sent',
            orderNumber: res.orderNumber || row.orderNumber,
            trackingCode: res.trackingCode || row.trackingCode,
            labelUrl: res.labelUrl || row.labelUrl,
            error: '',
          };
        }
        return {
          ...row,
          status: 'error',
          orderNumber: res.orderNumber || row.orderNumber,
          error: res.error || 'Échec de l\'envoi',
        };
      })
    );
  };

  const handleSendAll = async () => {
    const candidates = rows.filter(
      (r) => r.status !== 'sent' && getRowValidationErrors(r).length === 0
    );
    if (candidates.length === 0) {
      toast.warning('Aucune commande complète prête à être envoyée.');
      return;
    }

    setSendingBatch(true);
    try {
      const { data } = await api.post('/admin/tunigo/batch-orders', {
        sendToTunigo: true,
        orders: candidates.map(buildOrderPayload),
      });
      applyServerResults(data.results || []);
      const s = data.summary || {};
      if (s.failed > 0) {
        toast.warning(`${s.synced || 0} envoyée(s) sur Tunigo, ${s.failed} erreur(s) à corriger.`);
      } else {
        toast.success(`${s.synced || candidates.length} commande(s) créée(s) et envoyée(s) à Tunigo !`);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Erreur lors de l\'envoi groupé');
    } finally {
      setSendingBatch(false);
    }
  };

  const handleSendSingleRow = async (row) => {
    const missing = getRowValidationErrors(row);
    if (missing.length > 0) {
      toast.warning(`Champs requis manquants : ${missing.join(', ')}`);
      return;
    }

    setSendingRowId(row.clientRowId);
    try {
      const { data } = await api.post('/admin/tunigo/batch-orders', {
        sendToTunigo: true,
        orders: [buildOrderPayload(row)],
      });
      applyServerResults(data.results || []);
      const first = data.results?.[0];
      if (first?.ok) {
        toast.success(`Colis ${first.trackingCode || first.orderNumber} créé sur Tunigo`);
      } else {
        toast.error(first?.error || 'Erreur lors de l\'envoi');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Erreur lors de l\'envoi');
    } finally {
      setSendingRowId(null);
    }
  };

  const handleOpenAllLabels = () => {
    const urls = rows.filter((r) => r.status === 'sent' && r.labelUrl).map((r) => r.labelUrl);
    if (urls.length === 0) {
      toast.info('Aucun BL disponible à ouvrir.');
      return;
    }
    urls.forEach((url) => window.open(url, '_blank', 'noopener,noreferrer'));
  };

  const handleClearSent = () => {
    setRows((prev) => prev.filter((r) => r.status !== 'sent'));
  };

  const handleClearAll = () => {
    if (rows.length === 0) return;
    if (!window.confirm('Effacer toutes les lignes du brouillon ?')) return;
    setRows([]);
  };

  const handleSelectCatalogProduct = (productId) => {
    const prod = products.find((p) => p._id === productId);
    if (!prod) return;
    setDefaults((prev) => ({
      ...prev,
      defaultDesignation: prod.name,
      defaultPrix: String(prod.salePrice || prod.price || ''),
    }));
    toast.info(`Produit par défaut : ${prod.name}`);
  };

  return (
    <div className="p-4 md:p-6 max-w-[1600px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-4 mb-2 text-sm">
            <Link to="/admin" className="inline-flex items-center text-blue-600 hover:text-blue-800">
              <ArrowLeftIcon className="w-4 h-4 mr-1" />
              Tableau de bord
            </Link>
            <Link to="/admin/tunigo" className="inline-flex items-center text-orange-600 hover:text-orange-800">
              <TruckIcon className="w-4 h-4 mr-1" />
              Commandes en attente Tunigo
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ClipboardDocumentListIcon className="w-7 h-7 text-orange-600" />
            Saisie Rapide Messenger & Envoi Groupé Tunigo
          </h1>
          <p className="text-gray-600 text-sm mt-1">
            Préparez toutes vos commandes sur la même page (sauvegarde auto anti-refresh), puis envoyez tout à Tunigo Delivery en 1 clic.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 bg-green-50 border border-green-200 px-3 py-2 rounded-lg self-start">
          <CheckCircleIcon className="w-4 h-4 text-green-600" />
          <span>
            Brouillon sauvegardé ({lastSavedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}) — aucun reset sur refresh
          </span>
        </div>
      </div>

      {/* Zone 1 : Collage intelligent + Réglages par défaut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-gray-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-gray-900 flex items-center gap-2">
              <SparklesIcon className="w-5 h-5 text-orange-600" />
              Coller un ou plusieurs messages Messenger
            </h2>
            <button
              type="button"
              onClick={() => setPasteText(SAMPLE_PASTE)}
              className="text-xs text-blue-600 hover:underline"
            >
              Charger un exemple
            </button>
          </div>

          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            onKeyDown={handlePasteKeyDown}
            rows={5}
            placeholder={`Collez ici le message du client depuis Meta Business Suite / Messenger...\nExemple :\nAmira Trabelsi\n55 44 55 44\nSousse - Akouda, Cité olympique\nRobe noire M - 65 dt\n\n(Pour plusieurs commandes d'un coup, séparez-les par --- ou par une ligne vide)`}
            className="w-full border border-gray-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-gray-500">
              Astuce : <kbd className="px-1.5 py-0.5 bg-gray-100 rounded border">Ctrl</kbd> + <kbd className="px-1.5 py-0.5 bg-gray-100 rounded border">Entrée</kbd> pour ajouter directement au tableau
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleAddEmptyRow}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 text-gray-700"
              >
                <PlusIcon className="w-4 h-4" />
                Ligne vide
              </button>
              <button
                type="button"
                onClick={handleExtractPaste}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
              >
                <SparklesIcon className="w-4 h-4" />
                Extraire & Ajouter au tableau
              </button>
            </div>
          </div>
        </div>

        {/* Réglages par défaut persistants */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 space-y-3">
          <h2 className="font-semibold text-gray-900 text-sm">
            Valeurs par défaut (nouvelles lignes)
          </h2>

          {products.length > 0 && (
            <div>
              <label className="block text-xs text-gray-600 mb-1">Pré-remplir depuis le catalogue</label>
              <select
                defaultValue=""
                onChange={(e) => handleSelectCatalogProduct(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm"
              >
                <option value="">-- Choisir un produit (optionnel) --</option>
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({p.salePrice || p.price} DT)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-gray-600 mb-1">Produit par défaut</label>
              <input
                type="text"
                value={defaults.defaultDesignation}
                onChange={(e) => setDefaults({ ...defaults, defaultDesignation: e.target.value })}
                placeholder="Ex: Robe été"
                className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">Prix défaut (DT)</label>
              <input
                type="number"
                min="0"
                step="0.1"
                value={defaults.defaultPrix}
                onChange={(e) => setDefaults({ ...defaults, defaultPrix: e.target.value })}
                placeholder="Ex: 59"
                className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs text-gray-600 mb-1">Type colis</label>
              <select
                value={defaults.type_colis}
                onChange={(e) => setDefaults({ ...defaults, type_colis: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-xs"
              >
                <option value="1">1 - Petit</option>
                <option value="2">2 - Moyen</option>
                <option value="3">3 - Grand</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">Ouvrir colis</label>
              <select
                value={defaults.ouvrir}
                onChange={(e) => setDefaults({ ...defaults, ouvrir: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-xs"
              >
                <option value="Non">Non</option>
                <option value="Oui">Oui</option>
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(defaults.fragile)}
                  onChange={(e) => setDefaults({ ...defaults, fragile: e.target.checked })}
                  className="rounded border-gray-300"
                />
                Fragile
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Barre d'action & compteurs */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
          <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-800">
            Total : {stats.total}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">
            Prêtes : {stats.ready}
          </span>
          {stats.incomplete > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-yellow-100 text-yellow-800">
              Incomplètes : {stats.incomplete}
            </span>
          )}
          {stats.sent > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-green-100 text-green-800">
              Envoyées : {stats.sent}
            </span>
          )}
          {stats.errors > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-800">
              Erreurs : {stats.errors}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.sent > 0 && (
            <>
              <button
                type="button"
                onClick={handleOpenAllLabels}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-gray-800 text-white rounded-lg hover:bg-gray-900"
              >
                <PrinterIcon className="w-4 h-4" />
                Ouvrir tous les BL ({stats.sent})
              </button>
              <button
                type="button"
                onClick={handleClearSent}
                className="px-3 py-2 text-xs border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
              >
                Nettoyer envoyées
              </button>
            </>
          )}
          {stats.total > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="px-3 py-2 text-xs border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
            >
              Tout vider
            </button>
          )}
          <button
            type="button"
            onClick={handleSendAll}
            disabled={sendingBatch || stats.ready === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-50 shadow-sm"
          >
            <PaperAirplaneIcon className="w-4 h-4" />
            {sendingBatch
              ? 'Envoi en cours...'
              : `Tout envoyer à Tunigo (${stats.ready})`}
          </button>
        </div>
      </div>

      {/* Zone 2 : Tableau éditable de toutes les commandes */}
      {rows.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-gray-300 p-12 text-center text-gray-500">
          Aucune commande dans le tableau. Collez un message Messenger ci-dessus ou cliquez sur « Ligne vide » pour commencer.
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-3 py-3 text-left w-10">#</th>
                  <th className="px-3 py-3 text-left min-w-[200px]">Client (Nom & Tél)</th>
                  <th className="px-3 py-3 text-left min-w-[240px]">Adresse & Gouvernorat</th>
                  <th className="px-3 py-3 text-left min-w-[220px]">Commande & Prix</th>
                  <th className="px-3 py-3 text-left min-w-[170px]">Options Tunigo</th>
                  <th className="px-3 py-3 text-left min-w-[170px]">Statut / BL</th>
                  <th className="px-3 py-3 text-right w-28">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {rows.map((row, idx) => {
                  const isSent = row.status === 'sent';
                  const missing = getRowValidationErrors(row);
                  const disabled = isSent || sendingBatch || sendingRowId === row.clientRowId;

                  return (
                    <tr
                      key={row.clientRowId}
                      className={
                        isSent
                          ? 'bg-green-50/40'
                          : row.status === 'error'
                            ? 'bg-red-50/40'
                            : 'hover:bg-gray-50'
                      }
                    >
                      <td className="px-3 py-3 align-top font-medium text-gray-500">
                        {idx + 1}
                      </td>

                      {/* Client */}
                      <td className="px-3 py-2 align-top space-y-1.5">
                        <input
                          type="text"
                          value={row.nom}
                          disabled={disabled}
                          onChange={(e) => handleUpdateRow(row.clientRowId, 'nom', e.target.value)}
                          placeholder="Nom complet *"
                          className="w-full border border-gray-300 rounded px-2 py-1 text-xs disabled:bg-gray-100"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={row.tel}
                            disabled={disabled}
                            onChange={(e) => handleUpdateRow(row.clientRowId, 'tel', e.target.value)}
                            placeholder="Tél 1 (8 ch.) *"
                            className="w-full border border-gray-300 rounded px-2 py-1 text-xs disabled:bg-gray-100"
                          />
                          <input
                            type="text"
                            value={row.tel2}
                            disabled={disabled}
                            onChange={(e) => handleUpdateRow(row.clientRowId, 'tel2', e.target.value)}
                            placeholder="Tél 2"
                            className="w-full border border-gray-300 rounded px-2 py-1 text-xs disabled:bg-gray-100"
                          />
                        </div>
                      </td>

                      {/* Destination */}
                      <td className="px-3 py-2 align-top space-y-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            value={row.gouvernerat}
                            disabled={disabled}
                            onChange={(e) => handleUpdateRow(row.clientRowId, 'gouvernerat', e.target.value)}
                            className="w-full border border-gray-300 rounded px-1.5 py-1 text-xs disabled:bg-gray-100"
                          >
                            {TUNIGO_GOVERNORATES.map((gov) => (
                              <option key={gov} value={gov}>{gov}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={row.ville}
                            disabled={disabled}
                            onChange={(e) => handleUpdateRow(row.clientRowId, 'ville', e.target.value)}
                            placeholder="Ville / Délégation"
                            className="w-full border border-gray-300 rounded px-2 py-1 text-xs disabled:bg-gray-100"
                          />
                        </div>
                        <input
                          type="text"
                          value={row.adresse}
                          disabled={disabled}
                          onChange={(e) => handleUpdateRow(row.clientRowId, 'adresse', e.target.value)}
                          placeholder="Adresse complète *"
                          className="w-full border border-gray-300 rounded px-2 py-1 text-xs disabled:bg-gray-100"
                        />
                      </td>

                      {/* Commande & Prix */}
                      <td className="px-3 py-2 align-top space-y-1.5">
                        <input
                          type="text"
                          value={row.designation}
                          disabled={disabled}
                          onChange={(e) => handleUpdateRow(row.clientRowId, 'designation', e.target.value)}
                          placeholder="Désignation produit *"
                          className="w-full border border-gray-300 rounded px-2 py-1 text-xs disabled:bg-gray-100"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="flex items-center border border-gray-300 rounded overflow-hidden">
                            <span className="px-1.5 text-[11px] bg-gray-100 text-gray-600">Qté</span>
                            <input
                              type="number"
                              min="1"
                              value={row.nb_article}
                              disabled={disabled}
                              onChange={(e) => handleUpdateRow(row.clientRowId, 'nb_article', e.target.value)}
                              className="w-full px-1.5 py-1 text-xs focus:outline-none disabled:bg-gray-100"
                            />
                          </div>
                          <div className="flex items-center border border-gray-300 rounded overflow-hidden">
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              value={row.prix}
                              disabled={disabled}
                              onChange={(e) => handleUpdateRow(row.clientRowId, 'prix', e.target.value)}
                              placeholder="Prix *"
                              className="w-full px-1.5 py-1 text-xs focus:outline-none disabled:bg-gray-100"
                            />
                            <span className="px-1.5 text-[11px] bg-gray-100 text-gray-600">DT</span>
                          </div>
                        </div>
                      </td>

                      {/* Options Tunigo */}
                      <td className="px-3 py-2 align-top space-y-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            value={row.type_colis}
                            disabled={disabled}
                            onChange={(e) => handleUpdateRow(row.clientRowId, 'type_colis', e.target.value)}
                            className="border border-gray-300 rounded px-1 py-1 text-xs disabled:bg-gray-100"
                            title="Taille colis"
                          >
                            <option value="1">Petit</option>
                            <option value="2">Moyen</option>
                            <option value="3">Grand</option>
                          </select>
                          <select
                            value={row.ouvrir}
                            disabled={disabled}
                            onChange={(e) => handleUpdateRow(row.clientRowId, 'ouvrir', e.target.value)}
                            className="border border-gray-300 rounded px-1 py-1 text-xs disabled:bg-gray-100"
                            title="Ouvrir le colis"
                          >
                            <option value="Non">Ouvrir: Non</option>
                            <option value="Oui">Ouvrir: Oui</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1 text-[11px] text-gray-700 whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={Boolean(row.fragile)}
                              disabled={disabled}
                              onChange={(e) => handleUpdateRow(row.clientRowId, 'fragile', e.target.checked)}
                            />
                            Fragile
                          </label>
                          <input
                            type="text"
                            value={row.msg}
                            disabled={disabled}
                            onChange={(e) => handleUpdateRow(row.clientRowId, 'msg', e.target.value)}
                            placeholder="Note"
                            className="w-full border border-gray-300 rounded px-1.5 py-1 text-xs disabled:bg-gray-100"
                          />
                        </div>
                      </td>

                      {/* Statut */}
                      <td className="px-3 py-2 align-top text-xs space-y-1">
                        {isSent ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-800 font-medium">
                              <CheckCircleIcon className="w-3.5 h-3.5" />
                              Envoyé
                            </span>
                            {row.trackingCode && (
                              <div className="font-mono text-[11px] text-gray-800">
                                {row.trackingCode}
                              </div>
                            )}
                            {row.labelUrl && (
                              <a
                                href={row.labelUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-orange-700 hover:underline font-medium"
                              >
                                <PrinterIcon className="w-3.5 h-3.5" />
                                Imprimer BL
                              </a>
                            )}
                          </div>
                        ) : row.status === 'error' ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-medium">
                              <ExclamationTriangleIcon className="w-3.5 h-3.5" />
                              Erreur
                            </span>
                            <div className="text-[11px] text-red-700">{row.error}</div>
                          </div>
                        ) : missing.length > 0 ? (
                          <div className="space-y-1">
                            <span className="inline-flex px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800 font-medium">
                              Incomplet
                            </span>
                            <div className="text-[11px] text-yellow-800">
                              Manque : {missing.join(', ')}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-medium">
                            Prêt à envoyer
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-3 py-2 align-top text-right">
                        <div className="flex justify-end gap-1">
                          {!isSent && (
                            <button
                              type="button"
                              onClick={() => handleSendSingleRow(row)}
                              disabled={sendingBatch || sendingRowId === row.clientRowId || missing.length > 0}
                              className="p-1.5 text-orange-600 hover:bg-orange-50 rounded disabled:opacity-40"
                              title="Envoyer cette commande seule"
                            >
                              <PaperAirplaneIcon className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDuplicateRow(row)}
                            disabled={sendingBatch}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded disabled:opacity-40"
                            title="Dupliquer"
                          >
                            <DocumentDuplicateIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.clientRowId)}
                            disabled={sendingBatch}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded disabled:opacity-40"
                            title="Retirer du tableau"
                          >
                            <TrashIcon className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminTunigoBatch;

