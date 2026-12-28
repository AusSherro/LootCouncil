import { SERIES, OTHER_COLOR } from '@/lib/chartColors';
import { formatCurrency } from '@/lib/utils';

export interface Asset {
    id: string;
    symbol: string;
    name: string;
    assetClass: string;
    currency: string;
    quantity: number;
    costBasis: number;
    currentPrice: number;
    isManual: boolean;
    dividendYield: number;
    stakingYield: number;
    totalUnits: number;
    totalCostBasis: number;
    currentValue: number;
    totalReturn: number;
    totalReturnPct: number;
    annualDividendIncome: number;
    lastUpdated: string;
    lots: AssetLot[];
    // AUD-converted values
    currentValueAUD: number;
    totalCostBasisAUD: number;
    totalReturnAUD: number;
}

export interface AssetLot {
    id: string;
    purchaseDate: string;
    units: number;
    unitPrice: number;
    totalCost: number;
    brokerage: number;
    soldUnits: number;
    remainingUnits: number;
    currentValue: number;
    unrealizedGain: number;
    isEligibleForDiscount: boolean;
    holdingDays: number;
}

export interface Allocation {
    assetClass: string;
    currentValue: number;
    currentPct: number;
    targetPct: number;
    deltaPct: number;
    deltaValue: number;
}

export interface InvestmentData {
    assets: Asset[];
    summary: {
        totalValue: number;
        totalCostBasis: number;
        totalReturn: number;
        totalReturnPct: number;
        totalDividends: number;
    };
    allocations: { assetClass: string; value: number; currentPct: number }[];
}

export interface AllocationData {
    allocations: Allocation[];
    totalValue: number;
    investNext: string | null;
    investNextAmount: number;
}

export interface NetWorthData {
    history: Array<{ month: string; netWorth: number; accountBalance?: number; assetValue?: number }>;
    currentNetWorth: number;
    accountBalance: number;
    assetValue: number;
}

export const ASSET_CLASSES = [
    { value: 'etf', label: 'ETFs', color: SERIES[2] },
    { value: 'stock', label: 'Stocks', color: SERIES[0] },
    { value: 'crypto', label: 'Crypto', color: SERIES[3] },
    { value: 'cash', label: 'Cash', color: SERIES[6] },
    { value: 'super', label: 'Super', color: SERIES[4] },
    { value: 'property', label: 'Property', color: SERIES[1] },
    { value: 'other', label: 'Other', color: OTHER_COLOR },
];

export function formatCurrencyShort(cents: number, currency = 'AUD'): string {
    return formatCurrency(cents, currency, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    });
}

export function formatPercent(decimal: number): string {
    return (decimal * 100).toFixed(1) + '%';
}

export function getAssetClassLabel(assetClass: string): string {
    return ASSET_CLASSES.find(c => c.value === assetClass)?.label ?? assetClass;
}

export function getAssetClassColor(assetClass: string): string {
    return ASSET_CLASSES.find(c => c.value === assetClass)?.color || OTHER_COLOR;
}
