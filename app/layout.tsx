import "./globals.css";

export const metadata = {
  title: "Claude GHL CRO — Sales Pipeline",
  description: "AI-powered sales pipeline dashboard synced from GoHighLevel",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
