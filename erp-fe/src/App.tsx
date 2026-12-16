import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import { Loader2 } from "lucide-react";
import api from "./lib/api";
import { useAppDispatch, useAppSelector } from "./store/hooks";
import { updateToken, setInitialized } from "./store/slices/authSlice";

// Auth (eagerly loaded for fast first paint)
import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import RequestAccess from "./pages/RequestAccess";

// Guards
import ProtectedRoute from "./components/auth/ProtectedRoute";
import PublicRoute from "./components/auth/PublicRoute";
import PermissionRoute from "./components/auth/PermissionRoute";

// Layouts
import DashboardLayout from "./layouts/DashboardLayout";
import StudentPortalLayout from "./layouts/StudentPortalLayout";

// Admissions Public Form (eagerly loaded)
import { PublicAdmissionFormPage } from "./features/admissions/pages/PublicAdmissionFormPage";

// Lazy-Loaded Dashboard Pages (Dynamic Code-Splitting)
const DashboardHome = lazy(() => import("./pages/dashboard/DashboardHome"));
const UsersPage = lazy(() => import("./pages/dashboard/UsersPage"));
const UserDetailPage = lazy(() => import("./pages/dashboard/UserDetailPage"));
const TeachersPage = lazy(() => import("./pages/dashboard/TeachersPage"));
const TeacherDetailPage = lazy(() => import("./pages/dashboard/TeacherDetailPage"));
const DepartmentsPage = lazy(() => import("./pages/dashboard/DepartmentsPage"));
const RolesPage = lazy(() => import("./pages/dashboard/RolesPage"));
const PermissionsPage = lazy(() => import("./pages/dashboard/PermissionsPage"));
const ClassroomList = lazy(() => import("./pages/dashboard/ClassroomList"));
const ClassroomDetails = lazy(() => import("./pages/dashboard/ClassroomDetails"));
const SubjectsPage = lazy(() => import("./pages/dashboard/SubjectsPage"));
const StudentDirectory = lazy(() => import("./pages/dashboard/StudentDirectory"));
const StudentDetailsPage = lazy(() => import("./pages/dashboard/StudentDetailsPage"));
const HomeworkPage = lazy(() => import("./pages/dashboard/HomeworkPage"));
const HomeworkDetailsPage = lazy(() => import("./pages/dashboard/HomeworkDetailsPage"));
const CalendarPage = lazy(() => import("./pages/dashboard/CalendarPage"));
const TeacherLeavesHubPage = lazy(() => import("./pages/dashboard/leaves/TeacherLeavesHubPage"));
const StudentLeavesApprovalPage = lazy(() => import("./pages/dashboard/StudentLeavesApprovalPage"));
const ReportsHubPage = lazy(() => import("./pages/dashboard/ReportsHubPage"));
const SalaryHubPage = lazy(() => import("./pages/dashboard/SalaryHubPage"));
const StaffAttendancePage = lazy(() => import("./pages/dashboard/StaffAttendancePage"));
const FeesHubPage = lazy(() => import("./pages/dashboard/FeesHubPage"));

// Student / Parent Portal Pages
const StudentDashboard = lazy(() => import("./pages/portal/StudentDashboard"));
const StudentClassroomPortalPage = lazy(() => import("./pages/portal/StudentClassroomPortalPage"));
const StudentTimetablePage = lazy(() => import("./pages/portal/StudentTimetablePage"));
const StudentAttendancePage = lazy(() => import("./pages/portal/StudentAttendancePage"));
const StudentLeavesPage = lazy(() => import("./pages/portal/StudentLeavesPage"));
const StudentHomeworkPage = lazy(() => import("./pages/portal/StudentHomeworkPage"));
const StudentReportCardPage = lazy(() => import("./pages/portal/StudentReportCardPage"));
const StudentFeesPage = lazy(() => import("./pages/portal/StudentFeesPage"));
const StudentIdCardPage = lazy(() => import("./pages/portal/StudentIdCardPage"));

// Admissions & Config Lazy Pages
const ApplicationsListPage = lazy(() =>
    import("./features/admissions/pages/ApplicationsListPage").then((m) => ({ default: m.ApplicationsListPage }))
);
const GenerateFormPage = lazy(() =>
    import("./features/admissions/pages/GenerateFormPage").then((m) => ({ default: m.GenerateFormPage }))
);
const SchoolConfigPage = lazy(() => import("./features/school-config/pages/SchoolConfigPage"));

import "./App.css";

function PageLoader() {
    return (
        <div className="flex h-64 w-full items-center justify-center">
            <div className="flex flex-col items-center gap-2">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <p className="text-xs font-medium text-muted-foreground animate-pulse">Loading view...</p>
            </div>
        </div>
    );
}

function App() {
    const dispatch = useAppDispatch();
    const token = useAppSelector((state) => state.auth.token);

    useEffect(() => {
        let isMounted = true;
        const bootstrapAuth = async () => {
            if (!token) {
                try {
                    // Attempt silent session recovery using httpOnly cookie
                    const res = await api.post("/auth/refresh");
                    if (isMounted && res.data?.data?.accessToken) {
                        dispatch(updateToken(res.data.data.accessToken));
                        return;
                    }
                } catch {
                    // No active session or expired cookie
                }
            }
            if (isMounted) {
                dispatch(setInitialized());
            }
        };

        bootstrapAuth();

        return () => {
            isMounted = false;
        };
    }, [dispatch, token]);

    return (
        <BrowserRouter>
            <Toaster position="top-right" richColors closeButton duration={3000} />
            <Routes>
                <Route path="/" element={<Navigate to="/login" replace />} />

                {/* Public Admission Form (Standalone, no dashboard) */}
                <Route path="/public/admissions/:token" element={<PublicAdmissionFormPage />} />

                {/* Public — redirect to dashboard if already logged in */}
                <Route element={<PublicRoute />}>
                    <Route path="/login" element={<Login />} />
                    <Route path="/parent-login" element={<Login defaultMode="parent" />} />
                    <Route path="/forgot-password" element={<ForgotPassword />} />
                    <Route path="/reset-password" element={<ResetPassword />} />
                    <Route path="/request-access" element={<RequestAccess />} />
                </Route>

                {/* Protected — requires valid JWT */}
                <Route element={<ProtectedRoute />}>
                    <Route element={<DashboardLayout />}>
                        <Route
                            path="/dashboard"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <DashboardHome />
                                </Suspense>
                            }
                        />

                        {/* Users */}
                        <Route
                            path="/dashboard/users"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <UsersPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/dashboard/users/:id"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <UserDetailPage />
                                </Suspense>
                            }
                        />

                        {/* Teachers */}
                        <Route
                            path="/dashboard/teachers"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <TeachersPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/dashboard/teachers/:id"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <TeacherDetailPage />
                                </Suspense>
                            }
                        />

                        {/* Departments */}
                        <Route
                            path="/dashboard/departments"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <DepartmentsPage />
                                </Suspense>
                            }
                        />

                        {/* Roles & Permissions */}
                        <Route
                            path="/dashboard/roles"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <RolesPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/dashboard/permissions"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <PermissionsPage />
                                </Suspense>
                            }
                        />

                        {/* Classrooms */}
                        <Route
                            path="/dashboard/classrooms"
                            element={
                                <PermissionRoute resource="classrooms" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <ClassroomList />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="/dashboard/classrooms/:id"
                            element={
                                <PermissionRoute resource="classrooms" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <ClassroomDetails />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="/dashboard/subjects"
                            element={
                                <PermissionRoute resource="subjects" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <SubjectsPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />

                        {/* Students */}
                        <Route
                            path="/dashboard/students"
                            element={
                                <PermissionRoute resource="students" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <StudentDirectory />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="/dashboard/students/:id"
                            element={
                                <PermissionRoute resource="students" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <StudentDetailsPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />

                        {/* Homework */}
                        <Route
                            path="/dashboard/homework"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <HomeworkPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/dashboard/homework/:id"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <HomeworkDetailsPage />
                                </Suspense>
                            }
                        />

                        {/* Calendar */}
                        <Route
                            path="/dashboard/calendar"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <CalendarPage />
                                </Suspense>
                            }
                        />

                        {/* Admissions */}
                        <Route
                            path="/dashboard/admissions"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <ApplicationsListPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/dashboard/admissions/generate"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <GenerateFormPage />
                                </Suspense>
                            }
                        />

                        {/* School Config */}
                        <Route
                            path="/dashboard/school-config"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <SchoolConfigPage />
                                </Suspense>
                            }
                        />

                        {/* Teacher Leave Management Hub */}
                        <Route
                            path="/dashboard/leaves"
                            element={
                                <PermissionRoute resource="teacher_leaves" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <TeacherLeavesHubPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="/dashboard/teachers/leaves"
                            element={
                                <PermissionRoute resource="teacher_leaves" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <TeacherLeavesHubPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="/dashboard/hr/leave-rules"
                            element={
                                <PermissionRoute resource="teacher_leaves" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <TeacherLeavesHubPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="/dashboard/leaves/my"
                            element={
                                <PermissionRoute resource="teacher_leaves" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <TeacherLeavesHubPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="/dashboard/leaves/approvals"
                            element={
                                <PermissionRoute resource="teacher_leaves" action="update">
                                    <Suspense fallback={<PageLoader />}>
                                        <TeacherLeavesHubPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />

                        {/* Student Leaves Faculty Review */}
                        <Route
                            path="/dashboard/student-leaves"
                            element={
                                <PermissionRoute resource="student_leaves" action="update">
                                    <Suspense fallback={<PageLoader />}>
                                        <StudentLeavesApprovalPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />

                        {/* Staff Attendance */}
                        <Route
                            path="/dashboard/attendance"
                            element={
                                <PermissionRoute resource="teachers" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <StaffAttendancePage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />

                        {/* Payroll / Salary Management */}
                        <Route
                            path="/dashboard/salary"
                            element={
                                <PermissionRoute resource="teachers" action="manage">
                                    <Suspense fallback={<PageLoader />}>
                                        <SalaryHubPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />

                        {/* Student Fees & Invoicing */}
                        <Route
                            path="/dashboard/fees"
                            element={
                                <PermissionRoute resource="fees" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <FeesHubPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="/fees/management"
                            element={<Navigate to="/dashboard/fees" replace />}
                        />

                        {/* Reports & Analytics Hub */}
                        <Route
                            path="/dashboard/reports"
                            element={
                                <PermissionRoute resource="fees" action="read">
                                    <Suspense fallback={<PageLoader />}>
                                        <ReportsHubPage />
                                    </Suspense>
                                </PermissionRoute>
                            }
                        />
                    </Route>

                    {/* Student & Parent Portal Layout Group */}
                    <Route element={<StudentPortalLayout />}>
                        <Route
                            path="/portal"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <StudentDashboard />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/portal/classroom"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <StudentClassroomPortalPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/portal/timetable"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <StudentTimetablePage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/portal/attendance"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <StudentAttendancePage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/portal/leaves"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <StudentLeavesPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/portal/homework"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <StudentHomeworkPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/portal/report-cards"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <StudentReportCardPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/portal/fees"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <StudentFeesPage />
                                </Suspense>
                            }
                        />
                        <Route
                            path="/portal/id-card"
                            element={
                                <Suspense fallback={<PageLoader />}>
                                    <StudentIdCardPage />
                                </Suspense>
                            }
                        />
                    </Route>
                </Route>

                <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;
