/** The categories a chat card may pick from, as the product form's picker takes them. */
export interface CategoryOption {
  id: string;
  name: string;
  parentId?: string | null;
}

/** A pickup location the numbers card may name for the stock (D7). */
export interface ChatLocation {
  id: string;
  name: string;
  isActive: boolean;
}
