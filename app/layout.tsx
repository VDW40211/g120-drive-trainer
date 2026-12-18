import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SINAMICS G120 Commissioning Trainer",
  description: "3D drive simulator for training, trial runs and commissioning of the SINAMICS G120",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
