import { useQuery } from '@tanstack/react-query';
import { getGuestMe } from '../lib/endpoints';
import { queryKeys } from '../lib/queryKeys';

/** 宾客会话状态；未登录时 user 为 null，不用任何本地令牌。 */
export function useGuestAuth() {
  const query = useQuery({
    queryKey: queryKeys.guestAuth,
    queryFn: getGuestMe,
    retry: false,
    staleTime: 60_000,
  });

  return {
    user: query.data?.user ?? null,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isFetching: query.isFetching,
  };
}
