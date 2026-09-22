import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { loadData } from '@/lib/data';
import Dashboard from '@/components/dashboard';
export const dynamic='force-dynamic';
export default async function Page(){const user=await currentUser();if(!user)redirect('/login');return <Dashboard initial={await loadData(user)}/>;}
