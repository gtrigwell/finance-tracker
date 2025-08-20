// src/app/api/accounts/route.ts
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function GET() {
  try {
    const accounts = await prisma.account.findMany({
      where: {
        isActive: true
      },
      include: {
        _count: {
          select: {
            transactions: true
          }
        }
      },
      orderBy: {
        name: 'asc'
      }
    });

    return NextResponse.json(accounts);
  } catch (error) {
    console.error('Error fetching accounts:', error);
    return NextResponse.json(
      { error: 'Failed to fetch accounts' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { name, type, provider, balance = 0 } = body;

    // Validate required fields
    if (!name || !type || !provider) {
      return NextResponse.json(
        { error: 'Missing required fields: name, type, provider' },
        { status: 400 }
      );
    }

    // Validate account type
    const validTypes = ['CURRENT_ACCOUNT', 'SAVINGS_ACCOUNT', 'SPENDING_ACCOUNT'];
    if (!validTypes.includes(type)) {
      return NextResponse.json(
        { error: 'Invalid account type' },
        { status: 400 }
      );
    }

    // Check if account name already exists
    const existingAccount = await prisma.account.findFirst({
      where: { name }
    });

    if (existingAccount) {
      return NextResponse.json(
        { error: 'Account with this name already exists' },
        { status: 409 }
      );
    }

    const account = await prisma.account.create({
      data: {
        name,
        type,
        provider,
        balance,
        totalSpent: type === 'SPENDING_ACCOUNT' ? 0 : undefined
      }
    });

    return NextResponse.json(account, { status: 201 });
  } catch (error) {
    console.error('Error creating account:', error);
    return NextResponse.json(
      { error: 'Failed to create account' },
      { status: 500 }
    );
  }
}
