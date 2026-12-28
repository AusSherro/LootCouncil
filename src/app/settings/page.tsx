'use client';

import { Upload, Download, Trash2, Database, Palette, Globe, Loader2, Key, RefreshCw, Link2, Zap, UserPlus, Users, Pencil, X } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useSettings } from '@/components/SettingsProvider';
import { useProfile } from '@/components/ProfileProvider';
import { useToast } from '@/components/Toast';
import { useConfirmDialog } from '@/components/ConfirmDialog';
import TransactionRulesSettings from '@/components/TransactionRulesSettings';
import UpBankSettings from '@/components/UpBankSettings';
import PayeeManagement from '@/components/PayeeManagement';
import { toLocalDateString } from '@/lib/utils';

interface YNABBudget {
  id: string;
  name: string;
  lastModified: string;
}

interface Integration {
  id: string;
  provider: string;
  apiKey: string | null;
  enabled: boolean;
  lastSynced: string | null;
}

export default function SettingsPage() {
  const { settings, loading, updateSettings } = useSettings();
  const { profiles, activeProfile, createProfile, deleteProfile, renameProfile, switchProfile } = useProfile();
  const { showToast } = useToast();
  const { confirm, Dialog: ConfirmDialogModal } = useConfirmDialog();
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [editingProfileName, setEditingProfileName] = useState('');

  // YNAB API State - initialize from localStorage
  const [ynabToken, setYnabToken] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('ynab_token') || '';
    }
    return '';
  });
  const [ynabBudgets, setYnabBudgets] = useState<YNABBudget[]>([]);
  const [selectedBudget, setSelectedBudget] = useState<string>('');
  const [ynabLoading, setYnabLoading] = useState(false);
  const [ynabStatus, setYnabStatus] = useState<string | null>(null);

  // YNAB Delta Sync State
  const [syncStatus, setSyncStatus] = useState<{
    hasSynced: boolean;
    lastSync: string | null;
    budgetId: string | null;
  } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);

  // Binance Integration State
  const [binanceApiKey, setBinanceApiKey] = useState('');
  const [binanceApiSecret, setBinanceApiSecret] = useState('');
  const [binanceLoading, setBinanceLoading] = useState(false);
  const [binanceStatus, setBinanceStatus] = useState<string | null>(null);
  const [binanceIntegration, setBinanceIntegration] = useState<Integration | null>(null);

  const fetchIntegrations = async () => {
    try {
      const res = await fetch('/api/integrations');
      const data = await res.json();
      const binance = data.integrations?.find((i: Integration) => i.provider === 'binance');
      if (binance) {
        setBinanceIntegration(binance);
      }
    } catch (err) {
      console.error('Failed to load integrations:', err);
    }
  };

  async function fetchSyncStatus() {
    try {
      const res = await fetch('/api/import/ynab-api/sync');
      if (res.ok) {
        const data = await res.json();
        setSyncStatus(data);
      }
    } catch (err) {
      console.error('Failed to fetch sync status:', err);
    }
  }

  // Load integrations on mount
  useEffect(() => {
    // Fetching data on mount and setting state is a legitimate pattern
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchIntegrations();
    fetchSyncStatus();
  }, []);

  const performDeltaSync = async () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('ynab_token') : null;
    if (!token) {
      setSyncResult('⚠️ YNAB token not found. Please re-enter your token below and connect first.');
      return;
    }

    setSyncing(true);
    setSyncResult('Syncing changes from YNAB...');

    try {
      const res = await fetch('/api/import/ynab-api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();

      if (res.ok) {
        const s = data.stats;
        const changes = [];
        if (s.accounts.created + s.accounts.updated + s.accounts.deleted > 0)
          changes.push(`Accounts: +${s.accounts.created} ~${s.accounts.updated} -${s.accounts.deleted}`);
        if (s.categories.created + s.categories.updated + s.categories.deleted > 0)
          changes.push(`Categories: +${s.categories.created} ~${s.categories.updated} -${s.categories.deleted}`);
        if (s.transactions.created + s.transactions.updated + s.transactions.deleted > 0)
          changes.push(`Transactions: +${s.transactions.created} ~${s.transactions.updated} -${s.transactions.deleted}`);
        if (s.payees.created + s.payees.updated + s.payees.deleted > 0)
          changes.push(`Payees: +${s.payees.created} ~${s.payees.updated} -${s.payees.deleted}`);
        if (s.monthlyBudgets > 0)
          changes.push(`Budget entries: ${s.monthlyBudgets}`);
        
        const summary = changes.length > 0 ? changes.join(' | ') : 'Everything up to date';
        setSyncResult(`✅ ${summary}`);
        fetchSyncStatus();
      } else {
        setSyncResult(`Error: ${data.error}${data.details ? ` - ${data.details}` : ''}`);
      }
    } catch {
      setSyncResult('Delta sync failed. Check your connection and try again.');
    }
    setSyncing(false);
  };

  const saveBinanceCredentials = async () => {
    if (!binanceApiKey || !binanceApiSecret) {
      setBinanceStatus('Please enter both API Key and Secret');
      return;
    }

    setBinanceLoading(true);
    setBinanceStatus('Saving...');

    try {
      const res = await fetch('/api/integrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'binance',
          apiKey: binanceApiKey,
          apiSecret: binanceApiSecret,
        }),
      });

      if (res.ok) {
        setBinanceStatus('✅ Binance credentials saved! Testing connection...');
        setBinanceApiKey('');
        setBinanceApiSecret('');
        fetchIntegrations();
        
        // Test connection
        const testRes = await fetch('/api/binance');
        const testData = await testRes.json();
        
        if (testRes.ok) {
          setBinanceStatus(`✅ Connected! Found ${testData.balances?.length || 0} assets with balance`);
        } else {
          setBinanceStatus(`⚠️ Saved but connection failed: ${testData.error}`);
        }
      } else {
        const data = await res.json();
        setBinanceStatus(`Error: ${data.error}`);
      }
    } catch {
      setBinanceStatus('Failed to save credentials');
    }
    setBinanceLoading(false);
  };

  const syncBinance = async () => {
    setBinanceLoading(true);
    setBinanceStatus('Syncing Binance holdings...');

    try {
      const res = await fetch('/api/binance', { method: 'POST' });
      const data = await res.json();

      if (res.ok) {
        setBinanceStatus(`✅ Synced! Created ${data.created}, Updated ${data.updated} assets`);
        fetchIntegrations();
      } else {
        setBinanceStatus(`Error: ${data.error}`);
      }
    } catch {
      setBinanceStatus('Sync failed');
    }
    setBinanceLoading(false);
  };

  const disconnectBinance = async () => {
    confirm({
      title: 'Disconnect Binance',
      message: 'Your synced assets will remain in the portfolio. You can reconnect later.',
      variant: 'warning',
      confirmText: 'Disconnect',
      onConfirm: async () => {
        try {
          await fetch('/api/integrations?provider=binance', { method: 'DELETE' });
          setBinanceIntegration(null);
          setBinanceStatus(null);
          showToast('Binance disconnected', 'success');
        } catch {
          setBinanceStatus('Failed to disconnect');
          showToast('Failed to disconnect Binance', 'error');
        }
      },
    });
  };

  const fetchYNABBudgets = async () => {
    if (!ynabToken) {
      setYnabStatus('Please enter your YNAB API token');
      return;
    }

    setYnabLoading(true);
    setYnabStatus('Connecting to YNAB...');

    try {
      const res = await fetch(`/api/import/ynab-api?token=${encodeURIComponent(ynabToken)}`);
      const data = await res.json();

      if (res.ok) {
        setYnabBudgets(data.budgets);
        setYnabStatus(`Found ${data.budgets.length} budget(s)`);
        localStorage.setItem('ynab_token', ynabToken);
      } else {
        setYnabStatus(`Error: ${data.error}`);
      }
    } catch {
      setYnabStatus('Failed to connect to YNAB');
    }
    setYnabLoading(false);
  };

  const importFromYNAB = async () => {
    if (!selectedBudget) {
      setYnabStatus('Please select a budget to import');
      return;
    }

    setYnabLoading(true);
    setYnabStatus('Importing from YNAB... This may take a minute.');

    try {
      const res = await fetch('/api/import/ynab-api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: ynabToken, budgetId: selectedBudget }),
      });
      const data = await res.json();

      if (res.ok) {
        setYnabStatus(
          `✅ Success! Imported ${data.accounts} accounts, ${data.categories} categories, ${data.transactions} transactions. Ready to Assign: $${data.toBeBudgeted.toFixed(2)}`
        );
        fetchSyncStatus(); // Refresh sync status so delta sync button appears
      } else {
        setYnabStatus(`Error: ${data.error}`);
      }
    } catch {
      setYnabStatus('Import failed');
    }
    setYnabLoading(false);
  };

  const handleYNABImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportStatus('Importing...');

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/import/ynab', {
        method: 'POST',
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        setImportStatus(`Success! Imported ${data.transactions} transactions, ${data.categories} categories.`);
      } else {
        setImportStatus('Import failed. Please check file format.');
      }
    } catch {
      setImportStatus('Import failed. Please try again.');
    }
  };

  const handleSettingChange = async (key: string, value: string | number) => {
    setSaving(true);
    await updateSettings({ [key]: value });
    setSaving(false);
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 text-gold animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 animate-fade-in max-w-4xl">
      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <div>
            <h1 className="ledger-title text-3xl lg:text-[2.75rem]">Settings</h1>
            <p className="mt-2 text-neutral">Preferences, imports and your data</p>
        </div>
      </div>

      {/* Profiles */}
      <section className="settings-section mb-6">
        <div className="settings-section-header">
          <div className="settings-icon"><Users className="w-5 h-5" /></div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Profiles</h2>
            <p className="text-xs text-neutral">Manage user profiles</p>
          </div>
        </div>
        <div className="settings-section-body">
        <p className="text-sm text-neutral mb-4">
          Each profile has independent budgets, accounts, transactions, and settings. Switch profiles from the sidebar.
        </p>

        {/* Existing profiles */}
        <div className="space-y-2 mb-4">
          {profiles.map((profile) => (
            <div
              key={profile.id}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-colors ${
                profile.id === activeProfile?.id
                  ? 'border-primary/50 bg-primary/5'
                  : 'border-border bg-background-tertiary/30'
              }`}
            >
              {editingProfileId === profile.id ? (
                <>
                  <input
                    type="text"
                    value={editingProfileName}
                    onChange={(e) => setEditingProfileName(e.target.value)}
                    className="input flex-1"
                    autoFocus
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter' && editingProfileName.trim()) {
                        await renameProfile(profile.id, editingProfileName.trim());
                        setEditingProfileId(null);
                      } else if (e.key === 'Escape') {
                        setEditingProfileId(null);
                      }
                    }}
                  />
                  <button
                    onClick={async () => {
                      if (editingProfileName.trim()) {
                        await renameProfile(profile.id, editingProfileName.trim());
                      }
                      setEditingProfileId(null);
                    }}
                    className="text-primary hover:text-primary/80 text-sm font-medium transition-colors"
                  >
                    Save
                  </button>
                  <button
                    onClick={() => setEditingProfileId(null)}
                    className="text-neutral hover:text-foreground"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <>
                  <span className="flex-1 font-medium text-foreground">{profile.name}</span>
                  {profile.id === activeProfile?.id && (
                    <span className="text-xs bg-primary/20 text-primary px-2 py-0.5 rounded">Active</span>
                  )}
                  {profile.id !== activeProfile?.id && (
                    <button
                      onClick={() => switchProfile(profile.id)}
                      className="text-sm text-primary hover:text-primary/80 font-medium transition-colors"
                    >
                      Switch
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setEditingProfileId(profile.id);
                      setEditingProfileName(profile.name);
                    }}
                    className="text-neutral hover:text-foreground transition-colors"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {profiles.length > 1 && (
                    <button
                      onClick={() => confirm({
                        title: `Delete profile “${profile.name}”`,
                        message: 'All accounts, transactions, categories, and assets for this profile will be permanently deleted. This cannot be undone.',
                        variant: 'danger',
                        confirmText: 'Delete profile',
                        onConfirm: () => deleteProfile(profile.id),
                      })}
                      className="text-neutral hover:text-danger transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        </div>

        {/* Create new profile */}
        <div className="flex gap-2">
          <input
            type="text"
            value={newProfileName}
            onChange={(e) => setNewProfileName(e.target.value)}
            placeholder="New profile name..."
            className="input flex-1"
            onKeyDown={async (e) => {
              if (e.key === 'Enter' && newProfileName.trim() && !creatingProfile) {
                setCreatingProfile(true);
                await createProfile(newProfileName.trim());
                setNewProfileName('');
                setCreatingProfile(false);
              }
            }}
          />
          <button
            onClick={async () => {
              if (newProfileName.trim() && !creatingProfile) {
                setCreatingProfile(true);
                await createProfile(newProfileName.trim());
                setNewProfileName('');
                setCreatingProfile(false);
              }
            }}
            disabled={!newProfileName.trim() || creatingProfile}
            className="btn btn-primary"
          >
            {creatingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            Create Profile
          </button>
        </div>
        </div>
      </section>

      {/* General Settings */}
      <section className="settings-section mb-6">
        <div className="settings-section-header">
          <div className="settings-icon"><Globe className="w-5 h-5" /></div>
          <div className="flex-1">
            <h2 className="text-base font-semibold text-foreground">General</h2>
            <p className="text-xs text-neutral">Currency & budget name</p>
          </div>
          {saving && <Loader2 className="w-4 h-4 text-gold animate-spin" />}
        </div>
        <div className="settings-section-body">
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-neutral mb-1">Budget Name</label>
            <input
              type="text"
              value={settings?.budgetName || ''}
              onChange={(e) => handleSettingChange('budgetName', e.target.value)}
              className="input max-w-md"
            />
          </div>
          <div>
            <label className="block text-sm text-neutral mb-1">Currency</label>
            <select
              value={settings?.currency || 'AUD'}
              onChange={(e) => handleSettingChange('currency', e.target.value)}
              className="input max-w-md"
            >
              <option value="AUD">AUD - Australian Dollar</option>
              <option value="USD">USD - US Dollar</option>
              <option value="GBP">GBP - British Pound</option>
              <option value="EUR">EUR - Euro</option>
            </select>
          </div>
        </div>
        </div>
      </section>

      {/* Theme Settings */}
      <section className="settings-section mb-6">
        <div className="settings-section-header">
          <div className="settings-icon"><Palette className="w-5 h-5" /></div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Appearance</h2>
            <p className="text-xs text-neutral">Choose your theme</p>
          </div>
        </div>
        <div className="settings-section-body">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          <button
            onClick={() => handleSettingChange('theme', 'rarity')}
            className={`p-4 rounded-xl border-2 transition-all group ${settings?.theme === 'rarity'
                ? 'border-[#6d28b8] bg-[#6d28b8]/8'
                : 'border-border hover:border-[#6d28b8]/50'
              }`}
          >
            <div className="w-full h-16 rounded-lg bg-[#eceaf0] mb-3 p-2 border border-[#dcd9e4]">
              {/* tier swatch: a card with the share bar on it */}
              <div className="h-full rounded-md bg-white flex items-center gap-0.5 px-2">
                {['#c79a3b', '#e0730a', '#8b35d6', '#1f6fdb', '#2a9d3a'].map((color, i) => (
                  <span key={color} className="h-2.5 rounded-sm" style={{ backgroundColor: color, flexGrow: 6 - i }} />
                ))}
              </div>
            </div>
            <span className="text-sm font-semibold">Rarity</span>
            <p className="text-xs text-neutral mt-1">Groups by loot tier</p>
          </button>
          <button
            onClick={() => handleSettingChange('theme', 'finance')}
            className={`p-4 rounded-xl border-2 transition-all group ${settings?.theme === 'finance'
                ? 'border-[#2b4c9b] bg-[#2b4c9b]/8'
                : 'border-border hover:border-[#2b4c9b]/50'
              }`}
          >
            <div className="w-full h-16 rounded-lg bg-[#eef1ea] mb-3 relative overflow-hidden border border-[#d3dacb]">
              {/* ledger swatch: sheet, ruled lines, red margin rule */}
              <div className="absolute inset-y-2 left-4 right-2 rounded-sm border-l-[3px] border-double border-l-[#b42318]/50 bg-[repeating-linear-gradient(to_bottom,#fbfcf8_0_9px,#d3dacb_9px_10px)]" />
            </div>
            <span className="text-sm font-semibold">Ledger</span>
            <p className="text-xs text-neutral mt-1">Ruled paper and ink</p>
          </button>
          <button
            onClick={() => handleSettingChange('theme', 'dungeon')}
            className={`p-4 rounded-xl border-2 transition-all group ${settings?.theme === 'dungeon'
                ? 'border-gold bg-gold/10 shadow-lg shadow-gold/10'
                : 'border-border hover:border-gold/50'
              }`}
          >
            <div className="w-full h-16 rounded-lg bg-gradient-to-br from-[#0a0a0f] via-[#12121a] to-[#1a1a25] mb-3 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-[#d4a846]/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="absolute bottom-2 right-2 w-3 h-3 rounded-full bg-[#d4a846]" />
            </div>
            <span className="text-sm font-semibold">Dungeon</span>
            <p className="text-xs text-neutral mt-1">Gold & Shadow</p>
          </button>
          <button
            onClick={() => handleSettingChange('theme', 'forest')}
            className={`p-4 rounded-xl border-2 transition-all group ${settings?.theme === 'forest'
                ? 'border-[#7cb342] bg-[#7cb342]/10 shadow-lg shadow-[#7cb342]/10'
                : 'border-border hover:border-[#7cb342]/50'
              }`}
          >
            <div className="w-full h-16 rounded-lg bg-gradient-to-br from-[#080f08] via-[#0f1a0f] to-[#152515] mb-3 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-[#7cb342]/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="absolute bottom-2 right-2 w-3 h-3 rounded-full bg-[#7cb342]" />
            </div>
            <span className="text-sm font-semibold">Forest</span>
            <p className="text-xs text-neutral mt-1">Emerald Grove</p>
          </button>
          <button
            onClick={() => handleSettingChange('theme', 'ocean')}
            className={`p-4 rounded-xl border-2 transition-all group ${settings?.theme === 'ocean'
                ? 'border-[#4fc3f7] bg-[#4fc3f7]/10 shadow-lg shadow-[#4fc3f7]/10'
                : 'border-border hover:border-[#4fc3f7]/50'
              }`}
          >
            <div className="w-full h-16 rounded-lg bg-gradient-to-br from-[#060d14] via-[#0a1520] to-[#122030] mb-3 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-[#4fc3f7]/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="absolute bottom-2 right-2 w-3 h-3 rounded-full bg-[#4fc3f7]" />
            </div>
            <span className="text-sm font-semibold">Ocean</span>
            <p className="text-xs text-neutral mt-1">Deep Sea</p>
          </button>
          <button
            onClick={() => handleSettingChange('theme', 'crimson')}
            className={`p-4 rounded-xl border-2 transition-all group ${settings?.theme === 'crimson'
                ? 'border-[#ef5350] bg-[#ef5350]/10 shadow-lg shadow-[#ef5350]/10'
                : 'border-border hover:border-[#ef5350]/50'
              }`}
          >
            <div className="w-full h-16 rounded-lg bg-gradient-to-br from-[#0f0808] via-[#1a0f0f] to-[#251515] mb-3 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-[#ef5350]/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="absolute bottom-2 right-2 w-3 h-3 rounded-full bg-[#ef5350]" />
            </div>
            <span className="text-sm font-semibold">Crimson</span>
            <p className="text-xs text-neutral mt-1">Blood Moon</p>
          </button>
          <button
            onClick={() => handleSettingChange('theme', 'royal')}
            className={`p-4 rounded-xl border-2 transition-all group ${settings?.theme === 'royal'
                ? 'border-[#ab47bc] bg-[#ab47bc]/10 shadow-lg shadow-[#ab47bc]/10'
                : 'border-border hover:border-[#ab47bc]/50'
              }`}
          >
            <div className="w-full h-16 rounded-lg bg-gradient-to-br from-[#0a080f] via-[#120f1a] to-[#1a1525] mb-3 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-[#ab47bc]/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="absolute bottom-2 right-2 w-3 h-3 rounded-full bg-[#ab47bc]" />
            </div>
            <span className="text-sm font-semibold">Royal</span>
            <p className="text-xs text-neutral mt-1">Purple Reign</p>
          </button>
          <button
            onClick={() => handleSettingChange('theme', 'kawaii')}
            className={`p-4 rounded-xl border-2 transition-all group ${settings?.theme === 'kawaii'
                ? 'border-[#ff6b9d] bg-[#ff6b9d]/10 shadow-lg shadow-[#ff6b9d]/10'
                : 'border-border hover:border-[#ff6b9d]/50'
              }`}
          >
            <div className="w-full h-16 rounded-lg bg-gradient-to-br from-[#1a0a12] via-[#2a1420] to-[#3d1a2a] mb-3 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-[#ff6b9d]/20 to-[#ffa0c4]/10 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="absolute bottom-2 right-2 w-3 h-3 rounded-full bg-[#ff6b9d]" />
              <span className="absolute bottom-1.5 left-2 text-xs opacity-60">🐱</span>
            </div>
            <span className="text-sm font-semibold">Kawaii</span>
            <p className="text-xs text-neutral mt-1">Super Cute ✿</p>
          </button>
        </div>
        </div>
      </section>

      <UpBankSettings key={activeProfile?.id} />

      {/* Exchange Integrations */}
      <section className="settings-section mb-6">
        <div className="settings-section-header">
          <div className="settings-icon"><Link2 className="w-5 h-5" /></div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Exchange integrations</h2>
            <p className="text-xs text-neutral">Connect external accounts</p>
          </div>
        </div>
        <div className="settings-section-body">

        {/* Binance */}
        <div className="p-4 bg-background-tertiary/30 rounded-lg border border-gold/20">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-medium text-gold flex items-center gap-2">
              <svg className="w-5 h-5" viewBox="0 0 126.61 126.61" fill="currentColor">
                <path d="M38.73 53.2L63.31 28.62l24.58 24.58 14.3-14.3L63.31 0 24.43 38.9zM0 63.31l14.3-14.3 14.3 14.3-14.3 14.3zM38.73 73.41l24.58 24.58 24.58-24.58 14.31 14.29-.01.01L63.31 126.61l-38.9-38.9.01-.01z"/>
                <path d="M98 63.31l14.3-14.3 14.31 14.3-14.31 14.3zM77.83 63.3L63.31 48.78 52.79 59.3l-1.21 1.21-2.8 2.8 14.53 14.52 14.52-14.52z"/>
              </svg>
              Binance
            </h3>
            {binanceIntegration && (
              <span className="text-xs bg-positive/20 text-positive px-2 py-1 rounded">Connected</span>
            )}
          </div>
          
          <p className="text-sm text-neutral mb-4">
            Create a <strong>read-only</strong> API key from{' '}
            <a
              href="https://www.binance.com/en/my/settings/api-management"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gold hover:underline"
            >
              Binance API Management
            </a>
            . Only enable &quot;Read&quot; permissions.
          </p>

          {binanceIntegration ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <button
                  onClick={syncBinance}
                  disabled={binanceLoading}
                  className="btn btn-primary"
                >
                  {binanceLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  Sync holdings
                </button>
                <button
                  onClick={disconnectBinance}
                  className="btn btn-secondary text-danger"
                >
                  Disconnect
                </button>
              </div>
              {binanceIntegration.lastSynced && (
                <p className="text-xs text-neutral">
                  Last synced: {new Date(binanceIntegration.lastSynced).toLocaleString()}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="text"
                value={binanceApiKey}
                onChange={(e) => setBinanceApiKey(e.target.value)}
                placeholder="API Key"
                className="input w-full"
              />
              <input
                type="password"
                value={binanceApiSecret}
                onChange={(e) => setBinanceApiSecret(e.target.value)}
                placeholder="API Secret"
                className="input w-full"
              />
              <button
                onClick={saveBinanceCredentials}
                disabled={binanceLoading || !binanceApiKey || !binanceApiSecret}
                className="btn btn-primary"
              >
                {binanceLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Key className="w-4 h-4" />}
                Connect Binance
              </button>
            </div>
          )}

          {binanceStatus && (
            <p className={`text-sm mt-3 ${binanceStatus.includes('✅') ? 'text-positive' : binanceStatus.includes('Error') || binanceStatus.includes('⚠️') ? 'text-danger' : 'text-neutral'}`}>
              {binanceStatus}
            </p>
          )}
        </div>
        </div>
      </section>

      {/* Transaction Rules */}
      <TransactionRulesSettings />

      {/* Payee Management */}
      <PayeeManagement />

      {/* Import/Export */}
      <section className="settings-section mb-6">
        <div className="settings-section-header">
          <div className="settings-icon"><Database className="w-5 h-5" /></div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Data management</h2>
            <p className="text-xs text-neutral">Import, export & backup</p>
          </div>
        </div>
        <div className="settings-section-body">

        {/* YNAB Delta Sync */}
        {syncStatus?.hasSynced && (
          <div className="mb-6 p-4 bg-background-tertiary/30 rounded-lg border border-gold/20">
            <h3 className="font-medium text-gold mb-2 flex items-center gap-2">
              <Zap className="w-4 h-4" />
              YNAB Delta Sync
            </h3>
            <p className="text-sm text-neutral mb-3">
              Pull only the changes since your last sync — fast and efficient.
              {syncStatus.lastSync && (
                <> Last synced: <span className="text-foreground">{new Date(syncStatus.lastSync).toLocaleString()}</span></>
              )}
            </p>
            <div className="flex gap-2 items-center">
              <button
                onClick={performDeltaSync}
                disabled={syncing}
                className="btn btn-primary"
              >
                {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Sync now
              </button>
            </div>
            {syncResult && (
              <p className={`text-sm mt-3 ${syncResult.includes('✅') ? 'text-success' : syncResult.includes('Error') || syncResult.includes('⚠️') ? 'text-danger' : 'text-neutral'}`}>
                {syncResult}
              </p>
            )}
          </div>
        )}

        {/* YNAB API Import */}
        <div className="mb-6 p-4 bg-background-tertiary/30 rounded-lg border border-gold/20">
          <h3 className="font-medium text-gold mb-2 flex items-center gap-2">
            <Key className="w-4 h-4" />
            Import via YNAB API (Recommended)
          </h3>
          <p className="text-sm text-neutral mb-4">
            Get your Personal Access Token from{' '}
            <a
              href="https://app.ynab.com/settings/developer"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gold hover:underline"
            >
              YNAB Developer Settings
            </a>
          </p>

          <div className="flex gap-2 mb-3">
            <input
              type="password"
              value={ynabToken}
              onChange={(e) => setYnabToken(e.target.value)}
              placeholder="Paste your YNAB API token here"
              className="input flex-1"
            />
            <button
              onClick={fetchYNABBudgets}
              disabled={ynabLoading}
              className="btn btn-secondary"
            >
              {ynabLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              Connect
            </button>
          </div>

          {ynabBudgets.length > 0 && (
            <div className="flex gap-2 mb-3">
              <select
                value={selectedBudget}
                onChange={(e) => setSelectedBudget(e.target.value)}
                className="input flex-1"
              >
                <option value="">Select a budget...</option>
                {ynabBudgets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <button
                onClick={importFromYNAB}
                disabled={ynabLoading || !selectedBudget}
                className="btn btn-primary"
              >
                {ynabLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Import
              </button>
            </div>
          )}

          {ynabStatus && (
            <p className={`text-sm ${ynabStatus.includes('✅') ? 'text-success' : ynabStatus.includes('Error') ? 'text-danger' : 'text-neutral'}`}>
              {ynabStatus}
            </p>
          )}
        </div>

        {/* YNAB File Import (Fallback) */}
        <div className="mb-6">
          <h3 className="font-medium text-foreground mb-2">Import from YNAB File (Fallback)</h3>
          <p className="text-sm text-neutral mb-3">
            If you prefer, export your budget from YNAB (Settings → Export Budget) and upload the ZIP file.
          </p>
          <label className="btn btn-secondary cursor-pointer inline-flex">
            <Upload className="w-5 h-5" />
            Import YNAB Backup
            <input
              type="file"
              accept=".zip,.csv"
              onChange={handleYNABImport}
              className="hidden"
            />
          </label>
          {importStatus && (
            <p className={`text-sm mt-2 ${importStatus.includes('Success') ? 'text-success' : 'text-warning'}`}>
              {importStatus}
            </p>
          )}
        </div>

        {/* Export */}
        <div className="mb-6">
          <h3 className="font-medium text-foreground mb-2">Export data</h3>
          <p className="text-sm text-neutral mb-3">
            Download all your data as a backup.
          </p>
          <button 
            onClick={async () => {
              try {
                const res = await fetch('/api/export');
                if (res.ok) {
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `loot-council-backup-${toLocalDateString()}.json`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  showToast('Backup downloaded', 'success');
                } else {
                  showToast('Failed to export data.', 'error');
                }
              } catch {
                showToast('Export failed. Please try again.', 'error');
              }
            }}
            className="btn btn-secondary"
          >
            <Download className="w-5 h-5" />
            Export Backup
          </button>
        </div>

        {/* Restore from Backup */}
        <div className="mb-6">
          <h3 className="font-medium text-foreground mb-2">Restore from Backup</h3>
          <p className="text-sm text-neutral mb-3">
            Restore your data from a previously exported backup file. <strong className="text-warning">This will replace all current data.</strong>
          </p>
          <label className="btn btn-secondary cursor-pointer inline-flex">
            <Upload className="w-5 h-5" />
            Restore Backup
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const inputEl = e.target;

                confirm({
                  title: 'Restore Backup',
                  message: 'This will replace ALL current data with the backup. Are you sure you want to continue?',
                  variant: 'danger',
                  confirmText: 'Replace all data',
                  onConfirm: async () => {
                    try {
                      const text = await file.text();
                      const backup = JSON.parse(text);

                      const res = await fetch('/api/import/backup', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(backup),
                      });

                      const data = await res.json();

                      if (res.ok) {
                        showToast(
                          `Restored ${data.stats.transactions} transactions, ${data.stats.accounts} accounts, ${data.stats.categories} categories from ${data.restoredFrom}`,
                          'success'
                        );
                        setTimeout(() => window.location.reload(), 1200);
                      } else {
                        showToast(`Restore failed: ${data.error}`, 'error');
                      }
                    } catch (err) {
                      showToast('Failed to parse backup file. Make sure it is a valid Loot Council backup.', 'error');
                      console.error('Restore error:', err);
                    }
                    inputEl.value = '';
                  },
                });

                // Reset input value if user cancels (so they can pick the same file again)
                inputEl.value = '';
              }}
              className="hidden"
            />
          </label>
        </div>

        {/* Danger Zone */}
        <div className="pt-4 border-t border-border">
          <h3 className="font-medium text-danger mb-2">Danger zone</h3>
          <div className="space-y-4">
            <div>
              <p className="text-sm text-neutral mb-2">
                Clear all budget data (accounts, transactions, categories, payees) but <strong className="text-foreground">keep investments, assets, and integrations</strong>.
              </p>
              <button
                onClick={() => confirm({
                  title: 'Clear Budget Data',
                  message: 'This deletes all accounts, transactions, categories, and payees. Investments and integrations will be preserved. This cannot be undone.',
                  variant: 'danger',
                  confirmText: 'Clear budget data',
                  onConfirm: async () => {
                    try {
                      const res = await fetch('/api/reset/budget', { method: 'DELETE' });
                      if (res.ok) {
                        showToast('Budget data cleared. Investments preserved.', 'success');
                        // Full reload on purpose: drops every cached client-side state after the reset.
                        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                        setTimeout(() => { window.location.href = '/'; }, 800);
                      } else {
                        showToast('Failed to clear budget data.', 'error');
                      }
                    } catch {
                      showToast('Error clearing budget data.', 'error');
                    }
                  },
                })}
                className="btn bg-warning/20 text-warning hover:bg-warning/30 border border-warning/30"
              >
                <Trash2 className="w-5 h-5" />
                Clear Budget Data
              </button>
            </div>
            <div>
              <p className="text-sm text-neutral mb-2">
                Permanently delete <strong className="text-danger">everything</strong> — budget, investments, integrations, all of it.
              </p>
              <button
                onClick={() => confirm({
                  title: 'Delete All Data',
                  message: 'This permanently deletes EVERYTHING — budget, accounts, transactions, investments, integrations. This cannot be undone.',
                  variant: 'danger',
                  confirmText: 'Delete everything',
                  onConfirm: async () => {
                    try {
                      const res = await fetch('/api/reset', { method: 'DELETE' });
                      if (res.ok) {
                        showToast('All data has been reset.', 'success');
                        // Full reload on purpose: drops every cached client-side state after the reset.
                        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                        setTimeout(() => { window.location.href = '/'; }, 800);
                      } else {
                        showToast('Failed to reset data.', 'error');
                      }
                    } catch {
                      showToast('Error resetting data.', 'error');
                    }
                  },
                })}
                className="btn bg-danger/20 text-danger hover:bg-danger/30 border border-danger/30"
              >
                <Trash2 className="w-5 h-5" />
                Delete All Data
              </button>
            </div>
          </div>
        </div>
        </div>
      </section>
      <ConfirmDialogModal />
    </div>
  );
}
