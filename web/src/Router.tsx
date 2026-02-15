import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import App from "./App";
import PriceMemoryPage from "./pages/PriceMemoryPage";
import RevenueDriversPage from "./pages/RevenueDriversPage";
import TokenSignalsPage from "./pages/TokenSignalsPage";
import ValuationPage from "./pages/ValuationPage";

export default function Router() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/valuation" element={<ValuationPage />} />
        <Route path="/drivers" element={<RevenueDriversPage />} />
        <Route path="/tokens" element={<TokenSignalsPage />} />
        <Route path="/price-memory" element={<PriceMemoryPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
