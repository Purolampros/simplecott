import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Heart,
  Menu,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  categories,
  collections,
  naira,
  products,
  traditionalWear,
} from "./data.js";
import { supabase } from "./supabaseClient.js";

const PRODUCT_TABLE_CANDIDATES = ["poduct", "product", "products"];
const OWNER_WHATSAPP_NUMBER = (
  import.meta.env.VITE_OWNER_WHATSAPP_NUMBER || "+2349134437567"
).replace(/\D/g, "");
const ADMIN_ALLOWLIST = (
  import.meta.env.VITE_ADMIN_ALLOWLIST || "rabiukehindeilesanmi@gmail.com"
)
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);

const isAdminUser = (user) =>
  !!(user && user.email && ADMIN_ALLOWLIST.includes(user.email.toLowerCase()));

const getUserInitials = (user) => {
  const firstName = String(user?.user_metadata?.first_name || "").trim();
  const lastName = String(user?.user_metadata?.last_name || "").trim();
  if (firstName && lastName) {
    return `${firstName[0]}${lastName[0]}`.toUpperCase();
  }
  if (firstName || lastName) {
    return (firstName || lastName).slice(0, 2).toUpperCase();
  }

  const emailName = String(user?.email || "").split("@")[0];
  const emailParts = emailName.split(/[._+-\s]+/).filter(Boolean);
  if (emailParts.length > 1) {
    return emailParts.slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  }
  return (emailName.slice(0, 2) || "AC").toUpperCase();
};

const resolveProductImage = (imageUrl) =>
  imageUrl && !/^(?:https?:|data:|blob:|\/)/i.test(imageUrl)
    ? `${import.meta.env.BASE_URL}${imageUrl}`
    : imageUrl;

const resolveAbsoluteProductImage = (imageUrl) => {
  const resolved = resolveProductImage(imageUrl);
  if (!resolved) return "";
  if (/^(?:https?:|data:|blob:)/i.test(resolved)) return resolved;
  return `${window.location.origin}${resolved.startsWith("/") ? resolved : `/${resolved}`}`;
};

const resolveAppUrl = (path, search = "") => {
  const base = String(import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  const route = path.startsWith("/") ? path : `/${path}`;
  return `${window.location.origin}${base}${route}${search}`;
};

const resolveProductTable = async () => {
  for (const tableName of PRODUCT_TABLE_CANDIDATES) {
    const { error } = await supabase.from(tableName).select("id").limit(1);

    if (!error) {
      return tableName;
    }

    const message = String(error.message || "").toLowerCase();
    if (
      !message.includes("does not exist") &&
      !message.includes("not found") &&
      !message.includes("schema cache")
    ) {
      return tableName;
    }
  }

  return null;
};

const fetchProductsFromTable = async (tableName) => {
  const { data, error } = await supabase
    .from(tableName)
    .select("*")
    .order("created_at", { ascending: false });

  if (!error) return data || [];

  const errorMessage = String(error.message || "").toLowerCase();
  if (
    !errorMessage.includes("created_at") ||
    !/(column|schema cache)/.test(errorMessage)
  ) {
    throw error;
  }

  console.warn(
    "The products table has no created_at column yet; apply the product-created-at migration to sort newest products first.",
  );
  const fallback = await supabase.from(tableName).select("*").order("name");

  if (fallback.error) throw fallback.error;
  return fallback.data || [];
};

const normalizeProduct = (row) => {
  const toStringList = (value) => {
    if (Array.isArray(value)) return value.map(String).filter(Boolean);
    if (typeof value !== "string") return [];
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
      } catch {
        // Treat non-JSON text as a comma-separated list below.
      }
    }
    return trimmed
      .replace(/^\{(.*)\}$/, "$1")
      .split(",")
      .map((item) => item.trim().replace(/^"(.*)"$/, "$1"))
      .filter(Boolean);
  };
  const badgeText = String(row.badge || "").trim();
  const newArrival = Boolean(
    row.new_arrival ||
    row.is_new ||
    row.newArrival ||
    row.bestSeller ||
    badgeText.toLowerCase().includes("new") ||
    row.featured_section === "new-arrivals" ||
    row.show_on === "new-arrivals",
  );
  const bestSeller = Boolean(
    row.best_seller ||
    row.bestSeller ||
    row.featured_section === "best-seller" ||
    row.show_on === "best-seller",
  );

  return {
    id: row.id,
    name: row.name,
    category: row.category,
    createdAt: row.created_at || null,
    price: Number(row.price || 0),
    colorNames: toStringList(row.color_names),
    colors: toStringList(row.colors),
    sizes: toStringList(row.sizes),
    badge: badgeText || (newArrival ? "New" : ""),
    image: resolveProductImage(row.image),
    secondImage: resolveProductImage(row.second_image || row.image),
    description: row.description || "",
    details: row.details || "",
    fabric: row.fabric || "",
    bestSeller,
    newArrival,
  };
};

const getCatalogIdentity = (product) => {
  const category = String(product.category || "")
    .trim()
    .toLowerCase();
  const rawImage = String(product.image || "").split(/[?#]/, 1)[0];
  let imageName = rawImage.split("/").pop() || "";
  try {
    imageName = decodeURIComponent(imageName);
  } catch {
    // Keep the original filename when the URL contains malformed escaping.
  }
  if (imageName) return `image:${imageName.toLowerCase()}`;

  const name = String(product.name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  return `name:${category}:${name}`;
};

const mergeCatalogProducts = (savedProducts) => {
  const merged = [...products];
  const additionalProducts = [];
  const indexByIdentity = new Map(
    merged.map((product, index) => [getCatalogIdentity(product), index]),
  );

  for (const savedProduct of savedProducts) {
    const identity = getCatalogIdentity(savedProduct);
    const existingIndex = indexByIdentity.get(identity);
    if (existingIndex === undefined) {
      additionalProducts.push(savedProduct);
      continue;
    }

    const suppliedProduct = merged[existingIndex];
    merged[existingIndex] = {
      ...suppliedProduct,
      ...savedProduct,
      id: suppliedProduct.id,
    };
  }

  return [...additionalProducts, ...merged];
};

const uploadImageToSupabase = async (file) => {
  if (!file) return "";
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a valid image file.");
  }
  if (file.size > 50 * 1024 * 1024) {
    throw new Error("Image files must be 50 MB or smaller.");
  }

  const extension = file.name.match(/\.[a-zA-Z0-9]{1,10}$/)?.[0] || "";
  const safeName = `${crypto.randomUUID()}${extension.toLowerCase()}`;
  const filePath = `products/${safeName}`;

  const { data, error } = await supabase.storage
    .from("product-images")
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false,
    });

  if (error) {
    console.error("Supabase product image upload failed:", error);
    const message = error.message || "Unknown storage error.";
    if (error.message.toLowerCase().includes("row-level security")) {
      throw new Error(
        "Supabase blocked this upload. Confirm the signed-in email is allowed by the product-images storage upload policy.",
      );
    }
    if (
      error.message.toLowerCase().includes("bucket not found") ||
      error.message.toLowerCase().includes("not found")
    ) {
      throw new Error(
        'The Supabase "product-images" storage bucket was not found. Run the product catalog setup SQL in your Supabase project.',
      );
    }
    throw new Error(`Image upload failed: ${message}`);
  }

  const { data: publicData } = supabase.storage
    .from("product-images")
    .getPublicUrl(data.path);

  return publicData.publicUrl;
};

const fetchProductCatalog = async () => {
  const tableName = await resolveProductTable();
  if (!tableName) {
    throw new Error("No product table was found in Supabase.");
  }

  const data = await fetchProductsFromTable(tableName);
  return mergeCatalogProducts(data.map(normalizeProduct));
};

const StoreContext = createContext(null);
const readStorage = (key, fallback) => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch {
    return fallback;
  }
};

const getCustomerEmail = () => {
  try {
    return String(localStorage.getItem("simplecott-customer-email") || "");
  } catch {
    return "";
  }
};

const saveCustomerEmail = (email) => {
  try {
    localStorage.setItem("simplecott-customer-email", email);
  } catch {
    // Ignore storage failures.
  }
};

const sendLeadToBackend = async ({ email, source, page }) => {
  try {
    const { error } = await supabase
      .from("newsletter_subscribers")
      .upsert({ email }, { onConflict: "email" });

    if (error && error.code !== "23505") {
      console.error("Could not save email-capture lead:", error);
    }

    sessionStorage.setItem(
      "simplecott-last-lead",
      JSON.stringify({
        email,
        source,
        page,
        createdAt: new Date().toISOString(),
      }),
    );
  } catch (leadError) {
    console.error("Email-capture lead request failed:", leadError);
  }
};

const queuePendingBagItem = (product, size, color, quantity) => {
  try {
    sessionStorage.setItem(
      "simplecott-pending-bag-item",
      JSON.stringify({ productId: product.id, size, color, quantity }),
    );
  } catch {
    // Ignore storage failures.
  }
};

const consumePendingBagItem = () => {
  try {
    const raw = sessionStorage.getItem("simplecott-pending-bag-item");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    sessionStorage.removeItem("simplecott-pending-bag-item");
    return parsed;
  } catch {
    return null;
  }
};

const RESET_COOLDOWN_SECONDS = 15 * 60;
const RESET_COOLDOWN_STORAGE_KEY = "simplecott:password-reset-cooldown-until";

const getResetCooldownRemaining = () => {
  const expiresAt = Number(
    window.localStorage.getItem(RESET_COOLDOWN_STORAGE_KEY) || 0,
  );
  return expiresAt > Date.now()
    ? Math.ceil((expiresAt - Date.now()) / 1000)
    : 0;
};

const formatResetCooldown = (seconds) => {
  const safeSeconds = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
};

function StoreProvider({ children }) {
  const [catalog, setCatalog] = useState(products);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [cart, setCart] = useState([]);
  const [cartOwnerId, setCartOwnerId] = useState(null);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [wishlist, setWishlist] = useState(() =>
    readStorage("simplecott-wishlist", []),
  );
  const [toast, setToast] = useState("");
  const [adminSearch, setAdminSearch] = useState("");
  const [adminCategory, setAdminCategory] = useState("All categories");

  useEffect(() => {
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setUser(session?.user || null);
        setAuthLoading(false);
      }
    });

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error("Could not restore the auth session:", error.message);
        }
        setUser(data.session?.user || null);
        setAuthLoading(false);
      })
      .catch((error) => {
        if (!active) return;
        console.error("Could not restore the auth session:", error);
        setAuthLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    const nextCart = user ? readStorage(`simplecott-cart-${user.id}`, []) : [];
    setCart(nextCart);
    setCartOwnerId(user?.id || null);
  }, [authLoading, user?.id]);

  useEffect(() => {
    if (!user || cartOwnerId !== user.id || authLoading || !catalogLoaded)
      return;
    const pending = consumePendingBagItem();
    if (!pending) return;
    const product = catalog.find((item) => item.id === pending.productId);
    if (!product) {
      console.error(
        "Could not restore the pending bag item: product not found.",
      );
      return;
    }

    setCart((items) => {
      const existing = items.find(
        (item) =>
          item.id === product.id &&
          item.size === pending.size &&
          item.color === pending.color,
      );
      if (existing) {
        return items.map((item) =>
          item === existing
            ? { ...item, quantity: item.quantity + pending.quantity }
            : item,
        );
      }
      return [...items, { ...pending, id: product.id }];
    });
  }, [authLoading, cartOwnerId, user?.id, catalog, catalogLoaded]);

  useEffect(() => {
    let active = true;
    fetchProductCatalog()
      .then((nextCatalog) => {
        if (active) {
          setCatalog(nextCatalog);
          setCatalogLoaded(true);
        }
      })
      .catch((error) => {
        console.error("Could not load the Supabase product catalog:", error);
        if (active) setCatalogLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user || cartOwnerId !== user.id || authLoading) return;
    try {
      localStorage.setItem(`simplecott-cart-${user.id}`, JSON.stringify(cart));
    } catch (error) {
      console.error("Could not save the shopping bag:", error);
    }
  }, [cart, cartOwnerId, user, authLoading]);

  useEffect(
    () => localStorage.setItem("simplecott-wishlist", JSON.stringify(wishlist)),
    [wishlist],
  );
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const addToCart = (
    product,
    size = "M",
    color = product.colorNames[0],
    quantity = 1,
  ) => {
    setCart((items) => {
      const existing = items.find(
        (item) =>
          item.id === product.id && item.size === size && item.color === color,
      );
      if (existing) {
        return items.map((item) =>
          item === existing
            ? { ...item, quantity: item.quantity + quantity }
            : item,
        );
      }
      return [...items, { id: product.id, size, color, quantity }];
    });
    setToast(`${product.name} added to your bag`);
  };

  const updateQuantity = (id, size, color, quantity) => {
    setCart((items) =>
      quantity < 1
        ? items.filter(
            (item) =>
              !(item.id === id && item.size === size && item.color === color),
          )
        : items.map((item) =>
            item.id === id && item.size === size && item.color === color
              ? { ...item, quantity }
              : item,
          ),
    );
  };

  const toggleWishlist = (product) => {
    const saved = wishlist.includes(product.id);
    setWishlist((items) =>
      saved ? items.filter((id) => id !== product.id) : [...items, product.id],
    );
    setToast(saved ? "Removed from your saved pieces" : "Saved for later");
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  const value = useMemo(
    () => ({
      cart,
      catalog,
      catalogLoaded,
      wishlist,
      user,
      authLoading,
      toast,
      setToast,
      setCart,
      refreshCatalog: async () => {
        const nextCatalog = await fetchProductCatalog();
        setCatalog(nextCatalog);
        setCatalogLoaded(true);
        return nextCatalog;
      },
      addToCart,
      updateQuantity,
      toggleWishlist,
      signOut,
      bagCount: cart.reduce((sum, item) => sum + item.quantity, 0),
    }),
    [catalog, catalogLoaded, cart, wishlist, user, authLoading, toast],
  );
  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

const useStore = () => useContext(StoreContext);

function Header() {
  const { bagCount, wishlist, user, signOut, setToast } = useStore();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  const submitSearch = (event) => {
    event.preventDefault();
    navigate(
      `/shop${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`,
    );
    setSearchOpen(false);
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      setToast("You have been signed out.");
      navigate("/");
    } catch (error) {
      console.error("Could not sign out:", error);
      setToast("Could not sign out. Please try again.");
    }
  };

  const links = [
    ["Home", "/"],
    ["New Arrivals", "/shop?sort=new"],
    ["Collections", "/collections"],
    ["Sale", "/shop?sale=true"],
    ...(isAdminUser(user) ? [["Admin", "/admin"]] : []),
  ];

  const isExactNavMatch = (to) =>
    `${location.pathname}${location.search}` === to;

  return (
    <header className="site-header">
      <div className="announcement">
        FREE DELIVERY ON ORDERS OVER ₦150,000 <span>·</span> MADE TO MOVE WITH
        YOU
      </div>
      <div className="nav-wrap">
        <button
          className="icon-button mobile-menu-button"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          {mobileOpen ? <X /> : <Menu />}
        </button>
        <Link to="/" className="wordmark" aria-label="Simplecott home">
          SIMPLECOTT<span>®</span>
        </Link>
        <nav
          className={`primary-nav ${mobileOpen ? "is-open" : ""}`}
          aria-label="Main navigation"
        >
          {links.map(([label, to]) => (
            <NavLink
              key={label}
              to={to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                isActive && isExactNavMatch(to) ? "active" : ""
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="nav-actions">
          <button
            className={`icon-button ${searchOpen ? "active" : ""}`}
            aria-label="Search products"
            onClick={() => setSearchOpen(!searchOpen)}
          >
            <Search />
          </button>
          {user ? (
            <button
              className="icon-button account-link"
              type="button"
              onClick={handleSignOut}
              aria-label={`Sign out ${user.email || "of your account"}`}
            >
              <span className="account-avatar" aria-hidden="true">
                {getUserInitials(user)}
              </span>
            </button>
          ) : (
            <Link
              className="icon-button account-link"
              to="/account"
              aria-label="Sign in"
            >
              <span className="account-avatar account-login-avatar" aria-hidden="true">
                <span>Sign</span>
                <span className="account-login-indent">in</span>
              </span>
            </Link>
          )}
          <Link
            className="icon-button wishlist-link"
            to="/wishlist"
            aria-label={`Saved pieces, ${wishlist.length}`}
          >
            <Heart />
            <span className="nav-count">{wishlist.length}</span>
          </Link>
          <Link
            className="icon-button bag-link"
            to="/cart"
            aria-label={`Shopping bag, ${bagCount} items`}
          >
            <ShoppingBag />
            <span className="nav-word">Bag</span>
            <span className="nav-count">{bagCount}</span>
          </Link>
        </div>
      </div>
      {searchOpen && (
        <form className="search-strip" onSubmit={submitSearch}>
          <Search size={19} aria-hidden="true" />
          <label className="sr-only" htmlFor="site-search">
            Search clothing
          </label>
          <input
            autoFocus
            id="site-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search clothing, colour, collection..."
          />
          <button type="submit" className="text-action">
            Search <ArrowRight size={16} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Close search"
            onClick={() => setSearchOpen(false)}
          >
            <X />
          </button>
        </form>
      )}
    </header>
  );
}

function Footer() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setStatus("");
    setError("");
    setSubmitting(true);

    const normalizedEmail = email.trim().toLowerCase();
    try {
      const { error: subscribeError } = await supabase
        .from("newsletter_subscribers")
        .insert({ email: normalizedEmail });

      const alreadySubscribed = subscribeError?.code === "23505";
      if (subscribeError && !alreadySubscribed) {
        console.error(
          "Could not save newsletter subscription:",
          subscribeError,
        );
        setError(
          subscribeError.code === "42P01" || subscribeError.code === "PGRST205"
            ? "Newsletter signup is not set up yet. Please try again later."
            : "We couldn’t save your email. Please try again.",
        );
        return;
      }

      const { error: welcomeError } = await supabase.functions.invoke(
        "newsletter-welcome",
        { body: { email: normalizedEmail } },
      );
      if (welcomeError) {
        console.error("Could not send newsletter welcome email:", welcomeError);
        setStatus(
          "You're subscribed, but we couldn't send the welcome email. Please try again later.",
        );
        setEmail("");
        return;
      }

      setStatus(
        alreadySubscribed
          ? "You're already on the list. Check your inbox for our welcome note."
          : "Thanks — you're on the list. Check your inbox for a welcome email.",
      );
      setEmail("");
    } catch (subscribeError) {
      console.error("Newsletter subscription request failed:", subscribeError);
      setError(
        "We couldn’t save your email. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <footer className="site-footer">
      <section className="footer-newsletter">
        <div>
          <h2>
            A LITTLE LESS NOISE.
            <br />A LITTLE MORE YOU.
          </h2>
          <p>New pieces, considered notes. Straight to your inbox.</p>
        </div>
        <form onSubmit={submit} className="newsletter-form">
          <label className="sr-only" htmlFor="newsletter-email">
            Email address
          </label>
          <input
            id="newsletter-email"
            type="email"
            name="email"
            required
            maxLength={254}
            placeholder="Your email address"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={submitting}
          />
          <button
            type="submit"
            aria-label="Join the newsletter"
            disabled={submitting}
          >
            {submitting ? "…" : <ArrowRight />}
          </button>
          <span className="form-message" aria-live="polite" role="status">
            {status}
          </span>
          {error && (
            <span className="form-message error-message" role="alert">
              {error}
            </span>
          )}
        </form>
      </section>
      <div className="footer-main">
        <div className="footer-brand">
          <Link to="/" className="wordmark">
            SIMPLECOTT<span>®</span>
          </Link>
          <p>Simple. Sharp. Confident.</p>
          <p className="footer-small">
            Modern menswear for wherever the day takes you.
          </p>
        </div>
        <div className="footer-col">
          <h3>Shop</h3>
          <Link to="/shop">All clothing</Link>
          <Link to="/shop?sort=new">New arrivals</Link>
          <Link to="/collections">Collections</Link>
          <Link to="/shop?sale=true">Sale</Link>
        </div>
        <div className="footer-col">
          <h3>Help</h3>
          <Link to="/about#delivery">Delivery & returns</Link>
          <Link to="/about#size">Size guide</Link>
          <Link to="/account">Your account</Link>
          <Link to="/cart">Your bag</Link>
        </div>
        <div className="footer-col">
          <h3>Simplecott</h3>
          <Link to="/about">Our story</Link>
          <Link to="/about#philosophy">Our point of view</Link>
          <a href="mailto:hello@simplecott.example">Get in touch</a>
          <a href="https://www.instagram.com/" target="_blank" rel="noreferrer">
            Instagram <ArrowUpRightIcon />
          </a>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} SIMPLECOTT. MADE FOR THE EVERYDAY.</span>
        <div className="payment-marks" aria-label="Order method">
          <span>WHATSAPP ORDERS</span>
          <span>PAYMENT CONFIRMED IN CHAT</span>
        </div>
      </div>
    </footer>
  );
}

function ArrowUpRightIcon() {
  return <ArrowRight className="arrow-up-right" size={13} />;
}

function Toast() {
  const { toast } = useStore();
  return toast ? (
    <div className="toast" role="status">
      <Check size={15} />
      {toast}
    </div>
  ) : null;
}

function Shell({ children }) {
  const location = useLocation();
  const isFullscreenRoute = location.pathname === "/welcome";

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [location.pathname, location.search]);

  return (
    <>
      {!isFullscreenRoute && <Header />}
      <main
        className={
          isFullscreenRoute ? "shell-main fullscreen-route" : "shell-main"
        }
      >
        {children}
      </main>
      {!isFullscreenRoute && <Footer />}
      <Toast />
    </>
  );
}

function SectionTitle({ title, detail, to, link = "View all" }) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      <div className="section-title-side">
        {detail && <p>{detail}</p>}
        {to && (
          <Link className="text-action" to={to}>
            {link} <ArrowRight size={17} />
          </Link>
        )}
      </div>
    </div>
  );
}

function ProductCard({ product, index = 0 }) {
  const { wishlist, toggleWishlist, addToCart, user } = useStore();
  const [quickOpen, setQuickOpen] = useState(false);
  const [size, setSize] = useState(product.sizes[0] || "");
  const [colorIndex, setColorIndex] = useState(0);
  const navigate = useNavigate();

  const ensureSignedIn = (
    source,
    pendingProduct,
    pendingSize,
    pendingColor,
    pendingQuantity,
  ) => {
    if (user) return true;
    if (pendingProduct) {
      queuePendingBagItem(
        pendingProduct,
        pendingSize,
        pendingColor,
        pendingQuantity,
      );
    }
    navigate(
      `/account?return=${encodeURIComponent("/cart")}&source=${encodeURIComponent(source)}`,
    );
    return false;
  };

  return (
    <article className={`product-card product-reveal reveal-${index % 4}`}>
      <div className="product-visual">
        <Link
          to={`/products/${product.id}`}
          className="product-photo-link"
          aria-label={`View ${product.name}`}
        >
          <img
            src={product.image}
            alt={`${product.name} in ${product.colorNames[colorIndex]}`}
            loading={index > 3 ? "lazy" : "eager"}
          />
          <img
            className="product-photo-hover"
            src={product.secondImage}
            alt=""
            loading="lazy"
          />
        </Link>
        {product.badge && (
          <span className="product-badge">{product.badge}</span>
        )}
        <button
          className={`heart-button ${wishlist.includes(product.id) ? "is-saved" : ""}`}
          aria-label={
            wishlist.includes(product.id)
              ? `Remove ${product.name} from saved pieces`
              : `Save ${product.name}`
          }
          onClick={() => toggleWishlist(product)}
        >
          <Heart
            fill={wishlist.includes(product.id) ? "currentColor" : "none"}
          />
        </button>
        <div className={`quick-add-panel ${quickOpen ? "expanded" : ""}`}>
          {quickOpen && (
            <div className="quick-sizes" aria-label="Select a size">
              {product.sizes.map((item) => (
                <button
                  key={item}
                  className={size === item ? "chosen" : ""}
                  onClick={() => setSize(item)}
                  aria-pressed={size === item}
                >
                  {item}
                </button>
              ))}
            </div>
          )}
          <button
            className="quick-add-button"
            onClick={() => {
              if (!quickOpen) {
                setQuickOpen(true);
                return;
              }

              if (
                !ensureSignedIn(
                  "quick-add",
                  product,
                  size,
                  product.colorNames[colorIndex],
                  1,
                )
              )
                return;
              addToCart(product, size, product.colorNames[colorIndex]);
              setQuickOpen(false);
              navigate("/cart");
            }}
          >
            {quickOpen ? "Add selected size" : "Quick add"} <Plus size={15} />
          </button>
        </div>
      </div>
      <div className="product-meta">
        <div>
          <Link to={`/products/${product.id}`} className="product-name">
            {product.name}
          </Link>
          <p className="product-category">{product.category}</p>
        </div>
        <span className="product-price">{naira(product.price)}</span>
      </div>
      <div className="swatches" aria-label={`${product.name} colours`}>
        {product.colors.map((color, index) => (
          <button
            key={color}
            className={`swatch ${colorIndex === index ? "selected" : ""}`}
            style={{ "--swatch": color }}
            aria-label={product.colorNames[index]}
            aria-pressed={colorIndex === index}
            onClick={() => setColorIndex(index)}
          />
        ))}
        <span className="color-label">{product.colorNames[colorIndex]}</span>
      </div>
    </article>
  );
}

function ProductGrid({
  items,
  emptyText = "No pieces found. Try changing your filters.",
}) {
  return items.length ? (
    <div className="product-grid">
      {items.map((product, index) => (
        <ProductCard key={product.id} product={product} index={index} />
      ))}
    </div>
  ) : (
    <div className="empty-state">
      <p>{emptyText}</p>
      <Link className="button button-dark" to="/shop">
        Browse all clothing <ArrowRight size={16} />
      </Link>
    </div>
  );
}

function TraditionalWearGallery() {
  return (
    <div className="traditional-groups">
      {traditionalWear.map((group) => (
        <article className="traditional-group" key={group.name}>
          <div className="traditional-group-heading">
            <h3>{group.name}</h3>
            <Link
              className="text-action"
              to={`/shop?category=${encodeURIComponent(group.name)}`}
            >
              Shop {group.name} <ArrowRight size={15} />
            </Link>
          </div>
          <div className="traditional-image-grid">
            {group.images.map((image) => (
              <Link
                className="traditional-image"
                key={image.src}
                to={`/shop?category=${encodeURIComponent(group.name)}`}
                aria-label={`Shop ${group.name}: ${image.alt}`}
              >
                <img src={image.src} alt={image.alt} loading="lazy" />
              </Link>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

function SeasonBanner() {
  return (
    <section className="season-banner">
      <img
        src={resolveProductImage("hero-bg.jpg")}
        alt="Layered pieces from the Simplecott Autumn collection"
        loading="lazy"
      />
      <div className="season-shade" />
      <div className="season-copy">
        <span className="season-brand">
          SIMPLECOTT <b>/</b> AUTUMN 2026
        </span>
        <h2>
          Built for the city.
          <br />
          Designed for everywhere.
        </h2>
        <Link to="/collections" className="button button-light">
          Explore the collection <ArrowRight size={16} />
        </Link>
      </div>
      <span className="season-caption">A NEW SEASON IN GOOD FORM.</span>
    </section>
  );
}

function Home() {
  const { catalog } = useStore();
  const heroSlides = [
    {
      src: "/hero-bgg.jpg",
      alt: "Simplecott red blazer hero background",
      label: "CITY TO WHEREVER",
      index: "01",
      text: "THE EVERYDAY, RECONSIDERED",
    },
    {
      src: "/hero-bg.jpg",
      alt: "Simplecott front-view hero background",
      label: "THE NEW STANDARD",
      index: "02",
      text: "GOOD THINGS, WORN ON REPEAT",
    },
    {
      src: "/hero-bg3.jpg",
      alt: "Simplecott styling hero background",
      label: "THE JOURNEY CONTINUES",
      index: "03",
      text: "BUILT FOR EVERYDAY MOVEMENT",
    },
  ];

  const [activeSlide, setActiveSlide] = useState(0);
  const bestSellerItems = catalog.filter((product) => product.bestSeller);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % heroSlides.length);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [heroSlides.length]);

  return (
    <div className="home-page">
      <section className="home-hero">
        {heroSlides.map((slide, index) => (
          <img
            key={slide.src}
            className={`home-hero-image ${index === activeSlide ? "is-active" : ""}`}
            src={slide.src}
            alt={slide.alt}
            fetchpriority={index === 0 ? "high" : undefined}
          />
        ))}
        <div className="hero-gradient" />
        <div className="hero-side-note">
          {heroSlides[activeSlide].label} <span>·</span> SC—26
        </div>
        <div className="hero-copy">
          <h1>
            SIMPLICITY,
            <br />
            WITH ATTITUDE.
          </h1>
          <p>
            Modern menswear designed for men who don't need to try too hard.
          </p>
          <div className="hero-actions">
            <Link to="/shop?sort=new" className="button button-light">
              Shop new arrivals <ArrowRight size={16} />
            </Link>
            <Link to="/collections" className="button button-outline-light">
              Explore collection
            </Link>
          </div>
        </div>
        <div className="hero-index">
          <span>{heroSlides[activeSlide].index}</span>
          <span className="hero-index-line" />
          <span>{heroSlides[activeSlide].text}</span>
        </div>
        <a
          href="#new-arrivals"
          className="hero-scroll"
          aria-label="Scroll to new arrivals"
        >
          <ArrowDownRight />
        </a>
      </section>

      <section className="category-section page-pad">
        <SectionTitle
          title="Made to move with you."
          detail="The pieces that make getting dressed easy."
        />
        <div className="category-ribbon">
          {categories.map((category, index) => (
            <Link
              key={category.name}
              to={`/shop?category=${encodeURIComponent(category.name)}`}
              className={`category-tile category-tile-${index + 1}`}
            >
              <img
                src={category.image}
                alt=""
                style={{ objectPosition: category.position }}
                loading="lazy"
              />
              <span>
                {category.name}
                <ArrowUpRightIcon />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="traditional-section page-pad">
        <SectionTitle
          title="Traditional, reimagined."
          detail="A closer look at our Agbada and Senator styles."
        />
        <TraditionalWearGallery />
      </section>

      <section id="new-arrivals" className="arrivals-section page-pad">
        <SectionTitle
          title="Just landed."
          detail="New pieces. No unnecessary noise."
          to="/shop?sort=new"
          link="Shop new arrivals"
        />
        <ProductGrid items={catalog} />
      </section>

      <section className="lookbook-section">
        <div className="lookbook-image-wrap">
          <img
            src={resolveProductImage("simple collection 1.jpg")}
            alt="Everyday menswear worn with an easy, confident silhouette"
            loading="lazy"
          />
          <span className="image-caption">SC—26 / ON THE MOVE</span>
        </div>
        <div className="lookbook-copy">
          <h2>THE NEW STANDARD OF EVERYDAY MENSWEAR.</h2>
          <p>
            Not more. Just better thought through. Pieces that work hard, wear
            easy and feel like you from the first time on.
          </p>
          <Link className="text-action" to="/collections">
            Discover the collection <ArrowRight size={17} />
          </Link>
          <div className="lookbook-product-note">
            <span className="note-dot" /> THE EVERYDAY UNIFORM{" "}
            <span>SHIRTS · LAYERS · ESSENTIALS</span>
          </div>
        </div>
      </section>

      <section className="bestseller-section page-pad">
        <SectionTitle
          title="The ones you come back to."
          detail="Everyday favourites, on repeat."
          to="/shop"
        />
        <ProductGrid items={bestSellerItems.slice(0, 4)} />
      </section>

      <section className="manifesto-section">
        <div className="manifesto-word">
          LESS NOISE.
          <br />
          <span>MORE STYLE.</span>
        </div>
        <div className="manifesto-copy">
          <p>
            We believe what you wear should feel like an extension of who you
            are. No noise. No fuss. Just well-considered pieces that work hard,
            wear easy and feel right from day one.
          </p>
          <Link to="/about" className="text-action">
            A little about us <ArrowRight size={17} />
          </Link>
        </div>
        <div className="manifesto-mark">
          S<span>.</span>C
        </div>
      </section>

      <section className="home-lower-pair">
        <Link className="lower-panel lower-panel-image" to="/collections">
          <img
            src={resolveProductImage("simple collection 2.jpg")}
            alt="A city look, worn your own way"
            loading="lazy"
          />
          <span>
            Find your everyday <ArrowUpRightIcon />
          </span>
        </Link>
        <div className="lower-panel lower-panel-copy">
          <h2>
            GET DRESSED.
            <br />
            GET OUT THERE.
          </h2>
          <p>Good clothes have places to be.</p>
          <Link className="text-action" to="/shop">
            Find your next favourite <ArrowRight size={17} />
          </Link>
        </div>
      </section>
    </div>
  );
}

function PageHeading({ title, copy }) {
  return (
    <section className="page-heading">
      <div className="page-heading-content">
        <h1>{title}</h1>
        {copy && <p>{copy}</p>}
      </div>
    </section>
  );
}

function Shop() {
  const { catalog } = useStore();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const initialCategory = params.get("category") || "All clothing";
  const [category, setCategory] = useState(initialCategory);
  const [query, setQuery] = useState(params.get("q") || "");
  const [sort, setSort] = useState(
    params.get("sort") === "new" ? "new" : "featured",
  );
  const [maxPrice, setMaxPrice] = useState(null);
  const [sizes, setSizes] = useState([]);
  const [colors, setColors] = useState([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    setCategory(params.get("category") || "All clothing");
    setQuery(params.get("q") || "");
    setSort(params.get("sort") === "new" ? "new" : "featured");
  }, [location.search, params]);
  const categoryOptions = [
    "All clothing",
    ...new Set(catalog.map((product) => product.category)),
  ];
  const priceCeiling = 1_000_000;
  const colorOptions = [
    ...new Set(catalog.flatMap((product) => product.colorNames)),
  ].filter(
    (color) => !["black", "cream", "sand"].includes(color.trim().toLowerCase()),
  );
  const shown = catalog
    .filter((product) => {
      const matchesCategory =
        category === "All clothing" || product.category === category;
      const matchesQuery =
        `${product.name} ${product.category} ${product.colorNames.join(" ")}`
          .toLowerCase()
          .includes(query.toLowerCase());
      const matchesSize =
        sizes.length === 0 ||
        sizes.some((size) => product.sizes.includes(size));
      const matchesColor =
        colors.length === 0 ||
        colors.some((color) => product.colorNames.includes(color));
      return (
        matchesCategory &&
        matchesQuery &&
        matchesSize &&
        matchesColor &&
        product.price <= (maxPrice ?? priceCeiling)
      );
    })
    .sort((a, b) =>
      sort === "price-low"
        ? a.price - b.price
        : sort === "price-high"
          ? b.price - a.price
          : sort === "new"
            ? (Date.parse(b.createdAt || "") || 0) -
                (Date.parse(a.createdAt || "") || 0) ||
              catalog.indexOf(a) - catalog.indexOf(b)
            : catalog.indexOf(a) - catalog.indexOf(b),
    );
  const isSalePage = params.get("sale") === "true";
  const visibleCount = isSalePage ? catalog.length : shown.length;

  const toggle = (values, setValues, value) =>
    setValues(
      values.includes(value)
        ? values.filter((item) => item !== value)
        : [...values, value],
    );
  const clear = () => {
    setCategory("All clothing");
    setQuery("");
    setMaxPrice(null);
    setSizes([]);
    setColors([]);
    setSort("featured");
    navigate("/shop", { replace: true });
  };

  return (
    <div className="shop-page">
      <PageHeading
        title="Clothing, without the noise."
        copy="Considered pieces for wherever the day takes you."
      />
      <div className="shop-layout page-pad">
        <aside
          className={`filter-panel ${filtersOpen ? "filter-open" : ""}`}
          aria-label="Product filters"
        >
          <div className="filter-heading">
            <span>Refine your search</span>
            <button className="text-action" onClick={clear}>
              Clear all
            </button>
            <button
              className="icon-button filter-close"
              aria-label="Close filters"
              onClick={() => setFiltersOpen(false)}
            >
              <X />
            </button>
          </div>
          <fieldset>
            <legend>Category</legend>
            {categoryOptions.map((item) => (
              <label className="filter-option" key={item}>
                <input
                  type="radio"
                  name="category"
                  checked={category === item}
                  onChange={() => setCategory(item)}
                />
                {item}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>
              Price <span>Up to {naira(maxPrice ?? priceCeiling)}</span>
            </legend>
            <input
              aria-label="Maximum price"
              className="price-range"
              type="range"
              min="30000"
              max={priceCeiling}
              step="5000"
              value={maxPrice ?? priceCeiling}
              onChange={(event) => setMaxPrice(Number(event.target.value))}
            />
            <div className="range-labels">
              <span>₦30,000</span>
              <span>{naira(priceCeiling)}</span>
            </div>
          </fieldset>
          <fieldset>
            <legend>Size</legend>
            <div className="size-filters">
              {["S", "M", "L", "XL", "XXL"].map((size) => (
                <button
                  key={size}
                  className={sizes.includes(size) ? "selected" : ""}
                  aria-pressed={sizes.includes(size)}
                  onClick={() => toggle(sizes, setSizes, size)}
                >
                  {size}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Colour</legend>
            {colorOptions.map((color) => (
              <label className="filter-option" key={color}>
                <input
                  type="checkbox"
                  checked={colors.includes(color)}
                  onChange={() => toggle(colors, setColors, color)}
                />
                {color}
              </label>
            ))}
          </fieldset>
          <button
            className="button button-dark filter-done"
            onClick={() => setFiltersOpen(false)}
          >
            Show {shown.length} pieces
          </button>
        </aside>
        <section className="shop-results">
          <div className="shop-toolbar">
            <div>
              <span className="shop-count">{visibleCount} pieces</span>
              <span className="shop-category-label">{category}</span>
            </div>
            <div className="shop-controls">
              <button
                className="filter-trigger"
                onClick={() => setFiltersOpen(true)}
              >
                <SlidersHorizontal size={16} /> Filters
              </button>
              <form
                className="shop-search"
                onSubmit={(event) => event.preventDefault()}
              >
                <Search size={16} />
                <label className="sr-only" htmlFor="shop-search">
                  Search this collection
                </label>
                <input
                  id="shop-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search pieces"
                />
              </form>
              <label className="sort-control">
                <span>Sort by</span>
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value)}
                >
                  <option value="featured">Featured</option>
                  <option value="new">New arrivals</option>
                  <option value="price-low">Price: low to high</option>
                  <option value="price-high">Price: high to low</option>
                </select>
                <ChevronDown size={14} />
              </label>
            </div>
          </div>
          {isSalePage ? (
            <ProductGrid
              items={catalog}
              emptyText="No products are available yet."
            />
          ) : (
            <ProductGrid items={shown} />
          )}
        </section>
      </div>
      <div
        className={`mobile-filter-scrim ${filtersOpen ? "visible" : ""}`}
        onClick={() => setFiltersOpen(false)}
      />
    </div>
  );
}

function ProductPage() {
  const { slug } = useParams();
  const { catalog, addToCart, wishlist, toggleWishlist, user } = useStore();
  const product = catalog.find((item) => String(item.id) === slug);
  const navigate = useNavigate();
  const [size, setSize] = useState("");
  const [colorIndex, setColorIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [guideOpen, setGuideOpen] = useState(false);
  const [reviewSent, setReviewSent] = useState(false);

  if (!product) return <NotFound />;

  const addSelected = (checkout = false) => {
    if (!size) {
      document
        .getElementById("size-options")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (!user) {
      queuePendingBagItem(
        product,
        size,
        product.colorNames[colorIndex],
        quantity,
      );
      navigate(
        `/account?return=${encodeURIComponent(checkout ? "/checkout" : "/products/" + product.id)}&source=${encodeURIComponent(checkout ? "buy-now" : "add-to-bag")}`,
      );
      return;
    }

    addToCart(product, size, product.colorNames[colorIndex], quantity);
    navigate(checkout ? "/checkout" : "/cart");
  };

  return (
    <div className="product-page page-pad">
      <div className="breadcrumbs">
        <Link to="/">Home</Link>
        <ChevronRight size={13} />
        <Link to={`/shop?category=${encodeURIComponent(product.category)}`}>
          {product.category}
        </Link>
        <ChevronRight size={13} />
        <span>{product.name}</span>
      </div>
      <div className="product-detail-layout">
        <div className="detail-gallery">
          <figure className="detail-image detail-image-tall">
            <img
              src={product.image}
              alt={`${product.name} in ${product.colorNames[colorIndex]}`}
            />
          </figure>
          <figure className="detail-image">
            <img
              src={product.secondImage}
              alt={`${product.name}, alternate view`}
              loading="lazy"
            />
          </figure>
          <div className="detail-photo-note">
            <span>SIMPLECOTT / EVERYDAY FORM</span>
            <span>IMAGES ARE EDITORIAL PREVIEW</span>
          </div>
        </div>
        <section className="detail-info">
          <p className="detail-category">
            {product.category} <span>·</span> EVERYDAY SERIES
          </p>
          <h1>{product.name}</h1>
          <p className="detail-price">{naira(product.price)}</p>
          <p className="detail-description">{product.description}</p>
          <div className="detail-option">
            <div className="option-title">
              <span>Colour</span>
              <span>{product.colorNames[colorIndex]}</span>
            </div>
            <div className="detail-swatches">
              {product.colors.map((color, index) => (
                <button
                  key={color}
                  className={`swatch large ${colorIndex === index ? "selected" : ""}`}
                  style={{ "--swatch": color }}
                  aria-label={product.colorNames[index]}
                  aria-pressed={colorIndex === index}
                  onClick={() => setColorIndex(index)}
                />
              ))}
            </div>
          </div>
          <div className="detail-option" id="size-options">
            <div className="option-title">
              <span>Choose your size</span>
              <button
                className="text-action size-guide-link"
                onClick={() => setGuideOpen(!guideOpen)}
              >
                Size guide{" "}
                {guideOpen ? <Minus size={14} /> : <Plus size={14} />}
              </button>
            </div>
            <div className="detail-sizes">
              {product.sizes.map((item) => (
                <button
                  key={item}
                  className={size === item ? "selected" : ""}
                  aria-pressed={size === item}
                  onClick={() => setSize(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            {guideOpen && (
              <div className="size-guide" id="size">
                <strong>A considered fit.</strong>
                <p>
                  Our pieces are designed for an easy, relaxed fit. Between
                  sizes? Choose your usual size for the intended shape, or size
                  down for a closer fit.
                </p>
                <span>
                  PREVIEW GUIDANCE · CHEST: S 36–38" · M 38–40" · L 40–42" · XL
                  42–44"
                </span>
              </div>
            )}
          </div>
          <div className="purchase-row">
            <div className="quantity-control" aria-label="Quantity">
              <button
                aria-label="Decrease quantity"
                onClick={() => setQuantity(Math.max(1, quantity - 1))}
              >
                <Minus size={14} />
              </button>
              <span>{quantity}</span>
              <button
                aria-label="Increase quantity"
                onClick={() => setQuantity(quantity + 1)}
              >
                <Plus size={14} />
              </button>
            </div>
            <button
              className="button button-dark add-to-bag"
              onClick={() => addSelected()}
            >
              Add to bag <ShoppingBag size={16} />
            </button>
            <button
              className={`heart-button detail-heart ${wishlist.includes(product.id) ? "is-saved" : ""}`}
              aria-label={
                wishlist.includes(product.id)
                  ? "Remove from saved pieces"
                  : "Save for later"
              }
              onClick={() => toggleWishlist(product)}
            >
              <Heart
                fill={wishlist.includes(product.id) ? "currentColor" : "none"}
              />
            </button>
          </div>
          <button
            className={`button button-outline-dark buy-now`}
            onClick={() => addSelected(true)}
          >
            Buy now <ArrowRight size={16} />
          </button>
          {!size && (
            <p className="size-prompt">
              Choose a size to add this piece to your bag.
            </p>
          )}
          <div className="detail-accordions">
            <details open>
              <summary>
                Details & fit <ChevronDown size={16} />
              </summary>
              <p>{product.details}</p>
              <p>{product.fabric}. Designed for easy, repeat wear.</p>
            </details>
            <details id="delivery">
              <summary>
                Delivery & returns <ChevronDown size={16} />
              </summary>
              <p>
                Orders over ₦150,000 qualify for free delivery. Delivery details
                and returns timing are part of this storefront preview and will
                be confirmed before launch.
              </p>
            </details>
            <details>
              <summary>
                Reviews <ChevronDown size={16} />
              </summary>
              <p>
                No customer reviews are shown in this preview. Be the first to
                share your experience.
              </p>
              <form
                className="review-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  setReviewSent(true);
                }}
              >
                <label htmlFor="review-email">
                  Email for a review invitation
                </label>
                <div>
                  <input
                    id="review-email"
                    type="email"
                    required
                    placeholder="Your email address"
                  />
                  <button className="text-action" type="submit">
                    Notify me
                  </button>
                </div>
                {reviewSent && (
                  <span className="inline-success">
                    Thanks. This preview doesn't send emails.
                  </span>
                )}
              </form>
            </details>
          </div>
        </section>
      </div>
      <section className="related-section">
        <SectionTitle
          title="Goes well with."
          detail="Good things, worn together."
          to="/shop"
        />
        <ProductGrid
          items={catalog.filter((item) => item.id !== product.id).slice(0, 4)}
        />
      </section>
    </div>
  );
}

function Collections() {
  return (
    <div className="collections-page">
      <SeasonBanner />
      <section className="collection-index page-pad">
        <SectionTitle
          title="Find your own rhythm."
          detail="A point of view, not a dress code."
        />
        <div className="collections-grid">
          {collections.map((collection, index) => (
            <Link
              className={`collection-card collection-card-${index + 1}`}
              key={collection.title}
              to={`/shop?category=${encodeURIComponent(collection.category)}`}
            >
              <div className="collection-card-image">
                <img src={collection.image} alt="" loading="lazy" />
                <span className="collection-number">S/C — 0{index + 1}</span>
                <span className="collection-arrow">
                  <ArrowUpRightIcon />
                </span>
              </div>
              <div className="collection-card-meta">
                <div>
                  <h2>{collection.title}</h2>
                  <p>{collection.subtitle}</p>
                </div>
                <span>
                  EXPLORE <ArrowRight size={15} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
      <section className="collection-statement">
        <h2>
          BUILT FOR THE CITY.
          <br />
          DESIGNED FOR EVERYWHERE.
        </h2>
        <p>Wear them your way. That's the whole point.</p>
        <Link to="/shop" className="button button-light">
          Find your everyday <ArrowRight size={16} />
        </Link>
      </section>
    </div>
  );
}

function About() {
  return (
    <div className="about-page">
      <PageHeading
        title={
          <>
            Less to say.
            <br />
            More to wear.
          </>
        }
        copy="SIMPLECOTT makes modern menswear for men who know themselves."
      />
      <section id="philosophy" className="about-opening page-pad">
        <h2>STYLE DOESN'T NEED TO SHOUT.</h2>
        <div>
          <p>Simple. Sharp. Confident.</p>
          <p>
            We started with one thought: the best pieces in your wardrobe aren't
            the ones you think about. They're the ones you just reach for. So we
            design around real life — easy shapes, considered details and room
            to make it your own.
          </p>
          <p>
            No complicated rules. No more than you need. Just a good place to
            start, every day.
          </p>
        </div>
      </section>
      <section className="about-image-band">
        <img
          src={resolveProductImage("hero-bg3.jpg")}
          alt="A quiet, confident city look"
          loading="lazy"
        />
        <div>
          <span>OUR PHILOSOPHY</span>
          <h2>
            LESS NOISE.
            <br />
            MORE STYLE.
          </h2>
        </div>
      </section>
      <section className="about-values page-pad">
        <div className="about-value">
          <h3>IDENTITY</h3>
          <p>
            Who you are comes first. What you wear should leave room for that.
          </p>
        </div>
        <div className="about-value">
          <h3>DESIGN</h3>
          <p>
            Clear lines. Easy proportions. Useful details that earn their place.
          </p>
        </div>
        <div className="about-value">
          <h3>CRAFT</h3>
          <p>
            Care lives in the decisions you don't notice at first — and
            appreciate every time after.
          </p>
        </div>
        <div className="about-value">
          <h3>THE VISION</h3>
          <p>A wardrobe with fewer questions and more days lived in it.</p>
        </div>
      </section>
      <section className="about-closing">
        <div>
          <h2>
            GOOD CLOTHES.
            <br />
            NO BIG SPEECH.
          </h2>
          <p>
            Browse the Agbada and Senator styles currently available. Send an
            order through WhatsApp and SIMPLECOTT will confirm availability,
            delivery, and payment details with you.
          </p>
          <Link to="/shop" className="button button-dark">
            See the pieces <ArrowRight size={16} />
          </Link>
        </div>
        <img
          src={resolveProductImage("simple collection 3.jpg")}
          alt="Everyday clothing, with space to make it your own"
          loading="lazy"
        />
      </section>
      <div id="size" className="sr-only">
        Size guidance is available on each product page.
      </div>
      <div id="delivery" className="sr-only">
        Delivery terms will be confirmed before launch.
      </div>
    </div>
  );
}

function CartLine({ item }) {
  const { catalog, updateQuantity } = useStore();
  const product = catalog.find((piece) => piece.id === item.id);
  if (!product) return null;
  const cartImage = product.image;
  return (
    <article className="cart-line">
      <Link to={`/products/${product.id}`} className="cart-line-image">
        <img src={cartImage} alt="" />
      </Link>
      <div className="cart-line-info">
        <Link className="cart-line-name" to={`/products/${product.id}`}>
          {product.name}
        </Link>
        <span>
          {item.color} / Size {item.size}
        </span>
        <span>{naira(product.price)}</span>
        <div className="cart-line-controls">
          <div className="quantity-control">
            <button
              aria-label={`Decrease ${product.name} quantity`}
              onClick={() =>
                updateQuantity(
                  item.id,
                  item.size,
                  item.color,
                  item.quantity - 1,
                )
              }
            >
              <Minus size={13} />
            </button>
            <span>{item.quantity}</span>
            <button
              aria-label={`Increase ${product.name} quantity`}
              onClick={() =>
                updateQuantity(
                  item.id,
                  item.size,
                  item.color,
                  item.quantity + 1,
                )
              }
            >
              <Plus size={13} />
            </button>
          </div>
          <button
            className="remove-link"
            onClick={() => updateQuantity(item.id, item.size, item.color, 0)}
          >
            Remove
          </button>
        </div>
      </div>
      <span className="cart-line-total">
        {naira(product.price * item.quantity)}
      </span>
    </article>
  );
}

function useCartTotals() {
  const { cart, catalog } = useStore();
  const subtotal = cart.reduce((sum, item) => {
    const product = catalog.find((piece) => piece.id === item.id);
    return sum + (product ? product.price * item.quantity : 0);
  }, 0);
  const shipping = subtotal === 0 || subtotal >= 150000 ? 0 : 5000;
  return { subtotal, shipping };
}

function Cart() {
  const { cart, catalog, user } = useStore();
  const { subtotal, shipping } = useCartTotals();
  const [promo, setPromo] = useState("");
  const [promoApplied, setPromoApplied] = useState(false);
  const [promoError, setPromoError] = useState("");
  const discount = promoApplied ? Math.round(subtotal * 0.1) : 0;
  const applyPromo = (event) => {
    event.preventDefault();
    if (promo.trim().toUpperCase() === "SIMPLE10") {
      setPromoApplied(true);
      setPromoError("");
    } else {
      setPromoApplied(false);
      setPromoError("That preview code isn’t recognised. Try SIMPLE10.");
    }
  };
  return (
    <div className="cart-page page-pad">
      <div className="cart-page-heading">
        <h1>Your bag.</h1>
        <Link to="/shop" className="text-action">
          <ArrowLeft size={16} /> Keep looking
        </Link>
      </div>
      {!cart.length ? (
        <div className="cart-empty">
          <ShoppingBag size={31} strokeWidth={1.2} />
          <h2>Room for something good.</h2>
          <p>
            Your bag is taking a breather. Find a piece that feels like you.
          </p>
          <Link to="/shop" className="button button-dark">
            Shop all clothing <ArrowRight size={16} />
          </Link>
        </div>
      ) : (
        <div className="cart-layout">
          <section className="cart-items">
            <div className="cart-column-label">
              <span>Piece</span>
              <span>Total</span>
            </div>
            {cart.map((item) => (
              <CartLine
                key={`${item.id}-${item.size}-${item.color}`}
                item={item}
              />
            ))}
            <p className="cart-dispatch">
              Orders over ₦150,000 qualify for free delivery.
            </p>
          </section>
          <aside className="cart-summary">
            <h2>Order summary</h2>
            <div className="summary-row">
              <span>Subtotal</span>
              <span>{naira(subtotal)}</span>
            </div>
            <div className="summary-row">
              <span>Estimated delivery</span>
              <span>{shipping ? naira(shipping) : "Complimentary"}</span>
            </div>
            {discount > 0 && (
              <div className="summary-row discount-row">
                <span>Code · SIMPLE10</span>
                <span>−{naira(discount)}</span>
              </div>
            )}
            <form className="promo-form" onSubmit={applyPromo}>
              <label htmlFor="promo-code">Have a code?</label>
              <div>
                <input
                  id="promo-code"
                  value={promo}
                  onChange={(event) => setPromo(event.target.value)}
                  placeholder="Enter code"
                />
                <button type="submit">Apply</button>
              </div>
              <span className="form-message error-message">{promoError}</span>
              {promoApplied && (
                <span className="inline-success">
                  Code SIMPLE10 applied: 10% off.
                </span>
              )}
            </form>
            <div className="summary-total">
              <span>
                Total <small>NGN</small>
              </span>
              <strong>{naira(subtotal + shipping - discount)}</strong>
            </div>
            <Link
              to={
                user
                  ? promoApplied
                    ? "/checkout?promo=SIMPLE10"
                    : "/checkout"
                  : `/account?return=${encodeURIComponent(
                      promoApplied ? "/checkout?promo=SIMPLE10" : "/checkout",
                    )}&source=checkout`
              }
              className="button button-dark checkout-button"
            >
              Continue to checkout <ArrowRight size={16} />
            </Link>
            <p className="checkout-note">
              Send your order directly to SIMPLECOTT on WhatsApp.
            </p>
          </aside>
        </div>
      )}
      {!!cart.length && (
        <section className="cart-recommend">
          <SectionTitle title="A good addition." to="/shop" />
          <ProductGrid
            items={catalog
              .filter((product) => !cart.some((item) => item.id === product.id))
              .slice(0, 3)}
          />
        </section>
      )}
    </div>
  );
}

function Checkout() {
  const { cart, catalog, user, authLoading } = useStore();
  const { subtotal, shipping } = useCartTotals();
  const [busy, setBusy] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [searchParams] = useSearchParams();
  const promo = searchParams.get("promo") === "SIMPLE10" ? "SIMPLE10" : "";
  const discount = promo ? Math.round(subtotal * 0.1) : 0;
  const total = subtotal + shipping - discount;

  const sendOrderToWhatsApp = (event) => {
    event.preventDefault();
    setPaymentError("");

    if (!/^\d{8,15}$/.test(OWNER_WHATSAPP_NUMBER)) {
      setPaymentError(
        "WhatsApp ordering is temporarily unavailable. Please contact SIMPLECOTT.",
      );
      return;
    }

    const formData = new FormData(event.currentTarget);
    const delivery = Object.fromEntries(formData.entries());
    const orderReference = `SC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const orderItems = cart
      .map((item) => {
        const product = catalog.find((piece) => piece.id === item.id);
        if (!product) return null;
        const productImage = resolveAbsoluteProductImage(product.image);
        return `• ${product.name} — Qty ${item.quantity}, Size ${item.size}, Color ${item.color} — ${naira(product.price * item.quantity)}${productImage ? `\n  Image: ${productImage}` : ""}`;
      })
      .filter(Boolean)
      .join("\n");

    const uniqueProductImages = [
      ...new Set(
        cart
          .map((item) => catalog.find((piece) => piece.id === item.id)?.image)
          .filter(Boolean)
          .map((image) => resolveAbsoluteProductImage(image))
          .filter(Boolean),
      ),
    ];

    const address = [
      delivery.address,
      delivery.city,
      delivery.state,
      delivery.postcode,
      delivery.country,
    ]
      .filter(Boolean)
      .join(", ");

    const message = [
      "Hello SIMPLECOTT, I would like to place this order:",
      `Order reference: ${orderReference}`,
      "",
      "Items:",
      orderItems || "Order items unavailable",
      "",
      ...(uniqueProductImages.length
        ? [
            "Product images:",
            ...uniqueProductImages.map((url, index) => `${index + 1}. ${url}`),
            "",
          ]
        : []),
      `Subtotal: ${naira(subtotal)}`,
      `Delivery: ${shipping ? naira(shipping) : "Complimentary"}`,
      ...(discount > 0 ? [`Discount: -${naira(discount)}`] : []),
      `Estimated total: ${naira(total)}`,
      "",
      `Customer: ${delivery.firstName} ${delivery.lastName}`,
      `Email: ${user.email}`,
      `Phone: ${delivery.phone}`,
      `Delivery address: ${address}`,
      "",
      "Please confirm availability, delivery timing, and payment details.",
    ].join("\n");

    setBusy(true);
    const whatsappUrl = `https://wa.me/${OWNER_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
    window.open(whatsappUrl, "_blank", "noopener,noreferrer");
    setBusy(false);
  };

  if (authLoading)
    return (
      <div className="checkout-empty page-pad" role="status">
        <p>Checking your account…</p>
      </div>
    );

  if (!user)
    return (
      <Navigate to="/account?return=%2Fcheckout&source=checkout" replace />
    );

  if (!cart.length)
    return (
      <div className="checkout-empty page-pad">
        <h1>Nothing to check out yet.</h1>
        <p>Your bag is empty. Find a piece to get started.</p>
        <Link to="/shop" className="button button-dark">
          Shop clothing <ArrowRight size={16} />
        </Link>
      </div>
    );
  return (
    <div className="checkout-page page-pad">
      <div className="checkout-heading">
        <Link to="/" className="wordmark">
          SIMPLECOTT<span>®</span>
        </Link>

        <span>WHATSAPP ORDER</span>
      </div>
      <form className="checkout-layout" onSubmit={sendOrderToWhatsApp}>
        <div className="checkout-fields">
          <Link to="/cart" className="back-link">
            <ArrowLeft size={15} /> Back to bag
          </Link>
          <section className="checkout-block">
            <div className="checkout-section-title">
              <h1>Contact details</h1>
              <span>Signed in as {user?.email}</span>
            </div>
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                value={user?.email || ""}
                readOnly
              />
            </label>
          </section>
          <section className="checkout-block">
            <h2>Where should we send it?</h2>
            <div className="field-pair">
              <label>
                First name
                <input name="firstName" autoComplete="given-name" required />
              </label>
              <label>
                Last name
                <input name="lastName" autoComplete="family-name" required />
              </label>
            </div>
            <label>
              Address
              <input
                name="address"
                autoComplete="street-address"
                required
                placeholder="Street address"
              />
            </label>
            <div className="field-pair">
              <label>
                City
                <input name="city" autoComplete="address-level2" required />
              </label>
              <label>
                State
                <input name="state" autoComplete="address-level1" required />
              </label>
            </div>
            <div className="field-pair">
              <label>
                Postcode <span>(if applicable)</span>
                <input name="postcode" autoComplete="postal-code" />
              </label>
              <label>
                Country / region
                <select name="country" defaultValue="Nigeria">
                  <option>Nigeria</option>
                  <option>Ghana</option>
                  <option>Other</option>
                </select>
              </label>
            </div>
            <label>
              Phone number
              <input
                name="phone"
                type="tel"
                autoComplete="tel"
                required
                placeholder="+234"
              />
            </label>
          </section>
          <section className="checkout-block">
            <h2>Delivery</h2>
            <div className="field-pair">
              <label>
                Delivery method
                <select name="deliveryMethod" defaultValue="standard">
                  <option value="standard">Standard delivery</option>
                  <option value="express">Express delivery</option>
                </select>
              </label>
              <label>
                Delivery time
                <select name="deliveryTime" defaultValue="asap">
                  <option value="asap">As soon as possible</option>
                  <option value="scheduled">Scheduled</option>
                </select>
              </label>
            </div>
            <label>
              Special instructions
              <textarea
                name="instructions"
                placeholder="Any specific requests for delivery?"
              />
            </label>
          </section>
          <section className="checkout-block">
            <h2>Place your order</h2>
            <p className="checkout-helper">
              Your order details will open in a WhatsApp message to SIMPLECOTT.
              The owner will confirm availability, delivery, and payment with
              you in the chat.
            </p>
          </section>
          {paymentError && (
            <p
              className="form-message error-message checkout-payment-error"
              role="alert"
            >
              {paymentError}
            </p>
          )}
          <button
            type="submit"
            className="button button-dark place-order"
            disabled={busy}
          >
            {busy ? "Opening WhatsApp…" : "Place order on WhatsApp"}
            {!busy && <ArrowRight size={16} />}
          </button>
          <p className="checkout-disclaimer">
            WhatsApp will open with your order prefilled. Review it and tap Send
            to submit the order.
          </p>
        </div>
        <aside className="checkout-summary">
          <h2>Your order</h2>
          {cart.map((item) => {
            const product = catalog.find((piece) => piece.id === item.id);
            return product ? (
              <div
                className="checkout-item"
                key={`${item.id}-${item.size}-${item.color}`}
              >
                <div className="checkout-item-photo">
                  <img src={product.image} alt="" />
                  <span>{item.quantity}</span>
                </div>
                <div>
                  <strong>{product.name}</strong>
                  <span>
                    {item.color} · {item.size}
                  </span>
                </div>
                <span>{naira(product.price * item.quantity)}</span>
              </div>
            ) : null;
          })}
          <div className="summary-row">
            <span>Subtotal</span>
            <span>{naira(subtotal)}</span>
          </div>
          <div className="summary-row">
            <span>Delivery estimate</span>
            <span>{shipping ? naira(shipping) : "Complimentary"}</span>
          </div>
          {discount > 0 && (
            <div className="summary-row discount-row">
              <span>Code · SIMPLE10</span>
              <span>−{naira(discount)}</span>
            </div>
          )}
          <div className="summary-total">
            <span>
              Total <small>NGN</small>
            </span>
            <strong>{naira(total)}</strong>
          </div>
          <div className="demo-label">
            <span /> ORDER DIRECTLY WITH SIMPLECOTT
          </div>
        </aside>
      </form>
    </div>
  );
}

function Wishlist() {
  const { catalog, wishlist } = useStore();
  const saved = catalog.filter((product) => wishlist.includes(product.id));
  return (
    <div className="wishlist-page page-pad">
      <div className="cart-page-heading">
        <h1>Saved for later.</h1>
        <Link to="/shop" className="text-action">
          <ArrowLeft size={16} /> Keep looking
        </Link>
      </div>
      <p className="wishlist-lede">The pieces you’ve got your eye on.</p>
      <ProductGrid
        items={saved}
        emptyText="Nothing saved just yet. Tap the heart on a piece to keep it here."
      />
    </div>
  );
}

function Account() {
  const { user, authLoading } = useStore();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const confirmationPending = searchParams.get("confirmed") === "true";
  const resetPending = searchParams.get("reset") === "true";
  const confirmationHandled = useRef(false);
  const [mode, setMode] = useState(
    resetPending
      ? "update-password"
      : confirmationPending
        ? "signin"
        : "signup",
  );
  const [busy, setBusy] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(() =>
    getResetCooldownRemaining(),
  );
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [accountEmail, setAccountEmail] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const returnParam = searchParams.get("return") || "/";
  const returnTo =
    returnParam.startsWith("/") && !returnParam.startsWith("//")
      ? returnParam
      : "/";

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "PASSWORD_RECOVERY") return;

      setMode("update-password");
      setError("");
      setMessage("");
      navigate(`/account?reset=true&return=${encodeURIComponent(returnTo)}`, {
        replace: true,
      });
    });

    return () => subscription.unsubscribe();
  }, [navigate, returnTo]);

  const clearFeedback = () => {
    setError("");
    setMessage("");
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const switchToSignIn = (
    email,
    text = "This email already has a SIMPLECOTT account. Sign in below.",
  ) => {
    setAccountEmail(email);
    setMode("signin");
    setError("");
    setMessage(text);
    setShowPassword(false);
  };

  const friendlyAuthError = (authError) => {
    const code = String(authError?.code || "").toLowerCase();
    const raw = String(authError?.message || "").toLowerCase();

    if (
      code === "invalid_credentials" ||
      raw.includes("invalid login credentials")
    ) {
      return "The email or password is incorrect. Check both and try again.";
    }
    if (raw.includes("email not confirmed")) {
      return "Confirm your email first, then sign in.";
    }
    if (
      raw.includes("user already registered") ||
      raw.includes("already been registered")
    ) {
      return "An account already exists for this email. Sign in instead.";
    }
    if (
      raw.includes("password should be") ||
      raw.includes("weak password") ||
      code === "weak_password"
    ) {
      return "Choose a stronger password with at least 6 characters.";
    }
    if (
      raw.includes("invalid email") ||
      raw.includes("unable to validate email")
    ) {
      return "Enter a valid email address.";
    }
    if (
      raw.includes("rate limit") ||
      raw.includes("too many requests") ||
      code === "over_email_send_rate_limit"
    ) {
      return "Password reset emails are temporarily rate-limited. Wait 15 minutes, then request one new link.";
    }

    return (
      authError?.message ||
      "Could not complete account access. Please try again."
    );
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    clearFeedback();

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") || "").trim();
    const firstName = String(formData.get("first_name") || "").trim();
    const lastName = String(formData.get("last_name") || "").trim();

    try {
      if (mode === "recover") {
        const cooldownRemaining = getResetCooldownRemaining();
        if (cooldownRemaining > 0) {
          throw new Error(
            `Please wait ${formatResetCooldown(cooldownRemaining)} before requesting another reset email.`,
          );
        }

        const { error: recoverError } =
          await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: resolveAppUrl(
              "/account",
              `?reset=true&return=${encodeURIComponent(returnTo)}`,
            ),
          });
        if (recoverError) throw recoverError;

        window.localStorage.setItem(
          RESET_COOLDOWN_STORAGE_KEY,
          String(Date.now() + RESET_COOLDOWN_SECONDS * 1000),
        );
        setResetCooldown(RESET_COOLDOWN_SECONDS);
        setMessage(
          "Password reset link sent. Check your email inbox and spam folder.",
        );
        setMode("signin");
        return;
      }

      if (mode === "update-password") {
        if (!user) {
          throw new Error(
            "This password reset link is missing or has expired. Request a new link.",
          );
        }
        const password = String(formData.get("password") || "");
        const confirmPassword = String(formData.get("confirm-password") || "");
        if (password !== confirmPassword) {
          throw new Error("The passwords do not match. Try again.");
        }
        const { error: updateError } = await supabase.auth.updateUser({
          password,
        });
        if (updateError) throw updateError;
        setMessage("Your password has been updated. You’re signed in.");
        navigate(returnTo, { replace: true });
        return;
      }

      const password = String(formData.get("password") || "");

      if (mode === "signup") {
        const existingSignIn = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (!existingSignIn.error && existingSignIn.data.session) {
          navigate(returnTo, { replace: true });
          return;
        }

        const existingSignInError = String(
          existingSignIn.error?.message || "",
        ).toLowerCase();
        if (
          existingSignIn.error &&
          (existingSignInError.includes("email not confirmed") ||
            existingSignInError.includes("confirmation"))
        ) {
          switchToSignIn(
            email,
            "This email already has an account. Confirm it first, then sign in below.",
          );
          return;
        }
      }

      const result =
        mode === "signup"
          ? await supabase.auth.signUp({
              email,
              password,
              options: {
                emailRedirectTo: resolveAppUrl(
                  "/account",
                  `?confirmed=true&return=${encodeURIComponent(returnTo)}`,
                ),
                data: {
                  ...(firstName ? { first_name: firstName } : {}),
                  ...(lastName ? { last_name: lastName } : {}),
                },
              },
            })
          : await supabase.auth.signInWithPassword({ email, password });

      if (result.error) throw result.error;

      if (mode === "signup") {
        const identities = result.data?.user?.identities;
        if (Array.isArray(identities) && identities.length === 0) {
          switchToSignIn(email);
          return;
        }
      }

      if (!result.data.session) {
        setMessage(
          "Check your email for a confirmation link. Once confirmed, sign in to continue.",
        );
        setMode("signin");
        return;
      }

      navigate(returnTo, { replace: true });
    } catch (submitError) {
      console.error("Account authentication failed:", submitError);
      const submitErrorText = String(submitError?.message || "").toLowerCase();
      const submitErrorCode = String(submitError?.code || "").toLowerCase();
      if (
        mode === "signup" &&
        (submitErrorCode === "user_already_exists" ||
          submitErrorText.includes("user already registered") ||
          submitErrorText.includes("already been registered"))
      ) {
        switchToSignIn(email);
        return;
      }
      const isResetRateLimited =
        mode === "recover" &&
        (String(submitError?.code || "").toLowerCase() ===
          "over_email_send_rate_limit" ||
          String(submitError?.message || "")
            .toLowerCase()
            .includes("rate limit") ||
          String(submitError?.message || "")
            .toLowerCase()
            .includes("too many requests"));

      if (isResetRateLimited) {
        window.localStorage.setItem(
          RESET_COOLDOWN_STORAGE_KEY,
          String(Date.now() + RESET_COOLDOWN_SECONDS * 1000),
        );
        setResetCooldown(RESET_COOLDOWN_SECONDS);
      }

      setError(friendlyAuthError(submitError));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const interval = window.setInterval(() => {
      const remaining = getResetCooldownRemaining();
      setResetCooldown(remaining);
      if (remaining === 0) {
        window.clearInterval(interval);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!resetPending) return;

    const recoveryCode = searchParams.get("code");
    if (!recoveryCode) return;

    let active = true;
    supabase.auth
      .exchangeCodeForSession(recoveryCode)
      .then(({ error: exchangeError }) => {
        if (!active) return;
        if (exchangeError) {
          setError(
            "This password reset link is invalid or has expired. Request a new link.",
          );
          setMode("recover");
          navigate(`/account?return=${encodeURIComponent(returnTo)}`, {
            replace: true,
          });
          return;
        }
        setMode("update-password");
        setError("");
        navigate(`/account?reset=true&return=${encodeURIComponent(returnTo)}`, {
          replace: true,
        });
      })
      .catch(() => {
        if (!active) return;
        setError(
          "Could not open this password reset link. Request a new link.",
        );
        setMode("recover");
      });

    return () => {
      active = false;
    };
  }, [navigate, resetPending, returnTo, searchParams]);

  if (authLoading) {
    return (
      <div className="account-page page-pad" role="status">
        <p>Checking your account…</p>
      </div>
    );
  }

  if (resetPending && mode === "update-password") {
    if (!user) {
      return (
        <div className="account-page page-pad">
          <span className="account-mark">S/C</span>
          <h1>Reset link expired.</h1>
          <p>
            This password reset link is missing or has expired. Request a new
            link below.
          </p>
          {error && (
            <p className="form-message error-message" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="account-feedback" role="status">
              {message}
            </p>
          )}
          <button
            className="button button-dark"
            type="button"
            onClick={() => {
              setMode("recover");
              clearFeedback();
              navigate(`/account?return=${encodeURIComponent(returnTo)}`, {
                replace: true,
              });
            }}
          >
            Request new reset link
          </button>
        </div>
      );
    }

    return (
      <div className="account-page page-pad">
        <span className="account-mark">S/C</span>
        <h1>Choose a new password.</h1>
        <p>Enter and confirm your new password to secure your account.</p>
        <form onSubmit={handleSubmit}>
          <label>
            New password
            <div className="password-input">
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete="new-password"
                minLength={6}
                required
                placeholder="At least 6 characters"
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          <label>
            Confirm new password
            <div className="password-input">
              <input
                type={showConfirmPassword ? "text" : "password"}
                name="confirm-password"
                autoComplete="new-password"
                minLength={6}
                required
                placeholder="Repeat your new password"
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={
                  showConfirmPassword
                    ? "Hide confirmed password"
                    : "Show confirmed password"
                }
                aria-pressed={showConfirmPassword}
                onClick={() => setShowConfirmPassword((visible) => !visible)}
              >
                {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {error && (
            <p className="account-feedback error-message" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="account-feedback" role="status">
              {message}
            </p>
          )}
          <button className="button button-dark" type="submit" disabled={busy}>
            {busy ? "Please wait…" : "Update password"}
            {!busy && <ArrowRight size={16} />}
          </button>
        </form>
      </div>
    );
  }

  if (user && !confirmationPending) {
    return (
      <div className="account-page page-pad">
        <span className="account-mark">S/C</span>
        <h1>Your corner of SIMPLECOTT.</h1>
        <p>You’re signed in as {user.email}.</p>
        <Link to={returnTo} className="button button-dark">
          Continue shopping <ArrowRight size={16} />
        </Link>
      </div>
    );
  }

  return (
    <div className="account-page page-pad">
      {mode !== "recover" && (
        <div className="account-mode-switch" aria-label="Account access">
          <button
            className={mode === "signin" ? "active" : ""}
            type="button"
            aria-pressed={mode === "signin"}
            onClick={() => {
              setMode("signin");
              clearFeedback();
            }}
          >
            Sign in
          </button>
          <button
            className={mode === "signup" ? "active" : ""}
            type="button"
            aria-pressed={mode === "signup"}
            onClick={() => {
              setMode("signup");
              clearFeedback();
            }}
          >
            Create account
          </button>
        </div>
      )}
      <span className="account-mark">S/C</span>
      <h1>
        {mode === "signup"
          ? "Create your account."
          : mode === "recover"
            ? "Reset your password."
            : "Welcome back."}
      </h1>
      <p>
        {mode === "signup"
          ? "Create an account to save your bag and shop with SIMPLECOTT."
          : mode === "recover"
            ? "Enter your email address and we’ll send you a secure reset link."
            : "Sign in to access your account and shopping bag."}
      </p>
      <form onSubmit={handleSubmit}>
        {mode === "signup" && (
          <div className="field-pair account-name-fields">
            <label>
              First name (optional)
              <input
                type="text"
                name="first_name"
                autoComplete="given-name"
                maxLength={80}
              />
            </label>
            <label>
              Last name (optional)
              <input
                type="text"
                name="last_name"
                autoComplete="family-name"
                maxLength={80}
              />
            </label>
          </div>
        )}
        <label>
          Email address
          <input
            type="email"
            name="email"
            value={accountEmail}
            onChange={(event) => setAccountEmail(event.target.value)}
            autoComplete="email"
            required
            placeholder="you@example.com"
          />
        </label>
        {mode !== "recover" && (
          <label>
            Password
            <div className="password-input">
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                minLength={6}
                required
                placeholder="At least 6 characters"
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
        )}
        {mode === "signin" && (
          <button
            className="account-forgot-link"
            type="button"
            onClick={() => {
              setMode("recover");
              clearFeedback();
            }}
          >
            Forgot your password?
          </button>
        )}
        {error && (
          <p className="account-feedback error-message" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="account-feedback" role="status">
            {message}
          </p>
        )}
        <button
          className="button button-dark"
          type="submit"
          disabled={busy || (mode === "recover" && resetCooldown > 0)}
        >
          {busy
            ? "Please wait…"
            : mode === "recover" && resetCooldown > 0
              ? `Wait ${formatResetCooldown(resetCooldown)} to resend`
              : mode === "signup"
                ? "Create account"
                : mode === "recover"
                  ? "Send reset link"
                  : "Sign in"}
          {!busy && !(mode === "recover" && resetCooldown > 0) && (
            <ArrowRight size={16} />
          )}
        </button>
        {mode === "recover" && (
          <button
            className="account-back-link"
            type="button"
            onClick={() => {
              setMode("signin");
              clearFeedback();
            }}
          >
            <ArrowLeft size={14} /> Back to sign in
          </button>
        )}
      </form>
      <Link to="/shop" className="text-action account-explore-link">
        Explore clothing <ArrowRight size={16} />
      </Link>
    </div>
  );
}

function Admin() {
  const { catalog, refreshCatalog, user } = useStore();
  const tableName = useRef(null);
  const defaultForm = {
    name: "",
    category: "Agbada",
    price: "",
    badge: "New",
    image: "",
    secondImage: "",
    description: "",
    details: "",
    fabric: "",
    colors: "",
    colorNames: "",
    sizes: "S, M, L, XL",
    newArrival: true,
    bestSeller: true,
  };
  const [form, setForm] = useState(defaultForm);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [mainImageFile, setMainImageFile] = useState(null);
  const [secondImageFile, setSecondImageFile] = useState(null);
  const [productsList, setProductsList] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [adminSearch, setAdminSearch] = useState("");
  const [adminCategory, setAdminCategory] = useState("All categories");
  const editFormRef = useRef(null);

  const previewImageUrl = (value) => {
    const trimmed = String(value || "").trim();
    if (!trimmed) return "";
    return resolveProductImage(trimmed);
  };

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleLocalFile = (field, event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose a valid image file.");
      event.target.value = "";
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError("Image files must be 50 MB or smaller.");
      event.target.value = "";
      return;
    }
    setError("");
    if (field === "main") setMainImageFile(file);
    if (field === "second") setSecondImageFile(file);
  };

  const toList = (value) =>
    String(value)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  const ensureAdminAccess = () => {
    if (!user) {
      throw new Error("Please sign in before opening the admin panel.");
    }
    if (!isAdminUser(user)) {
      throw new Error(
        `Access denied for ${user.email}. Only the allowed admin email can manage products.`,
      );
    }
  };

  const loadProducts = async () => {
    setLoading(true);
    setError("");
    try {
      const table = await resolveProductTable();
      if (!table) {
        throw new Error(
          "No product table was found in Supabase. Create a table named poduct, product, or products.",
        );
      }
      tableName.current = table;
      const data = await fetchProductsFromTable(table);
      setProductsList(
        data.map((product) => ({
          ...product,
          colors: Array.isArray(product.colors)
            ? product.colors
            : toList(product.colors || ""),
          color_names: Array.isArray(product.color_names)
            ? product.color_names
            : toList(product.color_names || ""),
          sizes: Array.isArray(product.sizes)
            ? product.sizes
            : toList(product.sizes || ""),
        })),
      );
    } catch (loadError) {
      setError(loadError.message || "Could not load products.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!isAdminUser(user)) {
      setError(
        `Access denied. Only ${ADMIN_ALLOWLIST[0] || "the configured admin"} can access this page.`,
      );
      setLoading(false);
      return;
    }
    loadProducts();
  }, [user]);

  const resetForm = () => {
    setForm(defaultForm);
    setEditingId(null);
    setMainImageFile(null);
    setSecondImageFile(null);
    setMessage("");
    setError("");
  };

  const handleEdit = (product) => {
    setEditingId(product.id);
    setForm({
      name: product.name || "",
      category: product.category || "Agbada",
      price: product.price ?? "",
      badge: product.badge || "New",
      image: product.image || "",
      secondImage: product.second_image || product.image || "",
      description: product.description || "",
      details: product.details || "",
      fabric: product.fabric || "",
      colors: Array.isArray(product.colors)
        ? product.colors.join(", ")
        : String(product.colors || ""),
      colorNames: Array.isArray(product.color_names)
        ? product.color_names.join(", ")
        : String(product.color_names || ""),
      sizes: Array.isArray(product.sizes)
        ? product.sizes.join(", ")
        : String(product.sizes || ""),
      newArrival: Boolean(
        product.new_arrival ?? product.is_new ?? product.newArrival ?? true,
      ),
      bestSeller: Boolean(product.best_seller ?? product.bestSeller ?? false),
    });
    setMessage("");
    setError("");
    window.requestAnimationFrame(() => {
      editFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      editFormRef.current?.querySelector("input")?.focus();
    });
  };

  const handleDelete = async (productId) => {
    if (!productId) return;
    const confirmed = window.confirm("Delete this product from the catalog?");
    if (!confirmed) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      ensureAdminAccess();
      const table = tableName.current || (await resolveProductTable());
      if (!table) {
        throw new Error("No product table was found in Supabase.");
      }
      const { error: deleteError } = await supabase
        .from(table)
        .delete()
        .eq("id", productId);
      if (deleteError) throw deleteError;
      await refreshCatalog();
      setProductsList((current) =>
        current.filter((item) => item.id !== productId),
      );
      if (editingId === productId) resetForm();
      setMessage("Product deleted.");
    } catch (deleteError) {
      setError(deleteError.message || "Could not delete product.");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");

    try {
      ensureAdminAccess();
      const table = tableName.current || (await resolveProductTable());
      if (!table) {
        throw new Error(
          "No product table was found in Supabase. Create a table named poduct, product, or products.",
        );
      }
      tableName.current = table;

      const uploadedMainImage = mainImageFile
        ? await uploadImageToSupabase(mainImageFile)
        : form.image.trim();
      const uploadedSecondImage = secondImageFile
        ? await uploadImageToSupabase(secondImageFile)
        : form.secondImage.trim() || uploadedMainImage;

      const payload = {
        name: form.name.trim(),
        category: form.category.trim() || "Essentials",
        price: Number(form.price),
        badge: form.badge.trim() || (form.newArrival ? "New" : ""),
        image: uploadedMainImage,
        second_image: uploadedSecondImage,
        description: form.description.trim(),
        details: form.details.trim() || "Designed for everyday wear.",
        fabric: form.fabric.trim() || "Premium cotton blend",
        colors: toList(form.colors),
        color_names: toList(form.colorNames),
        sizes: toList(form.sizes),
        new_arrival: Boolean(form.newArrival),
        best_seller: Boolean(form.bestSeller),
        updated_at: new Date().toISOString(),
      };
      const colorNames = payload.color_names;
      const colorValues = payload.colors;

      if (
        !payload.name ||
        !payload.image ||
        !Number.isFinite(payload.price) ||
        payload.price <= 0 ||
        payload.sizes.length === 0 ||
        colorNames.length === 0 ||
        (colorValues.length > 0 && colorValues.length !== colorNames.length)
      ) {
        throw new Error(
          "Name, image, a price above zero, at least one size, and matching colour names/swatches are required.",
        );
      }

      if (editingId) {
        const { error: updateError } = await supabase
          .from(table)
          .update(payload)
          .eq("id", editingId);
        if (updateError) throw updateError;
        setMessage("Product updated.");
      } else {
        const { error: insertError } = await supabase
          .from(table)
          .insert([payload]);
        if (insertError) throw insertError;
        setMessage("Product added to the catalog.");
      }

      await refreshCatalog();
      resetForm();
      await loadProducts();
    } catch (submitError) {
      setError(submitError.message || "Could not save product.");
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <div className="account-page page-pad">
        <span className="account-mark">S/C</span>
        <h1>Admin access.</h1>
        <p>Please sign in to manage products.</p>
        <Link to="/account" className="button button-dark">
          Go to account <ArrowRight size={16} />
        </Link>
      </div>
    );
  }

  if (!isAdminUser(user)) {
    return (
      <div className="account-page page-pad">
        <span className="account-mark">S/C</span>
        <h1>Access denied.</h1>
        <p>
          This admin page is only available for the approved storefront email.
        </p>
        <p>{user.email}</p>
        <Link to="/shop" className="button button-dark">
          Continue shopping <ArrowRight size={16} />
        </Link>
      </div>
    );
  }

  const productCategoryOptions = [
    ...new Set([
      ...categories.map((category) => category.name),
      "Customised Wears",
      "Corporate Wears",
      ...productsList.map((product) => product.category).filter(Boolean),
    ]),
  ];
  const adminCategories = [
    "All categories",
    ...new Set(productsList.map((product) => product.category).filter(Boolean)),
  ];
  const filteredAdminProducts = productsList.filter((product) => {
    const matchesCategory =
      adminCategory === "All categories" || product.category === adminCategory;
    const haystack =
      `${product.name || ""} ${product.category || ""} ${product.badge || ""}`.toLowerCase();
    return (
      matchesCategory && haystack.includes(adminSearch.trim().toLowerCase())
    );
  });

  return (
    <div className="admin-page">
      <div className="admin-dashboard page-pad">
        <header className="admin-dashboard-header">
          <div>
            <span className="admin-eyebrow">SIMPLECOTT / STORE MANAGEMENT</span>
            <h1>Product manager</h1>
            <p>Add, update or remove any item in your store.</p>
          </div>
          <div className="admin-header-actions">
            <Link to="/shop" className="admin-view-store">
              View store <ArrowRight size={15} />
            </Link>
            <button
              type="button"
              className="admin-add-button"
              onClick={() => {
                resetForm();
                window.requestAnimationFrame(() =>
                  editFormRef.current?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  }),
                );
              }}
            >
              <Plus size={16} /> Add product
            </button>
          </div>
        </header>

        <div className="admin-stats">
          <div>
            <span>Total products</span>
            <strong>{productsList.length}</strong>
          </div>
          <div>
            <span>New arrivals</span>
            <strong>
              {
                productsList.filter(
                  (product) => product.new_arrival || product.is_new,
                ).length
              }
            </strong>
          </div>
          <div>
            <span>Best sellers</span>
            <strong>
              {productsList.filter((product) => product.best_seller).length}
            </strong>
          </div>
        </div>

        <div className="admin-workspace">
          <form
            ref={editFormRef}
            onSubmit={handleSubmit}
            className="admin-product-form"
          >
            <div className="admin-form-heading">
              <div>
                <span className="admin-section-kicker">
                  {editingId ? "EDITING PRODUCT" : "NEW PRODUCT"}
                </span>
                <h2>
                  {editingId
                    ? form.name || "Untitled product"
                    : "Create a product"}
                </h2>
              </div>
              {editingId && (
                <button
                  type="button"
                  className="admin-cancel-edit"
                  onClick={resetForm}
                  disabled={saving}
                >
                  <X size={15} /> Cancel
                </button>
              )}
            </div>

            <div className="admin-form-grid">
              <section className="admin-form-section admin-basic-section">
                <div className="admin-section-title">
                  <span>01</span>
                  <div>
                    <h3>Basic information</h3>
                    <p>Name, category and price.</p>
                  </div>
                </div>
                <label>
                  Product name
                  <input
                    value={form.name}
                    onChange={(event) =>
                      updateField("name", event.target.value)
                    }
                    placeholder="For example: The Everyday Senator"
                    required
                  />
                </label>
                <div className="admin-field-row">
                  <label>
                    Category
                    <select
                      value={form.category}
                      onChange={(event) =>
                        updateField("category", event.target.value)
                      }
                      required
                    >
                      {productCategoryOptions.map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Price (₦)
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={form.price}
                      onChange={(event) =>
                        updateField("price", event.target.value)
                      }
                      placeholder="65000"
                      required
                    />
                  </label>
                </div>
                <label>
                  Store badge
                  <input
                    value={form.badge}
                    onChange={(event) =>
                      updateField("badge", event.target.value)
                    }
                    placeholder="New, Limited, Sale"
                  />
                </label>
              </section>

              <section className="admin-form-section">
                <div className="admin-section-title">
                  <span>02</span>
                  <div>
                    <h3>Product photos</h3>
                    <p>Upload files or paste image links.</p>
                  </div>
                </div>

                <div className="admin-image-grid">
                  <div className="admin-image-field">
                    <div className="admin-image-preview">
                      {previewImageUrl(form.image) ? (
                        <img
                          src={previewImageUrl(form.image)}
                          alt="Main product preview"
                        />
                      ) : (
                        <div className="admin-preview-empty">
                          <ShoppingBag size={24} />
                          <span>Main photo</span>
                        </div>
                      )}
                    </div>
                    <label htmlFor="main-image-url">Main image</label>
                    <input
                      id="main-image-url"
                      value={form.image}
                      onChange={(event) =>
                        updateField("image", event.target.value)
                      }
                      placeholder="Image URL"
                    />
                    <div className="admin-file-field">
                      <input
                        className="sr-only"
                        id="main-image-file"
                        type="file"
                        accept="image/*"
                        onChange={(event) => handleLocalFile("main", event)}
                      />
                      <label
                        className="admin-file-button"
                        htmlFor="main-image-file"
                      >
                        Upload
                      </label>
                      <span className="admin-file-name">
                        {mainImageFile ? mainImageFile.name : "Choose photo"}
                      </span>
                    </div>
                  </div>

                  <div className="admin-image-field">
                    <div className="admin-image-preview">
                      {previewImageUrl(form.secondImage) ? (
                        <img
                          src={previewImageUrl(form.secondImage)}
                          alt="Secondary product preview"
                        />
                      ) : (
                        <div className="admin-preview-empty">
                          <ShoppingBag size={24} />
                          <span>Alternate photo</span>
                        </div>
                      )}
                    </div>
                    <label htmlFor="second-image-url">Alternate image</label>
                    <input
                      id="second-image-url"
                      value={form.secondImage}
                      onChange={(event) =>
                        updateField("secondImage", event.target.value)
                      }
                      placeholder="Image URL"
                    />
                    <div className="admin-file-field">
                      <input
                        className="sr-only"
                        id="second-image-file"
                        type="file"
                        accept="image/*"
                        onChange={(event) => handleLocalFile("second", event)}
                      />
                      <label
                        className="admin-file-button"
                        htmlFor="second-image-file"
                      >
                        Upload
                      </label>
                      <span className="admin-file-name">
                        {secondImageFile
                          ? secondImageFile.name
                          : "Choose photo"}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="admin-form-section">
                <div className="admin-section-title">
                  <span>03</span>
                  <div>
                    <h3>Descriptions</h3>
                    <p>Help customers understand the product.</p>
                  </div>
                </div>
                <label>
                  Short description
                  <textarea
                    value={form.description}
                    onChange={(event) =>
                      updateField("description", event.target.value)
                    }
                    placeholder="A simple, useful description for the product page."
                    rows={4}
                  />
                </label>
                <label>
                  Details and fit
                  <textarea
                    value={form.details}
                    onChange={(event) =>
                      updateField("details", event.target.value)
                    }
                    placeholder="Fit, finish, care or product details."
                    rows={4}
                  />
                </label>
                <label>
                  Fabric
                  <input
                    value={form.fabric}
                    onChange={(event) =>
                      updateField("fabric", event.target.value)
                    }
                    placeholder="For example: Premium cotton blend"
                  />
                </label>
              </section>

              <section className="admin-form-section">
                <div className="admin-section-title">
                  <span>04</span>
                  <div>
                    <h3>Options</h3>
                    <p>Sizes and available colours.</p>
                  </div>
                </div>
                <label>
                  Available sizes
                  <input
                    value={form.sizes}
                    onChange={(event) =>
                      updateField("sizes", event.target.value)
                    }
                    placeholder="S, M, L, XL, XXL"
                  />
                  <small>Separate each size with a comma.</small>
                </label>
                <label>
                  Colour names
                  <input
                    value={form.colorNames}
                    onChange={(event) =>
                      updateField("colorNames", event.target.value)
                    }
                  />
                  <small>Separate each name with a comma.</small>
                </label>
                <label>
                  Colour swatches
                  <input
                    value={form.colors}
                    onChange={(event) =>
                      updateField("colors", event.target.value)
                    }
                  />
                  <small>
                    Use hex values or CSS colours, matching the colour names.
                  </small>
                </label>

                <div className="admin-check-grid">
                  <label className="admin-check-card">
                    <input
                      type="checkbox"
                      checked={form.newArrival}
                      onChange={(event) =>
                        updateField("newArrival", event.target.checked)
                      }
                    />
                    <span className="admin-check-mark">
                      <Check size={14} />
                    </span>
                    <span>
                      <strong>New arrival</strong>
                      <small>Show in the latest collection</small>
                    </span>
                  </label>
                  <label className="admin-check-card">
                    <input
                      type="checkbox"
                      checked={form.bestSeller}
                      onChange={(event) =>
                        updateField("bestSeller", event.target.checked)
                      }
                    />
                    <span className="admin-check-mark">
                      <Check size={14} />
                    </span>
                    <span>
                      <strong>Best seller</strong>
                      <small>Feature in popular products</small>
                    </span>
                  </label>
                </div>
              </section>
            </div>

            {message && (
              <div className="admin-feedback success" role="status">
                <Check size={16} />
                {message}
              </div>
            )}
            {error && (
              <div className="admin-feedback error" role="alert">
                {error}
              </div>
            )}

            <div className="admin-form-actions">
              {editingId && (
                <button
                  type="button"
                  className="admin-secondary-button"
                  onClick={resetForm}
                  disabled={saving}
                >
                  Cancel changes
                </button>
              )}
              <button
                className="admin-save-button"
                type="submit"
                disabled={saving}
              >
                {saving
                  ? "Saving…"
                  : editingId
                    ? "Save changes"
                    : "Add product"}
                {!saving && <ArrowRight size={16} />}
              </button>
            </div>
          </form>

          <aside className="admin-catalog-panel">
            <div className="admin-catalog-heading">
              <div>
                <span className="admin-section-kicker">CATALOG</span>
                <h2>
                  All products <span>{filteredAdminProducts.length}</span>
                </h2>
              </div>
            </div>

            <div className="admin-catalog-tools">
              <label className="admin-search">
                <Search size={16} />
                <span className="sr-only">Search products</span>
                <input
                  value={adminSearch}
                  onChange={(event) => setAdminSearch(event.target.value)}
                  placeholder="Search products"
                />
              </label>
              <label className="admin-category-filter">
                <span className="sr-only">Filter by category</span>
                <select
                  value={adminCategory}
                  onChange={(event) => setAdminCategory(event.target.value)}
                >
                  {adminCategories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </label>
            </div>

            {loading ? (
              <div className="admin-list-empty">
                <span className="admin-loading-dot" />
                Loading products…
              </div>
            ) : filteredAdminProducts.length === 0 ? (
              <div className="admin-list-empty">
                <ShoppingBag size={28} strokeWidth={1.2} />
                <h3>No products found</h3>
                <p>Try another search or category.</p>
                {(adminSearch || adminCategory !== "All categories") && (
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => {
                      setAdminSearch("");
                      setAdminCategory("All categories");
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <div className="admin-product-list">
                {filteredAdminProducts.map((product) => (
                  <article
                    className={`admin-product-row ${editingId === product.id ? "is-editing" : ""}`}
                    key={product.id}
                  >
                    <div className="admin-product-thumb">
                      <img src={previewImageUrl(product.image)} alt="" />
                    </div>
                    <div className="admin-product-details">
                      <div>
                        <h3>{product.name}</h3>
                        {product.badge && (
                          <span className="admin-product-badge">
                            {product.badge}
                          </span>
                        )}
                      </div>
                      <p>
                        {product.category} ·{" "}
                        <strong>{naira(Number(product.price || 0))}</strong>
                      </p>
                      <div className="admin-product-tags">
                        {product.new_arrival || product.is_new ? (
                          <span>New arrival</span>
                        ) : null}
                        {product.best_seller ? <span>Best seller</span> : null}
                      </div>
                    </div>
                    <div className="admin-product-actions">
                      <button
                        type="button"
                        className="admin-edit-button"
                        onClick={() => handleEdit(product)}
                        aria-label={`Edit ${product.name}`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="admin-delete-button"
                        onClick={() => handleDelete(product.id)}
                        disabled={saving}
                        aria-label={`Delete ${product.name}`}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

function EmailCaptureGate() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState(getCustomerEmail());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { addToCart, catalog } = useStore();

  const returnTo = searchParams.get("return") || "/";
  const source = searchParams.get("source") || "email-gate";

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = email.trim();

    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError(
        "Please add a valid email so we can keep your bag and updates safe.",
      );
      return;
    }

    setBusy(true);
    setError("");
    saveCustomerEmail(trimmed);

    const pending = consumePendingBagItem();
    if (pending) {
      const product = catalog.find((item) => item.id === pending.productId);
      if (product) {
        addToCart(product, pending.size, pending.color, pending.quantity);
      }
    }

    await sendLeadToBackend({
      email: trimmed,
      source,
      page: returnTo,
    });
    setBusy(false);
    navigate(returnTo);
  };

  return (
    <div
      className="email-gate"
      style={{
        "--email-gate-image": `url("${resolveProductImage("hero-bg.jpg")}")`,
      }}
    >
      <div className="email-gate-content">
        <div className="email-gate-copy">
          <span className="account-mark">S/C</span>
          <h1>
            A little less noise.
            <br />A little more you.
          </h1>
          <p>
            We’ll save your bag and send a thoughtful note when the pieces you
            care about are ready.
          </p>
        </div>

        <div className="email-gate-panel">
          <form onSubmit={handleSubmit} className="email-gate-form">
            <label>
              Email address
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </label>
            {error && (
              <span className="form-message error-message">{error}</span>
            )}
            <button
              type="submit"
              className="button button-dark"
              disabled={busy}
            >
              {busy ? "Saving..." : "Continue"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="not-found page-pad">
      <h1>THIS PAGE TOOK A DIFFERENT TURN.</h1>
      <p>Let’s get you back to the good stuff.</p>
      <Link className="button button-dark" to="/">
        Back to SIMPLECOTT <ArrowRight size={16} />
      </Link>
    </div>
  );
}

function App() {
  return (
    <StoreProvider>
      <Shell>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/products/:slug" element={<ProductPage />} />
          <Route path="/collections" element={<Collections />} />
          <Route path="/about" element={<About />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/wishlist" element={<Wishlist />} />
          <Route path="/account" element={<Account />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/welcome" element={<EmailCaptureGate />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Shell>
    </StoreProvider>
  );
}

export default App;
