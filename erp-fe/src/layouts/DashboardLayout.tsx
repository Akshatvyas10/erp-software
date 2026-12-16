import { useState, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "@/components/dashboard/Sidebar";
import Topbar from "@/components/dashboard/Topbar";
import { useMyPermissions } from "@/hooks/useMyPermissions";
import { Loader2 } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ScrollArea } from "@/components/ui/scroll-area";
import { GlobalBreadcrumb } from "@/components/shared/GlobalBreadcrumb";
import { PermissionUpdateDialog } from "@/components/shared/PermissionUpdateDialog";
import { HistoricalSessionBanner } from "@/components/common/HistoricalSessionBanner";
import { initializeSocket, disconnectSocket } from "@/lib/socket";
import { useAppSelector } from "@/store/hooks";

export default function DashboardLayout() {
    const [mobileOpenState, setMobileOpenState] = useState<{ open: boolean; pathname: string }>({
        open: false,
        pathname: "",
    });
    const [isCollapsed, setIsCollapsed] = useState(false);
    const location = useLocation();

    const [showBreadcrumb, setShowBreadcrumb] = useState(true);
    const [lastScrollY, setLastScrollY] = useState(0);

    const mobileOpen = mobileOpenState.open && mobileOpenState.pathname === location.pathname;
    const setMobileOpen = (open: boolean) => {
        setMobileOpenState({ open, pathname: location.pathname });
    };

    const token = useAppSelector((state) => state.auth.token);

    useEffect(() => {
        if (token) {
            initializeSocket(token);
        }
        return () => {
            disconnectSocket();
        };
    }, [token]);

    // Fetch encrypted permissions from backend → decrypt → store in Redux
    const { isLoading, isError } = useMyPermissions();

    const handleScroll = (e: React.UIEvent<HTMLElement>) => {
        const currentScrollY = e.currentTarget.scrollTop;
        if (currentScrollY > lastScrollY && currentScrollY > 50) {
            setShowBreadcrumb(false); // scrolling down, hide
        } else if (currentScrollY < lastScrollY) {
            setShowBreadcrumb(true); // scrolling up, show
        }
        setLastScrollY(currentScrollY);
    };

    // Show a full-screen spinner while permissions are being fetched & decrypted
    if (isLoading) {
        return (
            <div className="flex h-screen items-center justify-center bg-background">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 className="h-10 w-10 animate-spin text-primary" />
                    <p className="text-sm text-muted-foreground font-medium animate-pulse">
                        Loading your workspace…
                    </p>
                </div>
            </div>
        );
    }

    return (
        <TooltipProvider delayDuration={300}>
            <div className="flex h-screen overflow-hidden bg-background">
                <Sidebar
                    mobileOpen={mobileOpen}
                    onMobileClose={() => setMobileOpen(false)}
                    isCollapsed={isCollapsed}
                />

                <div className="flex flex-col flex-1 min-w-0 overflow-hidden relative transition-all duration-300">
                    <Topbar
                        onMobileMenuClick={() => setMobileOpen(true)}
                        isCollapsed={isCollapsed}
                        onToggleCollapse={() => setIsCollapsed(!isCollapsed)}
                    />
                    <HistoricalSessionBanner />


                    <main className="flex-1 min-h-0 flex flex-col bg-muted/40 relative">
                        <ScrollArea className="flex-1 min-h-0" onViewportScroll={handleScroll}>
                            {/* Sticky container for Breadcrumb */}
                            <div className={`sticky top-2 z-[40] px-4 sm:px-6 transition-transform duration-300 pointer-events-none ${showBreadcrumb ? "translate-y-0" : "-translate-y-[150%]"}`}>
                                <div className="pointer-events-auto w-full max-w-7xl mx-auto">
                                    <GlobalBreadcrumb />
                                </div>
                            </div>

                            <div className="px-4 py-4 sm:px-6 sm:py-6 pb-10">
                                {isError && (
                                    <div className="mb-6 p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-center shadow-sm">
                                        <span className="font-semibold mr-2">Error:</span> Failed to load permissions. Some features may be restricted.
                                    </div>
                                )}
                                <div className="max-w-7xl mx-auto">
                                    <Outlet />
                                </div>
                            </div>
                        </ScrollArea>
                    </main>
                </div>
                <PermissionUpdateDialog />
            </div>
        </TooltipProvider>
    );
}
