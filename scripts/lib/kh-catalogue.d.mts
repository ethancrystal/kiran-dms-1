export interface KhGroup {
  name: string;
  defaultCycleDays: number;
}

export interface KhProduct {
  name: string;
  brandLabel: string;
  groupName: string;
}

export interface KhSku {
  code: string;
  variant: string;
  unit: string;
  sizeValue: number;
  listPricePaisa: number;
  productName: string;
  groupName: string;
}

export interface KhStockLot {
  lotCode: string;
  expiresOn: string;
  qty: number;
}

export declare const KH_GROUPS: readonly KhGroup[];
export declare const KH_PRODUCTS: readonly KhProduct[];
export declare const KH_SKUS: readonly KhSku[];
export declare const KH_INITIAL_STOCK_LOT: KhStockLot;
