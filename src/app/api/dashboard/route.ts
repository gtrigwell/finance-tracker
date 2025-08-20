// src/app/api/dashboard/route.ts
import { NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function GET() {
  try {
    // Get all accounts with their balances
    const accounts = await prisma.account.findMany({
      where: { isActive: true },
      include: {
        transactions: {
          orderBy: { date: 'desc' },
          take: 3 // Latest 3 transactions per account
        }
      }
    });

    // Get all portfolio accounts
    const portfolioAccounts = await prisma.portfolioAccount.findMany({
      where: { isActive: true },
      include: {
        positions: {
          orderBy: { currentValue: 'desc' },
          take: 5 // Top 5 positions per portfolio
        }
      }
    });

    // Calculate totals
    const totalCashBalance = accounts.reduce((sum, account) =>
      sum + Number(account.balance), 0
    );

    const totalPortfolioValue = portfolioAccounts.reduce((sum, portfolio) =>
      sum + Number(portfolio.totalValue), 0
    );

    const totalUnrealisedPL = portfolioAccounts.reduce((sum, portfolio) =>
      sum + Number(portfolio.unrealisedPL), 0
    );

    // Get spending account specifically
    const spendingAccount = accounts.find(acc => acc.type === 'SPENDING_ACCOUNT');

    // Get recent transactions across all accounts
    const recentTransactions = await prisma.transaction.findMany({
      include: {
        account: { select: { name: true, provider: true } },
        category: { select: { name: true, icon: true, color: true } }
      },
      orderBy: { date: 'desc' },
      take: 10
    });

    // Get monthly NET spending for current month (SPENDING ACCOUNT ONLY)
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const monthlyExpenses = await prisma.transaction.aggregate({
      where: {
        type: 'EXPENSE',
        date: { gte: startOfMonth },
        account: { type: 'SPENDING_ACCOUNT' }
      },
      _sum: { amount: true }
    });

    const monthlyIncome = await prisma.transaction.aggregate({
      where: {
        type: 'INCOME',
        date: { gte: startOfMonth },
        account: { type: 'SPENDING_ACCOUNT' }
      },
      _sum: { amount: true }
    });

    const monthlyNetSpending = Number(monthlyExpenses._sum.amount || 0) - Number(monthlyIncome._sum.amount || 0);
    const monthlyTransactionCount = await prisma.transaction.count({
      where: {
        date: { gte: startOfMonth },
        account: { type: 'SPENDING_ACCOUNT' }
      }
    });

    // Get recent imports
    const recentImports = await prisma.importHistory.findMany({
      orderBy: { importDate: 'desc' },
      take: 5
    });

    return NextResponse.json({
      summary: {
        totalCashBalance,
        totalPortfolioValue,
        totalNetWorth: totalCashBalance + totalPortfolioValue,
        totalUnrealisedPL,
        monthlySpending: monthlyNetSpending,
        monthlyTransactions: monthlyTransactionCount,
        spendingAccountTotal: spendingAccount?.totalSpent || 0,
        lastUpdated: new Date().toISOString()
      },
      accounts,
      portfolioAccounts,
      spendingAccount,
      recentTransactions,
      recentImports
    });
  } catch (error) {
    console.error('Error fetching dashboard data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch dashboard data' },
      { status: 500 }
    );
  }
}