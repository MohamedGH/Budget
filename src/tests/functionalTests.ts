import { Transaction, BudgetCategory, FilterOptions } from '../types';
import { INITIAL_CATEGORIES } from '../data/defaultData';
import { parseBankStatement, guessCategory, normalizeAmount, normalizeDate } from '../utils/bankParser';
import {
  calculateFinancialStats,
  calculateCategorySpending,
  calculate503020Rule,
  calculateBudgetVarianceList,
  filterTransactions,
  formatCurrency,
  getAvailableMonths,
  getLatestTransactionMonth,
  detectOperationType,
  getSimilarTransactions,
  extractMerchantName,
  aggregateTransactionsByMerchant,
  calculateTopPayees,
  computeCategoryMerchantAnalytics,
} from '../utils/budgetCalculations';
import { appReducer, INITIAL_FILTERS } from '../state/reducer';
import { AppState, DEFAULT_COLUMN_WIDTHS } from '../state/types';
import { Result } from '../errors/result';
import { errorManager } from '../errors/errorManager';
import { parseHash, formatHash } from '../router/RouterContext';

export interface TestCaseResult {
  name: string;
  category: string;
  passed: boolean;
  message?: string;
  durationMs: number;
  assertionsCount: number;
}

export interface TestSuiteResult {
  suiteName: string;
  passed: boolean;
  tests: TestCaseResult[];
  totalPassed: number;
  totalFailed: number;
  durationMs: number;
}

function expect(condition: boolean, errorMsg: string) {
  if (!condition) {
    throw new Error(errorMsg);
  }
}

export function runAllFunctionalTests(): TestSuiteResult[] {
  const suites: TestSuiteResult[] = [];

  // =========================================================================
  // SUITE 1: Catégorie "Travaux" & Détection Automatique
  // =========================================================================
  {
    const suiteStart = performance.now();
    const tests: TestCaseResult[] = [];

    // Test 1.1: Présence de Travaux dans les catégories initiales
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const travaux = INITIAL_CATEGORIES.find(c => c.name === 'Travaux');
        expect(!!travaux, 'La catégorie Travaux doit exister dans INITIAL_CATEGORIES');
        expect(travaux!.monthlyLimit > 0, 'La catégorie Travaux doit avoir un plafond budgétaire positif');
        expect(travaux!.color === '#ea580c', 'La catégorie Travaux doit avoir la couleur orange #ea580c');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Catégorie "Travaux" configurée avec plafond et couleur',
        category: 'Catégorie Travaux',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 3,
      });
    }

    // Test 1.2: Détection automatique des enseignes de bricolage
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const leroy = guessCategory('CARTE X0374 ADEO*LEROY MERLIN');
        expect(leroy.category === 'Travaux', 'ADEO*LEROY MERLIN doit être classé dans "Travaux"');

        const casto = guessCategory('CARTE CASTORAMA BRICOLAGE');
        expect(casto.category === 'Travaux', 'CASTORAMA doit être classé dans "Travaux"');

        const virementTravaux = guessCategory('VIR RECU DE: GHALLEB', 'MOTIF: Travaux aménagement');
        expect(virementTravaux.category === 'Travaux', 'Virement avec motif Travaux doit être classé dans "Travaux"');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Détection automatique intelligente des enseignes Travaux (Leroy Merlin, Castorama)',
        category: 'Catégorie Travaux',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 3,
      });
    }

    suites.push({
      suiteName: '1. Catégorie « Travaux » & Moteur de Reconnaissance',
      passed: tests.every(t => t.passed),
      tests,
      totalPassed: tests.filter(t => t.passed).length,
      totalFailed: tests.filter(t => !t.passed).length,
      durationMs: performance.now() - suiteStart,
    });
  }

  // =========================================================================
  // SUITE 2: Modification de Catégorie Ponctuelle & Destination des Fonds ("À quoi a servi l'argent")
  // =========================================================================
  {
    const suiteStart = performance.now();
    const tests: TestCaseResult[] = [];

    // Test 2.1: Réaffectation d'un retrait DAB vers "Travaux" avec justificatif
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const initialState: AppState = {
          transactions: [
            {
              id: 'tx-retrait-1',
              date: '2026-07-22',
              label: 'CARTE X0374 RETRAIT DAB CASH SERVICES',
              category: 'Retraits',
              amount: -300,
              isPointed: false,
              currency: 'EUR',
            },
          ],
          categories: INITIAL_CATEGORIES,
          filters: INITIAL_FILTERS,
          columnWidths: DEFAULT_COLUMN_WIDTHS,
          tablePage: 1,
          groupByMerchant: false,
          toastMessage: null,
        };

        const updatedState = appReducer(initialState, {
          type: 'UPDATE_TRANSACTION',
          payload: {
            id: 'tx-retrait-1',
            category: 'Travaux',
            subCategory: 'Matériaux / Peinture',
            notes: 'Achat outillage et peinture en espèces pour le salon',
            isPointed: true,
          },
        });

        const tx = updatedState.transactions[0];
        expect(tx.category === 'Travaux', 'La catégorie doit être mise à jour vers "Travaux"');
        expect(tx.subCategory === 'Matériaux / Peinture', 'La sous-catégorie doit être mise à jour');
        expect(tx.notes?.includes('salon') ?? false, 'La note d\'usage doit être enregistrée');
        expect(tx.isPointed === true, 'Le statut pointé doit être mis à jour');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Ventilation ponctuelle d\'un retrait DAB vers "Travaux" avec justificatif d\'usage',
        category: 'Action Ponctuelle',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 4,
      });
    }

    suites.push({
      suiteName: '2. Modification Ponctuelle & Justificatif de Retrait',
      passed: tests.every(t => t.passed),
      tests,
      totalPassed: tests.filter(t => t.passed).length,
      totalFailed: tests.filter(t => !t.passed).length,
      durationMs: performance.now() - suiteStart,
    });
  }

  // =========================================================================
  // SUITE 3: Modification Groupée (Batch Category Update)
  // =========================================================================
  {
    const suiteStart = performance.now();
    const tests: TestCaseResult[] = [];

    // Test 3.1: Réaffectation de 3 opérations à la fois
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const initialState: AppState = {
          transactions: [
            { id: 't1', date: '2026-07-01', label: 'Retrait 1', category: 'Retraits', amount: -70, isPointed: false, currency: 'EUR' },
            { id: 't2', date: '2026-07-02', label: 'Retrait 2', category: 'Retraits', amount: -70, isPointed: false, currency: 'EUR' },
            { id: 't3', date: '2026-07-03', label: 'Courses 1', category: 'Vie quotidienne', amount: -50, isPointed: false, currency: 'EUR' },
          ],
          categories: INITIAL_CATEGORIES,
          filters: INITIAL_FILTERS,
          columnWidths: DEFAULT_COLUMN_WIDTHS,
          tablePage: 1,
          groupByMerchant: false,
          toastMessage: null,
        };

        const updatedState = appReducer(initialState, {
          type: 'BATCH_UPDATE_CATEGORY',
          payload: {
            ids: ['t1', 't2'],
            category: 'Travaux',
            subCategory: 'Rénovation',
            notes: 'Acomptes artisan travaux',
            isPointed: true,
          },
        });

        const t1 = updatedState.transactions.find(t => t.id === 't1')!;
        const t2 = updatedState.transactions.find(t => t.id === 't2')!;
        const t3 = updatedState.transactions.find(t => t.id === 't3')!;

        expect(t1.category === 'Travaux', 't1 doit être dans Travaux');
        expect(t2.category === 'Travaux', 't2 doit être dans Travaux');
        expect(t3.category === 'Vie quotidienne', 't3 ne doit pas être modifié');
        expect(t1.notes === 'Acomptes artisan travaux', 'Note de lot enregistrée sur t1');
        expect(t1.isPointed === true && t2.isPointed === true, 't1 et t2 doivent être pointées');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Modification groupée (Batch) d\'un lot d\'opérations avec note collective',
        category: 'Action Groupée',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 5,
      });
    }

    suites.push({
      suiteName: '3. Modification Groupée de Catégorie (Batch Actions)',
      passed: tests.every(t => t.passed),
      tests,
      totalPassed: tests.filter(t => t.passed).length,
      totalFailed: tests.filter(t => !t.passed).length,
      durationMs: performance.now() - suiteStart,
    });
  }

  // =========================================================================
  // SUITE 4: Calculs Financiers, Statistiques & Graphiques par Catégorie
  // =========================================================================
  {
    const suiteStart = performance.now();
    const tests: TestCaseResult[] = [];

    // Test 4.1: Calcul précis des KPIs
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const txList: Transaction[] = [
          { id: '1', date: '2026-08-01', label: 'Salaire', category: 'Virements reçus', amount: 2000, isPointed: true, currency: 'EUR' },
          { id: '2', date: '2026-08-02', label: 'Loyer', category: 'Logement', amount: -600, isPointed: true, currency: 'EUR' },
          { id: '3', date: '2026-08-03', label: 'Bricolage', category: 'Travaux', amount: -200, isPointed: true, currency: 'EUR' },
        ];

        const stats = calculateFinancialStats(txList, INITIAL_CATEGORIES);
        expect(stats.totalIncome === 2000, 'Revenus totaux doivent être 2000€');
        expect(stats.totalExpense === 800, 'Dépenses totales doivent être 800€');
        expect(stats.netSavings === 1200, 'Capacité d\'épargne nette doit être 1200€');
        expect(stats.savingsRate === 60, 'Taux d\'épargne doit être 60%');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Calcul exact des métriques clés (Revenus, Dépenses, Épargne, Taux d\'épargne)',
        category: 'Analytics & Calculs',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 4,
      });
    }

    // Test 4.2: Matrice de dépenses par catégorie
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const txList: Transaction[] = [
          { id: '1', date: '2026-08-01', label: 'Leroy Merlin', category: 'Travaux', subCategory: 'Peinture', amount: -150, isPointed: true, currency: 'EUR' },
          { id: '2', date: '2026-08-05', label: 'Castorama', category: 'Travaux', subCategory: 'Outillage', amount: -50, isPointed: true, currency: 'EUR' },
        ];

        const spending = calculateCategorySpending(txList, INITIAL_CATEGORIES);
        const travauxSpending = spending.find(s => s.category === 'Travaux')!;
        expect(travauxSpending.spent === 200, 'Total dépensé dans Travaux doit être 200€');
        expect(travauxSpending.transactionCount === 2, 'Nombre d\'opérations Travaux doit être 2');
        expect(travauxSpending.subCategories['Peinture'] === 150, 'Sous-catégorie Peinture = 150€');
        expect(travauxSpending.subCategories['Outillage'] === 50, 'Sous-catégorie Outillage = 50€');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Agrégation des graphiques par catégorie et sous-postes',
        category: 'Analytics & Calculs',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 4,
      });
    }

    suites.push({
      suiteName: '4. Moteur de Calcul & Agrégations par Catégorie',
      passed: tests.every(t => t.passed),
      tests,
      totalPassed: tests.filter(t => t.passed).length,
      totalFailed: tests.filter(t => !t.passed).length,
      durationMs: performance.now() - suiteStart,
    });
  }

  // =========================================================================
  // SUITE 5: Route Manager & Navigation par Page
  // =========================================================================
  {
    const suiteStart = performance.now();
    const tests: TestCaseResult[] = [];

    // Test 5.1: Analyse du Hash URL
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const r1 = parseHash('#/category-chart?category=Travaux');
        expect(r1.route === 'category-chart', 'Route doit être "category-chart"');
        expect(r1.params.category === 'Travaux', 'Paramètre category doit être "Travaux"');

        const formatted = formatHash('category-chart', { category: 'Travaux' });
        expect(formatted === '#/category-chart?category=Travaux', 'Formatage du hash conforme');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Parser & Formateur de Routes Hash avec paramètres d\'URL',
        category: 'Route Manager',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 3,
      });
    }

    suites.push({
      suiteName: '5. Gestionnaire de Navigation & Routage SPA',
      passed: tests.every(t => t.passed),
      tests,
      totalPassed: tests.filter(t => t.passed).length,
      totalFailed: tests.filter(t => !t.passed).length,
      durationMs: performance.now() - suiteStart,
    });
  }

  // =========================================================================
  // SUITE 6: Error Manager & Functional Result Type
  // =========================================================================
  {
    const suiteStart = performance.now();
    const tests: TestCaseResult[] = [];

    // Test 6.1: Result monad
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const okRes = Result.ok(42);
        expect(Result.isOk(okRes) && okRes.value === 42, 'Result.ok fonctionne');

        const mapped = Result.map(okRes, n => n * 2);
        expect(Result.isOk(mapped) && mapped.value === 84, 'Result.map fonctionne');

        const tryRes = Result.fromTry(() => {
          throw new Error('Boom');
        });
        expect(Result.isErr(tryRes) && tryRes.error.message === 'Boom', 'Result.fromTry intercepte l\'erreur');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Pattern fonctionnel Result<T, E> et gestion d\'exceptions sans crash',
        category: 'Error Manager',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 3,
      });
    }

    suites.push({
      suiteName: '6. Gestionnaire d\'Erreurs & Robustesse Fonctionnelle',
      passed: tests.every(t => t.passed),
      tests,
      totalPassed: tests.filter(t => t.passed).length,
      totalFailed: tests.filter(t => !t.passed).length,
      durationMs: performance.now() - suiteStart,
    });
  }

  // =========================================================================
  // SUITE 7: Virements Émis / Reçus, Périodes Récentes & Import CSV
  // =========================================================================
  {
    const suiteStart = performance.now();
    const tests: TestCaseResult[] = [];

    // Test 7.1: Classification correcte des virements émis vs reçus
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const virEmis1 = guessCategory('VIR EMIS POUR: SAMI GHALLEB');
        expect(virEmis1.category === 'Virements émis', 'VIR EMIS POUR doit être classé dans "Virements émis"');

        const virEmisMotifRemb = guessCategory(
          'VIR EMIS POUR: SAMI GHALLEB',
          'VIR EUROPEEN EMIS POUR: SAMI GHALLEB MOTIF: Remboursement vacances',
          -150
        );
        expect(
          virEmisMotifRemb.category === 'Virements émis',
          'VIR EUROPEEN EMIS avec MOTIF Remboursement doit être classé dans "Virements émis"'
        );

        const virAccent = guessCategory('Virement émis loyer', '', -800);
        expect(virAccent.category === 'Virements émis', 'Virement émis accentué doit être classé dans "Virements émis"');

        const virRecu = guessCategory('VIR RECU DE: EMPLOYEUR', 'VIR INST RECU SALAIRE', 2200);
        expect(virRecu.category === 'Virements reçus', 'VIR RECU positif doit être classé dans "Virements reçus"');

        const parsedCsv = parseBankStatement(
          'Date,Libellé,Catégorie,Montant\n01/12/2026,"VIR EMIS POUR: LOYER","Virements reçus",-850.00'
        ).transactions;
        expect(
          parsedCsv.length === 1 && parsedCsv[0].category === 'Virements émis',
          'Un virement émis négatif mal étiqueté "Virements reçus" dans le CSV doit être corrigé en "Virements émis"'
        );
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Classification fiable des virements émis (y compris motif remboursement et correction de sens)',
        category: 'Catégorisation & Import',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 5,
      });
    }

    // Test 7.2: Prise en compte dynamique des données récentes dans les filtres de période
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const recentTxList: Transaction[] = [
          { id: 'r1', date: '2026-07-15', label: 'Ancien achat', category: 'Vie quotidienne', amount: -40, isPointed: true, currency: 'EUR' },
          { id: 'r2', date: '2026-10-10', label: 'Facture Octobre', category: 'Logement', amount: -100, isPointed: true, currency: 'EUR' },
          { id: 'r3', date: '2026-12-01', label: 'Course Décembre', category: 'Vie quotidienne', amount: -65, isPointed: false, currency: 'EUR' },
        ];

        const months = getAvailableMonths(recentTxList);
        expect(months[0] === '2026-12' && months.includes('2026-10'), 'getAvailableMonths doit inclure 2026-12 en premier');
        expect(getLatestTransactionMonth(recentTxList) === '2026-12', 'Le dernier mois disponible doit être 2026-12');

        const decOnly = filterTransactions(recentTxList, { ...INITIAL_FILTERS, period: '2026-12' });
        expect(decOnly.length === 1 && decOnly[0].id === 'r3', 'Le filtre spécifique 2026-12 doit retourner l\'opération récente');

        const last3 = filterTransactions(recentTxList, { ...INITIAL_FILTERS, period: 'last3months' });
        expect(
          last3.some(t => t.id === 'r3') && last3.some(t => t.id === 'r2') && !last3.some(t => t.id === 'r1'),
          'last3months doit se baser sur le mois le plus récent (2026-10 à 2026-12)'
        );

        const stateWithOldMonth: AppState = {
          transactions: [recentTxList[0]],
          categories: INITIAL_CATEGORIES,
          filters: { ...INITIAL_FILTERS, period: '2026-07' },
          columnWidths: DEFAULT_COLUMN_WIDTHS,
          tablePage: 1,
          groupByMerchant: false,
          toastMessage: null,
        };
        const afterAdd = appReducer(stateWithOldMonth, {
          type: 'ADD_TRANSACTION',
          payload: recentTxList[2],
        });
        expect(
          afterAdd.filters.period === 'all',
          'L\'ajout d\'une opération hors du mois filtré doit basculer la période sur "all" pour rester visible'
        );
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Filtre de période dynamique incluant les mois récents (2026-12) et réinitialisation lors d\'ajout',
        category: 'Périodes & Filtres',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 6,
      });
    }

    // Test 7.3: Parsing CSV avec champs entre guillemets contenant des espaces et colonne Solde
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const csv = 'Date,Libellé,Catégorie,Montant,Solde\n01/12/2026,"CARTE X0374 BOULANGERIE PAUL",Alimentation,-12.50,1540.00';
        const parsed = parseBankStatement(csv).transactions;
        expect(parsed.length === 1, 'Le parser CSV doit extraire 1 opération');
        expect(parsed[0].date === '2026-12-01', 'La date doit être normalisée en 2026-12-01');
        expect(parsed[0].amount === -12.5, 'Le montant (-12.50) doit être priorisé sur le Solde (1540.00)');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Parser CSV RFC avec guillemets, espaces et distinction Montant / Solde',
        category: 'Catégorisation & Import',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 3,
      });
    }

    suites.push({
      suiteName: '7. Correction Virements Émis, Périodes Récentes & CSV',
      passed: tests.every(t => t.passed),
      tests,
      totalPassed: tests.filter(t => t.passed).length,
      totalFailed: tests.filter(t => !t.passed).length,
      durationMs: performance.now() - suiteStart,
    });
  }

  // =========================================================================
  // SUITE 8: Colonnes Redimensionnables, État App, Type d'Opération & Reclassement
  // =========================================================================
  {
    const suiteStart = performance.now();
    const tests: TestCaseResult[] = [];

    // Test 8.1: Détection & filtrage multi-critères par type d'opération
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const sampleTxs: Transaction[] = [
          { id: 'op1', date: '2026-12-01', label: 'CARTE X0374 01/12 AUCHAN', category: 'Vie quotidienne', amount: -45, isPointed: true, currency: 'EUR' },
          { id: 'op2', date: '2026-12-01', label: 'CARTE X0374 RETRAIT DAB CASH SERVICES', category: 'Retraits', amount: -70, isPointed: true, currency: 'EUR' },
          { id: 'op3', date: '2026-12-01', label: 'VIR EMIS POUR: LOYER', category: 'Virements émis', amount: -800, isPointed: true, currency: 'EUR' },
          { id: 'op4', date: '2026-12-01', label: 'PRELEVEMENT EUROPEEN DE: SFR', category: 'Abonnements et téléphonie', amount: -15, isPointed: true, currency: 'EUR' },
          { id: 'op5', date: '2026-12-01', label: 'FRAIS PAIEMENT HORS ZONE EURO CARTE X0374', category: 'Services financiers / professionnels', amount: -2.5, isPointed: true, currency: 'EUR' },
        ];

        expect(detectOperationType(sampleTxs[0]) === 'card', 'AUCHAN par carte doit être détecté comme "card"');
        expect(detectOperationType(sampleTxs[1]) === 'withdrawal', 'RETRAIT DAB doit être détecté comme "withdrawal"');
        expect(detectOperationType(sampleTxs[2]) === 'transfer_out', 'VIR EMIS doit être détecté comme "transfer_out"');
        expect(detectOperationType(sampleTxs[3]) === 'direct_debit', 'PRELEVEMENT doit être détecté comme "direct_debit"');
        expect(detectOperationType(sampleTxs[4]) === 'bank_fee', 'FRAIS PAIEMENT CARTE doit être détecté comme "bank_fee"');

        const filteredCombo = filterTransactions(sampleTxs, {
          ...INITIAL_FILTERS,
          operationTypes: ['withdrawal', 'transfer_out'],
        });
        expect(
          filteredCombo.length === 2 &&
            filteredCombo.some(t => t.id === 'op2') &&
            filteredCombo.some(t => t.id === 'op3'),
          'Le filtre combiné Retrait DAB + Virement émis doit retourner exactement op2 et op3'
        );
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Détection et filtrage combiné par type d\'opération (Carte, Retrait, Virement, Prélèvement, Frais)',
        category: 'Filtres Opérations',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 6,
      });
    }

    // Test 8.2: Redimensionnement des colonnes & conservation d'état
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const baseState: AppState = {
          transactions: [],
          categories: INITIAL_CATEGORIES,
          filters: INITIAL_FILTERS,
          columnWidths: DEFAULT_COLUMN_WIDTHS,
          tablePage: 1,
          groupByMerchant: false,
          toastMessage: null,
        };

        const resized = appReducer(baseState, {
          type: 'SET_COLUMN_WIDTHS',
          payload: { label: 460, category: 250 },
        });
        expect(resized.columnWidths.label === 460 && resized.columnWidths.category === 250, 'Les largeurs de colonnes modifiées doivent être enregistrées');

        const paged = appReducer(resized, { type: 'SET_TABLE_PAGE', payload: 3 });
        expect(paged.tablePage === 3, 'La page active doit être conservée dans le state');

        const resetCols = appReducer(paged, { type: 'RESET_COLUMN_WIDTHS' });
        expect(resetCols.columnWidths.label === DEFAULT_COLUMN_WIDTHS.label, 'RESET_COLUMN_WIDTHS doit restaurer les largeurs par défaut');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Actions reducer pour redimensionnement des colonnes et conservation de page',
        category: 'État & Colonnes',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 3,
      });
    }

    // Test 8.3: Détection d'opérations similaires pour reclassement en un clic
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const txs: Transaction[] = [
          { id: 's1', date: '2026-07-04', label: 'CARTE X0374 04/07 ADEO*LEROY MERLIN', category: 'Vie quotidienne', amount: -50, isPointed: false, currency: 'EUR' },
          { id: 's2', date: '2026-06-29', label: 'CARTE X0374 29/06 ADEO*LEROY MERLIN', category: 'Vie quotidienne', amount: -88, isPointed: false, currency: 'EUR' },
          { id: 's3', date: '2026-06-28', label: 'CARTE X0374 28/06 AUCHAN 0023M', category: 'Vie quotidienne', amount: -32, isPointed: false, currency: 'EUR' },
        ];
        const similar = getSimilarTransactions(txs[0], txs);
        expect(similar.length === 1 && similar[0].id === 's2', 'getSimilarTransactions doit trouver s2 (Leroy Merlin) sans inclure s3 (Auchan)');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Correspondance des opérations similaires pour reclassement rapide par lot',
        category: 'Reclassement',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 1,
      });
    }

    // Test 8.4: Liste noire de catégories (exclusion des catégories sélectionnées)
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const listForBlacklist: Transaction[] = [
          { id: 'b1', date: '2026-12-01', label: 'Auchan', category: 'Vie quotidienne', amount: -50, isPointed: true, currency: 'EUR' },
          { id: 'b2', date: '2026-12-01', label: 'VIR EMIS POUR: LOYER', category: 'Virements émis', amount: -800, isPointed: true, currency: 'EUR' },
          { id: 'b3', date: '2026-12-01', label: 'RETRAIT DAB', category: 'Retraits', amount: -60, isPointed: true, currency: 'EUR' },
          { id: 'b4', date: '2026-12-01', label: 'Leroy Merlin', category: 'Travaux', amount: -120, isPointed: true, currency: 'EUR' },
        ];

        const filteredBlacklist = filterTransactions(listForBlacklist, {
          ...INITIAL_FILTERS,
          excludedCategories: ['Virements émis', 'retraits'],
        });

        expect(
          filteredBlacklist.length === 2 &&
            !filteredBlacklist.some(t => t.category === 'Virements émis') &&
            !filteredBlacklist.some(t => t.category === 'Retraits') &&
            filteredBlacklist.some(t => t.id === 'b1') &&
            filteredBlacklist.some(t => t.id === 'b4'),
          'La liste noire doit exclure toutes les opérations des catégories sélectionnées (insensible à la casse)'
        );
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Filtre Liste noire : exclusion des catégories sélectionnées',
        category: 'Liste Noire',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 1,
      });
    }

    // Test 8.5: Agglomération des opérations selon l'enseigne
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const merchantTxs: Transaction[] = [
          { id: 'm1', date: '2026-07-04', label: 'CARTE X0374 04/07 ADEO*LEROY MERLIN', category: 'Travaux', amount: -100, isPointed: true, currency: 'EUR' },
          { id: 'm2', date: '2026-06-29', label: 'CARTE X0374 29/06 ADEO*LEROY MERLIN', category: 'Vie quotidienne', amount: -50, isPointed: false, currency: 'EUR' },
          { id: 'm3', date: '2026-06-28', label: 'CARTE X0374 28/06 AUCHAN 0023M', category: 'Vie quotidienne', amount: -40, isPointed: true, currency: 'EUR' },
          { id: 'm4', date: '2026-06-20', label: 'CARTE X0374 20/06 AUCHAN 0023M', category: 'Vie quotidienne', amount: -20, isPointed: true, currency: 'EUR' },
        ];

        expect(extractMerchantName(merchantTxs[0]) === 'Leroy Merlin', 'ADEO*LEROY MERLIN doit extraire "Leroy Merlin"');
        expect(extractMerchantName(merchantTxs[2]) === 'Auchan', 'AUCHAN 0023M doit extraire "Auchan"');

        const grouped = aggregateTransactionsByMerchant(merchantTxs, 'amount');
        expect(grouped.length === 2, 'Les 4 opérations doivent être agglomérées en 2 enseignes');
        expect(grouped[0].merchantName === 'Leroy Merlin' && grouped[0].totalAmount === -150 && grouped[0].count === 2, 'Leroy Merlin doit cumuler -150€ sur 2 opérations');
        expect(grouped[0].isMixedCategories === true, 'Leroy Merlin doit détecter les catégories mixtes');
        expect(grouped[1].merchantName === 'Auchan' && grouped[1].totalAmount === -60 && grouped[1].pointedCount === 2, 'Auchan doit cumuler -60€ avec 2 opérations pointées');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'Agglomération des opérations par enseigne (cumuls, moyenne, catégories mixtes)',
        category: 'Agglomération Enseigne',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 6,
      });
    }

    // Test 8.6: Top enseignes & calcul KPI/Graph par catégorie, sous-catégorie (Alimentation) et enseigne
    {
      const tStart = performance.now();
      let passed = true;
      let msg = '';
      try {
        const sample: Transaction[] = [
          { id: 'c1', date: '2026-07-04', label: 'CARTE X0374 04/07 AUCHAN 0023M', category: 'Vie quotidienne', subCategory: 'Alimentation', amount: -50, isPointed: true, currency: 'EUR' },
          { id: 'c2', date: '2026-06-20', label: 'CARTE X0374 20/06 AUCHAN 0023M', category: 'Vie quotidienne', subCategory: 'Alimentation', amount: -30, isPointed: true, currency: 'EUR' },
          { id: 'c3', date: '2026-06-15', label: 'CARTE X0374 15/06 COMPTOIR BOUCHER', category: 'Vie quotidienne', subCategory: 'Alimentation', amount: -20, isPointed: false, currency: 'EUR' },
          { id: 'c4', date: '2026-06-14', label: 'CARTE X0374 14/06 ADEO*LEROY MERLIN', category: 'Vie quotidienne', subCategory: 'Bricolage et jardinage', amount: -100, isPointed: true, currency: 'EUR' },
        ];

        const topPayees = calculateTopPayees(sample, 5);
        expect(topPayees.length === 3, 'calculateTopPayees doit agréger en 3 enseignes distinctes');
        expect(topPayees[0].name === 'Leroy Merlin' && topPayees[0].amount === 100, 'Leroy Merlin doit être #1 avec 100€');
        expect(topPayees[1].name === 'Auchan' && topPayees[1].amount === 80 && topPayees[1].count === 2, 'Auchan doit cumuler 80€ sur 2 achats');

        // Drill-down sur sous-catégorie "Alimentation"
        const alimRes = computeCategoryMerchantAnalytics(sample, 'Vie quotidienne', 'Alimentation', null);
        expect(alimRes.scopedTransactions.length === 3, 'Alimentation doit contenir 3 opérations');
        expect(alimRes.merchantBreakdown.length === 2, 'Alimentation doit compter 2 enseignes (Auchan, Comptoir Boucher)');
        expect(alimRes.kpis.totalSpent === 100, 'Le total dépensé Alimentation doit être 100€');
        expect(alimRes.kpis.distinctMerchantsCount === 2, 'KPI distinctMerchantsCount doit valoir 2 pour Alimentation');
        expect(alimRes.kpis.topMerchant?.name === 'Auchan' && alimRes.kpis.topMerchant?.sharePercent === 80, 'Auchan doit représenter 80% de Alimentation');

        // Drill-down sur enseigne "Auchan" à l'intérieur d'Alimentation
        const auchanAlim = computeCategoryMerchantAnalytics(sample, 'Vie quotidienne', 'Alimentation', 'Auchan');
        expect(auchanAlim.scopedTransactions.length === 2, 'Auchan dans Alimentation doit filtrer 2 opérations');
        expect(auchanAlim.kpis.totalSpent === 80 && auchanAlim.kpis.avgTicket === 40, 'Auchan doit afficher 80€ total et 40€ de panier moyen');
      } catch (e: any) {
        passed = false;
        msg = e.message;
      }
      tests.push({
        name: 'KPIs & graphiques par enseigne pour une catégorie et sous-catégorie (ex: Alimentation)',
        category: 'Enseignes & Catégories',
        passed,
        message: msg,
        durationMs: performance.now() - tStart,
        assertionsCount: 10,
      });
    }

    suites.push({
      suiteName: '8. Colonnes Redimensionnables, État App, Types d\'Opération & Reclassement',
      passed: tests.every(t => t.passed),
      tests,
      totalPassed: tests.filter(t => t.passed).length,
      totalFailed: tests.filter(t => !t.passed).length,
      durationMs: performance.now() - suiteStart,
    });
  }

  return suites;
}
