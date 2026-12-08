const GOVERNORATE_ALIASES = [
  ['Ariana', ['ariana', 'l ariana', 'lariana', 'أريانة', 'اريانة']],
  ['Beja', ['beja', 'béja', 'باجة']],
  ['Ben Arous', ['ben arous', 'benarous', 'بن عروس']],
  ['Bizerte', ['bizerte', 'benzart', 'بنزرت']],
  ['Gabes', ['gabes', 'gabès', 'قابس']],
  ['Gafsa', ['gafsa', 'قفصة']],
  ['Jendouba', ['jendouba', 'jandouba', 'جندوبة']],
  ['Kairouan', ['kairouan', 'kairaouan', 'kerouan', 'القيروان', 'قيروان']],
  ['Kasserine', ['kasserine', 'kassrine', 'gasserine', 'القصرين', 'قصرين']],
  ['Kebili', ['kebili', 'kébili', 'gbili', 'قبلي']],
  ['LE Kef', ['le kef', 'kef', 'el kef', 'الكاف', 'كاف']],
  ['Mahdia', ['mahdia', 'mahdiya', 'المهدية', 'مهدية']],
  ['Mannouba', ['mannouba', 'manouba', 'la manouba', 'منوبة']],
  ['Medenine', ['medenine', 'médenine', 'mednine', 'مدنين']],
  ['Monastir', ['monastir', 'mestir', 'mistir', 'المنستير', 'منستير']],
  ['Nabeul', ['nabeul', 'nabul', 'نابل']],
  ['Sfax', ['sfax', 'sfaks', 'صفاقس']],
  ['Sidi Bouzid', ['sidi bouzid', 'sidibouzid', 'bouzid', 'سيدي بوزيد']],
  ['Siliana', ['siliana', 'selyana', 'سليانة']],
  ['Sousse', ['sousse', 'susa', 'sousa', 'سوسة']],
  ['Tataouine', ['tataouine', 'tataouin', 'tatouine', 'تطاوين']],
  ['Tozeur', ['tozeur', 'touzer', 'توزر']],
  ['Tunis', ['tunis', 'tounes', 'تونس']],
  ['Zaghouan', ['zaghouan', 'zaghouen', 'زغوان']],
];

const CITY_TO_GOVERNORATE = [
  ['La Marsa', 'Tunis', ['marsa', 'la marsa', 'المرسى']],
  ['Carthage', 'Tunis', ['carthage', 'قرطاج']],
  ['Le Bardo', 'Tunis', ['bardo', 'le bardo', 'باردو']],
  ['El Menzah', 'Tunis', ['menzah', 'el menzah', 'المنزه']],
  ['El Manar', 'Tunis', ['manar', 'el manar', 'المنار']],
  ['Lac', 'Tunis', ['lac 1', 'lac 2', 'les berges du lac', 'du lac']],
  ['La Goulette', 'Tunis', ['goulette', 'la goulette', 'حلق الوادي']],
  ['Le Kram', 'Tunis', ['kram', 'le kram', 'الكرم']],
  ['Ezzouhour', 'Tunis', ['ezzouhour', 'الزهور']],
  ['El Ouardia', 'Tunis', ['ouardia', 'الوردية']],
  ['Bab Bhar', 'Tunis', ['bab bhar', 'centre ville tunis']],
  ['La Soukra', 'Ariana', ['soukra', 'la soukra', 'سكرة']],
  ['Ennasr', 'Ariana', ['ennasr', 'nasr', 'النصر']],
  ['Raoued', 'Ariana', ['raoued', 'رواد']],
  ['Mnihla', 'Ariana', ['mnihla', 'المنيهلة']],
  ['Ettadhamen', 'Ariana', ['ettadhamen', 'tadhamen', 'التضامن']],
  ['El Mourouj', 'Ben Arous', ['mourouj', 'el mourouj', 'المروج']],
  ['Rades', 'Ben Arous', ['rades', 'radès', 'رادس']],
  ['Ezzahra', 'Ben Arous', ['ezzahra', 'zahra', 'الزهراء']],
  ['Hammam Lif', 'Ben Arous', ['hammam lif', 'hammam-lif', 'حمام الأنف']],
  ['Megrine', 'Ben Arous', ['megrine', 'mégrine', 'مقرين']],
  ['Boumhel', 'Ben Arous', ['boumhel', 'بومهل']],
  ['Mornag', 'Ben Arous', ['mornag', 'مرناق']],
  ['Oued Ellil', 'Mannouba', ['oued ellil', 'وادي الليل']],
  ['Douar Hicher', 'Mannouba', ['douar hicher', 'دوار هيشر']],
  ['Denden', 'Mannouba', ['denden', 'الدندان']],
  ['Tebourba', 'Mannouba', ['tebourba', 'طبربة']],
  ['Hammamet', 'Nabeul', ['hammamet', 'yasmine hammamet', 'الحمامات']],
  ['Kelibia', 'Nabeul', ['kelibia', 'kélibia', 'قليبية']],
  ['Korba', 'Nabeul', ['korba', 'قربة']],
  ['Dar Chaabane', 'Nabeul', ['dar chaabane', 'دار شعبان']],
  ['Beni Khiar', 'Nabeul', ['beni khiar', 'بني خيار']],
  ['Grombalia', 'Nabeul', ['grombalia', 'قرمبالية']],
  ['Soliman', 'Nabeul', ['soliman', 'سليمان']],
  ['Menzel Temime', 'Nabeul', ['menzel temime', 'منزل تميم']],
  ['Akouda', 'Sousse', ['akouda', 'أكودة']],
  ['Hammam Sousse', 'Sousse', ['hammam sousse', 'hammam-sousse', 'حمام سوسة']],
  ['Kantaoui', 'Sousse', ['kantaoui', 'el kantaoui', 'القنطاوي']],
  ['Msaken', 'Sousse', ['msaken', 'm saken', 'مساكن']],
  ['Kalaa Kebira', 'Sousse', ['kalaa kebira', 'kalaa kbira', 'القلعة الكبيرة']],
  ['Kalaa Seghira', 'Sousse', ['kalaa seghira', 'kalaa sghira', 'القلعة الصغيرة']],
  ['Enfidha', 'Sousse', ['enfidha', 'enfida', 'النفيضة']],
  ['Sahloul', 'Sousse', ['sahloul', 'سهلول']],
  ['Khzema', 'Sousse', ['khzema', 'khezama', 'خزامة']],
  ['Ksar Hellal', 'Monastir', ['ksar hellal', 'قصر هلال']],
  ['Moknine', 'Monastir', ['moknine', 'مكنين']],
  ['Jemmal', 'Monastir', ['jemmal', 'jammel', 'جمال']],
  ['Sahline', 'Monastir', ['sahline', 'ساحلين']],
  ['Teboulba', 'Monastir', ['teboulba', 'طبلبة']],
  ['Bembla', 'Monastir', ['bembla', 'بنبلة']],
  ['Bekalta', 'Monastir', ['bekalta', 'البقالطة']],
  ['Sayada', 'Monastir', ['sayada', 'صيادة']],
  ['El Jem', 'Mahdia', ['el jem', 'jem', 'الجم']],
  ['Ksour Essef', 'Mahdia', ['ksour essef', 'قصور الساف']],
  ['Chebba', 'Mahdia', ['chebba', 'la chebba', 'الشابة']],
  ['Sakiet Ezzit', 'Sfax', ['sakiet ezzit', 'ساقية الزيت']],
  ['Sakiet Eddaier', 'Sfax', ['sakiet eddaier', 'ساقية الدائر']],
  ['Gremda', 'Sfax', ['gremda', 'قرمدة']],
  ['El Ain', 'Sfax', ['route el ain', 'el ain sfax']],
  ['Menzel Bourguiba', 'Bizerte', ['menzel bourguiba', 'منزل بورقيبة']],
  ['Mateur', 'Bizerte', ['mateur', 'ماطر']],
  ['Ras Jebel', 'Bizerte', ['ras jebel', 'رأس الجبل']],
  ['Zarzouna', 'Bizerte', ['zarzouna', 'جرزونة']],
  ['Djerba', 'Medenine', ['djerba', 'jerba', 'houmt souk', 'midoun', 'جربة']],
  ['Zarzis', 'Medenine', ['zarzis', 'جرجيس']],
  ['Ben Guerdane', 'Medenine', ['ben guerdane', 'benguerdane', 'بن قردان']],
  ['Tabarka', 'Jendouba', ['tabarka', 'طبرقة']],
  ['Douz', 'Kebili', ['douz', 'دوز']],
  ['Nefta', 'Tozeur', ['nefta', 'نفطة']],
  ['Metlaoui', 'Gafsa', ['metlaoui', 'المتلوي']],
  ['Fahs', 'Zaghouan', ['fahs', 'el fahs', 'الفحص']],
];

function stripAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(normalizedText, phrase) {
  const normPhrase = stripAccents(phrase).trim();
  if (!normPhrase) return false;
  if (/[\u0600-\u06FF]/.test(normPhrase)) {
    return normalizedText.includes(normPhrase);
  }
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(normPhrase)}(?=$|[^a-z0-9])`, 'i');
  return pattern.test(normalizedText);
}

export function detectGovernorateAndCity(text) {
  const normalized = stripAccents(text);
  let gouvernerat = '';
  let ville = '';

  for (const [govName, aliases] of GOVERNORATE_ALIASES) {
    if (aliases.some((alias) => containsWholePhrase(normalized, alias))) {
      gouvernerat = govName;
      break;
    }
  }

  for (const [cityLabel, govName, aliases] of CITY_TO_GOVERNORATE) {
    if (aliases.some((alias) => containsWholePhrase(normalized, alias))) {
      ville = cityLabel;
      if (!gouvernerat) {
        gouvernerat = govName;
      }
      break;
    }
  }

  return { gouvernerat, ville };
}

/**
 * Extrait les numéros tunisiens à 8 chiffres (commençant par 2, 4, 5, 7 ou 9).
 */
export function extractTunisianPhones(text) {
  const source = String(text || '');
  const regex = /(?:\+?216[\s.-]*|00216[\s.-]*)?([24579]\d(?:[\s.-]*\d){6})\b/g;
  const found = [];
  const seen = new Set();

  let match;
  while ((match = regex.exec(source)) !== null) {
    const digits = match[1].replace(/\D/g, '');
    if (digits.length === 8 && !seen.has(digits)) {
      seen.add(digits);
      found.push({ digits, raw: match[0] });
    }
  }
  return found;
}

const LABEL_MAP = [
  { key: 'nom', pattern: /^(?:nom(?:\s+et\s+pr[ée]nom)?|pr[ée]nom|client|destinataire|الإسم|الاسم(?:\s+واللقب)?|اللقب)\s*[:=\-–]\s*(.+)$/i },
  { key: 'tel2', pattern: /^(?:t[ée]l(?:[ée]phone)?\s*2|num[ée]ro\s*2|gsm\s*2|الهاتف\s*2)\s*[:=\-–]\s*(.+)$/i },
  { key: 'tel', pattern: /^(?:t[ée]l(?:[ée]phone)?|num(?:[ée]ro)?(?:\s+de\s+t[ée]l[ée]phone)?|gsm|portable|phone|mobile|الهاتف|رقم\s+الهاتف|نومرو)\s*[:=\-–]\s*(.+)$/i },
  { key: 'gouvernerat', pattern: /^(?:gouvern[eo]rat|gov|wilaya|الولاية)\s*[:=\-–]\s*(.+)$/i },
  { key: 'ville', pattern: /^(?:ville|d[ée]l[ée]gation|r[ée]gion|zone|cite|المعتمدية|المدينة)\s*[:=\-–]\s*(.+)$/i },
  { key: 'adresse', pattern: /^(?:adresse(?:\s+exacte)?|adr|address|العنوان)\s*[:=\-–]\s*(.+)$/i },
  { key: 'designation', pattern: /^(?:produit|article|commande|d[ée]signation|mod[èe]le|pack|المنتج|الطلبية)\s*[:=\-–]\s*(.+)$/i },
  { key: 'prix', pattern: /^(?:prix|total|montant|tarif|cod|السعر|الثمن)\s*[:=\-–]\s*(.+)$/i },
  { key: 'nb_article', pattern: /^(?:quantit[ée]|qt[ée]|nombre(?:\s+d'articles)?|nb(?:\s+article)?|qty|الكمية)\s*[:=\-–]\s*(.+)$/i },
  { key: 'msg', pattern: /^(?:note|remarque|commentaire|msg|message|ملاحظة)\s*[:=\-–]\s*(.+)$/i },
];

function extractPriceFromText(text, phoneDigitsSet) {
  const source = String(text || '');
  // 1. Prix explicite avec unité (ex: 65 dt, 65.5 TND, 65 دينار)
  const currencyMatch = source.match(/(\d+(?:[.,]\d{1,3})?)\s*(?:dt|tnd|dinars?|dinar|د\.?ت|دينار)\b/i);
  if (currencyMatch) {
    const val = parseFloat(currencyMatch[1].replace(',', '.'));
    if (Number.isFinite(val)) return String(val);
  }

  // 2. Nombre isolé qui n'est pas un numéro de téléphone ni une année
  const numbers = source.match(/\b\d+(?:[.,]\d{1,3})?\b/g) || [];
  for (const numStr of numbers) {
    const digitsOnly = numStr.replace(/\D/g, '');
    if (phoneDigitsSet.has(digitsOnly) || digitsOnly.length >= 7) continue;
    const val = parseFloat(numStr.replace(',', '.'));
    if (Number.isFinite(val) && val >= 5 && val <= 5000 && val !== 2025 && val !== 2026) {
      return String(val);
    }
  }
  return '';
}

function extractQuantityFromText(text) {
  const match = String(text || '').match(/(?:\b(\d+)\s*[x×]\b|\b[x×]\s*(\d+)\b|\b(\d+)\s*(?:pi[èe]ces?|articles?)\b)/i);
  if (!match) return '';
  const qty = parseInt(match[1] || match[2] || match[3], 10);
  return Number.isFinite(qty) && qty > 0 && qty < 100 ? String(qty) : '';
}

function looksLikeAddress(line) {
  return /\b(rue|av\.?|avenue|cit[ée]|lot\.?|imm\.?|r[ée]sidence|route|rte|quartier|pr[èe]s|face|bloc|app|étage|etage|km)\b|نهج|شارع|حي|عمارة|طريق|أمام/i.test(
    line
  );
}

function removeMatchedTokens(line, phones) {
  let cleaned = line;
  for (const p of phones) {
    cleaned = cleaned.replace(p.raw, ' ');
  }
  return cleaned.replace(/^[\s,\-|–•*]+|[\s,\-|–•*]+$/g, '').trim();
}

/**
 * Analyse un message Messenger (format structuré ou texte libre) et retourne les champs de commande.
 */
export function parseMessengerMessage(rawText) {
  const text = String(rawText || '').trim();
  const result = {
    nom: '',
    tel: '',
    tel2: '',
    gouvernerat: '',
    ville: '',
    adresse: '',
    designation: '',
    nb_article: '1',
    prix: '',
    msg: '',
  };

  if (!text) return result;

  const phones = extractTunisianPhones(text);
  const phoneDigitsSet = new Set(phones.map((p) => p.digits));
  if (phones[0]) result.tel = phones[0].digits;
  if (phones[1]) result.tel2 = phones[1].digits;

  // Découper en lignes, et si une seule ligne contient plusieurs virgules/slashs/pipes, découper aussi
  let lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 1 && (lines[0].includes(',') || lines[0].includes('|') || lines[0].includes('/'))) {
    const sep = lines[0].includes('|') ? '|' : lines[0].includes(',') ? ',' : '/';
    const parts = lines[0].split(sep).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 3) {
      lines = parts;
    }
  }

  const unlabeledLines = [];

  for (const line of lines) {
    let matchedLabel = false;
    for (const { key, pattern } of LABEL_MAP) {
      const m = line.match(pattern);
      if (m) {
        matchedLabel = true;
        const val = m[1].trim();
        if (key === 'tel') {
          const p = extractTunisianPhones(val);
          if (p[0]) result.tel = p[0].digits;
        } else if (key === 'tel2') {
          const p = extractTunisianPhones(val);
          if (p[0]) result.tel2 = p[0].digits;
        } else if (key === 'gouvernerat') {
          const detected = detectGovernorateAndCity(val);
          result.gouvernerat = detected.gouvernerat || val;
          if (!result.ville && detected.ville) result.ville = detected.ville;
        } else if (key === 'ville') {
          const detected = detectGovernorateAndCity(val);
          result.ville = val;
          if (!result.gouvernerat && detected.gouvernerat) result.gouvernerat = detected.gouvernerat;
        } else if (key === 'prix') {
          const p = extractPriceFromText(val, phoneDigitsSet);
          result.prix = p || val.replace(/[^\d.,]/g, '').replace(',', '.');
        } else if (key === 'nb_article') {
          const q = parseInt(val.replace(/\D/g, ''), 10);
          if (Number.isFinite(q) && q > 0) result.nb_article = String(q);
        } else {
          result[key] = result[key] ? `${result[key]}, ${val}` : val;
        }
        break;
      }
    }

    if (!matchedLabel) {
      unlabeledLines.push(line);
    }
  }

  // Détection gouvernorat/ville sur l'ensemble du texte si pas encore trouvés
  const globalGeo = detectGovernorateAndCity(text);
  if (!result.gouvernerat && globalGeo.gouvernerat) result.gouvernerat = globalGeo.gouvernerat;
  if (!result.ville && globalGeo.ville) result.ville = globalGeo.ville;

  // Analyser les lignes sans étiquette
  const remaining = [];
  for (const rawLine of unlabeledLines) {
    const line = removeMatchedTokens(rawLine, phones);
    if (!line) continue;

    // Si la ligne ne contient que le nom du gouvernorat/ville (ex: "Sousse - Akouda")
    const lineGeo = detectGovernorateAndCity(line);
    const words = line.split(/[\s,\-–/]+/).filter(Boolean);
    if ((lineGeo.gouvernerat || lineGeo.ville) && words.length <= 4 && !looksLikeAddress(line) && !/\d/.test(line)) {
      if (!result.ville && lineGeo.ville) result.ville = lineGeo.ville;
      if (!result.gouvernerat && lineGeo.gouvernerat) result.gouvernerat = lineGeo.gouvernerat;
      // Si la ligne contient un second mot qui n'est pas le gouvernorat, l'utiliser comme ville
      if (!result.ville && lineGeo.gouvernerat && words.length >= 2) {
        const nonGov = words.filter((w) => !detectGovernorateAndCity(w).gouvernerat).join(' ');
        if (nonGov) result.ville = nonGov;
      }
      continue;
    }

    if (!result.prix && /\d+(?:[.,]\d+)?\s*(?:dt|tnd|dinars?|د\.?ت|دينار)/i.test(line)) {
      result.prix = extractPriceFromText(line, phoneDigitsSet);
      const q = extractQuantityFromText(line);
      if (q) result.nb_article = q;
      const productPart = line
        .replace(/(\d+(?:[.,]\d{1,3})?)\s*(?:dt|tnd|dinars?|dinar|د\.?ت|دينار)\b/gi, '')
        .replace(/^[\s,\-–]+|[\s,\-–]+$/g, '')
        .trim();
      if (productPart && !result.designation) {
        result.designation = productPart;
      }
      continue;
    }

    if (!result.adresse && looksLikeAddress(line)) {
      result.adresse = line;
      continue;
    }

    remaining.push(line);
  }

  for (const line of remaining) {
    if (!result.nom && !/\d/.test(line) && line.split(/\s+/).length <= 5) {
      result.nom = line;
    } else if (!result.adresse && (looksLikeAddress(line) || (result.nom && !result.designation && remaining.length >= 2))) {
      if (!result.adresse && remaining.indexOf(line) === 0 && !result.designation) {
        result.adresse = line;
      } else if (!result.designation) {
        result.designation = line;
      } else {
        result.adresse = result.adresse ? `${result.adresse}, ${line}` : line;
      }
    } else if (!result.designation) {
      const q = extractQuantityFromText(line);
      if (q) result.nb_article = q;
      result.designation = line;
    } else if (!result.adresse) {
      result.adresse = line;
    } else {
      result.msg = result.msg ? `${result.msg} | ${line}` : line;
    }
  }

  if (!result.prix) {
    result.prix = extractPriceFromText(text, phoneDigitsSet);
  }
  if (result.nb_article === '1') {
    const globalQty = extractQuantityFromText(result.designation || text);
    if (globalQty) result.nb_article = globalQty;
  }

  return result;
}

/**
 * Découpe un collage contenant une ou plusieurs commandes Messenger.
 */
export function parseMessengerBatch(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return [];

  // 1. Séparateurs explicites (---, ===, ***)
  if (/^\s*[-=*]{3,}\s*$/m.test(text)) {
    return text
      .split(/^\s*[-=*]{3,}\s*$/m)
      .map((chunk) => chunk.trim())
      .filter(Boolean)
      .map(parseMessengerMessage);
  }

  // 2. Blocs séparés par une ligne vide si au moins 2 blocs contiennent un téléphone
  const blocks = text
    .split(/\r?\n\s*\r?\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length > 1) {
    const blocksWithPhones = blocks.filter((b) => extractTunisianPhones(b).length > 0).length;
    if (blocksWithPhones >= 2) {
      return blocks.map(parseMessengerMessage);
    }
  }

  return [parseMessengerMessage(text)];
}

