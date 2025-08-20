import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const account = await prisma.account.findUnique({
      where: { id: params.id }
    });

    if (!account) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    if (account.type !== 'SPENDING_ACCOUNT') {
      return NextResponse.json(
        { error: 'Only spending accounts can be reset' },
        { status: 400 }
      );
    }

    // Reset spending account
    const updatedAccount = await prisma.account.update({
      where: { id: params.id },
      data: {
        totalSpent: 0,
        balance: 0,
        lastResetDate: new Date()
      }
    });

    // Log the reset as an import
    await prisma.importHistory.create({
      data: {
        sourceType: 'SPENDING_RESET',
        fileName: `Reset_${account.name}_${new Date().toISOString()}`,
        recordsImported: 0,
        summary: JSON.stringify({
          resetDate: new Date(),
          previousSpent: account.totalSpent,
          accountName: account.name
        })
      }
    });

    return NextResponse.json({
      success: true,
      account: updatedAccount,
      message: 'Spending account reset successfully'
    });
  } catch (error) {
    console.error('Error resetting account:', error);
    return NextResponse.json(
      { error: 'Failed to reset account' },
      { status: 500 }
    );
  }
}
