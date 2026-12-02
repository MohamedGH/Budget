import { Transaction, BudgetCategory, FilterOptions, PeriodFilter, ColumnWidths } from '../types';

export const DEFAULT_COLUMN_WIDTHS: ColumnWidths = {
  date: 112,
  label: 330,
  category: 215,
  amount: 126,
  isPointed: 86,
  actions: 116,
};

export interface AppState {
  transactions: Transaction[];
  categories: BudgetCategory[];
  filters: FilterOptions;
  columnWidths: ColumnWidths;
  tablePage: number;
  groupByMerchant: boolean;
  toastMessage: string | null;
}

export const INITIAL_FILTERS: FilterOptions = {
  period: 'all',
  category: 'all',
  excludedCategories: [],
  type: 'all',
  operationTypes: [],
  search: '',
  reconciledStatus: 'all',
  sortBy: 'date',
  sortOrder: 'desc',
};

export type AppAction =
  | { type: 'SET_TRANSACTIONS'; payload: Transaction[] }
  | { type: 'ADD_TRANSACTION'; payload: Partial<Transaction> }
  | { type: 'ADD_TRANSACTIONS'; payload: Transaction[] }
  | { type: 'UPDATE_TRANSACTION'; payload: Partial<Transaction> & { id: string } }
  | { type: 'DELETE_TRANSACTION'; payload: { id: string } }
  | { type: 'TOGGLE_POINTED'; payload: { id: string } }
  | {
      type: 'BATCH_UPDATE_CATEGORY';
      payload: {
        ids: string[];
        category: string;
        subCategory?: string;
        notes?: string;
        isPointed?: boolean;
      };
    }
  | { type: 'BATCH_POINT'; payload: { ids: string[]; isPointed: boolean } }
  | { type: 'BATCH_DELETE'; payload: { ids: string[] } }
  | { type: 'SET_CATEGORIES'; payload: BudgetCategory[] }
  | { type: 'UPDATE_CATEGORY_LIMIT'; payload: { categoryId: string; newLimit: number } }
  | { type: 'SET_FILTERS'; payload: Partial<FilterOptions> }
  | { type: 'RESET_FILTERS' }
  | { type: 'SET_PERIOD'; payload: PeriodFilter }
  | { type: 'SET_CATEGORY_FILTER'; payload: string }
  | { type: 'SET_COLUMN_WIDTHS'; payload: Partial<ColumnWidths> }
  | { type: 'RESET_COLUMN_WIDTHS' }
  | { type: 'SET_TABLE_PAGE'; payload: number }
  | { type: 'SET_GROUP_BY_MERCHANT'; payload: boolean }
  | { type: 'RESET_DATA'; payload: { transactions: Transaction[]; categories: BudgetCategory[] } }
  | { type: 'SHOW_TOAST'; payload: string }
  | { type: 'HIDE_TOAST' };
