import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import {
  Form, FormControl, FormField, FormItem,
  FormLabel, FormMessage,
} from "@/components/ui/form";
import AuthLayout from "@/layouts/AuthLayout";
import { Eye, EyeOff, User, Lock, Loader2, ArrowRight, ShieldCheck, KeyRound } from "lucide-react";

import api from "@/lib/api";
import { useAppDispatch } from "@/store/hooks";
import { loginSuccess } from "@/store/slices/authSlice";
import { resolvePostLoginDestination } from "@/lib/authRedirect";

const loginSchema = z.object({
  userId: z.string().min(1, "User ID or Email is required"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  remember: z.boolean().optional(),
});
type LoginFormValues = z.infer<typeof loginSchema>;

export default function Login({ defaultMode = "staff" }: { defaultMode?: "staff" | "parent" }) {
  const [showPw, setShowPw] = useState(false);
  const loginMode = defaultMode;
  const [useOtpLogin, setUseOtpLogin] = useState(false);
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpSending, setOtpSending] = useState(false);
  const [otpChannelLabel, setOtpChannelLabel] = useState("Email / SMS");
  const [resendCooldown, setResendCooldown] = useState(0);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { userId: "", password: "", remember: false },
  });

  const handleRequestOtp = async () => {
    const idVal = form.getValues("userId")?.trim();
    if (!idVal) {
      toast.error("Please enter your User ID, Email, or Mobile first.");
      return;
    }
    try {
      setOtpSending(true);
      const { data } = await api.post("/auth/request-otp", { userId: idVal });
      setOtpRequested(true);
      setOtpChannelLabel(data?.data?.channelLabel || "Email / SMS");
      setResendCooldown(30);
      toast.success(data?.message || "6-digit OTP sent via Email / SMS");
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to send OTP";
      toast.error(msg);
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    const idVal = form.getValues("userId")?.trim();
    if (!idVal || !/^\d{6}$/.test(otpCode.trim())) {
      toast.error("Enter a valid 6-digit OTP.");
      return;
    }
    try {
      setOtpSending(true);
      const { data } = await api.post("/auth/verify-otp", {
        userId: idVal,
        otp: otpCode.trim(),
        remember: form.getValues("remember"),
      });
      toast.success(`Welcome back, ${data.data.user.firstName}!`);
      const destination = resolvePostLoginDestination(data.data.user, searchParams);
      dispatch(loginSuccess({ token: data.data.accessToken, user: data.data.user }));
      navigate(destination, { replace: true });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || "OTP verification failed";
      toast.error(msg);
    } finally {
      setOtpSending(false);
    }
  };

  const onSubmit = async (values: LoginFormValues) => {
    try {
      const { data } = await api.post("/auth/login", {
        userId: values.userId,
        password: values.password,
        remember: values.remember,
      });

      if (data?.data?.requiresOtp) {
        setUseOtpLogin(true);
        setOtpRequested(true);
        setOtpChannelLabel(data?.data?.channelLabel || "Email / SMS");
        setResendCooldown(30);
        setOtpCode("");
        toast.info(data?.message || "2FA verification required. Enter your 6-digit OTP.");
        return;
      }

      // ── Store ONLY token + safe user — no permissions in Redux from login ──
      toast.success(`Welcome back, ${data.data.user.firstName}!`);

      // Determine landing route using safe encrypted return URL in searchParams or role-based default
      const destination = resolvePostLoginDestination(data.data.user, searchParams);

      // Dispatch loginSuccess after resolving destination
      dispatch(loginSuccess({
        token: data.data.accessToken,
        user: data.data.user,
      }));

      navigate(destination, { replace: true });
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message
        ?? "Login failed. Please try again.";
      toast.error(message);
      if ((err as { response?: { status?: number } })?.response?.status === 401) {
        form.setError("password", { message });
      }
    }
  };

  return (
    <AuthLayout>
      <div className="mb-4">
        <h2 className="text-2xl font-bold">
          {loginMode === "parent" ? "Parent & Student Portal" : "Portal Login"}
        </h2>
        <p className="text-muted-foreground text-sm mt-1">
          Enter your credentials to access your account.
        </p>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
          <FormField control={form.control} name="userId" render={({ field }) => (
            <FormItem>
              <FormLabel className="text-xs font-bold uppercase tracking-wider text-muted-foreground">User ID or Email</FormLabel>
              <FormControl>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder={
                      loginMode === "parent"
                        ? "Parent email or PAR-00001 / STU ID"
                        : "e.g. ERP-00001 or staff@school.com"
                    }
                    className="pl-10 h-12  border-none focus-visible:ring-primary"
                    autoComplete="username"
                    {...field}
                  />
                </div>
              </FormControl>
              <FormMessage />
            </FormItem>
          )} />

          {!useOtpLogin ? (
            <FormField control={form.control} name="password" render={({ field }) => (
              <FormItem>
                <div className="flex justify-between items-center">
                  <FormLabel className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Password</FormLabel>
                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={() => {
                        setUseOtpLogin(true);
                        setOtpRequested(false);
                        setOtpCode("");
                      }}
                      className="h-auto p-0 text-xs text-primary font-bold"
                    >
                      Login with OTP
                    </Button>
                    <Link to="/forgot-password">
                      <Button type="button" variant="ghost" size="sm" className="h-auto p-0 text-xs text-primary font-bold hover:bg-transparent">Forgot?</Button>
                    </Link>
                  </div>
                </div>
                <FormControl>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input type={showPw ? "text" : "password"} placeholder="••••••••" className="pl-10 h-12  border-none focus-visible:ring-primary" autoComplete="current-password" {...field} />
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={showPw ? "Hide password" : "Show password"} onClick={() => setShowPw(!showPw)} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary hover:bg-transparent">
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
          ) : (
            <div className="space-y-3.5 rounded-xl border border-border/80 bg-muted/30 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-xs font-bold text-foreground">2FA / OTP Verification</span>
                </div>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={() => {
                    setUseOtpLogin(false);
                    setOtpRequested(false);
                    setOtpCode("");
                    setResendCooldown(0);
                  }}
                  className="h-auto p-0 text-xs text-primary font-semibold gap-1"
                >
                  <KeyRound className="h-3 w-3" />
                  Use Password
                </Button>
              </div>

              {otpRequested && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/70 px-3 py-2">
                  <span className="text-[11px] text-muted-foreground">
                    Enter the 6-digit verification code sent to your account.
                  </span>
                  <Badge variant="secondary" className="text-[10px] shrink-0">
                    {otpChannelLabel}
                  </Badge>
                </div>
              )}

              {!otpRequested ? (
                <Button
                  type="button"
                  variant="default"
                  disabled={otpSending}
                  onClick={handleRequestOtp}
                  className="w-full h-11 rounded-xl text-xs font-semibold gap-2"
                >
                  {otpSending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Sending OTP...
                    </>
                  ) : (
                    <>
                      Send 6-Digit OTP
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              ) : (
                <div className="space-y-3">
                  <Input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="• • • • • •"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (otpCode.length === 6 && !otpSending) {
                          handleVerifyOtp();
                        }
                      }
                    }}
                    className="h-12 text-center text-lg font-mono font-bold tracking-[0.45em]"
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleRequestOtp}
                      disabled={otpSending || resendCooldown > 0}
                      className="h-10 rounded-xl text-xs shrink-0"
                    >
                      {resendCooldown > 0 ? `Resend (${resendCooldown}s)` : "Resend OTP"}
                    </Button>
                    <Button
                      type="button"
                      onClick={handleVerifyOtp}
                      disabled={otpSending || otpCode.length !== 6}
                      className="flex-1 h-10 rounded-xl text-xs font-bold gap-1.5"
                    >
                      {otpSending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Verifying...
                        </>
                      ) : (
                        <>
                          Verify &amp; Sign In
                          <ArrowRight className="h-3.5 w-3.5" />
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          <FormField control={form.control} name="remember" render={({ field }) => (
            <FormItem className="flex flex-row items-start space-x-3 space-y-0 p-1">
              <FormControl>
                <Checkbox checked={field.value} onCheckedChange={field.onChange} />
              </FormControl>
              <div className="space-y-1 leading-none">
                <FormLabel className="text-sm font-medium leading-none cursor-pointer">Keep me logged in</FormLabel>
              </div>
            </FormItem>
          )} />

          {!useOtpLogin && (
            <Button type="submit" className="w-full h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl transition-all shadow-lg shadow-primary/20" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting
                ? <Loader2 className="h-5 w-5 animate-spin" />
                : <span className="flex items-center gap-2">Sign In <ArrowRight className="h-4 w-4" /></span>}
            </Button>
          )}

          <Separator className="my-4" />

          <p className="text-center text-xs text-muted-foreground">
            Don't have an account?
            <Link to="/request-access">
              <Button type="button" variant="ghost" className="text-primary font-bold p-1 h-auto ml-1">Request Access</Button>
            </Link>
          </p>
        </form>
      </Form>
    </AuthLayout>
  );
}
