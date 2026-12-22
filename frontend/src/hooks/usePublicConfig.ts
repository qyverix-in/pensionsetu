import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { PublicConfig } from '@/types';

/** Public, non-sensitive deployment configuration (fund managers, simulated services, limits). */
export function usePublicConfig() {
  return useQuery({
    queryKey: ['public-config'],
    queryFn: () => api.get<PublicConfig>('/public/config'),
    staleTime: 60 * 60 * 1000,
  });
}

/** True when the given integration runs on a simulated adapter in this deployment. */
export function useIsSimulated(service: 'identity' | 'bank' | 'payment' | 'cra'): boolean {
  const { data } = usePublicConfig();
  // Until the config loads, assume simulated: never imply a real government check.
  return data ? data.simulated_providers.includes(service) : true;
}
