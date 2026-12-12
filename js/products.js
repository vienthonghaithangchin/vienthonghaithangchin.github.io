const PRODUCTS_PER_LOAD = 12;
const PRODUCT_IMAGE_PLACEHOLDER = "/img/logo/product-placeholder.svg";

const catalogState = {
  allProducts: [],
  visibleProducts: [],
  renderedCount: 0,
  loading: false,
  selectedBrands: new Set(),
  selectedCategory: "all",
  selectedProductTypes: new Set(),
  selectedTechnicalValues: new Set(),
  technicalFilterKind: "",
  rackFilters: new Map(),
  keyword: "",
  sortMode: "",
  infiniteScrollPaused: false,
};

document.addEventListener("DOMContentLoaded", initializeProducts);

async function initializeProducts() {
  try {
    const [response, huaweiResponse, importedProductsResponse, manualProductsResponse, rackProductsResponse, newProductsResponse, priceOverridesResponse, nanoSpecsResponse] = await Promise.all([
      fetch("/data/products-index.json?v=20261212-audit"),
      fetch("/data/huawei-products.json?v=20261212-audit"),
      fetch("/data/products-import-20261030.json?v=20261210-final-photos"),
      fetch("/data/products-manual-20261102.json?v=20261109-2"),
      fetch("/data/products-rack-20261119.json?v=20261119-3"),
      fetch("/data/products-new-20261127.json?v=20261212-audit").catch(() => null),
      fetch("/data/price-overrides-20261030.json?v=20261109-2"),
      fetch("/data/specifications-nano-20261127.json?v=20261127-1").catch(() => null),
    ]);

    if (!response.ok) {
      throw new Error(`Không thể tải products.json (${response.status})`);
    }

    const huaweiProducts = huaweiResponse.ok ? await huaweiResponse.json() : {};
    const importedProducts = importedProductsResponse.ok ? await importedProductsResponse.json() : {};
    const manualProducts = manualProductsResponse.ok ? await manualProductsResponse.json() : {};
    const rackProducts = rackProductsResponse.ok ? await rackProductsResponse.json() : {};
    const newProducts = newProductsResponse?.ok ? await newProductsResponse.json().catch(() => ({})) : {};
    const priceOverrides = priceOverridesResponse.ok ? await priceOverridesResponse.json() : {};
    const productsById = { ...(await response.json()), ...huaweiProducts, ...importedProducts, ...manualProducts, ...rackProducts, ...newProducts };
    Object.entries(priceOverrides).forEach(([id, override]) => {
      if (productsById[id] && override && typeof override === "object") {
        productsById[id] = { ...productsById[id], ...override };
      }
    });
    const embeddedProduct = readEmbeddedProductData();
    if (embeddedProduct?.id && embeddedProduct?.product) {
      const indexedProduct = productsById[embeddedProduct.id] || {};
      productsById[embeddedProduct.id] = {
        ...embeddedProduct.product,
        image: embeddedProduct.product.image || indexedProduct.image,
        thumbnail: embeddedProduct.product.thumbnail || indexedProduct.thumbnail,
        price: indexedProduct.price ?? embeddedProduct.product.price,
        previousPrice: indexedProduct.previousPrice ?? embeddedProduct.product.previousPrice,
        priceValidUntil: indexedProduct.priceValidUntil ?? embeddedProduct.product.priceValidUntil,
        vatIncluded: indexedProduct.vatIncluded ?? embeddedProduct.product.vatIncluded,
        priceVatNote: indexedProduct.priceVatNote ?? embeddedProduct.product.priceVatNote,
        hidden: indexedProduct.hidden ?? embeddedProduct.product.hidden,
      };
    }

    if (embeddedProduct?.id && productsById[embeddedProduct.id]?.hidden === true) {
      ensureNoIndexMeta();
    }

    const nanoSpecs = nanoSpecsResponse?.ok ? await nanoSpecsResponse.json().catch(() => ({})) : {};
    Object.entries(nanoSpecs || {}).forEach(([id, spec]) => {
      const product = productsById[id];
      if (!product || !/^(picotech|karassn)$/i.test(product.brand) || !Array.isArray(spec?.specifications)) return;
      product.specifications = spec.specifications;
      if (Array.isArray(spec.description) && spec.description.length) product.description = spec.description;
      product.specificationsChecked = spec.specificationsChecked;
    });

    catalogState.allProducts = Object.entries(productsById)
      .filter(([, product]) => product && typeof product === "object" && product.hidden !== true)
      .map(([id, product]) => ({ id, ...product }));

    hydrateStaticCards(productsById);
    hydrateProductDetail(productsById);
    initializeDynamicCatalog();
    initializeDailyFeaturedProducts();
    initializeCatalogToolbar();
    initializeFilters();
    initializeSorting();
  } catch (error) {
    console.error("Lỗi tải dữ liệu sản phẩm:", error);
    showCatalogMessage("Không thể tải danh sách sản phẩm. Vui lòng thử lại sau.");
  }
}

function ensureNoIndexMeta() {
  let meta = document.querySelector('meta[name="robots"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "robots";
    document.head.appendChild(meta);
  }
  meta.content = "noindex,follow";
}


function readEmbeddedProductData() {
  const element = document.getElementById("product-data");
  if (!element) return null;
  try {
    return JSON.parse(element.textContent);
  } catch (error) {
    console.error("Dữ liệu chi tiết sản phẩm không hợp lệ:", error);
    return null;
  }
}

function hydrateStaticCards(productsById) {
  document.querySelectorAll(".product-card[data-product]").forEach((card) => {
    const product = productsById[card.dataset.product];

    if (!product) return;
    if (product.hidden === true) {
      card.hidden = true;
      card.style.setProperty("display", "none", "important");
      return;
    }

    setCardDataset(card, product);
    setText(card, ".product-name", product.name);
    setText(card, ".product-code", product.code);
    setText(card, ".product-price", formatPrice(effectivePrice(product)));
    renderVatNote(card, product);

    const detailLink = card.querySelector(".detail-btn");
    if (detailLink && product.link) {
      detailLink.href = productDetailUrl(product.link);
    }

    const image = card.querySelector(".product-image");
    if (image) {
      setProductImage(image, product);
      image.loading = "lazy";
      image.decoding = "async";
      linkProductImage(image, product);
    }

  });
}

function hydrateProductDetail(productsById) {
  const detail = document.querySelector(".product-detail[data-product]");
  if (!detail) return;

  const requestedProductId = new URLSearchParams(window.location.search).get("id");
  const productId = detail.dataset.product || requestedProductId;
  const product = productsById[productId];
  if (!product) {
    if (detail.dataset.detailAlias === "huawei") {
      const notice = document.createElement("p");
      notice.textContent = "Không tìm thấy sản phẩm Huawei theo đường dẫn này.";
      const browse = document.createElement("a");
      browse.href = "/San-pham/thiet-bi-mang/Huawei/Huawei.html";
      browse.textContent = "Xem danh mục Huawei";
      detail.replaceChildren(notice, browse);
    }
    return;
  }

  if (product.hidden === true) {
    ensureNoIndexMeta();
    detail.replaceChildren();
    const notice = document.createElement("p");
    notice.className = "product-hidden-notice";
    notice.textContent = "Sản phẩm đang tạm ẩn và sẽ được cập nhật lại sau.";
    const homeLink = document.createElement("a");
    homeLink.href = "/trang-chu.html";
    homeLink.textContent = "Quay về trang chủ";
    detail.append(notice, homeLink);
    document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
      try {
        const data = JSON.parse(script.textContent);
        const types = Array.isArray(data?.["@type"]) ? data["@type"] : [data?.["@type"]];
        if (types.includes("Product")) script.remove();
      } catch (_) {}
    });
    return;
  }

  if (requestedProductId && detail.dataset.detailAlias === "huawei" && /^HUAWEI-\d+$/.test(requestedProductId) && typeof product.link === "string" && product.link.startsWith("/San-pham/thiet-bi-mang/Huawei/")) {
    const target = new URL(product.link, window.location.origin);
    if (target.origin === window.location.origin && target.pathname !== window.location.pathname && !target.search && target.pathname.endsWith(".html")) {
      target.hash = window.location.hash;
      window.location.replace(target.href);
      return;
    }
  }

  if (requestedProductId) {
    document.title = `${product.name} | Viễn Thông Hai Tháng Chín`;
  }

  setText(detail, ".product-name", product.name);
  setText(detail, ".product-code", product.code);
  setText(detail, ".product-brand", product.brand);
  setText(detail, ".product-warranty", product.warranty);
  setText(detail, ".product-price", formatPrice(effectivePrice(product)));
  renderProductQuoteRequest(detail, product);
  ensureAddToCartButton(detail, product);
  renderVatNote(detail, product);

  const image = detail.querySelector(".product-image");
  if (image) {
    setProductImage(image, product, true);
  }

  renderProductDescription(detail, product.description);
  renderProductSpecifications(detail, product);
  updateProductStructuredData(product);
}

function updateProductStructuredData(product) {
  document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
    try {
      const data = JSON.parse(script.textContent);
      const type = Array.isArray(data?.["@type"]) ? data["@type"] : [data?.["@type"]];
      if (!type.includes("Product")) return;
      const price = effectivePrice(product);
      if (!Number.isFinite(Number(price))) {
        script.remove();
        return;
      }
      const offers = Array.isArray(data.offers) ? data.offers : [data.offers || {}];
      offers.forEach((offer) => {
        offer["@type"] = offer["@type"] || "Offer";
        offer.priceCurrency = "VND";
        offer.price = String(price);
      });
      data.offers = Array.isArray(data.offers) ? offers : offers[0];
      script.textContent = JSON.stringify(data);
    } catch (error) {
      console.warn("Không thể cập nhật dữ liệu có cấu trúc sản phẩm:", error);
    }
  });
}

function renderProductDescription(detail, description) {
  const container = detail.querySelector(".product-description");
  if (!container || !Array.isArray(description) || description.length === 0) {
    return;
  }

  const featureLines = description
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  if (featureLines.length > 0 && /\bthuộc nhóm\b/i.test(featureLines[0])) {
    featureLines.shift();
  }

  if (featureLines.length === 0) {
    container.replaceChildren();
    return;
  }

  container.innerHTML = "";

  const title = document.createElement("h3");
  title.textContent = "Đặc điểm nổi bật";

  const list = document.createElement("ul");
  featureLines.forEach((item) => {
    const listItem = document.createElement("li");
    listItem.textContent = `- ${item}`;
    list.appendChild(listItem);
  });

  container.append(title, list);
}

function initializeDynamicCatalog() {
  const container = document.querySelector(".products[data-catalog]");
  if (!container) return;

  const brand = normalizeCatalogBrand(container.dataset.brand);
  const category = normalize(container.dataset.category);
  const industry = normalize(container.dataset.industry);

  catalogState.visibleProducts = catalogState.allProducts.filter((product) => {
    const matchesBrand = !brand || normalizeCatalogBrand(product.brand) === brand;
    const matchesCategory = !category || normalize(product.category) === category;
    const matchesIndustry = !industry || normalize(product.industry) === industry;
    return matchesBrand && matchesCategory && matchesIndustry;
  });

  applySort();
  container.innerHTML = "";
  catalogState.renderedCount = 0;
  if (catalogState.visibleProducts.length === 0) {
    showEmptyCatalog(container);
  } else {
    renderNextProducts();
  }
  updateCatalogCount();

  window.addEventListener("scroll", handleInfiniteScroll, { passive: true });
}

function renderNextProducts() {
  const container = document.querySelector(".products[data-catalog]");
  if (!container || catalogState.loading) return;

  catalogState.loading = true;

  const nextProducts = catalogState.visibleProducts.slice(
    catalogState.renderedCount,
    catalogState.renderedCount + PRODUCTS_PER_LOAD,
  );

  const fragment = document.createDocumentFragment();
  nextProducts.forEach((product) => fragment.appendChild(createProductCard(product)));
  container.appendChild(fragment);

  catalogState.renderedCount += nextProducts.length;
  catalogState.loading = false;
  updateCatalogCount();
}

window.pauseCatalogInfiniteScroll = function pauseCatalogInfiniteScroll() {
  catalogState.infiniteScrollPaused = true;
};

function productDetailUrl(link) {
  if (!link || link === "#") return "#";
  return `${link.split("#")[0]}#product-detail`;
}

function linkProductImage(image, product) {
  if (!image || !product.link) return;

  let link = image.closest("a");
  if (!link) {
    link = document.createElement("a");
    image.parentNode?.insertBefore(link, image);
    link.appendChild(image);
  }

  link.classList.add("product-image-link");
  link.href = productDetailUrl(product.link);
  link.setAttribute("aria-label", `Xem chi tiết ${product.name}`);
}

function renderProductQuoteRequest(detail, product) {
  let button = detail.querySelector(".quote-request-button[data-product-quote]");
  if (!button) {
    button = document.createElement("a");
    button.className = "quote-request-button";
    button.dataset.productQuote = "true";
    button.target = "_blank";
    button.rel = "noopener noreferrer";
    button.textContent = "Yêu cầu báo giá";
    detail.querySelector(".product-price")?.insertAdjacentElement("afterend", button);
  }

  button.href = "https://zalo.me/0948182466";
  button.title = `Nhắn Zalo để yêu cầu báo giá ${product.name}`;
}

function initializeProductImageLightbox(image) {
  if (image.dataset.lightboxBound === "true") return;

  image.dataset.lightboxBound = "true";
  image.classList.add("product-detail-zoomable");
  image.tabIndex = 0;
  image.setAttribute("role", "button");
  image.setAttribute("aria-label", "Phóng to ảnh sản phẩm");
  image.title = "Bấm để phóng to ảnh sản phẩm";

  const open = () => openProductImageLightbox(image);
  image.addEventListener("click", open);
  image.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });
}

function setProductImage(image, product, zoom = false) {
  const ordered = zoom ? [product.image, product.thumbnail] : [product.thumbnail, product.image];
  const candidates = [...new Set(ordered.filter((url) => typeof url === "string" && url.trim()))];
  let position = 0;
  const fallback = () => {
    image.dataset.productPlaceholder = "true";
    image.classList.remove("product-detail-zoomable");
    image.removeAttribute("role");
    image.removeAttribute("tabindex");
    image.removeAttribute("aria-label");
    image.removeAttribute("title");
    image.alt = `Chưa có ảnh cho ${product.name}`;
    image.src = PRODUCT_IMAGE_PLACEHOLDER;
  };
  const tryImage = () => {
    if (position >= candidates.length) {
      fallback();
      return;
    }
    image.addEventListener("error", tryImage, { once: true });
    delete image.dataset.productPlaceholder;
    image.alt = product.name;
    image.src = candidates[position++];
    if (zoom) initializeProductImageLightbox(image);
  };
  tryImage();
}

function openProductImageLightbox(sourceImage) {
  if (sourceImage.dataset.productPlaceholder === "true") return;
  const lightbox = getProductImageLightbox();
  const preview = lightbox.querySelector(".product-image-lightbox__image");
  const closeButton = lightbox.querySelector(".product-image-lightbox__close");

  preview.src = sourceImage.currentSrc || sourceImage.src;
  preview.alt = sourceImage.alt || "Ảnh sản phẩm phóng to";
  lightbox.hidden = false;
  document.body.classList.add("product-lightbox-open");
  closeButton.focus();
}

function getProductImageLightbox() {
  let lightbox = document.getElementById("product-image-lightbox");
  if (lightbox) return lightbox;

  lightbox = document.createElement("div");
  lightbox.id = "product-image-lightbox";
  lightbox.className = "product-image-lightbox";
  lightbox.hidden = true;
  lightbox.setAttribute("role", "dialog");
  lightbox.setAttribute("aria-modal", "true");
  lightbox.setAttribute("aria-label", "Ảnh sản phẩm phóng to");
  lightbox.innerHTML = '<div class="product-image-lightbox__content"><button class="product-image-lightbox__close" type="button" aria-label="Đóng ảnh phóng to">×</button><img class="product-image-lightbox__image" alt=""></div>';

  const close = () => {
    lightbox.hidden = true;
    document.body.classList.remove("product-lightbox-open");
  };

  lightbox.querySelector(".product-image-lightbox__close").addEventListener("click", close);
  lightbox.addEventListener("click", (event) => {
    if (event.target === lightbox) close();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !lightbox.hidden) close();
  });
  document.body.appendChild(lightbox);
  return lightbox;
}

function createProductCard(product) {
  const card = document.createElement("div");
  card.className = "product-card";
  card.dataset.product = product.id;
  setCardDataset(card, product);

  const image = document.createElement("img");
  image.className = "product-image";
  setProductImage(image, product);
  image.width = 640;
  image.height = 640;
  image.loading = "lazy";
  image.decoding = "async";

  const imageLink = document.createElement("a");
  imageLink.className = "product-image-link";
  imageLink.href = productDetailUrl(product.link);
  imageLink.setAttribute("aria-label", `Xem chi tiết ${product.name}`);
  imageLink.appendChild(image);

  const name = document.createElement("h5");
  name.className = "product-name";
  name.textContent = product.name;

  const code = document.createElement("h5");
  code.className = "product-code-box";
  code.append("Mã sản phẩm: ");

  const codeValue = document.createElement("span");
  codeValue.className = "product-code";
  codeValue.textContent = product.code || product.id;
  code.appendChild(codeValue);

  const price = document.createElement("p");
  price.className = "product-price";
  price.textContent = formatPrice(effectivePrice(product));

  const vatNote = createVatNote(product);

  const link = document.createElement("a");
  link.className = "detail-btn";
  link.href = productDetailUrl(product.link);
  link.textContent = "Xem Chi Tiết";

  card.append(imageLink, name, code, price);
  if (vatNote) card.appendChild(vatNote);
  card.appendChild(link);
  return card;
}

function ensureAddToCartButton(root, product) {
  if (!root || root.querySelector(".add-to-cart-button")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "add-to-cart-button";
  button.textContent = "Thêm vào giỏ hàng";
  button.setAttribute("aria-label", `Thêm ${product.name} vào giỏ hàng`);
  button.addEventListener("click", () => {
    if (!window.VienthongCart) {
      window.location.href = "/gio-hang.html";
      return;
    }
    window.VienthongCart.add({
      id: product.id || root.dataset.product,
      name: product.name,
      code: product.code,
      image: product.thumbnail || product.image,
      link: product.link,
      price: effectivePrice(product),
      priceVatNote: priceHasIncludedVat(product) ? (product.priceVatNote || "Đã gồm VAT") : "",
    });
    button.textContent = "Đã thêm vào giỏ hàng";
    button.classList.add("is-added");
    window.setTimeout(() => {
      button.textContent = "Thêm vào giỏ hàng";
      button.classList.remove("is-added");
    }, 1600);
  });
  root.querySelector(".product-price")?.insertAdjacentElement("afterend", button);
}

function handleInfiniteScroll() {
  if (catalogState.infiniteScrollPaused) {
    const container = document.querySelector(".products[data-catalog]");
    if (!container) return;
    const productBottom = container.getBoundingClientRect().bottom + window.scrollY;
    if (window.scrollY + window.innerHeight >= productBottom) return;
    catalogState.infiniteScrollPaused = false;
  }

  if (catalogState.renderedCount >= catalogState.visibleProducts.length) return;

  const nearBottom =
    window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 500;

  if (nearBottom) renderNextProducts();
}



function initializeDailyFeaturedProducts() {
  const container = document.querySelector(".products[data-featured-products]");
  if (!container) return;

  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const random = createSeededRandom(hashText(`featured-${dateKey}`));
  const requestedCount = 18;
  const featuredIndustries = new Set(["camera giám sát", "thiết bị mạng", "tổng đài"]);
  const eligibleProducts = catalogState.allProducts.filter(
    (product) =>
      product.name &&
      product.image &&
      product.link &&
      featuredIndustries.has(normalize(product.industry)),
  );

  const productsByBrand = new Map();
  eligibleProducts.forEach((product) => {
    const brand = String(product.brand || "Thương hiệu khác").trim();
    if (!productsByBrand.has(brand)) productsByBrand.set(brand, []);
    productsByBrand.get(brand).push(product);
  });

  const selectedProducts = [];
  const selectedIds = new Set();
  const brandGroups = shuffleWithRandom([...productsByBrand.values()], random);

  // Pick one item from each brand first so the home page stays diverse.
  brandGroups.forEach((group) => {
    if (selectedProducts.length >= requestedCount) return;
    const product = group[Math.floor(random() * group.length)];
    selectedProducts.push(product);
    selectedIds.add(product.id);
  });

  const remainingProducts = shuffleWithRandom(
    eligibleProducts.filter((product) => !selectedIds.has(product.id)),
    random,
  );
  selectedProducts.push(...remainingProducts.slice(0, requestedCount - selectedProducts.length));

  container.innerHTML = "";
  const fragment = document.createDocumentFragment();
  selectedProducts.forEach((product) => fragment.appendChild(createProductCard(product)));
  container.appendChild(fragment);
  container.dataset.featuredDate = dateKey;

  // Refresh shortly after midnight if somebody keeps the page open overnight.
  window.clearTimeout(window.dailyFeaturedProductsTimer);
  const now = new Date();
  const nextDay = new Date(now);
  nextDay.setHours(24, 0, 5, 0);
  window.dailyFeaturedProductsTimer = window.setTimeout(
    initializeDailyFeaturedProducts,
    nextDay.getTime() - now.getTime(),
  );
}

function hashText(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRandom(seed) {
  return function seededRandom() {
    seed += 0x6d2b79f5;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRandom(items, random) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function searchProduct() {
  const input = document.getElementById("searchInput");
  applyCatalogFilter({ keyword: input?.value || "" });
}

function setCardDataset(card, product) {
  card.dataset.category = product.category || "";
  card.dataset.brand = product.brand || "";
  card.dataset.resolution = product.resolution || "";
  card.dataset.productType = product.productType || product.category || "";
  card.dataset.price = numericPrice(effectivePrice(product));
}

function setText(root, selector, value) {
  const element = root.querySelector(selector);
  if (element && value !== undefined && value !== null) {
    element.textContent = value;
  }
}


function effectivePrice(product) {
  if (!product || typeof product !== "object") return product;
  const validUntil = product.priceValidUntil ? Date.parse(product.priceValidUntil) : NaN;
  if (Number.isFinite(validUntil) && validUntil <= Date.now()) {
    return product.previousPrice ?? "Vui lòng gọi";
  }
  return product.price;
}

function priceHasIncludedVat(product) {
  const validUntil = product?.priceValidUntil ? Date.parse(product.priceValidUntil) : NaN;
  return Boolean(product?.vatIncluded) && !(Number.isFinite(validUntil) && validUntil <= Date.now());
}

function createVatNote(product) {
  if (!priceHasIncludedVat(product)) return null;

  const note = document.createElement("small");
  note.className = "product-vat-note";
  note.textContent = product.priceVatNote || "Đã gồm VAT";
  return note;
}

function renderVatNote(root, product) {
  let note = root.querySelector(".product-vat-note");
  const shouldShow = priceHasIncludedVat(product);

  if (!shouldShow) {
    note?.remove();
    return;
  }

  if (!note) {
    note = createVatNote(product);
    root.querySelector(".product-price")?.insertAdjacentElement("afterend", note);
  } else {
    note.textContent = product.priceVatNote || "Đã gồm VAT";
  }
}

function formatPrice(price) {
  if (price === undefined || price === null || price === "") return "Vui lòng gọi";
  if (typeof price === "number") return `Giá: ${price.toLocaleString("vi-VN")} đ`;

  const text = String(price).trim();
  if (/liên hệ|vui lòng gọi/i.test(text)) return "Vui lòng gọi";
  return /^giá:/i.test(text) ? text : `Giá: ${text}${/đ|vnd/i.test(text) ? "" : " đ"}`;
}

function numericPrice(price) {
  const value = Number(String(price ?? "").replace(/\D/g, ""));
  return Number.isFinite(value) ? value : 0;
}

function normalizeCatalogBrand(value) {
  const key = normalize(value).replace(/\s+/g, " ");
  return key === "ubiquiti unifi" ? "unifi" : key;
}

function normalize(value) {
  return String(value ?? "").trim().toLowerCase();
}

function updateCatalogCount() {
  const status = document.querySelector("[data-catalog-status]");
  if (!status) return;

  status.textContent = `Đang hiển thị ${Math.min(
    catalogState.renderedCount,
    catalogState.visibleProducts.length,
  )}/${catalogState.visibleProducts.length} sản phẩm`;
}

function showEmptyCatalog(container) {
  const message = document.createElement("p");
  message.className = "catalog-message";
  message.textContent = "Danh mục này hiện chưa có sản phẩm đang mở bán. ";
  const browse = document.createElement("a");
  browse.href = "/tim-kiem.html";
  browse.textContent = "Tìm sản phẩm khác";
  message.append(browse);
  container.replaceChildren(message);
}

function showCatalogMessage(message) {
  const container = document.querySelector(".products[data-catalog]");
  if (container) container.innerHTML = `<p class="catalog-message">${message}</p>`;
}


function initializeCatalogToolbar() {
  const container = document.querySelector(".products[data-catalog]");
  if (!container || document.querySelector(".catalog-toolbar")) return;

  if (container.dataset.globalSearch === "true") {
    const initialQuery = new URLSearchParams(window.location.search).get("q") || "";
    if (initialQuery) {
      setGlobalSearchQuery(initialQuery);
    } else {
      applyCatalogFilter();
    }
    return;
  }

  const pageBrand = normalizeCatalogBrand(container.dataset.brand);
  const pageCategory = normalize(container.dataset.category);
  const pageIndustry = normalize(container.dataset.industry);
  const scopedProducts = catalogState.allProducts.filter((product) => {
    const matchesBrand = !pageBrand || normalizeCatalogBrand(product.brand) === pageBrand;
    const matchesCategory = !pageCategory || normalize(product.category) === pageCategory;
    const matchesIndustry = !pageIndustry || normalize(product.industry) === pageIndustry;
    return matchesBrand && matchesCategory && matchesIndustry;
  });

  const toolbar = document.createElement("div");
  toolbar.className = "catalog-toolbar";
  toolbar.setAttribute("role", "region");
  toolbar.setAttribute("aria-label", "Bộ lọc sản phẩm");
  const technicalFilterHost = document.createElement("div");
  technicalFilterHost.className = "catalog-technical-filter";
  const renderTechnicalFilters = () => {
    if (container.dataset.rackFilters === "true") {
      renderRackFilters(scopedProducts, technicalFilterHost);
    } else {
      renderCatalogTechnicalFilter(scopedProducts, technicalFilterHost);
    }
  };

  const brands = [...new Set(scopedProducts.map((product) => normalizeCatalogBrand(product.brand) === "unifi" ? "Ubiquiti UniFi" : product.brand).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "vi"));
  if (!pageBrand && brands.length > 1) {
    toolbar.appendChild(createCatalogCheckboxGroup(
      "catalogBrandFilter",
      "Thương hiệu",
      brands.map((brand) => [brand, brand]),
      (values) => {
        catalogState.selectedBrands = new Set(values.map(normalizeCatalogBrand));
        renderTechnicalFilters();
        applyCatalogFilter();
      },
    ));
  }

  const productTypes = [...new Set(
    scopedProducts.map((product) => product.productType || product.category).filter(Boolean),
  )].sort((a, b) => productTypeOrder(a) - productTypeOrder(b) || a.localeCompare(b, "vi"));
  if (productTypes.length > 1) {
    toolbar.appendChild(createCatalogCheckboxGroup(
      "catalogProductTypeFilter",
      "Loại sản phẩm",
      productTypes.map((productType) => [productType, categoryLabel(productType)]),
      (values) => {
        catalogState.selectedProductTypes = new Set(values.map(normalize));
        renderTechnicalFilters();
        applyCatalogFilter();
      },
    ));
  }

  toolbar.appendChild(technicalFilterHost);
  renderTechnicalFilters();

  const sortSelect = createCatalogSelect("sortPrice", "Sắp xếp", [
    ["", "Mặc định"],
    ["name-az", "Tên A → Z"],
    ["name-za", "Tên Z → A"],
    ["low-high", "Giá thấp → cao"],
    ["high-low", "Giá cao → thấp"],
  ]);
  toolbar.appendChild(sortSelect.wrapper);

  const heading = document.querySelector(".section-title");
  if (heading) heading.insertAdjacentElement("afterend", toolbar);
  else container.parentElement?.insertBefore(toolbar, container);

  if (container.dataset.globalSearch === "true") {
    const initialQuery = new URLSearchParams(window.location.search).get("q") || "";
    if (initialQuery) {
      catalogState.keyword = initialQuery;
      applyCatalogFilter();
    }
  }
}

function createCatalogCheckboxGroup(id, label, options, onChange) {
  const fieldset = document.createElement("fieldset");
  fieldset.id = id;
  fieldset.className = "catalog-checkbox-group";
  if (options.length > 6) fieldset.classList.add("catalog-checkbox-group--wide");

  const legend = document.createElement("legend");
  legend.textContent = label;
  const optionContainer = document.createElement("div");
  optionContainer.className = "catalog-checkbox-options";

  options.forEach(([value, text]) => {
    const optionLabel = document.createElement("label");
    optionLabel.className = "catalog-checkbox-option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = value;
    const optionText = document.createElement("span");
    optionText.textContent = text;
    optionLabel.append(checkbox, optionText);
    optionContainer.appendChild(optionLabel);
  });

  fieldset.append(legend, optionContainer);
  fieldset.addEventListener("change", () => {
    const selectedValues = [...fieldset.querySelectorAll('input[type="checkbox"]:checked')]
      .map((checkbox) => checkbox.value);
    onChange(selectedValues);
  });
  return fieldset;
}

function createCatalogSelect(id, label, options) {
  const wrapper = document.createElement("label");
  wrapper.className = "catalog-select";
  const visibleLabel = document.createElement("span");
  visibleLabel.textContent = label;
  const select = document.createElement("select");
  select.id = id;
  options.forEach(([value, text]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    select.appendChild(option);
  });
  wrapper.append(visibleLabel, select);
  return { wrapper, select };
}

function categoryLabel(category) {
  const labels = {
    bullet: "Camera Thân",
    dome: "Camera Dome",
    ptz: "Camera PTZ",
    nvr: "Đầu ghi hình",
    switch: "Switch PoE",
    accessory: "Phụ kiện",
  };
  return labels[normalize(category)] || category;
}

function productTypeOrder(value) {
  const order = [
    "camera thân ip", "camera thân analog", "camera dome ip", "camera dome analog",
    "camera ptz ip", "camera ptz analog", "đầu ghi nvr", "đầu ghi dvr/hybrid",
    "switch poe", "switch mạng", "phụ kiện",
  ];
  const index = order.indexOf(normalize(value));
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

function numericResolution(value) {
  const match = String(value || "").match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : Number.MAX_SAFE_INTEGER;
}

function normalizeTechnicalText(value) {
  return normalize(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function productTechnicalFamily(product) {
  const productType = normalizeTechnicalText(product.productType || "");
  const category = normalizeTechnicalText(product.category || "");
  const industry = normalizeTechnicalText(product.industry || "");
  if (productType.includes("dau ghi") || (industry.includes("camera") && ["nvr", "hybrid"].includes(category))) {
    return "recorder";
  }
  if (productType.includes("switch") || category === "switch") return "switch";
  if (productType.includes("camera") || (industry.includes("camera") && ["bullet", "dome", "ptz"].includes(category))) {
    return "camera";
  }
  return "other";
}

function selectedTechnicalKind(products) {
  const selectedProducts = catalogState.selectedProductTypes.size > 0
    ? products.filter((product) => catalogState.selectedProductTypes.has(normalize(product.productType || product.category)))
    : products;
  const families = new Set(selectedProducts.map(productTechnicalFamily).filter((family) => family !== "other"));
  if (families.size === 1) {
    const [family] = families;
    return family === "recorder" ? "channels" : family === "switch" ? "ports" : "resolution";
  }
  if (catalogState.selectedProductTypes.size === 0 && families.has("camera")) return "resolution";
  return "";
}

function productSpecificationRows(product) {
  return Array.isArray(product.specifications)
    ? product.specifications.filter((row) => Array.isArray(row) && row.length >= 2)
    : [];
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : null;
}

function recorderChannelCount(product) {
  const direct = positiveInteger(product.channelCount ?? product.channels);
  if (direct !== null) return direct;
  const name = normalizeTechnicalText(product.name);
  const nameMatch = name.match(/(\d{1,3})\s*(?:kenh|channels?)\b/);
  if (nameMatch) return Number(nameMatch[1]);
  for (const [label, value] of productSpecificationRows(product)) {
    const normalizedLabel = normalizeTechnicalText(label);
    if (!/(?:so kenh|kenh ip|kenh analog|ngo vao video|dau vao video|channel)/.test(normalizedLabel)) continue;
    const match = normalizeTechnicalText(value).match(/(\d{1,3})\s*(?:kenh|channels?|ch)?\b/);
    if (match) return Number(match[1]);
  }
  return null;
}

function switchRj45PortCount(product) {
  const direct = positiveInteger(product.rj45PortCount ?? product.rj45Ports);
  if (direct !== null) return direct;
  const name = normalizeTechnicalText(product.name);
  for (const pattern of [
    /(\d{1,3})\s*[- ]?port\b/,
    /(\d{1,3})\s*cong\b/,
    /\b(\d{1,3})g\s+(?:class\d+\s+)?poe\b/,
    /[-+](\d{1,3})gt\d{1,3}sfp\b/,
  ]) {
    const match = name.match(pattern);
    if (match) return Number(match[1]);
  }
  const descriptionText = Array.isArray(product.description) ? product.description.join(" ") : String(product.description || "");
  const descriptiveText = normalizeTechnicalText(
    `${descriptionText} ${productSpecificationRows(product).flat().join(" ")}`,
  );
  for (const pattern of [/(\d{1,3})\s*[- ]?port\b/, /(\d{1,3})\s*cong\s*(?:rj45|mang|poe|lan|gigabit|fe|ge)?\b/]) {
    const match = descriptiveText.match(pattern);
    if (match) return Number(match[1]);
  }
  for (const [label, value] of productSpecificationRows(product)) {
    const normalizedLabel = normalizeTechnicalText(label);
    if (!/(?:rj45|cong mang|cong poe|downlink|ethernet)/.test(normalizedLabel)) continue;
    const match = normalizeTechnicalText(value).match(/(\d{1,3})\s*(?:[x×]|cong|port)/);
    if (match) return Number(match[1]);
  }
  const modelMatch = name.match(/[-+](\d{1,3})(?:gt|ge|tc|ts|xg|g|p|t)(?=[-+]|\b)/);
  return modelMatch ? Number(modelMatch[1]) : null;
}

function productTechnicalValue(product, kind) {
  if (kind === "channels") return recorderChannelCount(product);
  if (kind === "ports") return switchRj45PortCount(product);
  if (kind === "resolution") return product.resolution || null;
  return null;
}

const rackFacetDefinitions = [
  ["series", "Dòng sản phẩm", ""],
  ["units", "Chiều cao tủ (U)", "U"],
  ["width", "Chiều rộng (mm)", " mm"],
  ["depth", "Chiều sâu (mm)", " mm"],
  ["installation", "Kiểu lắp đặt", ""],
];

function rackFacetValues(product) {
  const name = String(product.name || "");
  const series = name.match(/\bTMC-[BC](?=\s|$)/i)?.[0].toUpperCase();
  const facets = { series: series ? [series] : [] };
  if (normalize(product.productType) !== "tủ rack") return facets;

  const rows = productSpecificationRows(product).map(([label, value]) => [normalizeTechnicalText(label), String(value)]);
  const units = name.match(/\b(\d+)\s*U\b/i)?.[1]
    || rows.find(([label, value]) => /^(so u|chieu cao(?: tu)?)$/.test(label) && /^\s*\d+\s*U\b/i.test(value))?.[1].match(/\d+/)?.[0];
  const width = rows.find(([label]) => label === "chieu rong")?.[1].match(/^\s*(\d+)\s*mm\b/i)?.[1];
  const depth = rows.find(([label]) => label === "chieu sau")?.[1].match(/^\s*(\d+)\s*mm\b/i)?.[1];
  for (const [label, value] of rows) {
    if (!label.startsWith("kich thuoc")) continue;
    const labeled = value.match(/\bW\s*(\d+)\s*[x×]\s*H\s*\d+\s*[x×]\s*D\s*(\d+)\s*mm\b/i);
    const plain = value.match(/^\s*(\d+)\s*[x×]\s*(\d+)\s*[x×]\s*(\d+)\s*mm\b/i);
    if (labeled || plain) {
      facets.width = [width || labeled?.[1] || plain[label.includes("cao x rong x sau") ? 2 : 1]];
      facets.depth = [depth || labeled?.[2] || plain[3]];
      break;
    }
  }
  facets.width ||= width ? [width] : [];
  facets.depth ||= depth ? [depth] : [];
  facets.units = units ? [units] : [];
  const mounting = normalizeTechnicalText([name, ...rows.filter(([label]) => /^(kieu lap dat|lap dat|loai tu|loai san pham)$/.test(label)).map(([, value]) => value)].join(" ")).replaceAll("đ", "d");
  facets.installation = [];
  if (/treo tuong|gan tuong/.test(mounting)) facets.installation.push("Treo tường");
  if (/(?:tu|rack) dung\b|dat san|dung san|dat be/.test(mounting)) facets.installation.push("Đặt sàn / đặt bệ");
  if (/lap tru|gan tru/.test(mounting)) facets.installation.push("Lắp trụ");
  return facets;
}

function renderRackFilters(scopedProducts, host) {
  const products = scopedProducts.filter((product) =>
    (!catalogState.selectedBrands.size || catalogState.selectedBrands.has(normalizeCatalogBrand(product.brand))) &&
    (!catalogState.selectedProductTypes.size || catalogState.selectedProductTypes.has(normalize(product.productType || product.category))),
  ).map(rackFacetValues);
  host.replaceChildren();
  for (const [key, label, unit] of rackFacetDefinitions) {
    const options = [...new Set(products.flatMap((facets) => facets[key] || []))]
      .sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
    if (!options.includes(catalogState.rackFilters.get(key))) catalogState.rackFilters.delete(key);
    if (!options.length) continue;
    const { wrapper, select } = createCatalogSelect(`rack-filter-${key}`, label, [
      ["", "Tất cả"], ...options.map((value) => [value, `${value}${unit}`]),
    ]);
    select.value = catalogState.rackFilters.get(key) || "";
    select.addEventListener("change", () => {
      if (select.value) catalogState.rackFilters.set(key, select.value);
      else catalogState.rackFilters.delete(key);
      applyCatalogFilter();
    });
    host.appendChild(wrapper);
  }
}

function matchesRackFilters(product) {
  if (!catalogState.rackFilters.size) return true;
  const facets = rackFacetValues(product);
  return [...catalogState.rackFilters].every(([key, value]) => facets[key]?.includes(value));
}

function renderCatalogTechnicalFilter(scopedProducts, host) {
  const kind = selectedTechnicalKind(scopedProducts);
  if (kind !== catalogState.technicalFilterKind) {
    catalogState.selectedTechnicalValues.clear();
    catalogState.technicalFilterKind = kind;
  }
  host.replaceChildren();
  if (!kind) return;
  const brandScopedProducts = catalogState.selectedBrands.size > 0
    ? scopedProducts.filter((product) => catalogState.selectedBrands.has(normalizeCatalogBrand(product.brand)))
    : scopedProducts;
  const eligibleProducts = catalogState.selectedProductTypes.size > 0
    ? brandScopedProducts.filter((product) => catalogState.selectedProductTypes.has(normalize(product.productType || product.category)))
    : brandScopedProducts.filter((product) => productTechnicalFamily(product) === (kind === "channels" ? "recorder" : kind === "ports" ? "switch" : "camera"));
  const values = [...new Set(eligibleProducts
    .map((product) => productTechnicalValue(product, kind))
    .filter((value) => value !== null && value !== "" && (kind !== "resolution" || numericResolution(value) > 0)))]
    .sort((a, b) => kind === "resolution" ? numericResolution(a) - numericResolution(b) : Number(a) - Number(b));
  const availableValues = new Set(values.map((value) => normalize(value)));
  catalogState.selectedTechnicalValues = new Set(
    [...catalogState.selectedTechnicalValues].filter((value) => availableValues.has(value)),
  );
  if (values.length <= 1) {
    catalogState.selectedTechnicalValues.clear();
    return;
  }
  const labels = {
    resolution: "Độ phân giải",
    channels: "Số kênh đầu ghi",
    ports: "Số cổng RJ45",
  };
  const options = values.map((value) => [String(value), kind === "resolution" ? String(value) : `${value} ${kind === "channels" ? "kênh" : "cổng"}`]);
  host.appendChild(createCatalogCheckboxGroup(
    "catalogTechnicalFilter",
    labels[kind],
    options,
    (selectedValues) => {
      catalogState.selectedTechnicalValues = new Set(selectedValues.map(normalize));
      applyCatalogFilter();
    },
  ));
}

function initializeFilters() {
  const buttons = document.querySelectorAll(".filter-btn");
  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      buttons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      catalogState.selectedCategory = normalize(button.dataset.category) || "all";
      applyCatalogFilter();
    });
  });
}

function initializeSorting() {
  const sortSelect = document.getElementById("sortPrice");
  if (!sortSelect) return;
  sortSelect.addEventListener("change", () => {
    catalogState.sortMode = sortSelect.value;
    applySort(catalogState.sortMode);
    rerenderCatalog();
  });
}

function applyCatalogFilter(options = {}) {
  const container = document.querySelector(".products[data-catalog]");
  if (!container) return;

  if (Object.prototype.hasOwnProperty.call(options, "category")) {
    catalogState.selectedCategory = normalize(options.category) || "all";
  }
  if (Object.prototype.hasOwnProperty.call(options, "keyword")) {
    catalogState.keyword = options.keyword || "";
  }
  if (Object.prototype.hasOwnProperty.call(options, "resolution")) {
    const value = normalize(options.resolution);
    catalogState.technicalFilterKind = "resolution";
    catalogState.selectedTechnicalValues = value ? new Set([value]) : new Set();
  }

  const pageBrand = normalizeCatalogBrand(container.dataset.brand);
  const pageCategory = normalize(container.dataset.category);
  const pageIndustry = normalize(container.dataset.industry);
  const keyword = normalize(catalogState.keyword);
  const keywordTokens = keyword.split(/\s+/).filter(Boolean);

  catalogState.visibleProducts = catalogState.allProducts.filter((product) => {
    const matchesBrand = !pageBrand || normalizeCatalogBrand(product.brand) === pageBrand;
    const matchesSelectedBrand =
      catalogState.selectedBrands.size === 0 ||
      catalogState.selectedBrands.has(normalizeCatalogBrand(product.brand));
    const matchesPageCategory = !pageCategory || normalize(product.category) === pageCategory;
    const matchesCategory =
      catalogState.selectedCategory === "all" ||
      normalize(product.category) === catalogState.selectedCategory;
    const matchesProductType =
      catalogState.selectedProductTypes.size === 0 ||
      catalogState.selectedProductTypes.has(normalize(product.productType || product.category));
    const technicalValue = productTechnicalValue(product, catalogState.technicalFilterKind);
    const matchesTechnicalFilter =
      catalogState.selectedTechnicalValues.size === 0 ||
      catalogState.selectedTechnicalValues.has(normalize(technicalValue));
    const haystack = normalize(
      `${product.name} ${product.id} ${product.code} ${product.brand} ${product.category} ${product.resolution}`,
    );
    const matchesKeyword = keywordTokens.every((token) => haystack.includes(token));
    const matchesIndustry = !pageIndustry || normalize(product.industry) === pageIndustry;
    return matchesBrand && matchesSelectedBrand && matchesPageCategory && matchesIndustry && matchesCategory &&
      matchesProductType && matchesTechnicalFilter && matchesKeyword &&
      (container.dataset.rackFilters !== "true" || matchesRackFilters(product));
  });

  applySort(catalogState.sortMode);
  rerenderCatalog();
}

function rerenderCatalog() {
  const container = document.querySelector(".products[data-catalog]");
  if (!container) return;
  container.innerHTML = "";
  catalogState.renderedCount = 0;
  if (catalogState.visibleProducts.length === 0) {
    container.innerHTML = '<p class="catalog-message">Không tìm thấy sản phẩm phù hợp.</p>';
    updateCatalogCount();
    return;
  }
  renderNextProducts();
}

function applySort(mode = "") {
  if (mode === "low-high") {
    catalogState.visibleProducts.sort((a, b) => numericPrice(effectivePrice(a)) - numericPrice(effectivePrice(b)));
  } else if (mode === "high-low") {
    catalogState.visibleProducts.sort((a, b) => numericPrice(effectivePrice(b)) - numericPrice(effectivePrice(a)));
  } else if (mode === "name-az") {
    catalogState.visibleProducts.sort((a, b) => a.name.localeCompare(b.name, "vi"));
  } else if (mode === "name-za") {
    catalogState.visibleProducts.sort((a, b) => b.name.localeCompare(a.name, "vi"));
  } else {
    catalogState.visibleProducts.sort(
      (a, b) => (a.sort ?? Number.MAX_SAFE_INTEGER) - (b.sort ?? Number.MAX_SAFE_INTEGER),
    );
  }
}


function setGlobalSearchQuery(keyword) {
  const value = String(keyword || "").trim();
  const toolbarInput = document.getElementById("catalogSearchInput");
  const headerInput = document.getElementById("searchInput");
  if (toolbarInput) toolbarInput.value = value;
  if (headerInput) headerInput.value = value;
  catalogState.keyword = value;
  const url = new URL(window.location.href);
  if (value) url.searchParams.set("q", value);
  else url.searchParams.delete("q");
  window.history.replaceState({}, "", url);
  applyCatalogFilter();

  const results = document.querySelector('.products[data-catalog][data-global-search="true"]');
  if (!results || !value) return;

  if (catalogState.visibleProducts.length === 1) {
    const [product] = catalogState.visibleProducts;
    if (product.link) {
      window.location.assign(productDetailUrl(product.link));
    }
    return;
  }

  if (catalogState.visibleProducts.length > 1) {
    requestAnimationFrame(() => {
      const heading = document.querySelector(".section-title");
      (heading || results).scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
}

window.setGlobalSearchQuery = setGlobalSearchQuery;

window.searchProduct = searchProduct;

/* PRODUCT TECHNICAL SPECIFICATIONS — rendered below every product detail */
function renderProductSpecifications(detail, product) {
  let panel = document.querySelector(".product-specifications[data-generated-specifications]");
  if (!panel) {
    panel = document.createElement("section");
    panel.className = "product-specifications";
    panel.dataset.generatedSpecifications = "true";
    panel.setAttribute("aria-labelledby", "product-specifications-title");
    detail.insertAdjacentElement("afterend", panel);
  }

  const rows = collectProductSpecifications(product);
  const body = rows.map(([label, value]) =>
    `<tr><th scope="row">${escapeProductText(label)}</th><td>${escapeProductText(value)}</td></tr>`,
  ).join("");
  panel.innerHTML = `<h2 class="product-specifications__title" id="product-specifications-title">THÔNG SỐ KỸ THUẬT</h2><table class="product-specifications__table"><tbody>${body}</tbody></table>`;
}

function collectProductSpecifications(product) {
  const rows = [];
  const supplied = product.specifications || product.specs || product.technicalSpecifications;
  if (Array.isArray(supplied)) {
    supplied.forEach((item) => {
      if (Array.isArray(item) && item.length >= 2 && item[1] != null && String(item[1]).trim()) rows.push([item[0], item[1]]);
      else if (item && typeof item === "object") {
        const label = item.label || item.name || item.key;
        const value = item.value || item.content;
        if (label && value != null && String(value).trim()) rows.push([label, value]);
      }
    });
  } else if (supplied && typeof supplied === "object") {
    Object.entries(supplied).forEach(([label, value]) => {
      if (value != null && String(value).trim()) rows.push([label, value]);
    });
  }

  if (rows.length === 0) rows.push(["Thông tin", "Thông số kỹ thuật đang được cập nhật bổ sung."]);
  return rows;
}

function escapeProductText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

