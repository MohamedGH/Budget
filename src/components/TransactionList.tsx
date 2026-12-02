import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  CheckCircle2,
  Circle,
  Trash2,
  Edit2,
  Plus,
  ArrowUpDown,
  Download,
  Filter,
  CheckSquare,
  Square,
  ChevronLeft,
  ChevronRight,
  Info,
  Tags,
  Tag,
  RotateCcw,
  Columns3,
  CreditCard,
  Banknote,
  ArrowUpRight,
  ArrowDownLeft,
  Receipt,
  Building2,
  Layers,
  Ban,
  X,
  Store,
  List,
  ChevronDown,
} from 'lucide-react';
import {
  Transaction,
  FilterOptions,
  BudgetCategory,
  OperationType,
  TableColumnKey,
  ColumnWidths,
} from '../types';
import { DEFAULT_COLUMN_WIDTHS } from '../state/types';
import {
  formatCurrency,
  formatDate,
  OPERATION_TYPE_OPTIONS,
  detectOperationType,
  aggregateTransactionsByMerchant,
} from '../utils/budgetCalculations';
import { getCategoryColor } from './CategoryIcon';

interface TransactionListProps {
  transactions: Transaction[];
  allTransactions?: Transaction[];
  allCategories: BudgetCategory[];
  filters: FilterOptions;
  onFilterChange: (filters: Partial<FilterOptions>) => void;
  onResetFilters?: () => void;
  columnWidths?: ColumnWidths;
  onColumnWidthsChange?: (widths: Partial<ColumnWidths>) => void;
  onResetColumnWidths?: () => void;
  currentPage?: number;
  onPageChange?: (page: number) => void;
  groupByMerchant?: boolean;
  onGroupByMerchantChange?: (grouped: boolean) => void;
  onTogglePointed: (id: string) => void;
  onInlineCategoryChange?: (tx: Transaction, newCategory: string) => void;
  onMerchantCategoryChange?: (ids: string[], newCategory: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onBatchDelete: (ids: string[]) => void;
  onBatchPoint: (ids: string[], isPointed: boolean) => void;
  onExportSelected: (transactions: Transaction[]) => void;
  onOpenAddTx: () => void;
  onQuickCategorize?: (tx: Transaction) => void;
  onBatchCategorize?: (selectedTransactions: Transaction[]) => void;
}

const MIN_COL_WIDTH: Record<TableColumnKey, number> = {
  date: 92,
  label: 180,
  category: 145,
  amount: 96,
  isPointed: 72,
  actions: 96,
};

const MAX_COL_WIDTH = 720;

const OP_TYPE_ICONS: Record<OperationType, React.ReactNode> = {
  card: <CreditCard className="w-3 h-3" />,
  withdrawal: <Banknote className="w-3 h-3" />,
  transfer_out: <ArrowUpRight className="w-3 h-3" />,
  transfer_in: <ArrowDownLeft className="w-3 h-3" />,
  direct_debit: <Receipt className="w-3 h-3" />,
  bank_fee: <Building2 className="w-3 h-3" />,
  other: <Layers className="w-3 h-3" />,
};

export const TransactionList: React.FC<TransactionListProps> = ({
  transactions,
  allTransactions,
  allCategories,
  filters,
  onFilterChange,
  onResetFilters,
  columnWidths: externalColumnWidths,
  onColumnWidthsChange,
  onResetColumnWidths,
  currentPage: externalPage,
  onPageChange,
  groupByMerchant: externalGroupByMerchant,
  onGroupByMerchantChange,
  onTogglePointed,
  onInlineCategoryChange,
  onMerchantCategoryChange,
  onEditTransaction,
  onDeleteTransaction,
  onBatchDelete,
  onBatchPoint,
  onExportSelected,
  onOpenAddTx,
  onQuickCategorize,
  onBatchCategorize,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [localPage, setLocalPage] = useState<number>(1);
  const [localGroupByMerchant, setLocalGroupByMerchant] = useState<boolean>(false);
  const [merchantSortBy, setMerchantSortBy] = useState<'amount' | 'count' | 'name'>('amount');
  const [expandedMerchants, setExpandedMerchants] = useState<Set<string>>(new Set());
  const [localWidths, setLocalWidths] = useState<ColumnWidths>(DEFAULT_COLUMN_WIDTHS);
  const [resizingCol, setResizingCol] = useState<TableColumnKey | null>(null);
  const [isBlacklistOpen, setIsBlacklistOpen] = useState<boolean>(false);
  const blacklistRef = useRef<HTMLDivElement | null>(null);
  const itemsPerPage = 20;

  const isGroupedByMerchant = externalGroupByMerchant ?? localGroupByMerchant;
  const setGroupedByMerchant = (grouped: boolean) => {
    if (onGroupByMerchantChange) {
      onGroupByMerchantChange(grouped);
    } else {
      setLocalGroupByMerchant(grouped);
    }
  };

  useEffect(() => {
    if (!isBlacklistOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (blacklistRef.current && !blacklistRef.current.contains(e.target as Node)) {
        setIsBlacklistOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsBlacklistOpen(false);
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isBlacklistOpen]);

  const columnWidths = externalColumnWidths || localWidths;
  const currentPage = externalPage ?? localPage;

  const setCurrentPage = (page: number) => {
    if (onPageChange) {
      onPageChange(page);
    } else {
      setLocalPage(page);
    }
  };

  const updateWidths = (patch: Partial<ColumnWidths>) => {
    if (onColumnWidthsChange) {
      onColumnWidthsChange(patch);
    } else {
      setLocalWidths(prev => ({ ...prev, ...patch }));
    }
  };

  const handleResetWidths = () => {
    if (onResetColumnWidths) {
      onResetColumnWidths();
    } else {
      setLocalWidths(DEFAULT_COLUMN_WIDTHS);
    }
  };

  const isColumnsCustomized = useMemo(() => {
    return (Object.keys(DEFAULT_COLUMN_WIDTHS) as TableColumnKey[]).some(
      key => columnWidths[key] !== DEFAULT_COLUMN_WIDTHS[key]
    );
  }, [columnWidths]);

  const dragStateRef = useRef<{
    col: TableColumnKey;
    startX: number;
    startWidth: number;
  } | null>(null);

  useEffect(() => {
    if (!resizingCol) return;

    const handleMove = (clientX: number) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      const delta = clientX - drag.startX;
      const nextWidth = Math.max(
        MIN_COL_WIDTH[drag.col],
        Math.min(MAX_COL_WIDTH, Math.round(drag.startWidth + delta))
      );
      updateWidths({ [drag.col]: nextWidth });
    };

    const onMouseMove = (e: MouseEvent) => handleMove(e.clientX);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) handleMove(e.touches[0].clientX);
    };

    const stopDrag = () => {
      dragStateRef.current = null;
      setResizingCol(null);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', stopDrag);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', stopDrag);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', stopDrag);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', stopDrag);
    };
  }, [resizingCol]);

  const startResize = (
    col: TableColumnKey,
    e: React.MouseEvent | React.TouchEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    dragStateRef.current = {
      col,
      startX: clientX,
      startWidth: columnWidths[col],
    };
    setResizingCol(col);
  };

  // Prune selection IDs that are no longer in the visible transactions list
  const visibleIdSet = useMemo(() => new Set(transactions.map(t => t.id)), [transactions]);
  const activeSelectedIds = useMemo(() => {
    const next = new Set<string>();
    selectedIds.forEach(id => {
      if (visibleIdSet.has(id)) next.add(id);
    });
    return next;
  }, [selectedIds, visibleIdSet]);

  // Operation type counts across allTransactions (or visible if omitted)
  const opTypeCounts = useMemo(() => {
    const counts: Record<OperationType, number> = {
      card: 0,
      withdrawal: 0,
      transfer_out: 0,
      transfer_in: 0,
      direct_debit: 0,
      bank_fee: 0,
      other: 0,
    };
    const source = allTransactions || transactions;
    source.forEach(tx => {
      counts[detectOperationType(tx)] += 1;
    });
    return counts;
  }, [allTransactions, transactions]);

  const activeOpTypes = filters.operationTypes || [];

  const toggleOperationType = (opType: OperationType) => {
    const current = filters.operationTypes || [];
    const exists = current.includes(opType);
    const next = exists ? current.filter(t => t !== opType) : [...current, opType];
    onFilterChange({ operationTypes: next });
  };

  const activeExcludedCategories = filters.excludedCategories || [];

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    const source = allTransactions || transactions;
    source.forEach(tx => {
      const key = (tx.category || 'Autres dépenses').toLowerCase();
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [allTransactions, transactions]);

  const blacklistCategoryNames = useMemo(() => {
    const names: string[] = [];
    const seen = new Set<string>();
    allCategories.forEach(c => {
      const lower = c.name.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        names.push(c.name);
      }
    });
    (allTransactions || transactions).forEach(tx => {
      if (tx.category) {
        const lower = tx.category.toLowerCase();
        if (!seen.has(lower)) {
          seen.add(lower);
          names.push(tx.category);
        }
      }
    });
    return names;
  }, [allCategories, allTransactions, transactions]);

  const toggleBlacklistedCategory = (catName: string) => {
    const current = filters.excludedCategories || [];
    const exists = current.some(c => c.toLowerCase() === catName.toLowerCase());
    const next = exists
      ? current.filter(c => c.toLowerCase() !== catName.toLowerCase())
      : [...current, catName];
    onFilterChange({ excludedCategories: next });
  };

  const hasActiveFilters =
    filters.period !== 'all' ||
    filters.category !== 'all' ||
    activeExcludedCategories.length > 0 ||
    filters.type !== 'all' ||
    activeOpTypes.length > 0 ||
    filters.reconciledStatus !== 'all' ||
    filters.search.trim().length > 0;

  // Toggle selection
  const toggleSelectAll = () => {
    if (activeSelectedIds.size === transactions.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(transactions.map(t => t.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    const next = new Set(activeSelectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const toggleMerchantExpand = (merchantKey: string) => {
    setExpandedMerchants(prev => {
      const next = new Set(prev);
      if (next.has(merchantKey)) {
        next.delete(merchantKey);
      } else {
        next.add(merchantKey);
      }
      return next;
    });
  };

  const toggleSelectGroup = (txs: Transaction[]) => {
    const groupIds = txs.map(t => t.id);
    const allInGroupSelected = groupIds.every(id => activeSelectedIds.has(id));
    const next = new Set(activeSelectedIds);
    if (allInGroupSelected) {
      groupIds.forEach(id => next.delete(id));
    } else {
      groupIds.forEach(id => next.add(id));
    }
    setSelectedIds(next);
  };

  // Aggregated merchant groups
  const merchantGroups = useMemo(() => {
    if (!isGroupedByMerchant) return [];
    return aggregateTransactionsByMerchant(transactions, merchantSortBy);
  }, [transactions, isGroupedByMerchant, merchantSortBy]);

  // Pagination slice (for transactions or merchant groups)
  const activeListLength = isGroupedByMerchant ? merchantGroups.length : transactions.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / itemsPerPage));
  const validPage = Math.min(currentPage, totalPages);
  const displayedTransactions = isGroupedByMerchant
    ? []
    : transactions.slice((validPage - 1) * itemsPerPage, validPage * itemsPerPage);
  const displayedMerchantGroups = isGroupedByMerchant
    ? merchantGroups.slice((validPage - 1) * itemsPerPage, validPage * itemsPerPage)
    : [];

  const selectedCount = activeSelectedIds.size;
  const isAllSelected = transactions.length > 0 && selectedCount === transactions.length;

  const totalTableWidth =
    44 +
    columnWidths.date +
    columnWidths.label +
    columnWidths.category +
    columnWidths.amount +
    columnWidths.isPointed +
    columnWidths.actions;

  const renderResizeHandle = (col: TableColumnKey, label: string) => (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Redimensionner la colonne ${label}`}
      onMouseDown={e => startResize(col, e)}
      onTouchStart={e => startResize(col, e)}
      onDoubleClick={e => {
        e.stopPropagation();
        updateWidths({ [col]: DEFAULT_COLUMN_WIDTHS[col] });
      }}
      title="Glisser pour redimensionner (double-clic pour réinitialiser)"
      className={`absolute top-0 right-0 h-full w-2 cursor-col-resize flex items-center justify-center group z-10 ${
        resizingCol === col ? 'bg-blue-500/20' : ''
      }`}
    >
      <div
        className={`w-[2px] h-4 rounded-full transition-colors ${
          resizingCol === col
            ? 'bg-blue-600 h-full'
            : 'bg-slate-200 group-hover:bg-blue-500'
        }`}
      />
    </div>
  );

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs">
      {/* 1. Filter and search toolbar */}
      <div className="p-4 border-b border-slate-200 bg-slate-50/70 rounded-t-xl space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          {/* Search box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="input-search-transactions"
              type="text"
              placeholder="Rechercher par commerçant, mot-clé, montant, note..."
              value={filters.search}
              onChange={e => onFilterChange({ search: e.target.value })}
              className="w-full pl-9 pr-7 py-2 bg-white text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400"
            />
            {filters.search && (
              <button
                onClick={() => onFilterChange({ search: '' })}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* Quick Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Flow Type tabs (Tous / Dépenses / Revenus) */}
            <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 text-xs">
              <button
                onClick={() => onFilterChange({ type: 'all' })}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  filters.type === 'all'
                    ? 'bg-slate-900 text-white font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tous
              </button>
              <button
                onClick={() => onFilterChange({ type: 'expense' })}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  filters.type === 'expense'
                    ? 'bg-rose-600 text-white font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dépenses
              </button>
              <button
                onClick={() => onFilterChange({ type: 'income' })}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  filters.type === 'income'
                    ? 'bg-emerald-600 text-white font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Revenus
              </button>
            </div>

            {/* Category select */}
            <div className="flex items-center gap-1">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                id="select-category-filter"
                value={filters.category}
                onChange={e => onFilterChange({ category: e.target.value })}
                className="bg-white border border-slate-200 text-xs rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium cursor-pointer"
              >
                <option value="all">Toutes catégories</option>
                {allCategories.map(cat => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
                {filters.category !== 'all' &&
                  !allCategories.some(cat => cat.name === filters.category) && (
                    <option value={filters.category}>{filters.category}</option>
                  )}
              </select>
            </div>

            {/* Category Blacklist (Liste noire) multi-select popover */}
            <div className="relative" ref={blacklistRef}>
              <button
                id="btn-category-blacklist"
                type="button"
                onClick={() => setIsBlacklistOpen(prev => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  activeExcludedCategories.length > 0
                    ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
                title="Exclure une ou plusieurs catégories (liste noire)"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Liste noire</span>
                {activeExcludedCategories.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-white text-rose-700 text-[10px] font-bold">
                    {activeExcludedCategories.length}
                  </span>
                )}
              </button>

              {isBlacklistOpen && (
                <div
                  id="popover-category-blacklist"
                  className="absolute right-0 mt-1.5 w-72 bg-white rounded-xl border border-slate-200 shadow-xl z-40 overflow-hidden"
                >
                  <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Ban className="w-3.5 h-3.5 text-rose-600" />
                        <span>Liste noire des catégories</span>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        Les catégories cochées sont exclues des résultats et graphiques
                      </p>
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                    {blacklistCategoryNames.map(catName => {
                      const isExcluded = activeExcludedCategories.some(
                        c => c.toLowerCase() === catName.toLowerCase()
                      );
                      const count = categoryCounts.get(catName.toLowerCase()) || 0;
                      const catColor = getCategoryColor(catName);
                      return (
                        <label
                          key={catName}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                            isExcluded
                              ? 'bg-rose-50 text-rose-900 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={isExcluded}
                              onChange={() => toggleBlacklistedCategory(catName)}
                              className="rounded text-rose-600 focus:ring-rose-500 h-3.5 w-3.5 cursor-pointer shrink-0"
                            />
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: catColor }}
                            />
                            <span className="truncate">{catName}</span>
                          </div>
                          <span className="text-[10px] text-slate-400 font-medium ml-2 shrink-0">
                            {count}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="p-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onFilterChange({ excludedCategories: [] })}
                      disabled={activeExcludedCategories.length === 0}
                      className="px-2 py-1 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200 disabled:opacity-40 disabled:pointer-events-none cursor-pointer font-medium"
                    >
                      Tout décocher
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsBlacklistOpen(false)}
                      className="px-2.5 py-1 rounded bg-slate-900 text-white hover:bg-slate-800 cursor-pointer font-semibold"
                    >
                      Fermer
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Reconciled / Pointée select */}
            <select
              id="select-reconciled-filter"
              value={filters.reconciledStatus}
              onChange={e =>
                onFilterChange({
                  reconciledStatus: e.target.value as 'all' | 'reconciled' | 'pending',
                })
              }
              className="bg-white border border-slate-200 text-xs rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="all">Toutes (Pointées & Non)</option>
              <option value="reconciled">✓ Pointées uniquement</option>
              <option value="pending">○ Non pointées</option>
            </select>

            {/* Sort Order (List vs Merchant mode) */}
            {isGroupedByMerchant ? (
              <select
                id="select-merchant-sort"
                value={merchantSortBy}
                onChange={e => setMerchantSortBy(e.target.value as 'amount' | 'count' | 'name')}
                className="bg-white border border-slate-200 text-xs rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer font-medium"
                title="Trier les enseignes"
              >
                <option value="amount">Tri : Montant total</option>
                <option value="count">Tri : Nb opérations</option>
                <option value="name">Tri : Enseigne (A → Z)</option>
              </select>
            ) : (
              <button
                onClick={() =>
                  onFilterChange({
                    sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc',
                  })
                }
                className="flex items-center gap-1 bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                title={`Tri: ${filters.sortOrder === 'asc' ? 'Croissant' : 'Décroissant'}`}
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                <span>{filters.sortOrder === 'asc' ? 'Plus ancien' : 'Plus récent'}</span>
              </button>
            )}

            {/* View mode switcher: List vs Agglomerated by Merchant */}
            <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 text-xs">
              <button
                id="btn-view-list"
                type="button"
                onClick={() => setGroupedByMerchant(false)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  !isGroupedByMerchant
                    ? 'bg-slate-900 text-white font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Afficher toutes les opérations une par une"
              >
                <List className="w-3.5 h-3.5" />
                <span>Liste</span>
              </button>
              <button
                id="btn-view-by-merchant"
                type="button"
                onClick={() => setGroupedByMerchant(true)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  isGroupedByMerchant
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Agglomérer les opérations par enseigne / bénéficiaire"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Par enseigne</span>
              </button>
            </div>
          </div>
        </div>

        {/* 1b. Operation Type Multi-Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">
              Type d&apos;opération :
            </span>
            <button
              id="filter-op-all"
              type="button"
              onClick={() => onFilterChange({ operationTypes: [] })}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                activeOpTypes.length === 0
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tous types
            </button>

            {OPERATION_TYPE_OPTIONS.map(opt => {
              const isSelected = activeOpTypes.includes(opt.value);
              const count = opTypeCounts[opt.value] || 0;
              return (
                <button
                  key={opt.value}
                  id={`filter-op-${opt.value}`}
                  type="button"
                  onClick={() => toggleOperationType(opt.value)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600 font-semibold shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                  title={`Filtrer : ${opt.label} (sélection multiple possible)`}
                >
                  {OP_TYPE_ICONS[opt.value]}
                  <span>{opt.shortLabel}</span>
                  <span
                    className={`text-[10px] px-1 rounded ${
                      isSelected ? 'bg-blue-500 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {isColumnsCustomized && (
              <button
                id="btn-reset-columns"
                type="button"
                onClick={handleResetWidths}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Réinitialiser la largeur des colonnes"
              >
                <Columns3 className="w-3 h-3" />
                <span>Réinitialiser colonnes</span>
              </button>
            )}
            {hasActiveFilters && onResetFilters && (
              <button
                id="btn-reset-filters"
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
                title="Effacer tous les filtres actifs"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Réinitialiser filtres</span>
              </button>
            )}
          </div>
        </div>

        {/* 1c. Active Blacklist Categories Bar */}
        {activeExcludedCategories.length > 0 && (
          <div
            id="active-blacklist-bar"
            className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-rose-200/70 bg-rose-50/60 -mx-4 px-4 py-2 text-xs"
          >
            <span className="text-[11px] font-bold text-rose-800 flex items-center gap-1 mr-1">
              <Ban className="w-3.5 h-3.5 text-rose-600" />
              <span>Liste noire active (exclues) :</span>
            </span>
            {activeExcludedCategories.map(catName => (
              <button
                key={catName}
                type="button"
                onClick={() => toggleBlacklistedCategory(catName)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white text-rose-800 border border-rose-300 hover:bg-rose-100 transition-colors cursor-pointer"
                title={`Retirer « ${catName} » de la liste noire`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: getCategoryColor(catName) }}
                />
                <span>{catName}</span>
                <X className="w-3 h-3 text-rose-500" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => onFilterChange({ excludedCategories: [] })}
              className="text-[11px] font-semibold text-rose-700 hover:text-rose-900 underline ml-1 cursor-pointer"
            >
              Tout retirer
            </button>
          </div>
        )}

        {/* 2. Batch actions bar when items are selected */}
        {selectedCount > 0 && (
          <div className="flex flex-wrap items-center justify-between bg-blue-50/90 border border-blue-200 rounded-lg p-2.5 gap-2 text-xs">
            <span className="font-semibold text-blue-900">
              {selectedCount} opération{selectedCount > 1 ? 's' : ''} sélectionnée{selectedCount > 1 ? 's' : ''}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {onBatchCategorize && (
                <button
                  id="btn-batch-change-category"
                  onClick={() => {
                    const toCategorize = transactions.filter(t => activeSelectedIds.has(t.id));
                    onBatchCategorize(toCategorize);
                  }}
                  className="px-2.5 py-1 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 transition-colors flex items-center gap-1 cursor-pointer shadow-xs"
                >
                  <Tags className="w-3.5 h-3.5" />
                  <span>Reclasser la sélection ({selectedCount})</span>
                </button>
              )}
              <button
                onClick={() => {
                  onBatchPoint(Array.from(activeSelectedIds), true);
                  setSelectedIds(new Set());
                }}
                className="px-2.5 py-1 bg-white text-blue-700 border border-blue-300 rounded font-medium hover:bg-blue-100/60 transition-colors cursor-pointer"
              >
                Marquer Pointées
              </button>
              <button
                onClick={() => {
                  const toExport = transactions.filter(t => activeSelectedIds.has(t.id));
                  onExportSelected(toExport);
                }}
                className="px-2.5 py-1 bg-white text-slate-700 border border-slate-300 rounded font-medium hover:bg-slate-100 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>Exporter ({selectedCount})</span>
              </button>
              <button
                onClick={() => {
                  if (window.confirm(`Supprimer les ${selectedCount} opérations sélectionnées ?`)) {
                    onBatchDelete(Array.from(activeSelectedIds));
                    setSelectedIds(new Set());
                  }
                }}
                className="px-2.5 py-1 bg-rose-600 text-white rounded font-medium hover:bg-rose-700 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Supprimer</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. Resizable Transactions Table */}
      <div className="overflow-x-auto">
        <table
          className="w-full table-fixed text-left text-xs text-slate-700 border-collapse"
          style={{ minWidth: `${totalTableWidth}px` }}
        >
          <colgroup>
            <col style={{ width: '44px' }} />
            <col style={{ width: `${columnWidths.date}px` }} />
            <col style={{ width: `${columnWidths.label}px` }} />
            <col style={{ width: `${columnWidths.category}px` }} />
            <col style={{ width: `${columnWidths.amount}px` }} />
            <col style={{ width: `${columnWidths.isPointed}px` }} />
            <col style={{ width: `${columnWidths.actions}px` }} />
          </colgroup>
          <thead className="bg-slate-50 text-slate-400 text-[10px] uppercase font-bold tracking-wider border-b border-slate-200 select-none">
            <tr>
              <th className="p-3 text-center">
                <button
                  onClick={toggleSelectAll}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  title="Tout sélectionner"
                >
                  {isAllSelected ? (
                    <CheckSquare className="w-4 h-4 text-blue-600" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                </button>
              </th>
              <th className="p-3 relative overflow-hidden">
                <span className="truncate block pr-2">
                  {isGroupedByMerchant ? 'Période' : 'Date'}
                </span>
                {renderResizeHandle('date', 'Date')}
              </th>
              <th className="p-3 relative overflow-hidden">
                <span className="truncate block pr-2">
                  {isGroupedByMerchant ? 'Enseigne / Bénéficiaire aggloméré' : 'Libellé / Bénéficiaire'}
                </span>
                {renderResizeHandle('label', 'Libellé')}
              </th>
              <th className="p-3 relative overflow-hidden">
                <span className="truncate block pr-2">Catégorie (Reclasser)</span>
                {renderResizeHandle('category', 'Catégorie')}
              </th>
              <th className="p-3 relative overflow-hidden text-right">
                <span className="truncate block pr-2">
                  {isGroupedByMerchant ? 'Total cumulé' : 'Montant'}
                </span>
                {renderResizeHandle('amount', 'Montant')}
              </th>
              <th className="p-3 relative overflow-hidden text-center">
                <span className="truncate block pr-1">Pointée</span>
                {renderResizeHandle('isPointed', 'Pointée')}
              </th>
              <th className="p-3 relative overflow-hidden text-right">
                <span className="truncate block pr-2">Actions</span>
                {renderResizeHandle('actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(isGroupedByMerchant ? displayedMerchantGroups.length === 0 : displayedTransactions.length === 0) ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Info className="w-8 h-8 text-slate-300" />
                    <p className="font-semibold text-slate-700">Aucune opération trouvée</p>
                    <p className="text-xs text-slate-400">
                      Essayez de réinitialiser vos filtres ou d&apos;importer un nouveau relevé.
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      {hasActiveFilters && onResetFilters && (
                        <button
                          onClick={onResetFilters}
                          className="inline-flex items-center gap-1.5 text-xs bg-slate-100 text-slate-700 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-200 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Réinitialiser les filtres</span>
                        </button>
                      )}
                      <button
                        onClick={onOpenAddTx}
                        className="inline-flex items-center gap-1.5 text-xs bg-blue-600 text-white px-3 py-1.5 rounded-lg hover:bg-blue-700 cursor-pointer shadow-sm shadow-blue-200"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Ajouter une opération</span>
                      </button>
                    </div>
                  </div>
                </td>
              </tr>
            ) : isGroupedByMerchant ? (
              displayedMerchantGroups.map(group => {
                const isExpanded = expandedMerchants.has(group.merchantKey);
                const groupIds = group.transactions.map(t => t.id);
                const allGroupSelected = groupIds.every(id => activeSelectedIds.has(id));
                const someGroupSelected =
                  !allGroupSelected && groupIds.some(id => activeSelectedIds.has(id));
                const isGroupIncome = group.totalAmount >= 0;
                const catColor = getCategoryColor(group.primaryCategory);
                const allPointed = group.pointedCount === group.count;

                return (
                  <React.Fragment key={group.merchantKey}>
                    <tr
                      className={`hover:bg-blue-50/30 transition-colors ${
                        allGroupSelected ? 'bg-blue-50/50' : 'bg-white'
                      }`}
                    >
                      {/* Checkbox for entire enseigne */}
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => toggleSelectGroup(group.transactions)}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                          title={`Sélectionner les ${group.count} opérations de ${group.merchantName}`}
                        >
                          {allGroupSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-600" />
                          ) : someGroupSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-300" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>

                      {/* Date span */}
                      <td className="p-3 font-medium text-slate-900 whitespace-nowrap overflow-hidden text-ellipsis">
                        <div>{formatDate(group.maxDate)}</div>
                        {group.minDate && group.minDate !== group.maxDate && (
                          <div className="text-[10px] text-slate-400 truncate">
                            du {formatDate(group.minDate)}
                          </div>
                        )}
                      </td>

                      {/* Merchant Name + Count + Expand toggle */}
                      <td className="p-3 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => toggleMerchantExpand(group.merchantKey)}
                          className="flex items-center gap-2 text-left w-full min-w-0 cursor-pointer group"
                          title="Cliquer pour afficher/masquer le détail des opérations"
                        >
                          <span className="p-0.5 rounded bg-slate-100 group-hover:bg-blue-100 text-slate-500 group-hover:text-blue-700 shrink-0 transition-colors">
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <Store className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span className="font-bold text-slate-900 truncate">
                            {group.merchantName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/70 text-[10px] font-bold shrink-0">
                            {group.count} op.
                          </span>
                        </button>
                        <div className="text-[10px] text-slate-400 pl-7 mt-0.5 truncate">
                          Moyenne : {formatCurrency(group.averageAmount)} / op.
                          {group.isMixedCategories && (
                            <span className="ml-1.5 text-amber-600 font-medium">
                              • {group.categories.length} catégories ({group.categories.join(', ')})
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Inline Reclassify All Transactions of Merchant */}
                      <td className="p-3 overflow-hidden">
                        {onMerchantCategoryChange ? (
                          <div className="relative flex items-center min-w-0 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-full px-2 py-0.5 transition-colors">
                            <span
                              className="w-2 h-2 rounded-full shrink-0 mr-1.5"
                              style={{ backgroundColor: catColor }}
                            />
                            <select
                              aria-label={`Reclasser toutes les opérations de ${group.merchantName}`}
                              value={group.primaryCategory}
                              onChange={e => onMerchantCategoryChange(groupIds, e.target.value)}
                              className="w-full min-w-0 bg-transparent text-[11px] font-bold text-slate-800 focus:outline-none cursor-pointer truncate pr-1"
                              title={`Reclasser toutes les ${group.count} opérations de ${group.merchantName}`}
                            >
                              {allCategories.map(cat => (
                                <option key={cat.id} value={cat.name}>
                                  {cat.name}
                                </option>
                              ))}
                              {!allCategories.some(cat => cat.name === group.primaryCategory) && (
                                <option value={group.primaryCategory}>
                                  {group.primaryCategory}
                                </option>
                              )}
                            </select>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: catColor }}
                            />
                            <span className="truncate">{group.primaryCategory}</span>
                          </span>
                        )}
                      </td>

                      {/* Total Amount for Merchant */}
                      <td className="p-3 text-right whitespace-nowrap overflow-hidden text-ellipsis">
                        <span
                          className={`text-sm font-extrabold ${
                            isGroupIncome ? 'text-emerald-600' : 'text-slate-900'
                          }`}
                        >
                          {isGroupIncome ? '+' : ''}
                          {formatCurrency(group.totalAmount)}
                        </span>
                      </td>

                      {/* Pointed count */}
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => onBatchPoint(groupIds, !allPointed)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                          title={
                            allPointed
                              ? 'Tout dépointer pour cette enseigne'
                              : 'Tout marquer comme pointé pour cette enseigne'
                          }
                        >
                          {allPointed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-300" />
                          )}
                          <span className="text-slate-600">
                            {group.pointedCount}/{group.count}
                          </span>
                        </button>
                      </td>

                      {/* Merchant Group Actions */}
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {onBatchCategorize && (
                            <button
                              type="button"
                              onClick={() => onBatchCategorize(group.transactions)}
                              className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer"
                              title={`Reclasser avec note les ${group.count} opérations de ${group.merchantName}`}
                            >
                              <Tags className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onExportSelected(group.transactions)}
                            className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                            title={`Exporter les ${group.count} opérations de ${group.merchantName}`}
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Expanded child transactions for this merchant */}
                    {isExpanded &&
                      group.transactions.map(tx => {
                        const isSelected = activeSelectedIds.has(tx.id);
                        const isIncome = tx.amount >= 0;
                        const txCatColor = getCategoryColor(tx.category);
                        return (
                          <tr
                            key={tx.id}
                            className={`bg-slate-50/90 hover:bg-slate-100/80 transition-colors ${
                              isSelected ? 'bg-blue-50/40' : ''
                            }`}
                          >
                            <td className="p-2.5 text-center pl-5">
                              <button
                                onClick={() => toggleSelectOne(tx.id)}
                                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                {isSelected ? (
                                  <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                                ) : (
                                  <Square className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </td>
                            <td className="p-2.5 text-[11px] text-slate-600 whitespace-nowrap overflow-hidden text-ellipsis">
                              {formatDate(tx.date)}
                            </td>
                            <td className="p-2.5 pl-6 overflow-hidden">
                              <div className="text-[11px] font-medium text-slate-700 truncate" title={tx.label}>
                                ↳ {tx.label}
                              </div>
                              {tx.notes && (
                                <div className="text-[10px] text-blue-700 truncate" title={tx.notes}>
                                  Note: {tx.notes}
                                </div>
                              )}
                            </td>
                            <td className="p-2.5 overflow-hidden">
                              {onInlineCategoryChange ? (
                                <div className="relative flex items-center bg-white border border-slate-200 rounded-full px-2 py-0.5">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0 mr-1.5"
                                    style={{ backgroundColor: txCatColor }}
                                  />
                                  <select
                                    value={tx.category}
                                    onChange={e => onInlineCategoryChange(tx, e.target.value)}
                                    className="w-full min-w-0 bg-transparent text-[10px] font-semibold text-slate-700 focus:outline-none cursor-pointer truncate"
                                  >
                                    {allCategories.map(cat => (
                                      <option key={cat.id} value={cat.name}>
                                        {cat.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-600">{tx.category}</span>
                              )}
                            </td>
                            <td className="p-2.5 text-right whitespace-nowrap overflow-hidden text-ellipsis">
                              <span
                                className={`text-xs font-bold ${
                                  isIncome ? 'text-emerald-600' : 'text-slate-700'
                                }`}
                              >
                                {isIncome ? '+' : ''}
                                {formatCurrency(tx.amount)}
                              </span>
                            </td>
                            <td className="p-2.5 text-center">
                              <button
                                onClick={() => onTogglePointed(tx.id)}
                                className="cursor-pointer p-1 rounded hover:bg-slate-200/70"
                              >
                                {tx.isPointed ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5 text-slate-300" />
                                )}
                              </button>
                            </td>
                            <td className="p-2.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1">
                                {onQuickCategorize && (
                                  <button
                                    onClick={() => onQuickCategorize(tx)}
                                    className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 cursor-pointer"
                                    title="Reclasser / Note"
                                  >
                                    <Tag className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  onClick={() => onEditTransaction(tx)}
                                  className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                                  title="Modifier"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => {
                                    if (window.confirm('Supprimer cette opération ?')) {
                                      onDeleteTransaction(tx.id);
                                    }
                                  }}
                                  className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Supprimer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </React.Fragment>
                );
              })
            ) : (
              displayedTransactions.map(tx => {
                const isSelected = activeSelectedIds.has(tx.id);
                const isIncome = tx.amount >= 0;
                const catColor = getCategoryColor(tx.category);
                const opType = detectOperationType(tx);
                const opOption = OPERATION_TYPE_OPTIONS.find(o => o.value === opType);

                return (
                  <tr
                    key={tx.id}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      isSelected ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    {/* Checkbox */}
                    <td className="p-3 text-center">
                      <button
                        onClick={() => toggleSelectOne(tx.id)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-blue-600" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </td>

                    {/* Date */}
                    <td className="p-3 font-medium text-slate-900 whitespace-nowrap overflow-hidden text-ellipsis">
                      {formatDate(tx.date)}
                      {tx.bookingDate && tx.bookingDate !== tx.date && (
                        <div className="text-[10px] text-slate-400 truncate">
                          Val: {formatDate(tx.bookingDate)}
                        </div>
                      )}
                    </td>

                    {/* Label & Description */}
                    <td className="p-3 overflow-hidden">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[9px] font-semibold shrink-0 border border-slate-200/70"
                          title={`Type d'opération : ${opOption?.label || 'Autre'}`}
                        >
                          {OP_TYPE_ICONS[opType]}
                          <span className="hidden sm:inline">{opOption?.shortLabel}</span>
                        </span>
                        <span className="font-semibold text-slate-900 truncate" title={tx.label}>
                          {tx.label}
                        </span>
                      </div>
                      {tx.rawDescription && tx.rawDescription !== tx.label && (
                        <div
                          className="text-[11px] text-slate-400 truncate mt-0.5"
                          title={tx.rawDescription}
                        >
                          {tx.rawDescription}
                        </div>
                      )}
                      {tx.notes && (
                        <div
                          className="text-[10px] text-blue-700 bg-blue-50 rounded px-1.5 py-0.5 mt-0.5 inline-block border border-blue-200/60 max-w-full truncate"
                          title={tx.notes}
                        >
                          Note: {tx.notes}
                        </div>
                      )}
                    </td>

                    {/* Inline Category Reclassification + Quick Details */}
                    <td className="p-3 overflow-hidden">
                      <div className="flex items-center gap-1 min-w-0">
                        {onInlineCategoryChange ? (
                          <div className="relative flex items-center flex-1 min-w-0 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-full px-2 py-0.5 transition-colors">
                            <span
                              className="w-2 h-2 rounded-full shrink-0 mr-1.5"
                              style={{ backgroundColor: catColor }}
                            />
                            <select
                              aria-label={`Reclasser ${tx.label} dans une catégorie`}
                              value={tx.category}
                              onChange={e => onInlineCategoryChange(tx, e.target.value)}
                              className="w-full min-w-0 bg-transparent text-[11px] font-bold text-slate-800 focus:outline-none cursor-pointer truncate pr-1"
                              title="Cliquer pour reclasser directement cette opération dans une autre catégorie"
                            >
                              {allCategories.map(cat => (
                                <option key={cat.id} value={cat.name}>
                                  {cat.name}
                                </option>
                              ))}
                              {!allCategories.some(cat => cat.name === tx.category) && (
                                <option value={tx.category}>{tx.category}</option>
                              )}
                            </select>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onQuickCategorize && onQuickCategorize(tx)}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 cursor-pointer transition-colors max-w-full"
                            title="Cliquer pour reclasser l'opération"
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: catColor }}
                            />
                            <span className="truncate">{tx.category}</span>
                            <Tag className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          </button>
                        )}
                      </div>
                      {tx.subCategory && (
                        <div className="text-[10px] text-slate-400 pl-3 mt-0.5 truncate" title={tx.subCategory}>
                          {tx.subCategory}
                        </div>
                      )}
                    </td>

                    {/* Amount */}
                    <td className="p-3 text-right whitespace-nowrap overflow-hidden text-ellipsis">
                      <span
                        className={`text-sm font-extrabold ${
                          isIncome ? 'text-emerald-600' : 'text-slate-900'
                        }`}
                      >
                        {isIncome ? '+' : ''}
                        {formatCurrency(tx.amount)}
                      </span>
                    </td>

                    {/* Pointée / Reconciled status */}
                    <td className="p-3 text-center">
                      <button
                        onClick={() => onTogglePointed(tx.id)}
                        className="cursor-pointer p-1 rounded hover:bg-slate-100 transition-colors"
                        title={tx.isPointed ? 'Opération pointée / validée' : 'Cliquer pour pointer'}
                      >
                        {tx.isPointed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-300 hover:text-slate-400" />
                        )}
                      </button>
                    </td>

                    {/* Actions */}
                    <td className="p-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        {onQuickCategorize && (
                          <button
                            onClick={() => onQuickCategorize(tx)}
                            className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer"
                            title="Reclasser avec justificatif / opérations similaires"
                          >
                            <Tag className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => onEditTransaction(tx)}
                          className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                          title="Modifier l'opération"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm('Supprimer cette opération ?')) {
                              onDeleteTransaction(tx.id);
                            }
                          }}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 4. Pagination & Summary footer */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 rounded-b-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-2">
          {isGroupedByMerchant ? (
            <span>
              Affichage de <span className="font-semibold text-slate-800">{displayedMerchantGroups.length}</span> sur{' '}
              <span className="font-semibold text-slate-800">{merchantGroups.length}</span> enseigne{merchantGroups.length > 1 ? 's' : ''}{' '}
              ({transactions.length} opération{transactions.length > 1 ? 's' : ''})
            </span>
          ) : (
            <span>
              Affichage de <span className="font-semibold text-slate-800">{displayedTransactions.length}</span> sur{' '}
              <span className="font-semibold text-slate-800">{transactions.length}</span> opération{transactions.length > 1 ? 's' : ''}
            </span>
          )}
          <span className="hidden md:inline text-slate-300">•</span>
          <span className="hidden md:inline text-[11px] text-slate-400">
            Glissez les bordures d&apos;en-tête pour redimensionner les colonnes
          </span>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-2 self-center">
            <button
              onClick={() => setCurrentPage(Math.max(1, validPage - 1))}
              disabled={validPage === 1}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
              title="Page précédente"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-semibold text-slate-700">
              Page {validPage} sur {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(Math.min(totalPages, validPage + 1))}
              disabled={validPage === totalPages}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
              title="Page suivante"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
