import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import clsx from "clsx";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";

const signUpSchema = z
  .object({
    email: z
      .string()
      .min(1, "Email is required")
      .email("Enter a valid email address"),
    password: z
      .string()
      .min(1, "Password is required")
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Password must include at least one uppercase letter")
      .regex(/\d/, "Password must include at least one number"),
    confirm: z.string().min(1, "Please confirm your password"),
    age: z
      .string()
      .min(1, "Age is required")
      .refine((value) => /^\d+$/.test(value.trim()), "Age must be a whole number")
      .refine((value) => {
        const age = Number(value);
        return age >= 18 && age <= 120;
      }, "Age must be between 18 and 120"),
    terms: z
      .boolean()
      .refine((value) => value === true, "You must accept the terms and conditions"),
  })
  .refine((data) => data.confirm === data.password, {
    message: "Passwords do not match",
    path: ["confirm"],
  });

type SignUpFormValues = z.infer<typeof signUpSchema>;

function inputClasses(hasError: boolean, extra?: string) {
  return clsx(
    "w-full rounded-xl border bg-white px-4 py-3 pl-11 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400",
    "focus:ring-4",
    hasError
      ? "border-red-500 focus:border-red-500 focus:ring-red-100"
      : "border-slate-300 hover:border-slate-400 focus:border-indigo-500 focus:ring-indigo-100",
    extra
  );
}

export default function App() {
  const [showPassword, setShowPassword] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SignUpFormValues>({
    resolver: zodResolver(signUpSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      email: "",
      password: "",
      confirm: "",
      age: "",
      terms: false,
    },
  });

  const passwordValue = watch("password") ?? "";
  const passwordCriteria = [
    { label: "8+ characters", met: passwordValue.length >= 8 },
    { label: "Uppercase letter", met: /[A-Z]/.test(passwordValue) },
    { label: "Number", met: /\d/.test(passwordValue) },
  ];

  const onSubmit = async (data: SignUpFormValues) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    setSubmittedEmail(data.email);
  };

  const handleCreateAnother = () => {
    setSubmittedEmail(null);
    reset();
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-100 font-sans text-slate-900 antialiased">
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-indigo-200/60 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-emerald-100/70 blur-3xl" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between py-5">
          <a href="#" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-600/20">
              <UserPlus className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block text-base font-bold tracking-tight">Lumina</span>
              <span className="block text-xs font-medium text-slate-500">Workspace</span>
            </span>
          </a>

          <nav aria-label="Account" className="flex items-center gap-4 text-sm sm:gap-6">
            <a href="#" className="hidden font-medium text-slate-600 transition hover:text-slate-900 sm:inline">
              Help
            </a>
            <span className="hidden text-slate-400 sm:inline">Already have an account?</span>
            <a
              href="#"
              className="rounded-full bg-white px-4 py-2 font-semibold text-indigo-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50 hover:text-indigo-800"
            >
              Sign in
            </a>
          </nav>
        </header>

        <main className="flex flex-1 items-center justify-center py-6 sm:py-10">
          <div className="grid w-full max-w-5xl overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white shadow-2xl shadow-slate-900/10 lg:grid-cols-[1fr_1.12fr]">
            <aside className="hidden flex-col justify-between bg-slate-900 p-10 text-white lg:flex">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-indigo-200 ring-1 ring-white/15">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Trusted by modern teams
                </span>
                <h2 className="mt-7 text-4xl font-bold leading-tight tracking-tight">
                  Everything you need to get started, in one place.
                </h2>
                <p className="mt-4 text-sm leading-6 text-slate-300">
                  Create a secure account in less than a minute and start building, collaborating,
                  and shipping faster — no credit card required.
                </p>

                <ul className="mt-9 space-y-5">
                  <li className="flex gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/10">
                      <ShieldCheck className="h-5 w-5 text-emerald-300" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block font-semibold">Secure by default</span>
                      <span className="mt-1 block text-sm leading-5 text-slate-300">
                        Encrypted accounts, protected sign-in, and privacy controls from day one.
                      </span>
                    </span>
                  </li>
                  <li className="flex gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/10">
                      <Zap className="h-5 w-5 text-amber-300" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block font-semibold">Fast setup</span>
                      <span className="mt-1 block text-sm leading-5 text-slate-300">
                        Get up and running instantly with sensible defaults and guided onboarding.
                      </span>
                    </span>
                  </li>
                  <li className="flex gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/10">
                      <Users className="h-5 w-5 text-indigo-300" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block font-semibold">Built for teams</span>
                      <span className="mt-1 block text-sm leading-5 text-slate-300">
                        Invite collaborators, share work, and keep everyone in sync.
                      </span>
                    </span>
                  </li>
                </ul>
              </div>

              <div className="mt-12">
                <div className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
                  <p className="text-sm leading-6 text-slate-200">
                    “Signing up took less than a minute, and Lumina immediately felt like the
                    workspace our team had been missing.”
                  </p>
                  <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Maya Chen — Product Designer
                  </p>
                </div>
                <dl className="mt-6 grid grid-cols-3 gap-4 text-center">
                  <div>
                    <dt className="sr-only">Users</dt>
                    <dd className="text-lg font-bold">120k+</dd>
                    <dd className="text-xs text-slate-400">Active users</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Uptime</dt>
                    <dd className="text-lg font-bold">99.99%</dd>
                    <dd className="text-xs text-slate-400">Uptime</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Rating</dt>
                    <dd className="text-lg font-bold">4.9/5</dd>
                    <dd className="text-xs text-slate-400">User rating</dd>
                  </div>
                </dl>
              </div>
            </aside>

            <section className="p-6 sm:p-8 lg:p-10">
              {submittedEmail ? (
                <div data-testid="success" role="status" aria-live="polite" className="flex flex-col items-center py-10 text-center sm:py-14">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                    <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
                  </span>
                  <h1 className="mt-6 text-3xl font-bold tracking-tight text-slate-900">
                    Welcome, {submittedEmail}
                  </h1>
                  <p className="mt-3 max-w-md text-sm leading-6 text-slate-600">
                    Your account has been created successfully. We have sent a confirmation
                    message to your inbox — you are ready to get started.
                  </p>
                  <button
                    type="button"
                    onClick={handleCreateAnother}
                    className="mt-8 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                  >
                    Create another account
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                      Create your account
                    </h1>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      Join Lumina today. It only takes a moment — no credit card required.
                    </p>
                  </div>

                  <form onSubmit={handleSubmit(onSubmit)} noValidate aria-label="Sign up" className="mt-8 space-y-5">
                    <div>
                      <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-800">
                        Email address <span aria-hidden="true" className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <input
                          id="email"
                          data-testid="email"
                          type="email"
                          autoComplete="email"
                          placeholder="you@example.com"
                          aria-invalid={errors.email ? true : undefined}
                          aria-describedby={errors.email ? "error-email" : undefined}
                          aria-required="true"
                          className={inputClasses(Boolean(errors.email))}
                          {...register("email")}
                        />
                      </div>
                      {errors.email && (
                        <p id="error-email" data-testid="error-email" role="alert" className="mt-1.5 text-sm text-red-600">
                          {errors.email.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-800">
                        Password <span aria-hidden="true" className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <input
                          id="password"
                          data-testid="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="Create a strong password"
                          aria-invalid={errors.password ? true : undefined}
                          aria-describedby={errors.password ? "error-password" : "password-hint"}
                          aria-required="true"
                          className={inputClasses(Boolean(errors.password), "pr-12")}
                          {...register("password")}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((value) => !value)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          aria-pressed={showPassword}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          {showPassword ? (
                            <EyeOff className="h-5 w-5" aria-hidden="true" />
                          ) : (
                            <Eye className="h-5 w-5" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      <div id="password-hint" className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
                        {passwordCriteria.map((criterion) => (
                          <span
                            key={criterion.label}
                            className={clsx(
                              "inline-flex items-center gap-1 text-xs font-medium",
                              criterion.met ? "text-emerald-600" : "text-slate-400"
                            )}
                          >
                            {criterion.met ? (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {criterion.label}
                          </span>
                        ))}
                      </div>

                      {errors.password && (
                        <p id="error-password" data-testid="error-password" role="alert" className="mt-1.5 text-sm text-red-600">
                          {errors.password.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="confirm" className="mb-1.5 block text-sm font-medium text-slate-800">
                        Confirm password <span aria-hidden="true" className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <input
                          id="confirm"
                          data-testid="confirm"
                          type="password"
                          autoComplete="new-password"
                          placeholder="Re-enter your password"
                          aria-invalid={errors.confirm ? true : undefined}
                          aria-describedby={errors.confirm ? "error-confirm" : undefined}
                          aria-required="true"
                          className={inputClasses(Boolean(errors.confirm))}
                          {...register("confirm")}
                        />
                      </div>
                      {errors.confirm && (
                        <p id="error-confirm" data-testid="error-confirm" role="alert" className="mt-1.5 text-sm text-red-600">
                          {errors.confirm.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="age" className="mb-1.5 block text-sm font-medium text-slate-800">
                        Age <span aria-hidden="true" className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <CalendarDays className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <input
                          id="age"
                          data-testid="age"
                          type="number"
                          min={18}
                          max={120}
                          step="any"
                          inputMode="decimal"
                          placeholder="e.g. 28"
                          aria-invalid={errors.age ? true : undefined}
                          aria-describedby={errors.age ? "error-age" : undefined}
                          aria-required="true"
                          className={inputClasses(Boolean(errors.age))}
                          {...register("age")}
                        />
                      </div>
                      {errors.age && (
                        <p id="error-age" data-testid="error-age" role="alert" className="mt-1.5 text-sm text-red-600">
                          {errors.age.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="flex items-start gap-3">
                        <input
                          id="terms"
                          data-testid="terms"
                          type="checkbox"
                          aria-invalid={errors.terms ? true : undefined}
                          aria-describedby={errors.terms ? "error-terms" : undefined}
                          aria-required="true"
                          className="mt-0.5 h-5 w-5 shrink-0 rounded-md border-slate-300 accent-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                          {...register("terms")}
                        />
                        <label htmlFor="terms" className="cursor-pointer text-sm leading-6 text-slate-700">
                          I accept the{" "}
                          <a href="#" className="font-medium text-indigo-600 underline decoration-indigo-200 underline-offset-2 hover:text-indigo-800">
                            Terms of Service
                          </a>{" "}
                          and{" "}
                          <a href="#" className="font-medium text-indigo-600 underline decoration-indigo-200 underline-offset-2 hover:text-indigo-800">
                            Privacy Policy
                          </a>
                          .
                        </label>
                      </div>
                      {errors.terms && (
                        <p id="error-terms" data-testid="error-terms" role="alert" className="mt-1.5 pl-8 text-sm text-red-600">
                          {errors.terms.message}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      data-testid="submit"
                      disabled={isSubmitting}
                      aria-busy={isSubmitting}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                          Creating account…
                        </>
                      ) : (
                        <>
                          Create account
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </form>

                  <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    256-bit encryption — your data stays private and secure.
                  </p>
                </>
              )}
            </section>
          </div>
        </main>

        <footer className="py-5 text-center text-xs text-slate-500">
          © 2026 Lumina Labs, Inc. All rights reserved.
        </footer>
      </div>
    </div>
  );
}
