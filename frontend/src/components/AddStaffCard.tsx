import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { Button, Card, CardHeader, CardTitle, CardContent, Input, Label, SelectInput } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';
import type { User } from '@/types';

type StaffRole = 'officer' | 'admin';

/**
 * Admin form to add a verification officer or another administrator. The new person signs
 * in with an SMS sign-in code to their own mobile; they get one SMS saying they were added.
 */
export function AddStaffCard({ onAdded }: { onAdded: (message: string) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: '', email: '', mobile: '', role: 'officer' as StaffRole });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      api.post<{ user: User; welcome_sms_sent: boolean }>('/admin/staff', {
        ...form,
        mobile: form.mobile.replace(/\D/g, '').slice(-10),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-officers'] });
      const who = res.user.role === 'admin' ? 'administrator' : 'officer';
      onAdded(
        res.welcome_sms_sent
          ? `${res.user.name} was added as an ${who}. They got an SMS telling them to sign in with a code sent to ${res.user.mobile_masked}.`
          : `${res.user.name} was added as an ${who}, but the welcome SMS could not be sent. Tell them to sign in at the login page with “Sign-in code” and their mobile number.`,
      );
      setForm({ name: '', email: '', mobile: '', role: 'officer' });
      setErrors({});
      setProblem(null);
    },
    onError: (err) => {
      const data = err instanceof ApiError ? (err.data as { errors?: Record<string, string[]> } | undefined) : undefined;
      const fieldErrors: Record<string, string> = {};
      Object.entries(data?.errors ?? {}).forEach(([k, v]) => { fieldErrors[k] = v[0]; });
      setErrors(fieldErrors);
      setProblem(err instanceof ApiError ? err.message : 'Could not add this person. Try again.');
    },
  });

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
          Add staff member
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Officers review applications assigned to them. They sign in with a code sent by SMS to the mobile you enter here, so use their own number.
        </p>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => { e.preventDefault(); create.mutate(); }}
          noValidate
        >
          <div>
            <Label htmlFor="staff-name">Full name</Label>
            <Input id="staff-name" autoComplete="off" value={form.name} onChange={set('name')} required aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'staff-name-err' : undefined} />
            {errors.name && <p id="staff-name-err" className="mt-1 text-xs font-semibold text-red-700 dark:text-red-300">{errors.name}</p>}
          </div>
          <div>
            <Label htmlFor="staff-email">Work e-mail</Label>
            <Input id="staff-email" type="email" autoComplete="off" value={form.email} onChange={set('email')} required aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'staff-email-err' : undefined} />
            {errors.email && <p id="staff-email-err" className="mt-1 text-xs font-semibold text-red-700 dark:text-red-300">{errors.email}</p>}
          </div>
          <div>
            <Label htmlFor="staff-mobile">Mobile number</Label>
            <Input id="staff-mobile" type="tel" inputMode="numeric" autoComplete="off" placeholder="10 digits" value={form.mobile} onChange={set('mobile')} required aria-invalid={Boolean(errors.mobile)} aria-describedby={errors.mobile ? 'staff-mobile-err' : undefined} />
            {errors.mobile && <p id="staff-mobile-err" className="mt-1 text-xs font-semibold text-red-700 dark:text-red-300">{errors.mobile}</p>}
          </div>
          <div>
            <Label htmlFor="staff-role">Role</Label>
            <SelectInput id="staff-role" value={form.role} onChange={set('role')}>
              <option value="officer">Verification officer</option>
              <option value="admin">Administrator</option>
            </SelectInput>
          </div>
          {problem && (
            <p role="alert" className="sm:col-span-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 dark:border-red-400/40 dark:bg-red-950/40 dark:text-red-200">
              {problem}
            </p>
          )}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={create.isPending}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {create.isPending ? 'Adding…' : form.role === 'admin' ? 'Add administrator' : 'Add officer'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
