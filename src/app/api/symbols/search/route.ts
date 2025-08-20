import { type NextRequest } from 'next/server';

const FINNHUB_API_KEY = process.env.FINNHUB_API_KEY;
const FINNHUB_BASE_URL = 'https://finnhub.io/api/v1';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q');

  if (!query) {
    return Response.json({ error: 'Query parameter required' }, { status: 400 });
  }

  try {
    // Search for all symbol variants
    const response = await fetch(
      `${FINNHUB_BASE_URL}/search?q=${encodeURIComponent(query)}&token=${FINNHUB_API_KEY}`
    );
    
    if (!response.ok) {
      throw new Error('Finnhub search failed');
    }

    const data = await response.json();
    
    // Filter and get symbols with prices
    const symbols = data.result
      ?.filter((result: any) => result.symbol && result.description)
      ?.slice(0, 8) || []; // Limit to 8 options

    // Get current prices for each symbol
    const symbolsWithPrices = await Promise.all(
      symbols.map(async (symbolData: any) => {
        try {
          const priceResponse = await fetch(
            `${FINNHUB_BASE_URL}/quote?symbol=${symbolData.symbol}&token=${FINNHUB_API_KEY}`
          );
          
          if (priceResponse.ok) {
            const priceData = await priceResponse.json();
            return {
              ...symbolData,
              currentPrice: priceData.c || 0,
              previousClose: priceData.pc || 0,
              change: priceData.d || 0,
              changePercent: priceData.dp || 0
            };
          }
          
          return { ...symbolData, currentPrice: 0 };
        } catch (error) {
          console.error(`Error fetching price for ${symbolData.symbol}:`, error);
          return { ...symbolData, currentPrice: 0 };
        }
      })
    );

    // Sort by price availability and relevance
    symbolsWithPrices.sort((a, b) => {
      // Prioritize symbols with prices
      if (a.currentPrice > 0 && b.currentPrice === 0) return -1;
      if (a.currentPrice === 0 && b.currentPrice > 0) return 1;
      
      // Then by exact match
      const aExact = a.symbol.toLowerCase() === query.toLowerCase();
      const bExact = b.symbol.toLowerCase() === query.toLowerCase();
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;
      
      return 0;
    });

    return Response.json({ 
      symbols: symbolsWithPrices,
      query 
    });

  } catch (error) {
    console.error('Symbol search error:', error);
    return Response.json({ 
      error: 'Search failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}