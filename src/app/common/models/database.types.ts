export interface Profile {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email?: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
  created_by: string;
  modified_at: string;
  modified_by: string;
}
