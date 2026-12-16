import { Menu, Bell, Search, PanelLeftClose, PanelLeftOpen, Sun, Moon, CalendarRange } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useThemeMode, usePermissions, useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchAcademicYears } from "@/features/school-config/api/academicYearApi";
import { setActiveAcademicYearId } from "@/store/slices/authSlice";
import { formatSessionMonthRange } from "@/utils/academicSession";

interface TopbarProps {
    onMobileMenuClick: () => void;
    isCollapsed: boolean;
    onToggleCollapse: () => void;
}

export default function Topbar({ onMobileMenuClick, isCollapsed, onToggleCollapse }: TopbarProps) {
    const { mode, toggleMode } = useThemeMode();
    const { can, roles = [] } = usePermissions();
    const dispatch = useAppDispatch();
    const qc = useQueryClient();
    const activeAcademicYearId = useAppSelector((s) => s.auth.activeAcademicYearId);
    const isSuperAdmin = roles.some((r) => ["super_admin", "super admin"].includes(String(r).toLowerCase()));
    const canViewPrevious = isSuperAdmin || can("academic_session", "view_previous");

    const { data: academicYears = [] } = useQuery({
        queryKey: ["academic-years"],
        queryFn: fetchAcademicYears,
        staleTime: 60_000,
    });

    const visibleYears = canViewPrevious
        ? academicYears
        : academicYears.filter((y) => y.isCurrent);

    const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
    const selectedYearId = activeAcademicYearId || currentYear?.id || "";

    const handleSessionChange = (yearId: string) => {
        dispatch(setActiveAcademicYearId(yearId));
        qc.invalidateQueries();
    };

    // Breadcrumb generator removed as breadcrumb section is disabled

    return (
        <header className="h-16 border-b shadow-xs border-border/60 bg-background/95 flex items-center justify-between px-4 lg:px-6 shrink-0 z-30 sticky top-0 backdrop-blur-md transition-colors">
            {/* Left Section */}
            <div className="flex items-center gap-2 lg:gap-3">
                {/* Mobile Menu Toggle */}
                <Button
                    variant="ghost"
                    size="icon"
                    className="lg:hidden h-11 w-11 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-colors"
                    onClick={onMobileMenuClick}
                    aria-label="Open navigation menu"
                >
                    <Menu className="h-5 w-5" />
                </Button>

                {/* Desktop Collapse Toggle */}
                <Button
                    variant="ghost"
                    size="icon"
                    className="hidden lg:flex text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-colors"
                    onClick={onToggleCollapse}
                >
                    {isCollapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
                </Button>

                {/* Breadcrumbs */}
                {/*      <div className="hidden sm:flex flex-col">
                    <p className="text-[13px] text-muted-foreground font-semibold flex items-center gap-2">
                        Acme School
                        <span className="text-border font-normal">/</span>
                        <span className="text-foreground font-bold">{getBreadcrumbs()}</span>
                    </p>
                </div> */}
            </div>

            {/* Right Section */}
            <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
                {visibleYears.length > 0 && (
                    <Select value={selectedYearId} onValueChange={handleSessionChange}>
                        <SelectTrigger className="h-10 sm:h-9 w-[124px] sm:w-[175px] rounded-xl bg-muted/50 border-border/80 text-xs font-semibold">
                            <div className="flex items-center gap-1.5 truncate">
                                <CalendarRange className="h-3.5 w-3.5 text-primary shrink-0" />
                                <SelectValue placeholder="Session" />
                            </div>
                        </SelectTrigger>
                        <SelectContent>
                            {visibleYears.map((y) => {
                                const rangeLabel = formatSessionMonthRange(y);
                                return (
                                    <SelectItem key={y.id} value={y.id} className="text-xs">
                                        <div className="flex items-center gap-2">
                                            <span>{y.name}</span>
                                            {rangeLabel && rangeLabel !== y.name && (
                                                <span className="text-[10px] text-muted-foreground hidden sm:inline">
                                                    ({rangeLabel})
                                                </span>
                                            )}
                                            {y.isCurrent && (
                                                <Badge variant="secondary" className="text-[9px] px-1 py-0 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                                    Active
                                                </Badge>
                                            )}
                                        </div>
                                    </SelectItem>
                                );
                            })}
                        </SelectContent>
                    </Select>
                )}

                {/* Mobile Search Icon */}
                <Button
                    variant="ghost"
                    size="icon"
                    className="md:hidden text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl h-10 w-10"
                    aria-label="Search"
                >
                    <Search className="h-5 w-5" />
                </Button>

                {/* Search Bar (Tablet & Desktop) */}
                <div className="hidden md:flex relative group">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors pointer-events-none" />
                    <Input
                        type="text"
                        placeholder="Search everywhere..."
                        className="h-10 w-48 lg:w-64 bg-muted/50 border border-border/80 rounded-xl pl-10 pr-12 text-sm text-foreground transition-all placeholder:text-muted-foreground focus-visible:bg-background focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/10 font-medium"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex gap-1">
                        <kbd className="hidden lg:inline-flex h-5 items-center gap-1 rounded-md border border-border bg-muted/60 px-1.5 font-mono text-[9px] font-bold text-muted-foreground shadow-xs">
                            ⌘K
                        </kbd>
                    </div>
                </div>

                {/* Notifications Indicator */}
                <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl h-10 w-10 relative"
                >
                    <Bell className="h-5 w-5" />
                    <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-primary ring-2 ring-background"></span>
                </Button>

                {/* Light/Dark Toggle */}
                <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl h-10 w-10"
                    onClick={toggleMode}
                    title={mode === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
                >
                    {mode === "light" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                </Button>
            </div>
        </header>
    );
}