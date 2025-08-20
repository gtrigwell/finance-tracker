import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Seeding database...')

  // Enhanced categories with Income
  const categories = [
    { name: 'Food', color: '#EF4444', icon: '🍕' },
    { name: 'Transport', color: '#3B82F6', icon: '🚗' },
    { name: 'Bills', color: '#F59E0B', icon: '💡' },
    { name: 'Entertainment', color: '#8B5CF6', icon: '🎬' },
    { name: 'Health', color: '#10B981', icon: '🏥' },
    { name: 'Shopping', color: '#EC4899', icon: '🛍️' },
    { name: 'Other', color: '#6B7280', icon: '💰' },
    { name: 'Income', color: '#22C55E', icon: '💵' },  // New income category
  ]

  for (const category of categories) {
    await prisma.category.upsert({
      where: { name: category.name },
      update: {
        color: category.color,
        icon: category.icon,
      },
      create: category,
    })
    console.log(`✅ Category: ${category.name}`)
  }

  // Enhanced accounts with Spending account
  const accounts = [
    {
      name: 'Spending Account',
      type: 'SPENDING_ACCOUNT' as const,
      provider: 'Virtual',
      balance: 0.00,
      totalSpent: 0.00,
    },
    {
      name: 'Main Checking',
      type: 'CURRENT_ACCOUNT' as const,
      provider: 'HSBC',
      balance: 0.00,
      totalSpent: 0.00,
    },
    {
      name: 'Easy Access Savings',
      type: 'SAVINGS_ACCOUNT' as const,
      provider: 'Zopa',
      balance: 0.00,
      totalSpent: 0.00,
    },
  ]

  for (const account of accounts) {
    await prisma.account.upsert({
      where: { name: account.name },
      update: {
        provider: account.provider,
        type: account.type,
        totalSpent: account.totalSpent,
      },
      create: account,
    })
    console.log(`✅ Account: ${account.name}`)
  }

  // New portfolio accounts
  const portfolioAccounts = [
    {
      provider: 'TRADING212' as const,
      accountType: 'INVEST' as const,
      accountName: 'Trading 212 Invest',
      totalValue: 0.00,
      unrealisedPL: 0.00,
    },
    {
      provider: 'TRADING212' as const,
      accountType: 'ISA' as const,
      accountName: 'Trading 212 Stocks ISA',
      totalValue: 0.00,
      unrealisedPL: 0.00,
    },
    {
      provider: 'KRAKEN' as const,
      accountType: 'CRYPTO' as const,
      accountName: 'Kraken Crypto',
      totalValue: 0.00,
      unrealisedPL: 0.00,
    },
  ]

  for (const portfolioAccount of portfolioAccounts) {
    await prisma.portfolioAccount.upsert({
      where: { accountName: portfolioAccount.accountName },
      update: {
        provider: portfolioAccount.provider,
        accountType: portfolioAccount.accountType,
      },
      create: portfolioAccount,
    })
    console.log(`✅ Portfolio Account: ${portfolioAccount.accountName}`)
  }

  console.log('🎉 Database seeded successfully!')
}

main()
  .catch((e) => {
    console.error('❌ Error seeding database:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
