import { Transaction } from '../types';

export interface ParseResult {
  transactions: Transaction[];
  totalRows: number;
  successCount: number;
  errorCount: number;
  detectedDelimiter: string;
  detectedFormat: string;
}

// Normalize accents and whitespace for reliable keyword matching
function normalizeForMatch(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// RFC-aware CSV row splitter that preserves unquoted spaces
function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

// Convert "17/08/2026", "17/08/26", or "2026-08-17" to "YYYY-MM-DD"
export function normalizeDate(rawDateStr: string): string {
  if (!rawDateStr) return new Date().toISOString().split('T')[0];
  const cleaned = rawDateStr.trim().replace(/"/g, '');

  // Format DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  // Format DD/MM/YY or DD-MM-YY
  const dmyShortMatch = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/);
  if (dmyShortMatch) {
    const day = dmyShortMatch[1].padStart(2, '0');
    const month = dmyShortMatch[2].padStart(2, '0');
    const yearNum = parseInt(dmyShortMatch[3], 10);
    const year = yearNum >= 70 ? `19${dmyShortMatch[3]}` : `20${dmyShortMatch[3]}`;
    return `${year}-${month}-${day}`;
  }

  // Format YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = cleaned.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, '0');
    const day = ymdMatch[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // Fallback try Date.parse
  const timestamp = Date.parse(cleaned);
  if (!isNaN(timestamp)) {
    const d = new Date(timestamp);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  return new Date().toISOString().split('T')[0];
}

// Convert "-470,00" or "570.46" or "1 250,50 €" to number
export function normalizeAmount(rawAmount: string | number): number {
  if (typeof rawAmount === 'number') return rawAmount;
  if (!rawAmount) return 0;

  let str = String(rawAmount).trim();
  // Remove currency signs and spaces
  str = str.replace(/[€$£\s\u00A0]/g, '');
  // Replace comma with dot if it's decimal separator
  // If there is both dot and comma (e.g. 1.250,50), remove dots and replace comma with dot
  if (str.includes('.') && str.includes(',')) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }

  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}

// Smart automatic categorization fallback if category is blank or unclear
export function guessCategory(
  label: string,
  rawDescription: string = '',
  amount?: number
): { category: string; subCategory?: string } {
  const text = normalizeForMatch(`${label} ${rawDescription}`);

  const isOutgoingTransfer =
    text.includes('vir emis') ||
    text.includes('virement emis') ||
    text.includes('virement sortant') ||
    text.includes('vir permanent') ||
    /\bvir(?:ement)?\s+(?:europeen|inst|instantane|sepa|permanent)?\s*emis\b/.test(text) ||
    /\bvir(?:ement)?\s+(?:europeen|inst|instantane|sepa|permanent)?\s*pour\s*:/.test(text);

  const isIncomingTransfer =
    text.includes('vir recu') ||
    text.includes('virement recu') ||
    text.includes('virement entrant') ||
    /\bvir(?:ement)?\s+(?:europeen|inst|instantane|sepa|permanent)?\s*recu\b/.test(text) ||
    /\bvir\s+inst\s+re\b/.test(text);

  const isGenericTransfer =
    isOutgoingTransfer ||
    isIncomingTransfer ||
    /\bvir(?:ement)?\b/.test(text);

  // 1. Outgoing transfers ALWAYS take precedence over "remboursement" in motif/description
  if (isOutgoingTransfer) {
    if (amount !== undefined && amount > 0) {
      return { category: 'Virements reçus', subCategory: 'Virement entrant' };
    }
    return { category: 'Virements émis', subCategory: 'Virement sortant' };
  }

  // 2. Allocations (CAF etc.) when not a negative debit
  if ((text.includes('caf') || text.includes('allocations')) && (amount === undefined || amount >= 0)) {
    return { category: 'Allocations', subCategory: 'Allocations familiales' };
  }

  // 3. Travaux & Bricolage
  if (
    text.includes('leroy merlin') ||
    text.includes('castorama') ||
    text.includes('bricolage') ||
    text.includes('brico') ||
    text.includes('outillage') ||
    text.includes('peinture') ||
    text.includes('travaux') ||
    text.includes('bricomarche') ||
    text.includes('point p') ||
    text.includes('saint maclou')
  ) {
    return { category: 'Travaux', subCategory: 'Bricolage & Matériaux' };
  }

  // 4. Incoming transfers & income keywords (only if not a negative outflow)
  if (
    isIncomingTransfer ||
    text.includes('salaire') ||
    text.includes('paie') ||
    text.includes('remboursement') ||
    text.includes('rembt')
  ) {
    if (amount !== undefined && amount < 0) {
      if (isGenericTransfer) {
        return { category: 'Virements émis', subCategory: 'Virement sortant' };
      }
    } else {
      return { category: 'Virements reçus', subCategory: 'Virement entrant' };
    }
  }

  // 5. Generic "virement" keyword without explicit "emis"/"recu": disambiguate by sign
  if (isGenericTransfer && amount !== undefined) {
    if (amount < 0) {
      return { category: 'Virements émis', subCategory: 'Virement sortant' };
    }
    if (amount > 0) {
      return { category: 'Virements reçus', subCategory: 'Virement entrant' };
    }
  }

  if (text.includes('auchan') || text.includes('carrefour') || text.includes('lidl') || text.includes('leclerc') || text.includes('monoprix') || text.includes('boucher') || text.includes('boulangerie') || text.includes('market') || text.includes('primeur') || text.includes('meat')) {
    return { category: 'Vie quotidienne', subCategory: 'Alimentation' };
  }
  if (text.includes('relais') || text.includes('total') || text.includes('carburant') || text.includes('station') || text.includes('essence') || text.includes('dorez')) {
    return { category: 'Auto et Moto', subCategory: 'Carburant' };
  }
  if (text.includes('stationnem') || text.includes('horod') || text.includes('parking') || text.includes('effia') || text.includes('park chu')) {
    return { category: 'Auto et Moto', subCategory: 'Parking' };
  }
  if (text.includes('amende') || text.includes('contravention') || text.includes('web amende')) {
    return { category: 'Auto et Moto', subCategory: 'Contraventions' };
  }
  if (text.includes('norauto') || text.includes('garage') || text.includes('calinauto') || text.includes('control tech') || text.includes('reparation')) {
    return { category: 'Auto et Moto', subCategory: 'Entretien - Réparation' };
  }
  if (text.includes('sfr') || text.includes('orange') || text.includes('free mobile') || text.includes('bouygues') || text.includes('telephonie') || text.includes('netflix') || text.includes('spotify')) {
    return { category: 'Abonnements et téléphonie', subCategory: 'Téléphonie (fixe et mobile)' };
  }
  if (text.includes('cotisation') || text.includes('tenue de compte') || text.includes('frais') || text.includes('agios') || text.includes('banque')) {
    return { category: 'Services financiers / professionnels', subCategory: 'Frais bancaires' };
  }
  if (text.includes('retrait') || text.includes('dab') || text.includes('cash services') || text.includes('distributeur')) {
    return { category: 'Retraits', subCategory: 'Retrait espèces' };
  }
  if (text.includes('restaurant') || text.includes('boualem') || text.includes('la place') || text.includes('fdl') || text.includes('artisan') || text.includes('bar') || text.includes('uber eats')) {
    return { category: 'Loisirs', subCategory: 'Restaurants & Sorties' };
  }
  if (text.includes('docto') || text.includes('pharmacie') || text.includes('laboratoire') || text.includes('medecin') || text.includes('dentiste') || text.includes('hopital')) {
    return { category: 'Santé', subCategory: 'Santé & Pharmacie' };
  }
  if (text.includes('tunisair') || text.includes('air france') || text.includes('nouvelair') || text.includes('opodo') || text.includes('sncf') || text.includes('vol') || text.includes('hotel') || text.includes('voyage')) {
    return { category: 'Voyages et Transports', subCategory: 'Transports longue distance' };
  }
  if (text.includes('loyer') || text.includes('edf') || text.includes('engie')) {
    return { category: 'Logement', subCategory: 'Logement & Énergie' };
  }

  return { category: 'Autres dépenses', subCategory: '' };
}

// Parse Raw Statement Text (Handles French Bank exports & standard CSVs)
export function parseBankStatement(csvText: string): ParseResult {
  const cleanedCsv = (csvText || '').replace(/^\uFEFF/, '').trim();
  if (!cleanedCsv) {
    return { transactions: [], totalRows: 0, successCount: 0, errorCount: 0, detectedDelimiter: ';', detectedFormat: 'Empty' };
  }

  // Detect delimiter
  const firstLines = cleanedCsv.split(/\r?\n/).slice(0, 5).join('\n');
  const semicolonCount = (firstLines.match(/;/g) || []).length;
  const commaCount = (firstLines.match(/,/g) || []).length;
  const tabCount = (firstLines.match(/\t/g) || []).length;

  let delimiter = ';';
  if (commaCount > semicolonCount && commaCount > tabCount) {
    delimiter = ',';
  } else if (tabCount > semicolonCount && tabCount > commaCount) {
    delimiter = '\t';
  }

  const lines = cleanedCsv.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length === 0) {
    return { transactions: [], totalRows: 0, successCount: 0, errorCount: 0, detectedDelimiter: delimiter, detectedFormat: 'Empty' };
  }

  // Analyze header line
  const headerCells = splitCsvLine(lines[0], delimiter).map(c => c.toLowerCase().replace(/"/g, '').trim());
  
  let dateIdx = -1;
  let bookingDateIdx = -1;
  let labelIdx = -1;
  let rawDescIdx = -1;
  let categoryIdx = -1;
  let subCategoryIdx = -1;
  let amountIdx = -1;
  let soldeIdx = -1;
  let debitIdx = -1;
  let creditIdx = -1;
  let pointedIdx = -1;
  let accountNumIdx = -1;
  let accountLabelIdx = -1;
  let notesIdx = -1;

  headerCells.forEach((header, idx) => {
    const normHeader = normalizeForMatch(header);
    if (normHeader.includes('date transaction') || (normHeader.includes('date') && dateIdx === -1 && !normHeader.includes('compta') && !normHeader.includes('valeur'))) {
      dateIdx = idx;
    } else if (normHeader.includes('date comptabilisation') || normHeader.includes('date valeur') || normHeader.includes('booking date')) {
      bookingDateIdx = idx;
    } else if (
      (normHeader.includes('libell') && (normHeader.includes('op') || normHeader.includes('court') || normHeader.includes('trans'))) ||
      normHeader.includes('description') ||
      normHeader.includes('payee') ||
      normHeader.includes('merchant')
    ) {
      if (labelIdx === -1) labelIdx = idx;
    } else if (
      (normHeader.includes('libell') && (normHeader.includes('complet') || normHeader.includes('detail'))) ||
      normHeader.includes('detail / motif') ||
      normHeader.includes('motif') ||
      normHeader.includes('memo')
    ) {
      if (rawDescIdx === -1) rawDescIdx = idx;
    } else if (normHeader === 'notes' || normHeader === 'note') {
      notesIdx = idx;
    } else if (normHeader.includes('sous-cat') || normHeader.includes('sub-cat') || normHeader.includes('sous cat')) {
      subCategoryIdx = idx;
    } else if (normHeader.includes('cat') && !normHeader.includes('sous')) {
      categoryIdx = idx;
    } else if (normHeader.includes('montant') || normHeader.includes('amount')) {
      amountIdx = idx;
    } else if (normHeader.includes('solde') || normHeader.includes('balance')) {
      soldeIdx = idx;
    } else if (normHeader.includes('debit') || normHeader.includes('depense')) {
      debitIdx = idx;
    } else if (normHeader.includes('credit') || normHeader.includes('recette') || normHeader.includes('revenu')) {
      creditIdx = idx;
    } else if (normHeader.includes('point') || normHeader.includes('status') || normHeader.includes('reconciled') || normHeader.includes('rapproch')) {
      pointedIdx = idx;
    } else if (normHeader.includes('num compte') || normHeader.includes('account number') || (normHeader.includes('compte') && !normHeader.includes('libell'))) {
      accountNumIdx = idx;
    } else if (normHeader.includes('libell') && normHeader.includes('compte')) {
      accountLabelIdx = idx;
    }
  });

  if (amountIdx === -1 && debitIdx === -1 && creditIdx === -1 && soldeIdx !== -1) {
    amountIdx = soldeIdx;
  }

  // Fallbacks if no matching header keywords found
  if (dateIdx === -1) dateIdx = 0;
  if (labelIdx === -1) labelIdx = headerCells.length > 4 ? 4 : (headerCells.length > 1 ? 1 : 0);
  if (amountIdx === -1 && debitIdx === -1 && creditIdx === -1) {
    amountIdx = headerCells.length > 8 ? 8 : headerCells.length - 1;
  }

  const transactions: Transaction[] = [];
  let successCount = 0;
  let errorCount = 0;

  // Process data lines (start at index 1 if header exists)
  const startIndex = 1;

  for (let i = startIndex; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine.trim()) continue;

    const cells = splitCsvLine(rawLine, delimiter);

    if (cells.length < 2) {
      errorCount++;
      continue;
    }

    try {
      const rawDate = cells[dateIdx] || '';
      const rawBookingDate = bookingDateIdx !== -1 ? cells[bookingDateIdx] : undefined;
      const rawLabel = cells[labelIdx] || cells[0] || 'Transaction';
      const rawDesc = rawDescIdx !== -1 ? cells[rawDescIdx] : undefined;
      let rawCat = categoryIdx !== -1 ? cells[categoryIdx] : '';
      let rawSubCat = subCategoryIdx !== -1 ? cells[subCategoryIdx] : '';
      const rawNotes = notesIdx !== -1 ? cells[notesIdx] : undefined;
      
      // Calculate amount
      let amount = 0;
      if (amountIdx !== -1 && cells[amountIdx] !== undefined) {
        amount = normalizeAmount(cells[amountIdx]);
      } else if (debitIdx !== -1 || creditIdx !== -1) {
        const debit = debitIdx !== -1 ? normalizeAmount(cells[debitIdx] || '0') : 0;
        const credit = creditIdx !== -1 ? normalizeAmount(cells[creditIdx] || '0') : 0;
        amount = credit > 0 ? credit : -Math.abs(debit);
      }

      // Reconciled status
      const rawPointed = pointedIdx !== -1 ? (cells[pointedIdx] || '').toLowerCase() : '';
      const isPointed = rawPointed === 'oui' || rawPointed === 'yes' || rawPointed === 'true' || rawPointed === '1' || rawPointed === 'x';

      // Clean category if corrupted or blank
      if (!rawCat || rawCat.trim() === '' || rawCat.includes('\uFFFD')) {
        const guessed = guessCategory(rawLabel, rawDesc, amount);
        rawCat = guessed.category;
        if (!rawSubCat) rawSubCat = guessed.subCategory || '';
      }

      // Clean corrupted encoding characters like '\uFFFD'
      let cleanLabel = rawLabel.replace(/\uFFFD/g, 'é').replace(/\s+/g, ' ').trim();
      let cleanCat = rawCat.replace(/\uFFFD/g, 'é').trim();
      let cleanSubCat = rawSubCat ? rawSubCat.replace(/\uFFFD/g, 'é').trim() : undefined;
      let cleanDesc = rawDesc ? rawDesc.replace(/\uFFFD/g, 'é').trim() : undefined;
      const cleanNotes = rawNotes ? rawNotes.replace(/\uFFFD/g, 'é').trim() : undefined;

      // Normalize transfer category names & fix misclassified outgoing vs incoming transfers
      const normCat = normalizeForMatch(cleanCat);
      if (
        normCat === 'virement emis' ||
        normCat === 'virements emis' ||
        normCat === 'virement sortant' ||
        normCat === 'virements sortants'
      ) {
        cleanCat = amount > 0 ? 'Virements reçus' : 'Virements émis';
      } else if (
        normCat === 'virement recu' ||
        normCat === 'virements recu' ||
        normCat === 'virements recus' ||
        normCat === 'virement entrant' ||
        normCat === 'virements entrants'
      ) {
        cleanCat = amount < 0 ? 'Virements émis' : 'Virements reçus';
      }

      // Also catch bank misclassifications where label explicitly says VIR EMIS with negative amount
      const checkText = normalizeForMatch(`${cleanLabel} ${cleanDesc || ''} ${cleanSubCat || ''}`);
      if (
        amount < 0 &&
        (normCat.includes('virement') || normCat === 'autres depenses') &&
        (checkText.includes('vir emis') ||
          checkText.includes('virement emis') ||
          /\bvir(?:ement)?\s+(?:europeen|inst|instantane|sepa|permanent)?\s*emis\b/.test(checkText))
      ) {
        cleanCat = 'Virements émis';
        if (!cleanSubCat) cleanSubCat = 'Virement sortant';
      }

      // Migrate bricolage/leroy merlin bank default sub-categories to Travaux
      if (
        cleanCat === 'Vie quotidienne' &&
        (cleanSubCat?.toLowerCase().includes('bricolage') ||
          checkText.includes('leroy merlin') ||
          checkText.includes('castorama') ||
          checkText.includes('brico'))
      ) {
        cleanCat = 'Travaux';
        cleanSubCat = 'Bricolage & Matériaux';
      } else if (cleanCat === 'Logement' && checkText.includes('travaux')) {
        cleanCat = 'Travaux';
        cleanSubCat = 'Rénovation & Aménagement';
      }

      const date = normalizeDate(rawDate);
      const bookingDate = rawBookingDate ? normalizeDate(rawBookingDate) : undefined;

      // Unique synthetic ID
      const id = `tx-${date}-${Math.abs(amount).toFixed(2)}-${i}-${Math.random().toString(36).substring(2, 7)}`;

      transactions.push({
        id,
        date,
        bookingDate,
        accountNumber: accountNumIdx !== -1 ? cells[accountNumIdx] : undefined,
        accountLabel: accountLabelIdx !== -1 ? cells[accountLabelIdx] : undefined,
        label: cleanLabel,
        rawDescription: cleanDesc,
        category: cleanCat || 'Autres dépenses',
        subCategory: cleanSubCat,
        amount,
        isPointed,
        currency: 'EUR',
        notes: cleanNotes || undefined,
      });

      successCount++;
    } catch {
      errorCount++;
    }
  }

  // Sort by date descending
  transactions.sort((a, b) => b.date.localeCompare(a.date));

  return {
    transactions,
    totalRows: lines.length - 1,
    successCount,
    errorCount,
    detectedDelimiter: delimiter,
    detectedFormat: delimiter === ';' ? 'French Bank Statement (Semicolon)' : 'Standard CSV Format',
  };
}
