// src/app/api/import/route.ts - ENHANCED with Alpha Vantage Auto-Resolution
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

const ALPHA_VANTAGE_API_KEY = process.env.ALPHA_VANTAGE_API_KEY;
const ALPHA_VANTAGE_BASE_URL = 'https://www.alphavantage.co/query';

// Symbol resolution service
class ImportSymbolResolver {
  private static callCount = 0;
  private static lastMinute = 0;

  static async resolveSymbolForImport(symbol: string, isin: string, currency: string): Promise<{
    resolvedSymbol: string | null;
    resolutionStatus: 'RESOLVED' | 'PENDING' | 'FAILED';
    resolutionSource: string;
  }> {
    
    // 1. Check existing mapping cache first
    const existingMapping = await prisma.symbolMapping.findFirst({
      where: {
        OR: [
          { isin: isin, currency: currency },
          { originalSymbol: symbol, currency: currency }
        ],
        verified: true
      }
    });

    if (existingMapping) {
      console.log(`✅ Using cached mapping: ${symbol} → ${existingMapping.alphaSymbol}`);
      return {
        resolvedSymbol: existingMapping.alphaSymbol,
        resolutionStatus: 'RESOLVED',
        resolutionSource: 'cached-mapping'
      };
    }

    // 2. Try to auto-resolve using Alpha Vantage search
    try {
      await this.enforceRateLimit();
      
      console.log(`🔍 Auto-resolving ${symbol} (${currency})...`);
      
      const searchResponse = await fetch(
        `${ALPHA_VANTAGE_BASE_URL}?function=SYMBOL_SEARCH&keywords=${encodeURIComponent(symbol)}&apikey=${ALPHA_VANTAGE_API_KEY}`
      );

      if (!searchResponse.ok) {
        throw new Error(`Search failed: ${searchResponse.status}`);
      }

      const searchData = await searchResponse.json();
      const results = searchData.bestMatches || [];

      // 3. Find best match by currency
      const currencyMatches = results.filter((result: any) => 
        this.isCurrencyMatch(result['8. currency'], currency)
      );

      // 4. Test the best candidates for price data
      const candidates = currencyMatches.length > 0 ? currencyMatches : results.slice(0, 2);
      
      for (const candidate of candidates) {
        const candidateSymbol = candidate['1. symbol'];
        
        // Test if this symbol has price data
        await this.enforceRateLimit();
        const hasPrice = await this.testSymbolPrice(candidateSymbol);
        
        if (hasPrice) {
          console.log(`✅ Auto-resolved: ${symbol} → ${candidateSymbol}`);
          
          // Cache the successful mapping
          await this.saveMapping(isin, symbol, candidateSymbol, currency, candidate['4. region']);
          
          return {
            resolvedSymbol: candidateSymbol,
            resolutionStatus: 'RESOLVED',
            resolutionSource: 'auto-search'
          };
        }
      }

      console.log(`⚠️ No working symbol found for ${symbol}`);
      return {
        resolvedSymbol: null,
        resolutionStatus: 'PENDING',
        resolutionSource: 'auto-search-failed'
      };

    } catch (error) {
      console.error(`❌ Auto-resolution failed for ${symbol}:`, error);
      return {
        resolvedSymbol: null,
        resolutionStatus: 'FAILED',
        resolutionSource: 'auto-search-error'
      };
    }
  }

  private static async testSymbolPrice(symbol: string): Promise<boolean> {
    try {
      const response = await fetch(
        `${ALPHA_VANTAGE_BASE_URL}?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${ALPHA_VANTAGE_API_KEY}`
      );

      if (response.ok) {
        const data = await response.json();
        const quote = data['Global Quote'];
        return !!(quote && quote['05. price'] && parseFloat(quote['05. price']) > 0);
      }

      return false;
    } catch (error) {
      return false;
    }
  }

  private static async saveMapping(isin: string, originalSymbol: string, alphaSymbol: string, currency: string, region: string): Promise<void> {
    try {
      await prisma.symbolMapping.create({
        data: {
          isin,
          originalSymbol,
          alphaSymbol,
          currency,
          exchange: region,
          region,
          verified: true,
          hasPrice: true,
          lastPriceCheck: new Date()
        }
      });
    } catch (error) {
      // Ignore duplicates
      console.warn('Mapping already exists:', error);
    }
  }

  private static isCurrencyMatch(apiCurrency: string, targetCurrency: string): boolean {
    if (apiCurrency === targetCurrency) return true;
    const gbpVariants = ['GBP', 'GBX'];
    return gbpVariants.includes(apiCurrency) && gbpVariants.includes(targetCurrency);
  }

  private static async enforceRateLimit(): Promise<void> {
    const now = Date.now();
    const currentMinute = Math.floor(now / 60000);

    if (currentMinute !== this.lastMinute) {
      this.callCount = 0;
      this.lastMinute = currentMinute;
    }

    if (this.callCount >= 5) {
      const waitTime = (currentMinute + 1) * 60000 - now;
      console.log(`⏱️ Rate limiting: waiting ${waitTime}ms`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
      this.callCount = 0;
    }

    this.callCount++;
  }
}

// Main POST function
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { type, data } = body;
    
    console.log('🔍 Import API called with:', { type, dataKeys: Object.keys(data || {}) });

    switch (type) {
      case 'AI_SPENDING':
        return await importAISpending(data);
      case 'ZOPA_CSV':
        return await importZopaCSV(data);
      case 'TRADING212_CSV':
        return await importTrading212CSVWithAutoResolution(data);
      default:
        console.log('❌ Invalid import type:', type);
        return NextResponse.json({ error: 'Invalid import type' }, { status: 400 });
    }
  } catch (error) {
    console.error('❌ Import error:', error);
    return NextResponse.json({ error: 'Import failed' }, { status: 500 });
  }
}

// FIXED: Trading212 CSV import with proper native currency detection
async function importTrading212CSVWithAutoResolution(data: any) {
  const { csvContent, fileName, portfolioAccountId } = data;
  
  console.log('🚀 Starting Trading212 CSV import with proper currency detection...');
  
  if (!portfolioAccountId) {
    return NextResponse.json({ error: 'Portfolio account ID is required' }, { status: 400 });
  }

  const portfolioAccount = await prisma.portfolioAccount.findUnique({
    where: { id: portfolioAccountId }
  });

  if (!portfolioAccount) {
    return NextResponse.json({ error: 'Portfolio account not found' }, { status: 404 });
  }

  let importedPositions = 0;
  let autoResolvedCount = 0;
  let needsManualResolution = 0;

  try {
    const lines = csvContent.split('\n').filter((line: string) => line.trim());
    const transactions: any[] = [];
    
    // Parse header and find column indices
    const headerLine = lines[0];
    const headerColumns = headerLine.split(',').map((col: string) => col.trim().replace(/"/g, ''));
    
    const getColumnIndex = (searchTerms: string[]): number => {
      for (const term of searchTerms) {
        const index = headerColumns.findIndex((col: string) => col.toLowerCase() === term.toLowerCase());
        if (index >= 0) return index;
      }
      return -1;
    };

    const columnIndices = {
      action: getColumnIndex(['Action']),
      time: getColumnIndex(['Time']),
      isin: getColumnIndex(['ISIN']),
      ticker: getColumnIndex(['Ticker']),
      name: getColumnIndex(['Name']),
      shares: getColumnIndex(['No. of shares']),
      pricePerShare: getColumnIndex(['Price / share']),
      priceCurrency: getColumnIndex(['Currency (Price / share)']),
      exchangeRate: getColumnIndex(['Exchange rate']),
      result: getColumnIndex(['Result']),
      resultCurrency: getColumnIndex(['Currency (Result)']),
      total: getColumnIndex(['Total']),
      totalCurrency: getColumnIndex(['Currency (Total)']),
    };

    // Parse transactions
    for (let lineIndex = 1; lineIndex < lines.length; lineIndex++) {
      const line = lines[lineIndex].trim();
      if (!line) continue;
      
      const columns = parseCSVLine(line);
      
      const action = columns[columnIndices.action]?.trim();
      const ticker = columns[columnIndices.ticker]?.trim();
      const name = columns[columnIndices.name]?.trim();
      const isin = columns[columnIndices.isin]?.trim();
      const shares = parseFloat(columns[columnIndices.shares]) || 0;
      const pricePerShare = parseFloat(columns[columnIndices.pricePerShare]) || 0;
      const priceCurrency = columns[columnIndices.priceCurrency]?.trim() || 'USD';
      const exchangeRate = parseFloat(columns[columnIndices.exchangeRate]) || 1;
      const resultCurrency = columns[columnIndices.resultCurrency]?.trim() || 'GBP';
      
      if (!action || !ticker || shares === 0) continue;
      
      if (action === 'Market buy' || action.includes('sell')) {
        
        // 🔥 FIXED: Determine native currency from ISIN + result currency + symbol analysis
        const nativeCurrency = determineNativeCurrencyFromISIN(isin, ticker, resultCurrency, priceCurrency);
        
        console.log(`🔍 ${ticker} (ISIN: ${isin}):`);
        console.log(`   Price currency: ${priceCurrency}`);
        console.log(`   Result currency: ${resultCurrency}`);
        console.log(`   Exchange rate: ${exchangeRate}`);
        console.log(`   → Native currency: ${nativeCurrency}`);
        
        transactions.push({
          action,
          ticker,
          name: name || ticker,
          isin,
          shares: Math.abs(shares),
          pricePerShare,
          nativeCurrency, // 🔥 Use properly detected native currency
          exchangeRateToGBP: exchangeRate,
          originalLine: lineIndex
        });
      }
    }

    // Calculate positions (same logic as before)
    const positionMap = new Map();
    
    for (const txn of transactions) {
      const existing = positionMap.get(txn.ticker) || {
        ticker: txn.ticker,
        name: txn.name,
        isin: txn.isin,
        totalShares: 0,
        totalCostNative: 0,
        totalSharesBought: 0,
        totalCostBasisBought: 0,
        nativeCurrency: txn.nativeCurrency,
        weightedExchangeRate: txn.exchangeRateToGBP,
        transactionCount: 0
      };
      
      if (txn.action === 'Market buy') {
        existing.totalShares += txn.shares;
        existing.totalCostBasisBought += txn.pricePerShare * txn.shares;
        existing.totalSharesBought += txn.shares;
      } else if (txn.action.includes('sell')) {
        existing.totalShares -= Math.min(txn.shares, existing.totalShares);
        if (existing.totalShares < 0) existing.totalShares = 0;
      }
      
      positionMap.set(txn.ticker, existing);
    }

    // Clear existing positions
    await prisma.investmentPosition.deleteMany({
      where: { portfolioId: portfolioAccountId }
    });

    let totalPortfolioValueGBP = 0;

    // Create positions with auto-resolution
    for (const [ticker, position] of positionMap) {
      if (position.totalShares > 0.001) {
        const trading212AvgPrice = position.totalSharesBought > 0 ? 
          position.totalCostBasisBought / position.totalSharesBought : 0;
        
        console.log(`\n🔍 Creating position: ${ticker} (${position.nativeCurrency}) ISIN: ${position.isin}`);

        // Try to auto-resolve the symbol
        let resolvedSymbol = null;
        let resolutionStatus: 'RESOLVED' | 'PENDING' | 'FAILED' = 'PENDING';
        let resolutionSource = 'none';

        if (ALPHA_VANTAGE_API_KEY) {
          try {
            const resolution = await ImportSymbolResolver.resolveSymbolForImport(
              ticker, 
              position.isin, 
              position.nativeCurrency  // 🔥 Use correct native currency
            );
            
            resolvedSymbol = resolution.resolvedSymbol;
            resolutionStatus = resolution.resolutionStatus;
            resolutionSource = resolution.resolutionSource;

            if (resolvedSymbol) {
              autoResolvedCount++;
              console.log(`✅ Auto-resolved: ${ticker} → ${resolvedSymbol} (${position.nativeCurrency})`);
            } else {
              needsManualResolution++;
              console.log(`⚠️ Needs manual resolution: ${ticker} (${position.nativeCurrency})`);
            }
          } catch (error) {
            console.error(`❌ Resolution error for ${ticker}:`, error);
            needsManualResolution++;
          }
        }

        // Create position with correct currency
        await prisma.investmentPosition.create({
          data: {
            portfolioId: portfolioAccountId,
            symbol: position.ticker,
            name: position.name,
            isin: position.isin,
            quantity: position.totalShares,
            avgPrice: trading212AvgPrice,
            currentPrice: trading212AvgPrice,
            currentValue: position.totalShares * trading212AvgPrice,
            unrealisedPL: 0,
            currency: position.nativeCurrency, // 🔥 Store native currency
            buyExchangeRate: position.weightedExchangeRate,
            currentExchangeRate: position.weightedExchangeRate,
            
            // Symbol resolution fields
            resolvedSymbol: resolvedSymbol,
            resolutionStatus: resolutionStatus,
            resolutionSource: resolutionSource,
            lastResolved: resolvedSymbol ? new Date() : null,
            needsResolution: !resolvedSymbol,
            
            // Migration compatibility
            preferredSymbol: resolvedSymbol
          }
        });

        // Convert to GBP for portfolio total
        const valueInGBP = position.nativeCurrency === 'GBP' 
          ? position.totalShares * trading212AvgPrice
          : (position.totalShares * trading212AvgPrice) / (position.weightedExchangeRate || 1);
        totalPortfolioValueGBP += valueInGBP;

        importedPositions++;
      }
    }

    // Update portfolio totals
    await prisma.portfolioAccount.update({
      where: { id: portfolioAccountId },
      data: {
        totalValue: totalPortfolioValueGBP,
        unrealisedPL: 0
      }
    });

    console.log(`\n🎉 Import completed with proper currency detection:`);
    console.log(`   📊 ${importedPositions} positions created`);
    console.log(`   ✅ ${autoResolvedCount} auto-resolved`);
    console.log(`   ⚠️ ${needsManualResolution} need manual resolution`);

    return NextResponse.json({ 
      success: true, 
      imported: importedPositions,
      autoResolved: autoResolvedCount,
      needsManualResolution: needsManualResolution,
      message: `Imported ${importedPositions} positions with proper currencies (${autoResolvedCount} auto-resolved)`
    });

  } catch (error) {
    console.error('💥 Enhanced import error:', error);
    return NextResponse.json({
      error: `Import failed: ${error instanceof Error ? error.message : String(error)}`
    }, { status: 500 });
  }
}

// 🔥 ENHANCED: Smart native currency detection
function determineNativeCurrencyFromISIN(isin: string, symbol: string, resultCurrency: string, priceCurrency: string): string {
  
  // Priority 1: ISIN-based detection (most reliable)
  if (isin) {
    // Irish ISINs (IE) are usually European/UK listings
    if (isin.startsWith('IE')) {
      // Check if it's a UK-traded fund (common for ETFs)
      if (resultCurrency === 'GBP') return 'GBP';
      return 'EUR'; // Default for Irish securities
    }
    
    // US ISINs
    if (isin.startsWith('US')) return 'USD';
    
    // UK ISINs  
    if (isin.startsWith('GB')) return 'GBP';
    
    // German ISINs
    if (isin.startsWith('DE')) return 'EUR';
    
    // Canadian ISINs
    if (isin.startsWith('CA')) return 'CAD';
    
    // French ISINs
    if (isin.startsWith('FR')) return 'EUR';
  }
  
  // Priority 2: Symbol suffix analysis
  if (symbol.endsWith('.L') || symbol.endsWith('.LON')) return 'GBP';
  if (symbol.endsWith('.PA') || symbol.endsWith('.DE') || symbol.endsWith('.MI')) return 'EUR';
  if (symbol.endsWith('.TO') || symbol.endsWith('.TSX')) return 'CAD';
  
  // Priority 3: Result currency (what Trading212 actually traded in)
  if (resultCurrency && resultCurrency !== 'GBP') {
    // If Trading212 shows a foreign currency result, that's likely the native currency
    return priceCurrency; 
  }
  
  // Priority 4: Exchange rate analysis
  // If there's a meaningful exchange rate (not 1.0), the price currency is foreign
  if (priceCurrency !== resultCurrency && priceCurrency !== 'GBP') {
    return priceCurrency;
  }
  
  // Default: Use price currency
  return priceCurrency || 'USD';
}

function parseCSVLine(line: string): string[] {
  const columns: string[] = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];
    
    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      columns.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  
  columns.push(current.trim());
  return columns;
}

// [Keep your existing AI_SPENDING and ZOPA_CSV functions unchanged]
async function importAISpending(data: any) {
  // [Your existing AI spending import logic - unchanged]
  const { monthYear, transactions, summary } = data;
  
  const spendingAccount = await prisma.account.findFirst({
    where: { type: 'SPENDING_ACCOUNT' }
  });

  if (!spendingAccount) {
    return NextResponse.json({ error: 'Spending account not found' }, { status: 404 });
  }

  let importedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];

  for (const txn of transactions) {
    try {
      let category = await prisma.category.findFirst({
        where: { name: txn.category }
      });

      if (!category) {
        category = await prisma.category.findFirst({
          where: { 
            name: { 
              equals: txn.category,
              mode: 'insensitive'
            }
          }
        });
      }

      if (category) {
        const transactionType = txn.type?.toUpperCase() === 'INCOME' ? 'INCOME' : 'EXPENSE';
        const absoluteAmount = Math.abs(parseFloat(txn.amount));

        if (isNaN(absoluteAmount) || absoluteAmount <= 0) {
          errors.push(`Invalid amount for transaction: ${txn.description}`);
          skippedCount++;
          continue;
        }

        await prisma.transaction.create({
          data: {
            amount: absoluteAmount,
            type: transactionType,
            description: txn.description || `${txn.category} ${transactionType.toLowerCase()}`,
            date: new Date(txn.date),
            accountId: spendingAccount.id,
            categoryId: category.id,
          }
        });

        if (transactionType === 'EXPENSE') {
          await prisma.account.update({
            where: { id: spendingAccount.id },
            data: { totalSpent: { increment: absoluteAmount } }
          });
        } else if (transactionType === 'INCOME') {
          await prisma.account.update({
            where: { id: spendingAccount.id },
            data: { totalSpent: { decrement: absoluteAmount } }
          });
        }
        importedCount++;
      } else {
        errors.push(`Category not found: "${txn.category}"`);
        skippedCount++;
      }
    } catch (error) {
      errors.push(`Error processing transaction: ${txn.description} - ${error}`);
      skippedCount++;
    }
  }

  await prisma.importHistory.create({
    data: {
      sourceType: 'AI_SPENDING',
      fileName: `AI_Spending_${monthYear}`,
      recordsImported: importedCount,
      summary: JSON.stringify({
        ...summary,
        imported: importedCount,
        skipped: skippedCount,
        errors: errors.slice(0, 5)
      })
    }
  });

  return NextResponse.json({ 
    success: importedCount > 0, 
    imported: importedCount,
    skipped: skippedCount,
    message: `Imported ${importedCount} transactions${skippedCount > 0 ? `, skipped ${skippedCount}` : ''}`,
    errors: errors.slice(0, 3)
  });
}

async function importZopaCSV(data: any) {
  // [Your existing Zopa import logic - unchanged]
  const { csvContent, fileName } = data;
  
  const lines = csvContent.split('\n');
  const transactions: any[] = [];
  
  for (const line of lines.slice(1)) {
    const [date, description, amount, balance] = line.split(',');
    
    if (date && amount) {
      transactions.push({
        date: new Date(date),
        description: description.replace(/"/g, ''),
        amount: parseFloat(amount),
        balance: parseFloat(balance)
      });
    }
  }

  const zopaAccount = await prisma.account.findFirst({
    where: { provider: 'Zopa' }
  });

  if (zopaAccount && transactions.length > 0) {
    const latestBalance = transactions[transactions.length - 1].balance;
    
    await prisma.account.update({
      where: { id: zopaAccount.id },
      data: { balance: latestBalance }
    });
  }

  await prisma.importHistory.create({
    data: {
      sourceType: 'ZOPA_CSV',
      fileName,
      recordsImported: transactions.length,
      summary: JSON.stringify({ latestBalance: transactions[transactions.length - 1]?.balance })
    }
  });

  return NextResponse.json({ 
    success: true, 
    imported: transactions.length,
    message: `Imported Zopa CSV with ${transactions.length} records`
  });
}

// Helper functions (keep your existing ones)
function determineNativeCurrency(symbol: string): string {
  if (symbol.endsWith('.L') || symbol.endsWith('.LON')) return 'GBP';
  if (symbol.endsWith('.PA') || symbol.endsWith('.DE') || symbol.endsWith('.MI') || symbol.endsWith('.MC') || symbol.endsWith('.AS')) return 'EUR';
  if (symbol.endsWith('.TO') || symbol.endsWith('.TSX')) return 'CAD';
  return 'USD';
}

// NEW: Verification endpoint for auto-resolution status
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const portfolioId = searchParams.get('portfolioId');
    
    if (!portfolioId) {
      return NextResponse.json({ error: 'Portfolio ID required' }, { status: 400 });
    }

    const positions = await prisma.investmentPosition.findMany({
      where: { portfolioId },
      select: {
        symbol: true,
        name: true,
        isin: true,
        currency: true,
        resolvedSymbol: true,
        resolutionStatus: true,
        resolutionSource: true,
        needsResolution: true
      }
    });

    const stats = {
      total: positions.length,
      resolved: positions.filter(p => p.resolutionStatus === 'RESOLVED').length,
      pending: positions.filter(p => p.resolutionStatus === 'PENDING').length,
      failed: positions.filter(p => p.resolutionStatus === 'FAILED').length,
      withISIN: positions.filter(p => p.isin).length,
      needsResolution: positions.filter(p => p.needsResolution).length
    };

    console.log(`📊 Portfolio ${portfolioId} resolution status:`, stats);

    return NextResponse.json({
      stats,
      positions: positions.map(p => ({
        symbol: p.symbol,
        name: p.name,
        isin: p.isin || 'MISSING',
        currency: p.currency,
        resolvedSymbol: p.resolvedSymbol,
        resolutionStatus: p.resolutionStatus,
        resolutionSource: p.resolutionSource,
        needsResolution: p.needsResolution
      }))
    });

  } catch (error) {
    return NextResponse.json({ error: 'Failed to check resolution status' }, { status: 500 });
  }
}