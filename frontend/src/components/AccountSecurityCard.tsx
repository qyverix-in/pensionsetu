import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Download, Trash2 } from 'lucide-react';
import { Button, Card, CardHeader, CardTitle, CardContent, Input, Label, FieldError } from '@/components/ui/primitives';
import { useAuth } from '@/contexts/AuthContext';
import { api, ApiError } from '@/lib/api';
import { safeDownloadBlob } from '@/lib/utils';

function fieldError(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  const data = err.data as { errors?: Record<string, string[]> } | null;
  return (data?.errors ? Object.values(data.errors)[0]?.[0] : undefined) ?? err.message;
}

/**
 * Password change plus data-principal rights (access & erasure) for the signed-in user.
 */
export function AccountSecurityCard() {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();
  const navigate = useNavigate();

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [exportBusy, setExportBusy] = useState(false);
  const [exportErr, setExportErr] = useState<string | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);

  const isCitizen = user?.role === 'citizen';

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (pw.next !== pw.confirm) {
      setPwMsg({ ok: false, text: 'New passwords do not match.' });
      return;
    }
    setPwBusy(true);
    try {
      const res = await api.post<{ message: string }>('/auth/change-password', {
        current_password: pw.current,
        password: pw.next,
        password_confirmation: pw.confirm,
      });
      setPw({ current: '', next: '', confirm: '' });
      setPwMsg({ ok: true, text: res.message });
    } catch (err) {
      setPwMsg({ ok: false, text: fieldError(err, 'Unable to change password.') });
    } finally {
      setPwBusy(false);
    }
  };

  const exportData = async () => {
    setExportBusy(true);
    setExportErr(null);
    try {
      const blob = await api.download('/account/export');
      safeDownloadBlob(blob, `pensionsetu-my-data-${new Date().toISOString().slice(0, 10)}.json`);
    } catch (err) {
      setExportErr(err instanceof ApiError ? err.message : 'Export failed.');
    } finally {
      setExportBusy(false);
    }
  };

  const deleteAccount = async () => {
    setDeleteBusy(true);
    setDeleteErr(null);
    try {
      await api.delete('/account', { confirm: deleteConfirm, password: deletePassword || undefined });
      setUser(null);
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteErr(fieldError(err, 'Unable to delete account.'));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-teal-primary" aria-hidden="true" />
          {t('security.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-8">
        {(
          <form onSubmit={changePassword} className="space-y-3 max-w-md" noValidate>
            <h3 className="text-sm font-bold text-teal-deep dark:text-mint">{t('security.changePassword')}</h3>
            <div>
              <Label htmlFor="cp-current">{t('security.currentPassword')}</Label>
              <Input id="cp-current" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
            </div>
            <div>
              <Label htmlFor="cp-new">{t('auth.newPassword')}</Label>
              <Input id="cp-new" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required aria-describedby="cp-rules" />
              <p id="cp-rules" className="mt-1 text-[11px] text-muted-foreground">{t('auth.passwordRules')}</p>
            </div>
            <div>
              <Label htmlFor="cp-confirm">{t('auth.confirmPassword')}</Label>
              <Input id="cp-confirm" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required />
            </div>
            {pwMsg && (
              <div role={pwMsg.ok ? 'status' : 'alert'} className={pwMsg.ok ? 'text-xs font-semibold text-emerald-700' : ''}>
                {pwMsg.ok ? pwMsg.text : <FieldError htmlFor="cp-confirm" message={pwMsg.text} />}
              </div>
            )}
            <Button type="submit" disabled={pwBusy || !pw.current || !pw.next}>
              {pwBusy ? t('app.loading') : t('security.updatePassword')}
            </Button>
          </form>
        )}

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-teal-deep dark:text-mint">{t('security.exportTitle')}</h3>
          <p className="text-xs text-muted-foreground">{t('security.exportBody')}</p>
          <Button type="button" variant="outline" onClick={() => void exportData()} disabled={exportBusy}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {exportBusy ? t('app.loading') : t('security.exportButton')}
          </Button>
          <FieldError message={exportErr} />
        </div>

        {isCitizen && (
          <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/60 p-4 dark:border-rose-900 dark:bg-rose-950/20">
            <h3 className="text-sm font-bold text-rose-900 dark:text-rose-100">{t('security.deleteTitle')}</h3>
            <p className="text-xs text-rose-900/80 dark:text-rose-100/80">{t('security.deleteBody')}</p>
            <div className="grid sm:grid-cols-2 gap-3 max-w-xl">
              <div>
                <Label htmlFor="del-confirm">{t('security.deleteConfirmLabel')}</Label>
                <Input id="del-confirm" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} autoComplete="off" />
              </div>
              {(
                <div>
                  <Label htmlFor="del-password">{t('security.currentPassword')}</Label>
                  <Input id="del-password" type="password" autoComplete="current-password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
                </div>
              )}
            </div>
            <FieldError htmlFor="del-password" message={deleteErr} />
            <Button
              type="button"
              variant="danger"
              onClick={() => void deleteAccount()}
              data-voice-confirm
              disabled={deleteBusy || deleteConfirm !== 'DELETE' || !deletePassword}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {deleteBusy ? t('app.loading') : t('security.deleteButton')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
