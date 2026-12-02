import React, { createContext, useContext, useReducer, useEffect, useMemo, ReactNode } from 'react';
import { AppState, AppAction, INITIAL_FILTERS, DEFAULT_COLUMN_WIDTHS } from './types';
import { appReducer } from './reducer';
import { Transaction, BudgetCategory, FilterOptions, PeriodFilter, FinancialStats, CategorySpending, MonthlyCashFlow, ColumnWidths } from '../types';
import { INITIAL_CATEGORIES, RAW_SAMPLE_STATEMENT } from '../data/defaultData';
import { parseBankStatement } from '../utils/bankParser';
import {
  filterTransactions,
  calculateFinancialStats,
  calculateCategorySpending,
  calculateMonthlyCashFlow,
  getAvailableMonths,
  getLatestTransactionMonth,
  subtractMonthsFromYm,
  formatMonthLabelFr,
} from '../utils/budgetCalculations';
import { errorManager } from '../errors/errorManager';

const STORAGE_KEY_TRANSACTIONS = 'budgetcraft_transactions_v3';
const STORAGE_KEY_CATEGORIES = 'budgetcraft_categories_v3';
const STORAGE_KEY_FILTERS = 'budgetcraft_filters_v3';
const STORAGE_KEY_COLUMN_WIDTHS = 'budgetcraft_column_widths_v3';
const STORAGE_KEY_TABLE_PAGE = 'budgetcraft_table_page_v3';
const STORAGE_KEY_GROUP_MERCHANT = 'budgetcraft_group_merchant_v3';

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  // Functional computed selectors
  filteredTransactions: Transaction[];
  financialStats: FinancialStats;
  categoriesSpending: CategorySpending[];
  monthlyCashFlow: MonthlyCashFlow[];
  availableMonths: string[];
  latestMonth: string;
  periodLabel: string;
  // Functional Action helpers
  setTransactions: (txs: Transaction[]) => void;
  addTransaction: (tx: Partial<Transaction>) => void;
  addTransactions: (txs: Transaction[]) => void;
  updateTransaction: (tx: Partial<Transaction> & { id: string }) => void;
  deleteTransaction: (id: string) => void;
  togglePointed: (id: string) => void;
  batchUpdateCategory: (
    ids: string[],
    category: string,
    subCategory?: string,
    notes?: string,
    isPointed?: boolean
  ) => void;
  batchPoint: (ids: string[], isPointed: boolean) => void;
  batchDelete: (ids: string[]) => void;
  setCategories: (categories: BudgetCategory[]) => void;
  updateCategoryLimit: (categoryId: string, newLimit: number) => void;
  setFilters: (filters: Partial<FilterOptions>) => void;
  resetFilters: () => void;
  setPeriod: (period: PeriodFilter) => void;
  setCategoryFilter: (cat: string) => void;
  setColumnWidths: (widths: Partial<ColumnWidths>) => void;
  resetColumnWidths: () => void;
  setTablePage: (page: number) => void;
  setGroupByMerchant: (grouped: boolean) => void;
  resetToDemoData: () => void;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function getInitialState(): AppState {
  let initialTransactions: Transaction[] = [];
  let initialCategories: BudgetCategory[] = INITIAL_CATEGORIES;

  // 1. Transactions from localStorage
  if (typeof window !== 'undefined') {
    const savedTx = localStorage.getItem(STORAGE_KEY_TRANSACTIONS);
    if (savedTx) {
      const parsed = errorManager.safeParse<Transaction[]>(savedTx, []);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Fix any previously misclassified outgoing transfers stored with amount < 0
        initialTransactions = parsed.map(tx => {
          if (tx.amount < 0 && tx.category === 'Virements reçus') {
            return { ...tx, category: 'Virements émis' };
          }
          if (tx.amount > 0 && tx.category === 'Virements émis') {
            return { ...tx, category: 'Virements reçus' };
          }
          return tx;
        });
      }
    }
  }

  // Fallback to sample statement
  if (initialTransactions.length === 0) {
    const parsed = parseBankStatement(RAW_SAMPLE_STATEMENT);
    initialTransactions = parsed.transactions;
  }

  // 2. Categories from localStorage
  if (typeof window !== 'undefined') {
    const savedCats = localStorage.getItem(STORAGE_KEY_CATEGORIES);
    if (savedCats) {
      const parsed = errorManager.safeParse<BudgetCategory[]>(savedCats, []);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Ensure all core initial categories (like Travaux, Education et Famille, etc.) exist for returning users
        const existingNames = new Set(parsed.map(c => c.name.toLowerCase()));
        INITIAL_CATEGORIES.forEach(initCat => {
          if (!existingNames.has(initCat.name.toLowerCase())) {
            if (initCat.name === 'Travaux') {
              parsed.unshift(initCat);
            } else {
              parsed.push(initCat);
            }
          }
        });
        initialCategories = parsed;
      }
    }
  }

  let initialFilters: FilterOptions = INITIAL_FILTERS;
  let initialColumnWidths: ColumnWidths = DEFAULT_COLUMN_WIDTHS;
  let initialTablePage = 1;
  let initialGroupByMerchant = false;

  if (typeof window !== 'undefined') {
    const savedFilters = localStorage.getItem(STORAGE_KEY_FILTERS);
    if (savedFilters) {
      const parsedFilters = errorManager.safeParse<Partial<FilterOptions>>(savedFilters, {});
      if (parsedFilters && typeof parsedFilters === 'object') {
        initialFilters = {
          ...INITIAL_FILTERS,
          ...parsedFilters,
          excludedCategories: Array.isArray(parsedFilters.excludedCategories)
            ? parsedFilters.excludedCategories
            : [],
          operationTypes: Array.isArray(parsedFilters.operationTypes)
            ? parsedFilters.operationTypes
            : [],
        };
      }
    }

    const savedWidths = localStorage.getItem(STORAGE_KEY_COLUMN_WIDTHS);
    if (savedWidths) {
      const parsedWidths = errorManager.safeParse<Partial<ColumnWidths>>(savedWidths, {});
      if (parsedWidths && typeof parsedWidths === 'object') {
        initialColumnWidths = { ...DEFAULT_COLUMN_WIDTHS, ...parsedWidths };
      }
    }

    const savedPage = localStorage.getItem(STORAGE_KEY_TABLE_PAGE);
    if (savedPage) {
      const num = parseInt(savedPage, 10);
      if (Number.isFinite(num) && num >= 1) {
        initialTablePage = num;
      }
    }

    const savedGroupMerchant = localStorage.getItem(STORAGE_KEY_GROUP_MERCHANT);
    if (savedGroupMerchant === 'true') {
      initialGroupByMerchant = true;
    }
  }

  return {
    transactions: initialTransactions,
    categories: initialCategories,
    filters: initialFilters,
    columnWidths: initialColumnWidths,
    tablePage: initialTablePage,
    groupByMerchant: initialGroupByMerchant,
    toastMessage: null,
  };
}

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, dispatch] = useReducer(appReducer, undefined, getInitialState);

  // Sync transactions to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(state.transactions));
    } catch (err) {
      errorManager.report(err instanceof Error ? err : 'LocalStorage write error', 'warning');
    }
  }, [state.transactions]);

  // Sync categories to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(state.categories));
    } catch (err) {
      errorManager.report(err instanceof Error ? err : 'LocalStorage write error', 'warning');
    }
  }, [state.categories]);

  // Sync filters to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FILTERS, JSON.stringify(state.filters));
    } catch (err) {
      errorManager.report(err instanceof Error ? err : 'LocalStorage write error', 'warning');
    }
  }, [state.filters]);

  // Sync column widths to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_COLUMN_WIDTHS, JSON.stringify(state.columnWidths));
    } catch (err) {
      errorManager.report(err instanceof Error ? err : 'LocalStorage write error', 'warning');
    }
  }, [state.columnWidths]);

  // Sync table page to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_TABLE_PAGE, String(state.tablePage));
    } catch (err) {
      errorManager.report(err instanceof Error ? err : 'LocalStorage write error', 'warning');
    }
  }, [state.tablePage]);

  // Sync groupByMerchant to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_GROUP_MERCHANT, String(state.groupByMerchant));
    } catch (err) {
      errorManager.report(err instanceof Error ? err : 'LocalStorage write error', 'warning');
    }
  }, [state.groupByMerchant]);

  // Auto-hide toast after 3.5s
  useEffect(() => {
    if (state.toastMessage) {
      const timer = setTimeout(() => {
        dispatch({ type: 'HIDE_TOAST' });
      }, 3500);
      return () => clearTimeout(timer);
    }
  }, [state.toastMessage]);

  // --- Functional Selectors ---
  const availableMonths = useMemo(() => {
    return getAvailableMonths(state.transactions);
  }, [state.transactions]);

  const latestMonth = useMemo(() => {
    return getLatestTransactionMonth(state.transactions);
  }, [state.transactions]);

  const filteredTransactions = useMemo(() => {
    return filterTransactions(state.transactions, state.filters);
  }, [state.transactions, state.filters]);

  const visibleCategories = useMemo(() => {
    const excluded = state.filters.excludedCategories || [];
    if (excluded.length === 0) return state.categories;
    const excludedSet = new Set(excluded.map(c => c.toLowerCase()));
    return state.categories.filter(c => !excludedSet.has(c.name.toLowerCase()));
  }, [state.categories, state.filters.excludedCategories]);

  const financialStats = useMemo(() => {
    return calculateFinancialStats(filteredTransactions, visibleCategories);
  }, [filteredTransactions, visibleCategories]);

  const categoriesSpending = useMemo(() => {
    return calculateCategorySpending(filteredTransactions, visibleCategories);
  }, [filteredTransactions, visibleCategories]);

  const monthlyCashFlow = useMemo(() => {
    const excluded = state.filters.excludedCategories || [];
    if (excluded.length === 0) {
      return calculateMonthlyCashFlow(state.transactions);
    }
    const excludedSet = new Set(excluded.map(c => c.toLowerCase()));
    return calculateMonthlyCashFlow(
      state.transactions.filter(tx => !excludedSet.has((tx.category || '').toLowerCase()))
    );
  }, [state.transactions, state.filters.excludedCategories]);

  const periodLabel = useMemo(() => {
    const p = state.filters.period;
    if (p === 'all') {
      if (availableMonths.length >= 2) {
        const oldest = formatMonthLabelFr(availableMonths[availableMonths.length - 1], true);
        const newest = formatMonthLabelFr(availableMonths[0], true);
        return `Toutes les opérations (${oldest} - ${newest})`;
      }
      if (availableMonths.length === 1) {
        return `Toutes les opérations (${formatMonthLabelFr(availableMonths[0])})`;
      }
      return 'Toutes les opérations';
    }
    if (p === 'last3months') {
      const startYm = subtractMonthsFromYm(latestMonth, 2);
      return `Derniers 3 mois (${formatMonthLabelFr(startYm, true)} - ${formatMonthLabelFr(latestMonth, true)})`;
    }
    if (p === 'last6months') {
      const startYm = subtractMonthsFromYm(latestMonth, 5);
      return `Derniers 6 mois (${formatMonthLabelFr(startYm, true)} - ${formatMonthLabelFr(latestMonth, true)})`;
    }
    if (p === 'custom') {
      const start = state.filters.customStartDate || '...';
      const end = state.filters.customEndDate || '...';
      return `Période du ${start} au ${end}`;
    }
    if (/^\d{4}-\d{2}$/.test(p)) {
      return formatMonthLabelFr(p);
    }
    return p;
  }, [state.filters.period, state.filters.customStartDate, state.filters.customEndDate, availableMonths, latestMonth]);

  // --- Dispatcher Actions ---
  const setTransactions = (txs: Transaction[]) => {
    dispatch({ type: 'SET_TRANSACTIONS', payload: txs });
  };

  const addTransaction = (tx: Partial<Transaction>) => {
    dispatch({ type: 'ADD_TRANSACTION', payload: tx });
  };

  const addTransactions = (txs: Transaction[]) => {
    dispatch({ type: 'ADD_TRANSACTIONS', payload: txs });
  };

  const updateTransaction = (tx: Partial<Transaction> & { id: string }) => {
    dispatch({ type: 'UPDATE_TRANSACTION', payload: tx });
  };

  const deleteTransaction = (id: string) => {
    dispatch({ type: 'DELETE_TRANSACTION', payload: { id } });
  };

  const togglePointed = (id: string) => {
    dispatch({ type: 'TOGGLE_POINTED', payload: { id } });
  };

  const batchUpdateCategory = (
    ids: string[],
    category: string,
    subCategory?: string,
    notes?: string,
    isPointed?: boolean
  ) => {
    dispatch({
      type: 'BATCH_UPDATE_CATEGORY',
      payload: { ids, category, subCategory, notes, isPointed },
    });
  };

  const batchPoint = (ids: string[], isPointed: boolean) => {
    dispatch({ type: 'BATCH_POINT', payload: { ids, isPointed } });
  };

  const batchDelete = (ids: string[]) => {
    dispatch({ type: 'BATCH_DELETE', payload: { ids } });
  };

  const setCategories = (categories: BudgetCategory[]) => {
    dispatch({ type: 'SET_CATEGORIES', payload: categories });
  };

  const updateCategoryLimit = (categoryId: string, newLimit: number) => {
    dispatch({ type: 'UPDATE_CATEGORY_LIMIT', payload: { categoryId, newLimit } });
  };

  const setFilters = (filters: Partial<FilterOptions>) => {
    dispatch({ type: 'SET_FILTERS', payload: filters });
  };

  const resetFilters = () => {
    dispatch({ type: 'RESET_FILTERS' });
  };

  const setPeriod = (period: PeriodFilter) => {
    dispatch({ type: 'SET_PERIOD', payload: period });
  };

  const setCategoryFilter = (cat: string) => {
    dispatch({ type: 'SET_CATEGORY_FILTER', payload: cat });
  };

  const setColumnWidths = (widths: Partial<ColumnWidths>) => {
    dispatch({ type: 'SET_COLUMN_WIDTHS', payload: widths });
  };

  const resetColumnWidths = () => {
    dispatch({ type: 'RESET_COLUMN_WIDTHS' });
  };

  const setTablePage = (page: number) => {
    dispatch({ type: 'SET_TABLE_PAGE', payload: page });
  };

  const setGroupByMerchant = (grouped: boolean) => {
    dispatch({ type: 'SET_GROUP_BY_MERCHANT', payload: grouped });
  };

  const resetToDemoData = () => {
    const parsed = parseBankStatement(RAW_SAMPLE_STATEMENT);
    dispatch({
      type: 'RESET_DATA',
      payload: {
        transactions: parsed.transactions,
        categories: INITIAL_CATEGORIES,
      },
    });
  };

  const showToast = (msg: string) => {
    dispatch({ type: 'SHOW_TOAST', payload: msg });
  };

  return (
    <AppContext.Provider
      value={{
        state,
        dispatch,
        filteredTransactions,
        financialStats,
        categoriesSpending,
        monthlyCashFlow,
        availableMonths,
        latestMonth,
        periodLabel,
        setTransactions,
        addTransaction,
        addTransactions,
        updateTransaction,
        deleteTransaction,
        togglePointed,
        batchUpdateCategory,
        batchPoint,
        batchDelete,
        setCategories,
        updateCategoryLimit,
        setFilters,
        resetFilters,
        setPeriod,
        setCategoryFilter,
        setColumnWidths,
        resetColumnWidths,
        setTablePage,
        setGroupByMerchant,
        resetToDemoData,
        showToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useAppStore = (): AppContextValue => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppStore must be used within an AppProvider');
  }
  return context;
};
