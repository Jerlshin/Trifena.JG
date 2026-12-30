import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouterRoot } from './router';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 300_000,
      gcTime: 1_800_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppRouterRoot />
    </QueryClientProvider>
  );
}
