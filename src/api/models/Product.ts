export type Product = {
  id: number;
  name: string;
  price: string;
  brand: string;
  category: {
    usertype: {
      usertype: string;
    };
    category: string;
  };
};

export type ProductsResponse = {
  responseCode: number;
  products: Product[];
};

export type Brand = {
  id: number;
  brand: string;
};

export type BrandsResponse = {
  responseCode: number;
  brands: Brand[];
};
