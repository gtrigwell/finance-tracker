import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ positionId: string }> }
) {
  try {
    const { positionId } = await params;
    const { preferredSymbol } = await request.json();

    const updatedPosition = await prisma.investmentPosition.update({
      where: { id: positionId },
      data: { preferredSymbol },
      select: {
        id: true,
        symbol: true,
        preferredSymbol: true,
        name: true,
        currentPrice: true,
        currency: true
      }
    });

    return NextResponse.json({
      success: true,
      position: updatedPosition
    });
  } catch (error) {
    console.error('Error updating preferred symbol:', error);
    return NextResponse.json({
      error: 'Failed to update preferred symbol'
    }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ positionId: string }> }
) {
  try {
    const { positionId } = await params;

    const updatedPosition = await prisma.investmentPosition.update({
      where: { id: positionId },
      data: { preferredSymbol: null }
    });

    return NextResponse.json({
      success: true,
      position: updatedPosition
    });
  } catch (error) {
    console.error('Error removing preferred symbol:', error);
    return NextResponse.json({
      error: 'Failed to remove preferred symbol'
    }, { status: 500 });
  }
}