import {
  Transaction,
  BudgetCategory,
  FilterOptions,
  FinancialStats,
  CategorySpending,
  MonthlyCashFlow,
  Rule503020Data,
  DayOfWeekData,
  BudgetVarianceData,
  FixedVsVariableData,
  OperationType,
  MerchantAggregate,
} from '../types';

export const OPERATION_TYPE_OPTIONS: { value: OperationType; label: string; shortLabel: string }[] = [
  { value: 'card', label: 'Paiement par carte', shortLabel: 'Carte' },
  { value: 'withdrawal', label: 'Retrait DAB / Espèces', shortLabel: 'Retrait DAB' },
  { value: 'transfer_out', label: 'Virement émis', shortLabel: 'Vir. émis' },
  { value: 'transfer_in', label: 'Virement reçu', shortLabel: 'Vir. reçu' },
  { value: 'direct_debit', label: 'Prélèvement SEPA', shortLabel: 'Prélèvement' },
  { value: 'bank_fee', label: 'Frais bancaires', shortLabel: 'Frais' },
  { value: 'other', label: 'Autre opération', shortLabel: 'Autre' },
];

function normalizeTextForOp(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function detectOperationType(tx: Transaction): OperationType {
  const label = normalizeTextForOp(tx.label);
  const desc = normalizeTextForOp(tx.rawDescription || '');
  const cat = normalizeTextForOp(tx.category || '');
  const combined = `${label} ${desc}`;

  // 1. Bank fees (checked before card since "FRAIS PAIEMENT ... CARTE" contains "carte")
  if (
    combined.includes('tenue de compte') ||
    combined.includes('frais paiement') ||
    combined.includes('frais bancaire') ||
    combined.includes('cotisation') ||
    combined.includes('agios') ||
    combined.includes('commission')
  ) {
    return 'bank_fee';
  }

  // 2. ATM Withdrawals (checked before card since "CARTE X0374 RETRAIT DAB..." starts with "CARTE")
  if (
    combined.includes('retrait dab') ||
    combined.includes('retrait ') ||
    combined.startsWith('retrait') ||
    combined.includes('cash services') ||
    combined.includes('distributeur') ||
    cat === 'retraits'
  ) {
    return 'withdrawal';
  }

  // 3. Outgoing & Incoming Transfers
  const isOutgoingText =
    combined.includes('vir emis') ||
    combined.includes('vir europeen emis') ||
    combined.includes('vir inst emis') ||
    combined.includes('virement emis') ||
    combined.includes('virement sortant');

  const isIncomingText =
    combined.includes('vir recu') ||
    combined.includes('vir inst re') ||
    combined.includes('virement recu') ||
    combined.includes('virement entrant');

  const isGenericTransfer = combined.includes('virement') || /\bvir\b/.test(combined);

  if (isOutgoingText || cat === 'virements emis' || (isGenericTransfer && tx.amount < 0)) {
    return 'transfer_out';
  }
  if (isIncomingText || cat === 'virements recuts' || cat === 'virements recus' || (isGenericTransfer && tx.amount > 0)) {
    return 'transfer_in';
  }

  // 4. Direct debits
  if (
    combined.includes('prelevement') ||
    combined.includes('prlv') ||
    combined.includes('mandat') ||
    combined.includes('sepa')
  ) {
    return 'direct_debit';
  }

  // 5. Card payments
  if (
    combined.includes('carte ') ||
    combined.startsWith('carte') ||
    combined.includes('cb ') ||
    combined.includes('commerce electronique')
  ) {
    return 'card';
  }

  return 'other';
}

export function normalizeOperationSignature(label: string): string {
  return (label || '')
    .toUpperCase()
    .replace(/^CARTE\s+X\d+\s+(\d{2}\/\d{2}\s+)?/i, '')
    .replace(/\d{2}\/\d{2}\/\d{2,4}/g, '')
    .replace(/\d{2}H\d{2}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getSimilarTransactions(
  targetTx: Transaction,
  allTransactions: Transaction[]
): Transaction[] {
  const sig = normalizeOperationSignature(targetTx.label);
  if (!sig || sig.length < 3) return [];
  return allTransactions.filter(tx => {
    if (tx.id === targetTx.id) return false;
    const otherSig = normalizeOperationSignature(tx.label);
    return otherSig === sig || (sig.length >= 6 && (otherSig.includes(sig) || sig.includes(otherSig)));
  });
}

function toTitleCaseMerchant(str: string): string {
  const lowerWords = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'au', 'aux', 'pour']);
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((word, idx) => {
      if (/^(SFR|CAF|DAB|SNCF|EDF|LBI)$/i.test(word)) return word.toUpperCase();
      const lower = word.toLowerCase();
      if (idx > 0 && lowerWords.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function extractMerchantName(txOrLabel: Transaction | string): string {
  const rawLabel = typeof txOrLabel === 'string' ? txOrLabel : txOrLabel.label || '';
  const upper = rawLabel.toUpperCase().trim();

  if (!upper) return 'Opération sans libellé';

  // Known frequent bank merchants & clear canonical enseigne names
  if (upper.includes('LEROY MERLIN')) return 'Leroy Merlin';
  if (upper.includes('AUCHAN')) return 'Auchan';
  if (upper.includes('CARREFOUR')) return 'Carrefour';
  if (upper.includes('LECLERC')) return 'E.Leclerc';
  if (upper.includes('LIDL')) return 'Lidl';
  if (upper.includes('MONOPRIX')) return 'Monoprix';
  if (upper.includes('CASTORAMA')) return 'Castorama';
  if (upper.includes('BRICOMARCHE')) return 'Bricomarché';
  if (upper.includes('RELAIS LEZENNES')) return 'Relais Lezennes';
  if (upper.includes('RELAIS LILLE DOREZ')) return 'Relais Lille Dorez';
  if (upper.includes('STATIONNEM HOROD')) return 'Stationnement Horodateur';
  if (upper.includes('RETRAIT DAB') || upper.includes('CASH SERVICES') || upper.includes('DISTRIBUTEUR')) {
    return 'Retrait DAB / Cash Services';
  }
  if (upper.includes('WEB AMENDE')) return 'Web Amende (Contraventions)';
  if (/\bSFR\b/.test(upper)) return 'SFR';
  if (upper.includes('COMPTOIR BOUCHER')) return 'Comptoir Boucher';
  if (upper.includes('A.D. MARKET') || upper.includes('AD MARKET')) return 'A.D. Market';
  if (upper.includes('ILEVIA')) return 'Ilevia';
  if (upper.includes('NORAUTO')) return 'Norauto';
  if (upper.includes('DOCTO CAR')) return 'Docto Car';
  if (upper.includes('CHEZ BOUALEM')) return 'Chez Boualem';
  if (upper.includes('FORF P.STAT')) return 'Forfait Stationnement';
  if (upper.includes('PAIRIDAIZA')) return 'Pairi Daiza';
  if (upper.includes('NOUVELAIR')) return 'Nouvelair';
  if (upper.includes('OPODO')) return 'Opodo';
  if (upper.includes('TUNISAIR')) return 'Tunisair';
  if (upper.includes('CAF DU NORD')) return 'CAF du Nord';
  if (upper.includes('TENUE DE COMPTE')) return 'Tenue de compte (Banque)';
  if (upper.includes('FRAIS PAIEMENT HORS ZONE EURO')) return 'Frais hors zone euro';

  // Transfers: extract counterparty after DE: or POUR:
  const transferMatch = rawLabel.match(/\b(?:DE|POUR)\s*:\s*(.+?)(?=\s+(?:DATE|MOTIF|REF|PROVENANCE|ID|MANDAT)\s*:|$)/i);
  if (transferMatch && transferMatch[1]) {
    const party = transferMatch[1].replace(/\s+/g, ' ').trim();
    if (party.length >= 2) {
      return toTitleCaseMerchant(party);
    }
  }

  // Generic card & merchant cleanup
  let cleaned = rawLabel
    .replace(/^CARTE\s+X\d+\s*/i, '')
    .replace(/^\d{2}\/\d{2}(?:\/\d{2,4})?\s+/, '')
    .replace(/^(?:ADEO|QTO|PAYPAL|SUMUP|SQ|AMZ)\s*\*\s*/i, '')
    .replace(/\bCOMMERCE\s+ELECTRONIQUE\b/gi, '')
    .replace(/\bD:\d+\b.*$/i, '')
    .replace(/\b\d+[,.]\d+\s*(?:EUR|TND|USD|GBP)\b.*$/i, '')
    .replace(/\s+\d{2,5}[A-Z]?$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) cleaned = rawLabel.trim();
  return toTitleCaseMerchant(cleaned);
}

export function aggregateTransactionsByMerchant(
  transactions: Transaction[],
  sortBy: 'amount' | 'count' | 'name' = 'amount'
): MerchantAggregate[] {
  const map = new Map<string, { merchantName: string; transactions: Transaction[] }>();

  transactions.forEach(tx => {
    const merchantName = extractMerchantName(tx);
    const key = merchantName.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.transactions.push(tx);
    } else {
      map.set(key, { merchantName, transactions: [tx] });
    }
  });

  const groups: MerchantAggregate[] = Array.from(map.entries()).map(([merchantKey, entry]) => {
    const txs = entry.transactions;
    let totalAmount = 0;
    let totalExpense = 0;
    let totalIncome = 0;
    let minDate = txs[0]?.date || '';
    let maxDate = txs[0]?.date || '';
    let pointedCount = 0;
    const catCountMap = new Map<string, number>();

    txs.forEach(tx => {
      totalAmount += tx.amount;
      if (tx.amount < 0) {
        totalExpense += Math.abs(tx.amount);
      } else {
        totalIncome += tx.amount;
      }
      if (tx.date && (!minDate || tx.date < minDate)) minDate = tx.date;
      if (tx.date && (!maxDate || tx.date > maxDate)) maxDate = tx.date;
      if (tx.isPointed) pointedCount += 1;
      const cat = tx.category || 'Autres dépenses';
      catCountMap.set(cat, (catCountMap.get(cat) || 0) + 1);
    });

    const categories = Array.from(catCountMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([cat]) => cat);

    return {
      merchantKey,
      merchantName: entry.merchantName,
      transactions: txs,
      count: txs.length,
      totalAmount: Number(totalAmount.toFixed(2)),
      totalExpense: Number(totalExpense.toFixed(2)),
      totalIncome: Number(totalIncome.toFixed(2)),
      averageAmount: Number((totalAmount / Math.max(1, txs.length)).toFixed(2)),
      minDate,
      maxDate,
      categories,
      primaryCategory: categories[0] || 'Autres dépenses',
      isMixedCategories: categories.length > 1,
      pointedCount,
    };
  });

  return groups.sort((a, b) => {
    if (sortBy === 'count') {
      return b.count - a.count || Math.abs(b.totalAmount) - Math.abs(a.totalAmount);
    }
    if (sortBy === 'name') {
      return a.merchantName.localeCompare(b.merchantName, 'fr');
    }
    return Math.abs(b.totalAmount) - Math.abs(a.totalAmount);
  });
}

export const MONTH_NAMES_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];

export const MONTH_SHORT_FR = [
  'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
  'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'
];

export function formatCurrency(amount: number, currency: string = 'EUR'): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

export function subtractMonthsFromYm(ym: string, monthsBack: number): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const totalMonths = year * 12 + (month - 1) - monthsBack;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
}

export function getAvailableMonths(transactions: Transaction[]): string[] {
  const monthsSet = new Set<string>();
  transactions.forEach(tx => {
    if (tx.date && /^\d{4}-\d{2}/.test(tx.date)) {
      monthsSet.add(tx.date.substring(0, 7));
    }
  });
  return Array.from(monthsSet).sort((a, b) => b.localeCompare(a));
}

export function getLatestTransactionMonth(transactions: Transaction[]): string {
  const months = getAvailableMonths(transactions);
  if (months.length > 0) return months[0];
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabelFr(ym: string, short: boolean = false): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const year = match[1];
  const mNum = parseInt(match[2], 10) - 1;
  const list = short ? MONTH_SHORT_FR : MONTH_NAMES_FR;
  return `${list[mNum] || match[2]} ${year}`;
}

export function filterTransactions(
  transactions: Transaction[],
  filters: FilterOptions
): Transaction[] {
  const latestMonth =
    filters.period === 'last3months' || filters.period === 'last6months'
      ? getLatestTransactionMonth(transactions)
      : '';

  return transactions.filter(tx => {
    // 1. Period Filter
    if (filters.period !== 'all') {
      if (filters.period === 'custom') {
        if (filters.customStartDate && tx.date < filters.customStartDate) return false;
        if (filters.customEndDate && tx.date > filters.customEndDate) return false;
      } else if (filters.period === 'last3months') {
        const threeMonthsAgoYm = subtractMonthsFromYm(latestMonth, 2);
        const startDate = `${threeMonthsAgoYm}-01`;
        if (tx.date < startDate) return false;
      } else if (filters.period === 'last6months') {
        const sixMonthsAgoYm = subtractMonthsFromYm(latestMonth, 5);
        const startDate = `${sixMonthsAgoYm}-01`;
        if (tx.date < startDate) return false;
      } else if (/^\d{4}-\d{2}$/.test(filters.period)) {
        if (!tx.date.startsWith(filters.period)) return false;
      }
    }

    // 2. Category Filter
    if (filters.category !== 'all' && tx.category !== filters.category) {
      return false;
    }

    // 2b. Category Blacklist Filter (selected categories are excluded)
    if (filters.excludedCategories && filters.excludedCategories.length > 0) {
      const txCatLower = (tx.category || '').toLowerCase();
      if (filters.excludedCategories.some(c => c.toLowerCase() === txCatLower)) {
        return false;
      }
    }

    // 3. Type Filter (Income / Expense)
    if (filters.type === 'income' && tx.amount < 0) return false;
    if (filters.type === 'expense' && tx.amount >= 0) return false;

    // 3b. Operation Type Filter (Carte, Retrait, Virement émis/reçu, Prélèvement, Frais...)
    if (filters.operationTypes && filters.operationTypes.length > 0) {
      const opType = detectOperationType(tx);
      if (!filters.operationTypes.includes(opType)) return false;
    }

    // 4. Reconciled / Pointée Status
    if (filters.reconciledStatus === 'reconciled' && !tx.isPointed) return false;
    if (filters.reconciledStatus === 'pending' && tx.isPointed) return false;

    // 5. Min / Max Amount
    if (filters.minAmount !== undefined && Math.abs(tx.amount) < filters.minAmount) return false;
    if (filters.maxAmount !== undefined && Math.abs(tx.amount) > filters.maxAmount) return false;

    // 6. Search keyword
    if (filters.search && filters.search.trim()) {
      const q = filters.search.toLowerCase().trim();
      const matchLabel = tx.label.toLowerCase().includes(q);
      const matchDesc = (tx.rawDescription || '').toLowerCase().includes(q);
      const matchCat = tx.category.toLowerCase().includes(q);
      const matchSubCat = (tx.subCategory || '').toLowerCase().includes(q);
      const matchNotes = (tx.notes || '').toLowerCase().includes(q);
      const matchAmount = tx.amount.toString().includes(q);
      if (!matchLabel && !matchDesc && !matchCat && !matchSubCat && !matchNotes && !matchAmount) {
        return false;
      }
    }

    return true;
  }).sort((a, b) => {
    let comparison = 0;
    if (filters.sortBy === 'date') {
      comparison = (b.date || '').localeCompare(a.date || '');
    } else if (filters.sortBy === 'amount') {
      comparison = Math.abs(b.amount) - Math.abs(a.amount);
    } else if (filters.sortBy === 'label') {
      comparison = a.label.localeCompare(b.label);
    } else if (filters.sortBy === 'category') {
      comparison = a.category.localeCompare(b.category);
    }
    return filters.sortOrder === 'asc' ? -comparison : comparison;
  });
}

export function calculateFinancialStats(
  transactions: Transaction[],
  categories: BudgetCategory[]
): FinancialStats {
  let totalIncome = 0;
  let totalExpense = 0;
  let largestExpense: { label: string; amount: number; date: string } | null = null;

  const datesSet = new Set<string>();

  transactions.forEach(tx => {
    datesSet.add(tx.date);
    if (tx.amount > 0) {
      totalIncome += tx.amount;
    } else {
      const absAmount = Math.abs(tx.amount);
      totalExpense += absAmount;
      if (!largestExpense || absAmount > largestExpense.amount) {
        largestExpense = { label: tx.label, amount: absAmount, date: tx.date };
      }
    }
  });

  const netSavings = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? Math.max(0, (netSavings / totalIncome) * 100) : 0;

  // Sum monthly limits of expense categories
  const totalBudget = categories.reduce((sum, cat) => sum + (cat.monthlyLimit || 0), 0);
  const budgetUtilization = totalBudget > 0 ? (totalExpense / totalBudget) * 100 : 0;

  const daysCount = Math.max(1, datesSet.size);
  const dailyAverageExpense = totalExpense / daysCount;

  return {
    totalIncome,
    totalExpense,
    netSavings,
    savingsRate,
    totalBudget,
    budgetUtilization,
    transactionCount: transactions.length,
    dailyAverageExpense,
    largestExpense,
  };
}

export function calculateCategorySpending(
  transactions: Transaction[],
  categories: BudgetCategory[]
): CategorySpending[] {
  const categoryMap = new Map<string, { spent: number; count: number; subCategories: { [k: string]: number } }>();

  // Filter only expenses
  transactions.filter(t => t.amount < 0).forEach(tx => {
    const catName = tx.category || 'Autres dépenses';
    const current = categoryMap.get(catName) || { spent: 0, count: 0, subCategories: {} };
    const absAmount = Math.abs(tx.amount);
    current.spent += absAmount;
    current.count += 1;

    const sub = tx.subCategory || 'Divers';
    current.subCategories[sub] = (current.subCategories[sub] || 0) + absAmount;

    categoryMap.set(catName, current);
  });

  const categorySpendingList: CategorySpending[] = [];

  // Add all existing categories
  categories.forEach(cat => {
    const data = categoryMap.get(cat.name) || { spent: 0, count: 0, subCategories: {} };
    const percentage = cat.monthlyLimit > 0 ? (data.spent / cat.monthlyLimit) * 100 : (data.spent > 0 ? 100 : 0);

    categorySpendingList.push({
      category: cat.name,
      spent: data.spent,
      budget: cat.monthlyLimit,
      percentage,
      color: cat.color,
      transactionCount: data.count,
      subCategories: data.subCategories,
    });

    categoryMap.delete(cat.name);
  });

  // Add any extra uncategorized groups that were in transactions
  categoryMap.forEach((data, catName) => {
    categorySpendingList.push({
      category: catName,
      spent: data.spent,
      budget: 0,
      percentage: 100,
      color: '#94a3b8',
      transactionCount: data.count,
      subCategories: data.subCategories,
    });
  });

  // Sort by spent descending
  return categorySpendingList.sort((a, b) => b.spent - a.spent);
}

export function calculateMonthlyCashFlow(transactions: Transaction[]): MonthlyCashFlow[] {
  const monthMap = new Map<string, { income: number; expense: number }>();

  transactions.forEach(tx => {
    if (!tx.date || !/^\d{4}-\d{2}/.test(tx.date)) return;
    const monthKey = tx.date.substring(0, 7); // "YYYY-MM"
    const current = monthMap.get(monthKey) || { income: 0, expense: 0 };
    if (tx.amount > 0) {
      current.income += tx.amount;
    } else {
      current.expense += Math.abs(tx.amount);
    }
    monthMap.set(monthKey, current);
  });

  const sortedMonths = Array.from(monthMap.keys()).sort();

  let cumulativeSavings = 0;
  return sortedMonths.map(month => {
    const data = monthMap.get(month)!;
    const net = data.income - data.expense;
    cumulativeSavings += net;

    const [year, mStr] = month.split('-');
    const mNum = parseInt(mStr, 10) - 1;
    const label = `${MONTH_SHORT_FR[mNum] || mStr} ${year}`;

    return {
      month,
      label,
      income: Number(data.income.toFixed(2)),
      expense: Number(data.expense.toFixed(2)),
      net: Number(net.toFixed(2)),
      cumulativeSavings: Number(cumulativeSavings.toFixed(2)),
    };
  });
}

export function calculateDailySpendingPacing(
  transactions: Transaction[],
  selectedMonth: string, // "YYYY-MM" or "all"
  monthlyBudget: number
) {
  if (selectedMonth === 'all' || !/^\d{4}-\d{2}$/.test(selectedMonth)) {
    // Return aggregate spending by day of month
    const daysData: { day: number; spent: number; cumulative: number }[] = [];
    let cumulative = 0;
    const dayMap = new Map<number, number>();

    transactions.filter(t => t.amount < 0).forEach(t => {
      const day = parseInt(t.date.split('-')[2], 10) || 1;
      dayMap.set(day, (dayMap.get(day) || 0) + Math.abs(t.amount));
    });

    for (let day = 1; day <= 31; day++) {
      const spent = dayMap.get(day) || 0;
      cumulative += spent;
      daysData.push({ day, spent, cumulative: Number(cumulative.toFixed(2)) });
    }
    return daysData;
  }

  const [year, monthStr] = selectedMonth.split('-');
  const daysInMonth = new Date(parseInt(year, 10), parseInt(monthStr, 10), 0).getDate();
  const monthTransactions = transactions.filter(t => t.date.startsWith(selectedMonth) && t.amount < 0);

  const dayMap = new Map<number, number>();
  monthTransactions.forEach(t => {
    const day = parseInt(t.date.split('-')[2], 10);
    dayMap.set(day, (dayMap.get(day) || 0) + Math.abs(t.amount));
  });

  const pacingData = [];
  let cumulative = 0;
  const budgetPerDay = monthlyBudget > 0 ? monthlyBudget / daysInMonth : 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const spent = dayMap.get(day) || 0;
    cumulative += spent;
    const budgetTrajectory = Number((budgetPerDay * day).toFixed(2));

    pacingData.push({
      day: `J${day}`,
      dayNumber: day,
      dailySpent: Number(spent.toFixed(2)),
      cumulativeSpent: Number(cumulative.toFixed(2)),
      budgetTrajectory,
    });
  }

  return pacingData;
}

export function calculateTopPayees(transactions: Transaction[], limit: number = 8) {
  const expenses = transactions.filter(t => t.amount < 0);
  const grouped = aggregateTransactionsByMerchant(expenses, 'amount');

  return grouped
    .map(g => {
      const subCatCounts = new Map<string, number>();
      g.transactions.forEach(tx => {
        const sub = tx.subCategory?.trim() || 'Divers';
        subCatCounts.set(sub, (subCatCounts.get(sub) || 0) + 1);
      });
      const primarySubCategory =
        Array.from(subCatCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '';

      return {
        name: g.merchantName,
        amount: Number(g.totalExpense.toFixed(2)),
        count: g.count,
        category: g.primaryCategory,
        subCategory: primarySubCategory,
      };
    })
    .filter(p => p.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);
}

export interface CategoryMerchantAnalyticsResult {
  scopedTransactions: Transaction[];
  merchantBreakdown: Array<
    MerchantAggregate & {
      sharePercent: number;
      averageExpense: number;
      primarySubCategory: string;
    }
  >;
  subCategorySummary: Array<{
    name: string;
    value: number;
    count: number;
    merchantCount: number;
  }>;
  kpis: {
    totalSpent: number;
    totalIncome: number;
    transactionCount: number;
    avgTicket: number;
    distinctMerchantsCount: number;
    avgPerMerchant: number;
    topMerchant: {
      name: string;
      amount: number;
      sharePercent: number;
      count: number;
    } | null;
  };
}

export function computeCategoryMerchantAnalytics(
  transactions: Transaction[],
  categoryName: string,
  subCategoryName?: string | null,
  merchantName?: string | null
): CategoryMerchantAnalyticsResult {
  const catLower = (categoryName || '').toLowerCase();
  const subLower = subCategoryName ? subCategoryName.toLowerCase() : null;
  const merchLower = merchantName ? merchantName.toLowerCase() : null;

  // 1. Transactions matching the category (or '__sub__' mode if categoryName is a subCategory directly)
  const categoryTxs = transactions.filter(t => (t.category || '').toLowerCase() === catLower);

  // 2. Sub-category summary for the category
  const subMap = new Map<string, { value: number; count: number; merchants: Set<string> }>();
  categoryTxs.forEach(tx => {
    if (tx.amount < 0) {
      const sub = tx.subCategory?.trim() || 'Général / Non ventilé';
      const entry = subMap.get(sub) || { value: 0, count: 0, merchants: new Set<string>() };
      entry.value += Math.abs(tx.amount);
      entry.count += 1;
      entry.merchants.add(extractMerchantName(tx).toLowerCase());
      subMap.set(sub, entry);
    }
  });

  const subCategorySummary = Array.from(subMap.entries())
    .map(([name, info]) => ({
      name,
      value: Number(info.value.toFixed(2)),
      count: info.count,
      merchantCount: info.merchants.size,
    }))
    .sort((a, b) => b.value - a.value);

  // 3. Narrow by optional sub-category (e.g. "Alimentation")
  const subScopedTxs = subLower
    ? categoryTxs.filter(t => (t.subCategory?.trim() || 'Général / Non ventilé').toLowerCase() === subLower)
    : categoryTxs;

  // 4. Merchant breakdown within the category (+ optional sub-category)
  const rawMerchants = aggregateTransactionsByMerchant(
    subScopedTxs.filter(t => t.amount < 0),
    'amount'
  );
  const baseExpenseSum = rawMerchants.reduce((s, m) => s + m.totalExpense, 0);

  const merchantBreakdown = rawMerchants.map(m => {
    const subCounts = new Map<string, number>();
    m.transactions.forEach(tx => {
      const sub = tx.subCategory?.trim() || '';
      if (sub) subCounts.set(sub, (subCounts.get(sub) || 0) + 1);
    });
    const primarySubCategory =
      Array.from(subCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    const sharePercent = baseExpenseSum > 0 ? (m.totalExpense / baseExpenseSum) * 100 : 0;
    const avgExp = m.count > 0 ? m.totalExpense / m.count : 0;
    return {
      ...m,
      sharePercent: Number(sharePercent.toFixed(1)),
      averageExpense: Number(avgExp.toFixed(2)),
      primarySubCategory,
    };
  });

  // 5. Final scoped transactions (also narrowed by selected merchant if any)
  const scopedTransactions = merchLower
    ? subScopedTxs.filter(t => extractMerchantName(t).toLowerCase() === merchLower)
    : subScopedTxs;

  let totalSpent = 0;
  let totalIncome = 0;
  let expenseCount = 0;
  const distinctMerchants = new Set<string>();

  scopedTransactions.forEach(tx => {
    if (tx.amount < 0) {
      totalSpent += Math.abs(tx.amount);
      expenseCount += 1;
      distinctMerchants.add(extractMerchantName(tx).toLowerCase());
    } else {
      totalIncome += tx.amount;
    }
  });

  const activeMerchantsList = merchLower
    ? merchantBreakdown.filter(m => m.merchantName.toLowerCase() === merchLower)
    : merchantBreakdown;

  const topM = activeMerchantsList[0] || null;
  const distinctCount = merchLower ? (activeMerchantsList.length > 0 ? 1 : 0) : distinctMerchants.size;

  return {
    scopedTransactions,
    merchantBreakdown,
    subCategorySummary,
    kpis: {
      totalSpent: Number(totalSpent.toFixed(2)),
      totalIncome: Number(totalIncome.toFixed(2)),
      transactionCount: scopedTransactions.length,
      avgTicket: expenseCount > 0 ? Number((totalSpent / expenseCount).toFixed(2)) : 0,
      distinctMerchantsCount: distinctCount,
      avgPerMerchant: distinctCount > 0 ? Number((totalSpent / distinctCount).toFixed(2)) : 0,
      topMerchant: topM
        ? {
            name: topM.merchantName,
            amount: topM.totalExpense,
            sharePercent: topM.sharePercent,
            count: topM.count,
          }
        : null,
    },
  };
}

/**
 * Calculates the standard 50/30/20 financial benchmark:
 * - 50% Needs (Essential living costs: housing, essential groceries, transport, healthcare, telecom)
 * - 30% Wants (Discretionary lifestyle: leisure, shopping, outings, travel, non-essential cash)
 * - 20% Savings (Financial cushion, debt repayment buffer, investments, positive cash-flow)
 */
export function calculate503020Rule(
  transactions: Transaction[],
  categories: BudgetCategory[],
  totalIncome: number,
  totalExpense: number
): Rule503020Data {
  const essentialCatNames = new Set(
    categories.filter(c => c.isEssential).map(c => c.name.toLowerCase())
  );

  let needsAmount = 0;
  let wantsAmount = 0;

  transactions.filter(t => t.amount < 0).forEach(tx => {
    const catNameLower = (tx.category || '').toLowerCase();
    const abs = Math.abs(tx.amount);

    if (
      essentialCatNames.has(catNameLower) ||
      catNameLower.includes('logement') ||
      catNameLower.includes('vie quotidienne') ||
      catNameLower.includes('auto') ||
      catNameLower.includes('santé') ||
      catNameLower.includes('abonnement') ||
      catNameLower.includes('service')
    ) {
      needsAmount += abs;
    } else {
      wantsAmount += abs;
    }
  });

  const baseIncome = totalIncome > 0 ? totalIncome : (needsAmount + wantsAmount);
  const netSavings = Math.max(0, totalIncome - totalExpense);

  const needsPercent = baseIncome > 0 ? (needsAmount / baseIncome) * 100 : 0;
  const wantsPercent = baseIncome > 0 ? (wantsAmount / baseIncome) * 100 : 0;
  const savingsPercent = baseIncome > 0 ? (netSavings / baseIncome) * 100 : 0;

  const targetNeeds = baseIncome * 0.50;
  const targetWants = baseIncome * 0.30;
  const targetSavings = baseIncome * 0.20;

  return {
    needs: {
      amount: Number(needsAmount.toFixed(2)),
      percent: Number(needsPercent.toFixed(1)),
      targetPercent: 50,
      targetAmount: Number(targetNeeds.toFixed(2)),
      difference: Number((needsAmount - targetNeeds).toFixed(2)),
      status: needsPercent <= 50 ? 'optimal' : needsPercent <= 60 ? 'warning' : 'excess',
    },
    wants: {
      amount: Number(wantsAmount.toFixed(2)),
      percent: Number(wantsPercent.toFixed(1)),
      targetPercent: 30,
      targetAmount: Number(targetWants.toFixed(2)),
      difference: Number((wantsAmount - targetWants).toFixed(2)),
      status: wantsPercent <= 30 ? 'optimal' : wantsPercent <= 38 ? 'warning' : 'excess',
    },
    savings: {
      amount: Number(netSavings.toFixed(2)),
      percent: Number(savingsPercent.toFixed(1)),
      targetPercent: 20,
      targetAmount: Number(targetSavings.toFixed(2)),
      difference: Number((netSavings - targetSavings).toFixed(2)),
      status: savingsPercent >= 20 ? 'optimal' : savingsPercent >= 10 ? 'warning' : 'deficit',
    },
  };
}

/**
 * Calculates budget variance (Budget - Actual Spent) per category.
 * Positive variance indicates surplus / budget saved.
 * Negative variance indicates budget overrun.
 */
export function calculateBudgetVarianceList(categoriesSpending: CategorySpending[]): BudgetVarianceData[] {
  return categoriesSpending
    .filter(c => c.budget > 0 || c.spent > 0)
    .map(c => {
      const variance = c.budget > 0 ? c.budget - c.spent : -c.spent;
      const percentUsed = c.budget > 0 ? (c.spent / c.budget) * 100 : 100;
      return {
        category: c.category,
        budget: Number(c.budget.toFixed(2)),
        spent: Number(c.spent.toFixed(2)),
        variance: Number(variance.toFixed(2)),
        percentUsed: Number(percentUsed.toFixed(1)),
        color: c.color,
      };
    })
    .sort((a, b) => a.variance - b.variance); // Show most exceeded/critical categories first
}

/**
 * Aggregates expenditures across days of the week (Lundi à Dimanche)
 * to uncover habitual spending rhythms and peak spending days.
 */
export function calculateDayOfWeekSpending(transactions: Transaction[]): DayOfWeekData[] {
  const daysMeta = [
    { index: 1, short: 'Lun', full: 'Lundi' },
    { index: 2, short: 'Mar', full: 'Mardi' },
    { index: 3, short: 'Mer', full: 'Mercredi' },
    { index: 4, short: 'Jeu', full: 'Jeudi' },
    { index: 5, short: 'Ven', full: 'Vendredi' },
    { index: 6, short: 'Sam', full: 'Samedi' },
    { index: 0, short: 'Dim', full: 'Dimanche' },
  ];

  const map = new Map<number, { total: number; count: number }>();
  daysMeta.forEach(d => map.set(d.index, { total: 0, count: 0 }));

  let grandTotal = 0;

  transactions.filter(t => t.amount < 0).forEach(tx => {
    if (!tx.date) return;
    const parts = tx.date.split('-');
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      const dayIdx = d.getDay(); // 0 is Sunday, 1 is Monday
      const current = map.get(dayIdx) || { total: 0, count: 0 };
      const abs = Math.abs(tx.amount);
      current.total += abs;
      current.count += 1;
      grandTotal += abs;
      map.set(dayIdx, current);
    }
  });

  return daysMeta.map(d => {
    const data = map.get(d.index) || { total: 0, count: 0 };
    return {
      dayIndex: d.index,
      dayShort: d.short,
      dayFull: d.full,
      totalSpent: Number(data.total.toFixed(2)),
      count: data.count,
      avgPerTx: data.count > 0 ? Number((data.total / data.count).toFixed(2)) : 0,
      percent: grandTotal > 0 ? Number(((data.total / grandTotal) * 100).toFixed(1)) : 0,
    };
  });
}

/**
 * Calculates Fixed Charges (recurring obligations like housing, subscriptions, bills)
 * vs Variable Discretionary living expenses, and the resulting "Reste à vivre".
 */
export function calculateFixedVsVariable(
  transactions: Transaction[],
  categories: BudgetCategory[],
  totalIncome: number
): FixedVsVariableData {
  let fixedAmount = 0;
  let fixedExpenseCount = 0;
  let variableAmount = 0;
  let variableExpenseCount = 0;

  transactions.filter(t => t.amount < 0).forEach(tx => {
    const catLower = (tx.category || '').toLowerCase();
    const labelLower = (tx.label || '').toLowerCase();
    const abs = Math.abs(tx.amount);

    // Common fixed contractual bills: rent, utilities, subscriptions, insurance, loans
    const isFixed =
      catLower.includes('logement') ||
      catLower.includes('abonnement') ||
      labelLower.includes('sfr') ||
      labelLower.includes('edf') ||
      labelLower.includes('assurance') ||
      labelLower.includes('loyer') ||
      labelLower.includes('forfait') ||
      (catLower.includes('services') && !labelLower.includes('frais'));

    if (isFixed) {
      fixedAmount += abs;
      fixedExpenseCount += 1;
    } else {
      variableAmount += abs;
      variableExpenseCount += 1;
    }
  });

  const totalExp = fixedAmount + variableAmount;
  const fixedPercent = totalExp > 0 ? (fixedAmount / totalExp) * 100 : 0;
  const variablePercent = totalExp > 0 ? (variableAmount / totalExp) * 100 : 0;
  const disposableIncome = Math.max(0, totalIncome - fixedAmount);

  return {
    fixedAmount: Number(fixedAmount.toFixed(2)),
    fixedPercent: Number(fixedPercent.toFixed(1)),
    variableAmount: Number(variableAmount.toFixed(2)),
    variablePercent: Number(variablePercent.toFixed(1)),
    disposableIncome: Number(disposableIncome.toFixed(2)),
    fixedExpenseCount,
    variableExpenseCount,
  };
}
