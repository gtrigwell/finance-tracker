import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get('period') || 'month'; // month, quarter, year
    const accountId = searchParams.get('accountId');

    let startDate = new Date();
    
    switch (period) {
      case 'week':
        startDate.setDate(startDate.getDate() - 7);
        break;
      case 'month':
        startDate.setMonth(startDate.getMonth() - 1);
        break;
      case 'quarter':
        startDate.setMonth(startDate.getMonth() - 3);
        break;
      case 'year':
        startDate.setFullYear(startDate.getFullYear() - 1);
        break;
    }

    const whereClause: any = {
      type: 'EXPENSE',
      date: { gte: startDate }
    };

    if (accountId) {
      whereClause.accountId = accountId;
    }

    // Spending by category
    const categorySpending = await prisma.transaction.groupBy({
      by: ['categoryId'],
      where: whereClause,
      _sum: { amount: true },
      _count: { id: true },
      _avg: { amount: true }
    });

    const categories = await prisma.category.findMany({
      where: { id: { in: categorySpending.map(s => s.categoryId) } }
    });

    const spendingByCategory = categorySpending.map(s => ({
      category: categories.find(c => c.id === s.categoryId),
      total: Number(s._sum.amount || 0),
      count: s._count.id,
      average: Number(s._avg.amount || 0)
    })).sort((a, b) => b.total - a.total);

    // Daily spending trend
    const dailySpending = await prisma.$queryRaw<Array<{date: Date, amount: number}>>`
      SELECT DATE(date) as date, SUM(amount) as amount
      FROM transactions
      WHERE type = 'EXPENSE' AND date >= ${startDate}
      ${accountId ? Prisma.sql`AND account_id = ${accountId}` : Prisma.empty}
      GROUP BY DATE(date)
      ORDER BY date ASC
    `;

    // Monthly comparison (if period is year)
    let monthlyComparison = [];
    if (period === 'year') {
      monthlyComparison = await prisma.$queryRaw<Array<{month: number, amount: number}>>`
        SELECT EXTRACT(MONTH FROM date) as month, SUM(amount) as amount
        FROM transactions
        WHERE type = 'EXPENSE' AND date >= ${startDate}
        ${accountId ? Prisma.sql`AND account_id = ${accountId}` : Prisma.empty}
        GROUP BY EXTRACT(MONTH FROM date)
        ORDER BY month ASC
      `;
    }

    // Top expenses
    const topExpenses = await prisma.transaction.findMany({
      where: whereClause,
      include: {
        category: { select: { name: true, icon: true, color: true } },
        account: { select: { name: true, provider: true } }
      },
      orderBy: { amount: 'desc' },
      take: 10
    });

    // Calculate totals
    const totalSpent = spendingByCategory.reduce((sum, cat) => sum + cat.total, 0);
    const transactionCount = spendingByCategory.reduce((sum, cat) => sum + cat.count, 0);
    const averageTransaction = transactionCount > 0 ? totalSpent / transactionCount : 0;

    return NextResponse.json({
      period,
      summary: {
        totalSpent,
        transactionCount,
        averageTransaction,
        startDate,
        endDate: new Date()
      },
      categoryBreakdown: spendingByCategory,
      dailyTrend: dailySpending,
      monthlyComparison,
      topExpenses
    });
  } catch (error) {
    console.error('Error fetching spending analytics:', error);
    return NextResponse.json(
      { error: 'Failed to fetch spending analytics' },
      { status: 500 }
    );
  }
}
