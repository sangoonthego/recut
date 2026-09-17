/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        serif: ['"Playfair Display"', 'Georgia', 'serif'],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      colors: {
        background: 'rgb(var(--background) / <alpha-value>)',
        foreground: 'rgb(var(--foreground) / <alpha-value>)',
        card: {
          DEFAULT: 'rgb(var(--card) / <alpha-value>)',
          foreground: 'rgb(var(--card-foreground) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'rgb(var(--popover) / <alpha-value>)',
          foreground: 'rgb(var(--popover-foreground) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'rgb(var(--primary) / <alpha-value>)',
          foreground: 'rgb(var(--primary-foreground) / <alpha-value>)',
          hover: 'rgb(var(--primary-hover) / <alpha-value>)',
          active: 'rgb(var(--primary-active) / <alpha-value>)',
          subtle: 'rgb(var(--primary-subtle) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'rgb(var(--secondary) / <alpha-value>)',
          foreground: 'rgb(var(--secondary-foreground) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'rgb(var(--muted) / <alpha-value>)',
          foreground: 'rgb(var(--muted-foreground) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent) / <alpha-value>)',
          foreground: 'rgb(var(--accent-foreground) / <alpha-value>)',
          subtle: 'rgb(var(--accent-subtle) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'rgb(var(--destructive) / <alpha-value>)',
          foreground: 'rgb(var(--destructive-foreground) / <alpha-value>)',
        },
        success: {
          DEFAULT: 'rgb(var(--success) / <alpha-value>)',
          foreground: 'rgb(var(--success-foreground) / <alpha-value>)',
        },
        warning: {
          DEFAULT: 'rgb(var(--warning) / <alpha-value>)',
          foreground: 'rgb(var(--warning-foreground) / <alpha-value>)',
        },
        info: {
          DEFAULT: 'rgb(var(--info) / <alpha-value>)',
          foreground: 'rgb(var(--info-foreground) / <alpha-value>)',
        },
        border: {
          DEFAULT: 'rgb(var(--border) / <alpha-value>)',
          strong: 'rgb(var(--border-strong) / <alpha-value>)',
        },
        input: 'rgb(var(--input) / <alpha-value>)',
        ring: 'rgb(var(--ring) / <alpha-value>)',
        chart: {
          1: 'rgb(var(--chart-1))',
          2: 'rgb(var(--chart-2))',
          3: 'rgb(var(--chart-3))',
          4: 'rgb(var(--chart-4))',
          5: 'rgb(var(--chart-5))',
        },
        // Canonical Brand Scale: Burgundy (#75162E)
        burgundy: {
          50: '#FDF2F4',
          100: '#FBE8EC',
          200: '#F4CAD2',
          300: '#E898A7',
          400: '#D55570',
          500: '#9B1D3D',
          600: '#75162E',
          700: '#5F1024',
          800: '#4A0C1C',
          900: '#3A000C',
          DEFAULT: '#75162E',
          foreground: '#F2E5C5',
        },
        // Canonical Brand Primitives
        bistro: {
          DEFAULT: '#210100',
          foreground: '#F2E5C5',
        },
        wine: {
          DEFAULT: '#550B18',
          foreground: '#F2E5C5',
        },
        garnet: {
          DEFAULT: '#8C0902',
          foreground: '#F2E5C5',
        },
        'indian-red': {
          DEFAULT: '#B14A36',
          foreground: '#F2E5C5',
        },
        gold: {
          DEFAULT: '#E6A341',
          foreground: '#210100',
        },
        butter: {
          DEFAULT: '#FECE79',
          foreground: '#210100',
        },
        cream: {
          soft: '#F8F1E3',
          DEFAULT: '#F2E5C5',
          foreground: '#3A000C',
        },
        // Backward compatibility alias for existing scarlet references
        scarlet: {
          50: '#FDF2F4',
          100: '#FBE8EC',
          200: '#F4CAD2',
          300: '#E898A7',
          400: '#D55570',
          500: '#9B1D3D',
          600: '#75162E',
          700: '#5F1024',
          800: '#4A0C1C',
          900: '#3A000C',
          DEFAULT: '#75162E',
        },
        ink: 'rgb(var(--foreground) / <alpha-value>)',
        canvas: 'rgb(var(--canvas) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        'surface-alt': 'rgb(var(--surface-subtle) / <alpha-value>)',
        'surface-elevated': 'rgb(var(--surface-elevated) / <alpha-value>)',
        sidebar: {
          DEFAULT: 'rgb(var(--sidebar) / <alpha-value>)',
          foreground: 'rgb(var(--sidebar-foreground) / <alpha-value>)',
          accent: 'rgb(var(--sidebar-accent) / <alpha-value>)',
          'accent-foreground': 'rgb(var(--sidebar-accent-foreground) / <alpha-value>)',
          border: 'rgb(var(--sidebar-border) / <alpha-value>)',
        },
        'dark-canvas': '#210100',
        'dark-surface': '#3A000C',
        'dark-elevated': '#550B18',
      },
      boxShadow: {
        'theme-action': '0 7px 18px rgb(var(--primary) / 0.18)',
        'theme-media': '0 0 18px rgb(var(--primary) / 0.35)',
        'theme-ring': '0 0 0 3px rgb(var(--primary) / 0.12)',
        'theme-soft': '0 6px 18px rgb(var(--primary) / 0.08)',
        'theme-selected': '0 8px 24px rgb(var(--primary) / 0.1)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'fade-in': 'fade-in 0.2s ease-out',
        'slide-up': 'slide-up 0.2s ease-out',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
