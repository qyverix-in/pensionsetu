import type { ApplicationData } from '@/types';

/** Where "Continue my application" should take the citizen, for any journey and status. */
export function continuePath(app: Pick<ApplicationData, 'uuid' | 'status' | 'pran'> & { journey_type?: string }): string {
  if (app.status === 'pran_generated_profile_pending') return `/profile-completeness/${app.uuid}`;
  if (app.journey_type === 'tatkal' && !app.pran) return `/tatkal/${app.uuid}`;
  if (['submitted', 'under_officer_review', 'registration_completed', 'withdrawn'].includes(app.status)) {
    return `/tracking/${app.uuid}`;
  }
  return `/onboarding/${app.uuid}`;
}
