import clsx from "clsx";

type Props = {
  title: string;
  subtitle: string;
  status: "loading" | "error" | "ready";
  asOf: string | null;
  onRefresh: () => void;
};

export default function PageHeader({ title, subtitle, status, asOf, onRefresh }: Props) {
  return (
    <div className="hero pageHero">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h1 className="pageTitle">{title}</h1>
          <p className="pageSubtitle">{subtitle}</p>
          <p className="muted small" style={{ margin: "10px 0 0" }}>
            {status === "ready" && asOf ? `As of ${new Date(asOf).toLocaleString()}` : status === "loading" ? "Loading…" : ""}
          </p>
        </div>
        <div className="row">
          <button className={clsx("button", "buttonPrimary")} onClick={onRefresh} title="Force refresh (bypass cache)">
            Refresh
          </button>
        </div>
      </div>
    </div>
  );
}
