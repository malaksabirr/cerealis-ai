import { useQuery } from '@tanstack/react-query';

import { api } from '@/services/api';

/** État du serveur (route publique). Rafraîchi chaque minute tant que l'écran est visible. */
export const useHealth = () =>
  useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => api.health(signal),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

/** Métadonnées : passe par la clé ajoutée par nginx, donc valide aussi le proxy. */
export const useMetadata = () =>
  useQuery({
    queryKey: ['metadata'],
    queryFn: ({ signal }) => api.metadata(signal),
  });
