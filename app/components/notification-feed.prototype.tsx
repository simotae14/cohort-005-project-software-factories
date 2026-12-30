// PROTOTYPE: throwaway Notification Feed variants. Fake data, in-memory state, no Knock calls.
// Question: "What does the Notification Feed look like in Cadence?"
// Three variants, switchable via ?variant=A|B|C on every page under the app layout.
//   A: bell in the sidebar header, dropdown popover, "View all" to the full page
//   B: "Notifications" sidebar nav item with a count, full page at /notifications
//   C: bell beside Settings in the sidebar footer, right-hand slide-over drawer, toast on arrival
// Add ?empty=1 to see the empty state.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import {
  Bell,
  BellOff,
  CheckCheck,
  MessageSquare,
  MessageSquareReply,
  Receipt,
  ReceiptText,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import { cn } from "~/lib/utils";

// ─── Fake data ──────────────────────────────────────────────────────────────

export type NotificationKind =
  | "refund-decided"
  | "refund-raised"
  | "seat-claimed"
  | "enrollment"
  | "discussion-question"
  | "discussion-reply";

export interface FakeNotification {
  id: string;
  kind: NotificationKind;
  actor: string;
  /** one line, already rendered (Knock sends feed bodies pre-rendered) */
  text: string;
  /** optional quoted context: note, question excerpt */
  excerpt?: string;
  /** what the Notification is about */
  href: string;
  /** label for the primary action in variant C */
  cta: string;
  minutesAgo: number;
  read: boolean;
  emailed?: boolean;
}

const KIND_META: Record<
  NotificationKind,
  { icon: React.ComponentType<{ className?: string }>; label: string; group: "Refunds" | "Discussions" | "Courses & Team"; tint: string }
> = {
  "refund-decided": { icon: ReceiptText, label: "Refund Request decided", group: "Refunds", tint: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  "refund-raised": { icon: Receipt, label: "Refund Request raised", group: "Refunds", tint: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  "seat-claimed": { icon: UsersRound, label: "Seat claimed", group: "Courses & Team", tint: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
  enrollment: { icon: UserPlus, label: "New Enrollment", group: "Courses & Team", tint: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
  "discussion-question": { icon: MessageSquare, label: "Discussion Question", group: "Discussions", tint: "bg-sky-500/15 text-sky-600 dark:text-sky-400" },
  "discussion-reply": { icon: MessageSquareReply, label: "Discussion Reply", group: "Discussions", tint: "bg-sky-500/15 text-sky-600 dark:text-sky-400" },
};

const LESSON = "/courses/building-rest-apis-with-nodejs/lessons/20";

const SAMPLE: FakeNotification[] = [
  {
    id: "n1",
    kind: "discussion-reply",
    actor: "Marcus Johnson",
    text: "Marcus Johnson (Instructor) replied to your Discussion Question in “What is a REST API?”",
    excerpt: "Good catch: PUT replaces the whole resource, PATCH only the fields you send.",
    href: `${LESSON}#discussion`,
    cta: "View reply",
    minutesAgo: 4,
    read: false,
    emailed: true,
  },
  {
    id: "n2",
    kind: "refund-decided",
    actor: "Alex Rivera",
    text: "Your Refund Request for “Introduction to TypeScript” was approved",
    excerpt: "Approved: within the 30-day window. Funds arrive in 5–10 days.",
    href: "/courses/introduction-to-typescript",
    cta: "View course",
    minutesAgo: 38,
    read: false,
    emailed: true,
  },
  {
    id: "n3",
    kind: "refund-raised",
    actor: "James Park",
    text: "James Park raised a Refund Request for “Design Systems with Tailwind”",
    excerpt: "“The course didn't cover the Tailwind v4 config I needed.”",
    href: "/admin/refunds",
    cta: "Review Refund Request",
    minutesAgo: 95,
    read: false,
  },
  {
    id: "n4",
    kind: "discussion-question",
    actor: "Emma Wilson",
    text: "Emma Wilson asked a Discussion Question in “Setting Up Express”",
    excerpt: "Why do we call express.json() before the routes and not after?",
    href: "/instructor/questions",
    cta: "Answer",
    minutesAgo: 60 * 5,
    read: true,
  },
  {
    id: "n5",
    kind: "seat-claimed",
    actor: "Lena Okafor",
    text: "Lena Okafor claimed a Seat on your Team Licence for “Building REST APIs with Node.js”",
    href: "/team",
    cta: "Open Team",
    minutesAgo: 60 * 26,
    read: true,
  },
  {
    id: "n6",
    kind: "enrollment",
    actor: "Tom Becker",
    text: "Tom Becker enrolled in “Introduction to TypeScript”",
    href: "/instructor/1/students",
    cta: "See Students",
    minutesAgo: 60 * 50,
    read: true,
  },
  {
    id: "n7",
    kind: "discussion-reply",
    actor: "James Park",
    text: "James Park replied to your Discussion Question in “What is a REST API?”",
    excerpt: "Same question here, I got a 415 until I set the header.",
    href: `${LESSON}#discussion`,
    cta: "View reply",
    minutesAgo: 60 * 24 * 4,
    read: true,
  },
];

const ARRIVALS: Omit<FakeNotification, "id" | "minutesAgo" | "read">[] = [
  {
    kind: "discussion-question",
    actor: "Priya Nair",
    text: "Priya Nair asked a Discussion Question in “What is a REST API?”",
    excerpt: "Is GraphQL a REST API?",
    href: "/instructor/questions",
    cta: "Answer",
  },
  {
    kind: "refund-raised",
    actor: "Emma Wilson",
    text: "Emma Wilson raised a Refund Request for “Building REST APIs with Node.js”",
    href: "/admin/refunds",
    cta: "Review Refund Request",
  },
  {
    kind: "seat-claimed",
    actor: "Kai Tanaka",
    text: "Kai Tanaka claimed a Seat on your Team Licence for “Introduction to TypeScript”",
    href: "/team",
    cta: "Open Team",
  },
];

// ─── In-memory store ────────────────────────────────────────────────────────

interface Store {
  items: FakeNotification[];
  unread: number;
  lastArrivalId: string | null;
  markRead: (id: string) => void;
  markUnread: (id: string) => void;
  markAllRead: () => void;
  simulateArrival: () => void;
}

const Ctx = createContext<Store | null>(null);

export function useFakeFeed() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useFakeFeed outside FakeFeedProvider");
  return s;
}

export function FakeFeedProvider({ children }: { children: React.ReactNode }) {
  const [searchParams] = useSearchParams();
  const empty = searchParams.get("empty") === "1";
  const [items, setItems] = useState<FakeNotification[]>(SAMPLE);
  const [lastArrivalId, setLastArrivalId] = useState<string | null>(null);
  const arrivals = useRef(0);

  const visible = empty ? [] : items;
  const store: Store = {
    items: visible,
    unread: visible.filter((n) => !n.read).length,
    lastArrivalId,
    markRead: (id) => setItems((xs) => xs.map((n) => (n.id === id ? { ...n, read: true } : n))),
    markUnread: (id) => setItems((xs) => xs.map((n) => (n.id === id ? { ...n, read: false } : n))),
    markAllRead: () => setItems((xs) => xs.map((n) => ({ ...n, read: true }))),
    simulateArrival: () => {
      const base = ARRIVALS[arrivals.current % ARRIVALS.length];
      arrivals.current += 1;
      const n: FakeNotification = { ...base, id: `live-${arrivals.current}`, minutesAgo: 0, read: false };
      setItems((xs) => [n, ...xs]);
      setLastArrivalId(n.id);
    },
  };
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function usePrototypeVariant() {
  const [searchParams] = useSearchParams();
  return (searchParams.get("variant") ?? "A") as "A" | "B" | "C";
}

export const VARIANTS = [
  { key: "A", name: "Bell + dropdown" },
  { key: "B", name: "Nav item + full page" },
  { key: "C", name: "Footer bell + drawer" },
];

/** Keep ?variant / ?empty when following a Notification's link. */
function useWithParams() {
  const [searchParams] = useSearchParams();
  return (href: string) => {
    const keep = new URLSearchParams();
    for (const k of ["variant", "empty"]) {
      const v = searchParams.get(k);
      if (v) keep.set(k, v);
    }
    const qs = keep.toString();
    if (!qs) return href;
    const [path, hash] = href.split("#");
    return `${path}?${qs}${hash ? `#${hash}` : ""}`;
  };
}

export function SwitcherExtras() {
  const { simulateArrival } = useFakeFeed();
  const [searchParams, setSearchParams] = useSearchParams();
  const empty = searchParams.get("empty") === "1";
  return (
    <>
      <button onClick={simulateArrival} className="rounded-full px-2 py-0.5 hover:bg-white/20">
        + arrival
      </button>
      <button
        onClick={() => {
          const p = new URLSearchParams(searchParams);
          if (empty) p.delete("empty");
          else p.set("empty", "1");
          setSearchParams(p, { replace: true, preventScrollReset: true });
        }}
        className={cn("rounded-full px-2 py-0.5 hover:bg-white/20", empty && "bg-white/25")}
      >
        empty
      </button>
    </>
  );
}

// ─── Shared bits ────────────────────────────────────────────────────────────

function ago(m: number) {
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  if (m < 60 * 24) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / (60 * 24))}d`;
}

function KindIcon({ kind, className }: { kind: NotificationKind; className?: string }) {
  const { icon: Icon, tint } = KIND_META[kind];
  return (
    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", tint, className)}>
      <Icon className="size-4" />
    </span>
  );
}

function Badge({ count, className }: { count: number; className?: string }) {
  if (count === 0) return null;
  return (
    <span
      className={cn(
        "flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white",
        className
      )}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

function EmptyState({ compact }: { compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center text-muted-foreground", compact ? "px-6 py-10" : "py-24")}>
      <BellOff className={cn("mb-3", compact ? "size-6" : "size-10")} />
      <div className="text-sm font-medium text-foreground">You're all caught up</div>
      <div className="mt-1 max-w-64 text-xs">
        Replies to your Discussion Questions, Refund Request decisions and other updates will show up here.
      </div>
    </div>
  );
}

// ─── Variant A: bell in the sidebar header + dropdown ───────────────────────

export function VariantABell() {
  const { items, unread, markRead, markAllRead, lastArrivalId } = useFakeFeed();
  const [open, setOpen] = useState(false);
  const [pulse, setPulse] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const withParams = useWithParams();

  useEffect(() => {
    if (!lastArrivalId) return;
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 1500);
    return () => clearTimeout(t);
  }, [lastArrivalId]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative ml-auto">
      <button
        onClick={() => setOpen((o) => !o)}
        title="Notifications"
        className={cn(
          "relative rounded-md p-1.5 text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          open && "bg-sidebar-accent text-sidebar-accent-foreground"
        )}
      >
        <Bell className={cn("size-4", pulse && "animate-bounce")} />
        <Badge count={unread} className="absolute -right-0.5 -top-0.5" />
      </button>

      {open && (
        <div className="absolute left-full top-0 z-50 ml-3 w-96 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-xl">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div className="text-sm font-semibold">Notifications</div>
            <button
              onClick={markAllRead}
              disabled={unread === 0}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-40"
            >
              <CheckCheck className="size-3.5" /> Mark all as read
            </button>
          </div>
          <div className="max-h-[28rem] overflow-y-auto">
            {items.length === 0 ? (
              <EmptyState compact />
            ) : (
              items.slice(0, 8).map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    markRead(n.id);
                    setOpen(false);
                    navigate(withParams(n.href));
                  }}
                  className={cn(
                    "flex w-full gap-3 border-b px-4 py-3 text-left last:border-b-0 hover:bg-accent",
                    !n.read && "bg-primary/5"
                  )}
                >
                  <KindIcon kind={n.kind} />
                  <div className="min-w-0 flex-1">
                    <div className={cn("text-sm leading-snug", n.read ? "text-muted-foreground" : "font-medium")}>{n.text}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{ago(n.minutesAgo)}</div>
                  </div>
                  {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />}
                </button>
              ))
            )}
          </div>
          <Link
            to={withParams("/notifications")}
            onClick={() => setOpen(false)}
            className="block border-t px-4 py-2.5 text-center text-xs font-medium text-primary hover:bg-accent"
          >
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}

// ─── Variant B: sidebar nav item + full page ────────────────────────────────

export function VariantBNavItem() {
  const { unread } = useFakeFeed();
  const withParams = useWithParams();
  return (
    <NavLink
      to={withParams("/notifications")}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )
      }
    >
      <Bell className="size-4" />
      Notifications
      <Badge count={unread} className="ml-auto h-5 min-w-5 text-[11px]" />
    </NavLink>
  );
}

/** Full page. Used by variant B, and as "View all" from variants A and C. */
export function NotificationsPage() {
  const { items, unread, markRead, markUnread, markAllRead } = useFakeFeed();
  const [tab, setTab] = useState<"all" | "unread">("all");
  const navigate = useNavigate();
  const withParams = useWithParams();

  const shown = tab === "unread" ? items.filter((n) => !n.read) : items;
  const groups: [string, FakeNotification[]][] = [
    ["Today", shown.filter((n) => n.minutesAgo < 60 * 24)],
    ["Earlier", shown.filter((n) => n.minutesAgo >= 60 * 24)],
  ];

  return (
    <div className="mx-auto max-w-3xl p-8">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {unread > 0 ? `${unread} unread` : "Nothing unread"} ·{" "}
            <Link to={withParams("/settings")} className="underline underline-offset-2 hover:text-foreground">
              Choose what you get
            </Link>
          </p>
        </div>
        <button
          onClick={markAllRead}
          disabled={unread === 0}
          className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-40"
        >
          <CheckCheck className="size-4" /> Mark all as read
        </button>
      </div>

      <div className="mb-4 flex gap-1 border-b">
        {(["all", "unread"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium capitalize",
              tab === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {t}
            {t === "unread" && unread > 0 && <span className="ml-1.5 text-xs text-muted-foreground">{unread}</span>}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <EmptyState />
      ) : (
        groups
          .filter(([, ns]) => ns.length > 0)
          .map(([label, ns]) => (
            <section key={label} className="mb-6">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</h2>
              <ul className="divide-y rounded-lg border">
                {ns.map((n) => (
                  <li key={n.id} className={cn("group flex items-start gap-4 px-4 py-3", !n.read && "bg-primary/5")}>
                    <span className={cn("mt-3 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-primary")} />
                    <KindIcon kind={n.kind} />
                    <button
                      onClick={() => {
                        markRead(n.id);
                        navigate(withParams(n.href));
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className={cn("text-sm", n.read ? "text-muted-foreground" : "font-medium")}>{n.text}</div>
                      {n.excerpt && (
                        <div className="mt-1 line-clamp-1 text-sm text-muted-foreground">{n.excerpt}</div>
                      )}
                      <div className="mt-1 flex gap-2 text-xs text-muted-foreground">
                        <span>{KIND_META[n.kind].label}</span>·<span>{ago(n.minutesAgo)}</span>
                        {n.emailed && <span>· also emailed</span>}
                      </div>
                    </button>
                    <button
                      onClick={() => (n.read ? markUnread(n.id) : markRead(n.id))}
                      className="shrink-0 rounded px-2 py-1 text-xs text-muted-foreground opacity-0 hover:bg-accent hover:text-foreground group-hover:opacity-100"
                    >
                      Mark as {n.read ? "unread" : "read"}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
}

// ─── Variant C: footer bell + right-hand drawer, toast on arrival ───────────

export function VariantCFooterBell() {
  const { unread, items, lastArrivalId } = useFakeFeed();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!lastArrivalId) return;
    const n = items.find((x) => x.id === lastArrivalId);
    if (n) toast(n.text, { action: { label: "Open", onClick: () => setOpen(true) } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastArrivalId]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Notifications"
        className="relative rounded-md p-1 text-sidebar-foreground/50 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      >
        <Bell className="size-4" />
        {unread > 0 && <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-red-600 ring-2 ring-sidebar" />}
      </button>
      {open && <Drawer onClose={() => setOpen(false)} />}
    </>
  );
}

function Drawer({ onClose }: { onClose: () => void }) {
  const { items, unread, markRead, markAllRead } = useFakeFeed();
  const [filter, setFilter] = useState<"All" | "Refunds" | "Discussions" | "Courses & Team">("All");
  const navigate = useNavigate();
  const withParams = useWithParams();

  useEffect(() => {
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [onClose]);

  const groupsPresent = Array.from(new Set(items.map((n) => KIND_META[n.kind].group)));
  const shown = filter === "All" ? items : items.filter((n) => KIND_META[n.kind].group === filter);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside className="relative flex h-full w-[26rem] flex-col border-l bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div>
            <div className="text-base font-semibold">Notifications</div>
            <div className="text-xs text-muted-foreground">{unread} unread</div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={markAllRead}
              disabled={unread === 0}
              title="Mark all as read"
              className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
            >
              <CheckCheck className="size-4" />
            </button>
            <button onClick={onClose} className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground">
              <X className="size-4" />
            </button>
          </div>
        </div>

        {groupsPresent.length > 1 && (
          <div className="flex gap-1.5 border-b px-5 py-2.5">
            {(["All", ...groupsPresent] as const).map((g) => (
              <button
                key={g}
                onClick={() => setFilter(g)}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs",
                  filter === g ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"
                )}
              >
                {g}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {shown.length === 0 ? (
            <EmptyState compact />
          ) : (
            shown.map((n) => (
              <div
                key={n.id}
                className={cn(
                  "rounded-lg border p-3 transition-colors",
                  n.read ? "opacity-70" : "border-l-4 border-l-primary bg-card shadow-sm"
                )}
                onMouseEnter={() => !n.read && markRead(n.id)}
              >
                <div className="flex gap-3">
                  <KindIcon kind={n.kind} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-medium leading-snug">{n.text}</div>
                      <span className="shrink-0 text-xs text-muted-foreground">{ago(n.minutesAgo)}</span>
                    </div>
                    {n.excerpt && (
                      <blockquote className="mt-2 border-l-2 pl-2 text-sm text-muted-foreground">{n.excerpt}</blockquote>
                    )}
                    <button
                      onClick={() => {
                        markRead(n.id);
                        onClose();
                        navigate(withParams(n.href));
                      }}
                      className="mt-2 rounded-md bg-secondary px-2.5 py-1 text-xs font-medium hover:bg-secondary/80"
                    >
                      {n.cta} →
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="border-t px-5 py-2.5 text-xs text-muted-foreground">
          Hovering a card marks it read.{" "}
          <Link to={withParams("/notifications")} onClick={onClose} className="text-primary hover:underline">
            Open full page
          </Link>
        </div>
      </aside>
    </div>
  );
}
