import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ portfolioId: string }> }
) {
  try {
    const { portfolioId } = await params;
    
    const portfolio = await prisma.portfolioAccount.findUnique({
      where: { id: portfolioId, isActive: true },
      include: {
        positions: {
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
        }
      }
    });

    if (!portfolio) {
      return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 });
    }

    return NextResponse.json(portfolio);
  } catch (error) {
    console.error('Error fetching portfolio:', error);
    return NextResponse.json({ error: 'Failed to fetch portfolio' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ portfolioId: string }> }
) {
  try {
    const { portfolioId } = await params;
    const data = await request.json();
    
    const portfolio = await prisma.portfolioAccount.update({
      where: { id: portfolioId },
      data,
    });

    return NextResponse.json(portfolio);
  } catch (error) {
    console.error('Error updating portfolio:', error);
    return NextResponse.json({ error: 'Failed to update portfolio' }, { status: 500 });
  }
}