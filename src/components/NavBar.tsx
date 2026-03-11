'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const navLinks = [
  { href: '/', label: 'Builder', icon: '⚡' },
  { href: '/agents', label: 'My Agents', icon: '🤖' },
  { href: '/registry', label: 'Tool Registry', icon: '🔧' },
];

export default function NavBar() {
  const pathname = usePathname();

  return (
    <nav className="sticky top-0 z-50 border-b" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}>
      <div className="max-w-7xl mx-auto px-4 flex items-center justify-between h-14">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2 font-bold text-white">
            <span className="text-xl">🧠</span>
            <span className="text-base">Agent Platform</span>
          </Link>
          <div className="flex items-center gap-1">
            {navLinks.map(link => (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  pathname === link.href
                    ? 'text-white'
                    : 'hover:text-white'
                }`}
                style={{
                  color: pathname === link.href ? 'var(--text-primary)' : 'var(--text-secondary)',
                  background: pathname === link.href ? 'var(--bg-tertiary)' : 'transparent',
                }}
              >
                <span>{link.icon}</span>
                <span>{link.label}</span>
              </Link>
            ))}
          </div>
        </div>
        <a
          href="https://docs.anthropic.com"
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium"
          style={{ color: 'var(--text-secondary)' }}
        >
          Docs ↗
        </a>
      </div>
    </nav>
  );
}
