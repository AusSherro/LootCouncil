'use client';

import { PiggyBank, Wand2, Undo2, ChevronRight, ChevronLeft, ChevronDown, Plus, Eye, EyeOff, MoreHorizontal, Edit3, X, GripVertical, Target, FileCheck2, Copy, Clock, Calculator, Zap, Search, LayoutGrid, List, DollarSign, ArrowDownUp, TrendingUp } from 'lucide-react';
import { useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import GoalProgress from '@/components/GoalProgress';
import GoalEditorModal from '@/components/GoalEditorModal';
import BudgetTemplatesModal from '@/components/BudgetTemplatesModal';
import BudgetFlowBar, { TierGem } from '@/components/BudgetFlowBar';
import { useSettings } from '@/components/SettingsProvider';
import BudgetTransferModal from '@/components/BudgetTransferModal';

// Pulls in recharts — only loaded once the user opens the forecast.
const ForecastModal = dynamic(() => import('@/components/ForecastModal'), { ssr: false });
import { useToast } from '@/components/Toast';
import { formatCurrency, toLocalMonthString } from '@/lib/utils';
import GoldCoinSpinner from '@/components/GoldCoinSpinner';
import ModalDialog from '@/components/ModalDialog';
import AnimatedNumber from '@/components/AnimatedNumber';
import { useApi } from '@/lib/useApi';
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragStartEvent,
    DragEndEvent,
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface Category {
    id: string;
    name: string;
    assigned: number;
    activity: number;
    available: number;
    goalType: string | null;
    goalAmount: number | null;
    goalDueDate: string | null;
    goalPercentageComplete: number | null;
    goalUnderFunded: number | null;
    goalOverallFunded: number | null;
    goalOverallLeft: number | null;
    isInflow?: boolean;
    spendingTrend?: number[];
    previousActivity?: number;
}

interface CategoryGroup {
    id: string;
    name: string;
    isHidden?: boolean;
    isInflow?: boolean;
    categories: Category[];
}

interface BudgetData {
    month: string;
    groups: CategoryGroup[];
    totals: {
        readyToAssign: number;
        assigned: number;
        activity: number;
        available: number;
    };
}

function formatMonth(monthStr: string): string {
    const [year, month] = monthStr.split('-');
    const date = new Date(parseInt(year), parseInt(month) - 1);
    return date.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
}

import { rankGroups, type Tier } from '@/lib/budgetTiers';
import { hasLootTiers } from '@/lib/themes';
import { getMonthOffset } from '@/lib/budgetUtils';

// AnimatedNumber passes in-between values, so round to whole cents before formatting
const formatCents = (cents: number) => formatCurrency(Math.round(cents));

interface CategoryRowProps {
    category: Category;
    month: string;
    onUpdate: () => void;
    onHide: (id: string, hide: boolean) => void;
    onRename: (id: string, name: string) => void;
    onGoalClick: (category: Category) => void;
    onMoveMoney?: (categoryId: string) => void;
    onCoverOverspent?: (categoryId: string) => void;
    onError?: (message: string) => void;
    isHidden?: boolean;
    isDragging?: boolean;
    isCompact?: boolean;
}

function CategoryRow({ category, month, onUpdate, onHide, onRename, onGoalClick, onMoveMoney, onCoverOverspent, onError, isHidden, isDragging, isCompact }: CategoryRowProps) {
    const { showToast } = useToast();
    const [editing, setEditing] = useState(false);
    const [assignedInput, setAssignedInput] = useState((category.assigned / 100).toFixed(2));
    const [showMenu, setShowMenu] = useState(false);
    const [showQuickActions, setShowQuickActions] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const [nameInput, setNameInput] = useState(category.name);
    const [quickLoading, setQuickLoading] = useState(false);

    async function handleQuickAction(action: string) {
        setQuickLoading(true);
        try {
            const res = await fetch('/api/budget/quick-actions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, categoryId: category.id, month }),
            });
            if (!res.ok) throw new Error('Quick action failed');
            onUpdate();
        } catch (err) {
            console.error('Quick action failed:', err);
            onError?.(`Quick action failed for "${category.name}". Please try again.`);
        } finally {
            setQuickLoading(false);
            setShowQuickActions(false);
        }
    }

    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
    } = useSortable({ id: category.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
    };

    async function handleSave() {
        const amount = parseFloat(assignedInput);
        if (isNaN(amount)) return;

        try {
            const res = await fetch('/api/budget', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    categoryId: category.id,
                    month,
                    amount,
                }),
            });
            if (!res.ok) {
                const data = await res.json().catch(() => null);
                throw new Error(data?.error || 'Failed to save budget assignment');
            }
            // FEAT-9: warn when this assignment leaves the category overspent.
            // Toast only when newly overspent (avoid spamming on every edit of an
            // already-overspent category).
            const data = await res.json();
            if (typeof data?.available === 'number' && data.available < 0 && category.available >= 0) {
                showToast(
                    `${category.name} is overspent by ${formatCurrency(Math.abs(data.available))}`,
                    'warning'
                );
            }
            setEditing(false);
            onUpdate();
        } catch (err) {
            console.error('Failed to save budget:', err);
            const message = err instanceof Error ? err.message : 'Failed to save budget assignment';
            onError?.(message);
            if (!onError) showToast(message, 'error');
        }
    }

    function handleRenameClick() {
        setShowMenu(false);
        setNameInput(category.name);
        setRenaming(true);
    }

    function handleRenameSave() {
        if (nameInput.trim() && nameInput !== category.name) {
            onRename(category.id, nameInput.trim());
        }
        setRenaming(false);
    }

    // Colour means something here: green chip = money to spend, red chip = overspent
    const availableColor = category.available < 0 ? 'bg-danger/12 text-danger' :
        category.available > 0 ? 'bg-success/12 text-success' : 'text-neutral';

    const compactClass = isCompact 
        ? 'py-1 text-xs min-h-0' 
        : 'py-2 text-sm';

    return (
        <div 
            ref={setNodeRef}
            style={style}
            className={`grid grid-cols-[minmax(0,1fr)_88px_88px] px-3 lg:px-0 lg:grid-cols-[24px_1fr_120px_120px_140px_40px] items-center border-b border-border/50 group hover:bg-background-tertiary/50 ${isHidden ? 'opacity-50' : ''} ${compactClass}`}
        >
            <div 
                className="hidden lg:flex items-center justify-center cursor-grab active:cursor-grabbing"
                {...attributes}
                {...listeners}
            >
                <GripVertical className={`${isCompact ? 'w-3 h-3' : 'w-4 h-4'} text-neutral opacity-0 group-hover:opacity-100 transition-opacity`} />
            </div>
            <div className="flex min-w-0 flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:gap-2">
                {renaming ? (
                    <input
                        type="text"
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        onBlur={handleRenameSave}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameSave();
                            if (e.key === 'Escape') setRenaming(false);
                        }}
                        className={`input ${isCompact ? 'text-xs py-0.5 px-1 w-40' : 'text-sm py-1 px-2 w-48'}`}
                        autoFocus
                    />
                ) : (
                    <span 
                        className="text-foreground cursor-pointer hover:text-gold transition-colors truncate max-w-full min-w-0"
                        onDoubleClick={() => {
                            setNameInput(category.name);
                            setRenaming(true);
                        }}
                        title="Double-click to rename"
                    >
                        {category.name}
                    </span>
                )}
                {!isCompact && category.goalType ? (
                    <button
                        type="button"
                        onClick={() => onGoalClick(category)}
                        className="hover:opacity-80 transition-opacity cursor-pointer flex-shrink-0"
                    >
                        <GoalProgress
                            goalType={category.goalType}
                            goalTarget={category.goalAmount}
                            goalDueDate={category.goalDueDate}
                            goalPercentageComplete={category.goalPercentageComplete}
                            goalUnderFunded={category.goalUnderFunded}
                            goalOverallFunded={category.goalOverallFunded}
                            goalOverallLeft={category.goalOverallLeft}
                            available={category.available}
                            assigned={category.assigned}
                        />
                    </button>
                ) : !isCompact ? (
                    <button
                        type="button"
                        onClick={() => onGoalClick(category)}
                        className="hidden sm:flex opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-xs text-neutral hover:text-gold items-center gap-1 transition-all flex-shrink-0"
                    >
                        <Target className="w-3 h-3" />
                        Set goal
                    </button>
                ) : null}
                {isHidden && <EyeOff className={`${isCompact ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-neutral flex-shrink-0`} />}
            </div>
            <div className="text-right relative">
                {editing ? (
                    <input
                        type="number"
                        value={assignedInput}
                        onChange={(e) => setAssignedInput(e.target.value)}
                        onBlur={handleSave}
                        onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                        className={`input w-24 text-right ${isCompact ? 'text-xs py-0.5' : 'text-sm py-1'}`}
                        autoFocus
                    />
                ) : (
                    <div className="flex items-center justify-end gap-1">
                        {!isCompact && (
                            <button
                                onClick={() => setShowQuickActions(!showQuickActions)}
                                className="opacity-0 group-hover:opacity-100 p-1 hover:bg-background-tertiary rounded transition-opacity"
                                title="Quick budget actions"
                                disabled={quickLoading}
                            >
                                <Zap className={`w-3 h-3 text-gold ${quickLoading ? 'animate-spin' : ''}`} />
                            </button>
                        )}
                        <button
                            onClick={() => {
                                if (category.assigned === 0) setAssignedInput('');
                                setEditing(true);
                            }}
                            className="text-foreground hover:text-gold transition-colors"
                        >
                            {formatCurrency(category.assigned)}
                        </button>
                    </div>
                )}
                {showQuickActions && (
                    <div className="animate-slide-down absolute right-0 top-full z-[60] bg-background-secondary border border-border rounded-lg shadow-lg py-1 min-w-[180px] mt-1">
                        <button
                            onClick={() => handleQuickAction('lastMonth')}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2"
                        >
                            <Clock className="w-4 h-4" />
                            Budget Last Month
                        </button>
                        <button
                            onClick={() => handleQuickAction('average')}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2"
                        >
                            <Calculator className="w-4 h-4" />
                            Budget Average (3mo)
                        </button>
                        {category.goalType && (
                            <button
                                onClick={() => handleQuickAction('underfunded')}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2"
                            >
                                <Target className="w-4 h-4" />
                                Budget Underfunded
                            </button>
                        )}
                        <button
                            onClick={() => handleQuickAction('clear')}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2 text-neutral"
                        >
                            <X className="w-4 h-4" />
                            Clear Assignment
                        </button>
                    </div>
                )}
            </div>
            <div className={`hidden lg:block text-right tabular-nums ${category.activity !== 0 ? 'text-foreground' : 'text-neutral'}`}>
                {formatCurrency(category.activity)}
            </div>
            <div className="flex items-center justify-end">
                <span className={`inline-flex items-center rounded-full font-medium tabular-nums ${isCompact ? 'px-1.5' : 'px-2 py-0.5'} ${availableColor}`}>
                {category.available !== 0 ? (
                    <button
                        onClick={() => category.available < 0 ? onCoverOverspent?.(category.id) : onMoveMoney?.(category.id)}
                        className="hover:underline cursor-pointer transition-colors"
                        title={category.available < 0 ? 'Cover overspending' : 'Move money'}
                    >
                        <AnimatedNumber value={category.available} formatFn={formatCents} />
                    </button>
                ) : (
                    formatCurrency(category.available)
                )}
                </span>
            </div>
            <div className="relative hidden lg:block">
                <button
                    onClick={() => setShowMenu(!showMenu)}
                    className="opacity-0 group-hover:opacity-100 p-1 hover:bg-background-tertiary rounded"
                >
                    <MoreHorizontal className="w-4 h-4 text-neutral" />
                </button>
                {showMenu && (
                    <div className="animate-slide-down absolute right-0 top-full z-[60] bg-background-secondary border border-border rounded-lg shadow-lg py-1 min-w-[140px]">
                        <button
                            onClick={() => { onMoveMoney?.(category.id); setShowMenu(false); }}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2"
                        >
                            <ArrowDownUp className="w-4 h-4" />
                            Move money
                        </button>
                        <button
                            onClick={handleRenameClick}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2"
                        >
                            <Edit3 className="w-4 h-4" />
                            Rename
                        </button>
                        <button
                            onClick={() => { onHide(category.id, !isHidden); setShowMenu(false); }}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2"
                        >
                            {isHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                            {isHidden ? 'Show' : 'Hide'}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

interface GroupSectionProps {
    group: CategoryGroup;
    month: string;
    onUpdate: () => void;
    onHideCategory: (id: string, hide: boolean) => void;
    onHideGroup: (id: string, hide: boolean) => void;
    onRenameCategory: (id: string, name: string) => void;
    onRenameGroup: (id: string, name: string) => void;
    onGoalClick: (category: Category) => void;
    onMoveMoney?: (categoryId: string) => void;
    onCoverOverspent?: (categoryId: string) => void;
    onError?: (message: string) => void;
    showHidden: boolean;
    activeId: string | null;
    isCompact?: boolean;
    searchQuery?: string;
    /** Rarity theme only: the group's loot tier */
    tier?: Tier;
}

function CategoryGroupSection({ group, tier, month, onUpdate, onHideCategory, onHideGroup, onRenameCategory, onRenameGroup, onGoalClick, onMoveMoney, onCoverOverspent, onError, showHidden, activeId, isCompact, searchQuery }: GroupSectionProps) {
    const [showMenu, setShowMenu] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const [nameInput, setNameInput] = useState(group.name);
    const totalAssigned = group.categories.reduce((sum, c) => sum + c.assigned, 0);
    const totalActivity = group.categories.reduce((sum, c) => sum + c.activity, 0);
    const totalAvailable = group.categories.reduce((sum, c) => sum + c.available, 0);

    function handleRenameClick() {
        setShowMenu(false);
        setNameInput(group.name);
        setRenaming(true);
    }

    function handleRenameSave() {
        if (nameInput.trim() && nameInput !== group.name) {
            onRenameGroup(group.id, nameInput.trim());
        }
        setRenaming(false);
    }

    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
    } = useSortable({ id: `group-${group.id}` });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
    };

    // Skip Inflow groups in main display (they're handled separately) 
    if (group.isInflow && !showHidden) return null;

    // Group totals are subtotals: ink, red only when the group is overspent overall
    const availableColor = totalAvailable < 0 ? 'text-danger' : 'text-foreground';

    const categoryIds = group.categories.map(c => c.id);

    const compactClass = isCompact 
        ? 'py-1 text-xs' 
        : 'py-2 text-sm';

    return (
        <div ref={setNodeRef} style={style} className={`${isCompact ? 'mb-1' : 'mb-2'} ${group.isHidden ? 'opacity-50' : ''}`}>
            <div 
                className={`grid grid-cols-[minmax(0,1fr)_88px_88px] px-3 lg:px-0 lg:grid-cols-[24px_1fr_120px_120px_140px_40px] items-center bg-background-tertiary sticky top-0 z-10 group cursor-pointer hover:bg-background-tertiary/80 ${compactClass}`}
            >
                <div 
                    className="hidden lg:flex items-center justify-center cursor-grab active:cursor-grabbing"
                    {...attributes}
                    {...listeners}
                >
                    <GripVertical className={`${isCompact ? 'w-3 h-3' : 'w-4 h-4'} text-neutral opacity-0 group-hover:opacity-100 transition-opacity`} />
                </div>
                <div className="flex items-center gap-2" onClick={() => !renaming && setCollapsed(!collapsed)}>
                    <ChevronDown className={`${isCompact ? 'w-3 h-3' : 'w-4 h-4'} text-neutral transition-transform ${collapsed ? '-rotate-90' : ''}`} />
                    {tier && <TierGem tier={tier} />}
                    {renaming ? (
                        <input
                            type="text"
                            value={nameInput}
                            onChange={(e) => setNameInput(e.target.value)}
                            onBlur={handleRenameSave}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') handleRenameSave();
                                if (e.key === 'Escape') setRenaming(false);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className={`input ${isCompact ? 'text-xs py-0.5 px-1 w-40' : 'text-sm py-1 px-2 w-48'} font-semibold`}
                            autoFocus
                        />
                    ) : (
                        <span 
                            className="text-foreground font-semibold cursor-pointer"
                            onDoubleClick={(e) => {
                                e.stopPropagation();
                                setNameInput(group.name);
                                setRenaming(true);
                            }}
                            title="Double-click to rename"
                        >
                            {group.name}
                        </span>
                    )}
                    {group.isHidden && <EyeOff className={`${isCompact ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-neutral`} />}
                    {group.isInflow && <span className="text-xs bg-info/20 text-info px-2 py-0.5 rounded">Inflow</span>}
                </div>
                <div className="text-right font-medium tabular-nums">{formatCurrency(totalAssigned)}</div>
                <div className="hidden lg:block text-right font-medium tabular-nums">{formatCurrency(totalActivity)}</div>
                {/* pr-2 lines the figure up with the category chips' text */}
                <div className={`text-right font-semibold tabular-nums pr-2 ${availableColor}`}>{formatCurrency(totalAvailable)}</div>
                <div className="relative hidden lg:block" onClick={(e) => e.stopPropagation()}>
                    <button
                        onClick={() => setShowMenu(!showMenu)}
                        className="opacity-0 group-hover:opacity-100 p-1 hover:bg-background-tertiary rounded"
                    >
                        <MoreHorizontal className="w-4 h-4 text-neutral" />
                    </button>
                    {showMenu && (
                        <div className="animate-slide-down absolute right-0 top-full z-[60] bg-background-secondary border border-border rounded-lg shadow-lg py-1 min-w-[140px]">
                            <button
                                onClick={handleRenameClick}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2"
                            >
                                <Edit3 className="w-4 h-4" />
                                Rename
                            </button>
                            <button
                                onClick={() => { onHideGroup(group.id, !group.isHidden); setShowMenu(false); }}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2"
                            >
                                {group.isHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                                {group.isHidden ? 'Show Group' : 'Hide Group'}
                            </button>
                        </div>
                    )}
                </div>
            </div>
            {!collapsed && (
                <SortableContext items={categoryIds} strategy={verticalListSortingStrategy}>
                    {group.categories
                        .filter(cat => !searchQuery || cat.name.toLowerCase().includes(searchQuery.toLowerCase()))
                        .map((category) => (
                        <CategoryRow
                            key={category.id}
                            category={category}
                            month={month}
                            onUpdate={onUpdate}
                            onHide={onHideCategory}
                            onRename={onRenameCategory}
                            onGoalClick={onGoalClick}
                            onMoveMoney={onMoveMoney}
                            onCoverOverspent={onCoverOverspent}
                            onError={onError}
                            isHidden={group.isHidden}
                            isDragging={activeId === category.id}
                            isCompact={isCompact}
                        />
                    ))}
                </SortableContext>
            )}
        </div>
    );
}

interface CreateModalProps {
    isOpen: boolean;
    onClose: () => void;
    groups: CategoryGroup[];
    onCreated: () => void;
}

function CreateModal({ isOpen, onClose, groups, onCreated }: CreateModalProps) {
    const [type, setType] = useState<'category' | 'group'>('category');
    const [name, setName] = useState('');
    const [groupId, setGroupId] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleCreate() {
        if (!name.trim()) return;
        if (type === 'category' && !groupId) return;

        setSaving(true);
        setError(null);
        try {
            const res = await fetch('/api/categories', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type,
                    name: name.trim(),
                    ...(type === 'category' && { groupId }),
                }),
            });
            if (!res.ok) {
                const data = await res.json().catch(() => null);
                throw new Error(data?.error || 'Failed to create item');
            }
            setName('');
            setGroupId('');
            onClose();
            onCreated();
        } catch (err) {
            console.error('Failed to create:', err);
            setError(err instanceof Error ? err.message : 'Failed to create item');
        } finally {
            setSaving(false);
        }
    }

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 modal-backdrop flex items-center justify-center z-[70] animate-fade-in" onClick={onClose}>
            <ModalDialog
                isOpen={isOpen}
                onClose={onClose}
                aria-label="Create category or category group"
                className="bg-background-secondary rounded-xl p-6 w-full max-w-96 mx-4 shadow-xl animate-scale-in"
            >
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold text-foreground">Create new</h3>
                    <button onClick={onClose} aria-label="Close" className="text-neutral hover:text-foreground">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="flex gap-2 mb-4">
                    <button
                        onClick={() => setType('category')}
                        className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${type === 'category' ? 'bg-gold text-background' : 'bg-background-tertiary text-foreground'}`}
                    >
                        Category
                    </button>
                    <button
                        onClick={() => setType('group')}
                        className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${type === 'group' ? 'bg-gold text-background' : 'bg-background-tertiary text-foreground'}`}
                    >
                        Category Group
                    </button>
                </div>

                <div className="space-y-4">
                    {error && (
                        <div className="p-3 bg-danger/20 border border-danger/30 rounded-lg text-danger text-sm">
                            {error}
                        </div>
                    )}
                    <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={type === 'group' ? 'Group name...' : 'Category name...'}
                        className="input w-full"
                        data-autofocus
                    />

                    {type === 'category' && (
                        <select
                            value={groupId}
                            onChange={(e) => setGroupId(e.target.value)}
                            className="input w-full"
                        >
                            <option value="">Select a group...</option>
                            {groups.filter(g => !g.isInflow).map((g) => (
                                <option key={g.id} value={g.id}>{g.name}</option>
                            ))}
                        </select>
                    )}

                    <button
                        onClick={handleCreate}
                        disabled={saving || !name.trim() || (type === 'category' && !groupId)}
                        className="btn btn-primary w-full"
                    >
                        {saving ? 'Creating...' : 'Create'}
                    </button>
                </div>
            </ModalDialog>
        </div>
    );
}

export default function BudgetPage() {
    const { settings } = useSettings();
    const { showToast } = useToast();
    const [currentMonth, setCurrentMonth] = useState(() => toLocalMonthString());
    const [showHidden, setShowHidden] = useState(false);
    const budgetQuery = useApi<BudgetData>(`/api/budget?month=${currentMonth}&showHidden=${showHidden}`, {
        onError: err => console.error('Failed to fetch budget:', err),
    });
    const loading = budgetQuery.isLoading;
    // Only use data if it has the expected structure
    const budgetData = budgetQuery.data?.totals ? budgetQuery.data : null;
    const { mutate: mutateBudget } = budgetQuery;
    const fetchBudget = useCallback(() => {
        void mutateBudget();
    }, [mutateBudget]);
    // Optimistic local update (drag-and-drop); the server is the source of truth
    const setBudgetData = useCallback((next: BudgetData) => {
        void mutateBudget(next, { revalidate: false });
    }, [mutateBudget]);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [editingGoal, setEditingGoal] = useState<Category | null>(null);
    const [autoAssigning, setAutoAssigning] = useState(false);
    const [lastAutoAssign, setLastAutoAssign] = useState<{ month: string; categories: { categoryId: string; amount: number }[] } | null>(null);
    const [showTemplates, setShowTemplates] = useState(false);
    const [copyingBudget, setCopyingBudget] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isCompact, setIsCompact] = useState(false);
    const [fundingUnderfunded, setFundingUnderfunded] = useState(false);
    const [showTransferModal, setShowTransferModal] = useState(false);
    const [transferFromId, setTransferFromId] = useState<string | undefined>();
    const [transferToId, setTransferToId] = useState<string | undefined>();
    const [showForecastModal, setShowForecastModal] = useState(false);

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8, // Require 8px movement before dragging starts
            },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    const [monthDirection, setMonthDirection] = useState<'back' | 'forward' | null>(null);
    const prevMonth = () => { setMonthDirection('back'); setCurrentMonth(getMonthOffset(currentMonth, -1)); };
    const nextMonth = () => { setMonthDirection('forward'); setCurrentMonth(getMonthOffset(currentMonth, 1)); };

    async function handleAutoAssign() {
        if (autoAssigning) return;
        setAutoAssigning(true);
        
        try {
            const res = await fetch('/api/budget/auto-assign', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ month: currentMonth }),
            });
            
            const data = await res.json();
            
            if (res.ok && data.success) {
                // Save the assignment for undo
                if (data.categories?.length > 0) {
                    setLastAutoAssign({
                        month: currentMonth,
                        categories: data.categories.map((c: { categoryId: string; amount: number }) => ({
                            categoryId: c.categoryId,
                            amount: c.amount,
                        })),
                    });
                }
                // Refresh budget to show updated assignments
                fetchBudget();
            } else {
                console.error('Auto-assign failed:', data.error);
            }
        } catch (err) {
            console.error('Failed to auto-assign:', err);
        } finally {
            setAutoAssigning(false);
        }
    }

    async function handleUndoAutoAssign() {
        if (!lastAutoAssign) return;
        try {
            const res = await fetch('/api/budget/auto-assign', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(lastAutoAssign),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setLastAutoAssign(null);
                fetchBudget();
            } else {
                console.error('Undo auto-assign failed:', data.error);
            }
        } catch (err) {
            console.error('Failed to undo auto-assign:', err);
        }
    }

    async function handleCopyLastMonth() {
        if (copyingBudget) return;
        setCopyingBudget(true);

        const lastMonth = getMonthOffset(currentMonth, -1);

        try {
            const res = await fetch('/api/budget/copy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sourceMonth: lastMonth,
                    targetMonth: currentMonth,
                }),
            });

            if (res.ok) {
                fetchBudget();
            }
        } catch (err) {
            console.error('Failed to copy budget:', err);
        } finally {
            setCopyingBudget(false);
        }
    }

    // Calculate underfunded categories
    const underfundedCategories = budgetData?.groups.flatMap(g => 
        g.categories.filter(c => c.goalUnderFunded && c.goalUnderFunded > 0)
    ) || [];
    const totalUnderfunded = underfundedCategories.reduce((sum, c) => sum + (c.goalUnderFunded || 0), 0);

    async function handleFundUnderfunded() {
        if (fundingUnderfunded || underfundedCategories.length === 0) return;
        setFundingUnderfunded(true);

        try {
            // Fund each underfunded category
            for (const category of underfundedCategories) {
                const newAmount = category.assigned + (category.goalUnderFunded || 0);
                await fetch('/api/budget', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        categoryId: category.id,
                        month: currentMonth,
                        amount: newAmount / 100,
                    }),
                });
            }
            fetchBudget();
        } catch (err) {
            console.error('Failed to fund underfunded:', err);
        } finally {
            setFundingUnderfunded(false);
        }
    }

    async function handleHideCategory(id: string, hide: boolean) {
        try {
            await fetch('/api/categories', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'category',
                    id,
                    updates: { isHidden: hide },
                }),
            });
            fetchBudget();
        } catch (err) {
            console.error('Failed to hide category:', err);
        }
    }

    async function handleHideGroup(id: string, hide: boolean) {
        try {
            await fetch('/api/categories', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'group',
                    id,
                    updates: { isHidden: hide },
                }),
            });
            fetchBudget();
        } catch (err) {
            console.error('Failed to hide group:', err);
        }
    }

    async function handleRenameCategory(id: string, name: string) {
        try {
            await fetch('/api/categories', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'category',
                    id,
                    updates: { name },
                }),
            });
            fetchBudget();
        } catch (err) {
            console.error('Failed to rename category:', err);
        }
    }

    async function handleRenameGroup(id: string, name: string) {
        try {
            await fetch('/api/categories', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'group',
                    id,
                    updates: { name },
                }),
            });
            fetchBudget();
        } catch (err) {
            console.error('Failed to rename group:', err);
        }
    }

    function handleDragStart(event: DragStartEvent) {
        setActiveId(event.active.id as string);
    }

    function handleDragEnd(event: DragEndEvent) {
        const { active, over } = event;
        setActiveId(null);

        if (!over || active.id === over.id || !budgetData) return;

        const activeIdStr = active.id as string;
        const overIdStr = over.id as string;

        // Check if dragging groups
        if (activeIdStr.startsWith('group-') && overIdStr.startsWith('group-')) {
            const activeGroupId = activeIdStr.replace('group-', '');
            const overGroupId = overIdStr.replace('group-', '');

            const oldIndex = budgetData.groups.findIndex(g => g.id === activeGroupId);
            const newIndex = budgetData.groups.findIndex(g => g.id === overGroupId);

            if (oldIndex !== -1 && newIndex !== -1) {
                const newGroups = arrayMove(budgetData.groups, oldIndex, newIndex);
                setBudgetData({ ...budgetData, groups: newGroups });

                // Update sort order on server
                updateGroupOrder(newGroups.map((g, i) => ({ id: g.id, sortOrder: i })));
            }
            return;
        }

        // Find which groups the categories belong to
        let sourceGroup: CategoryGroup | null = null;
        let destGroup: CategoryGroup | null = null;

        for (const group of budgetData.groups) {
            if (group.categories.some(c => c.id === activeIdStr)) {
                sourceGroup = group;
            }
            if (group.categories.some(c => c.id === overIdStr)) {
                destGroup = group;
            }
        }

        if (!sourceGroup) return;

        // If dropping within the same group
        if (sourceGroup === destGroup && destGroup) {
            const oldIndex = sourceGroup.categories.findIndex(c => c.id === activeIdStr);
            const newIndex = sourceGroup.categories.findIndex(c => c.id === overIdStr);

            if (oldIndex !== -1 && newIndex !== -1) {
                const newCategories = arrayMove(sourceGroup.categories, oldIndex, newIndex);
                const newGroups = budgetData.groups.map(g =>
                    g.id === sourceGroup!.id ? { ...g, categories: newCategories } : g
                );
                setBudgetData({ ...budgetData, groups: newGroups });

                // Update sort order on server
                updateCategoryOrder(
                    newCategories.map((c, i) => ({ id: c.id, sortOrder: i, groupId: sourceGroup!.id }))
                );
            }
        } else if (destGroup) {
            // Moving to a different group
            const category = sourceGroup.categories.find(c => c.id === activeIdStr);
            if (!category) return;

            const newSourceCategories = sourceGroup.categories.filter(c => c.id !== activeIdStr);
            const overIndex = destGroup.categories.findIndex(c => c.id === overIdStr);
            const newDestCategories = [
                ...destGroup.categories.slice(0, overIndex + 1),
                category,
                ...destGroup.categories.slice(overIndex + 1),
            ];

            const newGroups = budgetData.groups.map(g => {
                if (g.id === sourceGroup!.id) return { ...g, categories: newSourceCategories };
                if (g.id === destGroup!.id) return { ...g, categories: newDestCategories };
                return g;
            });
            setBudgetData({ ...budgetData, groups: newGroups });

            // Update on server - move category to new group
            updateCategoryOrder(
                newDestCategories.map((c, i) => ({ id: c.id, sortOrder: i, groupId: destGroup!.id }))
            );
        }
    }

    async function updateGroupOrder(orders: { id: string; sortOrder: number }[]) {
        try {
            await fetch('/api/categories', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: 'groups', orders }),
            });
        } catch (err) {
            console.error('Failed to update group order:', err);
            fetchBudget(); // Revert on error
        }
    }

    async function updateCategoryOrder(orders: { id: string; sortOrder: number; groupId: string }[]) {
        try {
            await fetch('/api/categories', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: 'categories', orders }),
            });
        } catch (err) {
            console.error('Failed to update category order:', err);
            fetchBudget(); // Revert on error
        }
    }

    // The Rarity themes colour each group by its share of the month's money
    const ranking = hasLootTiers(settings?.theme) && budgetData
        ? rankGroups(budgetData.groups, budgetData.totals.readyToAssign)
        : null;

    return (
        <div className="p-4 lg:p-8 animate-slide-up">
            {(() => {
                // Toolbar buttons share one quiet style; colour is saved for money states
                const toolBtn = 'flex items-center justify-center gap-2 h-9 px-3 rounded-lg text-sm border border-border bg-background-secondary text-foreground hover:bg-background-tertiary hover:border-border-hover transition-colors disabled:opacity-50';
                const rta = budgetData?.totals?.readyToAssign ?? 0;
                const assignedTotal = budgetData?.totals?.assigned ?? 0;
                const activityTotal = budgetData?.totals?.activity ?? 0;
                const totalIncome = Math.max(0, rta + assignedTotal);
                const overspentCats = budgetData?.groups.flatMap(g =>
                    g.categories.filter(c => c.available < 0)
                ) || [];
                const overspentAmt = overspentCats.reduce((sum, c) => sum + Math.abs(c.available), 0);
                const summaryReady = !loading && !!budgetData;
                const rtaLabel = rta < 0 ? 'Assigned more than you have' : rta === 0 ? 'Every dollar has a job' : 'Ready to assign';
                const rtaColor = rta < 0 ? 'text-danger' : rta > 0 ? 'text-success' : 'text-foreground';

                return (
                    <>
                        {/* Header: the month is the title; Ready to Assign is the figure that matters */}
                        <header className="mb-6 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                            <div className="flex items-center gap-1 -ml-2">
                                <button onClick={prevMonth} aria-label="Previous month" className="flex items-center justify-center h-9 w-9 rounded-lg text-neutral hover:text-foreground hover:bg-background-tertiary transition-colors">
                                    <ChevronLeft className="w-5 h-5" />
                                </button>
                                <h1 className="ledger-title text-3xl lg:text-[2.75rem] min-w-[9ch] text-center">
                                    <span className="sr-only">Budget for </span>
                                    <span key={currentMonth} className={`inline-block ${monthDirection ? `animate-page-${monthDirection}` : ''}`}>
                                        {formatMonth(currentMonth)}
                                    </span>
                                </h1>
                                <button onClick={nextMonth} aria-label="Next month" className="flex items-center justify-center h-9 w-9 rounded-lg text-neutral hover:text-foreground hover:bg-background-tertiary transition-colors">
                                    <ChevronRight className="w-5 h-5" />
                                </button>
                            </div>

                            {summaryReady ? (
                                <div className="flex items-end gap-3 lg:justify-end">
                                    <div className="lg:text-right">
                                        <p className="text-sm text-neutral">{rtaLabel}</p>
                                        <p className={`font-display text-4xl lg:text-5xl font-semibold leading-tight tabular-nums ${rtaColor}`} style={{ fontVariationSettings: '"opsz" 96' }}>
                                            <span className="ledger-total"><AnimatedNumber value={rta} formatFn={formatCents} /></span>
                                        </p>
                                    </div>
                                    {rta > 0 && (
                                        <button onClick={handleAutoAssign} disabled={autoAssigning} className={`${toolBtn} mb-1`} title="Assign to goals that still need money">
                                            <Wand2 className={`w-4 h-4 shrink-0 ${autoAssigning ? 'animate-spin' : ''}`} />
                                            {autoAssigning ? 'Assigning…' : 'Auto-assign'}
                                        </button>
                                    )}
                                    {lastAutoAssign && (
                                        <button onClick={handleUndoAutoAssign} className={`${toolBtn} mb-1`} title="Undo last auto-assign">
                                            <Undo2 className="w-4 h-4 shrink-0" />
                                            Undo
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <div className="flex flex-col gap-2 lg:items-end" aria-busy="true" aria-label="Loading ready to assign">
                                    <div className="h-4 w-28 rounded skeleton-shimmer" />
                                    <div className="h-11 w-48 rounded-lg skeleton-shimmer" />
                                </div>
                            )}
                        </header>

                        {/* Where the month's money went */}
                        <div className="mb-6">
                            {summaryReady ? (
                                <BudgetFlowBar
                                    totalIncome={totalIncome}
                                    assigned={assignedTotal}
                                    readyToAssign={rta}
                                    activity={activityTotal}
                                    overspentTotal={overspentAmt}
                                    overspentCount={overspentCats.length}
                                    slices={ranking?.slices}
                                />
                            ) : (
                                <div className="py-4 border-y border-border" aria-hidden="true">
                                    <div className="h-2.5 w-full rounded-full skeleton-shimmer" />
                                </div>
                            )}
                        </div>

                        {/* Controls — wrap on small screens; on desktop the search box shrinks instead */}
                        <div className="mb-3 flex flex-wrap xl:flex-nowrap items-center gap-2">
                            <div className="relative w-56 min-w-28 shrink">
                                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral" />
                                <input
                                    type="text"
                                    placeholder="Search categories"
                                    aria-label="Search categories"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="input pl-9 pr-3 h-9 w-full text-sm"
                                />
                                {searchQuery && (
                                    <button
                                        onClick={() => setSearchQuery('')}
                                        aria-label="Clear search"
                                        className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral hover:text-foreground"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                )}
                            </div>

                            <div className="flex items-center rounded-lg h-9 p-1 border border-border bg-background-secondary" role="group" aria-label="Row density">
                                <button
                                    onClick={() => setIsCompact(false)}
                                    aria-pressed={!isCompact}
                                    className={`flex items-center justify-center w-7 h-7 rounded ${!isCompact ? 'bg-background-tertiary text-foreground' : 'text-neutral hover:text-foreground'}`}
                                    title="Comfortable view"
                                >
                                    <LayoutGrid className="w-4 h-4" />
                                </button>
                                <button
                                    onClick={() => setIsCompact(true)}
                                    aria-pressed={isCompact}
                                    className={`flex items-center justify-center w-7 h-7 rounded ${isCompact ? 'bg-background-tertiary text-foreground' : 'text-neutral hover:text-foreground'}`}
                                    title="Compact view"
                                >
                                    <List className="w-4 h-4" />
                                </button>
                            </div>

                            <div className="hidden xl:block w-px h-6 bg-border mx-1" aria-hidden="true" />

                            <button onClick={handleCopyLastMonth} disabled={copyingBudget} className={toolBtn} title="Copy last month's assigned amounts">
                                <Copy className={`w-4 h-4 shrink-0 text-neutral ${copyingBudget ? 'animate-spin' : ''}`} />
                                <span className="hidden xl:inline whitespace-nowrap">{copyingBudget ? 'Copying…' : 'Copy last month'}</span>
                            </button>

                            <button onClick={() => { setTransferFromId(undefined); setTransferToId(undefined); setShowTransferModal(true); }} className={toolBtn} title="Move money between categories">
                                <ArrowDownUp className="w-4 h-4 shrink-0 text-neutral" />
                                <span className="hidden xl:inline whitespace-nowrap">Move money</span>
                            </button>

                            {underfundedCategories.length > 0 && (
                                <button
                                    onClick={handleFundUnderfunded}
                                    disabled={fundingUnderfunded || rta < totalUnderfunded}
                                    className={toolBtn}
                                    title={`Fund ${underfundedCategories.length} goals that still need money (${formatCurrency(totalUnderfunded)})`}
                                >
                                    <DollarSign className={`w-4 h-4 shrink-0 text-warning ${fundingUnderfunded ? 'animate-spin' : ''}`} />
                                    <span className="hidden xl:inline whitespace-nowrap">Fund goals <span className="text-warning font-medium">{underfundedCategories.length}</span></span>
                                </button>
                            )}

                            <button onClick={() => setShowForecastModal(true)} className={toolBtn} title="Check whether you can afford something">
                                <TrendingUp className="w-4 h-4 shrink-0 text-neutral" />
                                <span className="hidden xl:inline whitespace-nowrap">Forecast</span>
                            </button>

                            <button onClick={() => setShowTemplates(true)} className={toolBtn} title="Budget templates">
                                <FileCheck2 className="w-4 h-4 shrink-0 text-neutral" />
                                <span className="hidden xl:inline whitespace-nowrap">Templates</span>
                            </button>

                            <button
                                onClick={() => setShowHidden(!showHidden)}
                                aria-pressed={showHidden}
                                className={`${toolBtn} w-9 px-0 ${showHidden ? '!bg-background-tertiary !border-border-hover' : ''}`}
                                title={showHidden ? 'Hide hidden categories' : 'Show hidden categories'}
                                aria-label={showHidden ? 'Hide hidden categories' : 'Show hidden categories'}
                            >
                                {showHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-neutral" />}
                            </button>
                        </div>
                    </>
                );
            })()}

            {/* Category Table Header */}
            <div className={`grid grid-cols-[minmax(0,1fr)_88px_88px] px-3 lg:px-0 lg:grid-cols-[24px_1fr_120px_120px_140px_40px] items-center bg-background-secondary border border-b-0 border-border text-neutral rounded-t-[var(--radius-xl)] ${isCompact ? 'py-1.5 text-xs' : 'py-2.5 text-[0.8125rem]'}`}>
                <div className="hidden lg:block"></div>
                <div className="flex items-center gap-3">
                    <span>Category</span>
                    {/* Primary action lives with the thing it adds to */}
                    <button
                        onClick={() => setShowCreateModal(true)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-gold font-medium hover:bg-gold/10 transition-colors"
                        title="Add category or category group"
                    >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                    </button>
                </div>
                <div className="text-right">Assigned</div>
                <div className="hidden lg:block text-right">Activity</div>
                <div className="text-right pr-2">Available</div>
                <div className="hidden lg:block"></div>
            </div>

            {/* Category Groups */}
            <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
            >
                <div className="card p-0 rounded-t-none">
                    {loading ? (
                        <div className="p-8 text-center">
                            <GoldCoinSpinner size="md" className="mx-auto" />
                            <p className="text-neutral mt-3">Loading budget...</p>
                        </div>
                    ) : (budgetData?.groups.length ?? 0) === 0 ? (
                        <div className="p-8 text-center">
                            <PiggyBank className="w-12 h-12 text-neutral mx-auto mb-4 opacity-60" />
                            <h3 className="text-lg font-semibold text-foreground mb-2">Ready to start budgeting</h3>
                            <p className="text-neutral mb-4">Import from YNAB or create your first category group</p>
                        </div>
                    ) : (
                        <SortableContext 
                            items={budgetData?.groups.map(g => `group-${g.id}`) ?? []} 
                            strategy={verticalListSortingStrategy}
                        >
                            {budgetData?.groups
                                .filter(g => !searchQuery || g.name.toLowerCase().includes(searchQuery.toLowerCase()) || g.categories.some(c => c.name.toLowerCase().includes(searchQuery.toLowerCase())))
                                .map((group) => (
                                <CategoryGroupSection
                                    key={group.id}
                                    group={group}
                                    tier={ranking?.tiers.get(group.id)}
                                    month={currentMonth}
                                    onUpdate={fetchBudget}
                                    onHideCategory={handleHideCategory}
                                    onHideGroup={handleHideGroup}
                                    onRenameCategory={handleRenameCategory}
                                    onRenameGroup={handleRenameGroup}
                                    onGoalClick={setEditingGoal}
                                    onMoveMoney={(catId) => { setTransferFromId(catId); setTransferToId(undefined); setShowTransferModal(true); }}
                                    onCoverOverspent={(catId) => { setTransferToId(catId); setTransferFromId(undefined); setShowTransferModal(true); }}
                                    onError={(msg) => showToast(msg, 'error')}
                                    showHidden={showHidden}
                                    activeId={activeId}
                                    isCompact={isCompact}
                                    searchQuery={searchQuery}
                                />
                            ))}
                        </SortableContext>
                    )}
                    
                    {/* Budget Summary Footer */}
                    {!loading && budgetData && budgetData.groups.length > 0 && (
                        <div className="lc-table-row grid-cols-[minmax(0,1fr)_88px_88px] lg:grid-cols-[24px_1fr_120px_120px_140px_40px] px-3 lg:px-0 gap-x-0 bg-background-tertiary border-t border-border font-medium">
                            <div className="hidden lg:block"></div>
                            <div className="text-foreground font-semibold">Total</div>
                            <div className="text-right text-foreground">{formatCurrency(budgetData.totals.assigned)}</div>
                            <div className="hidden lg:block text-right text-foreground">
                                {formatCurrency(budgetData.totals.activity)}
                            </div>
                            <div className={`text-right pr-2 font-semibold ${budgetData.totals.available < 0 ? 'text-danger' : 'text-foreground'}`}>
                                <span className="ledger-total">{formatCurrency(budgetData.totals.available)}</span>
                            </div>
                            <div className="hidden lg:block"></div>
                        </div>
                    )}
                </div>
            </DndContext>

            {/* Create Modal */}
            <CreateModal
                isOpen={showCreateModal}
                onClose={() => setShowCreateModal(false)}
                groups={budgetData?.groups ?? []}
                onCreated={fetchBudget}
            />

            {/* Goal Editor Modal */}
            {editingGoal && (
                <GoalEditorModal
                    isOpen={true}
                    onClose={() => setEditingGoal(null)}
                    onSave={fetchBudget}
                    categoryId={editingGoal.id}
                    categoryName={editingGoal.name}
                    currentGoalType={editingGoal.goalType}
                    currentGoalTarget={editingGoal.goalAmount}
                    currentGoalDueDate={editingGoal.goalDueDate}
                />
            )}

            {/* Budget Templates Modal */}
            <BudgetTemplatesModal
                isOpen={showTemplates}
                onClose={() => setShowTemplates(false)}
                onApply={() => {
                    setShowTemplates(false);
                    fetchBudget();
                }}
                month={currentMonth}
                currentBudgets={budgetData?.groups.flatMap(g => 
                    g.categories.map(c => ({ categoryId: c.id, budgeted: c.assigned }))
                ) || []}
            />

            {/* Budget Transfer Modal */}
            <BudgetTransferModal
                isOpen={showTransferModal}
                onClose={() => setShowTransferModal(false)}
                onSuccess={() => {
                    setShowTransferModal(false);
                    fetchBudget();
                }}
                month={currentMonth}
                categories={budgetData?.groups.filter(g => !g.isInflow).flatMap(g =>
                    g.categories.map(c => ({
                        id: c.id,
                        name: c.name,
                        groupName: g.name,
                        available: c.available,
                        assigned: c.assigned,
                    }))
                ) || []}
                readyToAssign={budgetData?.totals?.readyToAssign ?? 0}
                preselectedFromId={transferFromId}
                preselectedToId={transferToId}
            />

            {/* Forecast Modal */}
            {showForecastModal && (
                <ForecastModal
                    isOpen={true}
                    onClose={() => setShowForecastModal(false)}
                    currentMonth={currentMonth}
                    categories={budgetData?.groups.filter(g => !g.isInflow).flatMap(g =>
                        g.categories.map(c => ({
                            id: c.id,
                            name: c.name,
                            groupName: g.name,
                            goalType: c.goalType,
                            goalAmount: c.goalAmount,
                        }))
                    ) || []}
                />
            )}
        </div>
    );
}
