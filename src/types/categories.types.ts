export interface Category{
    id: number,
    name: string,
    description: string,
    image_url: string,
    created_at?: string,
    updated_at?: string
}

export interface CategoryDTO {
    name: string;
    description?: string;
    image_url?: string;
}
