// src/components/SymbolResolverModal.tsx - FIXED API calls
import { useState, useEffect } from 'react';
import { Search, TrendingUp, TrendingDown, Loader2, AlertCircle, Check, Star, Clock } from 'lucide-react';

interface EnrichedSymbolOption {
  symbol: string;
  displaySymbol: string;
  description: string;
  type: string;
  region: string;
  currency: string;
  matchScore: number;
  currentPrice: number | null;
  previousClose?: number;
  change?: number;
  changePercent?: string;
  hasPrice: boolean;
  isRecommended: boolean;
}

interface SymbolResolverModalProps {
  isOpen: boolean;
  position: {
    id: string;
    symbol: string;
    name: string;
    currentPrice: number;
    currency: string;
    preferredSymbol?: string;
  } | null;
  onClose: () => void;
  onSymbolSelected: (symbol: string) => void;
}

const SymbolResolverModal: React.FC<SymbolResolverModalProps> = ({
  isOpen,
  position,
  onClose,
  onSymbolSelected
}) => {
  const [symbolOptions, setSymbolOptions] = useState<EnrichedSymbolOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (isOpen && position?.symbol) {
      searchSymbolOptions();
    }
  }, [isOpen, position?.symbol]);

  const searchSymbolOptions = async () => {
    if (!position) return;
    
    setIsLoading(true);
    setError('');
    setSymbolOptions([]);
    
    try {
      console.log(`🔍 Searching for symbol options: ${position.symbol} (${position.currency})`);
      
      // FIXED: Call the correct Alpha Vantage search endpoint
      const searchResponse = await fetch('/api/alpha-vantage/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: position.symbol,
          currency: position.currency,
          fetchPrices: true  // Get prices for all options
        })
      });

      if (!searchResponse.ok) {
        const errorText = await searchResponse.text();
        throw new Error(`Search failed: ${searchResponse.status} - ${errorText}`);
      }

      const searchData = await searchResponse.json();
      
      if (searchData.error) {
        throw new Error(searchData.error);
      }

      const options = searchData.symbols || [];
      
      if (options.length === 0) {
        setError(`No alternative symbols found for "${position.symbol}"`);
        return;
      }

      console.log(`✅ Found ${options.length} symbol options with prices`);
      
      setSymbolOptions(options);
      setSelectedSymbol(position.preferredSymbol || position.symbol);

    } catch (error) {
      console.error('Symbol search error:', error);
      setError(error instanceof Error ? error.message : 'Failed to search symbols');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveSelection = async () => {
    if (!selectedSymbol || !position) return;
    
    try {
      console.log(`💾 Saving symbol preference: ${position.symbol} → ${selectedSymbol}`);

      const response = await fetch(`/api/positions/${position.id}/preferred-symbol`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          preferredSymbol: selectedSymbol === position.symbol ? null : selectedSymbol 
        })
      });

      if (response.ok) {
        console.log(`✅ Symbol preference saved successfully`);
        onSymbolSelected(selectedSymbol);
        onClose();
      } else {
        const data = await response.json();
        setError(data.error || 'Failed to save symbol preference');
      }
    } catch (error) {
      console.error('Save error:', error);
      setError('Failed to save preference');
    }
  };

  const formatCurrency = (amount: number | null, currency: string = 'USD') => {
    if (amount === null || amount === 0) return 'No price';
    
    const symbols: Record<string, string> = {
      'GBP': '£',
      'GBX': 'p',
      'USD': '$',
      'EUR': '€',
      'CAD': 'C$'
    };
    
    const symbol = symbols[currency] || currency;
    
    return new Intl.NumberFormat('en-GB', {
      style: 'decimal',
      minimumFractionDigits: 2,
      maximumFractionDigits: currency === 'GBX' ? 0 : 4
    }).format(amount).replace(/^/, symbol);
  };

  const getExchangeDisplayName = (region: string, symbol: string) => {
    const exchanges: Record<string, string> = {
      'United States': 'US (NASDAQ/NYSE)',
      'United Kingdom': 'London (LSE)',
      'Amsterdam': 'Amsterdam (AEX)',
      'XETRA': 'Frankfurt (XETRA)',
      'Toronto': 'Toronto (TSX)',
      'Paris': 'Paris (EPA)'
    };
    
    return exchanges[region] || region;
  };

  if (!isOpen || !position) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-5xl w-full max-h-[90vh] overflow-hidden mx-4">
        
        {/* Header */}
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-gray-900 flex items-center">
                <Search className="h-6 w-6 mr-2 text-blue-600" />
                Resolve Symbol: {position.symbol}
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                Current: {formatCurrency(position.currentPrice, position.currency)} • Choose the correct exchange
              </p>
            </div>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 text-2xl font-bold"
            >
              ×
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[60vh]">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-3" />
              <span className="text-gray-600">Searching Alpha Vantage for symbol options...</span>
            </div>
          ) : error ? (
            <div className="text-center py-12">
              <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
              <p className="text-red-600 font-medium">{error}</p>
              <button
                onClick={() => searchSymbolOptions()}
                className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
              >
                Retry Search
              </button>
            </div>
          ) : symbolOptions.length === 0 ? (
            <div className="text-center py-12">
              <AlertCircle className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600 font-medium">No symbols found</p>
              <p className="text-sm text-gray-500 mt-2">
                Alpha Vantage couldn't find any matches for "{position.symbol}"
              </p>
              <button
                onClick={() => searchSymbolOptions()}
                className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
              >
                Try Again
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-gray-600 mb-4">
                Found {symbolOptions.length} options for "{position.symbol}". Select the correct exchange:
              </p>
              
              {symbolOptions.map((option) => (
                <div
                  key={option.symbol}
                  className={`border rounded-lg p-4 cursor-pointer transition-all ${
                    selectedSymbol === option.symbol
                      ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200'
                      : option.isRecommended
                        ? 'border-green-300 bg-green-50 hover:border-green-400'
                        : option.hasPrice
                          ? 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                          : 'border-gray-200 bg-gray-50 opacity-60'
                  }`}
                  onClick={() => option.hasPrice && setSelectedSymbol(option.symbol)}
                >
                  <div className="flex items-center justify-between">
                    
                    {/* Left: Symbol Info */}
                    <div className="flex-1">
                      <div className="flex items-center space-x-3">
                        <input
                          type="radio"
                          checked={selectedSymbol === option.symbol}
                          onChange={() => setSelectedSymbol(option.symbol)}
                          className="text-blue-600"
                          disabled={!option.hasPrice}
                        />
                        
                        <div className="flex-1">
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-lg text-gray-900">
                              {option.displaySymbol}
                            </span>
                            
                            {option.isRecommended && (
                              <Star className="h-4 w-4 text-yellow-500 fill-current" />
                            )}
                            
                            {selectedSymbol === option.symbol && (
                              <Check className="h-4 w-4 text-blue-600" />
                            )}
                            
                            {!option.hasPrice && (
                              <span className="text-xs bg-red-100 text-red-800 px-2 py-1 rounded">
                                No price data
                              </span>
                            )}
                          </div>
                          
                          <p className="text-sm text-gray-600 mt-1 line-clamp-2">
                            {option.description}
                          </p>
                          
                          <div className="flex items-center space-x-4 mt-2 text-xs">
                            <span className={`px-2 py-1 rounded font-medium ${
                              option.isRecommended 
                                ? 'bg-green-100 text-green-800' 
                                : 'bg-gray-100 text-gray-700'
                            }`}>
                              {getExchangeDisplayName(option.region, option.symbol)}
                            </span>
                            
                            <span className="text-gray-500">
                              {option.type}
                            </span>
                            
                            <span className="text-gray-500">
                              Match: {(option.matchScore * 100).toFixed(0)}%
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Right: Price Info */}
                    <div className="text-right ml-4 min-w-[120px]">
                      {option.hasPrice && option.currentPrice !== null ? (
                        <>
                          <div className="text-xl font-bold text-gray-900">
                            {formatCurrency(option.currentPrice, option.currency)}
                          </div>
                          
                          {option.change !== undefined && option.change !== 0 && (
                            <div className={`flex items-center justify-end text-sm mt-1 ${
                              option.change >= 0 ? 'text-green-600' : 'text-red-600'
                            }`}>
                              {option.change >= 0 ? (
                                <TrendingUp className="h-3 w-3 mr-1" />
                              ) : (
                                <TrendingDown className="h-3 w-3 mr-1" />
                              )}
                              <span>
                                {option.change >= 0 ? '+' : ''}{option.change.toFixed(2)} 
                                ({option.changePercent})
                              </span>
                            </div>
                          )}
                          
                          {option.previousClose && option.previousClose > 0 && (
                            <div className="text-xs text-gray-500 mt-1">
                              Prev: {formatCurrency(option.previousClose, option.currency)}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-lg font-medium text-gray-400">
                          No price
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-gray-200">
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-600">
              {position.preferredSymbol && (
                <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-xs">
                  Currently using: {position.preferredSymbol}
                </span>
              )}
              {symbolOptions.filter(s => s.hasPrice).length > 0 && (
                <span className="ml-2 text-green-600 text-xs">
                  ✅ {symbolOptions.filter(s => s.hasPrice).length} option(s) with live prices
                </span>
              )}
            </div>
            
            <div className="flex space-x-3">
              <button
                onClick={onClose}
                className="px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveSelection}
                disabled={!selectedSymbol || isLoading || !symbolOptions.find(s => s.symbol === selectedSymbol)?.hasPrice}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Save Selection
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SymbolResolverModal;