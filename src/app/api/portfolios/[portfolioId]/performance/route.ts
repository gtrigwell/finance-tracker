import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }  // Fixed for Next.js 15
) {
  try {
    const { id } = await params;  // Await params

    const portfolio = await prisma.portfolioAccount.findUnique({
      where: { id },
      include: {
        positions: {
          select: {
            id: true,
            symbol: true,
            name: true,
            isin: true,
            quantity: true,
            avgPrice: true,
            currentPrice: true,
            currentValue: true,
            unrealisedPL: true,
            currency: true,
            buyExchangeRate: true,
            currentExchangeRate: true,
            preferredSymbol: true,  // <- ADDED THIS
            createdAt: true,
            lastUpdated: true
          }
        },
        imports: {
          orderBy: { importDate: 'desc' },
          take: 30 // Last 30 imports for historical data
        }
      }
    });

    if (!portfolio) {
      return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 });
    }

    // Current performance metrics
    const positions = portfolio.positions;
    const totalValue = Number(portfolio.totalValue);
    const totalPL = Number(portfolio.unrealisedPL);

    // Calculate position allocations
    const allocations = positions.map(pos => ({
      symbol: pos.symbol,
      name: pos.name,
      value: Number(pos.currentValue),
      percentage: totalValue > 0 ? (Number(pos.currentValue) / totalValue) * 100 : 0,
      pl: Number(pos.unrealisedPL),
      plPercentage: (Number(pos.avgPrice) * Number(pos.quantity)) > 0
        ? (Number(pos.unrealisedPL) / (Number(pos.avgPrice) * Number(pos.quantity))) * 100
        : 0
    })).sort((a, b) => b.percentage - a.percentage);

    // Winners and losers
    const winners = positions
      .filter(pos => Number(pos.unrealisedPL) > 0)
      .sort((a, b) => Number(b.unrealisedPL) - Number(a.unrealisedPL))
      .slice(0, 5);

    const losers = positions
      .filter(pos => Number(pos.unrealisedPL) < 0)
      .sort((a, b) => Number(a.unrealisedPL) - Number(b.unrealisedPL))
      .slice(0, 5);

    // Historical value from imports (simplified)
    const historicalData = portfolio.imports
      .filter(imp => imp.summary)
      .map(imp => {
        try {
          const summary = JSON.parse(imp.summary);
          return {
            date: imp.importDate,
            value: summary.totalValue || totalValue,
            pl: summary.unrealisedPL || totalPL
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .reverse(); // Chronological order

    return NextResponse.json({
      current: {
        totalValue,
        totalPL,
        plPercentage: totalValue > 0 ? (totalPL / (totalValue - totalPL)) * 100 : 0,
        positionCount: positions.length
      },
      allocations,
      topWinners: winners,
      topLosers: losers,
      historical: historicalData,
      lastUpdated: portfolio.lastUpdated
    });

  } catch (error) {
    console.error('Error fetching portfolio performance:', error);
    return NextResponse.json(
      { error: 'Failed to fetch portfolio performance' },
      { status: 500 }
    );
  }
}