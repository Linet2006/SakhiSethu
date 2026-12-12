import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { GroupSyncProvider } from './shared/context/GroupSyncContext';
import AboutPage from './shared/pages/AboutPage';
import AuthPage from './shared/pages/AuthPage';
import RegisterPage from './shared/pages/RegisterPage';
import SakhiLayout from './sakhi/SakhiLayout';
import { SakhiHome, SakhiCurrentOrder, SakhiOrderHistory, SakhiAIAssistant } from './sakhi/SakhiTabs';
import { SakhiAccount, SakhiGroup, SakhiSharedWork, SakhiTotalEarnings } from './sakhi/SakhiMenuPages';
import LeaderLayout from './leader/LeaderLayout';
import { LeaderOverview, LeaderOrdersAndQC } from './leader/LeaderOverviewAndOrders';
import { LeaderVoting, LeaderPayouts, LeaderComms } from './leader/LeaderVotingPayoutsComms';
import { LeaderProfile, LeaderSettings, LeaderExports } from './leader/LeaderMenuPages';
import BuyerPortalApp from './buyer/BuyerPortalApp';
import BuyerLayout from './buyer/marketplace/BuyerLayout';
import BuyerHome from './buyer/marketplace/BuyerHome';
import BuyerGroupDetail from './buyer/marketplace/BuyerGroupDetail';
import {
  BuyerAccount,
  BuyerOrders,
  BuyerPayments,
  BuyerAIAssistant,
} from './buyer/marketplace/BuyerOrdersAndPayments';

export default function App() {
  return (
    <GroupSyncProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<AboutPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/register/:role" element={<RegisterPage />} />
          <Route path="/sakhi" element={<SakhiLayout />}>
            <Route index element={<SakhiHome />} />
            <Route path="current-order" element={<SakhiCurrentOrder />} />
            <Route path="history" element={<SakhiOrderHistory />} />
            <Route path="assistant" element={<SakhiAIAssistant />} />
            <Route path="account" element={<SakhiAccount />} />
            <Route path="group" element={<SakhiGroup />} />
            <Route path="shared-work" element={<SakhiSharedWork />} />
            <Route path="earnings" element={<SakhiTotalEarnings />} />
          </Route>
          <Route path="/leader" element={<LeaderLayout />}>
            <Route index element={<LeaderOverview />} />
            <Route path="orders" element={<LeaderOrdersAndQC />} />
            <Route path="voting" element={<LeaderVoting />} />
            <Route path="payouts" element={<LeaderPayouts />} />
            <Route path="comms" element={<LeaderComms />} />
            <Route path="profile" element={<LeaderProfile />} />
            <Route path="settings" element={<LeaderSettings />} />
            <Route path="exports" element={<LeaderExports />} />
          </Route>
          <Route path="/buyer" element={<BuyerPortalApp />} />
          <Route path="/buyer/marketplace" element={<BuyerLayout />}>
            <Route index element={<BuyerHome />} />
            <Route path="group/:gid" element={<BuyerGroupDetail />} />
            <Route path="orders" element={<BuyerOrders />} />
            <Route path="payments" element={<BuyerPayments />} />
            <Route path="account" element={<BuyerAccount />} />
            <Route path="assistant" element={<BuyerAIAssistant />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </GroupSyncProvider>
  );
}
