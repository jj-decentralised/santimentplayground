import clsx from "clsx";
import { NavLink } from "react-router-dom";

const links = [
  { to: "/", label: "Overview", end: true },
  { to: "/valuation", label: "Valuation", end: false },
  { to: "/drivers", label: "Revenue Drivers", end: false },
  { to: "/tokens", label: "Token Signals", end: false },
  { to: "/price-memory", label: "Price Memory", end: false },
];

export default function TopNav() {
  return (
    <div className="topNav">
      <div className="navBrand">Crypto Revenue Map</div>
      <div className="navLinks">
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) => clsx("navLink", isActive && "navLinkActive")}
          >
            {l.label}
          </NavLink>
        ))}
      </div>
    </div>
  );
}
