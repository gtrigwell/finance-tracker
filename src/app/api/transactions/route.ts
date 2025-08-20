import { NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function GET() {
  try {
    const transactions = await prisma.transaction.findMany({
      include: {
        account: {
          select: {
            id: true,
            name: true,
            provider: true
          }
        },
        category: {
          select: {
            id: true,
            name: true,
            icon: true,
            color: true
          }
        }
      },
      orderBy: {
        date: 'desc'
      }
    });

    return NextResponse.json(transactions);
  } catch (error) {
    console.error('Error fetching transactions:', error);
    return NextResponse.json(
      { error: 'Failed to fetch transactions' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    
    const { amount, type, description, accountId, categoryId, date } = body;

    // Validate required fields
    if (!amount || !type || !accountId || !categoryId || !date) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    // Validate transaction type
    if (type !== 'INCOME' && type !== 'EXPENSE') {
      return NextResponse.json(
        { error: 'Invalid transaction type' },
        { status: 400 }
      );
    }

    // Create transaction
    const transaction = await prisma.transaction.create({
      data: {
        amount,
        type,
        description: description || null,
        date: new Date(date),
        accountId,
        categoryId
      },
      include: {
        account: {
          select: {
            id: true,
            name: true,
            provider: true
          }
        },
        category: {
          select: {
            id: true,
            name: true,
            icon: true,
            color: true
          }
        }
      }
    });

    // Update account balance (enhanced for spending accounts)
    const account = await prisma.account.findUnique({
      where: { id: accountId }
    });

    if (account) {
      const balanceChange = type === 'INCOME' ? amount : -amount;
      
      if (account.type === 'SPENDING_ACCOUNT') {
        // For spending accounts, also update totalSpent
        await prisma.account.update({
          where: { id: accountId },
          data: {
            balance: { increment: balanceChange },
            ...(type === 'EXPENSE' && {
              totalSpent: { increment: amount }
            })
          }
        });
      } else {
        // For regular accounts, just update balance
        await prisma.account.update({
          where: { id: accountId },
          data: {
            balance: { increment: balanceChange }
          }
        });
      }
    }

    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    console.error('Error creating transaction:', error);
    return NextResponse.json(
      { error: 'Failed to create transaction' },
      { status: 500 }
    );
  }
}
