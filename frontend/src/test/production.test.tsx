import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '@/i18n';
import { api, ApiError } from '@/lib/api';
import { firstValidationMessage, ResetPasswordPage } from '@/pages/AuthPages';
import { AuthProvider } from '@/contexts/AuthContext';
import { AccessibilityProvider } from '@/contexts/AccessibilityContext';
import { NetworkProvider } from '@/contexts/NetworkContext';

type FetchArgs = [RequestInfo | URL, RequestInit | undefined];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('API client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends a JSON body with DELETE requests (account erasure confirmation)', async () => {
    const fetchMock = vi.fn<(...args: FetchArgs) => Promise<Response>>().mockResolvedValue(jsonResponse({ message: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);

    await api.delete('/account', { confirm: 'DELETE' });

    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe('DELETE');
    expect(init?.body).toBe(JSON.stringify({ confirm: 'DELETE' }));
  });

  it('forwards the idempotency key header for payment submissions', async () => {
    const fetchMock = vi.fn<(...args: FetchArgs) => Promise<Response>>().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await api.post('/applications/x/submit', { payment_method: 'upi' }, 'submit-key-1');

    const headers = fetchMock.mock.calls[0][1]?.headers as Headers;
    expect(headers.get('Idempotency-Key')).toBe('submit-key-1');
  });

  it('surfaces submission blockers on 422 responses', async () => {
    const blockers = [{ code: 'MATCH_DOB_DOC', message: 'DOB mismatch', step: 3, field_path: 'profile.dob' }];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ message: 'not ready', blockers }, 422)));

    const err = await api.post('/applications/x/submit', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(422);
    expect(((err as ApiError).data as { blockers: unknown[] }).blockers).toHaveLength(1);
  });
});

describe('Validation error helper', () => {
  it('prefers the first field-level Laravel error over the generic summary', () => {
    const err = new ApiError('The given data was invalid.', 422, { errors: { password: ['Password is incorrect.'] } });
    expect(firstValidationMessage(err)).toBe('Password is incorrect.');
    expect(firstValidationMessage(new ApiError('Server error', 500, null))).toBe('Server error');
  });
});

describe('Reset password page', () => {
  beforeEach(() => {
    // AuthProvider probes /auth/me on mount; reset posts the new password.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) return jsonResponse({ message: 'Unauthenticated.' }, 401);
        if (url.includes('/auth/reset-password')) return jsonResponse({ message: 'Your password has been reset.' });
        return jsonResponse({});
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const renderAt = (path: string) =>
    render(
      <AccessibilityProvider>
        <NetworkProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/login" element={<p>login page</p>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
        </NetworkProvider>
      </AccessibilityProvider>,
    );

  it('explains when the reset link is incomplete', () => {
    renderAt('/reset-password');
    expect(screen.getByRole('alert')).toHaveTextContent(/incomplete/i);
  });

  it('rejects weak passwords client-side and submits valid ones with the token', async () => {
    renderAt('/reset-password?token=abc123&email=sita%40example.org');

    fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'short' } });
    fireEvent.change(screen.getByLabelText(/Confirm new password/i), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /Reset password/i }));
    // Hint text + inline error both render the rule; the error is the second occurrence.
    expect(await screen.findAllByText(/At least 8 characters/i)).toHaveLength(2);
    expect((fetch as unknown as { mock: { calls: FetchArgs[] } }).mock.calls.some(([u]) => String(u).includes('/auth/reset-password'))).toBe(false);

    fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'Stronger123' } });
    fireEvent.change(screen.getByLabelText(/Confirm new password/i), { target: { value: 'Stronger123' } });
    fireEvent.click(screen.getByRole('button', { name: /Reset password/i }));

    expect(await screen.findByText(/Your password has been reset/i)).toBeInTheDocument();
    const resetCall = (fetch as unknown as { mock: { calls: FetchArgs[] } }).mock.calls.find(([u]) => String(u).includes('/auth/reset-password'));
    expect(JSON.parse(String(resetCall?.[1]?.body))).toMatchObject({ token: 'abc123', email: 'sita@example.org', password: 'Stronger123' });
  });
});
