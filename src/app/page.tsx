'use client';

// Complete Dashboard with Fixed Spending Display + Portfolio Link
import { useState, useEffect } from 'react';
import { 
  Wallet, TrendingUp, TrendingDown, PiggyBank, Loader2, 
  Building, Target, RefreshCw, PieChart, ExternalLink 
} from 'lucide-react';
import Link from 'next/link';
import TransactionForm from '@/components/TransactionForm';
import TransactionList from '@/components/TransactionList';
import ImportInterface from '@/components/ImportInterface';

// Updated interfaces for new schema
interface Account {
  id: string;
  name: string;
  type: string;
  provider: string;
  balance: number;
  currency: string;
  isActive: boolean;
  totalSpent?: number;
}

interface PortfolioAccount {
  id: string;
  provider: string;
  accountType: string;
  accountName: string;
  totalValue: number;
  unrealisedPL: number;
  currency: string;
  positions: any[];
}

interface DashboardData {
  summary: {
    totalCashBalance: number;
    totalPortfolioValue: number;
    totalNetWorth: number;
    totalUnrealisedPL: number;
    monthlySpending: number;
    monthlyTransactions: number;
    spendingAccountTotal: number;
  };
  accounts: Account[];
  portfolioAccounts: PortfolioAccount[];
  spendingAccount: Account | null;
  recentTransactions: any[];
  recentImports: any[];
}

export default function Dashboard() {
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Fetch comprehensive dashboard data
  const fetchDashboardData = async () => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/dashboard');
      if (response.ok) {
        const data = await response.json();
        setDashboardData(data);
      }
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, [refreshTrigger]);

  const handleTransactionAdded = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  const handleImportComplete = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  const handleRefresh = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP',
      minimumFractionDigits: 2
    }).format(amount);
  };

  const getAccountTypeLabel = (type: string) => {
    switch (type) {
      case 'CURRENT_ACCOUNT':
        return 'Current Account';
      case 'SAVINGS_ACCOUNT':
        return 'Savings Account';
      case 'SPENDING_ACCOUNT':
        return 'Spending Account';
      default:
        return type;
    }
  };

  const getPortfolioTypeLabel = (provider: string, accountType: string) => {
    return `${provider} ${accountType}`;
  };

  // Filter out HSBC account for now
  const filteredAccounts = dashboardData?.accounts.filter(
    account => account.provider !== 'HSBC'
  ) || [];

  // Calculate cash balance excluding spending account for clarity
  const cashBalance = filteredAccounts
    .filter(account => account.type !== 'SPENDING_ACCOUNT')
    .reduce((sum, account) => sum + account.balance, 0);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600">Loading your financial overview...</p>
        </div>
      </div>
    );
  }

  if (!dashboardData) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600">Failed to load dashboard data</p>
          <button 
            onClick={handleRefresh}
            className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const { summary, portfolioAccounts, spendingAccount } = dashboardData;

  return (
    <div className="min-h-screen bg-gray-50">
      
      {/* Header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-6">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Personal Finance Tracker</h1>
              <p className="text-gray-600">Spending, Savings, Investments & Crypto</p>
            </div>
            <div className="flex items-center space-x-4">
              <Link
                href="/portfolio"
                className="flex items-center space-x-2 px-4 py-2 text-sm bg-purple-600 text-white rounded-md hover:bg-purple-700 transition-colors"
              >
                <PieChart className="h-4 w-4" />
                <span>Portfolio Tracker</span>
              </Link>
              <button
                onClick={handleRefresh}
                className="flex items-center space-x-2 px-3 py-2 text-sm bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Refresh</span>
              </button>
              <div className="flex items-center space-x-2">
                <Wallet className="h-6 w-6 text-blue-600" />
                <span className="text-sm text-gray-500">
                  {new Date().toLocaleDateString('en-GB', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                  })}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Financial Overview Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          
          {/* Net Worth */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <Target className="h-8 w-8 text-purple-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-500">Total Net Worth</p>
                <p className="text-2xl font-bold text-gray-900">
                  {formatCurrency(cashBalance + summary.totalPortfolioValue)}
                </p>
              </div>
            </div>
          </div>

          {/* Savings Balance (Zopa) */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <PiggyBank className="h-8 w-8 text-blue-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-500">Savings Balance</p>
                <p className="text-2xl font-bold text-gray-900">
                  {formatCurrency(cashBalance)}
                </p>
                <p className="text-xs text-gray-500">Zopa Savings</p>
              </div>
            </div>
          </div>

          {/* Investment Value */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <TrendingUp className="h-8 w-8 text-green-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-500">Investments</p>
                <p className="text-2xl font-bold text-gray-900">
                  {formatCurrency(summary.totalPortfolioValue)}
                </p>
                <p className={`text-sm ${summary.totalUnrealisedPL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {summary.totalUnrealisedPL >= 0 ? '+' : ''}{formatCurrency(summary.totalUnrealisedPL)} P/L
                </p>
              </div>
            </div>
          </div>

          {/* Net Spending - FIXED */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <TrendingDown className="h-8 w-8 text-red-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-500">Net Spending</p>
                <p className="text-2xl font-bold text-red-600">
                  {formatCurrency(spendingAccount?.totalSpent || 0)}
                </p>
                <p className="text-sm text-gray-600">
                  Monthly Spend: {formatCurrency(summary.monthlySpending)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Accounts & Portfolios Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          
          {/* Active Accounts */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
              <Building className="h-5 w-5 mr-2" />
              Active Accounts
            </h2>
            <div className="space-y-3">
              {filteredAccounts.map((account) => (
                <div key={account.id} className="border border-gray-200 rounded-lg p-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-medium text-gray-800">{account.name}</h3>
                      <p className="text-sm text-gray-600">{account.provider}</p>
                      <p className="text-xs text-gray-500 mt-1">
                        {getAccountTypeLabel(account.type)}
                      </p>
                      {account.type === 'SPENDING_ACCOUNT' && (
                        <div className="mt-1">
                          <p className="text-xs text-gray-600">
                            Monthly Net: {formatCurrency(summary.monthlySpending)}
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      {account.type === 'SPENDING_ACCOUNT' ? (
                        <div>
                          <p className="text-lg font-bold text-red-600">
                            {formatCurrency(account.totalSpent || 0)}
                          </p>
                          <p className="text-xs text-gray-500">GBP</p>
                        </div>
                      ) : (
                        <div>
                          <p className="text-lg font-bold text-gray-900">
                            {formatCurrency(account.balance)}
                          </p>
                          <p className="text-xs text-gray-500">{account.currency}</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Investment Portfolios */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
              <TrendingUp className="h-5 w-5 mr-2" />
              Investment Portfolios
            </h2>
            <div className="space-y-3">
              {portfolioAccounts.map((portfolio) => (
                <div key={portfolio.id} className="border border-gray-200 rounded-lg p-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-medium text-gray-800">{portfolio.accountName}</h3>
                      <p className="text-sm text-gray-600">
                        {getPortfolioTypeLabel(portfolio.provider, portfolio.accountType)}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        {portfolio.positions.length} positions
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-gray-900">
                        {formatCurrency(portfolio.totalValue)}
                      </p>
                      <p className={`text-sm ${portfolio.unrealisedPL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {portfolio.unrealisedPL >= 0 ? '+' : ''}{formatCurrency(portfolio.unrealisedPL)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Import Interface */}
        <ImportInterface onImportComplete={handleImportComplete} />

        {/* Transaction Management */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1">
            <TransactionForm onTransactionAdded={handleTransactionAdded} />
          </div>
          <div className="lg:col-span-2">
            <TransactionList refreshTrigger={refreshTrigger} />
          </div>
        </div>
      </div>
    </div>
  );
}