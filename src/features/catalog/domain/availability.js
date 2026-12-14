export function createAvailabilityLine({ productId, sku = null, name = null, unit = null, priceCents = null, requested, stock = 0, found }) {
  const quantity = Number(requested);
  const available = Number(stock);
  const exists = Boolean(found);
  return Object.freeze({
    productId: Number(productId),
    sku,
    name,
    unit,
    priceCents,
    requested: quantity,
    stock: exists ? available : 0,
    found: exists,
    available: exists && available >= quantity,
    missing: exists ? Math.max(quantity - available, 0) : quantity
  });
}

export function allAvailable(lines) {
  return lines.length > 0 && lines.every((line) => line.available);
}
