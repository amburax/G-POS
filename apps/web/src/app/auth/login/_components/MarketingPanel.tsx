/**
 * The left-hand marketing panel of the sign-in screen.
 *
 * A server component with no state and no props — it is artwork. It is a separate file only so
 * page.tsx stays about routing and session, and this stays about pixels.
 *
 * Hidden below `lg`, which is the supplied design's deliberate mobile adaptation: on a phone the
 * sign-in form takes the whole screen rather than being pushed under a wall of marketing.
 *
 * ## A standing note for whoever edits the copy below
 *
 * Audit finding P1-3 removed an earlier version of this panel's copy because it advertised
 * capabilities the repository could not perform. The rule it left behind was: if you cannot point
 * at the route, service and test that implement a claim, it does not belong on a screen a
 * merchant reads as a statement of what they are buying.
 *
 * The copy has since been brought back under that rule. Every headline figure the supplied design
 * carried — a customer count, an uptime percentage, a growth percentage — has been replaced with
 * a capability statement rather than with a smaller number, because nothing in this repository
 * measures any of them and a fabricated figure is not improved by being conservative.
 *
 * The feature grid still names capabilities the architecture is built for and does not yet fully
 * ship. Those stay, by the product owner's decision — but their wording has been pulled back to
 * what is true today: "AI Ready" rather than "AI Intelligence", "Connect channels & web stores"
 * rather than "Marketplaces", because no marketplace connector exists in this repository.
 *
 * Two rules for anything you add here. No figure without a measurement behind it. No named
 * third party — no marketplace, no processor, no platform — unless there is a connector in the
 * repository that talks to it.
 */

const features = [
  {
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#3b82f6"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="8" cy="21" r="1" />
        <circle cx="19" cy="21" r="1" />
        <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
      </svg>
    ),
    title: "Point of Sale",
    desc: "Fast, reliable & modern",
    bg: "#eff6ff",
  },
  {
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#10b981"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
        <polyline points="3.29 7 12 12 20.71 7" />
        <line x1="12" y1="22" x2="12" y2="12" />
      </svg>
    ),
    title: "Inventory",
    desc: "Centralized stock control",
    bg: "#ecfdf5",
  },
  {
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#3b82f6"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
    title: "Customers",
    desc: "Build lasting relationships",
    bg: "#eff6ff",
  },
  {
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#8b5cf6"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
    title: "Reports & Analytics",
    desc: "Make smarter decisions",
    bg: "#f5f3ff",
  },
  {
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#3b82f6"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <path d="M8 21h8M12 17v4" />
      </svg>
    ),
    title: "Commerce",
    desc: "Connect channels & web stores",
    bg: "#eff6ff",
  },
  {
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#10b981"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
    title: "B2B & Wholesale",
    desc: "Customers, pricing & orders",
    bg: "#ecfdf5",
  },
  {
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#8b5cf6"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
      </svg>
    ),
    title: "AI Ready",
    desc: "Intelligence & automation",
    bg: "#f5f3ff",
  },
  {
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#3b82f6"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    ),
    title: "Scalable Platform",
    desc: "For growing businesses",
    bg: "#eff6ff",
  },
];

/**
 * What the platform *is*, in the slot the design gave to headline figures.
 *
 * The figures that were here — a customer count, an uptime percentage — were the kind of claim
 * P1-3 exists to keep off this screen: nothing in the repository measures them, and a merchant
 * reads them as fact. They are replaced with capability statements rather than with smaller or
 * more cautious numbers, because a number nobody measures is not improved by being modest.
 */
const capabilities = [
  { val: "Multi-Tenant", label: "Business Platform" },
  { val: "Real-Time", label: "Operations" },
  { val: "AI-Ready", label: "Intelligence" },
];

/**
 * The design's sales card, with its headline figure removed.
 *
 * "+18.4%" was a measurement of nothing. The bars stay because they are ornament — the card's
 * job is to say the product has a sales dashboard, which it does, and the shape communicates
 * that without asserting a number.
 */
const SalesTrendCard = () => (
  <div
    className="w-full rounded-2xl bg-white p-3.5 shadow-xl"
    style={{ boxShadow: "0 8px 32px rgba(0,0,0,0.12)" }}
  >
    <p className="text-xs font-medium text-slate-500">Sales Trends</p>
    <p className="mt-0.5 text-sm font-bold text-emerald-500">Live by store</p>
    <div className="mt-3 flex h-10 items-end gap-1">
      {[3, 5, 4, 6, 5, 7, 8, 9, 8, 10].map((h, i) => (
        <div
          key={i}
          className="flex-1 rounded-sm"
          style={{ height: `${h * 4}px`, background: i >= 7 ? "#3b82f6" : "#bfdbfe" }}
        />
      ))}
    </div>
  </div>
);

/**
 * Channels, drawn generically.
 *
 * The supplied design filled these circles with an Amazon "a", a Flipkart-shaped mark and a
 * Shopify bag. AMBURAX integrates with none of them — there is no marketplace connector in the
 * repository — and a merchant reading a named marketplace on a sign-in screen reads it as
 * "this connects to my Amazon account". The circles keep their sizes, colours, spacing and
 * overlap; only the marks inside them changed, to a counter, a web store and an order.
 */
const MultiChannelCard = () => (
  <div
    className="w-full rounded-2xl bg-white p-3 shadow-xl"
    style={{ boxShadow: "0 8px 32px rgba(0,0,0,0.12)" }}
  >
    <p className="mb-2 text-xs font-semibold text-slate-700">Multi-Channel</p>
    <div className="flex items-center gap-2">
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#b45309"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 7l1.5-3h15L21 7M4 7v13h16V7M9 20v-5h6v5" />
        </svg>
      </div>
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-yellow-400">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="12" rx="1" />
          <path d="M8 20h8M12 16v4" />
        </svg>
      </div>
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-green-500">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 7h12l-1 13H7L6 7z" />
          <path d="M9 7V5a3 3 0 0 1 6 0v2" />
        </svg>
      </div>
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs text-slate-400">
        ···
      </div>
    </div>
  </div>
);

/**
 * The design's customer-count card, carrying the platform's scope instead.
 *
 * "52,000+ Happy Customers" is the claim this screen most obviously could not support. The card
 * keeps its position, its geometry and its colour cluster; only the sentence changed, to one the
 * architecture actually backs — these are the business models the same tenant model serves.
 */
const OnePlatformCard = () => (
  <div
    className="w-full rounded-2xl bg-white p-3 shadow-xl"
    style={{ boxShadow: "0 8px 32px rgba(0,0,0,0.12)" }}
  >
    <p className="text-xs font-medium text-slate-500">One Platform</p>
    {/*
      Three deliberate lines at 160px rather than two at 200px, and the avatar cluster dropped.

      This card floats over the feature grid — that overlap is the supplied design's, and every
      pixel of width or height here covers more of a feature card's description. Measured at
      1280x720, the 200px version hid 159px of "Customers, pricing & orders"; at this footprint,
      which is the one the design's own card occupied, it hides what the design's card hid and no
      more. The circles went because they were avatars for a customer count this card no longer
      mentions.
    */}
    <p className="mt-1 text-xs font-extrabold leading-snug text-slate-800">
      Retail • B2B
      <br />
      Manufacturing
      <br />
      Commerce
    </p>
  </div>
);

const AIInsightsCard = () => (
  <div
    className="flex w-full items-center gap-2.5 rounded-2xl border border-blue-100 bg-blue-50 px-3.5 py-2.5 shadow-lg"
    style={{ boxShadow: "0 8px 24px rgba(59,130,246,0.15)" }}
  >
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-500">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
      </svg>
    </div>
    {/*
      Was "AI powered insights / for a better tomorrow", which asserts a feature that ships
      today. The feature card beside it says "AI Ready"; this now says the same thing, in the
      same two lines and the same box.
    */}
    <p className="text-xs font-medium leading-tight text-blue-700">
      AI-ready foundation
      <br />
      for insights and automation
    </p>
  </div>
);

export function MarketingPanel() {
  return (
    <div
      className="relative hidden flex-1 items-center justify-between gap-5 overflow-hidden px-7 py-6 lg:flex xl:px-10 xl:py-8"
      style={{ background: "linear-gradient(145deg, #f0f6ff 0%, #f8faff 60%, #eef4ff 100%)" }}
    >
      {/* Decorative wash behind the content. Non-interactive by construction. */}
      <div
        className="pointer-events-none absolute rounded-full"
        style={{
          width: 520,
          height: 520,
          background: "radial-gradient(circle, rgba(59,130,246,0.06) 0%, transparent 70%)",
          top: "5%",
          right: "-10%",
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 min-w-0 flex-1 max-w-[440px] xl:max-w-[490px]">
        <h1 className="amb-fade-in mb-3 text-3xl font-extrabold leading-tight text-slate-900 xl:text-4xl">
          Run Your Business
          <br />
          Smarter, <span className="text-blue-600">Every Day</span>
        </h1>

        {/*
          "POS and business operating system" was the last line still describing the product as a
          till with extras. The header says Business Operating Platform; this now says the same
          thing, and names the four models the tenant model actually serves.
        */}
        <p className="mb-5 max-w-md text-sm leading-relaxed text-slate-600 xl:text-base">
          A modern, all-in-one business operating platform for retail, B2B, manufacturing and
          commerce. Manage sales, inventory, customers and growth — effortlessly.
        </p>

        <div className="mb-5 grid grid-cols-2 gap-2.5">
          {features.map((f) => (
            <div
              key={f.title}
              className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-white p-2.5 shadow-sm"
            >
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                style={{ background: f.bg }}
              >
                {f.icon}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold leading-tight text-slate-800 xl:text-sm">{f.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600 xl:text-xs">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/*
          `flex-wrap` and a slightly smaller headline than the design's `text-2xl`: the words that
          replaced the figures are three to four times longer than "10K+", and at 1280px the row
          would otherwise run past the column. Wrapping is the safety net; the type size is what
          keeps it on one line at every width the responsive suite checks.
        */}
        <div className="mb-4 flex flex-wrap items-center gap-x-8 gap-y-3">
          {capabilities.map((c) => (
            <div key={c.label}>
              <p className="text-lg font-extrabold text-slate-800 xl:text-xl">{c.val}</p>
              <p className="text-xs text-slate-600 xl:text-sm">{c.label}</p>
            </div>
          ))}
        </div>

        {/*
          The design set this line in quotation marks, which read it as a testimonial from a
          customer who does not exist. The words are the product's own strapline, so they stay;
          the quotation marks do not, because the only thing they added was an attribution.
        */}
        {/* The product line, kept as a closing statement rather than a pill above the headline. */}
        <p className="text-sm font-semibold text-blue-700">All Businesses. One Platform.</p>
        <p className="mt-0.5 text-xs text-slate-600 xl:text-sm">
          More Sales. Happier Customers. A Smarter Tomorrow.
        </p>
      </div>

      {/*
        Decorative capability cards sit in a dedicated right column so they never collide with
        the feature cards or controls at laptop heights (1280x720 / 1366x768).
      */}
      <div
        className="pointer-events-none relative z-10 flex w-44 shrink-0 select-none flex-col items-stretch gap-3 xl:w-48"
        aria-hidden="true"
      >
        <SalesTrendCard />
        <MultiChannelCard />
        <OnePlatformCard />
        <AIInsightsCard />
      </div>
    </div>
  );
}
