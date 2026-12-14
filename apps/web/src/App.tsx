import { lazy, Suspense, type ReactNode } from 'react';
import {
  createBrowserRouter,
  Navigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { PublicLayout } from './components/layout/PublicLayout';
import { StaffLayout, ManagerOnly } from './components/layout/StaffLayout';
import { HomePage } from './pages/public/HomePage';
import { NotFoundPage, StaffNotFoundPage } from './pages/NotFoundPage';
import { PageSkeleton } from './components/ui/Feedback';

const RoomsPage = lazy(() =>
  import('./pages/public/RoomsPage').then((module) => ({ default: module.RoomsPage })),
);
const RoomDetailPage = lazy(() =>
  import('./pages/public/RoomDetailPage').then((module) => ({ default: module.RoomDetailPage })),
);
const BookingPage = lazy(() =>
  import('./pages/public/BookingPage').then((module) => ({ default: module.BookingPage })),
);
const BookingSuccessPage = lazy(() =>
  import('./pages/public/BookingSuccessPage').then((module) => ({
    default: module.BookingSuccessPage,
  })),
);
const OrdersPage = lazy(() =>
  import('./pages/public/OrdersPage').then((module) => ({ default: module.OrdersPage })),
);
const GuestOrderDetailPage = lazy(() =>
  import('./pages/public/GuestOrderDetailPage').then((module) => ({
    default: module.GuestOrderDetailPage,
  })),
);
const GuestLoginPage = lazy(() =>
  import('./pages/public/GuestLoginPage').then((module) => ({
    default: module.GuestLoginPage,
  })),
);
const StaffLoginPage = lazy(() =>
  import('./pages/staff/StaffLoginPage').then((module) => ({ default: module.StaffLoginPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/staff/DashboardPage').then((module) => ({ default: module.DashboardPage })),
);
const StaffOrdersPage = lazy(() =>
  import('./pages/staff/StaffOrdersPage').then((module) => ({
    default: module.StaffOrdersPage,
  })),
);
const CheckinPage = lazy(() =>
  import('./pages/staff/CheckinPage').then((module) => ({ default: module.CheckinPage })),
);
const StaffRoomsPage = lazy(() =>
  import('./pages/staff/StaffRoomsPage').then((module) => ({ default: module.StaffRoomsPage })),
);
const StaffRatesPage = lazy(() =>
  import('./pages/staff/StaffRatesPage').then((module) => ({ default: module.StaffRatesPage })),
);
const StaffReportsPage = lazy(() =>
  import('./pages/staff/StaffReportsPage').then((module) => ({
    default: module.StaffReportsPage,
  })),
);

/** 兼容 PRD 里的旧地址 /booking/:id，统一跳到 /book/:id，避免死链。 */
function LegacyBookingRedirect(): ReactNode {
  const { roomTypeId } = useParams();
  const [searchParams] = useSearchParams();
  const query = searchParams.toString();
  if (roomTypeId) {
    return <Navigate to={`/book/${roomTypeId}${query ? `?${query}` : ''}`} replace />;
  }
  return <Navigate to="/rooms" replace />;
}

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'rooms', element: <Suspense fallback={<PageSkeleton />}><RoomsPage /></Suspense> },
      { path: 'rooms/:id', element: <Suspense fallback={<PageSkeleton />}><RoomDetailPage /></Suspense> },
      { path: 'book/:roomTypeId', element: <Suspense fallback={<PageSkeleton />}><BookingPage /></Suspense> },
      { path: 'booking', element: <LegacyBookingRedirect /> },
      { path: 'booking/:roomTypeId', element: <LegacyBookingRedirect /> },
      { path: 'booking/success/:orderNo', element: <Suspense fallback={<PageSkeleton />}><BookingSuccessPage /></Suspense> },
      { path: 'orders', element: <Suspense fallback={<PageSkeleton />}><OrdersPage /></Suspense> },
      { path: 'orders/:orderNo', element: <Suspense fallback={<PageSkeleton />}><GuestOrderDetailPage /></Suspense> },
      { path: 'login', element: <Suspense fallback={<PageSkeleton />}><GuestLoginPage /></Suspense> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: 'staff/login',
    element: <Suspense fallback={<PageSkeleton />}><StaffLoginPage /></Suspense>,
  },
  {
    path: 'staff',
    element: <StaffLayout />,
    children: [
      { index: true, element: <Suspense fallback={<PageSkeleton />}><DashboardPage /></Suspense> },
      { path: 'orders', element: <Suspense fallback={<PageSkeleton />}><StaffOrdersPage /></Suspense> },
      { path: 'checkin', element: <Suspense fallback={<PageSkeleton />}><CheckinPage /></Suspense> },
      { path: 'rooms', element: <Suspense fallback={<PageSkeleton />}><StaffRoomsPage /></Suspense> },
      {
        path: 'rates',
        element: (
          <ManagerOnly>
            <Suspense fallback={<PageSkeleton />}>
              <StaffRatesPage />
            </Suspense>
          </ManagerOnly>
        ),
      },
      {
        path: 'reports',
        element: (
          <ManagerOnly>
            <Suspense fallback={<PageSkeleton />}>
              <StaffReportsPage />
            </Suspense>
          </ManagerOnly>
        ),
      },
      { path: '*', element: <StaffNotFoundPage /> },
    ],
  },
]);
