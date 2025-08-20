import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const portfolioId = searchParams.get('portfolioId');
    
    // Fetch portfolios with positions
    const whereClause = portfolioId
      ? { id: portfolioId, isActive: true }
      : { isActive: true };

    const portfolios = await prisma.portfolioAccount.findMany({
      where: whereClause,
      include: {
        positions: {
          orderBy: { currentValue: 'desc' }
        }
      },
      orderBy: { accountName: 'asc' }
    });

    // Calculate summary metrics
    const totalPortfolioValue = portfolios.reduce((sum, p) => sum + Number(p.totalValue), 0);
    const totalUnrealisedPL = portfolios.reduce((sum, p) => sum + Number(p.unrealisedPL), 0);
    const totalPositions = portfolios.reduce((sum, p) => sum + p.positions.length, 0);

    // Find top and worst performers
    const allPositions = portfolios.flatMap(p => p.positions);
    
    let topPerformer = null;
    let worstPerformer = null;
    
    if (allPositions.length > 0) {
      // Calculate percentage returns for each position
      const positionsWithPercentage = allPositions
        .map(pos => {
          const investedValue = Number(pos.avgPrice) * Number(pos.quantity);
          const percentReturn = investedValue > 0 ? (Number(pos.unrealisedPL) / investedValue) * 100 : 0;
          return { ...pos, percentReturn };
        })
        .filter(pos => pos.percentReturn !== 0);

      topPerformer = positionsWithPercentage
        .sort((a, b) => b.percentReturn - a.percentReturn)[0] || null;
      
      worstPerformer = positionsWithPercentage
        .sort((a, b) => a.percentReturn - b.percentReturn)[0] || null;
    }

    // Calculate daily change (placeholder for now)
    const dailyChange = 0;
    const dailyChangePercent = totalPortfolioValue > 0 ? (dailyChange / totalPortfolioValue) * 100 : 0;

    const summary = {
      totalPortfolioValue,
      totalUnrealisedPL,
      totalPositions,
      topPerformer,
      worstPerformer,
      dailyChange,
      dailyChangePercent
    };

    // Transform portfolios - FIXED: Only use fields that exist in your schema
    const transformedPortfolios = portfolios.map(portfolio => ({
      id: portfolio.id,
      provider: portfolio.provider,
      accountType: portfolio.accountType,
      accountName: portfolio.accountName,
      totalValue: Number(portfolio.totalValue),
      unrealisedPL: Number(portfolio.unrealisedPL),
      currency: portfolio.currency,
      isActive: portfolio.isActive,
      createdAt: portfolio.createdAt.toISOString(),
      lastUpdated: portfolio.lastUpdated.toISOString(), // This exists in your schema
      positions: portfolio.positions.map(position => ({
        id: position.id,
        symbol: position.symbol,
        name: position.name,
        isin: position.isin,
        quantity: Number(position.quantity),
        avgPrice: Number(position.avgPrice),
        currentPrice: Number(position.currentPrice),
        currentValue: Number(position.currentValue),
        unrealisedPL: Number(position.unrealisedPL),
        currency: position.currency,
        createdAt: position.createdAt.toISOString(),
        lastUpdated: position.lastUpdated.toISOString() // This exists in your schema
      }))
    }));

    const response = {
      portfolios: transformedPortfolios,
      summary
    };
    
    console.log('Sending portfolio response:', JSON.stringify(response, null, 2));
    
    return NextResponse.json(response);

  } catch (error) {
    console.error('Error fetching portfolio data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch portfolio data' },
      { status: 500 }
    );
  }
}