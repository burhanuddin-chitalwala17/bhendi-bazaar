/** The categories a chat card may pick from, as the product form's picker takes them. */
export interface CategoryOption {
  id: string;
  name: string;
  parentId?: string | null;
}
