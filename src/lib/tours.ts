// "Take a tour" steps for every admin page (see components/PageTour.tsx, which runs them with driver.js).
// A step points at a part of the page by CSS selector, or at a form section by the words in its title
// ({ section: "Colours" }). Steps whose part is not on screen (no rights, nothing loaded yet) are skipped.
// Each page starts with a centred introduction and ends pointing at the tour button.

export type Target = string | { section: string };
export interface TourStep { el?: Target; title: string; text: string; side?: "top" | "right" | "bottom" | "left" }
export interface PageTour { path: RegExp; steps: TourStep[] }

const intro = (title: string, text: string): TourStep => ({ title, text });

// The usual list page (ListPage / DataTable): add button, filters, sortable table, row actions, pager.
const list = (o: { intro: TourStep; add?: string; filters: string; table: string; rows?: string; before?: TourStep[]; after?: TourStep[] }): TourStep[] => [
  o.intro,
  ...(o.before || []),
  ...(o.add ? [{ el: ".page-header .btn-primary", title: "Add new", text: o.add, side: "left" as const }] : []),
  { el: ".filter-card", title: "Filters and search", text: o.filters, side: "bottom" },
  { el: ".table-card .data-table thead", title: "The list", text: `${o.table} Click a column heading to sort by it; click again to reverse.`, side: "bottom" },
  { el: ".table-card .row-menu-btn, .table-card .icon-action", title: "Row actions", text: o.rows || "View, edit or remove one row. Editing opens a form on the right.", side: "left" },
  { el: ".header-pager", title: "Pages", text: "Long lists are split into pages; move between them here.", side: "bottom" },
  ...(o.after || []),
];

// Tracking and audit pages (ActivityPage): views, dates, summary tiles, table.
const activity = (o: { intro: TourStep; tabs: string; table: string; tiles?: string; charts?: string }): TourStep[] => [
  o.intro,
  ...(o.charts ? [{ el: ".ins-root", title: "Charts", text: o.charts, side: "top" as const }] : []),
  { el: ".page-tabs", title: "Views", text: o.tabs, side: "bottom" },
  { el: ".activity-dates, #from", title: "Dates", text: "The history views show what happened between these dates.", side: "bottom" },
  ...(o.tiles ? [{ el: ".card-tiles", title: "At a glance", text: o.tiles, side: "bottom" as const }] : []),
  { el: ".filter-card", title: "Filters and search", text: "Search by visitor, product, IP or action.", side: "bottom" },
  { el: ".table-card .data-table thead", title: "The list", text: `${o.table} Click a column heading to sort by it.`, side: "bottom" },
];

const charts = (what: string): TourStep => ({ el: ".ins-root", title: "Charts", text: `${what} Pick the dates at the top; switch each chart between bar, donut and table; the corner arrow widens a chart.`, side: "top" });

export const TOURS: PageTour[] = [
  {
    path: /^\/(dashboard)?$/,
    steps: [
      intro("Welcome to the dashboard", "Sales and the work waiting, for the dates you choose. Here is a quick look around."),
      { el: ".sidebar nav", title: "Menu", text: "Every page you can open. Groups open to show their pages; the one you are on is highlighted.", side: "right" },
      { el: ".dash-periods", title: "Choose the dates", text: "Weekly, monthly, quarterly or yearly. Every number and chart follows this choice.", side: "bottom" },
      { el: ".dash-kpis", title: "Headline numbers", text: "Revenue, orders and average order, with the change against the period before. The arrow in each corner opens the details.", side: "bottom" },
      { el: ".dash-sales", title: "Revenue by day", text: "Switch between revenue and orders. The pill shows the total for the dates.", side: "top" },
      { el: ".dash-list-card", title: "Top products", text: "What sold most, and each product's share.", side: "left" },
      { el: ".dash-orders", title: "Recent orders", text: "The latest orders. Click an order number to open it.", side: "top" },
      { el: ".dash-tops", title: "Top designs", text: "The designs selling most in these dates.", side: "left" },
      { el: ".dash-ops", title: "Returns and stock", text: "The RTO rate, open returns, refunds to pay and stock-outs: what needs attention.", side: "left" },
      { el: ".ins-root", title: "More charts", text: "Orders by day, payment methods, products, designs, locations, COD, shipments and returns.", side: "top" },
      { el: ".bell-btn", title: "Notifications", text: "New alerts appear here with a red count. Click one to mark it read.", side: "bottom" },
      { el: ".topbar-actions > :last-child", title: "Your account", text: "Your profile, password and sign out.", side: "bottom" },
    ],
  },
  {
    path: /^\/home$/,
    steps: [
      intro("Welcome", "Start here. The menu on the left opens everything your role can use."),
      { el: ".sidebar nav", title: "Menu", text: "Every page you can open. Groups open to show their pages.", side: "right" },
      { el: ".bell-btn", title: "Notifications", text: "New alerts appear here with a red count.", side: "bottom" },
      { el: ".topbar-actions > :last-child", title: "Your account", text: "Your profile, password and sign out.", side: "bottom" },
    ],
  },

  // ---- Catalog ----
  {
    path: /^\/catalog\/products\/[^/]+$/,
    steps: [
      intro("Product setup", "Everything one product type needs before designs can be sold on it: photos, colours, sizes and SKUs, the size chart, the print spec and the print area. Work top to bottom."),
      { el: ".page-header", title: "This product", text: "Its name, product type, default price, MRP and production cost. Back returns to the product list.", side: "bottom" },
      { el: { section: "Product photos" }, title: "Product photos", text: "Upload the product's photos. The first is the main photo; designs are placed on it in the store when a colour has no photo of its own.", side: "top" },
      { el: { section: "Colours" }, title: "Colours", text: "The colours this product comes in. Add a name and pick the colour; give each colour its own photo so the store shows the right one.", side: "top" },
      { el: { section: "Sizes" }, title: "Sizes and SKUs", text: "Pick the sizes and add any extra charge per size, then create the SKUs: one sellable item per colour and size. Each SKU can be switched on or off for sale.", side: "top" },
      { el: { section: "Size Chart" }, title: "Size chart", text: "Measurements for each size, shown to customers on the product page.", side: "top" },
      { el: { section: "Print Spec" }, title: "Print spec", text: "How production prints this product: method, underbase, print size, bleed, safe zone and mirroring. Saving makes a new version; orders already placed keep theirs.", side: "top" },
      { el: { section: "Print Areas" }, title: "Print area", text: "The box on the product photo where the design goes, for each view. Drag the box to move it and its corners to resize, then save.", side: "top" },
    ],
  },
  {
    path: /^\/catalog\/products$/,
    steps: list({
      intro: intro("Products", "The product types and styles you print on (T-shirts, frames, mugs...). Open one to set up its photos, colours, sizes and print area."),
      add: "Add a new product style. After saving, its setup page opens.",
      filters: "Filter by product type, or search by name.",
      table: "Each product style with its price and cost.",
      rows: "Set up opens the product's photos, colours, sizes, print spec and print area. Edit changes the basics.",
    }),
  },
  {
    path: /^\/catalog\/designs\/[^/]+$/,
    steps: [
      intro("Design studio", "Take a design from artwork to the store in four steps: Artwork, Products, Details & Pricing, Publish."),
      { el: ".studio-head", title: "This design", text: "Its artwork, title and how far along it is. All designs goes back to the list.", side: "bottom" },
      { el: ".studio ol", title: "The four steps", text: "Click a step to jump to it. A tick shows a step is done; the hint says what is missing.", side: "bottom" },
      { el: ".studio > .form-section, .studio .sell-grid, .studio .form-section", title: "The current step", text: "Artwork: upload the print file. Products: pick what it sells on. Details & Pricing: title, story, tags, collections and prices. Publish: check the list and go live.", side: "top" },
      { el: ".studio-nav", title: "Move between steps", text: "Back and Next walk through the steps in order.", side: "top" },
    ],
  },
  {
    path: /^\/catalog\/designs$/,
    steps: list({
      intro: intro("Designs", "Every design, from draft to published. Open one in the studio to upload artwork, choose products, set prices and publish."),
      add: "Start a new design as a draft; the studio opens next.",
      filters: "Filter by status, tag or collection, or search by title.",
      table: "Each design with its status and how many products it sells on.",
      rows: "Open the studio, duplicate a design, or edit and remove it.",
    }),
  },
  {
    path: /^\/catalog\/templates$/,
    steps: list({
      intro: intro("Mockup templates", "Turn a flat design into a realistic product photo: one template per style, colour and view. Saving makes a new version."),
      add: "Add a template: pick the style, colour and view; the photo, mask and shading layers are optional.",
      filters: "Filter by view, or search by style or colour.",
      table: "Each current template with its version.",
      rows: "View shows a preview with a test design; edit to change layers or placement.",
    }),
  },
  {
    path: /^\/catalog\/stock$/,
    steps: list({
      intro: intro("Stock", "Every SKU and whether it is in stock. Out-of-stock SKUs stop selling in the store."),
      filters: "Filter by stock status or product, or search by SKU code.",
      table: "Each SKU (colour × size) with its stock status.",
      rows: "Change a SKU's stock status straight from the list.",
    }),
  },
  { path: /^\/catalog\/tags$/, steps: list({ intro: intro("Tags", "Words that help customers find designs. A tag can be a synonym of another, so both searches find the same designs."), add: "Add a tag.", filters: "Search tags by name.", table: "Each tag, and which tag it is a synonym of." }) },
  { path: /^\/catalog\/collections$/, steps: list({ intro: intro("Collections", "Hand-picked groups of designs shown together in the store."), add: "Add a collection.", filters: "Search collections by title.", table: "Each collection." }) },
  { path: /^\/catalog\/print-partners$/, steps: list({ intro: intro("Print partners", "The print shops that produce orders. Each partner's users see only their own print jobs."), add: "Add a print partner.", filters: "Search partners by name.", table: "Each partner and their details." }) },

  // ---- Orders and fulfilment ----
  {
    path: /^\/orders\/[^/]+$/,
    steps: [
      intro("Order details", "One order from top to bottom: the customer, items, parcels, returns and notes."),
      { el: { section: "Customer" }, title: "Customer and totals", text: "Who ordered, where it goes, how it was paid, and the order totals.", side: "top" },
      { el: { section: "Items" }, title: "Items", text: "Each item with its status. Tick items to release them to production, cancel them, or ship exchanges.", side: "top" },
      { el: { section: "Request a Return" }, title: "Request a return", text: "Start a return for the ticked items: give a reason, photos, and an exchange size if wanted.", side: "top" },
      { el: { section: "Parcels" }, title: "Parcels and invoices", text: "The shipment, its tracking, and the invoice for each parcel.", side: "top" },
      { el: { section: "Returns" }, title: "Returns and refunds", text: "Refunds and return requests on this order. Handle returns under Returns.", side: "top" },
      { el: { section: "Notes" }, title: "Notes", text: "Notes for the team about this order.", side: "top" },
    ],
  },
  {
    path: /^\/orders$/,
    steps: list({
      intro: intro("Orders", "Every order placed in the store, newest first."),
      before: [charts("Payment methods, COD, cancellations, products, designs and locations for the chosen dates.")],
      filters: "Filter by payment, status or dates, or search by order number or phone.",
      table: "Each order with its payment, status and shipping.",
      rows: "Open an order to see its items, parcels, returns and notes.",
    }),
  },
  {
    path: /^\/fulfilment$/,
    steps: list({
      intro: intro("Fulfilment", "Get orders out of the door: print jobs, orders ready to ship, and shipments."),
      before: [charts("Shipments, payment methods, shipping companies, print jobs, products, designs and locations."), { el: ".page-header .row-actions", title: "Switch view", text: "Move between Print jobs, Ready to ship and Shipments.", side: "left" }],
      filters: "Filter by status, or search by order or design.",
      table: "The jobs, orders or shipments in this view.",
      rows: "Move a job to its next stage, assign a shipping company, or update a parcel's status.",
    }),
  },
  {
    path: /^\/returns$/,
    steps: list({
      intro: intro("Returns", "Return requests and refunds: approve, pick up, check (QC) and refund or exchange."),
      before: [charts("Reasons, stages, outcomes, refunds, products, designs and locations."), { el: ".page-header .row-actions", title: "Switch view", text: "Move between Returns and Refunds.", side: "left" }],
      filters: "Filter by status, or search by order.",
      table: "Each return request or refund.",
      rows: "Approve or reject, mark picked up, record QC, or mark a refund paid.",
    }),
  },
  { path: /^\/shipping-companies$/, steps: list({ intro: intro("Shipping companies", "The couriers you ship with, and which are switched on."), add: "Add a shipping company.", filters: "Search by name.", table: "Each company and whether it is active." }) },
  {
    path: /^\/shipping-rules$/,
    steps: list({
      intro: intro("Shipping rules", "What customers pay for shipping, by order value."),
      before: [{ el: ".ship-coverage, .coverage", title: "Coverage", text: "The active rules in order, and any order values no rule covers.", side: "bottom" }],
      add: "Add a rule: an order value range and its fee.",
      filters: "Search rules by name.",
      table: "Each rule with its range and fee.",
    }),
  },
  { path: /^\/customers$/, steps: list({ intro: intro("Customers", "Everyone who has ordered, with their contact details."), filters: "Search by name, phone or email.", table: "Each customer and their orders.", rows: "View a customer, or anonymise them on request." }) },
  { path: /^\/coupons$/, steps: list({ intro: intro("Coupons", "Discount codes for the store."), add: "Add a coupon: code, discount, limits and dates.", filters: "Filter by status, or search by code.", table: "Each coupon with its discount and limits.", rows: "See a coupon's usage, edit or remove it." }) },

  // ---- Store content ----
  {
    path: /^\/cms\/announcements\/[^/]+$/,
    steps: [
      intro("Send an announcement", "Email or WhatsApp this announcement to customers, and see how each send went."),
      { el: { section: "Channels" }, title: "Channels", text: "Pick email, WhatsApp or both. Each shows how many customers it reaches.", side: "bottom" },
      { el: { section: "Email" }, title: "Email", text: "Subject and message. {name} becomes the customer's first name, {coupon} the coupon code.", side: "top" },
      { el: { section: "WhatsApp" }, title: "WhatsApp", text: "The WhatsApp message; {name} and {coupon} work here too.", side: "top" },
      { el: ".ann-send-bar", title: "Send", text: "Sends to everyone on the chosen channels. It can't be undone.", side: "top" },
      { el: ".ann-previews", title: "Previews", text: "How the email and WhatsApp message will look for one customer.", side: "top" },
      { el: ".ann-sends", title: "Send log", text: "Every send with its counts. Open one to see each message: sent, failed or skipped, and why.", side: "top" },
    ],
  },
  { path: /^\/cms\/announcements$/, steps: list({ intro: intro("Announcements", "The bar at the top of the store, and messages you can send to customers."), add: "Add an announcement.", filters: "Search announcements.", table: "Each announcement and whether it shows.", rows: "Send by email or WhatsApp, edit or remove it." }) },
  { path: /^\/cms\/banners$/, steps: list({ intro: intro("Banners", "The slides at the top of the store's home page."), add: "Add a banner with its desktop and mobile images and a link.", filters: "Search banners.", table: "Each banner in the order it shows." }) },
  { path: /^\/cms\/home-sections$/, steps: list({ intro: intro("Home sections", "The blocks that make up the store's home page."), add: "Add a section.", filters: "Search sections.", table: "Each section in the order it shows." }) },
  { path: /^\/cms\/navigation$/, steps: list({ intro: intro("Navigation", "The store's menu links. A link can sit under a parent link."), add: "Add a link.", filters: "Search links.", table: "Each link and its parent." }) },
  { path: /^\/cms\/pages$/, steps: list({ intro: intro("Pages", "The store's information pages: about, policies and so on."), add: "Add a page.", filters: "Search pages.", table: "Each page and its address." }) },
  { path: /^\/cms\/faqs$/, steps: list({ intro: intro("FAQs", "Questions and answers shown in the store."), add: "Add a question.", filters: "Search questions.", table: "Each question in the order it shows." }) },

  // ---- Tracking and logs ----
  {
    path: /^\/wishlist-tracking$/,
    steps: activity({
      intro: intro("Wishlist tracking", "Which products visitors have saved, and every add and remove."),
      charts: "Saves by day, saved vs removed, most wished designs and product types, for the chosen dates.",
      tabs: "On wishlists now, by product, or the full history.",
      tiles: "Visitors with a wishlist, saved products and how many different products.",
      table: "Each saved product, or each change in the history.",
    }),
  },
  {
    path: /^\/cart-tracking$/,
    steps: activity({
      intro: intro("Cart tracking", "What visitors have in their carts, and every add, change and remove."),
      tabs: "In carts now, by product, or the full history.",
      tiles: "Visitors with a cart, items and their value.",
      table: "Each cart item, or each change in the history.",
    }),
  },
  { path: /^\/audit-log\/store$/, steps: activity({ intro: intro("Store activity", "What visitors did in the store: pages viewed, searches, filters, carts and wishlists."), tabs: "Pick an area of the store.", table: "Each visitor action." }) },
  { path: /^\/audit-log(\/admin)?$/, steps: activity({ intro: intro("Admin log", "Who changed what in the admin, and when, with the before and after."), tabs: "Pick what kind of change to see.", table: "Each change: who, when, what, and the fields that changed." }) },

  // ---- Reports ----
  {
    path: /^\/reports(\/.*)?$/,
    steps: [
      intro("Reports", "Download-ready reports for the dates you choose."),
      { el: ".page-header .btn-primary", title: "Download", text: "Download this report as a CSV file for a spreadsheet.", side: "left" },
      { el: "#from", title: "Dates", text: "Choose the dates the report covers.", side: "bottom" },
      { el: ".table-card .data-table thead, .data-table thead", title: "The report", text: "The rows for these dates. Click a heading to sort.", side: "bottom" },
    ],
  },

  // ---- Admin setup ----
  { path: /^\/user-management$/, steps: list({ intro: intro("Users", "The people who can sign in to the admin, and their roles."), add: "Add a user: name, username, contact and role.", filters: "Filter by role, or search by name.", table: "Each user, their role and whether they can sign in.", rows: "Edit a user or remove them (not yourself)." }) },
  {
    path: /^\/role-management$/,
    steps: list({
      intro: intro("Roles", "Roles decide which menus people can open, and whether they can add, edit or remove."),
      add: "Add a role.",
      filters: "Search roles.",
      table: "Each role.",
      rows: "Edit a role and its menu access: read, write and delete for each menu.",
    }),
  },
  { path: /^\/menu-management$/, steps: list({ intro: intro("Menus", "The admin menu itself: names, icons, order and which menu sits under which."), add: "Add a menu or submenu.", filters: "Search menus.", table: "Each menu and its parent." }) },
  { path: /^\/settings$/, steps: list({ intro: intro("Settings", "Store-wide settings: shipping fees, COD limits, pricing and more."), filters: "Search settings.", table: "Each setting and its value.", rows: "Edit a setting's value." }) },
  {
    path: /^\/api-keys$/,
    steps: [
      intro("API keys", "Keys and settings the app uses to talk to other services (shipping, payments, messaging), grouped by service. Secret values stay hidden."),
      { el: ".key-group-card", title: "A group", text: "One service's variables. Edit the group's name, or add, edit and remove its variables.", side: "top" },
      { el: ".key-group-card table, .key-group-card .key-secret", title: "Variables", text: "Each variable with its value or a hidden secret. Saving a value here overrides the server's own setting.", side: "top" },
      { el: { section: "Variables the app reads" }, title: "What the app reads", text: "Every variable the app looks for, and whether it is set.", side: "top" },
    ],
  },
];

// Every page ends by pointing at the tour button, so people know where to find it again.
export const OUTRO: TourStep = { el: ".tour-fab", title: "Tour any page", text: "Click this button on any page for a tour of that page.", side: "left" };

// Pages without a tour of their own still get a sensible one from the parts they have.
export const FALLBACK: TourStep[] = [
  intro("This page", "A quick look at the parts of this page."),
  { el: ".page-header .btn-primary", title: "Add new", text: "Create a new record here. A form opens on the right.", side: "left" },
  { el: ".page-tabs", title: "Views", text: "Switch between the views of this page.", side: "bottom" },
  { el: ".ins-root", title: "Charts", text: "Charts for the chosen dates.", side: "top" },
  { el: ".filter-card", title: "Filters and search", text: "Narrow the table with the drop-downs, or type to search.", side: "bottom" },
  { el: ".table-card .data-table thead", title: "The list", text: "Click a column heading to sort by it.", side: "bottom" },
  { el: ".table-card .row-menu-btn, .table-card .icon-action", title: "Row actions", text: "View, edit or remove one row.", side: "left" },
];
