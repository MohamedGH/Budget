import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import {
  PieChart as PieIcon,
  BarChart3,
  Plus,
  Edit2,
  Filter,
  Store,
  Layers,
  X,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { Transaction, BudgetCategory, CategorySpending } from '../types';
import {
  formatCurrency,
  formatDate,
  formatMonthLabelFr,
  getAvailableMonths,
  computeCategoryMerchantAnalytics,
  extractMerchantName,
} from '../utils/budgetCalculations';
import { CategoryIcon, getCategoryColor } from './CategoryIcon';

interface CategoryChartViewProps {
  categories: BudgetCategory[];
  transactions: Transaction[];
  allTransactions?: Transaction[];
  categoriesSpending: CategorySpending[];
  initialCategoryName?: string;
  initialSubCategoryName?: string;
  initialMerchantName?: string;
  onCategoryChange?: (categoryName: string, subCategoryName?: string, merchantName?: string) => void;
  onOpenAddTx: () => void;
  onOpenBudgets: () => void;
  onQuickEditTx: (tx: Transaction) => void;
}

const CHART_PALETTE = [
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f43f5e',
  '#6366f1',
  '#64748b',
];

export const CategoryChartView: React.FC<CategoryChartViewProps> = ({
  categories,
  transactions,
  allTransactions,
  categoriesSpending,
  initialCategoryName = 'Travaux',
  initialSubCategoryName = '',
  initialMerchantName = '',
  onCategoryChange,
  onOpenAddTx,
  onOpenBudgets,
  onQuickEditTx,
}) => {
  // Active selected category
  const [selectedCategoryName, setSelectedCategoryName] = useState<string>(() => {
    if (initialCategoryName && categories.some(c => c.name.toLowerCase() === initialCategoryName.toLowerCase())) {
      return initialCategoryName;
    }
    return categories.length > 0 ? categories[0].name : 'Travaux';
  });

  // Optional active sub-category (e.g. "Alimentation" inside "Vie quotidienne")
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>(initialSubCategoryName || '');

  // Optional active enseigne / merchant filter
  const [selectedMerchant, setSelectedMerchant] = useState<string>(initialMerchantName || '');

  // Enseigne chart visual mode & table grouping mode
  const [merchantChartMode, setMerchantChartMode] = useState<'bar' | 'pie'>('bar');
  const [tableViewMode, setTableViewMode] = useState<'detail' | 'merchant'>('detail');

  useEffect(() => {
    if (initialCategoryName && categories.some(c => c.name.toLowerCase() === initialCategoryName.toLowerCase())) {
      setSelectedCategoryName(initialCategoryName);
    }
  }, [initialCategoryName, categories]);

  useEffect(() => {
    setSelectedSubCategory(initialSubCategoryName || '');
  }, [initialSubCategoryName]);

  useEffect(() => {
    setSelectedMerchant(initialMerchantName || '');
  }, [initialMerchantName]);

  const emitNavigation = (cat: string, sub: string, merch: string) => {
    if (onCategoryChange) {
      onCategoryChange(cat, sub || undefined, merch || undefined);
    }
  };

  const handleSelectCategory = (catName: string) => {
    setSelectedCategoryName(catName);
    setSelectedSubCategory('');
    setSelectedMerchant('');
    emitNavigation(catName, '', '');
  };

  const handleSelectSubCategory = (subName: string) => {
    const nextSub = selectedSubCategory.toLowerCase() === subName.toLowerCase() ? '' : subName;
    setSelectedSubCategory(nextSub);
    setSelectedMerchant('');
    emitNavigation(selectedCategoryName, nextSub, '');
  };

  const handleSelectMerchant = (merchantName: string) => {
    const nextMerch = selectedMerchant.toLowerCase() === merchantName.toLowerCase() ? '' : merchantName;
    setSelectedMerchant(nextMerch);
    emitNavigation(selectedCategoryName, selectedSubCategory, nextMerch);
  };

  const handleClearScopeFilters = () => {
    setSelectedSubCategory('');
    setSelectedMerchant('');
    emitNavigation(selectedCategoryName, '', '');
  };

  const selectedCategoryObj = useMemo(() => {
    return categories.find(c => c.name.toLowerCase() === selectedCategoryName.toLowerCase()) || categories[0];
  }, [categories, selectedCategoryName]);

  const selectedSpending = useMemo(() => {
    return (
      categoriesSpending.find(c => c.category.toLowerCase() === selectedCategoryName.toLowerCase()) || {
        category: selectedCategoryName,
        spent: 0,
        budget: selectedCategoryObj?.monthlyLimit || 0,
        percentage: 0,
        color: selectedCategoryObj?.color || '#ea580c',
        transactionCount: 0,
        subCategories: {},
      }
    );
  }, [categoriesSpending, selectedCategoryName, selectedCategoryObj]);

  // Period-filtered merchant/subcategory/KPI analytics
  const analytics = useMemo(() => {
    return computeCategoryMerchantAnalytics(
      transactions,
      selectedCategoryName,
      selectedSubCategory || null,
      selectedMerchant || null
    );
  }, [transactions, selectedCategoryName, selectedSubCategory, selectedMerchant]);

  const categoryTransactions = analytics.scopedTransactions;
  const merchantBreakdown = analytics.merchantBreakdown;
  const subCategorySummary = analytics.subCategorySummary;
  const kpis = analytics.kpis;

  // Category total expense (before sub-category/merchant narrowing) for share calculation
  const categoryBaseSpent = useMemo(() => {
    return transactions
      .filter(t => (t.category || '').toLowerCase() === selectedCategoryName.toLowerCase() && t.amount < 0)
      .reduce((s, t) => s + Math.abs(t.amount), 0);
  }, [transactions, selectedCategoryName]);

  // Full history transactions for multi-month trend chart (respecting subCategory & merchant scope!)
  const historySource = allTransactions || transactions;
  const allScopedHistoryTransactions = useMemo(() => {
    const catLower = selectedCategoryName.toLowerCase();
    const subLower = selectedSubCategory ? selectedSubCategory.toLowerCase() : null;
    const merchLower = selectedMerchant ? selectedMerchant.toLowerCase() : null;

    return historySource.filter(t => {
      if ((t.category || '').toLowerCase() !== catLower) return false;
      if (subLower && (t.subCategory?.trim() || 'Général / Non ventilé').toLowerCase() !== subLower) {
        return false;
      }
      if (merchLower && extractMerchantName(t).toLowerCase() !== merchLower) {
        return false;
      }
      return true;
    });
  }, [historySource, selectedCategoryName, selectedSubCategory, selectedMerchant]);

  // 1. Monthly History for active scope (category / subCategory / enseigne)
  const monthlyCategoryData = useMemo(() => {
    const monthMap = new Map<string, number>();

    const allMonths = getAvailableMonths(historySource).slice().reverse();
    allMonths.forEach(m => monthMap.set(m, 0));

    allScopedHistoryTransactions.forEach(tx => {
      if (!tx.date || !/^\d{4}-\d{2}/.test(tx.date)) return;
      const ym = tx.date.substring(0, 7);
      if (tx.amount < 0) {
        const current = monthMap.get(ym) || 0;
        monthMap.set(ym, current + Math.abs(tx.amount));
      }
    });

    const budgetLimit = !selectedSubCategory && !selectedMerchant ? selectedCategoryObj?.monthlyLimit || 0 : 0;

    return allMonths.map(ym => {
      const spent = monthMap.get(ym) || 0;
      return {
        monthKey: ym,
        monthLabel: formatMonthLabelFr(ym, true),
        spent: Number(spent.toFixed(2)),
        budget: budgetLimit,
        variance: budgetLimit > 0 ? Number((budgetLimit - spent).toFixed(2)) : 0,
      };
    });
  }, [historySource, allScopedHistoryTransactions, selectedCategoryObj, selectedSubCategory, selectedMerchant]);

  // 2. Subcategories Breakdown Pie data
  const subCategoryPieData = useMemo(() => {
    const baseColors = [
      selectedCategoryObj?.color || '#ea580c',
      '#2563eb',
      '#10b981',
      '#f59e0b',
      '#8b5cf6',
      '#ec4899',
      '#06b6d4',
      '#64748b',
    ];

    return subCategorySummary.map((item, index) => ({
      name: item.name,
      value: item.value,
      count: item.count,
      merchantCount: item.merchantCount,
      color: baseColors[index % baseColors.length],
    }));
  }, [subCategorySummary, selectedCategoryObj]);

  // 3. Chart data for Enseignes (Top 10 enseignes in active category/sub-category)
  const merchantChartData = useMemo(() => {
    return merchantBreakdown.slice(0, 10).map((m, idx) => ({
      name: m.merchantName,
      shortName: m.merchantName.length > 18 ? `${m.merchantName.slice(0, 16)}…` : m.merchantName,
      spent: m.totalExpense,
      count: m.count,
      sharePercent: m.sharePercent,
      averageExpense: m.averageExpense,
      subCategory: m.primarySubCategory,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    }));
  }, [merchantBreakdown]);

  // Scope label for headers & KPIs
  const scopeTitle = useMemo(() => {
    const parts = [selectedCategoryName];
    if (selectedSubCategory) parts.push(selectedSubCategory);
    if (selectedMerchant) parts.push(selectedMerchant);
    return parts.join(' › ');
  }, [selectedCategoryName, selectedSubCategory, selectedMerchant]);

  const budgetLimit = selectedCategoryObj?.monthlyLimit || 0;
  const isFullCategoryScope = !selectedSubCategory && !selectedMerchant;
  const isOverBudget = isFullCategoryScope && budgetLimit > 0 && kpis.totalSpent > budgetLimit;
  const shareOfCategory =
    categoryBaseSpent > 0 ? Math.min(100, (kpis.totalSpent / categoryBaseSpent) * 100) : 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Category & Sub-category Selection Bar */}
      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold shadow-2xs shrink-0"
              style={{ backgroundColor: getCategoryColor(selectedCategoryName) }}
            >
              <CategoryIcon name={selectedCategoryObj?.iconName || 'Tag'} className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Analyse par Catégorie & Enseignes : {scopeTitle}
              </h2>
              <p className="text-xs text-slate-500">
                Cliquez sur un sous-poste (ex: Alimentation) ou une enseigne pour filtrer les graphiques, KPIs et opérations
              </p>
            </div>
          </div>

          {/* Quick Category switcher */}
          <div className="flex items-center gap-2 flex-wrap">
            {(selectedSubCategory || selectedMerchant) && (
              <button
                type="button"
                onClick={handleClearScopeFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold border border-slate-200 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Réinitialiser le filtre</span>
              </button>
            )}
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              id="select-active-category-chart"
              value={selectedCategoryName}
              onChange={e => handleSelectCategory(e.target.value)}
              className="bg-slate-50 border border-slate-200 text-xs font-bold rounded-lg px-3 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-2xs"
            >
              {categories.map(c => (
                <option key={c.id} value={c.name}>
                  {c.name} {c.name === 'Travaux' ? '★' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Category quick buttons */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          {categories.map(c => {
            const isSelected = c.name.toLowerCase() === selectedCategoryName.toLowerCase();
            return (
              <button
                key={c.id}
                onClick={() => handleSelectCategory(c.name)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer border ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: isSelected ? '#fff' : c.color }}
                />
                <span>{c.name}</span>
              </button>
            );
          })}
        </div>

        {/* Sub-category quick filter strip (e.g. Alimentation, Bricolage...) */}
        {subCategorySummary.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1 flex items-center gap-1">
              <Layers className="w-3 h-3 text-blue-600" />
              Sous-catégories :
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedSubCategory('');
                setSelectedMerchant('');
                emitNavigation(selectedCategoryName, '', '');
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer border ${
                !selectedSubCategory
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Toutes ({subCategorySummary.length})
            </button>
            {subCategorySummary.map(sub => {
              const active = selectedSubCategory.toLowerCase() === sub.name.toLowerCase();
              return (
                <button
                  key={sub.name}
                  type="button"
                  onClick={() => handleSelectSubCategory(sub.name)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer border flex items-center gap-1.5 ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                      : 'bg-blue-50/50 text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300'
                  }`}
                >
                  <span>{sub.name}</span>
                  <span className={`text-[10px] ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                    {formatCurrency(sub.value)} · {sub.merchantCount} ens.
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Active Merchant Filter Badge */}
        {selectedMerchant && (
          <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-xs text-blue-900">
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-blue-600" />
              <span>
                Vue filtrée sur l'enseigne : <strong className="font-bold">{selectedMerchant}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleSelectMerchant(selectedMerchant)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-700 font-semibold hover:bg-blue-100 cursor-pointer"
            >
              <span>Toutes les enseignes</span>
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* KPI summary cards reflecting Category / Sub-category / Enseigne */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Total Spent */}
        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block truncate" title={scopeTitle}>
            Total Dépensé ({selectedMerchant || selectedSubCategory || selectedCategoryName})
          </span>
          <div className="text-2xl font-black text-slate-900">
            {formatCurrency(kpis.totalSpent)}
          </div>
          <p className="text-[11px] text-slate-500">
            {isFullCategoryScope
              ? "Sur l'ensemble de la période filtrée"
              : `${shareOfCategory.toFixed(1)}% de ${selectedCategoryName}`}
          </p>
        </div>

        {/* 2. Budget Limit / Share */}
        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              {isFullCategoryScope ? 'Plafond Budgétaire' : 'Poids dans la Catégorie'}
            </span>
            {isFullCategoryScope && budgetLimit > 0 && (
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                  isOverBudget ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {isOverBudget ? 'Dépassement' : 'Conforme'}
              </span>
            )}
          </div>
          <div className="text-2xl font-black text-slate-900">
            {isFullCategoryScope
              ? budgetLimit > 0
                ? formatCurrency(budgetLimit)
                : 'Sans plafond'
              : `${shareOfCategory.toFixed(1)}%`}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {isFullCategoryScope
                ? budgetLimit > 0
                  ? `${selectedSpending.percentage.toFixed(0)}% du plafond utilisé`
                  : 'Aucune limite mensuelle définie'
                : `Sur ${formatCurrency(categoryBaseSpent)} total`}
            </span>
            {isFullCategoryScope && (
              <button
                type="button"
                onClick={onOpenBudgets}
                className="text-blue-600 font-semibold hover:underline cursor-pointer"
              >
                Ajuster
              </button>
            )}
          </div>
        </div>

        {/* 3. Transaction count & Average Ticket */}
        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Écritures & Panier Moyen
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900">{kpis.transactionCount}</span>
            <span className="text-xs font-semibold text-slate-500">
              op. · {formatCurrency(kpis.avgTicket)} / achat
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Montant moyen par transaction
          </p>
        </div>

        {/* 4. Enseignes KPI Card */}
        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Enseignes Distinctes
            </span>
            <Store className="w-3.5 h-3.5 text-blue-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900">
              {kpis.distinctMerchantsCount}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              ({formatCurrency(kpis.avgPerMerchant)} / ens.)
            </span>
          </div>
          <p className="text-[11px] text-slate-600 truncate" title={kpis.topMerchant?.name || ''}>
            {kpis.topMerchant
              ? `Top : ${kpis.topMerchant.name} (${kpis.topMerchant.sharePercent.toFixed(0)}%)`
              : 'Aucune enseigne sur la période'}
          </p>
        </div>
      </div>

      {/* Primary Enseignes Visualization Chart */}
      <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Dépenses par Enseigne — {selectedSubCategory || selectedCategoryName}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Cliquez sur une enseigne dans le graphique pour filtrer les KPIs, l'historique mensuel et les écritures
            </p>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200/80 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setMerchantChartMode('bar')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
                merchantChartMode === 'bar'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
              <span>Histogramme</span>
            </button>
            <button
              type="button"
              onClick={() => setMerchantChartMode('pie')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
                merchantChartMode === 'pie'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PieIcon className="w-3.5 h-3.5 text-indigo-600" />
              <span>Camembert</span>
            </button>
          </div>
        </div>

        {merchantChartData.length > 0 ? (
          merchantChartMode === 'bar' ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={merchantChartData}
                  layout="vertical"
                  margin={{ top: 5, right: 24, left: 10, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                  <XAxis
                    type="number"
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                    tickFormatter={v => `${v}€`}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={145}
                    stroke="#475569"
                    fontSize={11}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: any, _name: any, item: any) => [
                      `${formatCurrency(Number(val))} (${item.payload.sharePercent}% · ${item.payload.count} op. · moy ${formatCurrency(item.payload.averageExpense)})`,
                      item.payload.name,
                    ]}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderRadius: '8px',
                      border: 'none',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="spent"
                    name="Dépenses"
                    radius={[0, 4, 4, 0]}
                    maxBarSize={26}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      if (data && data.name) {
                        handleSelectMerchant(data.name);
                      }
                    }}
                  >
                    {merchantChartData.map((entry, idx) => {
                      const isSelected =
                        selectedMerchant &&
                        selectedMerchant.toLowerCase() === entry.name.toLowerCase();
                      const dimmed = Boolean(selectedMerchant) && !isSelected;
                      return (
                        <Cell
                          key={`merch-bar-${idx}`}
                          fill={entry.color}
                          fillOpacity={dimmed ? 0.3 : 1}
                          stroke={isSelected ? '#0f172a' : 'transparent'}
                          strokeWidth={isSelected ? 2 : 0}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-6 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip
                      formatter={(val: any, _name: any, item: any) => [
                        `${formatCurrency(Number(val))} (${item.payload.sharePercent}%)`,
                        item.payload.name,
                      ]}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '8px',
                        border: 'none',
                        color: '#fff',
                        fontSize: '12px',
                      }}
                    />
                    <Pie
                      data={merchantChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={90}
                      paddingAngle={2}
                      dataKey="spent"
                      nameKey="name"
                      className="cursor-pointer"
                      onClick={(_, index) => {
                        const target = merchantChartData[index];
                        if (target) handleSelectMerchant(target.name);
                      }}
                    >
                      {merchantChartData.map((entry, idx) => {
                        const isSelected =
                          selectedMerchant &&
                          selectedMerchant.toLowerCase() === entry.name.toLowerCase();
                        return (
                          <Cell
                            key={`merch-pie-${idx}`}
                            fill={entry.color}
                            fillOpacity={selectedMerchant && !isSelected ? 0.35 : 1}
                            stroke={isSelected ? '#0f172a' : 'transparent'}
                            strokeWidth={2}
                          />
                        );
                      })}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="md:col-span-6 space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {merchantChartData.map(entry => {
                  const isSelected =
                    selectedMerchant.toLowerCase() === entry.name.toLowerCase();
                  return (
                    <button
                      key={entry.name}
                      type="button"
                      onClick={() => handleSelectMerchant(entry.name)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50 border-blue-400 text-blue-950 font-bold'
                          : 'bg-slate-50 border-slate-100 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: entry.color }}
                        />
                        <span className="truncate">{entry.name}</span>
                        <span className="text-[10px] text-slate-400">({entry.count}x)</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-slate-500">{entry.sharePercent}%</span>
                        <span className="font-bold text-slate-900">{formatCurrency(entry.spent)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )
        ) : (
          <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl">
            Aucune dépense par enseigne sur cette sélection.
          </div>
        )}
      </div>

      {/* Main Charts: Evolution Monthly Trend + Subcategory Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Monthly Trend for Selected Category / Sub-category / Enseigne (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Évolution Mensuelle : {scopeTitle}
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                {selectedMerchant
                  ? `Dépenses mensuelles chez ${selectedMerchant}`
                  : selectedSubCategory
                  ? `Historique mensuel du sous-poste ${selectedSubCategory}`
                  : 'Comparatif des dépenses réelles par mois vs plafond budgétaire alloué'}
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm inline-block"
                  style={{ backgroundColor: getCategoryColor(selectedCategoryName) }}
                />{' '}
                Dépenses Réelles
              </span>
              {isFullCategoryScope && budgetLimit > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-slate-400 inline-block" /> Plafond
                </span>
              )}
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyCategoryData}
                margin={{ top: 10, right: 15, left: -15, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="monthLabel" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={v => `${v}€`}
                />
                <Tooltip
                  formatter={(val: any) => [formatCurrency(Number(val)), 'Montant Dépensé']}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderRadius: '8px',
                    border: 'none',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                {isFullCategoryScope && budgetLimit > 0 && (
                  <ReferenceLine
                    y={budgetLimit}
                    stroke="#94a3b8"
                    strokeDasharray="4 4"
                    label={{ value: `Plafond ${budgetLimit}€`, position: 'right', fontSize: 10, fill: '#64748b' }}
                  />
                )}
                <Bar
                  dataKey="spent"
                  name="Dépensé"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                  fill={getCategoryColor(selectedCategoryName)}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Subcategories Breakdown Donut (5 cols) — clickable to filter by subCategory! */}
        <div className="lg:col-span-5 bg-white rounded-xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <PieIcon className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Sous-Postes & Ventilation Interne
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Cliquez sur un sous-poste (ex: Alimentation) pour afficher ses enseignes
            </p>
          </div>

          {subCategoryPieData.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4 items-center">
              <div className="h-44 relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip
                      formatter={(val: any) => [formatCurrency(Number(val)), 'Dépense']}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '8px',
                        border: 'none',
                        color: '#fff',
                        fontSize: '11px',
                      }}
                    />
                    <Pie
                      data={subCategoryPieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={70}
                      paddingAngle={2}
                      dataKey="value"
                      className="cursor-pointer"
                      onClick={(_, index) => {
                        const sub = subCategoryPieData[index];
                        if (sub) handleSelectSubCategory(sub.name);
                      }}
                    >
                      {subCategoryPieData.map((entry, index) => {
                        const isSelected =
                          selectedSubCategory &&
                          selectedSubCategory.toLowerCase() === entry.name.toLowerCase();
                        return (
                          <Cell
                            key={`sub-pie-${index}`}
                            fill={entry.color}
                            fillOpacity={selectedSubCategory && !isSelected ? 0.35 : 1}
                            stroke={isSelected ? '#0f172a' : 'transparent'}
                            strokeWidth={2}
                          />
                        );
                      })}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 text-xs max-h-44 overflow-y-auto">
                {subCategoryPieData.map(item => {
                  const isSelected =
                    selectedSubCategory.toLowerCase() === item.name.toLowerCase();
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => handleSelectSubCategory(item.name)}
                      className={`w-full flex items-center justify-between p-2 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50 border-blue-400 text-blue-950'
                          : 'bg-slate-50 border-transparent hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate max-w-[190px]">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="font-semibold text-slate-800 truncate" title={item.name}>
                          {item.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] text-slate-400">{item.merchantCount} ens.</span>
                        <span className="font-bold text-slate-900">{formatCurrency(item.value)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl">
              Aucune dépense enregistrée dans cette catégorie
            </div>
          )}
        </div>
      </div>

      {/* Full Enseignes Ranking & Category Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Enseignes Ranking (5 cols) */}
        <div className="lg:col-span-5 bg-white rounded-xl p-5 border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Store className="w-4 h-4 text-blue-600" />
                <span>Classement des Enseignes ({merchantBreakdown.length})</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Cliquez pour isoler les KPIs et opérations d'une enseigne
              </p>
            </div>
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {merchantBreakdown.length > 0 ? (
              merchantBreakdown.map((m, idx) => {
                const isSelected =
                  selectedMerchant.toLowerCase() === m.merchantName.toLowerCase();
                return (
                  <button
                    key={m.merchantKey}
                    type="button"
                    onClick={() => handleSelectMerchant(m.merchantName)}
                    className={`w-full text-left p-3 rounded-xl border transition-all space-y-1.5 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 border-blue-400 shadow-2xs'
                        : 'bg-slate-50 border-slate-200/70 hover:bg-slate-100/80'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-slate-900 truncate">
                        #{idx + 1} {m.merchantName}
                      </span>
                      <span className="font-black text-slate-900 shrink-0">
                        {formatCurrency(m.totalExpense)}
                      </span>
                    </div>

                    <div className="w-full bg-slate-200/80 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-600"
                        style={{ width: `${Math.min(100, m.sharePercent)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="truncate">
                        {m.count} op. · moy. {formatCurrency(m.averageExpense)}
                        {m.primarySubCategory ? ` · ${m.primarySubCategory}` : ''}
                      </span>
                      <span className="font-semibold text-blue-700 shrink-0">
                        {m.sharePercent}%
                      </span>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="text-xs text-slate-400 text-center py-8">
                Aucune enseigne répertoriée sur cette sélection
              </div>
            )}
          </div>
        </div>

        {/* Transactions / Aggregated Enseignes Table (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-xl p-5 border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Données {tableViewMode === 'merchant' ? 'par Enseigne' : 'Détaillées'} (
                {tableViewMode === 'merchant' ? merchantBreakdown.length : categoryTransactions.length})
              </h3>
              <p className="text-xs text-slate-500">
                Périmètre actif : « {scopeTitle} »
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setTableViewMode('detail')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    tableViewMode === 'detail' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Détail
                </button>
                <button
                  type="button"
                  onClick={() => setTableViewMode('merchant')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    tableViewMode === 'merchant' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Par enseigne
                </button>
              </div>

              <button
                onClick={onOpenAddTx}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            {tableViewMode === 'detail' ? (
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-slate-400 text-[10px] uppercase font-bold tracking-wider sticky top-0">
                  <tr>
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Enseigne / Libellé</th>
                    <th className="p-2.5">Sous-catégorie / Notes</th>
                    <th className="p-2.5 text-right">Montant</th>
                    <th className="p-2.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categoryTransactions.length > 0 ? (
                    categoryTransactions.map(tx => {
                      const merchName = extractMerchantName(tx);
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="p-2.5 whitespace-nowrap font-medium text-slate-900">
                            {formatDate(tx.date)}
                          </td>
                          <td className="p-2.5">
                            <button
                              type="button"
                              onClick={() => handleSelectMerchant(merchName)}
                              className="text-left group cursor-pointer"
                              title={`Filtrer sur l'enseigne ${merchName}`}
                            >
                              <div className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                                {merchName}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate max-w-[200px]" title={tx.label}>
                                {tx.label}
                              </div>
                            </button>
                          </td>
                          <td className="p-2.5 text-[11px] text-slate-500">
                            {tx.notes ? (
                              <span className="text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded font-medium">
                                {tx.notes}
                              </span>
                            ) : (
                              tx.subCategory || '—'
                            )}
                          </td>
                          <td className="p-2.5 text-right whitespace-nowrap font-black text-slate-900">
                            {formatCurrency(tx.amount)}
                          </td>
                          <td className="p-2.5 text-center whitespace-nowrap">
                            <button
                              onClick={() => onQuickEditTx(tx)}
                              className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                              title="Modifier la catégorie / note"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        Aucune transaction sur ce périmètre pour le moment.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-slate-400 text-[10px] uppercase font-bold tracking-wider sticky top-0">
                  <tr>
                    <th className="p-2.5">Enseigne</th>
                    <th className="p-2.5 text-center">Opérations</th>
                    <th className="p-2.5 text-right">Panier moy.</th>
                    <th className="p-2.5 text-right">Part</th>
                    <th className="p-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {merchantBreakdown.length > 0 ? (
                    merchantBreakdown.map(m => (
                      <tr
                        key={m.merchantKey}
                        onClick={() => handleSelectMerchant(m.merchantName)}
                        className="hover:bg-blue-50/50 transition-colors cursor-pointer"
                      >
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{m.merchantName}</div>
                          <div className="text-[10px] text-slate-400">
                            {m.primarySubCategory || selectedCategoryName} · Dernier {formatDate(m.maxDate)}
                          </div>
                        </td>
                        <td className="p-2.5 text-center font-semibold text-slate-700">{m.count}</td>
                        <td className="p-2.5 text-right text-slate-600">{formatCurrency(m.averageExpense)}</td>
                        <td className="p-2.5 text-right font-semibold text-blue-700">{m.sharePercent}%</td>
                        <td className="p-2.5 text-right font-black text-slate-900">
                          {formatCurrency(m.totalExpense)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        Aucune enseigne sur ce périmètre.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
