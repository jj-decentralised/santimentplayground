import "./globals.css";

export const metadata = {
  title: "Holder Rights Whitepaper",
  description:
    "Protocol-universe analysis of holder rights, revenue capture, and valuation correlations across DeFi."
};

export const viewport = {
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
