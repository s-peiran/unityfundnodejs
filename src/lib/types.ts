export type Role = 'fundraiser' | 'donee' | 'user_admin' | 'platform_manager';
export type User = { id: number; name: string; email: string; role: Role; status: string; phone: string; address: string; permission: string };
export type Campaign = { id: number; owner_id: number; title: string; description: string; category_id: number; category: string; goal: number; raised: number; status: string; end_date: string; start_date: string; completed_at: string | null; image: string; views: number; saves: number; donors: number; saved: boolean; location: string };
export type Donation = { id: number; user_id: number; campaign_id: number; title: string; category: string; name: string; amount: number; created_at: string; status: string };
export type Category = { id: number; name: string; description: string; status: string };
export type AppData = { user: User; demo: boolean; generatedAt: number; campaigns: Campaign[]; donations: Donation[]; categories: Category[]; users: User[] };
