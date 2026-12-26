import React, { useRef, useState } from 'react';
import {
  Download,
  Upload,
  FileSpreadsheet,
  Plus,
  Trash2,
  X,
  RotateCcw,
  Lock,
  LogOut,
} from 'lucide-react';
import { StoreBranch, StoreImportRow } from '../types';
import { useAuth } from '../context/AuthContext';
import { useWarehouse } from '../context/WarehouseContext';
import {
  downloadStoreTemplateXls,
  exportStoresCsv,
  exportStoresXls,
  mapStoreImportRows,
  parseSpreadsheetFile,
} from '../utils/spreadsheet';
import { StoreImportModal } from './StoreImportModal';
import { Pagination } from './Pagination';
import {
  getCurrentYearMonth,
  normalizeOrderPrefix,
  resolveNextOrderNumber,
} from '../utils/orderNumber';

interface SettingsViewProps {
  onAdminSignOut?: () => void;
}

export function SettingsView({ onAdminSignOut }: SettingsViewProps) {
  const { envOverride, changePassword, logout } = useAuth();
  const {
    inventory,
    stores,
    orders,
    settings,
    upsertStore,
    deleteStore,
    clearAllInventory,
    clearAllStores,
    applyStoreImport,
    recordExportLog,
    updateSettings,
    resetDemoData,
    notify,
  } = useWarehouse();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    filename: string;
    rows: StoreImportRow[];
  } | null>(null);

  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreBranch | null>(null);
  const [confirmAction, setConfirmAction] = useState<'inventory' | 'stores' | 'reset' | null>(null);
  const [confirmResetText, setConfirmResetText] = useState('');
  const [storePage, setStorePage] = useState(1);
  const [storePageSize, setStorePageSize] = useState(10);

  const isResetPhraseValid = confirmResetText.trim() === 'Reset Data';

  const totalStorePages = Math.max(1, Math.ceil(stores.length / storePageSize));
  const safeStorePage = Math.min(storePage, totalStorePages);
  const visibleStores = stores.slice(
    (safeStorePage - 1) * storePageSize,
    safeStorePage * storePageSize
  );

  const [formState, setFormState] = useState({
    code: '',
    name: '',
    region: '',
    contactName: '',
    email: '',
    phone: '',
    address: '',
    status: 'Active' as 'Active' | 'Paused',
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    if (!currentPassword) {
      setPasswordError('Enter your current admin password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    const res = await changePassword(currentPassword, newPassword);
    setSavingPassword(false);
    if (!res.ok) {
      setPasswordError(res.error || 'Could not update password.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    notify('Admin password updated', 'Other admin sessions have been signed out.', 'success');
  };

  const handleStoreFile = async (file: File | undefined) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['xls', 'xlsx', 'csv'].includes(ext)) {
      notify(
        'Unsupported file type',
        'Please upload an .xls, .xlsx, or .csv spreadsheet.',
        'error'
      );
      return;
    }
    try {
      const rawRows = await parseSpreadsheetFile(file);
      const mapped = mapStoreImportRows(rawRows, stores);
      if (mapped.length === 0) {
        notify(
          'No store rows found',
          'Ensure your spreadsheet has a Store Name column and at least one row.',
          'warning'
        );
        return;
      }
      setImportPreview({ filename: file.name, rows: mapped });
    } catch (err) {
      notify(
        'Could not read spreadsheet',
        err instanceof Error ? err.message : 'Check the file format and try again.',
        'error'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportStoresXls = () => {
    const { filename } = exportStoresXls(stores);
    recordExportLog('Store Directory XLS Export', filename, stores.length);
    notify('Store directory exported to XLS', filename, 'success');
  };

  const handleExportStoresCsv = () => {
    const { filename, csv } = exportStoresCsv(stores);
    recordExportLog('Store Directory CSV Export', filename, stores.length, csv);
    notify('Store directory exported to CSV', filename, 'success');
  };

  const handleDownloadTemplate = () => {
    downloadStoreTemplateXls();
    notify('Store template downloaded', 'stockledger-stores-template.xls', 'info');
  };

  const openAddStore = () => {
    setEditingStore(null);
    const nextNum = stores.length + 1;
    setFormState({
      code: `STR-${String(nextNum).padStart(3, '0')}`,
      name: '',
      region: '',
      contactName: '',
      email: '',
      phone: '',
      address: '',
      status: 'Active',
    });
    setStoreModalOpen(true);
  };

  const openEditStore = (store: StoreBranch) => {
    setEditingStore(store);
    setFormState({
      code: store.code,
      name: store.name,
      region: store.region,
      contactName: store.contactName,
      email: store.email,
      phone: store.phone,
      address: store.address,
      status: store.status,
    });
    setStoreModalOpen(true);
  };

  const handleSaveStore = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.name.trim() || !formState.code.trim()) {
      notify('Required fields missing', 'Enter both store code and store name.', 'warning');
      return;
    }
    upsertStore({
      id: editingStore?.id,
      code: formState.code.trim().toUpperCase(),
      name: formState.name.trim(),
      region: formState.region.trim() || 'General',
      contactName: formState.contactName.trim(),
      email: formState.email.trim(),
      phone: formState.phone.trim(),
      address: formState.address.trim(),
      status: formState.status,
    });
    setStoreModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Settings</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage partner store names via XLS export/import and configure warehouse automation preferences.
        </p>
      </div>

      {/* Partner Store Directory Section */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Partner Store Directory
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Export your store list to XLS, add new store names in Excel, and upload the file back to update the directory.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              XLS Template
            </button>
            <button
              type="button"
              onClick={handleExportStoresXls}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Stores XLS
            </button>
            <button
              type="button"
              onClick={handleExportStoresCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={openAddStore}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Store
            </button>
          </div>
        </div>

        {/* Store XLS Import Dropzone */}
        <div className="px-6 py-4 bg-slate-50/60 border-b border-slate-200">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleStoreFile(e.dataTransfer.files?.[0]);
            }}
            className={`border border-dashed rounded-md px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
              isDragging
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-300 bg-white'
            }`}
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">
                Add or Update Stores via XLS / XLSX / CSV
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Required column: <span className="font-mono text-slate-700">Store Name</span>.
                Optional: <span className="font-mono text-slate-700">Store Code, Region, Contact Person, Email, Phone, Address, Status</span>.
              </p>
            </div>
            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xls,.xlsx,.csv"
                onChange={(e) => void handleStoreFile(e.target.files?.[0])}
                className="hidden"
                id="store-xls-upload"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Store XLS
              </button>
            </div>
          </div>
        </div>

        {/* Store Directory Table */}
        {stores.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No partner stores added yet. Click Add Store or upload an XLS spreadsheet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/40 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6 whitespace-nowrap">Code</th>
                  <th className="py-2.5 px-4">Store Name</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Region</th>
                  <th className="py-2.5 px-4">Contact</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-6 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleStores.map((store) => (
                  <tr key={store.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {store.code}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{store.name}</p>
                      {store.address && (
                        <p className="text-xs text-slate-500 truncate max-w-[240px]">
                          {store.address}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {store.region}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <p className="text-slate-800">{store.contactName || '—'}</p>
                      {(store.email || store.phone) && (
                        <p className="text-slate-500 truncate max-w-[220px]">
                          {[store.email, store.phone].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          store.status === 'Active' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {store.status}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openEditStore(store)}
                          className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteStore(store.id)}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label={`Remove ${store.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              currentPage={safeStorePage}
              totalItems={stores.length}
              pageSize={storePageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="stores"
              onPageChange={setStorePage}
              onPageSizeChange={(next) => {
                setStorePageSize(next);
                setStorePage(1);
              }}
            />
          </div>
        )}
      </section>

      {/* WhatsApp Notifications Configuration */}
      <section className="bg-white border border-slate-200 rounded-lg px-6 py-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">WhatsApp Notifications</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically queue pre-filled WhatsApp alerts when stores submit orders or when warehouse stock availability changes. Alerts open in WhatsApp via wa.me links with no API keys required.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-1">
          <div>
            <label
              htmlFor="setting-wa-number"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Warehouse WhatsApp Number (with country code)
            </label>
            <input
              id="setting-wa-number"
              type="tel"
              value={settings.warehouseWhatsApp}
              onChange={(e) => updateSettings({ warehouseWhatsApp: e.target.value })}
              placeholder="+62 812 3456 7890"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Used when partner stores notify your warehouse about new stock orders. Include your country code without spaces or dashes if preferred.
            </p>
          </div>

          <div className="space-y-3">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-800">Alert warehouse on new store order</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Queues a WhatsApp summary with order items, priority, and store details every time an order is submitted.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.notifyWarehouseOnNewOrder}
                onChange={(e) => updateSettings({ notifyWarehouseOnNewOrder: e.target.checked })}
                className="w-4 h-4 mt-1 accent-blue-700 shrink-0 cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-800">Alert stores on stock &amp; status updates</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Queues WhatsApp stock availability updates after XLS restock imports, new SKUs, and order status transitions.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.notifyStoresOnStockChange}
                onChange={(e) => updateSettings({ notifyStoresOnStockChange: e.target.checked })}
                className="w-4 h-4 mt-1 accent-blue-700 shrink-0 cursor-pointer"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Store Portal Running Text Reminder */}
      <section className="bg-white border border-slate-200 rounded-lg px-6 py-5 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Store Portal Running Text</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Pengingat approval manager yang berjalan di bagian atas Store Order Portal.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.portalMarqueeEnabled ?? true}
            onChange={(e) => updateSettings({ portalMarqueeEnabled: e.target.checked })}
            aria-label="Enable Store Portal running text"
            className="w-4 h-4 mt-1 accent-blue-700 shrink-0 cursor-pointer"
          />
        </div>
        <div>
          <label
            htmlFor="setting-portal-marquee"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Reminder Message
          </label>
          <input
            id="setting-portal-marquee"
            type="text"
            value={settings.portalMarqueeText ?? ''}
            onChange={(e) => updateSettings({ portalMarqueeText: e.target.value })}
            placeholder="Reminder: Setiap pengajuan order/retur wajib meminta approval Manager terlebih dahulu."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </section>

      {/* Warehouse Configuration */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg px-6 py-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Warehouse Profile</h3>
          <div className="space-y-3">
            <div>
              <label
                htmlFor="setting-wh-name"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Warehouse Name
              </label>
              <input
                id="setting-wh-name"
                type="text"
                value={settings.warehouseName}
                onChange={(e) => updateSettings({ warehouseName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="setting-wh-code"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Warehouse Code
                </label>
                <input
                  id="setting-wh-code"
                  type="text"
                  value={settings.warehouseCode}
                  onChange={(e) => updateSettings({ warehouseCode: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="setting-currency"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Currency Symbol
                </label>
                <input
                  id="setting-currency"
                  type="text"
                  maxLength={5}
                  value={settings.currencySymbol}
                  onChange={(e) => updateSettings({ currencySymbol: e.target.value || 'Rp' })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="setting-email"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Dispatch Contact Email
                </label>
                <input
                  id="setting-email"
                  type="email"
                  value={settings.contactEmail}
                  onChange={(e) => updateSettings({ contactEmail: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="setting-threshold"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Default Low-Stock Threshold
                </label>
                <input
                  id="setting-threshold"
                  type="number"
                  min={0}
                  value={settings.defaultLowStockThreshold}
                  onChange={(e) =>
                    updateSettings({
                      defaultLowStockThreshold: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="setting-manager-phone"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Manager Contact Number (Permanent Deletion Requests)
              </label>
              <input
                id="setting-manager-phone"
                type="tel"
                value={settings.managerPhone}
                onChange={(e) => updateSettings({ managerPhone: e.target.value })}
                placeholder="+62 812-3456-7890"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Shown in History Erased when someone wants to permanently delete an erased record.
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg px-6 py-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Automation &amp; Stock Rules</h3>
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-800">Deduct stock when order is placed</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Immediately reserves ordered quantities from warehouse inventory and restores them if cancelled.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.deductStockOnOrderPlace}
                onChange={(e) => updateSettings({ deductStockOnOrderPlace: e.target.checked })}
                className="w-4 h-4 mt-1 accent-blue-700 shrink-0 cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-800">Auto-export CSV snapshot on changes</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Captures an updated inventory CSV snapshot whenever you upload XLS stock or process orders.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoExportCsvEnabled}
                onChange={(e) => updateSettings({ autoExportCsvEnabled: e.target.checked })}
                className="w-4 h-4 mt-1 accent-blue-700 shrink-0 cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-800">Trigger browser file download automatically</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically downloads a .csv file to your device whenever an auto-export snapshot is generated.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoDownloadFileOnExport}
                disabled={!settings.autoExportCsvEnabled}
                onChange={(e) => updateSettings({ autoDownloadFileOnExport: e.target.checked })}
                className="w-4 h-4 mt-1 accent-blue-700 shrink-0 cursor-pointer disabled:opacity-40"
              />
            </label>
          </div>

          <div className="pt-4 border-t border-slate-200">
            <p className="text-xs text-slate-500">
              Data is stored locally in this browser and synced across open tabs.
            </p>
          </div>
        </div>
      </section>

      {/* Order Numbering & Automatic Monthly Reset */}
      <section className="bg-white border border-slate-200 rounded-lg px-6 py-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Order Numbering &amp; Monthly Reset
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize how new order numbers are formatted. The counter automatically resets to 1 when a new calendar month begins.
            </p>
          </div>
          <div className="shrink-0 text-left sm:text-right">
            <span className="block text-[11px] font-medium text-slate-500">
              Next Order Number
            </span>
            <span className="font-mono text-sm font-semibold text-blue-700">
              {resolveNextOrderNumber(settings, orders).orderNumber}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="setting-order-prefix"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Prefix
            </label>
            <input
              id="setting-order-prefix"
              type="text"
              maxLength={10}
              value={settings.orderNumberPrefix}
              onChange={(e) =>
                updateSettings({
                  orderNumberPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''),
                })
              }
              onBlur={() =>
                updateSettings({
                  orderNumberPrefix: normalizeOrderPrefix(settings.orderNumberPrefix),
                })
              }
              placeholder="ORD"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="setting-order-seq"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Next Sequence Number
            </label>
            <input
              id="setting-order-seq"
              type="number"
              min={1}
              value={settings.orderNumberNextSeq}
              onChange={(e) =>
                updateSettings({
                  orderNumberNextSeq: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                  orderNumberLastMonth: getCurrentYearMonth(),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="setting-order-pad"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Digits (Zero Padding)
            </label>
            <select
              id="setting-order-pad"
              value={settings.orderNumberPadding}
              onChange={(e) =>
                updateSettings({ orderNumberPadding: Number(e.target.value) || 4 })
              }
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value={3}>3 digits (001)</option>
              <option value={4}>4 digits (0001)</option>
              <option value={5}>5 digits (00001)</option>
              <option value={6}>6 digits (000001)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <div className="space-y-2.5">
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.orderNumberIncludeYearMonth}
                onChange={(e) =>
                  updateSettings({ orderNumberIncludeYearMonth: e.target.checked })
                }
                className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
              />
              <span>
                Include year &amp; month (<span className="font-mono">YYYYMM</span>) to avoid duplicates across months
              </span>
            </label>
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.orderNumberResetMonthly}
                onChange={(e) =>
                  updateSettings({
                    orderNumberResetMonthly: e.target.checked,
                    orderNumberLastMonth: getCurrentYearMonth(),
                  })
                }
                className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
              />
              <span>
                Automatically reset sequence to 1 when the month changes (active month:{' '}
                <span className="font-mono font-medium text-slate-900">
                  {settings.orderNumberLastMonth || getCurrentYearMonth()}
                </span>
                )
              </span>
            </label>
          </div>

          <button
            type="button"
            onClick={() => {
              updateSettings({
                orderNumberNextSeq: 1,
                orderNumberLastMonth: getCurrentYearMonth(),
              });
              notify('Order counter reset', 'Next order number will start from 1.', 'info');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to 1 Now
          </button>
        </div>
      </section>

      {/* Admin Access Section */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Admin Access</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Protects Overview, Orders &amp; Fulfillment, Inventory, Order Details, WhatsApp Alerts, History Erased, and Notify Store Status.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (onAdminSignOut) {
                onAdminSignOut();
              } else {
                void logout();
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <LogOut className="w-3.5 h-3.5" />
            Lock Admin / Sign Out
          </button>
        </div>

        <div className="px-6 py-5">
          {envOverride ? (
            <p className="text-xs text-slate-600">
              Admin passcode is configured via the server environment variable{' '}
              <span className="font-mono text-slate-900">ADMIN_PASSCODE</span>. Update it in Settings → Secrets to change it.
            </p>
          ) : (
            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="setting-current-pw"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Current Password
                  </label>
                  <input
                    id="setting-current-pw"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setting-new-pw"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    New Password
                  </label>
                  <input
                    id="setting-new-pw"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                    placeholder="At least 8 characters"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setting-confirm-pw"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="setting-confirm-pw"
                    type="password"
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => {
                      setConfirmNewPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              {passwordError && (
                <p className="text-xs font-medium text-red-700">{passwordError}</p>
              )}
              <button
                type="submit"
                disabled={savingPassword}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {savingPassword ? 'Updating...' : 'Update Admin Password'}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Data Management Section */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Data Management</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Permanently clear warehouse stock or your partner store list, or restore the sample dataset.
          </p>
        </div>
        <div className="divide-y divide-slate-100">
          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900">Remove all warehouse stock</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Deletes all {inventory.length} SKU{inventory.length === 1 ? '' : 's'} currently in warehouse inventory.
              </p>
            </div>
            {confirmAction !== 'inventory' ? (
              <button
                type="button"
                disabled={inventory.length === 0}
                onClick={() => {
                  setConfirmResetText('');
                  setConfirmAction('inventory');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove All Stock
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                <input
                  type="text"
                  value={confirmResetText}
                  onChange={(e) => setConfirmResetText(e.target.value)}
                  placeholder='Ketik "Reset Data"'
                  autoFocus
                  className="w-40 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-600"
                />
                <button
                  type="button"
                  disabled={!isResetPhraseValid}
                  onClick={() => {
                    clearAllInventory();
                    setConfirmAction(null);
                    setConfirmResetText('');
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                >
                  Confirm Delete All Stock
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmAction(null);
                    setConfirmResetText('');
                  }}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900">Remove all partner stores</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Clears all {stores.length} store{stores.length === 1 ? '' : 's'} from the directory. Existing order history stays intact.
              </p>
            </div>
            {confirmAction !== 'stores' ? (
              <button
                type="button"
                disabled={stores.length === 0}
                onClick={() => {
                  setConfirmResetText('');
                  setConfirmAction('stores');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove All Stores
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                <input
                  type="text"
                  value={confirmResetText}
                  onChange={(e) => setConfirmResetText(e.target.value)}
                  placeholder='Ketik "Reset Data"'
                  autoFocus
                  className="w-40 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-600"
                />
                <button
                  type="button"
                  disabled={!isResetPhraseValid}
                  onClick={() => {
                    clearAllStores();
                    setConfirmAction(null);
                    setConfirmResetText('');
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                >
                  Confirm Delete All Stores
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmAction(null);
                    setConfirmResetText('');
                  }}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900">Reset to sample data</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Restores the original demo inventory, partner stores, and sample orders.
              </p>
            </div>
            {confirmAction !== 'reset' ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmResetText('');
                  setConfirmAction('reset');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Data
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                <input
                  type="text"
                  value={confirmResetText}
                  onChange={(e) => setConfirmResetText(e.target.value)}
                  placeholder='Ketik "Reset Data"'
                  autoFocus
                  className="w-40 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-600"
                />
                <button
                  type="button"
                  disabled={!isResetPhraseValid}
                  onClick={() => {
                    resetDemoData();
                    setConfirmAction(null);
                    setConfirmResetText('');
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmAction(null);
                    setConfirmResetText('');
                  }}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Store XLS Import Preview Modal */}
      {importPreview && (
        <StoreImportModal
          filename={importPreview.filename}
          rows={importPreview.rows}
          onConfirm={(rows, mode) => {
            applyStoreImport(rows, mode);
            setImportPreview(null);
          }}
          onClose={() => setImportPreview(null)}
        />
      )}

      {/* Add / Edit Store Modal */}
      {storeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingStore ? 'Edit partner store' : 'Add partner store'}
        >
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setStoreModalOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveStore}
            className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingStore ? `Edit ${editingStore.name}` : 'Add Partner Store'}
              </h3>
              <button
                type="button"
                onClick={() => setStoreModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Store Code</label>
                <input
                  type="text"
                  required
                  value={formState.code}
                  onChange={(e) => setFormState((s) => ({ ...s, code: e.target.value }))}
                  placeholder="STR-006"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={formState.status}
                  onChange={(e) =>
                    setFormState((s) => ({
                      ...s,
                      status: e.target.value as 'Active' | 'Paused',
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Active">Active</option>
                  <option value="Paused">Paused</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Store Name</label>
                <input
                  type="text"
                  required
                  value={formState.name}
                  onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                  placeholder="Bayside Provisions"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Region</label>
                <input
                  type="text"
                  value={formState.region}
                  onChange={(e) => setFormState((s) => ({ ...s, region: e.target.value }))}
                  placeholder="South Bay"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={formState.contactName}
                  onChange={(e) => setFormState((s) => ({ ...s, contactName: e.target.value }))}
                  placeholder="Store Manager"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={formState.email}
                  onChange={(e) => setFormState((s) => ({ ...s, email: e.target.value }))}
                  placeholder="orders@store.example"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  WhatsApp / Phone
                </label>
                <input
                  type="text"
                  value={formState.phone}
                  onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
                  placeholder="+62 812 3456 7890"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={formState.address}
                  onChange={(e) => setFormState((s) => ({ ...s, address: e.target.value }))}
                  placeholder="Street address or loading bay info"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3 bg-slate-50/50">
              <button
                type="button"
                onClick={() => setStoreModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
              >
                {editingStore ? 'Save Changes' : 'Add Store'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
