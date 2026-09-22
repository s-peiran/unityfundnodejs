import type { Metadata } from 'next';
import './globals.css';
export const metadata:Metadata={title:'UnityFund — Small acts. Lasting change.',description:'Bring people together. Fund meaningful change with UnityFund.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
