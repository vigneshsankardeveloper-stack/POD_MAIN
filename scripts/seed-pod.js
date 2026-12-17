// Seeds the POD admin: staff roles (doc 05 §5.8), the admin menus and each role's access, and, with --demo,
// a small sample catalog for development. Safe to run again: existing rows are left as they are.
// Usage: npm run seed:pod            (roles + menus)
//        npm run seed:pod -- --demo  (also sample product types, styles, colours, SKUs, print specs, partner)
//        npm run seed:pod -- --demo --only=framed-prints  (just one sample product type)
require("dotenv").config({ quiet: true });
const { createDatabaseIfMissing, initializeDBConnection } = require("../utils/dbConnections");
const { syncModels } = require("../utils/syncModels");
const Role = require("../models/roles");
const Menu = require("../models/menus");
const MenuRoleAssociation = require("../models/menu_roles_association");
const { pod } = require("../models/pod");

// Doc roles. STORE_OWNER (sql/005) is the brand owner; SUPER_ADMIN and ADMIN already exist.
const ROLES = [
  { roleCode: "STORE_OWNER", roleName: "Store Owner" },
  { roleCode: "OPS", roleName: "Operations" },
  { roleCode: "SUPPORT", roleName: "Support" },
  { roleCode: "CONTENT", roleName: "Content" },
  { roleCode: "FINANCE", roleName: "Finance" },
  { roleCode: "FULFILMENT", roleName: "Fulfilment Partner" },
];

const R = "r";
const RW = "rw";
const RWD = "rwd";
// access: role -> r | rw | rwd. STORE_OWNER and ADMIN get rwd on everything listed here.
const MENUS = [
  { menuName: "Dashboard", route: "/dashboard", icon: "chart", sortOrder: 2, access: { OPS: R, SUPPORT: R, CONTENT: R, FINANCE: R } },
  { menuName: "Catalog", route: "/catalog", icon: "shirt", sortOrder: 3, children: [
    { menuName: "Designs", route: "/catalog/designs", icon: "tag", sortOrder: 1, access: { CONTENT: RW } },
    { menuName: "Base Products", route: "/catalog/products", icon: "box", sortOrder: 2, access: { OPS: RW } },
    { menuName: "Blank Stock", route: "/catalog/stock", icon: "list", sortOrder: 3, access: { OPS: RW, FULFILMENT: RW } },
    { menuName: "Mockup Templates", route: "/catalog/templates", icon: "shirt", sortOrder: 4, access: { OPS: RW } },
    { menuName: "Collections", route: "/catalog/collections", icon: "list", sortOrder: 5, access: { CONTENT: RWD } },
    { menuName: "Tags", route: "/catalog/tags", icon: "tag", sortOrder: 6, access: { CONTENT: RWD } },
    { menuName: "Print Partners", route: "/catalog/print-partners", icon: "building", sortOrder: 7, access: { OPS: R } },
  ] },
  { menuName: "Sales", route: "/sales", icon: "cart", sortOrder: 4, children: [
    { menuName: "Orders", route: "/orders", icon: "cart", sortOrder: 1, access: { OPS: RW, SUPPORT: R, FINANCE: R } },
    { menuName: "Fulfilment", route: "/fulfilment", icon: "truck", sortOrder: 2, access: { OPS: RW, FULFILMENT: RW } },
    { menuName: "Returns & Refunds", route: "/returns", icon: "box", sortOrder: 3, access: { OPS: RW, SUPPORT: R, FINANCE: RW } },
    { menuName: "Customers", route: "/customers", icon: "userGroup", sortOrder: 4, access: { OPS: RW, SUPPORT: RW } },
    { menuName: "Coupons", route: "/coupons", icon: "tag", sortOrder: 5, access: { OPS: RW, CONTENT: RW } },
  ] },
  { menuName: "Content", route: "/cms", icon: "edit", sortOrder: 5, children: [
    { menuName: "Banners", route: "/cms/banners", icon: "edit", sortOrder: 1, access: { CONTENT: RWD } },
    { menuName: "Announcements", route: "/cms/announcements", icon: "bell", sortOrder: 2, access: { CONTENT: RWD } },
    { menuName: "Navigation", route: "/cms/navigation", icon: "menu", sortOrder: 3, access: { CONTENT: RWD } },
    { menuName: "Home Sections", route: "/cms/home-sections", icon: "home", sortOrder: 4, access: { CONTENT: RWD } },
    { menuName: "Pages", route: "/cms/pages", icon: "list", sortOrder: 5, access: { CONTENT: RWD } },
    { menuName: "FAQs", route: "/cms/faqs", icon: "info", sortOrder: 6, access: { CONTENT: RWD } },
  ] },
  { menuName: "Reports", route: "/reports", icon: "chart", sortOrder: 6, access: { FINANCE: R } },
  { menuName: "Settings", route: "/settings", icon: "lock", sortOrder: 4, parentRoute: "/admin-config", access: {} },
  { menuName: "Audit Log", route: "/audit-log", icon: "list", sortOrder: 5, parentRoute: "/admin-config", access: {} },
];
const FULL_ROLES = ["STORE_OWNER", "ADMIN"];
const flags = (code) => ({ isReadable: true, isWritable: code.includes("w"), isDeletable: code.includes("d") });

const DEMO = {
  partner: { name: "Demo Print Partner", contactEmail: "partner@example.com" },
  // Prices are placeholders in paise until the owner's price sheet arrives (Q5); HSN/GST until the CA confirms (Q10).
  types: [
    { slug: "t-shirts", name: "T-Shirts", category: "clothing", hsn: "6109", gstRateBp: 500, sort: 1, styles: [
      { slug: "regular", name: "Regular", defaultPrice: 59900, defaultMrp: 79900, productionCost: 28000, weightG: 180, sizes: ["S", "M", "L", "XL", "2XL"], surcharges: { "2XL": 10000 } },
      { slug: "oversized", name: "Oversized", defaultPrice: 79900, defaultMrp: 99900, productionCost: 36000, weightG: 240, sizes: ["S", "M", "L", "XL"] },
    ], colours: [["Black", "#1c1c1c"], ["White", "#f7f7f5"], ["Sage", "#9caf88"]], spec: { printMethod: "dtg", printWMm: 300, printHMm: 400, bleedMm: 0, safeZoneMm: 10 }, areas: ["front", "back"] },
    { slug: "hoodies", name: "Hoodies", category: "clothing", hsn: "6110", gstRateBp: 1200, sort: 2, styles: [
      { slug: "pullover", name: "Pullover", defaultPrice: 149900, defaultMrp: 199900, productionCost: 72000, weightG: 520, sizes: ["S", "M", "L", "XL"] },
    ], colours: [["Black", "#1c1c1c"], ["Maroon", "#6b1f2a"]], spec: { printMethod: "dtg", printWMm: 280, printHMm: 320, bleedMm: 0, safeZoneMm: 10 }, areas: ["front", "back"] },
    { slug: "mugs", name: "Mugs", category: "accessories", hsn: "6912", gstRateBp: 1200, sort: 3, styles: [
      { slug: "11oz", name: "11 oz", defaultPrice: 39900, defaultMrp: 49900, productionCost: 14000, weightG: 400, sizes: ["11oz"] },
    ], colours: [["White", "#ffffff"]], spec: { printMethod: "sublimation", printWMm: 200, printHMm: 85, bleedMm: 3, safeZoneMm: 5, mirror: true, underbaseMode: "none" }, areas: ["wrap"] },
    { slug: "posters", name: "Posters", category: "prints", hsn: "4911", gstRateBp: 1200, sort: 4, styles: [
      { slug: "matte", name: "Matte", defaultPrice: 34900, defaultMrp: 44900, productionCost: 9000, weightG: 150, sizes: ["A4", "A3"], surcharges: { A3: 10000 } },
    ], colours: [["White", "#ffffff"]], spec: { printMethod: "paper", printWMm: 297, printHMm: 420, bleedMm: 3, safeZoneMm: 5, underbaseMode: "none" }, areas: ["front"] },
    // Framed art prints: style = frame kind, colour = frame finish, size = print size. The art is printed on paper
    // (no bleed: the frame lip covers the edge) and the partner frames it. Box = the glass opening on the mockup.
    { slug: "framed-prints", name: "Framed Prints", category: "prints", hsn: "4911", gstRateBp: 1200, sort: 5, styles: [
      { slug: "classic-frame", name: "Classic Frame", defaultPrice: 149900, defaultMrp: 199900, productionCost: 65000, weightG: 900, sizes: ["A4", "A3", "A2"], surcharges: { A3: 50000, A2: 120000 }, sizeChart: { A4: { finished: "25 × 33 cm", print: "21 × 29.7 cm" }, A3: { finished: "33 × 45 cm", print: "29.7 × 42 cm" }, A2: { finished: "47 × 64 cm", print: "42 × 59.4 cm" } } },
      { slug: "frame-with-mount", name: "Frame with Mount", defaultPrice: 179900, defaultMrp: 239900, productionCost: 80000, weightG: 1000, sizes: ["A4", "A3", "A2"], surcharges: { A3: 60000, A2: 140000 }, sizeChart: { A4: { finished: "30 × 40 cm", print: "21 × 29.7 cm" }, A3: { finished: "40 × 50 cm", print: "29.7 × 42 cm" }, A2: { finished: "50 × 70 cm", print: "42 × 59.4 cm" } } },
    ], colours: [["Black", "#1c1c1c"], ["White", "#f5f3ee"], ["Natural Oak", "#b48a5a"]], spec: { printMethod: "paper", printWMm: 297, printHMm: 420, bleedMm: 0, safeZoneMm: 8, underbaseMode: "none" }, areas: ["front"], box: { x: 0.14, y: 0.11, w: 0.72, h: 0.78 } },
  ],
};

const run = async () => {
  const demo = process.argv.includes("--demo");
  const only = (process.argv.find((a) => a.startsWith("--only=")) || "").slice(7) || null;
  await createDatabaseIfMissing(process.env.DATABASE_NAME);
  const sequelize = initializeDBConnection(process.env.DATABASE_NAME);
  await syncModels(sequelize);

  const roles = {};
  for (const role of [...ROLES, { roleCode: "SUPER_ADMIN", roleName: "Super Admin" }, { roleCode: "ADMIN", roleName: "Admin" }]) {
    const [row] = await Role(sequelize).findOrCreate({ where: { roleCode: role.roleCode }, defaults: role });
    roles[role.roleCode] = row;
  }

  const grant = async (menuId, roleCode, code) => {
    if (!roles[roleCode]) return;
    await MenuRoleAssociation(sequelize).findOrCreate({ where: { menuId, roleId: roles[roleCode].id, isRemoved: false }, defaults: { ...flags(code), isActive: true } });
  };
  const upsertMenu = async ({ children, access, parentRoute, ...menu }, parentId) => {
    if (parentRoute) parentId = (await Menu(sequelize).findOne({ where: { route: parentRoute, isRemoved: false } }))?.id || null;
    const [row] = await Menu(sequelize).findOrCreate({ where: { route: menu.route, isRemoved: false }, defaults: { ...menu, parentId: parentId || null } });
    await grant(row.id, "SUPER_ADMIN", RWD);
    const owners = parentRoute === "/admin-config" ? ["STORE_OWNER"] : FULL_ROLES;
    for (const code of owners) await grant(row.id, code, RWD);
    for (const [code, level] of Object.entries(access || {})) await grant(row.id, code, level);
    if (children) {
      const childRoles = new Set(children.flatMap((c) => Object.keys(c.access || {})));
      for (const code of [...childRoles]) await grant(row.id, code, R); // parent group visible to roles that have a child
      for (const child of children) await upsertMenu(child, row.id);
    }
    return row;
  };
  for (const menu of MENUS) await upsertMenu(menu);
  // Everyone sees Home.
  const home = await Menu(sequelize).findOne({ where: { route: "/home", isRemoved: false } });
  if (home) for (const { roleCode } of ROLES) await grant(home.id, roleCode, R);
  // The Admin Config group must be readable for the owner to reach Settings and Audit Log.
  const adminConfig = await Menu(sequelize).findOne({ where: { route: "/admin-config", isRemoved: false } });
  if (adminConfig) await grant(adminConfig.id, "STORE_OWNER", R);
  console.log(`Roles: ${Object.keys(roles).join(", ")}. Menus seeded.`);

  if (demo) {
    const m = pod(sequelize);
    const [partner] = await m.PrintPartner.findOrCreate({ where: { name: DEMO.partner.name }, defaults: DEMO.partner });
    for (const t of DEMO.types) {
      if (only && t.slug !== only) continue;
      const { styles, colours, spec, areas, box, ...typeValues } = t;
      const [type] = await m.ProductType.findOrCreate({ where: { slug: t.slug }, defaults: typeValues });
      for (const s of styles) {
        const { sizes, surcharges = {}, ...styleValues } = s;
        const [style] = await m.ProductStyle.findOrCreate({ where: { productTypeId: type.id, slug: s.slug }, defaults: { ...styleValues, productTypeId: type.id } });
        if (!style.sizeChart && styleValues.sizeChart) await style.update({ sizeChart: styleValues.sizeChart }); // fill, never overwrite
        for (const [index, [name, hex]] of colours.entries()) {
          const [colour] = await m.StyleColour.findOrCreate({ where: { styleId: style.id, name }, defaults: { hex, sort: index } });
          for (const size of sizes) {
            const skuCode = `${type.slug}-${style.slug}-${name}-${size}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-");
            await m.Sku.findOrCreate({ where: { styleId: style.id, colourId: colour.id, size }, defaults: { skuCode, sizeSurcharge: surcharges[size] || 0 } });
          }
        }
        await m.PrintSpec.findOrCreate({ where: { styleId: style.id, version: 1 }, defaults: { ...spec, isCurrent: true } });
        for (const view of areas) await m.PrintArea.findOrCreate({ where: { styleId: style.id, view }, defaults: { defaultBox: box || (view === "wrap" ? { x: 0.05, y: 0.2, w: 0.9, h: 0.6 } : { x: 0.3, y: 0.25, w: 0.4, h: 0.45 }) } });
      }
    }
    console.log(`Demo catalog seeded (partner: ${partner.name}). Prices and GST are placeholders (doc 08 Q5, Q10).`);
  }
  await sequelize.close();
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
