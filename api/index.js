// vercel/entry.js
import mongoose4 from "mongoose";
import MongoStore from "connect-mongo";

// packages/server/src/db/database.ts
import "dotenv/config";
import mongoose from "mongoose";
var connection;
async function connectDB() {
  const url = process.env.MONGO_URI || process.env.MONGODB_URL;
  if (!url) {
    throw new Error("Set MONGO_URI or MONGODB_URL in .env");
  }
  if (mongoose.connection.readyState === 1) return mongoose;
  if (!connection) {
    connection = mongoose.connect(url, {
      serverSelectionTimeoutMS: 1e4
    });
  }
  try {
    await connection;
    console.log("Connected to MongoDB");
    return mongoose;
  } catch (error) {
    connection = void 0;
    throw error;
  }
}

// packages/server/src/models/userSchema.ts
import mongoose2, { Schema } from "mongoose";
var userSchema = new Schema(
  {
    username: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: 254
    },
    emailVerified: { type: Boolean, default: false },
    // Set for accounts that signed in with Google.
    googleId: { type: String, unique: true, sparse: true },
    password: {
      type: String,
      // Google-only accounts have no password.
      required: function() {
        return !this.googleId;
      },
      select: false,
      // Routes hash passwords before saving; reject accidental plaintext writes.
      match: /^\$2[ab]\$12\$[./A-Za-z0-9]{53}$/
    },
    passwordResetHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    favorites: { type: [String], default: [] },
    bio: { type: String, default: "", trim: true, maxlength: 500 },
    settings: {
      preferredFilters: {
        type: [
          {
            name: { type: String, maxlength: 60 },
            type: { type: String, maxlength: 60 }
          }
        ],
        default: []
      },
      notifications: {
        dailySuggestions: { type: Boolean, default: true },
        groceryItems: { type: Boolean, default: true },
        weeklySummary: { type: Boolean, default: false },
        marketing: { type: Boolean, default: false }
      }
    },
    generatedRecipes: {
      type: [
        {
          recipeId: {
            type: Schema.Types.ObjectId,
            ref: "Recipe",
            required: true
          },
          recipeName: { type: String, required: true },
          image: { type: String, default: "" },
          generatedAt: { type: Date, default: Date.now }
        }
      ],
      default: []
    },
    recipeProgress: {
      type: [
        {
          recipeId: { type: Schema.Types.ObjectId, ref: "Recipe" },
          recipeName: { type: String, required: true },
          status: {
            type: String,
            enum: ["in-progress", "completed"],
            required: true
          },
          startedAt: { type: Date, default: Date.now },
          completedAt: { type: Date }
        }
      ],
      default: []
    }
  },
  {
    collection: "users",
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.password;
        return ret;
      }
    }
  }
);
var userSchema_default = mongoose2.models.User || mongoose2.model("User", userSchema);

// packages/server/src/models/recipeSchema.ts
import mongoose3, { Schema as Schema2 } from "mongoose";
var reviewSchema = new Schema2(
  {
    userId: {
      type: Schema2.Types.ObjectId,
      ref: "User",
      required: true
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: Number.isInteger,
        message: "Rating must be a whole number."
      }
    },
    note: {
      type: String,
      trim: true,
      maxlength: 2e3,
      default: ""
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);
var recipeSchema = new Schema2(
  {
    createdBy: {
      type: Schema2.Types.ObjectId,
      ref: "User",
      required: false
    },
    Image: {
      type: String,
      required: true,
      trim: true
    },
    Name: {
      type: String,
      required: true,
      trim: true
    },
    Ingredients: {
      type: [String],
      required: true,
      trim: true
    },
    Instructions: {
      type: [String],
      required: true,
      trim: true
    },
    Filters: {
      type: [{ name: String, type: { type: String } }],
      required: true
    },
    Reviews: {
      type: [reviewSchema],
      default: []
    }
  },
  { collection: "recipes", optimisticConcurrency: true }
);
var recipeSchema_default = mongoose3.models.Recipe || mongoose3.model("Recipe", recipeSchema);

// packages/server/src/config/serverSetup.js
import express from "express";
import session from "express-session";
import { rateLimit } from "express-rate-limit";
import { fileURLToPath } from "node:url";
var publicDirectory = fileURLToPath(
  new URL("../../../client/dist/", import.meta.url)
);
var cookieName = "recipeme.sid";
var cookieOptions = { httpOnly: true, sameSite: "strict", path: "/" };
function configureServer({
  sessionStore,
  sessionSecret,
  appOrigin,
  production = false
}) {
  if (!sessionSecret || Buffer.byteLength(sessionSecret) < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 bytes.");
  }
  const origin = new URL(appOrigin).origin;
  if (production && !origin.startsWith("https://")) {
    throw new Error("Production APP_ORIGIN must use HTTPS.");
  }
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: blob:; connect-src 'self' https://vercel.com https://*.vercel-storage.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    });
    if (production) res.set("Strict-Transport-Security", "max-age=31536000");
    return next();
  });
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.get("origin") !== origin) {
      return res.status(403).json({ error: "Request origin is not allowed." });
    }
    return next();
  });
  const parseJson = express.json({ limit: "8kb" });
  const parseRecipeJson = express.json({ limit: "64kb" });
  app.use((req, res, next) => {
    const parser = req.method === "POST" && req.path === "/api/recipes" ? parseRecipeJson : parseJson;
    parser(req, res, next);
  });
  app.use(
    "/api",
    session({
      name: cookieName,
      secret: sessionSecret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      cookie: {
        ...cookieOptions,
        secure: production,
        maxAge: 1e3 * 60 * 60 * 8
      }
    })
  );
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1e3,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many login attempts. Try again in 15 minutes." }
  });
  const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1e3,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many registration attempts. Try again in an hour." }
  });
  return { app, loginLimiter, registerLimiter };
}
function finishServer(app, { clientDirectory = publicDirectory } = {}) {
  app.use(
    "/api",
    (_req, res) => res.status(404).json({ error: "API route not found." })
  );
  app.use(express.static(clientDirectory));
  app.get(
    [
      "/",
      "/login",
      "/verify-email",
      "/reset-password",
      "/grocery-list",
      "/history",
      "/favorites",
      "/settings"
    ],
    (_req, res) => {
      res.sendFile("index.html", { root: clientDirectory });
    }
  );
  app.use((error, req, res, _next) => {
    if (error.type === "entity.parse.failed")
      return res.status(400).json({ error: "Invalid JSON." });
    if (error.type === "entity.too.large")
      return res.status(413).json({ error: "Request is too large." });
    console.error("Request failed:", error.name);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  });
  return app;
}

// packages/server/src/services/notificationService.js
import { Resend } from "resend";
import nodemailer from "nodemailer";
var gmailTransport;
async function sendWithGmail({ to, subject, text }) {
  gmailTransport ??= nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD
    }
  });
  try {
    return await gmailTransport.sendMail({
      from: `RecipeMe <${process.env.GMAIL_USER}>`,
      to,
      subject,
      text
    });
  } catch (error) {
    const failure = new Error("Email provider rejected the request.");
    failure.name = error.code === "EAUTH" ? "GmailAuthError" : "GmailError";
    throw failure;
  }
}
async function sendNotificationEmail({ to, subject, text }) {
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    return sendWithGmail({ to, subject, text });
  }
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    throw new Error("Email notifications are not configured.");
  }
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: process.env.EMAIL_FROM,
    to,
    subject,
    text
  });
  if (error) {
    const failure = new Error("Email provider rejected the request.");
    const message = String(error.message || "").toLowerCase();
    if (message.includes("testing emails"))
      failure.name = "ResendTestRecipientRestriction";
    else if (message.includes("domain")) failure.name = "ResendDomainError";
    else
      failure.name = /^[a-z_]+$/.test(error.name || "") ? error.name : "EmailProviderError";
    throw failure;
  }
  return data;
}

// packages/server/src/routes/auth.js
import bcrypt2 from "bcrypt";

// packages/server/src/utils/password.js
import bcrypt from "bcrypt";
var BCRYPT_ROUNDS = 12;
function validPassword(password) {
  return typeof password === "string" && [...password].length >= 8 && Buffer.byteLength(password, "utf8") <= 72;
}
async function hashPassword(password) {
  if (!validPassword(password)) {
    throw new Error(
      "Password must have at least 8 characters and at most 72 UTF-8 bytes."
    );
  }
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

// packages/shared/recipeFilters.ts
var FILTER_GROUPS = [
  { type: "cuisine", label: "Cuisine" },
  { type: "region", label: "Region" },
  { type: "protein", label: "Main ingredient" },
  { type: "course", label: "Meal type" },
  { type: "dish_type", label: "Dish type" },
  { type: "diet", label: "Dietary preference" },
  { type: "goal", label: "Dietary goal" },
  { type: "allergen", label: "Contains" },
  { type: "allergen_possible", label: "May contain" },
  { type: "life_stage", label: "Life stage" },
  { type: "taste", label: "Taste" },
  { type: "technique", label: "Cooking method" },
  { type: "appliance", label: "Appliances" },
  { type: "planning", label: "Planning ahead" },
  { type: "theme", label: "Occasion" },
  { type: "season", label: "Season" },
  { type: "store", label: "Where to shop" }
];
var PREGNANCY_FILTER = {
  type: "life_stage",
  name: "Pregnancy"
};
var ALLERGENS = [
  "Milk",
  "Egg",
  "Fish",
  "Crustacean shellfish",
  "Mollusc",
  "Tree nuts",
  "Peanut",
  "Wheat",
  "Gluten",
  "Soy",
  "Sesame",
  "Mustard",
  "Celery",
  "Sulphites",
  "Lupin"
];
var FILTER_VALUES = {
  region: [
    "East Asian",
    "Southeast Asian",
    "South Asian",
    "Central Asian",
    "Middle Eastern",
    "North African",
    "Sub-Saharan African",
    "Mediterranean",
    "Western European",
    "Northern European",
    "Eastern European",
    "North American",
    "Latin American",
    "Caribbean",
    "Oceanian"
  ],
  protein: [
    "Chicken",
    "Beef",
    "Pork",
    "Lamb",
    "Goat",
    "Duck",
    "Other meat",
    "Fish",
    "Shellfish",
    "Seafood",
    // legacy category
    "Egg",
    "Beans/lentils",
    "Tofu/soy",
    "Cheese/dairy",
    "None"
  ],
  course: [
    "Breakfast",
    "Lunch",
    "Dinner main",
    "Starter",
    "Side",
    "Snack",
    "Dessert",
    "Drink",
    "Sauce/condiment",
    "Bread"
  ],
  dish_type: [
    "Soup",
    "Stew",
    "Curry",
    "Salad",
    "Sandwich",
    "Pasta",
    "Pizza",
    // legacy label
    "Rice dish",
    "Noodles",
    "Stir-fry",
    "Grill",
    "Casserole/bake",
    "Pie/tart",
    "Dumpling",
    "Flatbread/bread",
    "Cake",
    "Cookie",
    "Pudding",
    "Sauce/dip",
    "Other"
  ],
  diet: [
    "Vegetarian",
    "Vegan",
    "Pescatarian",
    "Gluten-free",
    "Dairy-free",
    "Egg-free",
    "No pork",
    "No alcohol"
  ],
  // Not in the database yet: needs nutrition data.
  goal: [
    "High-protein",
    "Low-carb",
    "Keto-friendly",
    "Lower-calorie",
    "High-fiber",
    "Lower-sodium"
  ],
  allergen: ALLERGENS,
  allergen_possible: ALLERGENS,
  life_stage: [PREGNANCY_FILTER.name],
  taste: [
    "Sweet",
    "Savory",
    "Spicy",
    "Sour/tangy",
    "Smoky",
    "Rich/creamy",
    "Fresh/light",
    "Umami",
    "Bitter"
  ],
  technique: [
    "Deep-frying",
    "Yeast dough",
    "Pastry",
    "Tempering/custard",
    "Sugar work",
    "Filleting/butchery",
    "Grilling",
    "Fermenting",
    // Legacy cooking methods
    "Baking",
    "Roasting",
    "Frying",
    "Stir-frying",
    "Steaming",
    "Slow cooking"
  ],
  appliance: [
    "Stovetop",
    "Oven",
    "Grill",
    "Blender",
    "Food processor",
    "Electric mixer",
    "Slow cooker",
    "Pressure cooker",
    "Microwave",
    "Air fryer",
    "Deep fryer",
    "Thermometer",
    "Ice cream maker",
    "No-cook"
  ],
  planning: [
    "Overnight step",
    "Needs marinating/chilling/proving",
    "Make-ahead",
    "Freezer-friendly"
  ],
  theme: [
    "Christmas",
    "Easter",
    "Eid",
    "Halloween",
    "Date night",
    "Dinner party",
    "BBQ/cookout",
    "Picnic",
    "Comfort food",
    "Street food",
    "Game day",
    "Kid-friendly flavors"
  ],
  season: ["Spring", "Summer", "Autumn", "Winter", "Any"],
  store: [
    "Any supermarket",
    "International market",
    "Butcher/fishmonger",
    "Specialty"
  ]
};
var key = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
var cuisines = [
  "Afghan",
  "Albanian",
  "Algerian",
  "American",
  "Antiguan",
  "Argentinian",
  "Armenian",
  "Aruban",
  "Australian",
  "Austrian",
  "Azerbaijani",
  "Bahamian",
  "Bangladeshi",
  "Barbadian",
  "Belgian",
  "Bolivian",
  "Botswanan",
  "Brazilian",
  "British",
  "Bulgarian",
  "Cambodian",
  "Canadian",
  "Caymanian",
  "Chilean",
  "Chinese",
  "Colombian",
  "Costa Rican",
  "Croatian",
  "Cuban",
  "Cura\xE7aoan",
  "Cypriot",
  "Czech",
  "Danish",
  "Dominican",
  "Dutch",
  "Ecuadorian",
  "Egyptian",
  "Ethiopian",
  "Filipino",
  "Finnish",
  "French",
  "German",
  "Ghanaian",
  "Greek",
  "Grenadian",
  "Guatemalan",
  "Guyanese",
  "Haitian",
  "Honduran",
  "Hungarian",
  "Indian",
  "Indonesian",
  "Iranian",
  "Irish",
  "Israeli",
  "Italian",
  "Jamaican",
  "Japanese",
  "Kenyan",
  "Korean",
  "Kosovar",
  "Laotian",
  "Lebanese",
  "Malaysian",
  "Maltese",
  "Mexican",
  "Moroccan",
  "Mozambican",
  "New Zealand",
  "Nigerian",
  "Norwegian",
  "Pakistani",
  "Palestinian",
  "Panamanian",
  "Paraguayan",
  "Peruvian",
  "Polish",
  "Portuguese",
  "Puerto Rican",
  "Romanian",
  "Russian",
  "Saint Lucian",
  "Salvadoran",
  "Saudi Arabian",
  "Scottish",
  "Senegalese",
  "Slovakian",
  "South African",
  "Spanish",
  "Sri Lankan",
  "Surinamese",
  "Swedish",
  "Swiss",
  "Syrian",
  "Thai",
  "Trinidadian",
  "Tunisian",
  "Turkish",
  "Ukrainian",
  "Uruguayan",
  "Venezuelan",
  "Vietnamese",
  "Welsh",
  "Yemeni"
];
var cuisineNames = new Map(cuisines.map((name) => [key(name), name]));
for (const [country, name] of [
  ["Argentina", "Argentinian"],
  ["France", "French"],
  ["India", "Indian"],
  ["Netherlands", "Dutch"],
  ["Norway", "Norwegian"],
  ["Slovak", "Slovakian"],
  ["Slovakia", "Slovakian"],
  ["United States", "American"],
  ["Venezuela", "Venezuelan"]
])
  cuisineNames.set(key(country), name);
var valuesByType = new Map(
  Object.entries(FILTER_VALUES).map(([type, names]) => [
    type,
    new Map(names.map((name) => [key(name), name]))
  ])
);
var TYPE_ALIASES = {
  meal: "course",
  dish: "dish_type",
  method: "technique"
};
function alias(type, name, ...aliases) {
  for (const label of aliases) valuesByType.get(type)?.set(key(label), name);
}
alias("course", "Starter", "Starters", "Appetizer", "Appetizers");
alias("course", "Side", "Sides", "Side dish", "Side dishes");
alias("course", "Dessert", "Desserts", "Pudding");
alias("course", "Snack", "Snacks");
alias("life_stage", "Pregnancy", "Pregnant", "Pregnancy friendly");
alias("technique", "Baking", "Baked", "Bake");
alias("technique", "Grilling", "Grilled", "BBQ", "Barbecue");
alias("technique", "Roasting", "Roast", "Roasted");
alias("technique", "Frying", "Fried");
alias("technique", "Deep-frying", "Deep fried", "DeepFry");
alias("technique", "Stir-frying", "Stir fry", "Stir-fried");
alias("technique", "Steaming", "Steamed");
alias("technique", "Slow cooking", "Slow cooked", "Slow cooker");
alias("dish_type", "Soup", "Soups");
alias("dish_type", "Salad", "Salads");
alias("dish_type", "Curry", "Curries");
alias("dish_type", "Stew", "Stews");
alias("dish_type", "Casserole/bake", "Casserole", "Casseroles");
alias("dish_type", "Sandwich", "Sandwiches");
alias("dish_type", "Pie/tart", "Pie", "Pies", "Tart");
alias("dish_type", "Flatbread/bread", "Bread");
alias("dish_type", "Cake", "Cakes");
alias("protein", "Seafood", "Sea food");
var legacyLabels = /* @__PURE__ */ new Map();
function legacy(type, ...names) {
  for (const label of names) {
    const name = valuesByType.get(type)?.get(key(label));
    if (name) legacyLabels.set(key(label), { name, type });
  }
}
legacy("protein", "Beef", "Chicken", "Lamb", "Pork", "Goat", "Fish");
legacy("protein", "Seafood", "Sea food", "Shellfish");
legacyLabels.set(key("Shellfish"), { name: "Seafood", type: "protein" });
legacy("course", "Breakfast", "Starter", "Starters", "Appetizer");
legacy("course", "Appetizers", "Side", "Sides", "Side dish", "Side dishes");
legacy("course", "Dessert", "Desserts", "Pudding", "Snack", "Snacks");
legacy("diet", "Vegetarian", "Vegan");
legacy("life_stage", "Pregnancy", "Pregnant", "Pregnancy friendly");
legacy("technique", "Baking", "Baked", "Bake", "Grilling", "Grilled", "BBQ");
legacy("technique", "Barbecue", "Roasting", "Roast", "Roasted", "Frying");
legacy("technique", "Fried", "Deep fried", "DeepFry", "Stir-frying");
legacy("technique", "Stir fry", "Stir-fried", "Steaming", "Steamed");
legacy("technique", "Slow cooking", "Slow cooked", "Slow cooker");
legacy("dish_type", "Pasta", "Soup", "Soups", "Salad", "Salads", "Curry");
legacy("dish_type", "Curries", "Stew", "Stews", "Casserole", "Casseroles");
legacy("dish_type", "Sandwich", "Sandwiches", "Pizza", "Pie", "Pies");
legacy("dish_type", "Bread", "Cake", "Cakes");
function normalizeRecipeFilters(filters, { includeDiet = true } = {}) {
  if (!Array.isArray(filters)) return [];
  const result = /* @__PURE__ */ new Map();
  for (const filter of filters) {
    if (!filter || typeof filter.name !== "string" || typeof filter.type !== "string")
      continue;
    const rawType = filter.type.trim().toLowerCase();
    const sourceType = TYPE_ALIASES[rawType] ?? rawType;
    const isLegacy = sourceType === "category" || sourceType === "tag";
    if (!isLegacy && sourceType !== "cuisine" && !valuesByType.has(sourceType))
      continue;
    if (sourceType === "diet" && !includeDiet) continue;
    for (const part of filter.name.split(",")) {
      const normalized = key(part);
      let canonical;
      if (isLegacy || sourceType === "cuisine") {
        const cuisine = cuisineNames.get(normalized);
        canonical = cuisine ? { name: cuisine, type: "cuisine" } : isLegacy ? legacyLabels.get(normalized) : void 0;
      } else {
        const name = valuesByType.get(sourceType)?.get(normalized);
        canonical = name ? { name, type: sourceType } : void 0;
      }
      if (canonical)
        result.set(`${canonical.type}:${canonical.name}`, canonical);
    }
  }
  return [...result.values()].sort(
    (a, b) => FILTER_GROUPS.findIndex((group) => group.type === a.type) - FILTER_GROUPS.findIndex((group) => group.type === b.type) || a.name.localeCompare(b.name)
  );
}

// packages/server/src/utils/publicData.js
function publicUser(user) {
  return {
    id: String(user._id),
    username: user.username,
    email: user.email
  };
}
function ratingSummary(reviews = []) {
  const reviewCount = reviews.length;
  const total = reviews.reduce((sum, review) => sum + review.rating, 0);
  return {
    averageRating: reviewCount ? Number((total / reviewCount).toFixed(1)) : null,
    reviewCount
  };
}
function recipeCard(recipe) {
  return {
    id: String(recipe._id),
    image: recipe.Image,
    name: recipe.Name,
    filters: normalizeRecipeFilters(recipe.Filters),
    ...ratingSummary(recipe.Reviews)
  };
}

// packages/server/src/utils/validation.js
var OBJECT_ID = /^[a-f\d]{24}$/i;
function isObjectId(value) {
  return typeof value === "string" && OBJECT_ID.test(value);
}
function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}
function validEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function validText(value, maxLength) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maxLength;
}

// packages/server/src/routes/auth.js
var REMEMBER_ME_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1e3;
var SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1e3;
var dummyHash = await bcrypt2.hash(
  "unused-password-for-timing-only",
  BCRYPT_ROUNDS
);
function registerAuth(app, { User, loginLimiter, production }) {
  app.post("/api/auth/login", loginLimiter, async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!validEmail(email) || typeof password !== "string" || !password.length || Buffer.byteLength(password, "utf8") > 72) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const user = await User.findOne({ email }).select("+password");
    const matches = await bcrypt2.compare(password, user?.password || dummyHash);
    if (!user || !matches) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => error ? reject(error) : resolve());
    });
    req.session.userId = String(user._id);
    req.session.cookie.maxAge = req.body.rememberMe === true ? REMEMBER_ME_MAX_AGE_MS : SESSION_MAX_AGE_MS;
    await new Promise((resolve, reject) => {
      req.session.save((error) => error ? reject(error) : resolve());
    });
    return res.json({ user: publicUser(user) });
  });
  app.get("/api/auth/me", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Please log in." });
    }
    const user = await User.findById(req.session.userId);
    if (!user) {
      return res.status(401).json({ error: "Please log in." });
    }
    return res.json({ user: publicUser(user) });
  });
  app.post("/api/auth/logout", async (req, res) => {
    await new Promise((resolve, reject) => {
      req.session.destroy((error) => error ? reject(error) : resolve());
    });
    res.clearCookie(cookieName, { ...cookieOptions, secure: production });
    return res.sendStatus(204);
  });
}

// packages/server/src/routes/changePassword.js
import { createHash, randomBytes } from "node:crypto";
import { rateLimit as rateLimit2 } from "express-rate-limit";
var tokenHash = (token) => createHash("sha256").update(token).digest("hex");
function registerChangePassword(app, User, { sendEmail, appOrigin }) {
  const limiter = rateLimit2({
    windowMs: 15 * 60 * 1e3,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many attempts. Try again in 15 minutes." }
  });
  app.post("/api/auth/request-password-change", limiter, async (req, res) => {
    if (!req.session?.userId)
      return res.status(401).json({ error: "Please log in." });
    const user = await User.findById(req.session.userId).select("+password");
    if (!user) return res.status(401).json({ error: "Please log in." });
    if (!user.password)
      return res.status(400).json({
        error: "This account uses Google sign-in and does not have a password to change."
      });
    const token = randomBytes(32).toString("hex");
    const hash = tokenHash(token);
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetHash: hash,
          passwordResetExpires: new Date(Date.now() + 15 * 60 * 1e3)
        }
      }
    );
    const link = `${new URL(appOrigin).origin}/reset-password#token=${token}`;
    try {
      await sendEmail({
        to: user.email,
        subject: "Change your RecipeMe password",
        text: `Open this link to change your RecipeMe password. It expires in 15 minutes.

${link}

If you did not request this, you can ignore this email.`
      });
    } catch (error) {
      console.error("Password change email failed:", error.name);
      await User.updateOne(
        { _id: user._id, passwordResetHash: hash },
        { $unset: { passwordResetHash: "", passwordResetExpires: "" } }
      );
      return res.status(503).json({ error: "Unable to send the email. Please try again." });
    }
    return res.json({
      message: "Check your email for a password change link."
    });
  });
  app.post("/api/auth/reset-password", limiter, async (req, res) => {
    const { token, newPassword } = req.body || {};
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
      return res.status(400).json({ error: "This link is invalid or expired." });
    if (!validPassword(newPassword))
      return res.status(400).json({
        error: "Use at least 8 characters and no more than 72 UTF-8 bytes."
      });
    const password = await hashPassword(newPassword);
    const result = await User.updateOne(
      {
        passwordResetHash: tokenHash(token),
        passwordResetExpires: { $gt: /* @__PURE__ */ new Date() },
        password: { $exists: true }
      },
      {
        $set: { password },
        $unset: { passwordResetHash: "", passwordResetExpires: "" }
      }
    );
    if (!result.modifiedCount)
      return res.status(400).json({ error: "This link is invalid or expired." });
    return res.json({ message: "Password changed. You can now sign in." });
  });
}

// packages/server/src/routes/googleAuth.js
import {
  createHash as createHash2,
  createHmac,
  randomBytes as randomBytes2,
  timingSafeEqual
} from "node:crypto";
var AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
var TOKEN_URL = "https://oauth2.googleapis.com/token";
var ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
var FLOW_COOKIE = "recipeme.oauth";
var FLOW_MAX_AGE_MS = 10 * 60 * 1e3;
var SESSION_MAX_AGE_MS2 = 8 * 60 * 60 * 1e3;
var CALLBACK_PATH = "/api/auth/google/callback";
function sign(secret, payload) {
  return createHmac("sha256", secret).update(`google-oauth:${payload}`).digest("base64url");
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}
function readCookie(req, name) {
  for (const part of (req.headers.cookie || "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return void 0;
}
function readFlow(req, secret) {
  const raw = readCookie(req, FLOW_COOKIE);
  if (!raw) return null;
  const [payload, signature2] = raw.split(".");
  if (!payload || !signature2 || !safeEqual(signature2, sign(secret, payload))) {
    return null;
  }
  try {
    const flow = JSON.parse(Buffer.from(payload, "base64url").toString());
    return flow.exp > Date.now() ? flow : null;
  } catch {
    return null;
  }
}
function decodeIdToken(idToken) {
  if (typeof idToken !== "string") return null;
  try {
    return JSON.parse(
      Buffer.from(idToken.split(".")[1], "base64url").toString()
    );
  } catch {
    return null;
  }
}
function registerGoogleAuth(app, {
  User,
  clientId,
  clientSecret,
  appOrigin,
  sessionSecret,
  production = false,
  fetchImpl = fetch
}) {
  const enabled = Boolean(clientId && clientSecret);
  const redirectUri = new URL(CALLBACK_PATH, appOrigin).href;
  const flowCookieOptions = {
    httpOnly: true,
    sameSite: "lax",
    secure: production,
    path: "/api/auth/google"
  };
  app.get("/api/auth/google", (req, res) => {
    if (!enabled) return res.redirect("/login?error=google_unavailable");
    const state = randomBytes2(16).toString("base64url");
    const nonce = randomBytes2(16).toString("base64url");
    const verifier = randomBytes2(32).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        state,
        nonce,
        verifier,
        exp: Date.now() + FLOW_MAX_AGE_MS
      })
    ).toString("base64url");
    res.cookie(FLOW_COOKIE, `${payload}.${sign(sessionSecret, payload)}`, {
      ...flowCookieOptions,
      maxAge: FLOW_MAX_AGE_MS
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      nonce,
      code_challenge: createHash2("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      prompt: "select_account"
    });
    return res.redirect(`${AUTH_URL}?${params}`);
  });
  app.get(CALLBACK_PATH, async (req, res) => {
    const fail = (code2) => {
      res.clearCookie(FLOW_COOKIE, flowCookieOptions);
      return res.redirect(`/login?error=${code2}`);
    };
    if (!enabled) return fail("google_unavailable");
    const flow = readFlow(req, sessionSecret);
    if (!flow) return fail("google_failed");
    if (req.query.error) return fail("google_cancelled");
    const { code, state } = req.query;
    if (typeof code !== "string" || typeof state !== "string" || !safeEqual(state, flow.state)) {
      return fail("google_failed");
    }
    try {
      const tokenResponse = await fetchImpl(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: flow.verifier
        }),
        signal: AbortSignal.timeout(1e4)
      });
      if (!tokenResponse.ok) return fail("google_failed");
      const claims = decodeIdToken((await tokenResponse.json()).id_token);
      const email = typeof claims?.email === "string" ? claims.email.trim().toLowerCase() : "";
      if (!claims || !ISSUERS.includes(claims.iss) || claims.aud !== clientId || !(claims.exp * 1e3 > Date.now()) || !safeEqual(claims.nonce ?? "", flow.nonce) || typeof claims.sub !== "string" || !claims.sub || !(claims.email_verified === true || claims.email_verified === "true") || !email || email.length > 254) {
        return fail("google_failed");
      }
      let user = await User.findOne({ googleId: claims.sub });
      if (!user) {
        if (await User.findOne({ email })) return fail("google_email_exists");
        const name = typeof claims.name === "string" ? claims.name.trim() : "";
        user = await User.create({
          username: (name || email.split("@")[0]).slice(0, 80),
          email,
          googleId: claims.sub,
          emailVerified: true
        });
      }
      await new Promise((resolve, reject) => {
        req.session.regenerate((error) => error ? reject(error) : resolve());
      });
      req.session.userId = String(user._id);
      req.session.cookie.maxAge = SESSION_MAX_AGE_MS2;
      await new Promise((resolve, reject) => {
        req.session.save((error) => error ? reject(error) : resolve());
      });
      res.clearCookie(FLOW_COOKIE, flowCookieOptions);
      return res.redirect("/");
    } catch (error) {
      console.error("Google sign-in failed:", error.name);
      return fail("google_failed");
    }
  });
}

// packages/server/src/routes/history.js
var HISTORY_LIMIT = 100;
var PROGRESS_STATUSES = ["in-progress", "completed"];
function groceryEmail(user, recipe) {
  const ingredients = (recipe.Ingredients || []).map((ingredient) => `- ${ingredient}`).join("\n");
  return {
    to: user.email,
    subject: `Grocery list updated: ${recipe.Name}`,
    text: [
      `Hi ${user.username},`,
      "",
      `You added ${recipe.Name} to your recipes in progress.`,
      "",
      "Ingredients:",
      ingredients,
      "",
      "Happy cooking!",
      "RecipeMe"
    ].join("\n")
  };
}
async function withRecipeIds(Recipe, progress) {
  const legacyNames = [
    ...new Set(
      progress.filter((item) => !item.recipeId).map((item) => item.recipeName)
    )
  ];
  const recipes = legacyNames.length ? await Recipe.find({ Name: { $in: legacyNames } }).select("_id Name").lean() : [];
  return progress.map((item) => {
    const entry = item.toObject ? item.toObject() : { ...item };
    if (item.recipeId) {
      return { ...entry, recipeId: String(item.recipeId) };
    }
    const matches = recipes.filter((recipe) => recipe.Name === item.recipeName);
    return {
      ...entry,
      ...matches.length === 1 ? { recipeId: String(matches[0]._id) } : {}
    };
  });
}
function registerHistory(app, { User, Recipe, getAuthenticatedUser, sendEmail }) {
  app.get("/api/recipe-history", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    return res.json({
      generatedRecipes: user.generatedRecipes || []
    });
  });
  app.post("/api/recipe-history", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    const { recipeId } = req.body || {};
    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: "Invalid recipe ID." });
    }
    const recipe = await Recipe.findById(recipeId);
    if (!recipe) {
      return res.status(404).json({ error: "Recipe not found." });
    }
    await User.updateOne(
      { _id: user._id },
      {
        $push: {
          generatedRecipes: {
            $each: [
              {
                recipeId: recipe._id,
                recipeName: recipe.Name,
                image: recipe.Image,
                generatedAt: /* @__PURE__ */ new Date()
              }
            ],
            $position: 0,
            $slice: HISTORY_LIMIT
          }
        }
      }
    );
    return res.status(201).json({ message: "Recipe added to history." });
  });
  app.get("/api/recipe-progress", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    const recipeProgress = await withRecipeIds(
      Recipe,
      user.recipeProgress || []
    );
    return res.json({ recipeProgress });
  });
  app.post("/api/recipe-progress", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    const { recipeId, recipeName, status } = req.body || {};
    if (!PROGRESS_STATUSES.includes(status)) {
      return res.status(400).json({ error: "Invalid recipe progress." });
    }
    if (recipeId !== void 0 && !isObjectId(recipeId)) {
      return res.status(400).json({ error: "Invalid recipe ID." });
    }
    if (!recipeId && (typeof recipeName !== "string" || !recipeName.trim())) {
      return res.status(400).json({ error: "A recipe ID or name is required." });
    }
    const recipe = recipeId ? await Recipe.findById(recipeId) : await Recipe.findOne({ Name: recipeName.trim() });
    if (!recipe) {
      return res.status(404).json({ error: "Recipe not found." });
    }
    const now = /* @__PURE__ */ new Date();
    user.recipeProgress ||= [];
    const existing = user.recipeProgress.find(
      (item) => item.recipeId ? String(item.recipeId) === String(recipe._id) : item.recipeName === recipe.Name
    );
    const shouldNotify = status === "in-progress" && existing?.status !== "in-progress";
    if (existing) {
      existing.recipeId = recipe._id;
      existing.recipeName = recipe.Name;
      existing.status = status;
      existing.completedAt = status === "completed" ? now : void 0;
    } else {
      user.recipeProgress.push({
        recipeId: recipe._id,
        recipeName: recipe.Name,
        status,
        startedAt: now,
        ...status === "completed" ? { completedAt: now } : {}
      });
    }
    await user.save();
    if (shouldNotify && user.settings?.notifications?.groceryItems === true) {
      try {
        await sendEmail(groceryEmail(user, recipe));
      } catch (error) {
        console.error("Unable to send grocery notification:", error.message);
      }
    }
    return res.json({ recipeProgress: user.recipeProgress });
  });
  app.delete("/api/recipe-progress/:recipeId", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    const recipeId = req.params.recipeId.toLowerCase();
    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: "Invalid recipe ID." });
    }
    const recipe = await Recipe.findById(recipeId);
    user.recipeProgress = (user.recipeProgress || []).filter(
      (item) => item.recipeId ? String(item.recipeId).toLowerCase() !== recipeId : !recipe || item.recipeName !== recipe.Name
    );
    await user.save();
    return res.json({ recipeProgress: user.recipeProgress });
  });
}

// packages/server/src/routes/profiles.js
var PROFILE_BIO_MAX = 500;
var PROFILE_REVIEWS_PAGE_SIZE = 5;
var CARD_FIELDS = "Image Name Filters Reviews";
async function favoriteCards(Recipe, favorites = []) {
  const favoriteIds = favorites.filter(isObjectId).reverse();
  const documents = favoriteIds.length ? await Recipe.find({ _id: { $in: favoriteIds } }).select(CARD_FIELDS).lean() : [];
  const byId = new Map(documents.map((doc) => [String(doc._id), doc]));
  return favoriteIds.map((id) => byId.get(id)).filter(Boolean).map(recipeCard);
}
function registerProfiles(app, { User, Recipe, getAuthenticatedUser }) {
  app.get("/api/profiles/:id", async (req, res) => {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid profile ID." });
    }
    try {
      const [profileUser, viewer] = await Promise.all([
        User.findById(req.params.id),
        getAuthenticatedUser(req)
      ]);
      if (!profileUser) {
        return res.status(404).json({ error: "Profile not found." });
      }
      const favorites = await favoriteCards(Recipe, profileUser.favorites);
      const myRecipeDocuments = await Recipe.find({
        createdBy: profileUser._id
      }).select(CARD_FIELDS).lean();
      return res.json({
        profile: {
          id: String(profileUser._id),
          username: profileUser.username,
          bio: profileUser.bio || "",
          memberSince: profileUser._id.getTimestamp().toISOString(),
          isOwn: Boolean(
            viewer && String(viewer._id) === String(profileUser._id)
          ),
          favorites,
          myRecipes: myRecipeDocuments.map(recipeCard)
        }
      });
    } catch (error) {
      console.error("Profile query failed:", error.name);
      return res.status(503).json({
        error: "Unable to load this profile. Please try again."
      });
    }
  });
  app.get("/api/profiles/:id/reviews", async (req, res) => {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid profile ID." });
    }
    const requested = Number(req.query.page);
    const page = Number.isInteger(requested) && requested > 0 ? requested : 1;
    try {
      const profileUser = await User.findById(req.params.id);
      if (!profileUser) {
        return res.status(404).json({ error: "Profile not found." });
      }
      const documents = await Recipe.find({ "Reviews.userId": profileUser._id }).select({
        Name: 1,
        Image: 1,
        Reviews: { $elemMatch: { userId: profileUser._id } }
      }).lean();
      const all = documents.filter((recipe) => recipe.Reviews?.[0]).map((recipe) => ({
        recipeId: String(recipe._id),
        recipeName: recipe.Name,
        image: recipe.Image,
        rating: recipe.Reviews[0].rating,
        note: recipe.Reviews[0].note || "",
        createdAt: recipe.Reviews[0].createdAt
      })).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const pageCount = Math.max(
        1,
        Math.ceil(all.length / PROFILE_REVIEWS_PAGE_SIZE)
      );
      const current = Math.min(page, pageCount);
      return res.json({
        reviews: all.slice(
          (current - 1) * PROFILE_REVIEWS_PAGE_SIZE,
          current * PROFILE_REVIEWS_PAGE_SIZE
        ),
        total: all.length,
        page: current,
        pageCount
      });
    } catch (error) {
      console.error("Profile reviews query failed:", error.name);
      return res.status(503).json({
        error: "Unable to load these reviews. Please try again."
      });
    }
  });
  app.put("/api/profile", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    const { bio } = req.body || {};
    if (typeof bio !== "string" || bio.trim().length > PROFILE_BIO_MAX) {
      return res.status(400).json({
        error: `Description must be text with at most ${PROFILE_BIO_MAX} characters.`
      });
    }
    user.bio = bio.trim();
    await user.save();
    return res.json({
      profile: { id: String(user._id), username: user.username, bio: user.bio }
    });
  });
}

// packages/server/src/utils/recipeInput.js
function recipeInput(body = {}) {
  const { name, image = "", ingredients, instructions, filters = [] } = body;
  const text = (value, max) => typeof value === "string" && value.trim().length > 0 && value.length <= max;
  const lines = (value, count, length) => Array.isArray(value) && value.length > 0 && value.length <= count && value.every((line) => text(line, length));
  if (!text(name, 150))
    return { error: "Enter a recipe name of at most 150 characters." };
  if (!lines(ingredients, 50, 200))
    return { error: "Add 1\u201350 ingredients, with at most 200 characters each." };
  if (!lines(instructions, 30, 1e3))
    return {
      error: "Add 1\u201330 direction steps, with at most 1000 characters each."
    };
  if (typeof image !== "string" || image.length > 2e3)
    return { error: "Enter a valid HTTPS image URL." };
  const imageUrl = image.trim();
  if (imageUrl) {
    try {
      const url = new URL(imageUrl);
      if (url.protocol !== "https:" || url.username || url.password)
        throw new Error();
    } catch {
      return { error: "Enter a valid HTTPS image URL, or leave it blank." };
    }
  }
  if (!Array.isArray(filters) || filters.length === 0 || filters.length > 30 || !filters.every(
    (filter) => filter && text(filter.name, 60) && text(filter.type, 60)
  )) {
    return { error: "Choose at most 30 valid preference filters." };
  }
  return {
    recipe: {
      Name: name.trim(),
      Image: imageUrl || "/design/recipe-placeholder.svg",
      Ingredients: ingredients.map((line) => line.trim()),
      Instructions: instructions.map((line) => line.trim()),
      Filters: normalizeRecipeFilters(filters),
      Reviews: []
    }
  };
}

// packages/server/src/routes/recipes.js
function buildFilterGroups(recipes) {
  const filterGroups = /* @__PURE__ */ Object.create(null);
  filterGroups[PREGNANCY_FILTER.type] = [PREGNANCY_FILTER.name];
  for (const recipe of recipes) {
    for (const { type, name } of recipe.filters) {
      filterGroups[type] ||= [];
      if (!filterGroups[type].includes(name)) {
        filterGroups[type].push(name);
      }
    }
  }
  Object.values(filterGroups).forEach((names) => names.sort());
  return filterGroups;
}
function registerRecipes(app, { Recipe, getAuthenticatedUser }) {
  app.post("/api/recipes", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: "Please log in to add a recipe." });
    }
    const input = recipeInput(req.body || {});
    if (input.error) {
      return res.status(400).json({ error: input.error });
    }
    try {
      const recipe = await Recipe.create({
        ...input.recipe,
        createdBy: user._id
      });
      return res.status(201).json({
        recipe: {
          id: String(recipe._id),
          name: recipe.Name,
          image: recipe.Image,
          ingredients: recipe.Ingredients,
          instructions: recipe.Instructions,
          filters: normalizeRecipeFilters(recipe.Filters),
          averageRating: null,
          reviewCount: 0
        }
      });
    } catch (error) {
      console.error("Recipe creation failed:", error.name);
      return res.status(503).json({
        error: "Unable to save your recipe. Please try again."
      });
    }
  });
  app.get("/api/recipes", async (req, res) => {
    try {
      const summary = req.query.view === "summary";
      const query = Recipe.find({});
      if (summary) query.select("Image Name Filters Reviews");
      const documents = await query.lean();
      if (!summary) {
        const recipes2 = documents.map((recipe) => ({
          image: recipe.Image,
          name: recipe.Name,
          ingredients: recipe.Ingredients,
          instructions: recipe.Instructions,
          filters: normalizeRecipeFilters(recipe.Filters)
        }));
        return res.json({ recipes: recipes2 });
      }
      const recipes = documents.map(recipeCard);
      return res.json({ recipes, filterGroups: buildFilterGroups(recipes) });
    } catch (error) {
      console.error("Recipe query failed:", error.name);
      return res.status(503).json({
        error: "Unable to load recipes from the database. Please try again."
      });
    }
  });
  app.get("/api/recipes/:id", async (req, res) => {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid recipe ID." });
    }
    try {
      const recipe = await Recipe.findById(req.params.id).lean();
      if (!recipe) {
        return res.status(404).json({ error: "Recipe not found." });
      }
      return res.json({
        recipe: {
          id: String(recipe._id),
          image: recipe.Image,
          name: recipe.Name,
          ingredients: recipe.Ingredients,
          instructions: recipe.Instructions,
          filters: normalizeRecipeFilters(recipe.Filters)
        }
      });
    } catch (error) {
      console.error("Recipe detail query failed:", error.name);
      return res.status(503).json({
        error: "Unable to load this recipe. Please try again."
      });
    }
  });
}

// packages/server/src/routes/reviews.js
var NOTE_MAX = 2e3;
var SAVE_ATTEMPTS = 3;
function registerReviews(app, { Recipe, getAuthenticatedUser }) {
  app.put("/api/recipes/:id/reviews", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    const recipeId = req.params.id;
    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: "Invalid recipe ID." });
    }
    const { rating, note = "" } = req.body || {};
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: "Rating must be a whole number from 1 to 5." });
    }
    if (typeof note !== "string" || note.length > NOTE_MAX) {
      return res.status(400).json({
        error: `Review note must be text with at most ${NOTE_MAX} characters.`
      });
    }
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const recipe = await Recipe.findById(recipeId);
      if (!recipe) {
        return res.status(404).json({ error: "Recipe not found." });
      }
      recipe.Reviews ||= [];
      const existing = recipe.Reviews.find(
        (review) => String(review.userId) === String(user._id)
      );
      if (existing) {
        existing.rating = rating;
        existing.note = note.trim();
      } else {
        recipe.Reviews.push({
          userId: user._id,
          rating,
          note: note.trim(),
          createdAt: /* @__PURE__ */ new Date()
        });
      }
      try {
        await recipe.save();
        return res.json({ message: "Review saved." });
      } catch (error) {
        if (error.name !== "VersionError") throw error;
      }
    }
    return res.status(409).json({
      error: "Another review was saved at the same time. Please submit again."
    });
  });
  app.get("/api/recipes/:id/reviews", async (req, res) => {
    const recipeId = req.params.id;
    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: "Invalid recipe ID." });
    }
    const viewer = await getAuthenticatedUser(req);
    const recipe = await Recipe.findById(recipeId).select("Reviews").populate("Reviews.userId", "username").lean();
    if (!recipe) {
      return res.status(404).json({ error: "Recipe not found." });
    }
    const reviews = (recipe.Reviews || []).map((review) => ({
      userId: review.userId?._id ? String(review.userId._id) : null,
      username: review.userId?.username || "Deleted user",
      rating: review.rating,
      note: review.note,
      createdAt: review.createdAt,
      isOwn: Boolean(
        viewer && review.userId && String(review.userId._id) === String(viewer._id)
      )
    })).sort(
      (left, right) => new Date(right.createdAt) - new Date(left.createdAt)
    );
    return res.json({ reviews, ...ratingSummary(reviews) });
  });
}

// packages/server/src/routes/settings.js
var USERNAME_MAX = 80;
var SAVED_FILTERS_MAX = 50;
var FILTER_TEXT_MAX = 60;
var NOTIFICATION_DEFAULTS = {
  dailySuggestions: true,
  groceryItems: true,
  weeklySummary: false,
  marketing: false
};
var NOTIFICATION_KEYS = Object.keys(NOTIFICATION_DEFAULTS);
function validNotifications(value) {
  return value !== null && typeof value === "object" && NOTIFICATION_KEYS.every((key2) => typeof value[key2] === "boolean");
}
function validFilters(filters) {
  return Array.isArray(filters) && filters.length <= SAVED_FILTERS_MAX && filters.every(
    (filter) => filter && typeof filter.name === "string" && filter.name.length <= FILTER_TEXT_MAX && typeof filter.type === "string" && filter.type.length <= FILTER_TEXT_MAX
  );
}
function publicSettings(user) {
  const settings = user.settings || {};
  const notifications = settings.notifications || {};
  return {
    preferredFilters: normalizeRecipeFilters(settings.preferredFilters),
    notifications: Object.fromEntries(
      NOTIFICATION_KEYS.map((key2) => [
        key2,
        notifications[key2] ?? NOTIFICATION_DEFAULTS[key2]
      ])
    )
  };
}
function registerSettings(app, { getAuthenticatedUser }) {
  app.get("/api/settings", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    return res.json({
      settings: publicSettings(user),
      username: user.username,
      email: user.email
    });
  });
  app.put("/api/settings", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Please log in." });
    const { username, preferredFilters, notifications } = req.body || {};
    if (!validText(username, USERNAME_MAX) || !validFilters(preferredFilters) || notifications !== void 0 && !validNotifications(notifications)) {
      return res.status(400).json({ error: "Invalid settings." });
    }
    user.username = username.trim();
    user.settings.preferredFilters = normalizeRecipeFilters(preferredFilters);
    if (notifications !== void 0) {
      user.settings.notifications = Object.fromEntries(
        NOTIFICATION_KEYS.map((key2) => [key2, notifications[key2]])
      );
    }
    await user.save();
    return res.json({
      settings: publicSettings(user),
      username: user.username
    });
  });
}

// packages/server/src/routes/signup.js
import { createHmac as createHmac2, timingSafeEqual as timingSafeEqual2 } from "node:crypto";
var LINK_LIFETIME_MS = 30 * 60 * 1e3;
function signature(payload, secret) {
  return createHmac2("sha256", secret).update(`signup:${payload}`).digest("base64url");
}
function readToken(token, secret) {
  if (typeof token !== "string" || token.length > 2048) return null;
  const [payload, signed, extra] = token.split(".");
  if (!payload || !signed || extra !== void 0) return null;
  const expected = Buffer.from(signature(payload, secret));
  const received = Buffer.from(signed);
  if (received.length !== expected.length || !timingSafeEqual2(received, expected))
    return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof data.email !== "string" || typeof data.username !== "string" || typeof data.expires !== "number" || data.expires <= Date.now())
      return null;
    return data;
  } catch {
    return null;
  }
}
function registerSignup(app, { User, sendEmail, appOrigin, sessionSecret, registerLimiter, loginLimiter }) {
  app.post("/api/auth/register", registerLimiter, async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!username || username.length > 80 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Enter a valid username and email address." });
    }
    const payload = Buffer.from(
      JSON.stringify({
        username,
        email,
        expires: Date.now() + LINK_LIFETIME_MS
      })
    ).toString("base64url");
    const token = `${payload}.${signature(payload, sessionSecret)}`;
    const link = `${new URL(appOrigin).origin}/verify-email#token=${token}`;
    try {
      await sendEmail({
        to: email,
        subject: "Confirm your RecipeMe email",
        text: `Open this link to confirm your email and finish creating your account. It expires in 30 minutes.

${link}

If you did not request this, you can ignore this email.`
      });
    } catch (error) {
      const message = String(error.message || "").toLowerCase();
      let reason = "other email service error";
      if (message.includes("testing emails") || message.includes("own email")) {
        reason = "test sender recipient restriction";
      } else if (message.includes("domain")) {
        reason = "sender domain problem";
      } else if (message.includes("api key")) {
        reason = "API key problem";
      } else if (message.includes("invalid")) {
        reason = "invalid email request";
      }
      console.error("Signup email failed:", reason);
      return res.status(503).json({ error: "Unable to send the email. Please try again." });
    }
    return res.status(202).json({
      message: "Check your email for a link to finish creating your account."
    });
  });
  app.post("/api/auth/verify-email", loginLimiter, async (req, res) => {
    const data = readToken(req.body?.token, sessionSecret);
    if (!data)
      return res.status(400).json({
        error: "This link is invalid or expired. Please sign up again."
      });
    if (!validPassword(req.body?.password))
      return res.status(400).json({
        error: "Use at least 8 characters and no more than 72 UTF-8 bytes."
      });
    const password = await hashPassword(req.body.password);
    let user;
    try {
      user = await User.create({
        username: data.username,
        email: data.email,
        password,
        emailVerified: true
      });
    } catch (error) {
      if (error.code === 11e3)
        return res.status(409).json({
          error: "An account with this email already exists. Please sign in."
        });
      throw error;
    }
    await new Promise(
      (resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve())
    );
    req.session.userId = String(user._id);
    req.session.cookie.maxAge = 8 * 60 * 60 * 1e3;
    await new Promise(
      (resolve, reject) => req.session.save((error) => error ? reject(error) : resolve())
    );
    return res.status(201).json({
      user: {
        id: String(user._id),
        username: user.username,
        email: user.email
      }
    });
  });
}

// packages/server/src/routes/upload.js
import { handleUpload } from "@vercel/blob/client";
var ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif"
];
var MAX_IMAGE_BYTES = 5 * 1024 * 1024;
function registerUpload(app, { getAuthenticatedUser }) {
  app.post("/api/upload-image", async (req, res) => {
    try {
      const jsonResponse = await handleUpload({
        body: req.body,
        request: req,
        onBeforeGenerateToken: async () => {
          const user = await getAuthenticatedUser(req);
          if (!user) throw new Error("Unauthorized");
          return {
            allowedContentTypes: ALLOWED_IMAGE_TYPES,
            maximumSizeInBytes: MAX_IMAGE_BYTES,
            addRandomSuffix: true,
            tokenPayload: JSON.stringify({ userId: String(user._id) })
          };
        }
      });
      return res.json(jsonResponse);
    } catch (error) {
      console.error("Upload token failed:", error.message);
      const unauthorized = error.message === "Unauthorized";
      return res.status(unauthorized ? 401 : 400).json({
        error: unauthorized ? "Please log in to add a recipe." : error.message
      });
    }
  });
}

// packages/server/src/routes/user.js
function registerUser(app, { Recipe, getAuthenticatedUser }) {
  app.get("/api/user", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: "Please log in." });
    }
    res.set("Cache-Control", "no-store");
    return res.json({
      user: {
        ...publicUser(user),
        favorites: user.favorites || []
      }
    });
  });
  app.post("/api/favorites", async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: "Please log in." });
    }
    const { recipeId } = req.body || {};
    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: "Invalid recipe ID." });
    }
    const recipe = await Recipe.findById(recipeId);
    if (!recipe) {
      return res.status(404).json({ error: "Recipe not found." });
    }
    const favorites = user.favorites || [];
    if (favorites.includes(recipeId)) {
      user.favorites = favorites.filter((id) => id !== recipeId);
    } else {
      user.favorites.push(recipeId);
    }
    await user.save();
    res.set("Cache-Control", "no-store");
    return res.json({ favorites: user.favorites });
  });
}

// packages/server/src/app.js
function createApp(options) {
  const {
    User,
    Recipe,
    production = false,
    sendEmail = sendNotificationEmail
  } = options;
  async function getAuthenticatedUser(req) {
    if (!req.session?.userId) return null;
    return User.findById(req.session.userId);
  }
  const { app, loginLimiter, registerLimiter } = configureServer(options);
  const deps = { User, Recipe, getAuthenticatedUser, sendEmail };
  registerChangePassword(app, User, {
    sendEmail,
    appOrigin: options.appOrigin
  });
  registerUser(app, deps);
  registerUpload(app, deps);
  registerRecipes(app, deps);
  registerHistory(app, deps);
  registerSignup(app, {
    User,
    sendEmail,
    appOrigin: options.appOrigin,
    sessionSecret: options.sessionSecret,
    registerLimiter,
    loginLimiter
  });
  registerAuth(app, { User, loginLimiter, production });
  registerReviews(app, deps);
  registerSettings(app, deps);
  registerProfiles(app, deps);
  registerGoogleAuth(app, {
    User,
    clientId: options.googleClientId,
    clientSecret: options.googleClientSecret,
    appOrigin: options.appOrigin,
    sessionSecret: options.sessionSecret,
    production,
    fetchImpl: options.fetchImpl
  });
  return finishServer(app, options);
}

// vercel/entry.js
var appPromise;
async function buildApp() {
  await connectDB();
  await userSchema_default.init();
  const app = createApp({
    User: userSchema_default,
    Recipe: recipeSchema_default,
    sessionStore: MongoStore.create({
      client: mongoose4.connection.getClient()
    }),
    sessionSecret: process.env.SESSION_SECRET,
    appOrigin: process.env.APP_ORIGIN,
    production: true,
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET
  });
  app.set("trust proxy", 1);
  return app;
}
async function handler(req, res) {
  try {
    appPromise ??= buildApp();
    const app = await appPromise;
    return app(req, res);
  } catch (error) {
    appPromise = void 0;
    console.error("API startup failed:", error);
    res.statusCode = 500;
    return res.end("Server failed to start.");
  }
}
export {
  handler as default
};
