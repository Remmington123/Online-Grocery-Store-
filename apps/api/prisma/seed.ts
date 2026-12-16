/**
 * Seeds reference data: roles, Zimbabwe's cities (Harare live, the rest switched off), Harare
 * delivery zones, starter zones for Bulawayo, fee rules, an FX rate and the
 * first admin. Safe to run repeatedly. Demo staff accounts are created only outside production.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { normaliseZwPhone, ROLES, type Role } from "@groceryy/shared";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/auth/passwords";
import { ZIM_PLACES } from "./zim-places";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const ZONES = [
  { name: "Zone A", suburbs: ["Avondale", "Belgravia", "Milton Park", "Eastlea", "Alexandra Park", "CBD"] },
  { name: "Zone B", suburbs: ["Borrowdale", "Mount Pleasant", "Highlands", "Marlborough", "Mabelreign", "Greendale", "Belvedere", "Hatfield", "Msasa", "Chisipite"] },
  { name: "Zone C", suburbs: ["Glen Lorne", "Greystone Park", "Mandara", "Waterfalls", "Borrowdale Brooke", "Ruwa", "Westgate"] },
];

/**
 * Cities Groceryy can grow into. Only Harare starts live; an admin switches each other city on
 * (Admin, then Cities) once it has zones, delivery fees and local shoppers and drivers.
 */
const CITIES = Object.keys(ZIM_PLACES);

/** Starter zones so Bulawayo can be switched on quickly. Edit them before launch. */
const BULAWAYO_ZONES = [
  { name: "Zone A", fee: 300, suburbs: ["CBD", "Suburbs", "Kumalo", "North End", "Parklands", "Hillside", "Malindela", "Barham Green"] },
  { name: "Zone B", fee: 500, suburbs: ["Burnside", "Famona", "Morningside", "Bradfield", "Killarney", "Paddonhurst", "Sauerstown", "Romney Park", "Lobengula", "Nkulumane"] },
];

async function main() {
  for (const code of ROLES) await prisma.role.upsert({ where: { code }, create: { code }, update: {} });

  for (const [i, name] of CITIES.entries()) {
    const suburbs = ZIM_PLACES[name];
    await prisma.city.upsert({ where: { name }, create: { name, active: name === "Harare", sortOrder: i + 1, suburbs }, update: {} });
    // Fill in suburb suggestions once; after that admins own the list.
    await prisma.city.updateMany({ where: { name, suburbs: { isEmpty: true } }, data: { suburbs } });
  }

  const zoneIds: Record<string, string> = {};
  for (const z of ZONES) {
    const zone = await prisma.zone.upsert({
      where: { city_name: { city: "Harare", name: z.name } },
      create: { name: z.name, city: "Harare", suburbs: z.suburbs },
      update: {},
    });
    zoneIds[z.name] = zone.id;
  }

  if ((await prisma.feeRule.count()) === 0) {
    const rule = (r: Record<string, unknown>) => ({ service: "ALL", zoneId: null, minMinor: null, maxMinor: null, currency: "USD", active: true, ...r }) as never;
    await prisma.feeRule.createMany({
      data: [
        rule({ feeType: "SERVICE", calc: "PERCENT_MIN", value: 800, minMinor: 100 }), // 8%, min $1
        rule({ feeType: "SHOPPING", service: "ANYWHERE", calc: "PERCENT_MIN", value: 1000, minMinor: 300 }), // 10%, min $3
        rule({ feeType: "BUFFER", service: "ANYWHERE", calc: "PERCENT", value: 1500 }), // 15% held
        rule({ feeType: "COMMISSION", service: "ONLINE", calc: "PERCENT", value: 1000 }), // 10% of store sales
        rule({ feeType: "PRIORITY", calc: "FLAT", value: 300 }), // $3
        rule({ feeType: "MIN_ORDER", calc: "FLAT", value: 1000 }), // $10
        rule({ feeType: "DELIVERY", zoneId: zoneIds["Zone A"], calc: "FLAT", value: 300 }),
        rule({ feeType: "DELIVERY", zoneId: zoneIds["Zone B"], calc: "FLAT", value: 500 }),
        rule({ feeType: "DELIVERY", zoneId: zoneIds["Zone C"], calc: "FLAT", value: 700 }),
      ],
    });
  }

  if ((await prisma.zone.count({ where: { city: "Bulawayo" } })) === 0) {
    for (const z of BULAWAYO_ZONES) {
      const zone = await prisma.zone.create({ data: { name: z.name, city: "Bulawayo", suburbs: z.suburbs } });
      await prisma.feeRule.create({
        data: { feeType: "DELIVERY", service: "ALL", zoneId: zone.id, calc: "FLAT", value: z.fee, currency: "USD", active: true },
      });
    }
  }

  if ((await prisma.fxRate.count()) === 0) {
    // Placeholder only: an admin must set the real rate before ZWG is offered to customers.
    await prisma.fxRate.create({ data: { rate: "26.500000" } });
  }

  const phone = normaliseZwPhone(process.env.SEED_ADMIN_PHONE ?? "");
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!phone || !password) throw new Error("Set SEED_ADMIN_PHONE and SEED_ADMIN_PASSWORD in apps/api/.env");
  const admin = await upsertUser(process.env.SEED_ADMIN_NAME ?? "Groceryy Admin", phone, password, ["admin", "customer"]);
  console.log(`Admin ready: ${admin.phone}`);

  if (process.env.NODE_ENV !== "production") {
    const demoPassword = "demo-pass-123";
    const demo: [string, string, Role[]][] = [
      ["Demo Customer", "0770000010", ["customer"]],
      ["Demo Merchant", "0770000011", ["merchant"]],
      ["Demo Shopper", "0770000012", ["shopper"]],
      ["Demo Driver", "0770000013", ["driver"]],
      ["Demo Shopper-Driver", "0770000014", ["shopper", "driver"]],
      ["Demo Support", "0770000015", ["support"]],
    ];
    for (const [name, p, roles] of demo) {
      const u = await upsertUser(name, normaliseZwPhone(p)!, demoPassword, roles);
      if (roles.includes("shopper")) await prisma.staffProfile.updateMany({ where: { userId: u.id, maxFloatMinor: 0 }, data: { maxFloatMinor: DEMO_FLOAT_CAP } });
      // Demo staff work in Harare (home zone = the demo customer's zone), so city-aware suggestions work.
      if (roles.includes("shopper") || roles.includes("driver")) {
        const home = await prisma.zone.findFirst({ where: { city: "Harare", suburbs: { has: "Borrowdale" } } });
        await prisma.staffProfile.updateMany({ where: { userId: u.id, homeZoneId: null }, data: { homeZoneId: home?.id ?? null } });
      }
    }
    console.log(`Demo accounts 0770000010-15 ready (password: ${demoPassword}) — development only`);
    await seedDemoStore();
    await seedDemoStores();
  }
}

/** A registered demo store run by the demo merchant, so Shop Online can be tried end to end. */
async function seedDemoStore() {
  if (await prisma.store.count({ where: { slug: "demo-fresh-mart" } })) return;
  const zone = await prisma.zone.findFirst({ where: { suburbs: { has: "Borrowdale" } } });
  const merchant = await prisma.user.findUniqueOrThrow({ where: { phone: normaliseZwPhone("0770000011")! } });
  const store = await prisma.store.create({
    data: {
      name: "Demo Fresh Mart", slug: "demo-fresh-mart", description: "Fresh produce, pantry basics and household goods (demo store).",
      address: "12 Borrowdale Road", suburb: "Borrowdale", zoneId: zone?.id, phone: "+263770000011", hours: "Mon–Sat 8:00–18:00", status: "ACTIVE",
      members: { create: { userId: merchant.id } },
    },
  });
  const p = (category: string, name: string, priceMinor: number, extra: { brand?: string; size?: string; stockQty?: number } = {}) => ({ storeId: store.id, category, name, priceMinor, ...extra });
  await prisma.product.createMany({
    data: [
      p("Fruit & veg", "Tomatoes", 150, { size: "1 kg", stockQty: 40 }),
      p("Fruit & veg", "Bananas", 120, { size: "1 kg", stockQty: 30 }),
      p("Fruit & veg", "Potatoes", 350, { size: "2 kg pocket", stockQty: 20 }),
      p("Dairy & eggs", "Fresh milk", 130, { brand: "Dairibord", size: "1 L", stockQty: 50 }),
      p("Dairy & eggs", "Eggs", 450, { size: "Tray of 30", stockQty: 12 }),
      p("Bakery", "White bread", 100, { size: "Loaf", stockQty: 25 }),
      p("Pantry", "Roller meal", 550, { brand: "Gold Leaf", size: "10 kg", stockQty: 15 }),
      p("Pantry", "Cooking oil", 380, { brand: "Pure Drop", size: "2 L", stockQty: 18 }),
      p("Pantry", "Rice", 290, { brand: "Tastic", size: "2 kg" }),
      p("Pantry", "Sugar", 220, { brand: "Hullets", size: "2 kg" }),
      p("Drinks", "Mazoe orange crush", 400, { size: "2 L" }),
      p("Household", "Dishwashing liquid", 180, { brand: "Sunlight", size: "750 ml" }),
    ],
  });
  console.log("Demo store ready: /shop/demo-fresh-mart");
}

type DemoProduct = [category: string, name: string, priceMinor: number, brand?: string, size?: string, stockQty?: number];
/** More demo stores (made-up names) so browsing and search have something to show. Development only. */
const DEMO_STORES: { name: string; city: string; suburb: string; address: string; description: string; hours: string; merchant?: boolean; products: DemoProduct[] }[] = [
  {
    name: "Avondale Butchery & Deli", city: "Harare", suburb: "Avondale", address: "5 King George Road", hours: "Mon–Sat 7:30–18:00", merchant: true,
    description: "Fresh meat, chicken, boerewors and deli goods (demo store).",
    products: [
      ["Meat & fish", "Beef stewing steak", 750, undefined, "1 kg", 30], ["Meat & fish", "Whole chicken", 650, "Irvine's", "1.5 kg", 25],
      ["Meat & fish", "Boerewors", 800, undefined, "1 kg", 20], ["Meat & fish", "Pork chops", 700, undefined, "1 kg", 15],
      ["Meat & fish", "Kapenta", 300, undefined, "500 g", 40], ["Dairy & eggs", "Cheddar cheese", 550, "Dairibord", "500 g", 12],
      ["Bakery", "Brown bread", 110, undefined, "Loaf", 20],
    ],
  },
  {
    name: "Mbare Fresh Produce", city: "Harare", suburb: "CBD", address: "Stand 14, Harare Street", hours: "Daily 6:00–17:00",
    description: "Farm-fresh fruit and vegetables at market prices (demo store).",
    products: [
      ["Fruit & veg", "Tomatoes", 120, undefined, "1 kg", 80], ["Fruit & veg", "Onions", 130, undefined, "1 kg", 60],
      ["Fruit & veg", "Covo (rape)", 50, undefined, "Bundle", 100], ["Fruit & veg", "Oranges", 200, undefined, "Pocket", 30],
      ["Fruit & veg", "Avocados", 100, undefined, "4 pack", 40], ["Fruit & veg", "Sweet potatoes", 250, undefined, "2 kg", 25],
      ["Fruit & veg", "Butternut", 150, undefined, "Each", 35], ["Fruit & veg", "Green mealies", 100, undefined, "4 cobs", 50],
    ],
  },
  {
    name: "Highlands Bakery", city: "Harare", suburb: "Highlands", address: "88 Enterprise Road", hours: "Mon–Sun 7:00–17:00",
    description: "Bread, cakes and pastries baked every morning (demo store).",
    products: [
      ["Bakery", "White bread", 100, undefined, "Loaf", 40], ["Bakery", "Brown bread", 110, undefined, "Loaf", 30],
      ["Bakery", "Buns", 150, undefined, "6 pack", 25], ["Bakery", "Chocolate cake", 1200, undefined, "Whole", 5],
      ["Bakery", "Scones", 250, undefined, "6 pack", 15], ["Drinks", "Fresh orange juice", 350, undefined, "1 L", 12],
    ],
  },
  {
    name: "Eastlea Wholesale", city: "Harare", suburb: "Eastlea", address: "21 Samora Machel Avenue East", hours: "Mon–Sat 8:00–17:30",
    description: "Bulk groceries and household goods at wholesale prices (demo store).",
    products: [
      ["Pantry", "Roller meal", 1000, "Gold Leaf", "20 kg"], ["Pantry", "Cooking oil", 900, "Pure Drop", "5 L"],
      ["Pantry", "Rice", 650, "Tastic", "5 kg"], ["Pantry", "Sugar", 500, "Hullets", "5 kg"],
      ["Pantry", "Flour", 450, "Pie", "5 kg"], ["Household", "Washing powder", 700, "Surf", "2 kg"],
      ["Household", "Toilet paper", 400, undefined, "9 rolls"], ["Drinks", "Mazoe orange crush", 400, undefined, "2 L"],
    ],
  },
  {
    name: "Greendale Corner Shop", city: "Harare", suburb: "Greendale", address: "3 Arcturus Road", hours: "Daily 7:00–20:00",
    description: "Everyday essentials close to home, open late (demo store).",
    products: [
      ["Dairy & eggs", "Fresh milk", 130, "Dairibord", "1 L", 30], ["Dairy & eggs", "Eggs", 250, undefined, "Half dozen", 20],
      ["Bakery", "White bread", 100, undefined, "Loaf", 20], ["Drinks", "Coca-Cola", 100, undefined, "500 ml", 48],
      ["Other", "Maputi", 50, undefined, "Packet", 60], ["Personal care", "Bath soap", 80, "Lifebuoy", "Bar", 40],
    ],
  },
  {
    name: "Famona Family Grocer", city: "Bulawayo", suburb: "Famona", address: "10 Leander Avenue", hours: "Mon–Sat 8:00–18:00",
    description: "Groceries for the whole family in Famona (demo store).",
    products: [
      ["Pantry", "Roller meal", 550, "Gold Leaf", "10 kg"], ["Fruit & veg", "Tomatoes", 140, undefined, "1 kg"],
      ["Dairy & eggs", "Fresh milk", 130, "Dairibord", "1 L"], ["Bakery", "White bread", 100, undefined, "Loaf"],
    ],
  },
  {
    name: "Hillside Fresh Market", city: "Bulawayo", suburb: "Hillside", address: "4 Cecil Avenue", hours: "Daily 7:00–18:00",
    description: "Fresh fruit, vegetables and meat in Hillside (demo store).",
    products: [
      ["Fruit & veg", "Onions", 130, undefined, "1 kg"], ["Meat & fish", "Whole chicken", 650, undefined, "1.5 kg"],
      ["Fruit & veg", "Bananas", 120, undefined, "1 kg"],
    ],
  },
];

async function seedDemoStores() {
  const merchant = await prisma.user.findUniqueOrThrow({ where: { phone: normaliseZwPhone("0770000011")! } });
  for (const d of DEMO_STORES) {
    const slug = d.name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    if (await prisma.store.count({ where: { slug } })) continue;
    const zones = await prisma.zone.findMany({ where: { city: d.city } });
    const zone = zones.find((z) => z.suburbs.includes(d.suburb));
    const store = await prisma.store.create({
      data: {
        name: d.name, slug, description: d.description, address: d.address, suburb: d.suburb, city: d.city, zoneId: zone?.id,
        hours: d.hours, status: "ACTIVE", ...(d.merchant ? { members: { create: { userId: merchant.id } } } : {}),
      },
    });
    await prisma.product.createMany({
      data: d.products.map(([category, name, priceMinor, brand, size, stockQty]) => ({ storeId: store.id, category, name, priceMinor, brand, size, stockQty })),
    });
  }
  console.log(`Demo stores ready (${DEMO_STORES.length + 1} in total)`);
}

/** Demo shoppers may carry up to $200 of company money at once. Real staff start at 0 until an admin sets a limit. */
const DEMO_FLOAT_CAP = 200_00;

async function upsertUser(name: string, phone: string, password: string, roles: Role[]) {
  const user = await prisma.user.upsert({
    where: { phone },
    create: { name, phone, passwordHash: await hashPassword(password) },
    update: {},
  });
  for (const code of roles) {
    const role = await prisma.role.findUniqueOrThrow({ where: { code } });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      create: { userId: user.id, roleId: role.id },
      update: { active: true },
    });
  }
  if (roles.includes("customer")) await prisma.customerProfile.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
  if (roles.includes("shopper") || roles.includes("driver")) {
    await prisma.staffProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, canShop: roles.includes("shopper"), canDrive: roles.includes("driver"), maxFloatMinor: DEMO_FLOAT_CAP },
      update: {},
    });
  }
  return user;
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
