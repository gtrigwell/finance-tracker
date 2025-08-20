// src/app/api/alpha-vantage/route.ts
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

const ALPHA_VANTAGE_API_KEY = process.env.ALPHA_VANTAGE_API_KEY;
const ALPHA_VANTAGE_BASE_URL = 'https://www.alphavantage.co/query';

interface AlphaVantageQuote {
  '01. symbol': string;
  '02. open': string;
  '03. high': string;
  '04. low': string;
  '05. price': string;
  '06. volume': string;
  '07. latest trading day': string;
  '08. previous close': string;
  '09. change': string;
  '10. change percent': string;
}

interface AlphaVantageSearchResult {
  '1. symbol': string;
  '2. name': string;
  '3. type': string;
  '4. region': string;
  '5. marketOpen': string;
  '6. marketClose': string;
  '7. timezone': string;
  '8. currency': string;
  '9. matchScore': string;
}

class AlphaVantagePriceService {
  private static callCount = 0;
  private static lastMinute = 0;
  private static dailyCallCount = 0;
  private static lastDay = 0;

  // Public getter for API usage stats
  static getAPIStats() {
    return {
      dailyCallCount: this.dailyCallCount,
      callsRemaining: 500 - this.dailyCallCount,
      currentMinuteCount: this.callCount
    };
  }

  // Rate limiting: 5 calls/minute, 500 calls/day
  private static async enforceRateLimit(): Promise<void> {
    const now = Date.now();
    const currentMinute = Math.floor(now / 60000);
    const currentDay = Math.floor(now / 86400000);

    // Reset counters for new minute/day
    if (currentMinute !== this.lastMinute) {
      this.callCount = 0;
      this.lastMinute = currentMinute;
    }
    
    if (currentDay !== this.lastDay) {
      this.dailyCallCount = 0;
      this.lastDay = currentDay;
    }

    // Check daily limit
    if (this.dailyCallCount >= 500) {
      throw new Error('Daily API limit reached (500 calls). Try again tomorrow.');
    }

    // Check minute limit
    if (this.callCount >= 5) {
      const waitTime = (currentMinute + 1) * 60000 - now;
      console.log(`⏱️ Rate limiting: waiting ${waitTime}ms`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
      this.callCount = 0;
    }

    this.callCount++;
    this.dailyCallCount++;
    
    // Track API usage in database
    await this.trackAPIUsage();
  }

  private static async trackAPIUsage(): Promise<void> {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      await prisma.aPIUsage.upsert({
        where: {
          provider_date: {
            provider: 'alpha_vantage',
            date: today
          }
        },
        update: {
          callsToday: { increment: 1 },
          lastCall: new Date()
        },
        create: {
          provider: 'alpha_vantage',
          endpoint: 'GLOBAL_QUOTE',
          callsToday: 1,
          callsThisMinute: 1,
          lastCall: new Date(),
          date: today
        }
      });
    } catch (error) {
      console.warn('Failed to track API usage:', error);
    }
  }

  // Get current price for a symbol
  static async getPrice(symbol: string): Promise<{ price: number; currency: string; data: any } | null> {
    if (!ALPHA_VANTAGE_API_KEY) {
      throw new Error('Alpha Vantage API key not configured');
    }

    await this.enforceRateLimit();

    try {
      const response = await fetch(
        `${ALPHA_VANTAGE_BASE_URL}?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${ALPHA_VANTAGE_API_KEY}`
      );

      if (!response.ok) {
        throw new Error(`API request failed: ${response.status}`);
      }

      const data = await response.json();
      
      // Check for API error responses
      if (data.Error || data['Error Message']) {
        throw new Error(data.Error || data['Error Message']);
      }

      const quote = data['Global Quote'] as AlphaVantageQuote;
      
      if (!quote || !quote['05. price']) {
        console.warn(`No price data for ${symbol}`);
        return null;
      }

      const price = parseFloat(quote['05. price']);
      const currency = this.determineCurrency(symbol);

      console.log(`📈 ${symbol}: ${price} ${currency}`);

      return {
        price,
        currency,
        data: {
          open: parseFloat(quote['02. open']),
          high: parseFloat(quote['03. high']),
          low: parseFloat(quote['04. low']),
          previousClose: parseFloat(quote['08. previous close']),
          change: parseFloat(quote['09. change']),
          changePercent: quote['10. change percent']
        }
      };

    } catch (error) {
      console.error(`❌ Error fetching price for ${symbol}:`, error);
      return null;
    }
  }

  // Search for symbol variants
  static async searchSymbol(query: string): Promise<AlphaVantageSearchResult[]> {
    if (!ALPHA_VANTAGE_API_KEY) {
      throw new Error('Alpha Vantage API key not configured');
    }

    await this.enforceRateLimit();

    try {
      const response = await fetch(
        `${ALPHA_VANTAGE_BASE_URL}?function=SYMBOL_SEARCH&keywords=${encodeURIComponent(query)}&apikey=${ALPHA_VANTAGE_API_KEY}`
      );

      const data = await response.json();
      
      if (data.Error || data['Error Message']) {
        throw new Error(data.Error || data['Error Message']);
      }

      return data.bestMatches || [];

    } catch (error) {
      console.error(`❌ Error searching for ${query}:`, error);
      return [];
    }
  }

  // Smart symbol resolution
  static async resolveSymbol(position: any): Promise<string | null> {
    const { symbol, isin, currency } = position;

    // 1. Check existing mapping cache
    const cachedMapping = await prisma.symbolMapping.findFirst({
      where: {
        OR: [
          { isin: isin, currency: currency },
          { originalSymbol: symbol, currency: currency }
        ]
      }
    });

    if (cachedMapping && cachedMapping.verified) {
      console.log(`✅ Using cached mapping: ${symbol} → ${cachedMapping.alphaSymbol}`);
      return cachedMapping.alphaSymbol;
    }

    // 2. Search for symbol variants
    console.log(`🔍 Resolving ${symbol} (${currency})`);
    const searchResults = await this.searchSymbol(symbol);

    if (searchResults.length === 0) {
      console.warn(`⚠️ No search results for ${symbol}`);
      return null;
    }

    // 3. Filter by currency preference
    const currencyMatches = searchResults.filter(result => 
      result['8. currency'] === currency || 
      this.isCurrencyCompatible(result['8. currency'], currency)
    );

    // 4. Test each candidate for price availability
    const candidates = currencyMatches.length > 0 ? currencyMatches : searchResults.slice(0, 3);
    
    for (const candidate of candidates) {
      const candidateSymbol = candidate['1. symbol'];
      console.log(`🧪 Testing ${candidateSymbol} for price data...`);
      
      const priceData = await this.getPrice(candidateSymbol);
      
      if (priceData) {
        console.log(`✅ Found working symbol: ${symbol} → ${candidateSymbol}`);
        
        // Cache the successful mapping
        await this.saveMapping({
          isin,
          originalSymbol: symbol,
          alphaSymbol: candidateSymbol,
          currency: priceData.currency,
          exchange: candidate['4. region'],
          region: candidate['4. region'],
          verified: true,
          hasPrice: true
        });

        return candidateSymbol;
      }
    }

    console.warn(`❌ No working symbol found for ${symbol}`);
    return null;
  }

  // Helper: Determine currency from symbol suffix
  private static determineCurrency(symbol: string): string {
    if (symbol.endsWith('.LON') || symbol.endsWith('.L')) return 'GBP';
    if (symbol.endsWith('.LON') && symbol.includes('GBX')) return 'GBX';
    if (symbol.endsWith('.PA') || symbol.endsWith('.DEX')) return 'EUR';
    if (symbol.endsWith('.TRT') || symbol.endsWith('.TO')) return 'CAD';
    if (symbol.endsWith('.AMS')) return 'EUR';
    return 'USD'; // Default
  }

  // Helper: Check currency compatibility (e.g., GBP vs GBX)
  private static isCurrencyCompatible(apiCurrency: string, targetCurrency: string): boolean {
    const gbpVariants = ['GBP', 'GBX'];
    const eurVariants = ['EUR'];
    
    if (gbpVariants.includes(apiCurrency) && gbpVariants.includes(targetCurrency)) return true;
    if (eurVariants.includes(apiCurrency) && eurVariants.includes(targetCurrency)) return true;
    
    return apiCurrency === targetCurrency;
  }

  // Helper: Save symbol mapping to cache
  private static async saveMapping(mapping: any): Promise<void> {
    try {
      await prisma.symbolMapping.upsert({
        where: {
          originalSymbol_currency: {
            originalSymbol: mapping.originalSymbol,
            currency: mapping.currency
          }
        },
        update: {
          alphaSymbol: mapping.alphaSymbol,
          verified: mapping.verified,
          hasPrice: mapping.hasPrice,
          lastPriceCheck: new Date(),
          useCount: { increment: 1 },
          lastUsed: new Date()
        },
        create: mapping
      });
    } catch (error) {
      console.warn('Failed to save symbol mapping:', error);
    }
  }
}

// Main POST endpoint - Replace Finnhub completely
export async function POST(request: NextRequest) {
  try {
    if (!ALPHA_VANTAGE_API_KEY) {
      return NextResponse.json(
        { error: 'Alpha Vantage API key not configured' }, 
        { status: 500 }
      );
    }

    const { symbols, portfolioId } = await request.json();
    
    console.log('🔄 Updating prices with Alpha Vantage:', symbols);
    console.log('📂 Portfolio ID:', portfolioId);

    const results: any[] = [];
    
    // Get positions from database
    const whereClause = portfolioId 
      ? { symbol: { in: symbols }, portfolioId } 
      : { symbol: { in: symbols } };

    const positions = await prisma.investmentPosition.findMany({
      where: whereClause
    });

    console.log(`📊 Found ${positions.length} positions to update`);

    // Update prices for each position
    for (const position of positions) {
      try {
        console.log(`\n🔍 Processing ${position.symbol}`);
        
        // 1. Determine which symbol to use
        let targetSymbol = position.resolvedSymbol || position.preferredSymbol;
        
        if (!targetSymbol || position.needsResolution) {
          console.log(`🎯 Auto-resolving symbol for ${position.symbol}...`);
          targetSymbol = await AlphaVantagePriceService.resolveSymbol(position);
          
          if (targetSymbol) {
            // Update position with resolved symbol
            await prisma.investmentPosition.update({
              where: { id: position.id },
              data: {
                resolvedSymbol: targetSymbol,
                resolutionStatus: 'RESOLVED',
                resolutionSource: 'auto-search',
                lastResolved: new Date(),
                needsResolution: false
              }
            });
          }
        }

        // 2. Fallback to original symbol
        if (!targetSymbol) {
          targetSymbol = position.symbol;
          console.log(`🔄 Using original symbol: ${targetSymbol}`);
        } else {
          console.log(`🎯 Using resolved symbol: ${targetSymbol}`);
        }

        // 3. Get price data
        const priceData = await AlphaVantagePriceService.getPrice(targetSymbol);
        
        if (!priceData) {
          console.error(`❌ No price data for ${targetSymbol}`);
          results.push({
            symbol: position.symbol,
            resolvedSymbol: targetSymbol,
            updated: false,
            error: 'No price data available'
          });
          continue;
        }

        const { price, currency } = priceData;

        // 4. Handle currency conversion (GBP vs GBX)
        let adjustedPrice = price;
        let finalCurrency = currency;

        if (currency === 'GBX' && position.currency === 'GBP') {
          adjustedPrice = price / 100; // Convert pence to pounds
          finalCurrency = 'GBP';
        } else if (currency === 'GBP' && position.currency === 'GBX') {
          adjustedPrice = price * 100; // Convert pounds to pence
          finalCurrency = 'GBX';
        }

        // 5. Calculate new values
        const newCurrentValue = Number(position.quantity) * adjustedPrice;
        const costBasis = Number(position.avgPrice) * Number(position.quantity);
        const newUnrealisedPL = newCurrentValue - costBasis;

        // 6. Calculate exchange rate for GBP conversion
        let exchangeRate = 1;
        if (finalCurrency === 'USD') {
          exchangeRate = await getCurrentExchangeRate();
        }

        // 7. Update position in database
        await prisma.investmentPosition.update({
          where: { id: position.id },
          data: {
            currentPrice: adjustedPrice,
            currentValue: newCurrentValue,
            unrealisedPL: newUnrealisedPL,
            currency: finalCurrency,
            currentExchangeRate: exchangeRate,
            lastUpdated: new Date()
          }
        });

        // 8. Log success
        const percentReturn = costBasis > 0 ? (newUnrealisedPL / costBasis) * 100 : 0;
        
        console.log(`✅ Updated ${position.symbol}:`);
        console.log(`   Resolved: ${targetSymbol}`);
        console.log(`   Price: ${adjustedPrice} ${finalCurrency}`);
        console.log(`   Value: ${newCurrentValue.toFixed(2)} ${finalCurrency}`);
        console.log(`   P/L: ${newUnrealisedPL >= 0 ? '+' : ''}${newUnrealisedPL.toFixed(2)} ${finalCurrency}`);
        console.log(`   Return: ${percentReturn.toFixed(2)}%`);

        results.push({
          symbol: position.symbol,
          resolvedSymbol: targetSymbol,
          currentPrice: adjustedPrice,
          currency: finalCurrency,
          updated: true,
          autoResolved: targetSymbol !== position.symbol
        });

      } catch (error) {
        console.error(`❌ Error updating ${position.symbol}:`, error);
        results.push({
          symbol: position.symbol,
          updated: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    // Update portfolio totals
    if (portfolioId) {
      await updatePortfolioTotals(portfolioId);
    }

    const successCount = results.filter(r => r.updated).length;
    const autoResolvedCount = results.filter(r => r.autoResolved).length;
    const errorCount = results.filter(r => !r.updated).length;

    // Get API usage stats
    const apiStats = AlphaVantagePriceService.getAPIStats();

    console.log(`\n✅ Price update completed:`);
    console.log(`   ${successCount} updated, ${errorCount} errors`);
    console.log(`   ${autoResolvedCount} auto-resolved symbols`);

    return NextResponse.json({
      success: true,
      updated: successCount,
      errors: errorCount,
      autoResolved: autoResolvedCount,
      results,
      apiCallsUsed: apiStats.dailyCallCount,
      apiCallsRemaining: apiStats.callsRemaining,
      message: `Updated ${successCount} symbols (${autoResolvedCount} auto-resolved)${errorCount > 0 ? `, ${errorCount} errors` : ''}`
    });

  } catch (error) {
    console.error('❌ Alpha Vantage API error:', error);
    return NextResponse.json({
      error: 'Failed to update prices',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}

// Helper: Get USD/GBP exchange rate from Alpha Vantage
async function getCurrentExchangeRate(): Promise<number> {
  try {
    const response = await fetch(
      `${ALPHA_VANTAGE_BASE_URL}?function=CURRENCY_EXCHANGE_RATE&from_currency=USD&to_currency=GBP&apikey=${ALPHA_VANTAGE_API_KEY}`
    );
    
    const data = await response.json();
    const rate = parseFloat(data['Realtime Currency Exchange Rate']?.['5. Exchange Rate']);
    
    if (rate) {
      console.log(`💱 USD/GBP rate: ${rate}`);
      return 1 / rate; // Convert to GBP/USD
    }
    
    console.warn('⚠️ Could not fetch exchange rate, using fallback');
    return 1.35;
    
  } catch (error) {
    console.error('❌ Error fetching exchange rate:', error);
    return 1.35;
  }
}

// Helper: Update portfolio totals in GBP
async function updatePortfolioTotals(portfolioId: string): Promise<void> {
  try {
    const positions = await prisma.investmentPosition.findMany({
      where: { portfolioId }
    });

    let totalValueGBP = 0;
    let totalPLGBP = 0;

    for (const position of positions) {
      const exchangeRate = Number(position.currentExchangeRate || 1);
      
      if (position.currency === 'GBP') {
        totalValueGBP += Number(position.currentValue);
        totalPLGBP += Number(position.unrealisedPL);
      } else if (position.currency === 'GBX') {
        totalValueGBP += Number(position.currentValue) / 100;
        totalPLGBP += Number(position.unrealisedPL) / 100;
      } else {
        // Convert foreign currency to GBP
        const valueGBP = Number(position.currentValue) * exchangeRate;
        const plGBP = Number(position.unrealisedPL) * exchangeRate;
        
        totalValueGBP += valueGBP;
        totalPLGBP += plGBP;
      }
    }

    await prisma.portfolioAccount.update({
      where: { id: portfolioId },
      data: {
        totalValue: totalValueGBP,
        unrealisedPL: totalPLGBP,
        lastUpdated: new Date()
      }
    });

    console.log(`📊 Updated portfolio totals: £${totalValueGBP.toFixed(2)} (${totalPLGBP >= 0 ? '+' : ''}£${totalPLGBP.toFixed(2)})`);

  } catch (error) {
    console.error(`❌ Error updating portfolio totals:`, error);
  }
}