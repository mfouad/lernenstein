import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Redirect } from 'wouter';
import { usePathname } from 'wouter/use-browser-location';
import { useIsMobile } from './hooks/useIsMobile.ts';
import { legacyPath, parsePath } from './lib/route.ts';
import { MobileHome } from './mobile/MobileLayout.tsx';
import { SongPage } from './SongPage.tsx';
import { useSettings } from './store/settings.ts';
import './index.css';

const LibraryPage = lazy(() => import('./components/LibraryPage.tsx'));
const Studio = lazy(() => import('./studio/Studio.tsx'));
const SharedPage = lazy(() => import('./components/SharedPage.tsx'));

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });

const moved = legacyPath(location.hash, useSettings.getState());
if (moved) history.replaceState(null, '', moved);

function Root() {
  const path = usePathname();
  const route = parsePath(path);
  const mobile = useIsMobile(); // phones have the library in the app's own tab bar
  if (route.page === 'song') return <SongPage route={route} />;
  if (route.page === 'studio') return <Suspense fallback={null}><Studio slug={route.slug} /></Suspense>;
  if (route.page === 'shared') return <Suspense fallback={null}><SharedPage /></Suspense>;
  if (path !== '/') return <Redirect to="/" replace />;
  return mobile ? <MobileHome /> : <Suspense fallback={null}><LibraryPage /></Suspense>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Root />
    </QueryClientProvider>
  </StrictMode>,
);
