"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  SAMPLE_CATEGORIES,
  type SampleProduct,
  type SampleProductVariant,
} from "@/data/sample-products";
import { getAllAdminCategories } from "@/lib/admin-categories";
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  ShieldCheckIcon,
  SparklesIcon,
  PackageIcon,
  XIcon,
  ExternalLinkIcon,
} from "../AdminIcons";
import {
  AdminProductImageUpload,
  type ProductImageItem,
} from "./AdminProductImageUpload";
import { AdminProductVariants } from "./AdminProductVariants";
import { AdminProductSummary } from "./AdminProductSummary";
import {
  AdminProductColors,
  type AdminProductColor,
} from "./AdminProductColors";

export interface AdminProductFormProps {
  mode?: "create" | "edit";
  initialProduct?: SampleProduct | null;
}

interface FormErrors {
  title?: string;
  slug?: string;
  description?: string;
  price?: string;
  compareAtPrice?: string;
  stockQuantity?: string;
  category?: string;
  sku?: string;
  images?: string;
}

interface SaveErrorDetailItem {
  field?: string;
  reason: string;
  fix: string;
}

interface SaveErrorReport {
  stage: "validation" | "image_upload" | "api_save" | "network";
  summary: string;
  httpStatus?: number;
  endpoint?: string;
  serverCode?: string;
  occurredAt: string;
  items: SaveErrorDetailItem[];
}

const COMMON_FILAMENTS = [
  "Eco-Friendly PLA Bioplastic",
  "Silk Metallic PLA Bioplastic",
  "PETG High-Strength Polymer",
  "UV Tough Photopolymer Resin",
  "Recycled Matte PLA",
  "Wood-Filled Specialty PLA",
];

const COMMON_FINISHES = [
  "High-Resolution Layer Finish",
  "Rich Metallic Gold Finish",
  "Smooth Matte Finish",
  "Ultra-Detailed 0.12mm Layers",
  "Satin Gloss Finish",
  "Hand-Detailed Acrylic Accent",
];

/**
 * AdminProductForm — Reusable product creation and editing interface for Dearr V1 Founder Operations.
 *
 * Supports:
 * - mode="create": blank product initialization and local catalog registration
 * - mode="edit": pre-populated product editing with diff-tracking and session override persistence
 * - Real-time dirty state tracking with unsaved changes modal & beforeunload protection
 * - Dynamic Title -> URL slug generation with manual override lock
 * - Image gallery manager with cover badge, reordering, and Existing vs New badge tracking
 * - INR pricing with live discount percentage and customer savings calculation
 * - Inventory tracking, SKU validation, and stock level badge logic
 * - 3D Printing Workshop technical specifications (Filament, Color, Finish, Dimensions, Care)
 * - Active / Inactive catalog visibility & Featured storefront toggles
 * - Multi-variant options configuration
 * - Real-time sticky Live Product Summary preview
 * - Robust client-side validation and simulated QA error path with non-destructive retry
 */
export function AdminProductForm({
  mode = "create",
  initialProduct = null,
}: AdminProductFormProps) {
  const router = useRouter();
  const isEdit = mode === "edit" && initialProduct !== null;

  // Initial images mapping
  const initialImages: ProductImageItem[] = useMemo(() => {
    if (!initialProduct) return [];
    if (initialProduct.images && initialProduct.images.length > 0) {
      return initialProduct.images.map((url, idx) => ({
        id: `img-exist-${idx}`,
        url,
        name: `${initialProduct.name} - Photo ${idx + 1}`,
        isPrimary: url === initialProduct.image || idx === 0,
        isExisting: true,
      }));
    }
    if (initialProduct.image) {
      return [
        {
          id: "img-exist-0",
          url: initialProduct.image,
          name: initialProduct.name,
          isPrimary: true,
          isExisting: true,
        },
      ];
    }
    return [];
  }, [initialProduct]);

  // Form State
  const [title, setTitle] = useState(initialProduct?.name || "");
  const [slug, setSlug] = useState(initialProduct?.slug || "");
  const [isSlugCustomized, setIsSlugCustomized] = useState(isEdit);
  const [description, setDescription] = useState(initialProduct?.description || "");
  const [category, setCategory] = useState(
    initialProduct?.category || SAMPLE_CATEGORIES[0]?.name || "Spiritual Idols"
  );
  const [categoriesList, setCategoriesList] = useState(SAMPLE_CATEGORIES);

  useEffect(() => {
    async function loadCategories() {
      try {
        const res = await fetch("/api/admin/categories");
        if (res.ok) {
          const data = await res.json();
          if (data.ok && Array.isArray(data.categories) && data.categories.length > 0) {
            setCategoriesList(data.categories);
            return;
          }
        }
      } catch (err) {
        console.warn("Could not fetch /api/admin/categories:", err);
      }

      try {
        const resPublic = await fetch("/api/categories");
        if (resPublic.ok) {
          const dataPublic = await resPublic.json();
          if (dataPublic.ok && Array.isArray(dataPublic.categories) && dataPublic.categories.length > 0) {
            setCategoriesList(dataPublic.categories);
            return;
          }
        }
      } catch (err) {
        console.warn("Could not fetch /api/categories:", err);
      }

      const adminCats = getAllAdminCategories().filter((c) => c.isActive);
      if (adminCats.length > 0) {
        setCategoriesList(adminCats as any);
      }
    }

    loadCategories();
  }, []);

  // Pricing State
  const [price, setPrice] = useState<string>(
    initialProduct ? String(initialProduct.price) : ""
  );
  const [compareAtPrice, setCompareAtPrice] = useState<string>(
    initialProduct?.compareAtPrice ? String(initialProduct.compareAtPrice) : ""
  );

  // Inventory State
  const [stockQuantity, setStockQuantity] = useState<string>(
    initialProduct ? String(initialProduct.stockQuantity) : "10"
  );
  const [sku, setSku] = useState(
    initialProduct?.variants?.[0]?.sku ||
      (initialProduct ? `DEAR-${initialProduct.id.toUpperCase()}` : "")
  );

  // Specifications State
  const defaultMaterial = initialProduct?.specifications?.material || "Eco-Friendly PLA Bioplastic";
  const isCustomMaterial = !COMMON_FILAMENTS.includes(defaultMaterial);
  const [material, setMaterial] = useState(
    isCustomMaterial ? "Other (Custom)" : defaultMaterial
  );
  const [customMaterial, setCustomMaterial] = useState(
    isCustomMaterial ? defaultMaterial : ""
  );
  const [color, setColor] = useState("Sky Blue");
  const [finish, setFinish] = useState(
    initialProduct?.specifications?.finish || "High-Resolution Layer Finish"
  );
  const [dimensions, setDimensions] = useState(
    initialProduct?.specifications?.dimensions || "12.5 cm (H) × 7.0 cm (W)"
  );
  const [care, setCare] = useState(
    initialProduct?.specifications?.care ||
      "Wipe with a soft, dry cloth. Keep away from extreme heat (>50°C)."
  );

  // Publishing State
  const [isActive, setIsActive] = useState(
    initialProduct ? initialProduct.isActive : true
  );
  const [isFeatured, setIsFeatured] = useState(
    initialProduct ? initialProduct.isFeatured : false
  );
  const [codEnabled, setCodEnabled] = useState<boolean>(
    initialProduct && initialProduct.codEnabled !== undefined
      ? Boolean(initialProduct.codEnabled)
      : true
  );
  const [codFee, setCodFee] = useState<string>(
    initialProduct && initialProduct.codFee !== undefined && initialProduct.codFee !== null
      ? String(initialProduct.codFee)
      : ""
  );
  const [dispatchLeadDays, setDispatchLeadDays] = useState<number>(
    initialProduct && initialProduct.dispatchLeadDays !== undefined
      ? Number(initialProduct.dispatchLeadDays)
      : 2
  );
  const [dispatchTimelineText, setDispatchTimelineText] = useState<string>(
    initialProduct?.dispatchTimelineText || ""
  );

  // Images & Variants State
  const [images, setImages] = useState<ProductImageItem[]>(initialImages);
  const [variants, setVariants] = useState<SampleProductVariant[]>(
    initialProduct?.variants || []
  );

  // Color Variants State
  const [hasColors, setHasColors] = useState<boolean>(
    Boolean(initialProduct?.hasColors)
  );
  const [colors, setColors] = useState<AdminProductColor[]>(() => {
    if (initialProduct?.colors && initialProduct.colors.length > 0) {
      return initialProduct.colors.map((c, cIdx) => ({
        id: c.id,
        name: c.name,
        hex: c.hex,
        sku: c.sku || "",
        stock: Number(c.stock ?? 0),
        priceOverride: c.priceOverride ?? null,
        isActive: c.isActive !== false,
        images: Array.isArray(c.images)
          ? c.images.map((imgUrl, imgIdx) => ({
              id: `color-img-${cIdx}-${imgIdx}`,
              url: typeof imgUrl === "string" ? imgUrl : (imgUrl as any).url || (imgUrl as any).storagePath,
              name: `${c.name} - ${imgIdx + 1}`,
              isPrimary: imgIdx === 0,
              isExisting: true,
            }))
          : [],
      }));
    }
    return [];
  });
  const [sharedImages, setSharedImages] = useState<ProductImageItem[]>(() => {
    if (!initialProduct?.sharedImages) return initialImages;
    return initialProduct.sharedImages.map((url, index) => ({
      id: `shared-existing-${index}`,
      url,
      name: `${initialProduct.name} - Shared Photo ${index + 1}`,
      isPrimary: index === 0,
      isExisting: true,
    }));
  });
  const [enablePriceOverrides, setEnablePriceOverrides] = useState<boolean>(() => {
    return Boolean(
      initialProduct?.colors?.some(
        (c) => c.priceOverride !== null && c.priceOverride !== undefined
      )
    );
  });

  // UI Control States
  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [savedProduct, setSavedProduct] = useState<SampleProduct | null>(null);

  // Save Error Diagnostics State
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [lastErrorReport, setLastErrorReport] = useState<SaveErrorReport | null>(null);
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [errorCopied, setErrorCopied] = useState(false);

  // Close error diagnostics modal on Escape key
  useEffect(() => {
    if (!showErrorModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowErrorModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showErrorModal]);

  const fieldFixHint = (field: string): string => {
    switch (field) {
      case "title":
        return "Enter a clear product title between 2 and 255 characters in Section 1.";
      case "slug":
        return "Use only lowercase letters, numbers, and hyphens (unique across products).";
      case "description":
        return "Write a short description of the product in Section 1.";
      case "price":
        return "Enter a valid selling price of 0 or greater in Section 2.";
      case "compareAtPrice":
        return "Leave Compare-at Price blank, or set it higher than the selling price.";
      case "stockQuantity":
        return "Enter a whole number 0 or greater for stock quantity.";
      case "category":
        return "Select an active catalog category from the Category dropdown.";
      case "sku":
        return "Give every product variant a unique non-empty SKU code.";
      default:
        return "Review the highlighted section and correct the value before saving again.";
    }
  };

  const explainStatusFix = (status: number, serverHint?: string): string => {
    if (serverHint) return serverHint;
    if (status === 400) return "One or more fields failed server validation. Check the message above and verify category, price, slug, and images.";
    if (status === 401) return "Your admin session expired. Sign in again at /admin/login and retry.";
    if (status === 403) return "Your account does not have administrator permission to save products.";
    if (status === 409) return "A product with the same URL slug or SKU already exists. Change the slug or SKU to make it unique.";
    if (status === 413) return "The uploaded image or payload is too large. Compress images under 5 MB each.";
    if (status === 503) return "The database could not be reached. Confirm local MySQL is running and try again.";
    return "Check the dev server terminal logs for details, then try saving again.";
  };

  // Helper to slugify titles safely
  const slugify = (text: string) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "") // remove non-alphanumeric except spaces and hyphens
      .replace(/[\s_-]+/g, "-") // replace spaces and underscores with single hyphen
      .replace(/^-+|-+$/g, ""); // trim leading/trailing hyphens
  };

  // Handle Title Change with auto-slug generation
  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTitle = e.target.value;
    setTitle(newTitle);
    if (!isSlugCustomized) {
      setSlug(slugify(newTitle));
    }
  };

  // Handle Slug Manual Edit
  const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setIsSlugCustomized(true);
    setSlug(slugify(e.target.value));
  };

  const handleResetSlug = () => {
    setIsSlugCustomized(false);
    setSlug(slugify(title));
  };

  // Mark field as touched for visible inline validation
  const handleBlur = (field: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    validateField(field);
  };

  // Thorough Dirty State Detection
  const isDirty = useMemo(() => {
    if (mode === "create") {
      return (
        title.trim() !== "" ||
        description.trim() !== "" ||
        price.trim() !== "" ||
        compareAtPrice.trim() !== "" ||
        images.length > 0 ||
        variants.length > 0 ||
        hasColors ||
        colors.length > 0 ||
        sku.trim() !== "" ||
        stockQuantity !== "10"
      );
    }

    if (!initialProduct) return false;

    const origPrice = String(initialProduct.price);
    const origCompare = initialProduct.compareAtPrice ? String(initialProduct.compareAtPrice) : "";
    const origStock = String(initialProduct.stockQuantity);
    const origSku = initialProduct.variants?.[0]?.sku || `DEAR-${initialProduct.id.toUpperCase()}`;
    const origMat = initialProduct.specifications?.material || "Eco-Friendly PLA Bioplastic";
    const origFinish = initialProduct.specifications?.finish || "High-Resolution Layer Finish";
    const origDim = initialProduct.specifications?.dimensions || "12.5 cm (H) × 7.0 cm (W)";
    const origCare = initialProduct.specifications?.care || "Wipe with a soft, dry cloth. Keep away from extreme heat (>50°C).";
    const currentMat = material === "Other (Custom)" ? customMaterial : material;

    return (
      title.trim() !== initialProduct.name ||
      slug.trim() !== initialProduct.slug ||
      description.trim() !== initialProduct.description ||
      category !== initialProduct.category ||
      price.trim() !== origPrice ||
      compareAtPrice.trim() !== origCompare ||
      stockQuantity.trim() !== origStock ||
      (sku.trim() !== "" && sku.trim() !== origSku) ||
      currentMat !== origMat ||
      finish !== origFinish ||
      dimensions.trim() !== origDim ||
      care.trim() !== origCare ||
      isActive !== initialProduct.isActive ||
      isFeatured !== initialProduct.isFeatured ||
      hasColors !== Boolean(initialProduct.hasColors) ||
      colors.length !== (initialProduct.colors?.length || 0) ||
      images.length !== initialImages.length ||
      images.some(
        (img, idx) =>
          img.url !== initialImages[idx]?.url ||
          img.isPrimary !== initialImages[idx]?.isPrimary
      ) ||
      variants.length !== (initialProduct.variants?.length || 0) ||
      variants.some((v, idx) => {
        const orig = initialProduct.variants?.[idx];
        if (!orig) return true;
        return (
          v.name !== orig.name ||
          v.sku !== orig.sku ||
          v.price !== orig.price ||
          v.stockQuantity !== orig.stockQuantity ||
          v.isActive !== orig.isActive ||
          (v.colorId || null) !== (orig.colorId || null) ||
          (v.sizeName || null) !== (orig.sizeName || null)
        );
      })
    );
  }, [
    mode,
    initialProduct,
    title,
    slug,
    description,
    category,
    price,
    compareAtPrice,
    stockQuantity,
    sku,
    material,
    customMaterial,
    finish,
    dimensions,
    care,
    isActive,
    isFeatured,
    hasColors,
    colors,
    images,
    initialImages,
    variants,
  ]);

  // Browser exit protection when form is dirty
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Validation logic
  const validateField = (field: string): boolean => {
    const newErrors = { ...errors };

    if (field === "title") {
      if (!title.trim()) {
        newErrors.title = "Product title is required.";
      } else if (title.trim().length < 3) {
        newErrors.title = "Title must be at least 3 characters.";
      } else if (title.length > 150) {
        newErrors.title = "Title cannot exceed 150 characters.";
      } else {
        delete newErrors.title;
      }
    }

    if (field === "slug") {
      if (!slug.trim()) {
        newErrors.slug = "URL slug is required.";
      } else {
        delete newErrors.slug;
      }
    }

    if (field === "description") {
      if (!description.trim()) {
        newErrors.description = "Product description is required.";
      } else if (description.trim().length < 10) {
        newErrors.description = "Description should be at least 10 characters.";
      } else {
        delete newErrors.description;
      }
    }

    if (field === "price") {
      const num = parseFloat(price);
      if (!price.trim()) {
        newErrors.price = "Selling price is required.";
      } else if (isNaN(num) || num <= 0) {
        newErrors.price = "Price must be a positive number greater than 0.";
      } else {
        delete newErrors.price;
      }
    }

    if (field === "compareAtPrice" && compareAtPrice.trim()) {
      const numComp = parseFloat(compareAtPrice);
      const numPrice = parseFloat(price);
      if (isNaN(numComp) || numComp < 0) {
        newErrors.compareAtPrice = "Compare-at price cannot be negative.";
      } else if (!isNaN(numPrice) && numComp <= numPrice) {
        newErrors.compareAtPrice =
          "Compare-at price must be higher than selling price to offer a discount.";
      } else {
        delete newErrors.compareAtPrice;
      }
    } else if (field === "compareAtPrice" && !compareAtPrice.trim()) {
      delete newErrors.compareAtPrice;
    }

    if (field === "stockQuantity") {
      const stock = parseInt(stockQuantity, 10);
      if (stockQuantity.trim() === "" || isNaN(stock) || stock < 0) {
        newErrors.stockQuantity = "Stock quantity must be 0 or greater.";
      } else {
        delete newErrors.stockQuantity;
      }
    }

    if (field === "category") {
      if (!category) {
        newErrors.category = "Please select a catalog category.";
      } else {
        delete newErrors.category;
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateAll = (): boolean => {
    const newErrors: FormErrors = {};

    if (!title.trim()) {
      newErrors.title = "Product title is required.";
    } else if (title.trim().length < 3) {
      newErrors.title = "Title must be at least 3 characters.";
    }

    if (!slug.trim()) {
      newErrors.slug = "URL slug is required.";
    }

    if (!description.trim()) {
      newErrors.description = "Product description is required.";
    } else if (description.trim().length < 10) {
      newErrors.description = "Description should be at least 10 characters.";
    }

    const numPrice = parseFloat(price);
    if (!price.trim()) {
      newErrors.price = "Selling price is required.";
    } else if (isNaN(numPrice) || numPrice <= 0) {
      newErrors.price = "Price must be a positive number greater than 0.";
    }

    if (compareAtPrice.trim()) {
      const numComp = parseFloat(compareAtPrice);
      if (isNaN(numComp) || numComp < 0) {
        newErrors.compareAtPrice = "Compare-at price cannot be negative.";
      } else if (!isNaN(numPrice) && numComp <= numPrice) {
        newErrors.compareAtPrice =
          "Compare-at price must be higher than selling price to offer a discount.";
      }
    }

    const stock = parseInt(stockQuantity, 10);
    if (stockQuantity.trim() === "" || isNaN(stock) || stock < 0) {
      newErrors.stockQuantity = "Stock quantity must be 0 or greater.";
    }

    if (!category) {
      newErrors.category = "Please select a catalog category.";
    }

    if (hasColors) {
      if (colors.length === 0) {
        newErrors.title = "At least one color variant is required when multiple colors are enabled.";
      }
      const names = new Set<string>();
      for (const c of colors) {
        if (!c.name.trim()) {
          newErrors.title = "All color variants must have a name.";
          break;
        }
        const lower = c.name.trim().toLowerCase();
        if (names.has(lower)) {
          newErrors.title = `Duplicate color name "${c.name.trim()}". Color names must be unique.`;
          break;
        }
        names.add(lower);
        if (!/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(c.hex)) {
          newErrors.title = `Invalid hex code "${c.hex}" for color "${c.name}".`;
          break;
        }
        if (typeof c.stock !== "number" || isNaN(c.stock) || c.stock < 0) {
          newErrors.title = `Color "${c.name}" must have stock quantity of 0 or greater.`;
          break;
        }
      }
    }

    if (variants.length > 0) {
      const seenVariantSkus = new Set<string>();
      const seenCombos = new Set<string>();
      for (const v of variants) {
        if (!v.name.trim()) {
          newErrors.title = "All product variants must have a name.";
          break;
        }
        if (!v.sku.trim()) {
          newErrors.sku = "All product variants must have an SKU.";
          break;
        }
        const cleanSku = v.sku.trim().toUpperCase();
        if (seenVariantSkus.has(cleanSku)) {
          newErrors.sku = `Duplicate variant SKU "${cleanSku}". All variant SKUs must be unique.`;
          break;
        }
        seenVariantSkus.add(cleanSku);

        if (v.price !== undefined && v.price !== null) {
          const p = Number(v.price);
          if (isNaN(p) || p < 0) {
            newErrors.price = `Variant "${v.name}" has an invalid price. Price cannot be negative.`;
            break;
          }
        }

        if (typeof v.stockQuantity !== "number" || isNaN(v.stockQuantity) || v.stockQuantity < 0) {
          newErrors.stockQuantity = `Variant "${v.name}" must have a stock quantity of 0 or greater.`;
          break;
        }

        if (v.colorId || v.sizeName) {
          const comboKey = `${v.colorId || "none"}::${(v.sizeName || "").trim().toLowerCase()}`;
          if (seenCombos.has(comboKey)) {
            newErrors.title = `Duplicate variant combination "${v.name}". Each color and size combination must be unique.`;
            break;
          }
          seenCombos.add(comboKey);
        }
      }
    }

    setErrors(newErrors);
    setTouched({
      title: true,
      slug: true,
      description: true,
      price: true,
      compareAtPrice: true,
      stockQuantity: true,
      category: true,
    });

    return Object.keys(newErrors).length === 0;
  };

  // Form submission handler
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaveErrorMessage(null);
    setLastErrorReport(null);

    if (!validateAll()) {
      // Collect every validation issue into the diagnostic report so the admin sees exactly why save stopped.
      const collected: SaveErrorDetailItem[] = [];
      const addCheck = (field: string, msg?: string) => {
        if (msg) collected.push({ field, reason: msg, fix: fieldFixHint(field) });
      };
      addCheck(
        "title",
        !title.trim()
          ? "Product title is required."
          : title.trim().length < 3
          ? "Title must be at least 3 characters."
          : undefined
      );
      addCheck("slug", !slug.trim() ? "URL slug is required." : undefined);
      addCheck(
        "description",
        !description.trim()
          ? "Product description is required."
          : description.trim().length < 10
          ? "Description should be at least 10 characters."
          : undefined
      );
      const pVal = parseFloat(price);
      addCheck(
        "price",
        !price.trim()
          ? "Selling price is required."
          : isNaN(pVal) || pVal <= 0
          ? "Price must be a positive number greater than 0."
          : undefined
      );
      if (compareAtPrice.trim() !== "") {
        const cVal = parseFloat(compareAtPrice);
        if (isNaN(cVal) || cVal < 0) addCheck("compareAtPrice", "Compare-at price cannot be negative.");
        else if (!isNaN(pVal) && cVal <= pVal) addCheck("compareAtPrice", "Compare-at price must be higher than selling price to offer a discount.");
      }
      const sVal = parseInt(stockQuantity, 10);
      addCheck("stockQuantity", stockQuantity.trim() === "" || isNaN(sVal) || sVal < 0 ? "Stock quantity must be 0 or greater." : undefined);
      addCheck("category", !category ? "Please select a catalog category." : undefined);
      if (hasColors) {
        if (colors.length === 0) {
          collected.push({
            field: "colors",
            reason: "At least one color variant is required when multiple colors are enabled.",
            fix: "Add a color in the Color Variants section or turn off multiple colors.",
          });
        }
        const seenColorNames = new Set<string>();
        for (const c of colors) {
          if (!c.name.trim()) {
            collected.push({
              field: "colors.name",
              reason: "All color variants must have a name.",
              fix: "Enter a name for every color variant row.",
            });
          } else {
            const lower = c.name.trim().toLowerCase();
            if (seenColorNames.has(lower)) {
              collected.push({
                field: "colors.name",
                reason: `Duplicate color name "${c.name.trim()}". Color names must be unique.`,
                fix: "Rename duplicate colors so every color option has a unique name.",
              });
            }
            seenColorNames.add(lower);
          }
          if (!/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(c.hex)) {
            collected.push({
              field: "colors.hex",
              reason: `Invalid hex code "${c.hex}" for color "${c.name || "Unnamed"}".`,
              fix: "Pick a valid color swatch or enter a 3/6-digit hex code like #9EC589.",
            });
          }
          if (typeof c.stock !== "number" || isNaN(c.stock) || c.stock < 0) {
            collected.push({
              field: "colors.stock",
              reason: `Color "${c.name || "Unnamed"}" must have stock quantity of 0 or greater.`,
              fix: "Set a whole number 0 or higher for each color's stock.",
            });
          }
        }
      }
      if (variants.length > 0) {
        const seenSkus = new Set<string>();
        const seenCombos = new Set<string>();
        for (const v of variants) {
          if (!v.name.trim()) {
            collected.push({ field: "variant.name", reason: "All product variants must have a name.", fix: "Fill in a name for every variant row." });
          }
          if (!v.sku.trim()) {
            collected.push({ field: "variant.sku", reason: `Variant "${v.name || "Unnamed"}" is missing an SKU.`, fix: "Enter a unique SKU for every variant row." });
          } else {
            const skuKey = v.sku.trim().toUpperCase();
            if (seenSkus.has(skuKey)) {
              collected.push({ field: "variant.sku", reason: `Duplicate variant SKU "${skuKey}". All variant SKUs must be unique.`, fix: "Change duplicate variant SKUs so every row is unique." });
            }
            seenSkus.add(skuKey);
          }
          if (v.price !== undefined && v.price !== null) {
            const vp = Number(v.price);
            if (isNaN(vp) || vp < 0) {
              collected.push({ field: "variant.price", reason: `Variant "${v.name || "Unnamed"}" has an invalid price. Price cannot be negative.`, fix: "Enter a non-negative price or leave blank to use base price." });
            }
          }
          if (typeof v.stockQuantity !== "number" || isNaN(v.stockQuantity) || v.stockQuantity < 0) {
            collected.push({ field: "variant.stock", reason: `Variant "${v.name || "Unnamed"}" must have a stock quantity of 0 or greater.`, fix: "Set a whole number 0 or higher for this variant's stock." });
          }
          if (v.colorId || v.sizeName) {
            const comboKey = `${v.colorId || "none"}::${(v.sizeName || "").trim().toLowerCase()}`;
            if (seenCombos.has(comboKey)) {
              collected.push({ field: "variant.combination", reason: `Duplicate variant combination "${v.name}". Each color and size combination must be unique.`, fix: "Change or remove the duplicate color/size variant row." });
            }
            seenCombos.add(comboKey);
          }
        }
      }
      const summary =
        collected.length > 0
          ? `Cannot save product: ${collected.length} field${collected.length === 1 ? "" : "s"} need attention (${collected[0].reason})`
          : "Cannot save product due to validation errors. Click View Error Details to inspect.";
      setSaveErrorMessage(summary);
      setLastErrorReport({
        stage: "validation",
        summary,
        occurredAt: new Date().toLocaleTimeString("en-IN"),
        items:
          collected.length > 0
            ? collected
            : [{ reason: "One or more form fields failed validation.", fix: "Review Sections 1–5 for red inline error messages." }],
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setIsSubmitting(true);

    try {
      // Helper to upload single ProductImageItem
      const uploadImageItem = async (
        img: ProductImageItem,
        fallbackName: string
      ): Promise<string> => {
        if (img.file instanceof File) {
          const formData = new FormData();
          formData.append("file", img.file);

          const uploadRes = await fetch("/api/admin/products/images", {
            method: "POST",
            body: formData,
          });

          if (!uploadRes.ok) {
            const uploadErr = await uploadRes.json().catch(() => null);
            const reason =
              uploadErr?.error || `Failed to upload image "${img.name || fallbackName}" (HTTP ${uploadRes.status})`;
            setLastErrorReport({
              stage: "image_upload",
              summary: reason,
              httpStatus: uploadRes.status,
              endpoint: "POST /api/admin/products/images",
              occurredAt: new Date().toLocaleTimeString("en-IN"),
              items: [
                {
                  field: `image (${img.name || fallbackName})`,
                  reason,
                  fix: explainStatusFix(uploadRes.status, "Use a JPEG, PNG, or WebP image file under 5 MB."),
                },
              ],
            });
            throw new Error(reason);
          }

          const uploadData = await uploadRes.json().catch(() => null);
          if (uploadData?.ok && uploadData.image?.url) {
            return uploadData.image.url;
          }
          const reason =
            uploadData?.error || `Failed to upload image "${img.name || fallbackName}" (invalid server response)`;
          setLastErrorReport({
            stage: "image_upload",
            summary: reason,
            httpStatus: uploadRes.status,
            endpoint: "POST /api/admin/products/images",
            occurredAt: new Date().toLocaleTimeString("en-IN"),
            items: [
              {
                field: `image (${img.name || fallbackName})`,
                reason,
                fix: "Try re-selecting the image as a JPEG, PNG, or WebP file under 5 MB.",
              },
            ],
          });
          throw new Error(reason);
        }
        return img.url;
      };

      const finalImages: Array<{
        storagePath: string;
        altText?: string | null;
        sortOrder: number;
        colorId?: string | null;
      }> = [];

      let finalColorsPayload: any[] = [];
      let parsedStock = parseInt(stockQuantity, 10) || 0;

      if (hasColors) {
        if (colors.length === 0) {
          throw new Error("Please add at least one color variant or disable multiple colors.");
        }

        // 1a. Upload Shared Images
        const effectiveShared = sharedImages;
        for (let i = 0; i < effectiveShared.length; i++) {
          const img = effectiveShared[i];
          const storagePath = await uploadImageItem(img, `${title.trim()} - Shared Photo ${i + 1}`);
          finalImages.push({
            storagePath,
            altText: img.name || title.trim(),
            sortOrder: img.isPrimary ? 0 : i + 1,
            colorId: null,
          });
        }

        // 1b. Upload Color-specific Images & construct colors
        let totalVariantStock = 0;
        for (let cIdx = 0; cIdx < colors.length; cIdx++) {
          const col = colors[cIdx];
          const colorId = col.id || crypto.randomUUID();
          const colStock = Number(col.stock) || 0;
          totalVariantStock += colStock;

          for (let imgIdx = 0; imgIdx < col.images.length; imgIdx++) {
            const img = col.images[imgIdx];
            const storagePath = await uploadImageItem(
              img,
              `${title.trim()} - ${col.name} Photo ${imgIdx + 1}`
            );
            finalImages.push({
              storagePath,
              altText: img.name || `${title.trim()} - ${col.name}`,
              sortOrder: img.isPrimary ? 0 : imgIdx + 1,
              colorId: colorId,
            });
          }

          finalColorsPayload.push({
            id: colorId,
            name: col.name.trim(),
            hex: col.hex.trim(),
            sku: col.sku?.trim() || null,
            stock: colStock,
            priceOverride:
              enablePriceOverrides &&
              col.priceOverride !== null &&
              col.priceOverride !== undefined &&
              !isNaN(Number(col.priceOverride))
                ? Number(col.priceOverride)
                : null,
            isActive: col.isActive !== false,
            sortOrder: cIdx,
          });
        }

        parsedStock = totalVariantStock;
      } else {
        // Single SKU legacy flow
        for (let i = 0; i < images.length; i++) {
          const img = images[i];
          const storagePath = await uploadImageItem(img, `${title.trim()} - Photo ${i + 1}`);
          finalImages.push({
            storagePath,
            altText: img.name || title.trim(),
            sortOrder: img.isPrimary ? 0 : i + 1,
            colorId: null,
          });
        }
      }

      // 2. Resolve Category ID
      const selectedCategoryObj = categoriesList.find(
        (c: any) =>
          c.id === category ||
          c.name?.toLowerCase() === category?.toLowerCase() ||
          c.slug?.toLowerCase() === category?.toLowerCase()
      );
      const categoryId = selectedCategoryObj?.id || null;

      // 3. Format Variants
      const formattedVariants = variants.map((v) => ({
        id: v.id && !v.id.startsWith("var-temp-") && !v.id.startsWith("new-") ? v.id : undefined,
        colorId: v.colorId ? v.colorId.trim() : null,
        sizeName: v.sizeName ? v.sizeName.trim() : null,
        name: v.name.trim(),
        sku: v.sku.trim(),
        price:
          v.price !== undefined && v.price !== null && !isNaN(Number(v.price))
            ? Number(v.price)
            : null,
        stockQuantity: Math.max(0, Number(v.stockQuantity || 0)),
        isActive: v.isActive !== false,
      }));

      // If variants exist, total stock is calculated from variant inventory
      if (formattedVariants.length > 0) {
        parsedStock = formattedVariants.reduce(
          (sum, v) => sum + (v.stockQuantity || 0),
          0
        );
      }

      // Ensure proper sorting by sortOrder and re-index sequentially
      finalImages.sort((a, b) => a.sortOrder - b.sortOrder);
      finalImages.forEach((img, idx) => {
        img.sortOrder = idx;
      });

      // 4. Parse Pricing & Inventory
      const parsedPrice = parseFloat(price);
      const parsedCompareAt = compareAtPrice.trim() ? parseFloat(compareAtPrice) : null;

      // 5. Send Real API Request
      let res: Response;
      if (isEdit && initialProduct) {
        // PATCH /api/admin/products/:id
        const patchPayload: Record<string, any> = {
          name: title.trim(),
          slug: slug.trim(),
          description: description.trim(),
          price: parsedPrice,
          compareAtPrice: parsedCompareAt,
          stockQuantity: parsedStock,
          categoryId: categoryId,
          isActive: isActive,
          isFeatured: isFeatured,
          hasColors: hasColors,
          codEnabled: codEnabled,
          codFee: codFee.trim() !== "" ? parseFloat(codFee) : null,
          dispatchLeadDays: Number(dispatchLeadDays) || 2,
          dispatchTimelineText: dispatchTimelineText.trim() || null,
          colors: hasColors ? finalColorsPayload : [],
          images: finalImages,
          variants: formattedVariants,
        };

        res = await fetch(`/api/admin/products/${encodeURIComponent(initialProduct.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patchPayload),
        });
      } else {
        // POST /api/admin/products
        const createPayload: Record<string, any> = {
          name: title.trim(),
          slug: slug.trim(),
          description: description.trim(),
          price: parsedPrice,
          compareAtPrice: parsedCompareAt,
          stockQuantity: parsedStock,
          categoryId: categoryId,
          isActive: isActive,
          isFeatured: isFeatured,
          hasColors: hasColors,
          codEnabled: codEnabled,
          codFee: codFee.trim() !== "" ? parseFloat(codFee) : null,
          dispatchLeadDays: Number(dispatchLeadDays) || 2,
          dispatchTimelineText: dispatchTimelineText.trim() || null,
          colors: hasColors ? finalColorsPayload : [],
          images: finalImages,
          variants: formattedVariants,
        };

        res = await fetch("/api/admin/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(createPayload),
        });
      }

      const resData = await res.json().catch(() => null);

      if (!res.ok || !resData?.ok) {
        const endpointLabel =
          isEdit && initialProduct
            ? `PATCH /api/admin/products/${initialProduct.id}`
            : "POST /api/admin/products";
        const errorMsg =
          resData?.error ||
          (res.status === 401
            ? "Your session has expired. Please log in as an administrator."
            : res.status === 403
            ? "Access denied. Founder administrator privileges required."
            : res.status === 409
            ? "A product with this URL slug or SKU already exists. Please customize the slug."
            : `Failed to save product to database (HTTP ${res.status}).`);
        setSaveErrorMessage(errorMsg);
        setLastErrorReport({
          stage: "api_save",
          summary: errorMsg,
          httpStatus: res.status,
          endpoint: endpointLabel,
          serverCode: resData?.code || undefined,
          occurredAt: new Date().toLocaleTimeString("en-IN"),
          items: [
            {
              field: resData?.code || "API Response",
              reason: errorMsg,
              fix: explainStatusFix(res.status, resData?.hint),
            },
          ],
        });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const returnedProduct = resData.product;
      const primaryImg =
        (Array.isArray(returnedProduct.images) && returnedProduct.images[0]?.url) ||
        returnedProduct.primaryImage ||
        finalImages[0]?.storagePath ||
        "/product-samples/1.jpeg";

      const mappedSuccessProduct: SampleProduct = {
        id: returnedProduct.id,
        name: returnedProduct.name,
        slug: returnedProduct.slug,
        description: returnedProduct.description,
        price: Number(returnedProduct.price),
        compareAtPrice:
          returnedProduct.compareAtPrice !== null && returnedProduct.compareAtPrice !== undefined
            ? Number(returnedProduct.compareAtPrice)
            : null,
        image: primaryImg,
        images:
          Array.isArray(returnedProduct.images) && returnedProduct.images.length > 0
            ? returnedProduct.images.map((img: any) => img.url || img.storagePath)
            : finalImages.map((img) => img.storagePath),
        category:
          returnedProduct.category?.name ||
          selectedCategoryObj?.name ||
          category ||
          "3D Printing",
        categorySlug:
          returnedProduct.category?.slug ||
          selectedCategoryObj?.slug ||
          slugify(category),
        isFeatured: Boolean(returnedProduct.isFeatured),
        isPopular: false,
        isActive: Boolean(returnedProduct.isActive),
        stockQuantity: Number(returnedProduct.stockQuantity),
        specifications: {
          material: material === "Other (Custom)" ? customMaterial : material,
          dimensions: dimensions.trim() || undefined,
          finish: finish.trim() || undefined,
          care: care.trim() || undefined,
          process: "High-Resolution FDM 3D Printing",
        },
        variants: returnedProduct.variants?.length > 0 ? returnedProduct.variants : undefined,
        hasColors: Boolean(returnedProduct.hasColors ?? returnedProduct.has_colors ?? hasColors),
        colors: returnedProduct.colors || (hasColors ? finalColorsPayload : undefined),
        codEnabled: Boolean(returnedProduct.codEnabled ?? returnedProduct.cod_enabled ?? codEnabled),
        codFee: returnedProduct.codFee !== undefined ? returnedProduct.codFee : (returnedProduct.cod_fee !== undefined ? returnedProduct.cod_fee : null),
        dispatchLeadDays: Number(returnedProduct.dispatchLeadDays ?? returnedProduct.dispatch_lead_days ?? 2),
        dispatchTimelineText: returnedProduct.dispatchTimelineText ?? returnedProduct.dispatch_timeline_text ?? null,
      };

      setSavedProduct(mappedSuccessProduct);
      router.refresh();
    } catch (err: unknown) {
      console.warn("[AdminProductForm Save Error]", err);
      const msg = err instanceof Error ? err.message : "Failed to persist product. Please try again.";
      setSaveErrorMessage(msg);
      setLastErrorReport((prev) =>
        prev
          ? prev
          : {
              stage: "network",
              summary: msg,
              occurredAt: new Date().toLocaleTimeString("en-IN"),
              items: [
                {
                  field: "Request",
                  reason: msg,
                  fix: "Check your connection and verify the server is running, then click Try Again.",
                },
              ],
            }
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reset form to blank state for "Create Another" in create mode
  const handleResetForm = () => {
    setTitle("");
    setSlug("");
    setIsSlugCustomized(false);
    setDescription("");
    setPrice("");
    setCompareAtPrice("");
    setStockQuantity("10");
    setSku("");
    setImages([]);
    setVariants([]);
    setIsActive(true);
    setIsFeatured(false);
    setCodEnabled(true);
    setCodFee("");
    setDispatchLeadDays(2);
    setDispatchTimelineText("");
    setErrors({});
    setTouched({});
    setSaveErrorMessage(null);
    setLastErrorReport(null);
    setShowErrorModal(false);
    setErrorCopied(false);
    setSavedProduct(null);
  };

  // Handle Cancel / Back Navigation
  const handleCancelClick = () => {
    if (isDirty) {
      setShowDiscardModal(true);
    } else {
      router.push("/admin/products");
    }
  };

  const primaryImage = hasColors
    ? colors.find((c) => c.images.length > 0)?.images[0]?.url ||
      sharedImages[0]?.url ||
      images.find((i) => i.isPrimary)?.url ||
      images[0]?.url ||
      null
    : images.find((i) => i.isPrimary)?.url || images[0]?.url || null;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-16">
      {/* ====================================================================
          1. OPERATIONAL TOP BAR & BREADCRUMB NAVIGATION
          ==================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200/80">
        <div className="space-y-1">
          <button
            type="button"
            onClick={handleCancelClick}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-500 hover:text-neutral-900 transition-colors cursor-pointer group"
          >
            <ArrowLeftIcon
              size={14}
              className="group-hover:-translate-x-0.5 transition-transform"
            />
            <span>Back to Products</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-neutral-900">
              {isEdit ? "Edit Product" : "Add Product"}
            </h1>

            {/* In Edit mode: show current status & stock badges near heading */}
            {isEdit ? (
              <div className="flex items-center gap-1.5 ml-1">
                {/* Active Badge */}
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    isActive
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-neutral-100 text-neutral-500 border-neutral-200"
                  }`}
                >
                  {isActive ? "Active" : "Inactive"}
                </span>

                {/* Stock Badge */}
                {(parseInt(stockQuantity, 10) || 0) <= 0 ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-red-700 border border-red-200">
                    Out of Stock
                  </span>
                ) : (parseInt(stockQuantity, 10) || 0) <= 5 ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                    Low Stock ({stockQuantity})
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    In Stock ({stockQuantity})
                  </span>
                )}
              </div>
            ) : (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/20 text-neutral-900 border border-primary/30">
                New Product
              </span>
            )}
          </div>

          <p className="text-xs sm:text-sm text-neutral-500">
            {isEdit
              ? "Update product details, pricing, inventory, and storefront settings."
              : "Create a new 3D printed product for the Dearr catalog."}
          </p>
        </div>

        {/* Top Action Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCancelClick}
            className="px-4 py-2.5 rounded-xl border border-neutral-300 hover:bg-neutral-100 text-xs sm:text-sm font-bold text-neutral-700 transition-all cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm tracking-wide text-neutral-900 bg-primary hover:bg-[#91BC7A] active:scale-98 transition-all shadow-xs focus-visible:outline-2 focus-visible:outline-neutral-900 disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-neutral-900 border-t-transparent animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <CheckCircleIcon size={16} />
                <span>{isEdit ? "Save Changes" : "Save Product"}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Save Error Alert Banner with View Error Details action */}
      {saveErrorMessage && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-150"
        >
          <div className="flex items-start gap-2.5 text-xs text-red-900 font-medium min-w-0">
            <AlertCircleIcon size={18} className="text-red-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="font-bold block">Save Failed</span>
              <span className="break-words">{saveErrorMessage}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {lastErrorReport && (
              <button
                type="button"
                onClick={() => setShowErrorModal(true)}
                className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-lg border border-red-300 bg-white hover:bg-red-100/60 text-red-800 text-xs font-bold transition-colors cursor-pointer"
              >
                View Error Details
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSubmit()}
              className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Try Again
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
          2. TWO-COLUMN LAYOUT (FORM ~65%, STICKY SUMMARY ~35%)
          ==================================================================== */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left Column: Form Sections (8 Cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Section 1: Product Information */}
          <div className="bg-surface rounded-2xl border border-neutral-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-800">
                1. Product Information
              </h2>
              <span className="text-[10px] text-neutral-400 font-medium">
                Core Catalog Metadata
              </span>
            </div>

            {/* Title Field */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="product-title"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Product Title <span className="text-error">*</span>
                </label>
                <span className="text-[10px] text-neutral-400">
                  {title.length} / 150 characters
                </span>
              </div>
              <input
                id="product-title"
                type="text"
                maxLength={150}
                value={title}
                onChange={handleTitleChange}
                onBlur={() => handleBlur("title")}
                placeholder="e.g. 3D Printed Radha Krishna Figurine (12.5 cm)"
                aria-invalid={!!errors.title && touched.title}
                aria-describedby={errors.title && touched.title ? "title-error" : undefined}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-neutral-900 placeholder:text-neutral-400 bg-white transition-all focus:outline-none focus:ring-2 ${
                  errors.title && touched.title
                    ? "border-error focus:ring-error/20"
                    : "border-neutral-300 focus:border-primary focus:ring-primary/20"
                }`}
              />
              {errors.title && touched.title && (
                <p id="title-error" role="alert" className="text-xs text-error font-medium">
                  {errors.title}
                </p>
              )}
            </div>

            {/* Slug Field */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="product-slug"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Product URL Slug <span className="text-error">*</span>
                </label>
                {isSlugCustomized && (
                  <button
                    type="button"
                    onClick={handleResetSlug}
                    className="text-[11px] font-semibold text-neutral-500 hover:text-neutral-900 hover:underline cursor-pointer"
                  >
                    Reset to auto-generated
                  </button>
                )}
              </div>
              <div className="flex items-center rounded-xl border border-neutral-300 bg-neutral-50 overflow-hidden focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                <span className="px-3 text-xs font-medium text-neutral-500 select-none border-r border-neutral-200">
                  dearr.in/product/
                </span>
                <input
                  id="product-slug"
                  type="text"
                  value={slug}
                  onChange={handleSlugChange}
                  onBlur={() => handleBlur("slug")}
                  placeholder="3d-printed-radha-krishna-figurine"
                  aria-invalid={!!errors.slug && touched.slug}
                  aria-describedby={errors.slug && touched.slug ? "slug-error" : undefined}
                  className="w-full px-3 py-2.5 text-xs font-mono text-neutral-800 bg-transparent focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-neutral-400">
                Lowercase, URL-safe slug. Auto-updated from title unless manually edited.
              </p>
              {errors.slug && touched.slug && (
                <p id="slug-error" role="alert" className="text-xs text-error font-medium">
                  {errors.slug}
                </p>
              )}
            </div>

            {/* Description Field */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="product-description"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Product Description <span className="text-error">*</span>
                </label>
                <span className="text-[10px] text-neutral-400">
                  {description.length} / 1000 characters
                </span>
              </div>
              <textarea
                id="product-description"
                rows={4}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={() => handleBlur("description")}
                placeholder="Describe the 3D printed model, print craftsmanship, aesthetic details, and recommended setting (altar, desk, living space)..."
                aria-invalid={!!errors.description && touched.description}
                aria-describedby={
                  errors.description && touched.description ? "desc-error" : undefined
                }
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-neutral-900 placeholder:text-neutral-400 bg-white transition-all focus:outline-none focus:ring-2 ${
                  errors.description && touched.description
                    ? "border-error focus:ring-error/20"
                    : "border-neutral-300 focus:border-primary focus:ring-primary/20"
                }`}
              />
              {errors.description && touched.description && (
                <p id="desc-error" role="alert" className="text-xs text-error font-medium">
                  {errors.description}
                </p>
              )}
            </div>
          </div>

          {/* Section 2: Product Images */}
          <div className="bg-surface rounded-2xl border border-neutral-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-800">
                2. Visual Gallery
              </h2>
              <span className="text-[10px] text-neutral-400 font-medium">
                {hasColors ? "Shared Photos (Shown for all colors)" : isEdit ? "Manage Existing & New Images" : "Upload Product Gallery"}
              </span>
            </div>

            <AdminProductImageUpload
              images={images}
              onChange={(updated) => {
                setImages(updated);
                setSharedImages(updated);
              }}
              error={errors.images}
            />
          </div>

          {/* Section: Product Colors & Swatches */}
          <div className="bg-surface rounded-2xl border border-neutral-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-800">
                Color Variants &amp; Galleries
              </h2>
              <span className="text-[10px] text-neutral-400 font-medium">
                Multi-Color 3D Printing
              </span>
            </div>

            <AdminProductColors
              hasColors={hasColors}
              onToggleHasColors={(enabled) => setHasColors(enabled)}
              colors={colors}
              onChangeColors={(updated) => setColors(updated)}
              sharedImages={sharedImages}
              onChangeSharedImages={(updated) => {
                setSharedImages(updated);
                setImages(updated);
              }}
              enablePriceOverrides={enablePriceOverrides}
              onToggleEnablePriceOverrides={(enabled) => setEnablePriceOverrides(enabled)}
              basePrice={parseFloat(price) || 0}
              baseSku={sku.trim()}
            />
          </div>

          {/* Section 3: Pricing & Margins */}
          <div className="bg-surface rounded-2xl border border-neutral-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-800">
                3. Pricing &amp; Margins
              </h2>
              <span className="text-[10px] text-neutral-400 font-medium">
                INR (₹) Currency Presentation
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Selling Price */}
              <div className="space-y-1.5">
                <label
                  htmlFor="product-price"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Selling Price (₹) <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 font-bold text-sm">
                    ₹
                  </span>
                  <input
                    id="product-price"
                    type="number"
                    min="0"
                    step="1"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    onBlur={() => handleBlur("price")}
                    placeholder="799"
                    aria-invalid={!!errors.price && touched.price}
                    aria-describedby={errors.price && touched.price ? "price-error" : undefined}
                    className={`w-full pl-8 pr-3.5 py-2.5 rounded-xl border text-sm font-bold text-neutral-900 placeholder:text-neutral-400 bg-white transition-all focus:outline-none focus:ring-2 ${
                      errors.price && touched.price
                        ? "border-error focus:ring-error/20"
                        : "border-neutral-300 focus:border-primary focus:ring-primary/20"
                    }`}
                  />
                </div>
                {errors.price && touched.price && (
                  <p id="price-error" role="alert" className="text-xs text-error font-medium">
                    {errors.price}
                  </p>
                )}
              </div>

              {/* Compare-at Price */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="product-compare-at"
                    className="block text-xs font-bold text-neutral-700"
                  >
                    Compare-at Price (₹)
                  </label>
                  <span className="text-[10px] text-neutral-400">Optional reference</span>
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 font-bold text-sm">
                    ₹
                  </span>
                  <input
                    id="product-compare-at"
                    type="number"
                    min="0"
                    step="1"
                    value={compareAtPrice}
                    onChange={(e) => setCompareAtPrice(e.target.value)}
                    onBlur={() => handleBlur("compareAtPrice")}
                    placeholder="999"
                    aria-invalid={!!errors.compareAtPrice && touched.compareAtPrice}
                    aria-describedby={
                      errors.compareAtPrice && touched.compareAtPrice
                        ? "compare-at-error"
                        : undefined
                    }
                    className={`w-full pl-8 pr-3.5 py-2.5 rounded-xl border text-sm font-medium text-neutral-800 placeholder:text-neutral-400 bg-white transition-all focus:outline-none focus:ring-2 ${
                      errors.compareAtPrice && touched.compareAtPrice
                        ? "border-error focus:ring-error/20"
                        : "border-neutral-300 focus:border-primary focus:ring-primary/20"
                    }`}
                  />
                </div>
                {errors.compareAtPrice && touched.compareAtPrice && (
                  <p
                    id="compare-at-error"
                    role="alert"
                    className="text-xs text-error font-medium"
                  >
                    {errors.compareAtPrice}
                  </p>
                )}
              </div>
            </div>

            {/* Discount calculation preview strip */}
            {parseFloat(price) > 0 &&
              parseFloat(compareAtPrice) > parseFloat(price) && (
                <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <div className="flex items-center gap-2">
                    <SparklesIcon size={16} className="text-emerald-700" />
                    <span>
                      Customer savings:{" "}
                      <strong>
                        ₹
                        {(
                          parseFloat(compareAtPrice) - parseFloat(price)
                        ).toLocaleString("en-IN")}
                      </strong>
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-emerald-200 text-emerald-900">
                    {Math.round(
                      ((parseFloat(compareAtPrice) - parseFloat(price)) /
                        parseFloat(compareAtPrice)) *
                        100
                    )}
                    % OFF
                  </span>
                </div>
              )}
          </div>

          {/* Section 4: Inventory & Stock */}
          <div className="bg-surface rounded-2xl border border-neutral-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-800">
                4. Inventory &amp; Stock
              </h2>
              <span className="text-[10px] text-neutral-400 font-medium">
                Physical Workshop Units
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Stock Quantity */}
              <div className="space-y-1.5">
                <label
                  htmlFor="product-stock"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Stock Quantity <span className="text-error">*</span>
                </label>
                <input
                  id="product-stock"
                  type="number"
                  min="0"
                  step="1"
                  value={stockQuantity}
                  onChange={(e) => setStockQuantity(e.target.value)}
                  onBlur={() => handleBlur("stockQuantity")}
                  placeholder="10"
                  aria-invalid={!!errors.stockQuantity && touched.stockQuantity}
                  aria-describedby={
                    errors.stockQuantity && touched.stockQuantity ? "stock-error" : undefined
                  }
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold text-neutral-900 bg-white transition-all focus:outline-none focus:ring-2 ${
                    errors.stockQuantity && touched.stockQuantity
                      ? "border-error focus:ring-error/20"
                      : "border-neutral-300 focus:border-primary focus:ring-primary/20"
                  }`}
                />
                {errors.stockQuantity && touched.stockQuantity && (
                  <p id="stock-error" role="alert" className="text-xs text-error font-medium">
                    {errors.stockQuantity}
                  </p>
                )}
              </div>

              {/* SKU Field */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="product-sku"
                    className="block text-xs font-bold text-neutral-700"
                  >
                    SKU Identifier
                  </label>
                  <span className="text-[10px] text-neutral-400">Optional internal code</span>
                </div>
                <input
                  id="product-sku"
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value.toUpperCase())}
                  placeholder="DEAR-SP-014"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-sm font-mono text-neutral-900 uppercase bg-white transition-all focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
                <p className="text-[11px] text-neutral-400">
                  Standard format: e.g. DEAR-CAT-001. Uppercase sanitized.
                </p>
              </div>
            </div>

            {/* Live Stock Level Preview Indicator */}
            <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200/80 flex items-center justify-between text-xs">
              <span className="text-neutral-600 font-medium">
                Operational Stock Status:
              </span>
              <div>
                {(parseInt(stockQuantity, 10) || 0) <= 0 ? (
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200">
                    Out of Stock (0 units)
                  </span>
                ) : (parseInt(stockQuantity, 10) || 0) <= 5 ? (
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
                    Low Stock ({stockQuantity} units)
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    In Stock ({stockQuantity} units)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Section 5: Category & Classification */}
          <div className="bg-surface rounded-2xl border border-neutral-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-800">
                5. Category &amp; Taxonomy
              </h2>
              <span className="text-[10px] text-neutral-400 font-medium">
                Derived from Local Catalog
              </span>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="product-category"
                className="block text-xs font-bold text-neutral-700"
              >
                Catalog Category <span className="text-error">*</span>
              </label>
              <select
                id="product-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                onBlur={() => handleBlur("category")}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-sm font-semibold text-neutral-900 bg-white focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              >
                {categoriesList.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.icon || "📁"} {cat.name}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-neutral-400">
                Categorizing this item automatically links it to the storefront catalog filter tabs.
              </p>
            </div>
          </div>

          {/* Section 6: 3D Printing Specifications */}
          <div className="bg-surface rounded-2xl border border-neutral-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-800">
                  6. 3D Workshop Specifications
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/20 text-neutral-900 border border-primary/30">
                  Dearr Core
                </span>
              </div>
              <span className="text-[10px] text-neutral-400 font-medium">
                Materials &amp; Print Finish
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Material / Filament */}
              <div className="space-y-1.5">
                <label
                  htmlFor="spec-material"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Material / Filament
                </label>
                <select
                  id="spec-material"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-xs sm:text-sm text-neutral-900 bg-white focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                >
                  {COMMON_FILAMENTS.map((fil) => (
                    <option key={fil} value={fil}>
                      {fil}
                    </option>
                  ))}
                  <option value="Other (Custom)">Other (Custom Filament)...</option>
                </select>
                {material === "Other (Custom)" && (
                  <input
                    type="text"
                    value={customMaterial}
                    onChange={(e) => setCustomMaterial(e.target.value)}
                    placeholder="Enter custom filament specification..."
                    className="w-full mt-2 px-3 py-2 rounded-xl border border-neutral-300 text-xs text-neutral-900 bg-white focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                )}
              </div>

              {/* Color */}
              <div className="space-y-1.5">
                <label
                  htmlFor="spec-color"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Primary Colorway
                </label>
                <input
                  id="spec-color"
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="e.g. Sky Blue, Metallic Gold, Matte Black"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-xs sm:text-sm text-neutral-900 bg-white focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>

              {/* Print Finish */}
              <div className="space-y-1.5">
                <label
                  htmlFor="spec-finish"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Print Finish Style
                </label>
                <select
                  id="spec-finish"
                  value={finish}
                  onChange={(e) => setFinish(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-xs sm:text-sm text-neutral-900 bg-white focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                >
                  {COMMON_FINISHES.map((fin) => (
                    <option key={fin} value={fin}>
                      {fin}
                    </option>
                  ))}
                </select>
              </div>

              {/* Physical Dimensions */}
              <div className="space-y-1.5">
                <label
                  htmlFor="spec-dimensions"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Model Dimensions
                </label>
                <input
                  id="spec-dimensions"
                  type="text"
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                  placeholder="e.g. 12.5 cm (H) × 7.0 cm (W)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-xs sm:text-sm text-neutral-900 bg-white focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>

            {/* Care Guidance */}
            <div className="space-y-1.5">
              <label
                htmlFor="spec-care"
                className="block text-xs font-bold text-neutral-700"
              >
                Care &amp; Handling Instructions
              </label>
              <input
                id="spec-care"
                type="text"
                value={care}
                onChange={(e) => setCare(e.target.value)}
                placeholder="Wipe with a soft, dry cloth. Keep away from extreme heat (>50°C)."
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-xs text-neutral-900 bg-white focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          {/* Section 7: Publishing & Status */}
          <div className="bg-surface rounded-2xl border border-neutral-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-800">
                7. Catalog Visibility &amp; Status
              </h2>
              <span className="text-[10px] text-neutral-400 font-medium">
                Publishing Controls
              </span>
            </div>

            <div className="space-y-4">
              {/* Active Toggle */}
              <div className="flex items-start justify-between p-3 rounded-xl border border-neutral-200 bg-white">
                <div className="space-y-0.5 pr-4">
                  <label
                    htmlFor="toggle-active"
                    className="text-xs font-bold text-neutral-800 cursor-pointer"
                  >
                    Active Catalog Listing
                  </label>
                  <p className="text-[11px] text-neutral-500">
                    {isActive
                      ? "This product is active and visible to customers on the Dearr storefront."
                      : "This product is hidden from the customer storefront and stored as an internal draft."}
                  </p>
                </div>
                <button
                  type="button"
                  id="toggle-active"
                  role="switch"
                  aria-label="Active Catalog Listing"
                  aria-checked={isActive}
                  onClick={() => setIsActive(!isActive)}
                  className={`w-12 h-7 flex items-center rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                    isActive ? "bg-primary" : "bg-neutral-300"
                  }`}
                >
                  <div
                    className={`bg-white w-5 h-5 rounded-full shadow-md transform transition-transform ${
                      isActive ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Featured Toggle */}
              <div className="flex items-start justify-between p-3 rounded-xl border border-neutral-200 bg-white">
                <div className="space-y-0.5 pr-4">
                  <label
                    htmlFor="toggle-featured"
                    className="text-xs font-bold text-neutral-800 cursor-pointer"
                  >
                    Featured on Storefront
                  </label>
                  <p className="text-[11px] text-neutral-500">
                    Highlight this item on the homepage spotlight and curated showcase grids.
                  </p>
                </div>
                <button
                  type="button"
                  id="toggle-featured"
                  role="switch"
                  aria-label="Featured on Storefront"
                  aria-checked={isFeatured}
                  onClick={() => setIsFeatured(!isFeatured)}
                  className={`w-12 h-7 flex items-center rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                    isFeatured ? "bg-primary" : "bg-neutral-300"
                  }`}
                >
                  <div
                    className={`bg-white w-5 h-5 rounded-full shadow-md transform transition-transform ${
                      isFeatured ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* COD Eligibility Toggle */}
              <div className="flex items-start justify-between p-3 rounded-xl border border-neutral-200 bg-white">
                <div className="space-y-0.5 pr-4">
                  <label
                    htmlFor="toggle-cod"
                    className="text-xs font-bold text-neutral-800 cursor-pointer"
                  >
                    Cash on Delivery (COD) Eligibility
                  </label>
                  <p className="text-[11px] text-neutral-500">
                    {codEnabled
                      ? "Cash on Delivery is enabled for this product. Customers can choose COD if the global store setting permits it."
                      : "Cash on Delivery is disabled for this product. Any order containing this item will require online prepaid payment."}
                  </p>
                </div>
                <button
                  type="button"
                  id="toggle-cod"
                  role="switch"
                  aria-label="Cash on Delivery Eligibility"
                  aria-checked={codEnabled}
                  onClick={() => setCodEnabled(!codEnabled)}
                  className={`w-12 h-7 flex items-center rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                    codEnabled ? "bg-primary" : "bg-neutral-300"
                  }`}
                >
                  <div
                    className={`bg-white w-5 h-5 rounded-full shadow-md transform transition-transform ${
                      codEnabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Product COD Handling Fee Override */}
              {codEnabled && (
                <div className="p-3.5 rounded-xl border border-neutral-200 bg-canvas space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="product-cod-fee"
                      className="text-xs font-bold text-neutral-800"
                    >
                      COD Minimum Handling Fee (₹)
                    </label>
                    <span className="text-[10px] text-neutral-400 font-medium">
                      Optional Override
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    Set a custom minimum COD handling fee for this product. If left blank, the global store setting (₹50) applies.
                  </p>
                  <div className="relative max-w-xs">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 font-bold text-xs">
                      ₹
                    </span>
                    <input
                      id="product-cod-fee"
                      type="number"
                      min={0}
                      value={codFee}
                      onChange={(e) => setCodFee(e.target.value)}
                      placeholder="e.g. 50 (Store default)"
                      className="w-full h-10 pl-7 pr-3 rounded-xl border border-neutral-200 bg-white text-xs text-neutral-900 font-mono focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                    />
                  </div>
                </div>
              )}

              {/* Dispatch Timeline Controls */}
              <div className="p-3.5 rounded-xl border border-neutral-200 bg-canvas space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="product-dispatch-days"
                    className="text-xs font-bold text-neutral-800 block"
                  >
                    Dispatch Lead Time (Days to Deliver / Prepare)
                  </label>
                  <p className="text-[11px] text-neutral-500">
                    How many business days this product takes to prepare and dispatch.
                  </p>
                  <div className="w-32">
                    <input
                      id="product-dispatch-days"
                      type="number"
                      min={1}
                      max={30}
                      value={dispatchLeadDays}
                      onChange={(e) => setDispatchLeadDays(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full h-10 px-3 rounded-xl border border-neutral-200 bg-white text-xs text-neutral-900 font-mono text-center focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                    />
                  </div>
                </div>

                <div className="space-y-1 pt-1 border-t border-neutral-200/60">
                  <label
                    htmlFor="product-dispatch-text"
                    className="text-xs font-bold text-neutral-800 block"
                  >
                    Custom Dispatch Wording (Optional)
                  </label>
                  <p className="text-[11px] text-neutral-500">
                    Customer-facing timeline wording shown on product details &amp; pincode widget.
                  </p>
                  <input
                    id="product-dispatch-text"
                    type="text"
                    value={dispatchTimelineText}
                    onChange={(e) => setDispatchTimelineText(e.target.value)}
                    placeholder="e.g. Crafted & dispatched in 2–3 business days"
                    className="w-full h-10 px-3.5 rounded-xl border border-neutral-200 bg-white text-xs text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 8: Product Variants */}
          <div className="bg-surface rounded-2xl border border-neutral-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-800">
                8. Variants &amp; Options
              </h2>
              <span className="text-[10px] text-neutral-400 font-medium">
                Multi-SKU Foundation
              </span>
            </div>

            <AdminProductVariants
              variants={variants}
              onChange={(updated) => setVariants(updated)}
              colors={colors}
              hasColors={hasColors}
              basePrice={parseFloat(price) || 0}
              baseSku={sku.trim()}
              onToggleHasColors={(enabled) => setHasColors(enabled)}
            />
          </div>

          {/* Save Error Diagnostics Strip (replaces removed QA Simulate Error toggle) */}
          <div
            className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
              lastErrorReport
                ? "bg-red-50/70 border-red-200 text-red-900"
                : "bg-neutral-100/70 border-neutral-200 text-neutral-600"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircleIcon
                size={16}
                className={lastErrorReport ? "text-red-600 shrink-0" : "text-neutral-400 shrink-0"}
              />
              <span className="truncate">
                {lastErrorReport ? (
                  <>
                    <strong className="font-bold">Last save failed:</strong> {lastErrorReport.summary}
                  </>
                ) : (
                  <>
                    <strong className="font-semibold text-neutral-700">Error Diagnostics:</strong>{" "}
                    No save errors recorded yet
                  </>
                )}
              </span>
            </div>
            <button
              type="button"
              disabled={!lastErrorReport}
              onClick={() => setShowErrorModal(true)}
              className={`inline-flex items-center justify-center px-3.5 py-2 rounded-lg text-xs font-bold transition-colors shrink-0 ${
                lastErrorReport
                  ? "bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                  : "bg-white border border-neutral-200 text-neutral-400 cursor-not-allowed"
              }`}
            >
              View Error Details
            </button>
          </div>

          {/* Error Details Modal */}
          {showErrorModal && lastErrorReport && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="product-error-modal-title"
              className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs"
              onClick={() => setShowErrorModal(false)}
            >
              <div
                className="w-full max-w-lg max-h-[85vh] overflow-y-auto bg-surface rounded-2xl border border-neutral-200 shadow-2xl p-5 sm:p-6 space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3 border-b border-neutral-100 pb-3">
                  <div>
                    <h3
                      id="product-error-modal-title"
                      className="text-base font-bold text-neutral-900 flex items-center gap-2"
                    >
                      <AlertCircleIcon size={18} className="text-red-600 shrink-0" />
                      <span>Why Product Save Failed</span>
                    </h3>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      Stage:{" "}
                      <span className="font-semibold uppercase">
                        {lastErrorReport.stage.replace("_", " ")}
                      </span>
                      {lastErrorReport.httpStatus ? ` · HTTP ${lastErrorReport.httpStatus}` : ""}
                      {lastErrorReport.serverCode ? ` · ${lastErrorReport.serverCode}` : ""}
                      {` · ${lastErrorReport.occurredAt}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowErrorModal(false)}
                    aria-label="Close error details"
                    className="px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-xs font-bold text-neutral-700 cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                {lastErrorReport.endpoint && (
                  <div className="rounded-lg bg-neutral-100 px-3 py-2 text-[11px] font-mono text-neutral-700 break-all">
                    {lastErrorReport.endpoint}
                  </div>
                )}

                <div className="space-y-2.5">
                  {lastErrorReport.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-red-200 bg-red-50/50 p-3.5 space-y-1 text-xs"
                    >
                      {item.field && (
                        <p className="text-[10px] font-bold uppercase tracking-wider text-red-700">
                          {item.field}
                        </p>
                      )}
                      <p className="font-semibold text-neutral-900 break-words">
                        {item.reason}
                      </p>
                      <p className="text-neutral-600 leading-relaxed">
                        <strong className="text-neutral-800">How to fix:</strong> {item.fix}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-neutral-100">
                  <button
                    type="button"
                    onClick={async () => {
                      const text = [
                        `Stage: ${lastErrorReport.stage}`,
                        lastErrorReport.httpStatus ? `HTTP: ${lastErrorReport.httpStatus}` : "",
                        lastErrorReport.endpoint ? `Endpoint: ${lastErrorReport.endpoint}` : "",
                        lastErrorReport.serverCode ? `Code: ${lastErrorReport.serverCode}` : "",
                        `Time: ${lastErrorReport.occurredAt}`,
                        ...lastErrorReport.items.map(
                          (it) => `- ${it.field ? `[${it.field}] ` : ""}${it.reason} | Fix: ${it.fix}`
                        ),
                      ]
                        .filter(Boolean)
                        .join("\n");
                      try {
                        await navigator.clipboard.writeText(text);
                        setErrorCopied(true);
                        setTimeout(() => setErrorCopied(false), 2000);
                      } catch {
                        // Clipboard unavailable
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 cursor-pointer"
                  >
                    {errorCopied ? "Copied!" : "Copy Details"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowErrorModal(false);
                      handleSubmit();
                    }}
                    className="px-4 py-2 rounded-lg bg-primary hover:bg-[#91BC7A] text-neutral-900 text-xs font-bold cursor-pointer"
                  >
                    Try Saving Again
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Action Strip */}
          <div className="flex items-center justify-between pt-4 border-t border-neutral-200/80">
            <button
              type="button"
              onClick={handleCancelClick}
              className="px-4 py-2.5 rounded-xl border border-neutral-300 hover:bg-neutral-100 text-xs sm:text-sm font-bold text-neutral-700 transition-all cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm tracking-wide text-neutral-900 bg-primary hover:bg-[#91BC7A] active:scale-98 transition-all shadow-xs focus-visible:outline-2 focus-visible:outline-neutral-900 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-neutral-900 border-t-transparent animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <CheckCircleIcon size={16} />
                  <span>{isEdit ? "Save Changes" : "Save Product"}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Column: Live Product Summary (4 Cols) */}
        <div className="lg:col-span-4 w-full">
          <AdminProductSummary
            title={title}
            slug={slug}
            category={category}
            price={price.trim() ? parseFloat(price) : null}
            compareAtPrice={compareAtPrice.trim() ? parseFloat(compareAtPrice) : null}
            stockQuantity={
              variants.length > 0
                ? variants.reduce((acc, v) => acc + (Number(v.stockQuantity) || 0), 0)
                : hasColors
                ? colors.reduce((acc, c) => acc + (Number(c.stock) || 0), 0)
                : stockQuantity.trim()
                ? parseInt(stockQuantity, 10)
                : null
            }
            sku={sku}
            material={material === "Other (Custom)" ? customMaterial : material}
            finish={finish}
            color={hasColors ? `${colors.length} Color(s)` : color}
            dimensions={dimensions}
            primaryImage={primaryImage}
            isActive={isActive}
            isFeatured={isFeatured}
            variantsCount={variants.length > 0 ? variants.length : hasColors ? colors.length : 0}
          />
        </div>
      </form>

      {/* ====================================================================
          MODAL 1: UNSAVED CHANGES CONFIRMATION
          ==================================================================== */}
      {showDiscardModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="discard-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div className="bg-surface rounded-2xl max-w-sm w-full p-6 shadow-modal border border-neutral-200 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                  <AlertCircleIcon size={18} />
                </div>
                <h3
                  id="discard-modal-title"
                  className="font-bold text-base text-neutral-900"
                >
                  Discard Changes?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDiscardModal(false)}
                aria-label="Close dialog"
                className="w-8 h-8 rounded-lg border border-neutral-200 hover:bg-neutral-100 flex items-center justify-center text-neutral-500"
              >
                <XIcon size={16} />
              </button>
            </div>

            <p className="text-xs text-neutral-600 leading-relaxed">
              {isEdit
                ? "You have unsaved changes to this product. Are you sure you want to leave?"
                : "You have unsaved product changes. If you leave now, your entries will not be saved."}
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowDiscardModal(false)}
                className="px-3.5 py-2 rounded-xl border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDiscardModal(false);
                  router.push("/admin/products");
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white transition-colors cursor-pointer"
              >
                Discard Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 2: PRODUCT SAVE SUCCESS CONFIRMATION
          ==================================================================== */}
      {savedProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="success-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div className="bg-surface rounded-2xl max-w-md w-full p-6 shadow-modal border border-neutral-200 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  <CheckCircleIcon size={20} />
                </div>
                <div>
                  <h3
                    id="success-modal-title"
                    className="font-bold text-base text-neutral-900"
                  >
                    {isEdit ? "Product Updated" : "Product Created"}
                  </h3>
                  <span className="text-[10px] text-neutral-400 font-mono">
                    ID: {savedProduct.id}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSavedProduct(null)}
                aria-label="Close dialog"
                className="w-8 h-8 rounded-lg border border-neutral-200 hover:bg-neutral-100 flex items-center justify-center text-neutral-500"
              >
                <XIcon size={16} />
              </button>
            </div>

            {/* Product Summary Card */}
            <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200/90 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h4 className="font-bold text-sm text-neutral-900 truncate">
                    {savedProduct.name}
                  </h4>
                  <p className="text-[11px] text-neutral-500 font-mono">
                    /{savedProduct.slug}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-white border border-neutral-200 text-neutral-800 shrink-0">
                  {savedProduct.category}
                </span>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-neutral-200 text-xs">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-extrabold text-neutral-900">
                    ₹{savedProduct.price.toLocaleString("en-IN")}
                  </span>
                  {savedProduct.compareAtPrice && (
                    <span className="text-[11px] text-neutral-400 line-through">
                      ₹{savedProduct.compareAtPrice.toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
                <span className="font-semibold text-emerald-800">
                  Stock: {savedProduct.stockQuantity} units
                </span>
              </div>
            </div>

            {/* Database Persistence Confirmation */}
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-emerald-900">
                <CheckCircleIcon size={14} className="text-emerald-700" />
                <span>Saved to Hostinger MySQL Database</span>
              </div>
              <p className="text-[11px] leading-relaxed text-emerald-900/90">
                {isEdit
                  ? "Your product changes have been saved successfully."
                  : "Product has been saved successfully."}
              </p>
            </div>

            {/* Modal Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2">
              {isEdit ? (
                <>
                  <Link
                    href={`/product/${savedProduct.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-neutral-300 hover:bg-neutral-100 text-xs font-semibold text-neutral-700 transition-colors cursor-pointer"
                  >
                    <span>View Product</span>
                    <ExternalLinkIcon size={13} className="text-neutral-500" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => setSavedProduct(null)}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-neutral-300 hover:bg-neutral-100 text-xs font-bold text-neutral-800 transition-colors cursor-pointer"
                  >
                    Continue Editing
                  </button>

                  <Link
                    href="/admin/products"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-[#91BC7A] text-xs font-bold text-neutral-900 transition-colors cursor-pointer"
                  >
                    <PackageIcon size={14} />
                    <span>Back to Products</span>
                  </Link>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-neutral-300 hover:bg-neutral-100 text-xs font-bold text-neutral-800 transition-colors cursor-pointer"
                  >
                    Create Another
                  </button>
                  <Link
                    href="/admin/products"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-[#91BC7A] text-xs font-bold text-neutral-900 transition-colors cursor-pointer"
                  >
                    <PackageIcon size={14} />
                    <span>View Products</span>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
