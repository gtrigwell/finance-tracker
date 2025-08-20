# 💰 Integrated Personal Finance Manager

A scalable Next.js platform designed as a unified hub for personal financial management. Built with modular architecture to support multiple data sources and extensible analysis capabilities.

## 🎯 Vision

An integrated financial command center that brings together:
- **Investment Portfolio Tracking** (stocks, ETFs, crypto)
- **Banking & Transactions** (current accounts, savings, spending)
- **Financial Analytics** (performance, trends, forecasting)
- **Goal Management** (savings targets, investment objectives)

Designed for scalability - easily add new modules like tax planning, retirement tracking, or property management.

## 🏗️ Architecture & Design

### Modular Backend Design
```
api/
├── portfolios/        # Investment tracking module
├── transactions/      # Banking & spending module  
├── analytics/         # Analysis & reporting module
├── symbols/           # Market data abstraction layer
└── import/            # Universal data ingestion
```

### Scalable Data Layer
- **Provider-Agnostic**: Abstract interfaces for brokers, banks, APIs
- **Multi-Source**: Combine Trading 212, bank CSVs, manual entries
- **Extensible Schema**: Easy to add new account types and data sources

### Clean Component Architecture
```typescript
// Reusable, composable UI components
components/
├── SymbolResolverModal.tsx    # Smart symbol picker
├── ImportInterface.tsx        # Universal file processor
├── TransactionForm.tsx        # Form with validation
└── [future modules...]        # Room for growth
```

## 🚀 Current Implementation

### Working Features
- **Multi-Provider Portfolio Import**: Trading 212 CSV processing
- **Live Market Data**: Alpha Vantage integration for real-time prices
- **Cross-Exchange Resolution**: Handle securities trading on multiple markets
- **Multi-Currency Support**: Native currency storage with GBP conversion
- **Transaction Categorization**: Flexible expense tracking system

### Code Quality Features
- **Type Safety**: Full TypeScript coverage across frontend and API
- **Database Abstraction**: Prisma ORM with migration system
- **Error Boundaries**: Comprehensive error handling and user feedback
- **API Design**: RESTful endpoints with consistent response patterns

## 🛠️ Tech Stack

**Frontend**: Next.js 15, TypeScript, Tailwind CSS, Lucide Icons  
**Backend**: Next.js API Routes, Prisma ORM  
**Database**: PostgreSQL with migration system  
**External APIs**: Alpha Vantage (market data), extensible for others  
**Architecture**: Modular monolith, ready for microservice extraction

## 🚧 Development Status

### Recently Completed
- ✅ Core portfolio tracking infrastructure
- ✅ Alpha Vantage API integration
- ✅ Multi-currency position handling
- ✅ Symbol resolution UI system

### Current happenings
- 🔄 Completing preferred symbol persistence
- 🔄 Enhanced error handling and validation
- 🔄 Mobile-responsive dashboard improvements

### Next Modules (Planned)
- 📊 **Analytics Dashboard**: Charts, performance metrics, trend analysis
- 🏦 **Banking Integration**: Open Banking API connections
- 🎯 **Goal Tracking**: Savings targets and investment objectives
- 📱 **Mobile App**: React Native companion

## 💡 Design Principles

**Modularity**: Each feature is self-contained and can operate independently  
**Scalability**: Architecture supports adding new data sources and modules  
**Type Safety**: Comprehensive TypeScript ensures reliability at scale  
**User Agency**: Users control their data and can override automated decisions  
**Real-World Focus**: Solves actual problems like cross-exchange securities

## 👋 About

*Building this to solve my own investment tracking challenges while demonstrating full-stack development skills.*

## 🔧 Development Setup

```bash
# Setup
npm install
npx prisma migrate dev

# Environment
ALPHA_VANTAGE_API_KEY=your_key
DATABASE_URL=your_postgres_url

# Run
npm run dev
```

## 🌟 What Demonstrates Technical Skill

- **Complex State Management**: Multi-currency, cross-exchange position tracking
- **API Architecture**: Clean, extensible backend design patterns
- **Database Design**: Normalized schema supporting multiple financial instruments
- **Error Handling**: Graceful degradation and user-friendly error states
- **Modular Thinking**: Built for expansion and long-term maintainability

---

**Status**: Active Development | **Vision**: Integrated Financial Platform  
**Focus**: Clean architecture, scalable design, real-world problem solving

*Building a foundation for comprehensive personal finance management*