// Synthetic product catalog for the self-contained local shop fixture.
// All names, brands and prices are invented for testing. Prices are whole rupees
// and are rendered in the same "Rs. <amount>" format that the framework's
// ProductsService/Product model already understands.

export const FIXTURE_VERSION = 'local-shop@1.0.0';

/** @typedef {{ id: number, name: string, price: number, brand: string, usertype: string, category: string, availability: string, condition: string }} CatalogProduct */

/** @type {ReadonlyArray<CatalogProduct>} */
export const PRODUCTS = Object.freeze([
  { id: 1, name: 'Blue Top', price: 500, brand: 'Aster', usertype: 'Women', category: 'Tops', availability: 'In Stock', condition: 'New' },
  { id: 2, name: 'Linen Shirt', price: 650, brand: 'Birch', usertype: 'Men', category: 'Shirts', availability: 'In Stock', condition: 'New' },
  { id: 3, name: 'Summer Dress', price: 1200, brand: 'Cedar', usertype: 'Women', category: 'Dress', availability: 'In Stock', condition: 'New' },
  { id: 4, name: 'Denim Jeans', price: 1500, brand: 'Aster', usertype: 'Men', category: 'Jeans', availability: 'In Stock', condition: 'New' },
  { id: 5, name: 'Winter Top', price: 900, brand: 'Cedar', usertype: 'Women', category: 'Tops', availability: 'In Stock', condition: 'New' },
  { id: 6, name: 'Cotton Tshirt', price: 400, brand: 'Birch', usertype: 'Men', category: 'Tshirts', availability: 'In Stock', condition: 'New' },
  { id: 7, name: 'Rain Jacket', price: 2200, brand: 'Dune', usertype: 'Men', category: 'Jackets', availability: 'In Stock', condition: 'New' },
  { id: 8, name: 'Kids Hoodie', price: 750, brand: 'Dune', usertype: 'Kids', category: 'Tops', availability: 'In Stock', condition: 'New' }
].map((product) => Object.freeze(product)));

export const CATEGORIES = Object.freeze([
  { id: 1, usertype: 'Women', category: 'Tops' },
  { id: 2, usertype: 'Women', category: 'Dress' },
  { id: 3, usertype: 'Men', category: 'Tshirts' },
  { id: 4, usertype: 'Men', category: 'Shirts' },
  { id: 5, usertype: 'Men', category: 'Jeans' },
  { id: 6, usertype: 'Men', category: 'Jackets' },
  { id: 7, usertype: 'Kids', category: 'Tops' }
]);

export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 99;

/** @param {number} amount */
export function formatRupees(amount) {
  return `Rs. ${amount}`;
}

/** @param {number} id */
export function findProduct(id) {
  return PRODUCTS.find((product) => product.id === id);
}

export function listBrands() {
  const brands = [...new Set(PRODUCTS.map((product) => product.brand))].sort();
  return brands.map((brand, index) => ({ id: index + 1, brand }));
}

/** Shape used by /api/productsList, mirroring the public practice-site API. */
/** @param {CatalogProduct} product */
export function toApiProduct(product) {
  return {
    id: product.id,
    name: product.name,
    price: formatRupees(product.price),
    brand: product.brand,
    category: {
      usertype: { usertype: product.usertype },
      category: product.category
    }
  };
}

/** @param {string} term */
export function searchProducts(term) {
  const needle = term.trim().toLowerCase();
  return PRODUCTS.filter(
    (product) =>
      product.name.toLowerCase().includes(needle) ||
      product.category.toLowerCase().includes(needle) ||
      product.usertype.toLowerCase().includes(needle)
  );
}
