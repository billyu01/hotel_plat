import { useQuery } from '@tanstack/react-query';
import { getGuestMe } from '../lib/endpoints';
import { ApiError } from '../lib/api';
import { queryKeys } from '../lib/queryKeys';

/** 宾客会话状态；未登录时 user 为 null，不用任何本地令牌。 */
export function useGuestAuth() {
  const query = useQuery({
    queryKey: queryKeys.guestAuth,
    queryFn: getGuestMe,
    retry: false,
    staleTime: 60_000,
  });

  // 401 是“未登录”的正常状态，不应在登录页显示网络错误提示。
  const unauthorized = query.error instanceof ApiError && query.error.status === 401;
  return {
    user: query.data?.user ?? null,
    isPending: query.isPending,
    isError: query.isError && !unauthorized,
    error: unauthorized ? null : query.error,
    refetch: query.refetch,
    isFetching: query.isFetching,
  };
}
