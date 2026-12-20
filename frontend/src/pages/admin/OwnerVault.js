import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Crown, Eye, FileText, KeyRound, Loader2, Lock } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

export default function AdminOwnerVault() {
  const [items, setItems] = useState([]);
  const [storagePath, setStoragePath] = useState('');
  const [storageMode, setStorageMode] = useState('local');
  const [loading, setLoading] = useState(true);
  const [accessLoading, setAccessLoading] = useState(true);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [passwordConfigured, setPasswordConfigured] = useState(false);
  const [fileUnlocked, setFileUnlocked] = useState(false);
  const [filePasswordConfigured, setFilePasswordConfigured] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [verifyingId, setVerifyingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [unlocking, setUnlocking] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [fileUnlocking, setFileUnlocking] = useState(false);
  const [filePasswordSaving, setFilePasswordSaving] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [fileUnlockPassword, setFileUnlockPassword] = useState('');
  const [fileCurrentPassword, setFileCurrentPassword] = useState('');
  const [fileNewPassword, setFileNewPassword] = useState('');
  const [error, setError] = useState('');
  const previewObjectUrlRef = useRef('');

  const loadVault = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getOwnerVault();
      setItems(Array.isArray(data?.items) ? data.items : []);
      setStorageMode(data?.storage_mode || 'local');
      setStoragePath(data?.storage_path || '');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load owner vault.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAccess = useCallback(async () => {
    setAccessLoading(true);
    setError('');
    try {
      const [vaultAccess, fileAccess] = await Promise.all([
        adminAPI.getOwnerVaultAccess(),
        adminAPI.getOwnerVaultFileAccess(),
      ]);
      setPasswordConfigured(Boolean(vaultAccess.data?.password_configured));
      setVaultUnlocked(Boolean(vaultAccess.data?.unlocked));
      setFilePasswordConfigured(Boolean(fileAccess.data?.password_configured));
      if (vaultAccess.data?.unlocked) {
        try {
          await adminAPI.lockOwnerVaultFiles();
        } catch (lockErr) {
          console.error('Failed to clear stale file unlock:', lockErr);
        }
      }
      setFileUnlocked(false);
      setSelectedItem(null);
      setPreviewUrl('');
      if (vaultAccess.data?.unlocked) {
        await loadVault();
      } else {
        setLoading(false);
      }
    } catch (err) {
      setPasswordConfigured(false);
      setVaultUnlocked(false);
      setFilePasswordConfigured(false);
      setFileUnlocked(false);
      setLoading(false);
      setError(err.response?.data?.detail || 'Failed to load owner vault access.');
    } finally {
      setAccessLoading(false);
    }
  }, [loadVault]);

  useEffect(() => {
    loadAccess();
    return () => {
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
      }
    };
  }, [loadAccess]);

  const handleUnlock = async () => {
    if (!unlockPassword.trim()) {
      setError('Enter the owner vault password.');
      return;
    }
    setUnlocking(true);
    setError('');
    try {
      await adminAPI.unlockOwnerVault({ password: unlockPassword.trim() });
      setVaultUnlocked(true);
      setUnlockPassword('');
      await loadVault();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to unlock owner vault.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleSavePassword = async () => {
    if (!newPassword.trim()) {
      setError('Enter a new owner vault password.');
      return;
    }
    if (newPassword.trim().length < 8) {
      setError('Owner vault password must be at least 8 characters.');
      return;
    }
    setPasswordSaving(true);
    setError('');
    try {
      await adminAPI.setOwnerVaultPassword({
        current_password: currentPassword.trim() || null,
        new_password: newPassword.trim(),
      });
      await adminAPI.unlockOwnerVault({ password: newPassword.trim() });
      setPasswordConfigured(true);
      setVaultUnlocked(true);
      setCurrentPassword('');
      setNewPassword('');
      await loadVault();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save owner vault password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleUnlockFiles = async () => {
    if (!fileUnlockPassword.trim()) {
      setError('Enter the file password.');
      return;
    }
    setFileUnlocking(true);
    setError('');
    try {
      await adminAPI.unlockOwnerVaultFiles({ password: fileUnlockPassword.trim() });
      setFileUnlocked(true);
      setFileUnlockPassword('');
      await loadVault();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to unlock files.');
    } finally {
      setFileUnlocking(false);
    }
  };

  const handleSaveFilePassword = async () => {
    if (!fileNewPassword.trim()) {
      setError('Enter a new file password.');
      return;
    }
    if (fileNewPassword.trim().length < 8) {
      setError('Owner vault file password must be at least 8 characters.');
      return;
    }
    setFilePasswordSaving(true);
    setError('');
    try {
      await adminAPI.setOwnerVaultFilePassword({
        current_password: fileCurrentPassword.trim() || null,
        new_password: fileNewPassword.trim(),
      });
      await adminAPI.unlockOwnerVaultFiles({ password: fileNewPassword.trim() });
      setFilePasswordConfigured(true);
      setFileUnlocked(true);
      setFileCurrentPassword('');
      setFileNewPassword('');
      await loadVault();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save file password.');
    } finally {
      setFilePasswordSaving(false);
    }
  };

  const handleView = async (item) => {
    if (!item?.id) return;
    if (!item.compliance_document_path || item.compliance_document_removed_at) {
      setSelectedItem(item);
      setPreviewUrl('');
      setError('This W-9 was deleted off-platform.');
      return;
    }
    if (!fileUnlocked) {
      setSelectedItem(item);
      setPreviewUrl('');
      setError('Unlock the file password before viewing documents.');
      return;
    }
    setSelectedItem(item);
    setPreviewLoading(true);
    setError('');
    try {
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
        previewObjectUrlRef.current = '';
      }
      const { data } = await adminAPI.getOwnerVaultDocument(item.id);
      const objectUrl = URL.createObjectURL(data);
      previewObjectUrlRef.current = objectUrl;
      setPreviewUrl(objectUrl);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load document preview.');
      setPreviewUrl('');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleVerify = async (item) => {
    if (!item?.id) return;
    setVerifyingId(item.id);
    setError('');
    try {
      await adminAPI.verifyCompliance(item.id);
      await loadVault();
      setSelectedItem((current) => (current?.id === item.id ? { ...current, compliance_status: 'VERIFIED' } : current));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to verify compliance status.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDelete = async (item) => {
    if (!item?.id) return;
    if (!window.confirm('Delete this W-9 from platform storage? The account will stay verified.')) {
      return;
    }
    setDeletingId(item.id);
    setError('');
    try {
      await adminAPI.deleteOwnerVaultDocument(item.id);
      await loadVault();
      setSelectedItem((current) => (
        current?.id === item.id
          ? { ...current, compliance_document_path: null, compliance_document_removed_at: new Date().toISOString(), compliance_status: 'VERIFIED' }
          : current
      ));
      setPreviewUrl('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete W-9 document.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredItems = items.filter((item) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [item.name, item.email, item.role, item.plan, item.compliance_status]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));
  });

  const statusCounts = items.reduce((acc, item) => {
    const status = (item.compliance_status || 'PENDING').toUpperCase();
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});

  const unlockedView = (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <div className="flex-1">
        <div className="mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 flex items-center justify-center">
              <Crown className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white">Owner Area</h1>
              <p className="text-gray-400 text-sm">Private owner-only access to local compliance storage. Files require a second password to open.</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="rounded-xl border border-white/10 bg-surface p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Documents</p>
            <p className="font-unbounded text-2xl text-white">{items.length}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-surface p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Pending</p>
            <p className="font-unbounded text-2xl text-amber-300">{statusCounts.PENDING || 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-surface p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Verified</p>
            <p className="font-unbounded text-2xl text-emerald-300">{statusCounts.VERIFIED || 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-surface p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Mode</p>
            <p className="font-unbounded text-lg text-white">{storageMode}</p>
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 mb-6 flex items-start gap-3">
          <Lock className="w-4 h-4 text-amber-300 mt-0.5" />
          <div>
            <p className="text-sm text-amber-100">This area is visible only to the owner role.</p>
            <p className="text-xs text-amber-200/70 mt-1">Storage path: {storagePath || 'secure_docs/compliance'}</p>
          </div>
        </div>

        <div className="relative mb-6">
          <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, plan, or status..."
            className="pl-10 bg-surface border-white/10 text-white"
          />
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <div className="space-y-4">
            {filteredItems.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-surface p-8 text-center text-gray-400">
                No compliance documents found.
              </div>
            ) : (
              filteredItems.map((item) => {
                const verified = (item.compliance_status || '').toUpperCase() === 'VERIFIED';
                const documentRemoved = Boolean(item.compliance_document_removed_at);
                const hasDocument = Boolean(item.compliance_document_path) && !documentRemoved;
                return (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-xl border border-white/10 bg-surface p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${verified ? 'bg-emerald-500/15' : 'bg-amber-500/15'}`}>
                          <FileText className={`w-4 h-4 ${verified ? 'text-emerald-300' : 'text-amber-300'}`} />
                        </div>
                        <div>
                          <p className="text-white font-medium">{item.name || 'Unnamed user'}</p>
                          <p className="text-sm text-gray-400">{item.email || 'No email'} • {item.plan || 'artist'} • {item.role || 'artist'}</p>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center gap-2 text-xs flex-wrap">
                        <span className={`px-2.5 py-1 rounded-full border ${verified ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
                          {(item.compliance_status || 'PENDING').toUpperCase()}
                        </span>
                        <span className="text-gray-300">{(item.compliance_form_type || 'Form type not recorded').toUpperCase()}</span>
                        <span className="text-gray-500">
                          {item.compliance_uploaded_at ? `Uploaded ${new Date(item.compliance_uploaded_at).toLocaleString()}` : 'No upload timestamp'}
                        </span>
                        {documentRemoved && (
                          <span className="rounded-full border border-white/10 bg-surface-elevated px-2.5 py-1 text-gray-300">
                            Stored off-platform
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleView(item)}
                        disabled={!hasDocument || !fileUnlocked}
                        className="border-white/10 bg-surface-elevated text-white hover:bg-white/5"
                      >
                        <Eye className="w-4 h-4 mr-2" />
                        View File
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleDelete(item)}
                        disabled={deletingId === item.id || !hasDocument || !fileUnlocked}
                        className="border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 hover:text-white"
                      >
                        {deletingId === item.id ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Deleting...
                          </>
                        ) : (
                          'Delete W-9'
                        )}
                      </Button>
                      <Button
                        type="button"
                        onClick={() => handleVerify(item)}
                        disabled={verifyingId === item.id || verified || !fileUnlocked}
                        className="bg-amber-500 hover:bg-amber-600 text-white"
                      >
                        {verifyingId === item.id ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Verifying...
                          </>
                        ) : verified ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 mr-2" />
                            Verified
                          </>
                        ) : (
                          <>
                            <Crown className="w-4 h-4 mr-2" />
                            Verify
                          </>
                        )}
                      </Button>
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>
        )}
      </div>

      <div className="w-full lg:w-[440px]">
        <div className="sticky top-24 rounded-2xl border border-white/10 bg-surface p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-unbounded text-lg text-white">Preview</h2>
              <p className="text-sm text-gray-400">Select a document to inspect it privately.</p>
            </div>
            {previewLoading && <Loader2 className="w-5 h-5 text-[#0070f3] animate-spin" />}
          </div>

          <div className="mb-4 rounded-xl border border-white/10 bg-surface-elevated p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-unbounded text-sm text-white">File Password</h3>
                <p className="text-xs text-gray-400 mt-1">
                  {filePasswordConfigured
                    ? 'Unlock this before previewing W-9 files.'
                    : 'Set the first password for W-9 access.'}
                </p>
              </div>
              <Lock className={`w-4 h-4 ${fileUnlocked ? 'text-emerald-300' : 'text-amber-300'}`} />
            </div>
            <div className="mt-3 space-y-3">
              {filePasswordConfigured ? (
                <Input
                  type="password"
                  value={fileUnlockPassword}
                  onChange={(e) => setFileUnlockPassword(e.target.value)}
                  placeholder="File password"
                  className="bg-surface border-white/10 text-white"
                />
              ) : (
                <>
                  <Input
                    type="password"
                    value={fileCurrentPassword}
                    onChange={(e) => setFileCurrentPassword(e.target.value)}
                    placeholder="Current file password (optional)"
                    className="bg-surface border-white/10 text-white"
                  />
                  <Input
                    type="password"
                    value={fileNewPassword}
                    onChange={(e) => setFileNewPassword(e.target.value)}
                    placeholder="New file password"
                    className="bg-surface border-white/10 text-white"
                  />
                </>
              )}
              <Button
                type="button"
                onClick={filePasswordConfigured ? handleUnlockFiles : handleSaveFilePassword}
                disabled={filePasswordConfigured ? fileUnlocking : filePasswordSaving}
                className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
              >
                {filePasswordConfigured
                  ? (fileUnlocking ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <KeyRound className="w-4 h-4 mr-2" />)
                  : (filePasswordSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <KeyRound className="w-4 h-4 mr-2" />)}
                {filePasswordConfigured ? (fileUnlocked ? 'Files Unlocked' : 'Unlock Files') : 'Set File Password'}
              </Button>
            </div>
          </div>

          {selectedItem ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                <p className="text-white font-medium">{selectedItem.name || 'Unnamed user'}</p>
                <p className="text-sm text-gray-400">{selectedItem.email || 'No email'}</p>
                <p className="mt-2 text-xs text-gray-500">
                  Status: <span className="text-white">{selectedItem.compliance_status || 'PENDING'}</span>
                </p>
                {selectedItem.compliance_document_removed_at && (
                  <p className="mt-1 text-xs text-emerald-300">
                    W-9 stored off-platform. Verification remains on file.
                  </p>
                )}
              </div>

              {previewUrl ? (
                <iframe
                  title="Owner Vault Preview"
                  src={previewUrl}
                  className="w-full h-[520px] rounded-xl border border-white/10 bg-black"
                />
              ) : selectedItem.compliance_document_removed_at ? (
                <div className="rounded-xl border border-dashed border-white/10 bg-surface-elevated p-10 text-center text-gray-400">
                  This W-9 has been deleted from platform storage. Verification is still retained.
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-white/10 bg-surface-elevated p-10 text-center text-gray-400">
                  Preview not available.
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                <h3 className="font-unbounded text-base text-white mb-3">Vault Password</h3>
                <p className="text-sm text-gray-400 mb-4">
                  {passwordConfigured
                    ? 'Change the password after confirming the current one.'
                    : 'Set the first password to lock the vault.'}
                </p>
                <div className="space-y-3">
                  <Input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder={passwordConfigured ? 'Current password' : 'Current password (optional)'}
                    className="bg-surface border-white/10 text-white"
                  />
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password"
                    className="bg-surface border-white/10 text-white"
                  />
                  <Button
                    type="button"
                    onClick={handleSavePassword}
                    disabled={passwordSaving}
                    className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  >
                    {passwordSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <KeyRound className="w-4 h-4 mr-2" />}
                    {passwordConfigured ? 'Change Password' : 'Set Password'}
                  </Button>
                </div>
              </div>

            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-surface-elevated p-10 text-center text-gray-400">
              Pick a document to preview it here.
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const lockedView = (
    <div className="max-w-2xl mx-auto rounded-2xl border border-white/10 bg-surface p-6 sm:p-8">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-lg bg-amber-500/15 flex items-center justify-center">
          <KeyRound className="w-5 h-5 text-amber-300" />
        </div>
        <div>
          <h1 className="font-unbounded text-2xl font-bold text-white">Owner Vault Locked</h1>
          <p className="text-gray-400 text-sm">Set or unlock the private vault before viewing compliance storage.</p>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {passwordConfigured ? (
          <div className="rounded-xl border border-white/10 bg-surface-elevated p-5">
            <h2 className="font-unbounded text-lg text-white mb-2">Unlock Vault</h2>
            <p className="text-sm text-gray-400 mb-4">Enter the vault password you set to open owner storage.</p>
            <Input
              type="password"
              value={unlockPassword}
              onChange={(e) => setUnlockPassword(e.target.value)}
              placeholder="Vault password"
              className="bg-surface border-white/10 text-white"
            />
            <Button
              type="button"
              onClick={handleUnlock}
              disabled={unlocking}
              className="mt-4 w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
            >
              {unlocking ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <KeyRound className="w-4 h-4 mr-2" />}
              Unlock Vault
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-white/10 bg-surface-elevated p-5">
            <h2 className="font-unbounded text-lg text-white mb-2">Set Vault Password</h2>
            <p className="text-sm text-gray-400 mb-4">Create the first password for owner vault access.</p>
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New vault password"
              className="bg-surface border-white/10 text-white"
            />
            <Button
              type="button"
              onClick={handleSavePassword}
              disabled={passwordSaving}
              className="mt-4 w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
            >
              {passwordSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <KeyRound className="w-4 h-4 mr-2" />}
              Save Password
            </Button>
          </div>
        )}

        <div className="rounded-xl border border-white/10 bg-surface-elevated p-5">
          <h2 className="font-unbounded text-lg text-white mb-2">Password Settings</h2>
          <p className="text-sm text-gray-400 mb-4">
            {passwordConfigured
              ? 'You can change the vault password after unlocking it.'
              : 'Once you set a password, the vault will require it on future visits.'}
          </p>
          <div className="space-y-3">
            <Input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder={passwordConfigured ? 'Current vault password' : 'Current password (optional)'}
              className="bg-surface border-white/10 text-white"
            />
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New vault password"
              className="bg-surface border-white/10 text-white"
            />
            <Button
              type="button"
              onClick={handleSavePassword}
              disabled={passwordSaving}
              className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
            >
              {passwordSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <KeyRound className="w-4 h-4 mr-2" />}
              {passwordConfigured ? 'Change Password' : 'Set Password'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {accessLoading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : vaultUnlocked ? unlockedView : lockedView}
      </div>
    </Layout>
  );
}
