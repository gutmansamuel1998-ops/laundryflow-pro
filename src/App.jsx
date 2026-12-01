import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import { lazy, Suspense } from 'react';
import PageLoading from '@/components/PageLoading';
import PremiumGuard from '@/components/premium/PremiumGuard';
import NativeAuthReturn from '@/pages/NativeAuthReturn';
import NativeSignIn from '@/components/auth/NativeSignIn';

// Pages are fetched the first time they are opened, so the first screen (and the native shell)
// starts before every other page has downloaded. The spinner below is the app's existing one.
const TagScanner = lazy(() => import('@/pages/TagScanner'));
const StainGuidance = lazy(() => import('@/pages/StainGuidance'));
const RoutineBuilder = lazy(() => import('@/pages/RoutineBuilder'));
const BusinessInfo = lazy(() => import('@/pages/BusinessInfo'));
const PrivacyPolicy = lazy(() => import('@/pages/PrivacyPolicy'));
const TermsOfService = lazy(() => import('@/pages/TermsOfService'));
const RefundPolicy = lazy(() => import('@/pages/RefundPolicy'));
const ThankYou = lazy(() => import('@/pages/ThankYou'));
const Supplies = lazy(() => import('@/pages/Supplies'));
const ShoppingList = lazy(() => import('@/pages/ShoppingList'));
const SupplyAnalytics = lazy(() => import('@/pages/SupplyAnalytics'));
const SupplyDashboard = lazy(() => import('@/pages/SupplyDashboard'));
const CycleRecommender = lazy(() => import('@/pages/CycleRecommender'));
const LaundryCalendar = lazy(() => import('@/pages/LaundryCalendar'));
const Premium = lazy(() => import('@/pages/Premium'));
const SmartWash = lazy(() => import('@/pages/SmartWash'));
const SmartPredictions = lazy(() => import('@/pages/SmartPredictions'));
const SmartPlanner = lazy(() => import('@/pages/SmartPlanner'));
const StainScanner = lazy(() => import('@/pages/StainScanner'));
const SmartScheduler = lazy(() => import('@/pages/SmartScheduler'));
const FabricCareLibrary = lazy(() => import('@/pages/FabricCareLibrary'));
const LoadPlanner = lazy(() => import('@/pages/LoadPlanner'));
const DigitalCloset = lazy(() => import('@/pages/DigitalCloset'));
const LaundryBasket = lazy(() => import('@/pages/LaundryBasket'));
const AirDryTracker = lazy(() => import('@/pages/AirDryTracker'));
const IroningGuide = lazy(() => import('@/pages/IroningGuide'));
const IroningQueue = lazy(() => import('@/pages/IroningQueue'));
const IroningDashboard = lazy(() => import('@/pages/IroningDashboard'));
const HouseholdManagement = lazy(() => import('@/pages/HouseholdManagement'));
const DormUtilities = lazy(() => import('@/pages/DormUtilities'));
const LaundryFunds = lazy(() => import('@/pages/LaundryFunds'));
const Bubbles = lazy(() => import('@/pages/Bubbles'));
const Session = lazy(() => import('@/pages/Session'));
const SettingsCare = lazy(() => import('@/pages/SettingsCare'));
const HomeLegacy = lazy(() => import('@/legacy/HomeLegacy'));

const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin, isNative } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Native app: show a Sign in button (browser sign-in starts only when tapped)
      if (isNative) return <NativeSignIn />;
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Render the main app
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
      <Route path="/" element={
        <LayoutWrapper currentPageName={mainPageKey}>
          <MainPage />
        </LayoutWrapper>
      } />
      {Object.entries(Pages).map(([path, Page]) => (
        <Route
          key={path}
          path={`/${path}`}
          element={
            <LayoutWrapper currentPageName={path}>
              <Page />
            </LayoutWrapper>
          }
        />
      ))}
      <Route path="/TagScanner" element={
        <LayoutWrapper currentPageName="TagScanner">
          <TagScanner />
        </LayoutWrapper>
      } />
      <Route path="/StainGuidance" element={
        <LayoutWrapper currentPageName="StainGuidance">
          <StainGuidance />
        </LayoutWrapper>
      } />
      <Route path="/RoutineBuilder" element={
        <LayoutWrapper currentPageName="RoutineBuilder">
          <RoutineBuilder />
        </LayoutWrapper>
      } />
      <Route path="/BusinessInfo" element={
        <LayoutWrapper currentPageName="BusinessInfo">
          <BusinessInfo />
        </LayoutWrapper>
      } />
      <Route path="/PrivacyPolicy" element={
        <LayoutWrapper currentPageName="PrivacyPolicy">
          <PrivacyPolicy />
        </LayoutWrapper>
      } />
      <Route path="/TermsOfService" element={
        <LayoutWrapper currentPageName="TermsOfService">
          <TermsOfService />
        </LayoutWrapper>
      } />
      <Route path="/RefundPolicy" element={
        <LayoutWrapper currentPageName="RefundPolicy">
          <RefundPolicy />
        </LayoutWrapper>
      } />
      <Route path="/ThankYou" element={
        <LayoutWrapper currentPageName="ThankYou">
          <ThankYou />
        </LayoutWrapper>
      } />
      <Route path="/Supplies" element={
        <LayoutWrapper currentPageName="Supplies">
          <Supplies />
        </LayoutWrapper>
      } />
      <Route path="/ShoppingList" element={
        <LayoutWrapper currentPageName="ShoppingList">
          <ShoppingList />
        </LayoutWrapper>
      } />
      <Route path="/SupplyAnalytics" element={
        <LayoutWrapper currentPageName="SupplyAnalytics">
          <PremiumGuard><SupplyAnalytics /></PremiumGuard>
        </LayoutWrapper>
      } />
      <Route path="/SupplyDashboard" element={
        <LayoutWrapper currentPageName="SupplyDashboard">
          <PremiumGuard><SupplyDashboard /></PremiumGuard>
        </LayoutWrapper>
      } />
      <Route path="/CycleRecommender" element={
        <LayoutWrapper currentPageName="CycleRecommender">
          <CycleRecommender />
        </LayoutWrapper>
      } />
      <Route path="/LaundryCalendar" element={
        <LayoutWrapper currentPageName="LaundryCalendar">
          <LaundryCalendar />
        </LayoutWrapper>
      } />
      <Route path="/Premium" element={
        <LayoutWrapper currentPageName="Premium">
          <Premium />
        </LayoutWrapper>
      } />
      <Route path="/SmartWash" element={
        <LayoutWrapper currentPageName="SmartWash">
          <PremiumGuard><SmartWash /></PremiumGuard>
        </LayoutWrapper>
      } />
      <Route path="/SmartPredictions" element={
        <LayoutWrapper currentPageName="SmartPredictions">
          <PremiumGuard><SmartPredictions /></PremiumGuard>
        </LayoutWrapper>
      } />
      <Route path="/SmartPlanner" element={
        <LayoutWrapper currentPageName="SmartPlanner">
          <PremiumGuard><SmartPlanner /></PremiumGuard>
        </LayoutWrapper>
      } />
      <Route path="/StainScanner" element={
        <LayoutWrapper currentPageName="StainScanner">
          <StainScanner />
        </LayoutWrapper>
      } />
      <Route path="/SmartScheduler" element={
        <LayoutWrapper currentPageName="SmartScheduler">
          <PremiumGuard><SmartScheduler /></PremiumGuard>
        </LayoutWrapper>
      } />
      <Route path="/FabricCareLibrary" element={
        <LayoutWrapper currentPageName="FabricCareLibrary">
          <FabricCareLibrary />
        </LayoutWrapper>
      } />
      <Route path="/LoadPlanner" element={
        <LayoutWrapper currentPageName="LoadPlanner">
          <LoadPlanner />
        </LayoutWrapper>
      } />
      <Route path="/DigitalCloset" element={
        <LayoutWrapper currentPageName="DigitalCloset">
          <DigitalCloset />
        </LayoutWrapper>
      } />
      <Route path="/LaundryBasket" element={
        <LayoutWrapper currentPageName="LaundryBasket">
          <LaundryBasket />
        </LayoutWrapper>
      } />
      <Route path="/AirDryTracker" element={
        <LayoutWrapper currentPageName="AirDryTracker">
          <AirDryTracker />
        </LayoutWrapper>
      } />
      <Route path="/IroningGuide" element={
        <LayoutWrapper currentPageName="IroningGuide">
          <IroningGuide />
        </LayoutWrapper>
      } />
      <Route path="/IroningQueue" element={
        <LayoutWrapper currentPageName="IroningQueue">
          <IroningQueue />
        </LayoutWrapper>
      } />
      <Route path="/IroningDashboard" element={
        <LayoutWrapper currentPageName="IroningDashboard">
          <IroningDashboard />
        </LayoutWrapper>
      } />
      <Route path="/HouseholdManagement" element={
        <LayoutWrapper currentPageName="HouseholdManagement">
          <HouseholdManagement />
        </LayoutWrapper>
      } />
      <Route path="/DormUtilities" element={
        <LayoutWrapper currentPageName="DormUtilities">
          <DormUtilities />
        </LayoutWrapper>
      } />
      <Route path="/LaundryFunds" element={
        <LayoutWrapper currentPageName="LaundryFunds">
          <LaundryFunds />
        </LayoutWrapper>
      } />
      <Route path="/Bubbles" element={
        <LayoutWrapper currentPageName="Bubbles">
          <Bubbles />
        </LayoutWrapper>
      } />
      <Route path="/Session" element={
        <LayoutWrapper currentPageName="Session">
          <Session />
        </LayoutWrapper>
      } />
      <Route path="/SettingsCare" element={
        <LayoutWrapper currentPageName="SettingsCare">
          <SettingsCare />
        </LayoutWrapper>
      } />
      {/* Previous (pre-V1) home screen, preserved and reachable from Settings & Care > Earlier features */}
      <Route path="/LegacyHome" element={
        <LayoutWrapper currentPageName="LegacyHome">
          <HomeLegacy />
        </LayoutWrapper>
      } />
      {/* Used only to finish signing in to the native app from the phone's browser (see src/lib/nativeAuth.js) */}
      <Route path="/NativeAuthReturn" element={<NativeAuthReturn />} />
        <Route path="*" element={<PageNotFound />} />
      </Routes>
    </Suspense>
  );
};


function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <AuthenticatedApp />
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App