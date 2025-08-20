// src/app/api/alpha-vantage/search/route.ts
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

const ALPHA_VANTAGE_API_KEY = process.env.ALPHA_VANTAGE_API_KEY;
const ALPHA_VANTAGE_BASE_URL = 'https://www.alphavantage.co/query';

interface EnrichedSymbolOption {
  symbol: string;
  displaySymbol: string;
  description: string;
  type: string;
  region: string;
  currency: string;
  matchScore: number;
  
  // Price data
  currentPrice: number | null;
  previousClose?: number;
  change?: number;
  changePercent?: string;
  
  // Status
  hasPrice: boolean;
  isRecommended: boolean;
}

export async function POST(request: NextRequest) {
  try {
    const { query, currency, fetchPrices = true, symbols } = await request.json();
    
    console.log(`🔍 Searching for: "${query}" (preferred currency: ${currency})`);

    let symbolOptions: EnrichedSymbolOption[] = [];

    // If specific symbols provided, use those; otherwise search
    if (symbols && Array.isArray(symbols)) {
      console.log(`📋 Using provided symbols: ${symbols.join(', ')}`);
      
      // Convert provided symbols to the expected format
      symbolOptions = symbols.map((symbol: string) => ({
        symbol,
        displaySymbol: symbol,
        description: `${symbol} - Manual lookup`,
        type: 'Unknown',
        region: getRegionFromSymbol(symbol),
        currency: getCurrencyFromSymbol(symbol),
        matchScore: 1.0,
        currentPrice: null,
        hasPrice: false,
        isRecommended: false
      }));
      
    } else {
      // 1. Search Alpha Vantage for symbol variants
      const searchResponse = await fetch(
        `${ALPHA_VANTAGE_BASE_URL}?function=SYMBOL_SEARCH&keywords=${encodeURIComponent(query)}&apikey=${ALPHA_VANTAGE_API_KEY}`
      );

      if (!searchResponse.ok) {
        throw new Error(`Search API request failed: ${searchResponse.status}`);
      }

      const searchData = await searchResponse.json();
      
      if (searchData.Error || searchData['Error Message']) {
        throw new Error(searchData.Error || searchData['Error Message']);
      }

      const rawResults = searchData.bestMatches || [];
      
      if (rawResults.length === 0) {
        return NextResponse.json({
          symbols: [],
          message: `No symbols found for "${query}"`
        });
      }

      // 2. Transform and filter results
      symbolOptions = rawResults.map((result: any) => ({
        symbol: result['1. symbol'],
        displaySymbol: result['1. symbol'],
        description: result['2. name'],
        type: result['3. type'],
        region: result['4. region'],
        currency: result['8. currency'],
        matchScore: parseFloat(result['9. matchScore']),
        currentPrice: null,
        hasPrice: false,
        isRecommended: false
      }));

      // 3. Sort by currency preference and match score
      symbolOptions.sort((a, b) => {
        // Prioritize currency matches
        if (currency) {
          const aCurrencyMatch = isCurrencyMatch(a.currency, currency);
          const bCurrencyMatch = isCurrencyMatch(b.currency, currency);
          
          if (aCurrencyMatch && !bCurrencyMatch) return -1;
          if (bCurrencyMatch && !aCurrencyMatch) return 1;
        }
        
        // Then by match score
        return b.matchScore - a.matchScore;
      });
    }

    // 4. Fetch prices for each option (if requested)
    if (fetchPrices && symbolOptions.length > 0) {
      console.log(`📈 Fetching prices for ${symbolOptions.length} symbols...`);
      
      for (let i = 0; i < symbolOptions.length; i++) {
        const option = symbolOptions[i];
        
        try {
          // Rate limiting: 5 calls per minute
          if (i > 0) {
            console.log(`⏱️ Rate limiting: waiting 12 seconds...`);
            await new Promise(resolve => setTimeout(resolve, 12000));
          }

          console.log(`📊 Getting price for ${option.symbol}... (${i + 1}/${symbolOptions.length})`);

          const priceResponse = await fetch(
            `${ALPHA_VANTAGE_BASE_URL}?function=GLOBAL_QUOTE&symbol=${option.symbol}&apikey=${ALPHA_VANTAGE_API_KEY}`
          );

          if (priceResponse.ok) {
            const priceData = await priceResponse.json();
            const quote = priceData['Global Quote'];

            if (quote && quote['05. price']) {
              option.currentPrice = parseFloat(quote['05. price']);
              option.previousClose = parseFloat(quote['08. previous close']);
              option.change = parseFloat(quote['09. change']);
              option.changePercent = quote['10. change percent'];
              option.hasPrice = true;

              console.log(`✅ ${option.symbol}: ${option.currentPrice} ${option.currency}`);
            } else {
              console.log(`❌ ${option.symbol}: No price data`);
            }
          }

        } catch (error) {
          console.error(`❌ Error getting price for ${option.symbol}:`, error);
        }
      }
    }

    // 5. Mark recommended options
    symbolOptions.forEach(option => {
      if (currency && isCurrencyMatch(option.currency, currency) && option.hasPrice) {
        option.isRecommended = true;
      }
    });

    // 6. Sort final results (recommended + price availability + match score)
    symbolOptions.sort((a, b) => {
      if (a.isRecommended && !b.isRecommended) return -1;
      if (b.isRecommended && !a.isRecommended) return 1;
      if (a.hasPrice && !b.hasPrice) return -1;
      if (b.hasPrice && !a.hasPrice) return 1;
      return b.matchScore - a.matchScore;
    });

    console.log(`✅ Search completed: ${symbolOptions.length} options, ${symbolOptions.filter(s => s.hasPrice).length} with prices`);

    return NextResponse.json({
      symbols: symbolOptions,
      stats: {
        total: symbolOptions.length,
        withPrices: symbolOptions.filter(s => s.hasPrice).length,
        recommended: symbolOptions.filter(s => s.isRecommended).length,
        searchQuery: query,
        preferredCurrency: currency
      }
    });

  } catch (error) {
    console.error('❌ Symbol search error:', error);
    return NextResponse.json({
      error: 'Failed to search symbols',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}

// Helper: Get region from symbol suffix
function getRegionFromSymbol(symbol: string): string {
  if (symbol.endsWith('.LON') || symbol.endsWith('.L')) return 'United Kingdom';
  if (symbol.endsWith('.PA')) return 'Paris';
  if (symbol.endsWith('.DEX') || symbol.endsWith('.DE')) return 'XETRA';
  if (symbol.endsWith('.TRT') || symbol.endsWith('.TO')) return 'Toronto';
  if (symbol.endsWith('.AMS')) return 'Amsterdam';
  return 'United States';
}

// Helper: Get currency from symbol suffix  
function getCurrencyFromSymbol(symbol: string): string {
  if (symbol.endsWith('.LON') || symbol.endsWith('.L')) return 'GBP';
  if (symbol.endsWith('.PA') || symbol.endsWith('.DEX')) return 'EUR';
  if (symbol.endsWith('.TRT') || symbol.endsWith('.TO')) return 'CAD';
  if (symbol.endsWith('.AMS')) return 'EUR';
  return 'USD';
}

// Helper: Check if currencies match (including GBP/GBX compatibility)
function isCurrencyMatch(apiCurrency: string, targetCurrency: string): boolean {
  if (apiCurrency === targetCurrency) return true;
  
  // Handle GBP/GBX compatibility
  const gbpVariants = ['GBP', 'GBX'];
  if (gbpVariants.includes(apiCurrency) && gbpVariants.includes(targetCurrency)) {
    return true;
  }
  
  return false;
}

// GET endpoint for simple symbol lookup (backward compatibility)
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q');
    const currency = searchParams.get('currency');
    
    if (!q) {
      return NextResponse.json({ error: 'Query parameter required' }, { status: 400 });
    }

    // Call the POST endpoint internally
    const postResponse = await POST(new NextRequest(request.url, {
      method: 'POST',
      body: JSON.stringify({ 
        query: q, 
        currency: currency || undefined,
        fetchPrices: false  // Don't fetch prices for GET requests to avoid rate limits
      })
    }));

    return postResponse;

  } catch (error) {
    console.error('❌ Symbol search GET error:', error);
    return NextResponse.json({
      error: 'Failed to search symbols',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}