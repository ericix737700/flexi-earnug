import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { Loader2 } from "lucide-react";
import { LoadingScreen } from "@/components/LoadingScreen";
import { MaintenanceGate } from "@/components/MaintenanceGate";
import { CookieConsent } from "@/components/CookieConsent";
import { InstallAppPrompt } from "@/components/InstallAppPrompt";
import { NetworkStatusBanner } from "@/components/NetworkStatusBanner";
import { SessionTimeoutWarning } from "@/components/SessionTimeoutWarning";

// Auth Pages
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import PayRegistration from "./pages/auth/PayRegistration";
import ForgotPassword from "./pages/auth/ForgotPassword";
import ResetPassword from "./pages/auth/ResetPassword";

// User Pages
import Dashboard from "./pages/user/Dashboard";
import Tasks from "./pages/user/Tasks";
import Wallet from "./pages/user/Wallet";
import Referrals from "./pages/user/Referrals";
import Profile from "./pages/user/Profile";
import Achievements from "./pages/user/Achievements";
import Ads from "./pages/user/Ads";
import Machines from "./pages/user/Machines";
import Statement from "./pages/user/Statement";
import Receipts from "./pages/user/Receipts";
import ReceiptDetails from "./pages/user/ReceiptDetails";
import News from "./pages/user/News";
import NewsDetail from "./pages/user/NewsDetail";

import AirtimeData from "./pages/user/AirtimeData";
import EarnVideos from "./pages/user/earn/Videos";
import EarnSurveys from "./pages/user/earn/Surveys";
import SurveyRun from "./pages/user/earn/SurveyRun";
import EarnGiftCodes from "./pages/user/earn/GiftCodes";
import MakeMoneyGuide from "./pages/public/MakeMoneyGuide";
import Deposit from "./pages/user/Deposit";
import Withdraw from "./pages/user/Withdraw";
import ProfileSettings from "./pages/user/ProfileSettings";
import Notifications from "./pages/user/Notifications";
import Support from "./pages/user/Support";


// Admin Pages
import AdminLogin from "./pages/admin/AdminLogin";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminTasks from "./pages/admin/AdminTasks";
import AdminAchievements from "./pages/admin/AdminAchievements";
import AdminAds from "./pages/admin/AdminAds";
import AdminDeposits from "./pages/admin/AdminDeposits";
import AdminWithdrawals from "./pages/admin/AdminWithdrawals";
import AdminSettings from "./pages/admin/AdminSettings";
import AdminNotifications from "./pages/admin/AdminNotifications";
import AdminGiftCodes from "./pages/admin/AdminGiftCodes";
import AdminTransactions from "./pages/admin/AdminTransactions";
import AdminNews from "./pages/admin/AdminNews";
import AdminMachines from "./pages/admin/AdminMachines";
import AdminInvestments from "./pages/admin/AdminInvestments";
import AdminAirtimeData from "./pages/admin/AdminAirtimeData";
import AdminReceipts from "./pages/admin/AdminReceipts";
import AdminReceiptDetails from "./pages/admin/AdminReceiptDetails";


import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import Offline from "./pages/Offline";
import Terms from "./pages/legal/Terms";
import Privacy from "./pages/legal/Privacy";
import About from "./pages/public/About";
import FAQ from "./pages/public/FAQ";
import Contact from "./pages/public/Contact";
import Status from "./pages/public/Status";


const queryClient = new QueryClient();

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, profile, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (profile && !profile.registration_paid) {
    return <Navigate to="/pay-registration" replace />;
  }

  return <MaintenanceGate>{children}</MaintenanceGate>;
}

function AuthenticatedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return <MaintenanceGate>{children}</MaintenanceGate>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, isAdmin, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!user || !isAdmin) {
    return <Navigate to="/admin/login" replace />;
  }

  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, profile, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (user && profile?.registration_paid) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Index />} />
      <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
      <Route path="/pay-registration" element={<PayRegistration />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/about" element={<About />} />
      <Route path="/faq" element={<FAQ />} />
      <Route path="/make-money-online-uganda" element={<MakeMoneyGuide />} />
      <Route path="/earn/videos" element={<ProtectedRoute><EarnVideos /></ProtectedRoute>} />
      <Route path="/earn/surveys" element={<ProtectedRoute><EarnSurveys /></ProtectedRoute>} />
      <Route path="/earn/surveys/:id" element={<ProtectedRoute><SurveyRun /></ProtectedRoute>} />
      <Route path="/earn/gift-codes" element={<ProtectedRoute><EarnGiftCodes /></ProtectedRoute>} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/status" element={<Status />} />
      <Route path="/support" element={<Support />} />
      <Route path="/offline" element={<Offline />} />

      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />

      <Route path="/tasks" element={<ProtectedRoute><Tasks /></ProtectedRoute>} />
      <Route path="/wallet" element={<ProtectedRoute><Wallet /></ProtectedRoute>} />
      <Route path="/wallet/deposit" element={<ProtectedRoute><Deposit /></ProtectedRoute>} />
      <Route path="/wallet/withdraw" element={<ProtectedRoute><Withdraw /></ProtectedRoute>} />
      <Route path="/profile/settings" element={<ProtectedRoute><ProfileSettings /></ProtectedRoute>} />
      <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
      <Route path="/referrals" element={<ProtectedRoute><Referrals /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
      <Route path="/achievements" element={<ProtectedRoute><Achievements /></ProtectedRoute>} />
      <Route path="/ads" element={<ProtectedRoute><Ads /></ProtectedRoute>} />
      <Route path="/machines" element={<ProtectedRoute><Machines /></ProtectedRoute>} />
      <Route path="/statement" element={<ProtectedRoute><Statement /></ProtectedRoute>} />
      <Route path="/receipts" element={<ProtectedRoute><Receipts /></ProtectedRoute>} />
      <Route path="/receipts/:id" element={<AuthenticatedRoute><ReceiptDetails /></AuthenticatedRoute>} />
      <Route path="/news" element={<ProtectedRoute><News /></ProtectedRoute>} />
      <Route path="/news/:id" element={<ProtectedRoute><NewsDetail /></ProtectedRoute>} />

      <Route path="/airtime-data" element={<ProtectedRoute><AirtimeData /></ProtectedRoute>} />


      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
      <Route path="/admin/users" element={<AdminRoute><AdminUsers /></AdminRoute>} />
      <Route path="/admin/tasks" element={<AdminRoute><AdminTasks /></AdminRoute>} />
      <Route path="/admin/achievements" element={<AdminRoute><AdminAchievements /></AdminRoute>} />
      <Route path="/admin/ads" element={<AdminRoute><AdminAds /></AdminRoute>} />
      <Route path="/admin/deposits" element={<AdminRoute><AdminDeposits /></AdminRoute>} />
      <Route path="/admin/withdrawals" element={<AdminRoute><AdminWithdrawals /></AdminRoute>} />
      <Route path="/admin/settings" element={<AdminRoute><AdminSettings /></AdminRoute>} />
      <Route path="/admin/notifications" element={<AdminRoute><AdminNotifications /></AdminRoute>} />
      <Route path="/admin/gift-codes" element={<AdminRoute><AdminGiftCodes /></AdminRoute>} />
      <Route path="/admin/transactions" element={<AdminRoute><AdminTransactions /></AdminRoute>} />
      <Route path="/admin/news" element={<AdminRoute><AdminNews /></AdminRoute>} />
      <Route path="/admin/machines" element={<AdminRoute><AdminMachines /></AdminRoute>} />
      <Route path="/admin/investments" element={<AdminRoute><AdminInvestments /></AdminRoute>} />
      <Route path="/admin/airtime-data" element={<AdminRoute><AdminAirtimeData /></AdminRoute>} />
      <Route path="/admin/receipts" element={<AdminRoute><AdminReceipts /></AdminRoute>} />
      <Route path="/admin/receipts/:id" element={<AdminRoute><AdminReceiptDetails /></AdminRoute>} />


      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
          <InstallAppPrompt />
          <CookieConsent />
          <NetworkStatusBanner />
          <SessionTimeoutWarning />
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
