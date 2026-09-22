'use client';
export default function ErrorPage({reset}:{reset:()=>void}){return <main className="login-screen"><div className="login-card"><h1>A little interruption.</h1><p>We couldn’t load UnityFund. Please check the database connection and try again.</p><button className="btn primary" onClick={reset}>Try again</button></div></main>;}
