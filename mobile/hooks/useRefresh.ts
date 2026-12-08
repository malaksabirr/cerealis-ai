import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

/** « Tirer pour actualiser » : relance les requêtes de l'écran visible. */
export function useRefresh() {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await client.refetchQueries({ type: 'active' });
    } finally {
      setRefreshing(false);
    }
  };
  return { refreshing, onRefresh };
}
