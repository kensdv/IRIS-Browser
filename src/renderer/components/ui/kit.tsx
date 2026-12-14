import React, {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState
} from "react";
import { cn } from "../../lib/utils";
import { Logo } from "../brand";

/* -------------------------------------------------------------------------- */
/* Page header                                                                */
/* -------------------------------------------------------------------------- */

interface PageHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  eyebrow?: string;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, eyebrow, actions, className }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-iris-border bg-iris-bg-subtle px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-iris-text-muted">
            <span className="h-1 w-1 rounded-full bg-iris-accent" />
            {eyebrow}
          </div>
        )}
        <h1 className="text-[20px] font-semibold leading-tight tracking-[-0.025em] text-iris-text">
          {title}
        </h1>
        {subtitle && <div className="mt-1 text-[13px] text-iris-text-dim">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Card                                                                       */
/* -------------------------------------------------------------------------- */

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "iris-card rounded-[var(--iris-radius-lg)] border border-iris-border bg-iris-bg-raised",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Icon button                                                                */
/* -------------------------------------------------------------------------- */

type IconButtonVariant = "ghost" | "outline" | "solid" | "danger";

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: IconButtonVariant;
  size?: "sm" | "md";
  active?: boolean;
}

const iconButtonVariants: Record<IconButtonVariant, string> = {
  ghost: "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover",
  outline:
    "border border-iris-border bg-iris-bg-raised text-iris-text-dim hover:text-iris-text hover:border-iris-border-light hover:bg-iris-bg-hover",
  solid: "bg-iris-accent text-iris-accent-ink hover:bg-iris-accent-hi",
  danger: "text-iris-text-dim hover:text-iris-danger hover:bg-iris-danger-soft"
};

export function IconButton({
  label,
  variant = "ghost",
  size = "md",
  active = false,
  className,
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "iris-tactile inline-grid place-items-center rounded-[var(--iris-radius-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/35 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100",
        size === "sm" ? "h-7 w-7" : "h-8 w-8",
        iconButtonVariants[variant],
        active && "bg-iris-accent-soft text-iris-accent shadow-[inset_0_0_0_1px_var(--iris-accent-soft)]",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Status dot                                                                 */
/* -------------------------------------------------------------------------- */

export type StatusTone = "success" | "warn" | "danger" | "idle" | "accent" | "gold";

const toneDot: Record<StatusTone, string> = {
  success: "bg-iris-success",
  warn: "bg-iris-warn",
  danger: "bg-iris-danger",
  idle: "bg-iris-text-muted",
  accent: "bg-iris-accent",
  gold: "bg-iris-gold"
};

interface StatusDotProps {
  tone?: StatusTone;
  pulse?: boolean;
  className?: string;
  label?: string;
}

export function StatusDot({ tone = "idle", pulse = false, className, label }: StatusDotProps) {
  return (
    <span
      className={cn("relative inline-flex h-2 w-2 shrink-0 rounded-full", toneDot[tone], className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {pulse && (
        <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", toneDot[tone])} />
      )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Segmented control                                                          */
/* -------------------------------------------------------------------------- */

interface SegmentedOption<T extends string> {
  value: T;
  label?: string;
  icon?: React.ReactNode;
  title?: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className
}: SegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  const activeIndex = options.findIndex((option) => option.value === value);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const measure = () => {
      const buttons = track.querySelectorAll<HTMLButtonElement>("[data-seg]");
      const active = buttons[activeIndex];
      if (!active) return;
      setIndicator({ left: active.offsetLeft, width: active.offsetWidth });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [activeIndex, options.length]);

  return (
    <div
      ref={trackRef}
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex items-center gap-0.5 rounded-[var(--iris-radius-md)] border border-iris-border bg-iris-bg-subtle p-0.5 shadow-[var(--iris-inset-depth)]",
        className
      )}
    >
      {indicator && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-0.5 top-0.5 rounded-[7px] bg-[linear-gradient(180deg,var(--iris-accent-hi),var(--iris-accent))] shadow-[0_2px_10px_-2px_var(--iris-accent-glow),inset_0_1px_0_rgba(255,255,255,0.25)]"
          style={{
            left: indicator.left,
            width: indicator.width,
            transition:
              "left var(--iris-dur) var(--iris-ease-spring), width var(--iris-dur) var(--iris-ease-spring)"
          }}
        />
      )}
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            data-seg
            type="button"
            aria-pressed={active}
            title={option.title ?? option.label}
            onClick={() => onChange(option.value)}
            className={cn(
              "iris-tactile relative z-10 inline-flex h-6 items-center justify-center gap-1.5 rounded-[7px] px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/35 active:scale-100",
              active
                ? cn("text-iris-accent-ink", !indicator && "bg-iris-accent")
                : "text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
            )}
          >
            {option.icon}
            {option.label && <span>{option.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Menu / popover                                                             */
/* -------------------------------------------------------------------------- */

const MenuContext = createContext<{ close: () => void }>({ close: () => {} });

interface MenuProps {
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: "left" | "right";
  className?: string;
  panelClassName?: string;
}

export function Menu({
  trigger,
  children,
  align = "right",
  className,
  panelClassName
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapperRef} className={cn("relative inline-flex", className)}>
      <div
        className="contents"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
      >
        {trigger}
      </div>
      {open && (
        <MenuContext.Provider value={{ close: () => setOpen(false) }}>
          <div
            id={panelId}
            role="menu"
            className={cn(
              "iris-animate-in absolute top-[calc(100%+6px)] z-50 min-w-[200px] rounded-[var(--iris-radius-md)] border border-iris-border bg-iris-bg-raised/95 p-1 shadow-pop backdrop-blur-md",
              align === "right" ? "right-0" : "left-0",
              panelClassName
            )}
          >
            {children}
          </div>
        </MenuContext.Provider>
      )}
    </div>
  );
}

interface MenuItemProps {
  children: React.ReactNode;
  icon?: React.ReactNode;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
}

export function MenuItem({ children, icon, onSelect, danger, disabled, hint }: MenuItemProps) {
  const { close } = useContext(MenuContext);
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={() => {
        if (disabled) return;
        onSelect?.();
        close();
      }}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/35 disabled:opacity-40",
        danger
          ? "text-iris-danger hover:bg-iris-danger-soft"
          : "text-iris-text hover:bg-iris-bg-hover"
      )}
    >
      {icon && <span className="shrink-0 text-iris-text-dim">{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {hint && <span className="text-[11px] text-iris-text-muted">{hint}</span>}
    </button>
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-iris-text-muted">
      {children}
    </div>
  );
}

export function MenuSeparator() {
  return <div className="my-1 h-px bg-iris-border" />;
}

/* -------------------------------------------------------------------------- */
/* Empty state                                                                */
/* -------------------------------------------------------------------------- */

interface EmptyStateProps {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  bullets?: { icon: React.ReactNode; text: string }[];
  className?: string;
}

export function EmptyState({ title, description, action, icon, bullets, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-iris-border bg-iris-bg-subtle px-8 py-12 text-center",
        className
      )}
    >
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-[var(--iris-radius-lg)] border border-iris-border bg-[linear-gradient(180deg,var(--iris-bg-hover),var(--iris-bg-raised))] shadow-[var(--iris-rim),var(--iris-shadow-card)]">
        {icon ?? <Logo size={26} />}
      </div>
      <h3 className="text-[15px] font-semibold text-iris-text">{title}</h3>
      {description && (
        <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-iris-text-dim">
          {description}
        </p>
      )}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
      {bullets && bullets.length > 0 && (
        <ul className="mt-6 grid w-full max-w-lg gap-2 text-left sm:grid-cols-3">
          {bullets.map((bullet) => (
            <li
              key={bullet.text}
              className="flex items-start gap-2 rounded-md border border-iris-border bg-iris-bg-raised px-3 py-2 text-xs text-iris-text-dim"
            >
              <span className="mt-0.5 shrink-0 text-iris-text-muted">{bullet.icon}</span>
              <span className="leading-relaxed">{bullet.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Field label                                                                */
/* -------------------------------------------------------------------------- */

export function Field({
  label,
  hint,
  children,
  className
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-xs font-medium text-iris-text">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-iris-text-muted">{hint}</span>}
    </label>
  );
}
