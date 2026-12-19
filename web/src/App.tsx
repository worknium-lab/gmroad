import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { ToastProvider, Loading } from './lib/ui';
import { cfg } from './lib/supabase';
import { Shell } from './components/Shell';
import Login from './pages/Login';
import ChangePassword from './pages/ChangePassword';
import Home from './pages/Home';
import Projects from './pages/Projects';
import ProjectPage from './pages/project/ProjectPage';
import Notifications from './pages/Notifications';
import Me from './pages/Me';
import Users from './pages/admin/Users';
import Companies from './pages/admin/Companies';
import { FieldShell } from './pages/field/FieldShell';
import FieldPC, { useWide } from './pages/field/FieldPC';
import FieldToday from './pages/field/FieldToday';
import FieldQty from './pages/field/FieldQty';
import FieldPhoto from './pages/field/FieldPhoto';
import FieldMaterial from './pages/field/FieldMaterial';
import FieldRequests from './pages/field/FieldRequests';
import FieldMeeting from './pages/field/FieldMeeting';
import { SpaceHome, Directory } from './pages/space/Space';
import { BoardList, PostView, PostEdit } from './pages/space/Board';
import Library from './pages/space/Library';
import CalendarPage from './pages/space/Calendar';
import Cloud from './pages/space/Cloud';
import LicensePage, { LicenseAssign } from './pages/admin/License';
import Partners from './pages/space/Partners';
import { ApprovalList, ApprovalView, ApprovalEdit, ApprovalSettings } from './pages/space/Approval';
import WorkLog from './pages/space/WorkLog';
import AiSettings from './pages/admin/AiSettings';
import Vehicles from './pages/space/Vehicles';
import { LicenseProvider, LicenseBanner, LicenseBlocked, useLicense } from './lib/license';
import { ProductDashboard, ProductList, ProductDetail, DeliveryPage } from './pages/products/Products';
import { PhotoHome, PhotoAlbum } from './pages/photos/PhotoApp';
import { SheetList, SheetEditor } from './pages/photos/PhotoSheet';
import { VendorNoticePopup } from './lib/notices';

// 현장앱 · 사진관리: 본사 사용자는 왼쪽 메뉴가 있는 화면 안에서(넓은 화면의 현장앱은 FieldPC), 현장 담당자와 'GM 사진' 설치 앱은 전용 화면으로
const FIELD = <>
      <Route path="/field" element={<FieldShell><FieldToday /></FieldShell>} />
      <Route path="/field/qty" element={<FieldShell title="수량 입력" back="/field"><FieldQty /></FieldShell>} />
      <Route path="/field/photo" element={<FieldShell title="사진" back="/field"><FieldPhoto /></FieldShell>} />
      <Route path="/field/material" element={<FieldShell title="자재" back="/field"><FieldMaterial /></FieldShell>} />
      <Route path="/field/meeting" element={<FieldShell title="회의 기록" back="/field"><FieldMeeting /></FieldShell>} />
      <Route path="/field/requests" element={<FieldShell title="도면 · 알림" back="/field"><FieldRequests /></FieldShell>} />
</>;
const PHOTOS = <>
      <Route path="/photos" element={<PhotoHome />} />
      <Route path="/photos/:pid" element={<PhotoAlbum />} />
      <Route path="/photos/:pid/sheets" element={<SheetList />} />
      <Route path="/photos/:pid/sheets/:sid" element={<SheetEditor />} />
</>;
const PHOTO_APP = window.matchMedia('(display-mode: standalone)').matches && window.location.pathname.startsWith(import.meta.env.BASE_URL + 'photos');

function Gate() {
  const wide = useWide();
  const { session, profile, loading, isAdmin, isSys } = useAuth();
  const { info: lic } = useLicense();
  const loc = useLocation();
  if (!cfg.SUPABASE_ANON_KEY) return <div className="spin">설정이 비어 있습니다. 서버의 .env에 SUPABASE_URL · SUPABASE_ANON_KEY를 넣고 다시 띄워 주세요.</div>;
  if (loading) return <Loading />;
  if (!session) return <Login />;
  if (!profile) return <div className="spin">계정 정보(profiles)가 없습니다. 관리자에게 문의하세요. <button className="link" onClick={() => import('./lib/push').then((m) => m.logout())}>로그아웃</button></div>;
  if (!profile.active) return <div className="spin">사용이 중지된 계정입니다.</div>;
  if (profile.must_change_password) return <ChangePassword forced />;
  if (lic?.mode === 'blocked' && !(isAdmin && loc.pathname === '/admin/license') && !(isSys && loc.pathname === '/admin/license/assign')) return <LicenseBlocked />;
  const fieldOnly = profile.role === 'field';
  const alonePhotos = fieldOnly || PHOTO_APP;
  if (fieldOnly && !loc.pathname.startsWith('/field') && !loc.pathname.startsWith('/space') && !loc.pathname.startsWith('/photos') && loc.pathname !== '/me' && loc.pathname !== '/notifications') return <Navigate to="/field" replace />;

  return (
    <>
    <VendorNoticePopup />
    <Routes>
      {fieldOnly && FIELD}
      {alonePhotos && PHOTOS}
      <Route path="*" element={<Shell><Routes>
        <Route path="/" element={<Home />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/projects/:id" element={<ProjectPage />} />
        <Route path="/projects/:id/:tab" element={<ProjectPage />} />
        {!fieldOnly && (wide ? <Route path="/field/*" element={<FieldPC />} /> : FIELD)}
        {!alonePhotos && PHOTOS}
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/space" element={<SpaceHome />} />
        <Route path="/space/board" element={<BoardList />} />
        <Route path="/space/board/new" element={<PostEdit />} />
        <Route path="/space/board/:id" element={<PostView />} />
        <Route path="/space/board/:id/edit" element={<PostEdit />} />
        <Route path="/space/library" element={<Library />} />
        <Route path="/space/cloud" element={<Cloud />} />
        <Route path="/space/calendar" element={<CalendarPage />} />
        <Route path="/space/directory" element={<Directory />} />
        <Route path="/space/approval" element={<ApprovalList />} />
        <Route path="/space/approval/new" element={<ApprovalEdit />} />
        <Route path="/space/approval/settings" element={<ApprovalSettings />} />
        <Route path="/space/approval/:id" element={<ApprovalView />} />
        <Route path="/space/approval/:id/edit" element={<ApprovalEdit />} />
        <Route path="/space/partners" element={<Partners />} />
        <Route path="/space/worklog" element={<WorkLog />} />
        <Route path="/space/vehicles" element={<Vehicles />} />
        <Route path="/products" element={<ProductDashboard />} />
        <Route path="/products/list" element={<ProductList />} />
        <Route path="/products/deliveries" element={<DeliveryPage />} />
        <Route path="/products/:id" element={<ProductDetail />} />
        <Route path="/me" element={<Me />} />
        {isAdmin && <Route path="/admin/users" element={<Users />} />}
        {isAdmin && <Route path="/admin/companies" element={<Companies />} />}
        {isAdmin && <Route path="/admin/ai" element={<AiSettings />} />}
        {isAdmin && <Route path="/admin/license" element={<LicensePage />} />}
        {isSys && <Route path="/admin/license/assign" element={<LicenseAssign />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes></Shell>} />
    </Routes>
    </>
  );
}

export default function App() {
  return <BrowserRouter basename={import.meta.env.BASE_URL}><AuthProvider><LicenseProvider><ToastProvider><Gate /></ToastProvider></LicenseProvider></AuthProvider></BrowserRouter>;
}
