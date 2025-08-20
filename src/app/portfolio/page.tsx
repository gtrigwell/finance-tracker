// src/app/portfolio/page.tsx
'use client';

import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, TrendingDown, PieChart, BarChart3, 
  Loader2, RefreshCw, Eye, EyeOff, AlertCircle,
  Building, Target, Percent, ArrowLeft, CheckCircle, Search
} from 'lucide-react';
import Link from 'next/link';
import SymbolResolverModal from '@/components/SymbolResolverModal';

// UPDATED TypeScript interfaces to match new schema
interface InvestmentPosition {
  id: string;
  symbol: string;
  name: string | null;
  isin: string | null;
  quantity: number;
  avgPrice: number;
  currentPrice: number;
  currentValue: number;
  unrealisedPL: number;
  currency: string;
  
  // NEW FIELDS - Add these to match your updated schema
  buyExchangeRate?: number;
  currentExchangeRate?: number;
  preferredSymbol?: string; // NEW: for symbol resolution
  
  createdAt: string;
  lastUpdated: string;
}

interface PortfolioAccount {
  id: string;
  provider: string;
  accountType: string;
  accountName: string;
  totalValue: number;
  unrealisedPL: number;
  currency: string;
  isActive: boolean;
  createdAt: string;
  lastUpdated: string;
  positions: InvestmentPosition[];
}

interface PortfolioSummary {
  totalPortfolioValue: number;
  totalUnrealisedPL: number;
  totalPositions: number;
  topPerformer?: InvestmentPosition;
  worstPerformer?: InvestmentPosition;
  dailyChange: number;
  dailyChangePercent: number;
}

const PortfolioTracker: React.FC = () => {
  const [portfolios, setPortfolios] = useState<PortfolioAccount[]>([]);
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdatingPrices, setIsUpdatingPrices] = useState(false);
  const [priceUpdateResult, setPriceUpdateResult] = useState<any>(null);
  const [showValues, setShowValues] = useState(true);
  const [selectedPortfolio, setSelectedPortfolio] = useState<string>('summary');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // NEW: Context menu and symbol resolution states
  const [contextMenu, setContextMenu] = useState<{ 
    show: boolean; 
    x: number; 
    y: number; 
    position: InvestmentPosition | null 
  }>({ show: false, x: 0, y: 0, position: null });

  const [symbolModal, setSymbolModal] = useState<{
    isOpen: boolean;
    position: InvestmentPosition | null;
  }>({ isOpen: false, position: null });

  // Fetch portfolio data
  const fetchPortfolioData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/portfolios');
      if (response.ok) {
        const data = await response.json();
        console.log('Portfolio data loaded:', data);
        setPortfolios(data.portfolios || []);
        setSummary(data.summary || null);
      } else {
        const errorData = await response.json();
        setError(`Failed to fetch portfolio data: ${errorData.error || response.status}`);
        console.error('API Error:', errorData);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      setError(`Network error: ${errorMessage}`);
      console.error('Network error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPortfolioData();
  }, [refreshTrigger]);

  // NEW: Context menu handlers
  const handleRightClick = (e: React.MouseEvent, position: InvestmentPosition) => {
    e.preventDefault();
    setContextMenu({
      show: true,
      x: e.clientX,
      y: e.clientY,
      position
    });
  };

  const handleCloseContextMenu = () => {
    setContextMenu({ show: false, x: 0, y: 0, position: null });
  };

  const handleResolveSymbol = (position: InvestmentPosition) => {
    setSymbolModal({ isOpen: true, position });
    handleCloseContextMenu();
  };

  const handleSymbolSelected = (symbol: string) => {
    console.log(`Symbol updated to: ${symbol}`);
    setSymbolModal({ isOpen: false, position: null });
    // Refresh the data
    handleRefresh();
  };

  // NEW: Click outside handler for context menu
  useEffect(() => {
    const handleClickOutside = () => {
      if (contextMenu.show) {
        handleCloseContextMenu();
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [contextMenu.show]);

  const handleRefresh = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  const handleUpdatePrices = async () => {
    setIsUpdatingPrices(true);
    setPriceUpdateResult(null);
    
    try {
      const positions = getFilteredPositions();
      const symbols = [...new Set(positions.map(p => p.symbol))];
      
      if (symbols.length === 0) {
        setPriceUpdateResult({ error: 'No positions to update' });
        return;
      }

      console.log('Updating prices for:', symbols);

      const response = await fetch('/api/alpha-vantage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          symbols,
          portfolioId: selectedPortfolio !== 'all' && selectedPortfolio !== 'summary' ? selectedPortfolio : null
        })
      });

      const result = await response.json();
      setPriceUpdateResult(result);

      if (result.success) {
        setRefreshTrigger(prev => prev + 1);
      }

    } catch (error) {
      console.error('Error updating prices:', error);
      setPriceUpdateResult({ error: 'Failed to update prices' });
    } finally {
      setIsUpdatingPrices(false);
    }
  };

  // UPDATED: Enhanced formatCurrency function to handle multiple currencies
  const formatCurrency = (amount: number, currency: string = 'GBP') => {
    if (!showValues) return '****';
    
    const symbols: Record<string, string> = {
      'GBP': '£',
      'USD': '$',
      'EUR': '€',
      'CAD': 'C$'
    };
    
    const symbol = symbols[currency] || currency;
    
    return new Intl.NumberFormat('en-GB', {
      style: 'decimal',
      minimumFractionDigits: 2,
      maximumFractionDigits: currency === 'USD' || currency === 'EUR' ? 2 : 4
    }).format(amount).replace(/^/, symbol);
  };

  const formatPercent = (value: number) => {
    if (!showValues) return '**%';
    return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
  };

  const getFilteredPositions = () => {
    if (selectedPortfolio === 'all') {
      return portfolios.flatMap(p => p.positions || []);
    }
    if (selectedPortfolio === 'summary') {
      return [];
    }
    const portfolio = portfolios.find(p => p.id === selectedPortfolio);
    return portfolio?.positions || [];
  };

  const getPerformanceColor = (value: number) => {
    if (value > 0) return 'text-green-600';
    if (value < 0) return 'text-red-600';
    return 'text-gray-600';
  };

  const getPerformanceBg = (value: number) => {
    if (value > 0) return 'bg-green-50 border-green-200';
    if (value < 0) return 'bg-red-50 border-red-200';
    return 'bg-gray-50 border-gray-200';
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600">Loading portfolio data...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
          <p className="text-red-600 mb-4">{error}</p>
          <button 
            onClick={handleRefresh}
            className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const filteredPositions = getFilteredPositions();

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      
      {/* Header */}
      <div className="max-w-7xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm border p-6 mb-6">
          <div className="flex justify-between items-center">
            <div className="flex items-center">
              <Link 
                href="/"
                className="mr-4 p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-md transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <div>
                <h1 className="text-2xl font-bold text-gray-900 flex items-center">
                  <PieChart className="h-7 w-7 text-blue-600 mr-3" />
                  Portfolio Tracker
                </h1>
                <p className="text-gray-600 mt-1">Monitor your investment performance and positions</p>
              </div>
            </div>
            <div className="flex items-center space-x-3">
              <button
                onClick={handleUpdatePrices}
                disabled={isUpdatingPrices}
                className="flex items-center space-x-2 px-4 py-2 text-sm bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUpdatingPrices ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Updating Prices...</span>
                  </>
                ) : (
                  <>
                    <TrendingUp className="h-4 w-4" />
                    <span>Update Prices</span>
                  </>
                )}
              </button>
              <button
                onClick={() => setShowValues(!showValues)}
                className="flex items-center space-x-2 px-3 py-2 text-sm bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200"
              >
                {showValues ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                <span>{showValues ? 'Hide' : 'Show'} Values</span>
              </button>
              <button
                onClick={handleRefresh}
                className="flex items-center space-x-2 px-3 py-2 text-sm bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>

        {/* Summary Cards */}
        {summary && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
            
            {/* Total Portfolio Value */}
            <div className="bg-white rounded-lg shadow-sm border p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <Target className="h-8 w-8 text-blue-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-500">Total Portfolio Value</p>
                  <p className="text-2xl font-bold text-gray-900">
                    {formatCurrency(summary.totalPortfolioValue)}
                  </p>
                </div>
              </div>
            </div>

            {/* Unrealised P/L */}
            <div className="bg-white rounded-lg shadow-sm border p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  {summary.totalUnrealisedPL >= 0 ? (
                    <TrendingUp className="h-8 w-8 text-green-600" />
                  ) : (
                    <TrendingDown className="h-8 w-8 text-red-600" />
                  )}
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-500">Unrealised P/L</p>
                  <p className={`text-2xl font-bold ${getPerformanceColor(summary.totalUnrealisedPL)}`}>
                    {summary.totalUnrealisedPL >= 0 ? '+' : ''}{formatCurrency(summary.totalUnrealisedPL)}
                  </p>
                </div>
              </div>
            </div>

            {/* Total Positions */}
            <div className="bg-white rounded-lg shadow-sm border p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <BarChart3 className="h-8 w-8 text-purple-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-500">Total Positions</p>
                  <p className="text-2xl font-bold text-gray-900">
                    {summary.totalPositions}
                  </p>
                  <p className="text-xs text-gray-500">Across {portfolios.length} accounts</p>
                </div>
              </div>
            </div>

            {/* Daily Change */}
            <div className="bg-white rounded-lg shadow-sm border p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <Percent className="h-8 w-8 text-indigo-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-500">Daily Change</p>
                  <p className={`text-2xl font-bold ${getPerformanceColor(summary.dailyChange)}`}>
                    {formatPercent(summary.dailyChangePercent)}
                  </p>
                  <p className={`text-sm ${getPerformanceColor(summary.dailyChange)}`}>
                    {summary.dailyChange >= 0 ? '+' : ''}{formatCurrency(summary.dailyChange)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Price Update Result */}
        {priceUpdateResult && (
          <div className={`mb-6 p-4 rounded-lg ${
            priceUpdateResult.success ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'
          }`}>
            <div className="flex items-center">
              {priceUpdateResult.success ? (
                <CheckCircle className="h-5 w-5 mr-2" />
              ) : (
                <AlertCircle className="h-5 w-5 mr-2" />
              )}
              <span className="font-medium">
                {priceUpdateResult.success ? 
                  `✅ ${priceUpdateResult.message}` : 
                  `❌ ${priceUpdateResult.error}`
                }
              </span>
            </div>
            {priceUpdateResult.results && (
              <div className="mt-2 text-sm">
                <p>Updated: {priceUpdateResult.updated} symbols</p>
                {priceUpdateResult.preferredUsed > 0 && (
                  <p>Preferred symbols used: {priceUpdateResult.preferredUsed}</p>
                )}
                {priceUpdateResult.errors > 0 && (
                  <p>Errors: {priceUpdateResult.errors} symbols</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Portfolio Filter */}
        <div className="bg-white rounded-lg shadow-sm border p-6 mb-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-800">Portfolio Accounts</h2>
            <select
              value={selectedPortfolio}
              onChange={(e) => setSelectedPortfolio(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-900 font-medium"
            >
              <option value="summary" className="text-gray-900 font-medium">📊 Portfolio Summary</option>
              <option value="all" className="text-gray-900 font-medium">🔍 All Positions</option>
              <optgroup label="Individual Portfolios">
                {portfolios.map((portfolio) => (
                  <option key={portfolio.id} value={portfolio.id} className="text-gray-900">
                    {portfolio.accountName} ({portfolio.provider})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Portfolio Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
            {portfolios.map((portfolio) => (
              <div
                key={portfolio.id}
                className={`border rounded-lg p-4 cursor-pointer transition-all ${
                  selectedPortfolio === portfolio.id
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-gray-300'
                } ${getPerformanceBg(portfolio.unrealisedPL)}`}
                onClick={() => setSelectedPortfolio(portfolio.id)}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center">
                    <Building className="h-5 w-5 text-gray-600 mr-2" />
                    <h3 className="font-medium text-gray-800">{portfolio.accountName}</h3>
                  </div>
                  {portfolio.isActive && (
                    <span className="text-xs bg-green-100 text-green-800 px-2 py-1 rounded-full">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-600 mb-3">
                  {portfolio.provider} • {portfolio.accountType}
                </p>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Value:</span>
                    <span className="font-bold text-gray-900 text-lg">
                      {formatCurrency(portfolio.totalValue, portfolio.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">P/L:</span>
                    <span className={`font-bold text-lg ${getPerformanceColor(portfolio.unrealisedPL)}`}>
                      {portfolio.unrealisedPL >= 0 ? '+' : ''}
                      {formatCurrency(portfolio.unrealisedPL, portfolio.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-500">Positions:</span>
                    <span className="text-sm font-medium">
                      {portfolio.positions?.length || 0}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-500">Last Updated:</span>
                    <span className="text-xs text-gray-400">
                      {new Date(portfolio.lastUpdated).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
                {/* Conditional Content Based on Selection */}
        {selectedPortfolio === 'summary' ? (
          /* Portfolio Summary Analytics */
          <div className="bg-white rounded-lg shadow-sm border p-6">
            <h2 className="text-lg font-semibold text-gray-800 mb-6">Portfolio Analytics</h2>
            
            {/* Portfolio Performance Overview */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg p-4">
                <h3 className="font-medium text-gray-800 mb-3">Portfolio Allocation</h3>
                <div className="space-y-2">
                  {portfolios.map((portfolio) => {
                    const percentage = summary?.totalPortfolioValue ? (portfolio.totalValue / summary.totalPortfolioValue) * 100 : 0;
                    return (
                      <div key={portfolio.id} className="flex justify-between items-center">
                        <span className="text-sm text-gray-700">{portfolio.accountName}</span>
                        <div className="flex items-center space-x-2">
                          <span className="text-sm font-medium text-gray-900">{percentage.toFixed(1)}%</span>
                          <span className="text-sm text-gray-600">{formatCurrency(portfolio.totalValue)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              
              <div className="bg-gradient-to-r from-green-50 to-emerald-50 rounded-lg p-4">
                <h3 className="font-medium text-gray-800 mb-3">Performance Summary</h3>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-700">Total Positions</span>
                    <span className="text-sm font-medium text-gray-900">{summary?.totalPositions || 0}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-700">Active Portfolios</span>
                    <span className="text-sm font-medium text-gray-900">{portfolios.length}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-700">Avg. Position Size</span>
                    <span className="text-sm font-medium text-gray-900">
                      {summary?.totalPositions ? formatCurrency(summary.totalPortfolioValue / summary.totalPositions) : '£0.00'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            
            {/* Top Holdings Across All Portfolios */}
            <div className="mb-6">
              <h3 className="font-medium text-gray-800 mb-3">Top Holdings (All Portfolios)</h3>
              <div className="space-y-2">
                {portfolios.flatMap(p => p.positions || [])
                  .sort((a, b) => b.currentValue - a.currentValue)
                  .slice(0, 5)
                  .map((position, index) => (
                    <div key={`${position.id}-${index}`} className="flex justify-between items-center py-2 border-b border-gray-100 last:border-b-0">
                      <div className="flex items-center space-x-3">
                        <span className="text-sm font-medium text-gray-900">#{index + 1}</span>
                        <div>
                          <span className="font-medium text-gray-900">{position.symbol}</span>
                          <p className="text-xs text-gray-600">{position.name}</p>
                          <p className="text-xs text-gray-500">{position.currency}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="font-medium text-gray-900">{formatCurrency(position.currentValue, position.currency)}</span>
                        <p className="text-xs text-gray-600">{position.quantity.toFixed(2)} shares</p>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
            
            {/* Quick Actions */}
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => setSelectedPortfolio('all')}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors text-sm"
              >
                View All Positions
              </button>
              {portfolios.map((portfolio) => (
                <button
                  key={portfolio.id}
                  onClick={() => setSelectedPortfolio(portfolio.id)}
                  className="px-4 py-2 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 transition-colors text-sm"
                >
                  {portfolio.accountName}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* UPDATED: Positions Table with Right-Click Support */
          <div className="bg-white rounded-lg shadow-sm border p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-800">
                Investment Positions
                {selectedPortfolio !== 'all' && selectedPortfolio !== 'summary' && (
                  <span className="text-sm font-normal text-gray-600 ml-2">
                    ({portfolios.find(p => p.id === selectedPortfolio)?.accountName})
                  </span>
                )}
              </h2>
              <span className="text-sm text-gray-600">
                {filteredPositions.length} positions • Right-click to resolve symbols
              </span>
            </div>

            {filteredPositions.length === 0 ? (
              <div className="text-center py-8">
                <AlertCircle className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-600">No positions found</p>
                <p className="text-sm text-gray-500 mt-1">
                  {selectedPortfolio === 'all' ? 
                    'Import your portfolio data to see positions here' :
                    'This portfolio has no positions'
                  }
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-200 text-left">
                      <th className="pb-3 text-sm font-medium text-gray-600">Symbol</th>
                      <th className="pb-3 text-sm font-medium text-gray-600">Name</th>
                      <th className="pb-3 text-sm font-medium text-gray-600 text-right">Quantity</th>
                      <th className="pb-3 text-sm font-medium text-gray-600 text-right">Avg Price</th>
                      <th className="pb-3 text-sm font-medium text-gray-600 text-right">Current Price</th>
                      <th className="pb-3 text-sm font-medium text-gray-600 text-right">Value</th>
                      <th className="pb-3 text-sm font-medium text-gray-600 text-right">P/L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredPositions.map((position) => {
                      const plPercent = position.avgPrice > 0 
                        ? ((position.currentPrice - position.avgPrice) / position.avgPrice) * 100 
                        : 0;
                      
                      // Convert to GBP for comparison (optional display)
                      const exchangeRate = position.buyExchangeRate || position.currentExchangeRate || 1;
                      const avgPriceGBP = position.currency === 'GBP' ? position.avgPrice : position.avgPrice / exchangeRate;
                      const currentPriceGBP = position.currency === 'GBP' ? position.currentPrice : position.currentPrice / exchangeRate;
                      const valueGBP = position.currency === 'GBP' ? position.currentValue : position.currentValue / exchangeRate;
                      const plGBP = position.currency === 'GBP' ? position.unrealisedPL : position.unrealisedPL / exchangeRate;
                      
                      return (
                        <tr 
                          key={position.id} 
                          className="hover:bg-gray-50 cursor-context-menu"
                          onContextMenu={(e) => handleRightClick(e, position)}
                        >
                          <td className="py-3">
                            <div>
                              <div className="flex items-center space-x-1">
                                <span className="font-medium text-gray-900">{position.symbol}</span>
                                {position.preferredSymbol && (
                                  <span className="text-xs bg-blue-100 text-blue-800 px-1 rounded">
                                    →{position.preferredSymbol}
                                  </span>
                                )}
                              </div>
                              {position.isin && (
                                <div className="text-xs text-gray-500">{position.isin}</div>
                              )}
                              <div className="text-xs text-blue-600 font-medium">{position.currency}</div>
                            </div>
                          </td>
                          <td className="py-3">
                            <span className="text-sm text-gray-800">{position.name || 'N/A'}</span>
                          </td>
                          <td className="py-3 text-right">
                            <span className="text-sm text-gray-900 font-medium">
                              {position.quantity.toFixed(4)}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            <div>
                              <span className="text-sm text-gray-900 font-medium">
                                {formatCurrency(position.avgPrice, position.currency)}
                              </span>
                              {position.currency !== 'GBP' && (
                                <div className="text-xs text-gray-500">
                                  ≈ {formatCurrency(avgPriceGBP, 'GBP')}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 text-right">
                            <div>
                              <span className="text-sm text-gray-900 font-medium">
                                {formatCurrency(position.currentPrice, position.currency)}
                              </span>
                              {position.currency !== 'GBP' && (
                                <div className="text-xs text-gray-500">
                                  ≈ {formatCurrency(currentPriceGBP, 'GBP')}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 text-right">
                            <div>
                              <span className="font-bold text-gray-900 text-lg">
                                {formatCurrency(position.currentValue, position.currency)}
                              </span>
                              {position.currency !== 'GBP' && (
                                <div className="text-sm text-gray-600">
                                  ≈ {formatCurrency(valueGBP, 'GBP')}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 text-right">
                            <div className={`${getPerformanceColor(position.unrealisedPL)}`}>
                              <div className="font-bold text-lg">
                                {position.unrealisedPL >= 0 ? '+' : ''}
                                {formatCurrency(position.unrealisedPL, position.currency)}
                              </div>
                              <div className="text-sm">
                                {formatPercent(plPercent)}
                              </div>
                              {position.currency !== 'GBP' && (
                                <div className="text-xs">
                                  ≈ {position.unrealisedPL >= 0 ? '+' : ''}{formatCurrency(plGBP, 'GBP')}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* NEW: Context Menu */}
        {contextMenu.show && (
          <div 
            className="fixed bg-white border border-gray-300 rounded-md shadow-lg py-1 z-50"
            style={{ 
              left: contextMenu.x, 
              top: contextMenu.y,
              minWidth: '180px'
            }}
          >
            <button
              onClick={() => contextMenu.position && handleResolveSymbol(contextMenu.position)}
              className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 flex items-center"
            >
              <Search className="h-4 w-4 mr-2" />
              Resolve Symbol
            </button>
            <div className="border-t border-gray-100 my-1"></div>
            <div className="px-4 py-2 text-xs text-gray-500">
              Right-click to fix wrong exchanges
            </div>
          </div>
        )}

        {/* Debug Info */}
        <div className="mt-6 bg-gray-100 rounded-lg p-4">
          <h3 className="text-sm font-medium text-gray-700 mb-2">Debug Information</h3>
          <div className="text-xs text-gray-600 space-y-1">
            <p>• Total Portfolios: {portfolios.length}</p>
            <p>• Total Positions: {portfolios.reduce((sum, p) => sum + (p.positions?.length || 0), 0)}</p>
            <p>• Selected Portfolio: {selectedPortfolio}</p>
            <p>• API Status: {error ? 'Error' : 'Connected'}</p>
            <p>• Last Refresh: {new Date().toLocaleString()}</p>
            <p>• Native Currency Support: {filteredPositions.some(p => p.currency !== 'GBP') ? 'Active' : 'GBP Only'}</p>
            <p>• Preferred Symbols: {filteredPositions.filter(p => p.preferredSymbol).length} configured</p>
          </div>
        </div>
      </div>

      {/* NEW: Symbol Resolution Modal */}
      <SymbolResolverModal
        isOpen={symbolModal.isOpen}
        position={symbolModal.position ? {
          id: symbolModal.position.id,
          symbol: symbolModal.position.symbol,
          name: symbolModal.position.name || '',
          currentPrice: symbolModal.position.currentPrice,
          currency: symbolModal.position.currency,
          preferredSymbol: symbolModal.position.preferredSymbol
        } : null}
        onClose={() => setSymbolModal({ isOpen: false, position: null })}
        onSymbolSelected={handleSymbolSelected}
      />
    </div>
  );
};

export default PortfolioTracker;