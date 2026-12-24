import { connectDB, disconnectDB } from "../src/config/db.js"
import { syncAllIndexes } from "../src/modules/index.js"
import { CategoryModel } from "../src/modules/categories/category.model.js"
import { ListingModel } from "../src/modules/listings/listing.model.js"
import { UserModel } from "../src/modules/users/user.model.js"

const CATEGORIES = [
  {
    name: "Phones & Tablets",
    slug: "phones-and-tablets",
    description: "Pre-owned smartphones, iPads, and Android tablets checked by sellers.",
    image: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1000&q=80",
  },
  {
    name: "Laptops & Computers",
    slug: "laptops-and-computers",
    description: "Ultrabooks, business laptops, mechanical keyboards, and monitors.",
    image: "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=1000&q=80",
  },
  {
    name: "Cameras & Audio",
    slug: "cameras-and-audio",
    description: "Mirrorless cameras, wireless headphones, and portable speakers.",
    image: "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1000&q=80",
  },
  {
    name: "Bicycles & Mobility",
    slug: "bicycles-and-mobility",
    description: "Commuter bicycles, helmets, and urban riding gear.",
    image: "https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=1000&q=80",
  },
  {
    name: "Home & Furniture",
    slug: "home-and-furniture",
    description: "Ergonomic chairs, wooden study desks, and minimalist home pieces.",
    image: "https://images.unsplash.com/photo-1592078615290-033ee584e267?auto=format&fit=crop&w=1000&q=80",
  },
  {
    name: "Gaming & Watches",
    slug: "gaming-and-watches",
    description: "Consoles, controllers, smartwatches, and everyday tech accessories.",
    image: "https://images.unsplash.com/photo-1606813907291-d86efa9b94db?auto=format&fit=crop&w=1000&q=80",
  },
] as const

const LISTINGS = [
  {
    title: "iPhone 13 (128GB, Midnight) — Clean & Unlocked",
    slug: "iphone-13-128gb-midnight",
    categorySlug: "phones-and-tablets",
    price: 54000,
    condition: "like-new" as const,
    location: "Dhanmondi, Dhaka",
    isFeatured: true,
    views: 184,
    images: [
      "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Gently used iPhone 13 128GB in Midnight with 89% battery health. True Tone, Face ID, and cameras work flawlessly. Comes with original box and braided charging cable.",
  },
  {
    title: "Google Pixel 7a (8GB/128GB) — Charcoal",
    slug: "google-pixel-7a-charcoal",
    categorySlug: "phones-and-tablets",
    price: 28500,
    condition: "like-new" as const,
    location: "Mirpur, Dhaka",
    isFeatured: false,
    views: 96,
    images: [
      "https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Compact flagship camera phone in excellent shape. Kept inside a Spigen case with tempered glass since day one. Includes original box and 20W adapter.",
  },
  {
    title: "Apple iPad Air (4th Gen, 64GB Wi-Fi) — Space Gray",
    slug: "ipad-air-4th-gen-64gb",
    categorySlug: "phones-and-tablets",
    price: 41000,
    condition: "refurbished" as const,
    location: "Sylhet",
    isFeatured: false,
    views: 74,
    images: [
      "https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Professionally inspected iPad Air 4th Gen with crisp 10.9-inch Liquid Retina display and Touch ID. Ideal for students, note-taking, and media streaming.",
  },
  {
    title: "MacBook Air M1 (8GB RAM, 256GB SSD) — Silver",
    slug: "macbook-air-m1-256gb-silver",
    categorySlug: "laptops-and-computers",
    price: 78000,
    condition: "like-new" as const,
    location: "Banani, Dhaka",
    isFeatured: true,
    views: 263,
    images: [
      "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Fast and silent Apple M1 MacBook Air with 92% battery health and zero screen defects. Perfect for coding, design, and university coursework. Original 30W charger included.",
  },
  {
    title: "Lenovo ThinkPad T14 (Core i5, 16GB/512GB SSD)",
    slug: "lenovo-thinkpad-t14-i5-16gb",
    categorySlug: "laptops-and-computers",
    price: 46500,
    condition: "refurbished" as const,
    location: "Chattogram",
    isFeatured: false,
    views: 112,
    images: [
      "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Reliable enterprise-grade ThinkPad with famous tactile keyboard, matte Full HD display, and fresh thermal paste. Ready for software development and office workloads.",
  },
  {
    title: "Keychron K2 Wireless Mechanical Keyboard (Brown Switches)",
    slug: "keychron-k2-wireless-mechanical-keyboard",
    categorySlug: "laptops-and-computers",
    price: 6200,
    condition: "used" as const,
    location: "Uttara, Dhaka",
    isFeatured: false,
    views: 68,
    images: [
      "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "75% compact Bluetooth mechanical keyboard compatible with Mac and Windows. Tactile Gateron Brown switches, white backlight, and USB-C cable included.",
  },
  {
    title: "Canon Mirrorless Camera Body with 15-45mm Kit Lens",
    slug: "canon-mirrorless-camera-15-45mm",
    categorySlug: "cameras-and-audio",
    price: 49500,
    condition: "used" as const,
    location: "Dhaka",
    isFeatured: true,
    views: 147,
    images: [
      "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Clean shutter count under 6,500 shots. Sensor is spotless with zero fungus on the kit lens. Includes camera strap, two batteries, and original charger.",
  },
  {
    title: "Sony WH-1000XM4 Noise-Cancelling Headphones",
    slug: "sony-wh-1000xm4-headphones",
    categorySlug: "cameras-and-audio",
    price: 18500,
    condition: "like-new" as const,
    location: "Rajshahi",
    isFeatured: false,
    views: 129,
    images: [
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Industry-leading active noise cancellation and rich sound quality. Ear cushions look fresh and battery lasts nearly 28 hours. Hard travel case included.",
  },
  {
    title: "JBL Portable Bluetooth Speaker — Waterproof IP67",
    slug: "jbl-portable-bluetooth-speaker",
    categorySlug: "cameras-and-audio",
    price: 7800,
    condition: "new" as const,
    location: "Khulna",
    isFeatured: false,
    views: 52,
    images: [
      "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Brand new sealed box received as a gift and never opened. Punchy bass, 12-hour playtime, and dust/water resistance for outdoor trips.",
  },
  {
    title: "Matte Urban Commuter Bicycle (21-Speed, Alloy Frame)",
    slug: "matte-urban-commuter-bicycle-21-speed",
    categorySlug: "bicycles-and-mobility",
    price: 14500,
    condition: "used" as const,
    location: "Dhanmondi, Dhaka",
    isFeatured: true,
    views: 161,
    images: [
      "https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Lightweight aluminum commuter bike with freshly tuned Shimano gears and responsive disc brakes. Smooth ride for Dhaka streets; includes bell and rear light.",
  },
  {
    title: "Minimalist Solid Wood Study & Work Desk (120cm)",
    slug: "minimalist-solid-wood-study-desk-120cm",
    categorySlug: "home-and-furniture",
    price: 9500,
    condition: "like-new" as const,
    location: "Uttara, Dhaka",
    isFeatured: false,
    views: 83,
    images: [
      "https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Sturdy 120x60cm natural finish desk with matte black powder-coated steel legs. Easily holds dual monitors and accessories with zero wobble.",
  },
  {
    title: "Scandinavian Accent Dining / Desk Chair — Mint Finish",
    slug: "scandinavian-accent-chair",
    categorySlug: "home-and-furniture",
    price: 4200,
    condition: "used" as const,
    location: "Chattogram",
    isFeatured: false,
    views: 49,
    images: [
      "https://images.unsplash.com/photo-1592078615290-033ee584e267?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Comfortable molded seat chair with solid beechwood legs. Great match for a modern bedroom desk or dining nook. Pickup preferred.",
  },
  {
    title: "PlayStation 5 Console (Disc Edition, 1 Controller)",
    slug: "playstation-5-disc-edition",
    categorySlug: "gaming-and-watches",
    price: 58000,
    condition: "like-new" as const,
    location: "Banani, Dhaka",
    isFeatured: false,
    views: 215,
    images: [
      "https://images.unsplash.com/photo-1606813907291-d86efa9b94db?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Bought 8 months ago and lightly played on weekends. Runs quiet and cool with DualSense controller, HDMI 2.1 cable, stand, and power cord included.",
  },
  {
    title: "Classic Minimalist Smartwatch with Extra Strap",
    slug: "classic-minimalist-smartwatch",
    categorySlug: "gaming-and-watches",
    price: 5500,
    condition: "used" as const,
    location: "Sylhet",
    isFeatured: false,
    views: 64,
    images: [
      "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1000&q=80",
    ],
    description:
      "Sleek everyday watch with heart-rate tracking, step counter, and week-long battery life. Includes magnetic charger and spare silicone strap.",
  },
]

async function run() {
  await connectDB()
  await syncAllIndexes()

  const seller = await UserModel.findOne({ email: "seller@amerbazar.test" }).lean()
  const admin = await UserModel.findOne({ email: "admin@amerbazar.test" }).lean()

  if (!seller) {
    throw new Error("seller@amerbazar.test not found. Create the seller account first.")
  }

  const categoryIdBySlug = new Map<string, string>()
  for (const cat of CATEGORIES) {
    const doc = await CategoryModel.findOneAndUpdate(
      { slug: cat.slug },
      {
        $set: {
          name: cat.name,
          description: cat.description,
          image: cat.image,
          isActive: true,
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    )
      .lean()
      .exec()
    categoryIdBySlug.set(cat.slug, String(doc!._id))
  }
  console.log(`✓ Synced ${CATEGORIES.length} active categories`)

  let inserted = 0
  for (const item of LISTINGS) {
    const categoryId = categoryIdBySlug.get(item.categorySlug)!
    await ListingModel.findOneAndUpdate(
      { slug: item.slug },
      {
        $setOnInsert: {
          title: item.title,
          slug: item.slug,
          description: item.description,
          images: item.images,
          price: item.price,
          currency: "BDT",
          categoryId,
          condition: item.condition,
          location: item.location,
          sellerId: seller._id,
          status: "active",
          rejectionReason: "",
          isFeatured: item.isFeatured,
          views: item.views,
          ratingAverage: 0,
          ratingCount: 0,
          approvedAt: new Date(),
          approvedBy: admin?._id ?? null,
          reservation: null,
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    ).exec()
    inserted += 1
  }

  const [catCount, activeCount, featuredCount] = await Promise.all([
    CategoryModel.countDocuments({ isActive: true }),
    ListingModel.countDocuments({ status: "active" }),
    ListingModel.countDocuments({ status: "active", isFeatured: true }),
  ])

  console.log(
    `✓ Processed ${inserted} listings — DB now has ${catCount} categories, ${activeCount} active listings (${featuredCount} featured).`
  )
  await disconnectDB()
}

run().catch((err) => {
  console.error("Catalog seed failed:", err)
  process.exit(1)
})
