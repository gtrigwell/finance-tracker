import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function GET() {
  try {
    // Get current month start
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    // Financial overview
    const accounts = await prisma.account.findMany({
      where: { isActive: true }
    });

    const portfolios = await prisma.portfolioAccount.findMany({
      where: { isActive: true }
    });

    const totalCash = accounts.reduce((sum, acc) => sum + Number(acc.balance), 0);
    const totalInvestments = portfolios.reduce((sum, p) => sum + Number(p.totalValue), 0);
    const totalPL = portfolios.reduce((sum, p) => sum + Number(p.unrealisedPL), 0);

    // Monthly spending
    const monthlyExpenses = await prisma.transaction.aggregate({
      where: {
        type: 'EXPENSE',
        date: { gte: monthStart }
      },
      _sum: { amount: true },
      _count: { id: true }
    });

    const monthlyIncome = await prisma.transaction.aggregate({
      where: {
        type: 'INCOME',
        date: { gte: monthStart }
      },
      _sum: { amount: true },
      _count: { id: true }
    });

    // Recent activity
    const recentTransactions = await prisma.transaction.findMany({
      include: {
        account: { select: { name: true, provider: true } },
        category: { select: { name: true, icon: true, color: true } }
      },
      orderBy: { date: 'desc' },
      take: 5
    });

    const recentImports = await prisma.importHistory.findMany({
      orderBy: { importDate: 'desc' },
      take: 3
    });

    return NextResponse.json({
      netWorth: {
        total: totalCash + totalInvestments,
        cash: totalCash,
        investments: totalInvestments,
        unrealisedPL: totalPL
      },
      monthlyFlow: {
        income: Number(monthlyIncome._sum.amount || 0),
        expenses: Number(monthlyExpenses._sum.amount || 0),
        net: Number(monthlyIncome._sum.amount || 0) - Number(monthlyExpenses._sum.amount || 0),
        transactionCount: (monthlyIncome._count.id || 0) + (monthlyExpenses._count.id || 0)
      },
      accounts: accounts.length,
      portfolios: portfolios.length,
      recentActivity: {
        transactions: recentTransactions,
        imports: recentImports
      },
      lastUpdated: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error fetching overview analytics:', error);
    return NextResponse.json(
      { error: 'Failed to fetch overview analytics' },
      { status: 500 }
    );
  }
}
