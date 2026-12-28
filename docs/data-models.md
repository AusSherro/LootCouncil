# Loot Council — Data Models

> **Generated:** 2026-03-04 (last verified 2026-11-04) | **Scan Level:** Comprehensive

---

## Overview

The database uses **SQLite** (local file: `data/loot-council.db`) managed through **Prisma 7** ORM. The schema defines **20 models** organized into 8 functional domains.

**Key conventions:**
- All monetary values stored as **integers in cents** (avoids floating-point errors)
- IDs use **CUID** strings (Prisma default)
- Timestamps use `DateTime` with `@default(now())` and `@updatedAt`
- YNAB import compatibility via optional `ynabId` fields, unique per profile (`@@unique([profileId, ynabId])` on Account, CategoryGroup, and Payee) so the same YNAB budget can be imported into more than one profile
- **Multi-profile:** Records are scoped either by a direct `profileId` FK or through an owned parent such as an Account or CategoryGroup

---

## Entity Relationship Diagram (Conceptual)

```
┌─────────────────┐
│    Profile       │────┐ (scopes all data per user/profile)
└─────────────────┘    │
                          ▼
┌─────────────────┐     ┌──────────────────┐     ┌────────────────┐
│   Settings      │     │  CategoryGroup   │────▶│    Category     │
│  (per profile)  │     │                  │ 1:N │                 │
└─────────────────┘     └──────────────────┘     └───────┬────────┘
                                                         │ 1:N
┌─────────────────┐     ┌──────────────────┐     ┌───────▼────────┐
│    Account      │────▶│   Transaction    │◀───▶│ MonthlyBudget  │
│                 │ 1:N │                  │     │ (allocations)  │
└─────────────────┘     └───────┬──────────┘     └────────────────┘
                                │ 1:N
                        ┌───────▼──────────┐
                        │ SubTransaction   │
                        │ (split entries)  │
                        └──────────────────┘

┌─────────────────┐     ┌──────────────────┐     ┌────────────────┐
│     Asset       │────▶│    AssetLot      │     │AllocationTarget│
│  (investments)  │ 1:N │  (purchase lots) │     │ (portfolio %)  │
└─────────────────┘     └──────────────────┘     └────────────────┘

┌─────────────────┐     ┌──────────────────┐     ┌────────────────┐
│ FireSettings    │     │  ExchangeRate    │     │ ApiIntegration │
│  (FIRE calc)    │     │  (FX rates)      │     │ (API keys)     │
└─────────────────┘     └──────────────────┘     └────────────────┘

┌─────────────────┐     ┌──────────────────┐     ┌────────────────┐
│     Payee       │     │    Transfer      │     │ ScheduledTxn   │
│  (merchants)    │     │  (linked moves)  │     │ (recurring)    │
└─────────────────┘     └──────────────────┘     └────────────────┘

┌─────────────────┐     ┌──────────────────┐
│TransactionRule  │     │ BudgetTemplate   │────▶ BudgetTemplateItem
│ (auto-categorize)│    │ (saved configs)  │ 1:N
└─────────────────┘     └──────────────────┘
```

---

## Domain 0: Profiles

### Profile
User profile for data isolation. All major models reference a profile.

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| name | String | Profile display name |
| createdAt | DateTime | Auto-set |
| updatedAt | DateTime | Auto-updated |

**Relations:** Has many Account, CategoryGroup, Payee, Transfer, Asset, AllocationTarget, FireSettings, ScheduledTransaction, TransactionRule, BudgetTemplate, Settings, ApiIntegration.

---

## Domain 1: Core Budgeting

### Account
Represents a financial account (checking, savings, credit card, investment).

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| name | String | Account name |
| type | String | `checking`, `savings`, `credit`, `investment` |
| onBudget | Boolean | Whether included in budget calculations |
| balance | Int | Current balance in cents |
| clearedBalance | Int | Cleared transactions balance in cents |
| closed | Boolean | Whether account is closed |
| lastReconciled | DateTime? | Last reconciliation date |
| linkedAccountId | String? | For credit cards: payment source account |
| ynabId | String? | YNAB import ID |
| profileId | String? | FK to Profile |

**Unique:** `[profileId, ynabId]`

**Relations:** Has many `Transaction`. Belongs to `Profile`. Self-referential for credit card linking.

### CategoryGroup
Groups related budget categories together (e.g., "Bills", "Fun Money").

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| name | String | Group name |
| sortOrder | Int | Display ordering |
| isHidden | Boolean | Whether hidden from view |
| ynabId | String? | YNAB import ID |
| profileId | String? | FK to Profile |

**Unique:** `[profileId, ynabId]`

**Relations:** Has many `Category` (cascade delete). Belongs to `Profile`.

### Category
Individual budget category within a group (e.g., "Rent", "Groceries").

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| name | String | Category name |
| groupId | String | FK to CategoryGroup |
| goalType | String? | `TB`, `TBD`, `MF`, `NEED`, `DEBT` |
| goalTarget | Int? | Target amount in cents |
| goalDueDate | DateTime? | Goal deadline |
| sortOrder | Int | Display ordering |
| isHidden | Boolean | Whether hidden |
| rolloverType | String | `available`, `none`, `cap` |
| rolloverCap | Int? | Max rollover if type=cap |
| goalPercentageComplete | Int? | 0-100 progress |
| goalUnderFunded | Int? | Amount still needed (cents) |
| goalOverallFunded | Int? | Total funded toward goal |
| goalOverallLeft | Int? | Remaining for goal |
| goalCadence | Int? | Frequency type |
| goalCadenceFrequency | Int? | Every N periods |
| goalDay | Int? | Day of month |
| ynabId | String? | YNAB import ID (indexed; scoped through the group's profile) |

**Relations:** Belongs to `CategoryGroup`. Has many `Transaction`, `SubTransaction`, `MonthlyBudget`.

### MonthlyBudget
Monthly allocation for a category.

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| month | String | Format: `"YYYY-MM"` |
| categoryId | String | FK to Category |
| assigned | Int | Money assigned this month (cents) |
| activity | Int | Spending this month (cents) |
| available | Int | Rollover + Assigned - Activity (cents) |

**Unique:** `[month, categoryId]`

`activity` and `available` are derived from transactions and split lines. The budget routes compute live values with the helpers in `src/lib/budgetHelpers.ts`.

---

## Domain 2: Transactions

### Transaction
Individual financial transaction.

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| date | DateTime | Transaction date |
| amount | Int | Positive=inflow, Negative=outflow (cents) |
| payee | String? | Merchant/payee name |
| memo | String? | Notes |
| accountId | String | FK to Account |
| categoryId | String? | FK to Category |
| cleared | Boolean | Whether cleared by bank |
| approved | Boolean | Whether user-approved |
| isReconciled | Boolean | Whether reconciled |
| isSplit | Boolean | Has subtransactions; a split parent keeps `categoryId = null` |
| transferId | String? | Links transfer pairs |
| ynabId | String? | YNAB import ID (indexed) |

**Relations:** Belongs to `Account` (cascade delete) and `Category` (set null on delete). Has many `SubTransaction`. Scoped to a profile through its account.

### SubTransaction
Split transaction line item.

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| transactionId | String | FK to Transaction |
| categoryId | String? | FK to Category |
| amount | Int | Split amount (cents) |
| memo | String? | Split memo |

### Payee
Merchant/payee entity.

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| name | String | Payee name; unique within a profile |
| ynabId | String? | YNAB import ID |
| transferAccountId | String? | For transfer payees |
| profileId | String? | FK to Profile |

**Unique:** `[profileId, name]`, `[profileId, ynabId]`

### Transfer
Linked account-to-account money movement.

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| amount | Int | Transfer amount (cents, positive) |
| date | DateTime | Transfer date |
| sourceAccountId | String | From account |
| destinationAccountId | String | To account |
| memo | String? | Optional memo |
| sourceTransactionId | String? | Outflow transaction |
| destTransactionId | String? | Inflow transaction |
| profileId | String? | FK to Profile |

Deleting either leg through `/api/transactions` reverses both account balances and removes the Transfer row.

---

## Domain 3: Automation

### TransactionRule
Auto-categorization rule for incoming transactions.

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| name | String | Rule display name |
| matchField | String | `payee`, `memo`, `amount` |
| matchType | String | `contains`, `equals`, `startsWith`, `endsWith`, `regex` |
| matchValue | String | Pattern to match |
| categoryId | String? | Auto-assign category |
| payeeRename | String? | Optional payee rename |
| memoTemplate | String? | Optional memo template |
| priority | Int | Higher = checked first |
| isActive | Boolean | Whether rule is active |

### ScheduledTransaction
Recurring bill or income.

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| name | String | Description |
| amount | Int | Amount in cents |
| frequency | String | `daily`, `weekly`, `biweekly`, `monthly`, `yearly` |
| nextDueDate | DateTime | Next occurrence |
| dayOfMonth | Int? | For monthly/yearly: preferred day (1-31), clamped to the month's last day |
| dayOfWeek | Int? | For weekly: day (0-6, 0 = Sunday) |
| endDate | DateTime? | Optional end date |
| autoCreate | Boolean | Auto-create when due |
| reminderDays | Int | Days before to remind |
| lastCreated | DateTime? | Last time a transaction was created |
| isActive | Boolean | Whether the schedule is active |
| profileId | String? | FK to Profile |

The next due date is computed by `calculateNextDueDate()` in `src/lib/scheduleDates.ts`, which uses UTC date arithmetic so schedules do not drift across daylight-saving changes or skip short months.

### BudgetTemplate / BudgetTemplateItem
Saved budget configurations for quick application. `BudgetTemplate` has `name`, `description?`, and `profileId?`; each `BudgetTemplateItem` has `templateId` (cascade delete), `categoryId`, and `amount` (cents).

---

## Domain 4: Investments

### Asset
Investment holding (stocks, ETFs, crypto, property, superannuation).

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| symbol | String | Ticker (AAPL, BTC, etc.) |
| name | String | Full name |
| assetClass | String | `stock`, `etf`, `crypto`, `property`, `super`, `cash`, `other` |
| currency | String | Native currency (default AUD) |
| quantity | Float | Units held |
| costBasis | Int | Total cost (cents) |
| currentPrice | Int | Price per unit (cents) |
| isManual | Boolean | Manual (no auto-pricing) |
| annualDividend | Int | Estimated annual dividend (cents) |
| dividendYield | Float | As decimal (0.04 = 4%) |
| stakingYield | Float | Crypto staking yield |

**Relations:** Has many `AssetLot`.

### AssetLot
Individual purchase lot for capital gains tracking.

| Field | Type | Notes |
|-------|------|-------|
| id | String (CUID) | Primary key |
| assetId | String | FK to Asset |
| purchaseDate | DateTime | Buy date |
| units | Float | Units purchased |
| unitPrice | Int | Buy price per unit (cents) |
| totalCost | Int | Total cost incl. fees (cents) |
| brokerage | Int | Fees (cents) |
| soldUnits | Float | Units sold from this lot |
| soldDate | DateTime? | Date sold |
| salePrice | Int? | Sale price per unit (cents) |
| saleTotal | Int? | Total sale amount (cents) |
| capitalGain | Int? | Realized gain (cents) |
| cgtDiscount | Boolean | Held >12 months (50% AUS CGT discount) |

### AllocationTarget
Portfolio rebalancing target.

| Field | Type | Notes |
|-------|------|-------|
| assetClass | String | Asset class |
| targetPct | Float | Target as decimal (0.30 = 30%) |
| priority | Int | Rebalancing priority |
| profileId | String? | FK to Profile |

**Unique:** `[profileId, assetClass]`

---

## Domain 5: FIRE & Settings

### FireSettings
Financial Independence calculator configuration, one row per profile.

Key fields: `yearOfBirth`, `retirementAge`, `preservationAge`, `annualExpenses`, `withdrawalRate` (default 4%), `inflationRate` (default 2.5%), `expectedReturn` (default 7%), `annualSuperContrib`, `employerContribRate` (default 11.5% — Australian super), `fireNumber`, `coastFireNumber`.

### Settings
Application settings, one row per profile (looked up by `profileId`; IDs are CUIDs).

Key fields: `budgetName` (default "My Budget"), `currency` (AUD), `dateFormat` (DD/MM/YYYY), `startOfWeek` (1 = Monday), `theme` (`rarity`, `rarity-dark` or `kawaii`; anything else, including the column default `finance`, shows as Rarity), `toBeBudgeted` (Ready to Assign), `lastYnabSync`, `ynabBudgetId`, `ynabServerKnowledge` (delta sync cursor).

### ExchangeRate
Cached currency conversion rates.

| Field | Type | Notes |
|-------|------|-------|
| fromCurrency | String | Source currency |
| toCurrency | String | Target currency |
| rate | Float | Conversion rate |
| **Unique** | | `[fromCurrency, toCurrency]` |

### ApiIntegration
Stored API credentials (Binance, etc.): `provider`, `apiKey`, `apiSecret`, `enabled`, `lastSynced`, `profileId`. **Unique:** `[provider, profileId]`. Keys are stored as plain text; `GET /api/integrations` masks them and Binance credentials are never returned to the client.

### UpLink
Links one account to one Up account: `accountId` (**unique**, cascades), `upAccountId`, `upAccountName`, `syncFrom`, `lastSyncedAt`, `upBalance` (cents, without pending purchases). The access token is in `ApiIntegration` under provider `up`. Links are not part of backups.

### UpTransaction
One row for each settled Up transaction the sync has handled: `linkId`, `upId`, `status` (`imported`, `matched` or `review`), `date`, `amount`, `payee`, `memo`, `transactionId`. The row stays when the ledger transaction is deleted, so it is not imported again. A transaction matched to two entries has a second row whose `upId` ends in `#2`. **Unique:** `[linkId, upId]`, `transactionId`.

---

### Contributor
Someone who pays money into the budget: `name`, `matchText` (comma-separated text looked for in payee or memo), `shareAmount` in cents per `sharePeriod` (weekly, fortnightly, monthly) and `startMonth`. Payments are matched when read; nothing is stored on transactions.

## Migration History

| Migration | Date | Description |
|-----------|------|-------------|
| `20260726120000_init` | 2026-07-26 | Squashed baseline generated from the current 20-model schema |
| `20261223081645_up_bank_sync` | 2026-12-23 | Adds `UpLink` and `UpTransaction`; existing tables are unchanged |
| `20261228080000_contributors` | 2026-12-28 | Adds `Contributor`; existing tables are unchanged |

The earlier `20260202034301_init` migration no longer matched the schema and was replaced by this baseline (ISSUES.md CRIT-6). `npm test` builds the test database with `prisma migrate deploy` and fails if `schema.prisma` has changes with no migration, so every schema change needs `npx prisma migrate dev --name <change>`.

`npm run db:update` does the following for you, with a backup and checks. A database created earlier with `prisma db push` has no `_prisma_migrations` table. Back it up, then mark the baseline as applied once with `npx prisma migrate resolve --applied 20260726120000_init` before running `prisma migrate deploy` or `prisma migrate dev` against it.
