import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Lock, Plus, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import type { UserPublic } from '@orvexa/shared-types';
import { api, ApiRequestError } from '../../lib/api';
import { useAuth } from '../../app/providers/AuthProvider';
import { AppShell } from '../../app/layouts/AppShell';
import { Button, Card, Input, Label } from '../../components/ui/primitives';

interface PasswordResetRequestItem {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  expiresAt: string;
  createdAt: string;
}

export function UsersPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [showCreate, setShowCreate] = useState(false);
  const [editingUser, setEditingUser] = useState<UserPublic | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [editFullName, setEditFullName] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canManage = hasPermission('users:create');

  const canUpdate = hasPermission('users:update');

  const { data: users = [], isLoading, error } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<UserPublic[]>('/users'),
    enabled: hasPermission('users:read'),
  });

  const { data: passwordResets = [] } = useQuery({
    queryKey: ['password-resets'],
    queryFn: () => api.get<PasswordResetRequestItem[]>('/users/password-resets'),
    enabled: canUpdate,
  });

  const createMutation = useMutation({
    mutationFn: (payload: { email: string; fullName: string; password: string; role: 'ADMIN' }) =>
      api.post<UserPublic>('/users', payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['assignable-admins'] });
      setShowCreate(false);
      setFullName('');
      setEmail('');
      setPassword('');
      setErrorMsg(null);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiRequestError ? err.message : 'Failed to create admin user.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { fullName?: string; password?: string } }) =>
      api.patch<UserPublic>(`/users/${id}`, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['assignable-admins'] });
      void queryClient.invalidateQueries({ queryKey: ['password-resets'] });
      setEditingUser(null);
      setEditFullName('');
      setEditPassword('');
      setErrorMsg(null);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiRequestError ? err.message : 'Failed to update admin user.');
    },
  });

  const dismissResetMutation = useMutation({
    mutationFn: (resetId: string) => api.delete(`/users/password-resets/${resetId}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['password-resets'] });
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch<UserPublic>(`/users/${id}/status`, { isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['assignable-admins'] });
    },
  });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    createMutation.mutate({ email, fullName, password, role: 'ADMIN' });
  };

  const handleEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setErrorMsg(null);
    const payload: { fullName?: string; password?: string } = {};
    if (editFullName.trim()) payload.fullName = editFullName.trim();
    if (editPassword.trim()) payload.password = editPassword.trim();
    updateMutation.mutate({ id: editingUser.id, payload });
  };

  return (
    <AppShell
      title="Admin & RBAC Management"
      primaryAction={
        canManage ? (
          <Button
            size="sm"
            onClick={() => {
              setErrorMsg(null);
              setShowCreate(true);
            }}
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Admin Account</span>
          </Button>
        ) : undefined
      }
    >
      {!hasPermission('users:read') ? (
        <Card className="p-6 flex items-center gap-3 text-sm text-amber-800 bg-amber-50 border-amber-200">
          <Lock className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Super Admin privileges are required to view and manage Admin accounts.</span>
        </Card>
      ) : isLoading ? (
        <Card className="p-6 text-sm text-slate-500">Loading accounts...</Card>
      ) : error ? (
        <Card className="p-6 text-sm text-red-700 bg-red-50 border-red-200">
          Unable to load user directory.
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="p-4 text-xs text-slate-600 flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
            <span>
              Role-Based Access Control active: 1 Super Admin governs regulatory verification, floor cap policy, and Admin accounts; Admins manage assigned residential projects.
            </span>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3 font-medium">Name & Email</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Last Login</th>
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">{u.fullName}</div>
                        <div className="text-xs text-slate-500 font-mono">{u.email}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-800">
                        {u.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span className={u.isActive ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                          {u.isActive ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-mono tabular-nums text-slate-500">
                        {u.lastLoginAt ? u.lastLoginAt.slice(0, 16).replace('T', ' ') : 'Never'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setErrorMsg(null);
                              setEditingUser(u);
                              setEditFullName(u.fullName);
                              setEditPassword('');
                            }}
                          >
                            Edit
                          </Button>
                          {u.role !== 'SUPER_ADMIN' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                toggleStatusMutation.mutate({ id: u.id, isActive: !u.isActive })
                              }
                            >
                              {u.isActive ? (
                                <>
                                  <UserX className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                                  <span>Deactivate</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                                  <span>Activate</span>
                                </>
                              )}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {canUpdate && passwordResets.length > 0 && (
            <Card className="overflow-hidden border-amber-200">
              <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                  <KeyRound className="w-4 h-4 text-amber-700" aria-hidden="true" />
                  <span>Pending Password Reset Requests ({passwordResets.length})</span>
                </div>
                <span className="text-xs text-amber-800">
                  Assign a temporary password or dismiss expired requests
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Account</th>
                      <th className="px-4 py-2.5 font-medium">Requested At</th>
                      <th className="px-4 py-2.5 font-medium">Expires At</th>
                      <th className="px-5 py-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {passwordResets.map((reqItem) => {
                      const matchedUser = users.find((u) => u.id === reqItem.userId);
                      return (
                        <tr key={reqItem.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <div className="font-medium text-slate-900">{reqItem.fullName}</div>
                            <div className="font-mono text-slate-500">{reqItem.email}</div>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                            {reqItem.createdAt.slice(0, 16).replace('T', ' ')}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-500">
                            {reqItem.expiresAt.slice(0, 16).replace('T', ' ')}
                          </td>
                          <td className="px-5 py-3 text-right space-x-2">
                            {matchedUser && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setErrorMsg(null);
                                  setEditingUser(matchedUser);
                                  setEditFullName(matchedUser.fullName);
                                  setEditPassword('');
                                }}
                              >
                                Reset Password
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={dismissResetMutation.isPending}
                              onClick={() => dismissResetMutation.mutate(reqItem.id)}
                            >
                              Dismiss
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Create Admin Modal */}
      {showCreate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-admin-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <Card className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 id="add-admin-title" className="text-base font-semibold text-slate-900">
                Create Admin Account
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <Label htmlFor="new-admin-name">Full Name</Label>
                <Input
                  id="new-admin-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Arjun Sundaram"
                />
              </div>
              <div>
                <Label htmlFor="new-admin-email">Email Address</Label>
                <Input
                  id="new-admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin6@orvexa.in"
                />
              </div>
              <div>
                <Label htmlFor="new-admin-pass">Initial Password (min 8 chars)</Label>
                <Input
                  id="new-admin-pass"
                  type="password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              {errorMsg && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">
                  {errorMsg}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setShowCreate(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Creating...' : 'Create Admin'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Edit Admin Modal */}
      {editingUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-admin-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <Card className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 id="edit-admin-title" className="text-base font-semibold text-slate-900">
                Edit Account · {editingUser.email}
              </h2>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleEdit} className="space-y-3">
              <div>
                <Label htmlFor="edit-admin-name">Full Name</Label>
                <Input
                  id="edit-admin-name"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="edit-admin-pass">Reset Password (leave blank to keep current)</Label>
                <Input
                  id="edit-admin-pass"
                  type="password"
                  minLength={8}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                />
              </div>
              {errorMsg && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">
                  {errorMsg}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditingUser(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
