import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ portfolioId: string }> }
) {
  try {
    const { portfolioId } = await params;
    
    const positions = await prisma.investmentPosition.findMany({
      where: { portfolioId },
      orderBy: { currentValue: 'desc' },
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
        preferredSymbol: true,
        createdAt: true,
        lastUpdated: true
      }
    });

    return NextResponse.json(positions);
  } catch (error) {
    console.error('Error fetching positions:', error);
    return NextResponse.json({ error: 'Failed to fetch positions' }, { status: 500 });
  }
}